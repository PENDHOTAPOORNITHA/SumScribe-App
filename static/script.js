const get = (id) => document.getElementById(id);
const form = get("audioForm");
const player = get("audioPlayer");
const seek = get("seek");
const canvas = get("wave");
const search = get("transcriptSearch");
const transcript = get("transcription");
const status = get("status");
const sampleUrl = new URL("./launch-sample.mp3", document.currentScript.src);
let audioUrl;
let peaks = [];
let segments = [];

function formatTime(time) {
  const seconds = Math.floor(Number.isFinite(time) ? Math.max(0, time) : 0);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function toggleUpload(show) {
  form.hidden = !show;
  get("toggleUpload").setAttribute("aria-expanded", String(show));
}

get("toggleUpload").onclick = () => {
  toggleUpload(form.hidden);
  if (!form.hidden) get("audioFile").focus();
};

function draw() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const pixelRatio = devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  const styles = getComputedStyle(canvas);
  const ink = styles.getPropertyValue("--ink");
  const accent = styles.getPropertyValue("--accent");
  const progress = player.duration ? player.currentTime / player.duration : 0;
  const count = Math.max(1, Math.floor(width / 5));
  if (!peaks.length) {
    ctx.fillStyle = ink;
    ctx.fillRect(0, height / 2, width, 2);
  }
  for (let i = 0; i < count && peaks.length; i++) {
    const amplitude = peaks[Math.floor(i * peaks.length / count)];
    const bar = Math.max(2, amplitude * height * .94);
    ctx.fillStyle = i / count <= progress ? accent : ink;
    ctx.fillRect(i * width / count, (height - bar) / 2, 2, bar);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(Math.min(width - 2, width * progress), 2, 2, height - 4);
}

async function readPeaks(file, source) {
  let context;
  try {
    const AudioDecoderContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioDecoderContext) return;
    context = new AudioDecoderContext();
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const channel = buffer.getChannelData(0);
    const buckets = Array.from({ length: 480 }, () => 0);
    for (let i = 0; i < channel.length; i++) {
      const index = Math.floor(i * buckets.length / channel.length);
      buckets[index] = Math.max(buckets[index], Math.abs(channel[i]));
    }
    const maximum = Math.max(...buckets, .01);
    if (audioUrl === source) {
      peaks = buckets.map((value) => value / maximum);
      draw();
    }
  } catch {
    // Keep the seek line available if waveform decoding is unsupported.
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

function updatePlayer() {
  if (Number.isFinite(player.duration)) {
    seek.disabled = false;
    seek.max = player.duration;
    seek.value = player.currentTime;
  }
  get("time").textContent = `${formatTime(player.currentTime)} / ${formatTime(player.duration)}`;
  for (const row of transcript.children) {
    const segment = segments[Number(row.dataset.index)];
    const isActive = segment.start <= player.currentTime && player.currentTime < segment.end;
    row.setAttribute("aria-current", String(isActive));
  }
  draw();
}

for (const event of ["loadedmetadata", "timeupdate", "seeked"]) {
  player.addEventListener(event, updatePlayer);
}
for (const event of ["play", "pause", "ended"]) {
  player.addEventListener(event, () => {
    const label = player.paused || player.ended ? "Play" : "Pause";
    get("play").textContent = label === "Play" ? "▶" : "Ⅱ";
    get("play").setAttribute("aria-label", label);
  });
}
player.addEventListener("error", () => {
  status.textContent = "Your browser could not play this file. The transcript remains available.";
});
get("play").onclick = async () => {
  if (!player.paused) {
    player.pause();
    return;
  }
  try { await player.play(); }
  catch { status.textContent = "Playback could not start for this recording."; }
};
get("rate").onchange = (event) => { player.playbackRate = Number(event.target.value); };
seek.oninput = () => { player.currentTime = Number(seek.value); };
new ResizeObserver(draw).observe(canvas);

function cue(start, prefix = "Jump to") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cue";
  button.textContent = formatTime(start);
  button.setAttribute("aria-label", `${prefix} ${formatTime(start)}`);
  button.onclick = () => { player.currentTime = start; };
  return button;
}

function addSection(title, entries) {
  const container = get("meetingItems");
  const heading = document.createElement("h4");
  heading.textContent = title;
  container.append(heading);

  if (!entries.length) {
    const message = document.createElement("p");
    message.textContent = `No ${title.toLowerCase()} found.`;
    container.append(message);
    return;
  }

  for (const entry of entries) {
    const segment = segments[entry.segment_id - 1];
    const row = document.createElement("div");
    row.className = "evidence";
    if (segment) row.append(cue(segment.start));

    const details = document.createElement("div");
    if (title === "Action items") {
      renderActionItem(details, entry);
    } else {
      details.textContent = entry.text;
    }

    row.append(details);
    container.append(row);
  }
}

function renderActionItem(container, item) {
  const task = document.createElement("div");
  task.textContent = item.task;

  const meta = document.createElement("small");
  meta.textContent = `${item.owner || "Unassigned"} · ${item.deadline || "No deadline stated"}`;

  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "edit-action";
  edit.textContent = "Edit";
  edit.setAttribute("aria-label", `Edit action item: ${item.task}`);

  container.replaceChildren(task, meta, edit);

  edit.onclick = () => {
    const editor = document.createElement("form");
    editor.className = "action-editor";

    const inputs = {};
    for (const [key, labelText, maxLength] of [
      ["task", "Task", 400],
      ["owner", "Owner", 100],
      ["deadline", "Deadline", 100],
    ]) {
      const label = document.createElement("label");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.type = "text";
      input.value = item[key] || "";
      input.maxLength = maxLength;
      input.required = key === "task";
      inputs[key] = input;
      label.append(input);
      editor.append(label);
    }

    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = "Save";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";

    const closeEditor = () => {
      renderActionItem(container, item);
      container.querySelector("button").focus();
    };

    inputs.task.oninput = () => inputs.task.setCustomValidity("");
    cancel.onclick = closeEditor;

    editor.onsubmit = (event) => {
      event.preventDefault();
      const updatedTask = inputs.task.value.trim();

      if (!updatedTask) {
        inputs.task.setCustomValidity("Enter an action item.");
        inputs.task.reportValidity();
        return;
      }

      item.task = updatedTask;
      item.owner = inputs.owner.value.trim() || null;
      item.deadline = inputs.deadline.value.trim() || null;
      item.edited = true;
      closeEditor();
    };

    const actions = document.createElement("div");
    actions.className = "action-editor-buttons";
    actions.append(save, cancel);
    editor.append(actions);
    container.replaceChildren(editor);
    inputs.task.focus();
  };
}
function showResult(file, title, result) {
  player.pause();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = URL.createObjectURL(file);
  peaks = [];
  seek.disabled = true;
  seek.value = 0;

  segments = result.segments;
  get("askForm").reset();
  get("askAnswer").replaceChildren();
  get("askButton").disabled = false;
  get("recordingTitle").textContent = title;

  transcript.replaceChildren();
  search.value = "";
  get("searchStatus").textContent = "";

  segments.forEach((segment, index) => {
    const row = document.createElement("p");
    row.className = "segment";
    row.dataset.index = index;
    row.append(cue(segment.start), document.createTextNode(segment.text));
    transcript.append(row);
  });

  renderSummary(title, result);

  get("results").hidden = false;
  document.body.classList.add("loaded");
  toggleUpload(false);
  status.textContent = "";
  player.src = audioUrl;
  player.playbackRate = Number(get("rate").value);
  updatePlayer();
  void readPeaks(file, audioUrl);
}

function renderSummary(title, result) {
  const unavailable = result.summary_status === "unavailable";
  const isMeeting = result.mode === "meeting" || Boolean(result.recap);
  const copyButton = get("copyRecap");
  const copyStatus = get("copyRecapStatus");
  const retryButton = get("retrySummary");
  const retryStatus = get("retrySummaryStatus");

  get("recapHeading").textContent = isMeeting ? "Meeting recap" : "Summary";
  get("summary").textContent = unavailable
    ? "The summary is temporarily unavailable. You can still play the recording and search the transcript."
    : result.summary;

  get("meetingItems").replaceChildren();
  if (result.recap) {
    addSection("Decisions", result.recap.decisions);
    addSection("Action items", result.recap.action_items);
  }

  copyButton.hidden = unavailable;
  copyButton.textContent = isMeeting ? "Copy recap" : "Copy summary";
  copyStatus.textContent = "";

  copyButton.onclick = async () => {
    const lines = [title];
    const hasEdits = result.recap?.action_items.some((item) => item.edited);

    if (!hasEdits) {
      lines.push("", result.summary);
    }

    if (result.recap?.decisions.length) {
      lines.push("", "Decisions");
      for (const item of result.recap.decisions) {
        lines.push(`- ${item.text}`);
      }
    }

    if (result.recap?.action_items.length) {
      lines.push("", "Action items");
      for (const item of result.recap.action_items) {
        const owner = item.owner || "Unassigned";
        const deadline = item.deadline || "No deadline stated";
        lines.push(`- ${item.task} | Owner: ${owner} | Due: ${deadline}`);
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      copyStatus.textContent = "Copied to clipboard.";
    } catch {
      copyStatus.textContent = "Clipboard access failed. You can select and copy the recap text.";
    }
  };

  retryButton.hidden = !unavailable;
  retryButton.disabled = false;
  retryButton.textContent = isMeeting ? "Retry recap" : "Retry summary";
  retryStatus.textContent = "";

  const recordingSegments = segments;

  retryButton.onclick = async () => {
    retryButton.disabled = true;
    retryStatus.textContent = "Generating the summary…";

    try {
      const response = await fetch("/retry-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: isMeeting ? "meeting" : "general",
          segments: recordingSegments.map(({ text }) => ({ text })),
        }),
      });
      const updated = await response.json().catch(() => null);

      if (!response.ok || !updated) {
        throw new Error(updated?.error || "The summary is still unavailable. Try again later.");
      }

      if (segments === recordingSegments) {
        renderSummary(title, updated);
      }
    } catch (error) {
      if (segments === recordingSegments) {
        retryStatus.textContent = error.message;
      }
    } finally {
      if (segments === recordingSegments) {
        retryButton.disabled = false;
      }
    }
  };
}

