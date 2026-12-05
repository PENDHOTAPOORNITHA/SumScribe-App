# SumScribe

**Turn meeting recordings into notes you can verify.**

SumScribe transcribes audio, extracts meeting decisions and action items, and links them to the moments they were discussed. Ask a question about the recording and jump from the answer to its source in the audio.

**[Open the live demo](https://sumscribe-app.onrender.com/)**

## Try it in under a minute

1. Click **Try a sample** to load the built-in launch-planning meeting.
2. Click the timestamp next to the checklist action item to hear the source.
3. Under **Ask this recording**, ask **“When is the revised checklist due?”**
4. The answer should be **Friday**, with a timestamp around **0:03**.

The built-in recording and recap load without an API call. Asking a question uses the shared AI budget. You can also upload your own recording in **Meeting** or **General audio** mode.

## Features

| Feature | What you can do |
| --- | --- |
| **Meeting recap** | Review decisions and action items, including owners and deadlines where the recording states them. |
| **General audio** | Summarize voice notes, lectures, or other recordings. |
| **Search and playback** | Search the transcript, click a timestamp to seek, and follow playback on the waveform. |
| **Recording Q&A** | Ask questions grounded in the transcript and jump to the segments that support the answer. |
| **Editable action items** | Correct an item, owner, or deadline before copying the recap. Corrections apply to the current session and preserve the source timestamp. |
| **Transcript fallback** | Keep the transcript and player available when Gemini is unavailable. Retry the recap from the existing transcript. |

## How it works

1. **Flask and Whisper Tiny** process the upload and return timestamped transcript segments. FFmpeg handles audio decoding for transcription.
2. **Gemini** receives transcript text and generates a recap or answers a question. Meeting notes and answers cite segment IDs. The interface uses those IDs to find the corresponding audio timestamps.
3. **JavaScript and the Web Audio API** handle waveform rendering, playback, transcript search, and action-item edits. A **SQLite** counter tracks the app's shared daily budget for summaries, retries, and questions.

The app uses temporary server storage for transcription and clears the uploaded file after processing. Transcription runs on the server and the transcript is sent to Gemini for AI features. The public demo has a 25 MiB request limit and shares its AI budget across visitors.

## Run locally

**Requirements:** Python 3.10, FFmpeg on your PATH, and a Gemini API key for summaries and Q&A.

```powershell
git clone https://github.com/PENDHOTAPOORNITHA/SumScribe-App.git
cd SumScribe-App

py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

$env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new("", (Read-Host "Gemini API key" -AsSecureString)).Password
$env:GEMINI_MODEL = "gemini-3.5-flash-lite"

.\.venv\Scripts\python.exe -m flask --app main run --port 5000
```

Open [localhost:5000](http://127.0.0.1:5000/). The first launch downloads the Whisper Tiny model if it isn't already cached.

## Configuration

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | API key used by the server for Gemini requests. |
| `GEMINI_MODEL` | Model used for recaps, general summaries, and Q&A. The live demo uses `gemini-3.5-flash-lite`. |
| `SUMSCRIBE_DAILY_LIMIT` | App-wide daily cap on Gemini attempts. The code defaults to `20` and resets its counter at midnight UTC. |
| `SUMSCRIBE_BUDGET_DB` | SQLite file path for the shared usage counter. Defaults to `instance/budget.sqlite3`. |

## Deployment

The live demo runs on **Render** using the included **Dockerfile**. The image installs FFmpeg and CPU PyTorch, caches Whisper Tiny during the build, and serves Flask through Gunicorn. For a self-hosted deployment where the daily counter must survive restarts, set `SUMSCRIBE_BUDGET_DB` to a path on persistent storage.
