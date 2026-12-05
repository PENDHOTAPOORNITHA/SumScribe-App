import whisper

model = whisper.load_model("tiny")


def transcribe_audio(path):
    result = model.transcribe(path)
    return {
        "text": result["text"].strip(),
        "segments": [
            {
                "start": segment["start"],
                "end": segment["end"],
                "text": segment["text"].strip(),
            }
            for segment in result["segments"]
            if segment["text"].strip()
        ],
    }