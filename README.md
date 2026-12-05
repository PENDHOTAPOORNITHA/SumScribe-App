# SumScribe

### Hear what mattered.

SumScribe turns a meeting recording into a searchable transcript, a recap of decisions and action items, and answers you can verify by jumping straight to the audio.

**[Try the live demo](https://sumscribe-app.onrender.com/)** · [Architecture](#architecture) · [Run locally](#run-locally)

## Demo

[![SumScribe workspace](demo/sumscribe-workspace)](https://sumscribe-app.onrender.com/)

*The launch-planning sample in SumScribe. Click the screenshot to open the live app.*

## Try it in 30 seconds

1. Open the live demo and click **Try a sample**.
2. Under **Ask this recording**, ask **“When is the revised checklist due?”**
3. The answer should be **Friday**. Click **0:03** to hear where it was said.

You can also edit the checklist owner or deadline, then click **Copy recap** to share the corrected notes.

## What you can do

| Feature | What it does |
| --- | --- |
| **Meeting recap** | Extracts decisions and action items, including owners and deadlines when they’re stated. |
| **General audio summary** | Summarizes lectures, voice notes, or other recordings. |
| **Search and playback** | Finds words in the transcript and jumps to the corresponding audio. |
| **Ask this recording** | Answers questions using the transcript and links to supporting timestamps. |
| **Edit and share** | Lets you correct action items before copying the recap. Edits apply to the current session. |
| **Transcript fallback** | Keeps the transcript and player available if recap generation fails. You can retry without uploading the recording again. |

## Architecture

```mermaid
flowchart TD
    Browser["Browser: audio player, recap, and transcript"]
    Flask["Flask API"]
    Whisper["Whisper Tiny + FFmpeg"]
    Gemini["Gemini Flash-Lite"]
    Budget["SQLite daily usage counter"]

    Browser -->|"Upload audio or ask a question"| Flask
    Flask -->|"Send uploaded audio"| Whisper
    Whisper -->|"Return text with timestamps"| Flask
    Flask -->|"Check shared AI budget"| Budget
    Flask -->|"Send numbered transcript segments"| Gemini
    Gemini -->|"Return notes or answers with segment IDs"| Flask
    Flask -->|"Display transcript and AI results"| Browser
```

**How a timestamp becomes clickable.** Whisper breaks the transcript into timed segments. Gemini cites the relevant segment IDs when it extracts a meeting decision or answers a question. The browser looks up each cited segment’s start time and uses it to seek the audio.

**What happens during a retry.** Questions and recap retries reuse the existing transcript, so they skip audio processing. If Gemini is unavailable, you can still play the recording and search the transcript.

**Where the data goes.** Flask transcribes uploaded audio on the server and removes the temporary file after processing. Gemini receives transcript text for summaries and Q&A. The browser handles the waveform, playback, search, and action-item edits.

## Run locally

You’ll need **Python 3.10**, **FFmpeg on your PATH**, and a **Gemini API key** for summaries and Q&A.

In PowerShell:

```powershell
git clone https://github.com/PENDHOTAPOORNITHA/SumScribe-App.git
cd SumScribe-App

py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

$env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new("", (Read-Host "Gemini API key" -AsSecureString)).Password
$env:GEMINI_MODEL = "gemini-3.5-flash-lite"

.\.venv\Scripts\python.exe -m flask --app main run --port 5000
```

Open [localhost:5000](http://127.0.0.1:5000/). The first launch downloads Whisper Tiny if the model isn’t already cached.

## Configuration and deployment

| Environment variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side credential for Gemini requests. |
| `GEMINI_MODEL` | Model used for summaries, recaps, and Q&A. The live app uses `gemini-3.5-flash-lite`. |
| `SUMSCRIBE_DAILY_LIMIT` | Shared daily cap for summaries, retries, and questions. Defaults to `20` in the code. |
| `SUMSCRIBE_BUDGET_DB` | Path to the SQLite usage counter. Defaults to `instance/budget.sqlite3`. |

The live app runs on **Render** using the included [Dockerfile](Dockerfile). The image installs FFmpeg and CPU PyTorch, caches Whisper Tiny, and starts Flask with Gunicorn. Use a persistent database path if the daily usage counter needs to survive restarts. The app accepts upload requests up to **25 MiB**.