search.oninput = () => {
  const query = search.value.trim().toLowerCase();
  let count = 0;
  for (const row of transcript.children) {
    row.hidden = !segments[Number(row.dataset.index)].text.toLowerCase().includes(query);
    if (!row.hidden) count++;
  }
  get("searchStatus").textContent = query ? `${count} matching segments` : "";
};

async function run(message, action) {
  get("processBtn").disabled = true;
  get("sample").disabled = true;
  get("results").setAttribute("aria-busy", "true");
  status.textContent = message;
  try { await action(); }
  catch (error) { status.textContent = error.message || "Something went wrong."; }
  finally {
    get("processBtn").disabled = false;
    get("sample").disabled = false;
    get("results").removeAttribute("aria-busy");
  }
}

form.onsubmit = (event) => {
  event.preventDefault();
  const file = get("audioFile").files[0];
  if (!file || get("processBtn").disabled) return;
  const data = new FormData(form);
  void run("Processing your recording…", async () => {
    const response = await fetch("/process-audio", { method: "POST", body: data });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      throw new Error(result?.error || "Could not process this recording.");
    }
    showResult(file, file.name, result);
  });
};

get("sample").onclick = () => void run("Loading sample…", async () => {
  const response = await fetch(sampleUrl);
  if (!response.ok) throw new Error("Could not load the sample recording.");
  showResult(await response.blob(), "Launch planning · Sample", {
    summary: "The launch moves to Monday. Priya will send the revised checklist by Friday.",
    segments: [
      { start: 0, end: 3.35, text: "We agreed to move the launch to Monday." },
      { start: 3.35, end: 6.52, text: "Priya will send the revised checklist by Friday." },
    ],
    recap: {
      decisions: [{ text: "Move the launch to Monday", segment_id: 1 }],
      action_items: [{
        task: "Send the revised checklist", owner: "Priya", deadline: "Friday", segment_id: 2,
      }],
    },
  });
});


get("askForm").onsubmit = async (event) => {
  event.preventDefault();

  const question = get("askQuestion").value.trim();
  const output = get("askAnswer");
  const button = get("askButton");
  const recordingSegments = segments;

  if (!question || !recordingSegments.length || button.disabled) return;

  button.disabled = true;
  output.textContent = "Checking the transcript...";

  try {
    const response = await fetch("/ask-recording", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        segments: recordingSegments.map(({ text }) => ({ text })),
      }),
    });

    const result = await response.json().catch(() => null);
    if (segments !== recordingSegments) return;

    if (!response.ok || !result) {
      throw new Error(
        result?.error || `Could not answer the question (HTTP ${response.status}).`
      );
    }

    const answer = document.createElement("p");
    answer.textContent = result.answer;
    output.replaceChildren(answer);

    for (const id of result.segment_ids) {
      const segment = recordingSegments[id - 1];
      if (segment) output.append(cue(segment.start, "Jump to answer at"));
    }
  } catch (error) {
    if (segments === recordingSegments) output.textContent = error.message;
  } finally {
    if (segments === recordingSegments) button.disabled = false;
  }
};
