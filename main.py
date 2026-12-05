from pathlib import Path
from tempfile import TemporaryDirectory
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from flask import Flask, jsonify, render_template, request

from meeting_recap import generate_recap
from summarizer import summarize_text
from transcriber import transcribe_audio

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024

SUMMARY_DAILY_LIMIT = int(os.getenv("SUMSCRIBE_DAILY_LIMIT", "20"))
BUDGET_DB = Path(
    os.getenv("SUMSCRIBE_BUDGET_DB", str(Path(app.instance_path) / "budget.sqlite3"))
)


class SummaryBudgetReached(Exception):
    pass


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": "This request is too large. Choose a smaller audio file."}), 413


def reserve_summary_attempt():
    day = datetime.now(timezone.utc).date().isoformat()
    BUDGET_DB.parent.mkdir(parents=True, exist_ok=True)

    with closing(sqlite3.connect(BUDGET_DB)) as database:
        with database:
            database.execute("BEGIN IMMEDIATE")
            database.execute("""
                CREATE TABLE IF NOT EXISTS summary_usage (
                    day TEXT PRIMARY KEY,
                    attempts INTEGER NOT NULL
                )
            """)

            row = database.execute(
                "SELECT attempts FROM summary_usage WHERE day = ?", (day,)
            ).fetchone()
            attempts = row[0] if row else 0

            if attempts >= SUMMARY_DAILY_LIMIT:
                raise SummaryBudgetReached

            database.execute("""
                INSERT INTO summary_usage (day, attempts) VALUES (?, 1)
                ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1
            """, (day,))


def build_summary(mode, transcription, segments):
    reserve_summary_attempt()
    if mode == "meeting":
        recap = generate_recap(segments)
        return {
            "mode": mode,
            "summary": recap.summary,
            "recap": recap.model_dump(),
            "summary_status": "ready",
        }

    return {
        "mode": mode,
        "summary": summarize_text(transcription),
        "recap": None,
        "summary_status": "ready",
    }


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/process-audio", methods=["POST"])
def process_audio():
    audio = request.files.get("audio")
    if not audio or not audio.filename:
        return jsonify({"error": "Choose an audio file to upload."}), 400

    mode = request.form.get("mode", "meeting")
    if mode not in ("meeting", "general"):
        return jsonify({"error": "Choose a valid recording type."}), 400

    try:
        with TemporaryDirectory(prefix="sumscribe-") as directory:
            audio_path = Path(directory) / "upload"
            audio.save(audio_path)
            transcript = transcribe_audio(str(audio_path))
    except Exception:
        app.logger.exception("Audio processing failed")
        return jsonify({"error": "Could not process this audio file."}), 500

    transcription = transcript["text"].strip()
    segments = transcript["segments"]

    if not transcription:
        return jsonify({"error": "No speech was detected."}), 422

    try:
        summary_result = build_summary(mode, transcription, segments)
    except Exception:
        app.logger.exception("Summary generation failed")
        summary_result = {
            "mode": mode,
            "summary": None,
            "recap": None,
            "summary_status": "unavailable",
        }

    return jsonify({
        "transcription": transcription,
        "segments": segments,
        **summary_result,
    })


@app.route("/retry-summary", methods=["POST"])
def retry_summary():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send a transcript to summarize."}), 400

    mode = data.get("mode")
    raw_segments = data.get("segments")

    if mode not in ("meeting", "general") or not isinstance(raw_segments, list):
        return jsonify({"error": "Invalid recording type or transcript."}), 400

    segments = []
    for segment in raw_segments:
        if not isinstance(segment, dict) or not isinstance(segment.get("text"), str):
            return jsonify({"error": "Invalid transcript segment."}), 400

        # Preserve the order so recap citations still match the displayed timestamps.
        segments.append({"text": segment["text"].strip()})

    transcription = " ".join(segment["text"] for segment in segments).strip()
    if not transcription:
        return jsonify({"error": "No transcript text to summarize."}), 400

    try:
        return jsonify(build_summary(mode, transcription, segments))
    except Exception:
        app.logger.exception("Summary retry failed")
        return jsonify({
            "error": "The summary is still unavailable. Try again later."
        }), 503

@app.route("/ask-recording", methods=["POST"])
def ask_recording():
    from recording_qa import answer_recording

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send a question and transcript."}), 400

    question = data.get("question")
    segments = data.get("segments")

    if not isinstance(question, str) or not 1 <= len(question.strip()) <= 400:
        return jsonify({"error": "Enter a question of up to 400 characters."}), 400

    if not isinstance(segments, list) or not 1 <= len(segments) <= 2000:
        return jsonify({"error": "Load a transcript before asking a question."}), 400

    for segment in segments:
        if not isinstance(segment, dict) or not isinstance(segment.get("text"), str):
            return jsonify({"error": "Invalid transcript segment."}), 400

    if sum(len(segment["text"]) for segment in segments) > 60000:
        return jsonify({"error": "This transcript is too long for recording Q&A."}), 400

    try:
        reserve_summary_attempt()
        return jsonify(answer_recording(question.strip(), segments))
    except SummaryBudgetReached:
        return jsonify({"error": "Today's AI limit has been reached."}), 429
    except Exception:
        app.logger.exception("Recording question failed")
        return jsonify({"error": "Could not answer the question right now."}), 503
