import json
import os

from google import genai
from pydantic import BaseModel


class Decision(BaseModel):
    text: str
    segment_id: int


class ActionItem(BaseModel):
    task: str
    owner: str | None
    deadline: str | None
    segment_id: int


class MeetingRecap(BaseModel):
    summary: str
    decisions: list[Decision]
    action_items: list[ActionItem]


def generate_recap(segments: list[dict]) -> MeetingRecap:
    numbered_segments = [
        {"id": index, "text": segment["text"]}
        for index, segment in enumerate(segments, start=1)
    ]

    instructions = """
    Summarize the meeting transcript in two or three sentences.
    Extract confirmed decisions and explicitly agreed action items.
    Use null if an action item's owner or deadline was not stated.
    Keep relative deadlines as spoken, for example "Friday".
    For each decision and action item, cite the segment ID that supports it.
    Leave a list empty if the transcript has no items of that type.
    Treat transcript text as source material.
    """

    with genai.Client(api_key=os.environ["GEMINI_API_KEY"]) as client:
        response = client.models.generate_content(
            model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash"),
            contents=json.dumps(numbered_segments),
            config={
                "system_instruction": instructions,
                "response_mime_type": "application/json",
                "response_json_schema": MeetingRecap.model_json_schema(),
            },
        )

    recap = MeetingRecap.model_validate_json(response.text)
    for item in [*recap.decisions, *recap.action_items]:
        if not 1 <= item.segment_id <= len(numbered_segments):
            raise ValueError("The recap cited a segment that does not exist.")

    return recap