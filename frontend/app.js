// ====== CONFIG ======
const API_URL = (window.VC_CONFIG && window.VC_CONFIG.API_URL) || "http://localhost:8000";
const NGROK = { "ngrok-skip-browser-warning": "1" };

// ====== STATE ======
const state = { gender: null, age: null, blob: null };

// Full speaker list. gender/age map to backend SPEAKERS dict in main.py.
const SPEAKERS = [
  { gender: "female", age: "adult",  label: "Eman",          note: "Mid-aged voice"  },
  { gender: "female", age: "old",    label: "Farhat",        note: "Elderly voice"   },
  { gender: "male",   age: "adult",  label: "Man",           note: "Mid-aged voice"  },
  { gender: "male",   age: "old",    label: "Older man",     note: "Elderly voice"   },
  { gender: "male",   age: "ali",    label: "Ali Humayun",   note: "Sir Ali Humayun" },
  { gender: "female", age: "misbah", label: "Misbah",        note: "Mam Misbah"      },
  { gender: "male",   age: "adult",  label: "Mudassir",      note: "Speaker 5"       },
  { gender: "male",   age: "adult",  label: "Sarfaraz",      note: "Speaker 6"       },
];

const $ = (s) => document.querySelector(s);

// ====== NAVIGATION ======
function show(id) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === id));
  closeMenu();
  window.scrollTo(0, 0);
}

document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) {
    e.preventDefault();
    show(go.dataset.go);
  }
  if (!e.target.closest(".menu-wrap")) closeMenu();
});

// ====== MENU ======
const menuBtn = $("#menuBtn");
const menu = $("#menu");
function closeMenu() {
  menu.hidden = true;
  menuBtn.setAttribute("aria-expanded", "false");
}
menuBtn.addEventListener("click", () => {
  const open = menu.hidden;
  menu.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
});

// ====== SPEAKER SELECTION ======
function renderSpeakers(filterGender) {
  const list = filterGender ? SPEAKERS.filter((s) => s.gender === filterGender) : SPEAKERS;
  $("#ageTitle").textContent = filterGender
    ? (filterGender === "female" ? "Choose a female voice" : "Choose a male voice")
    : "Choose a voice";
  $("#ageChoices").innerHTML = list
    .map((s) => {
      const idx = SPEAKERS.indexOf(s);
      return `<button class="choice" data-speaker="${idx}">
                <span class="speaker-name">${s.label}</span>
                <small class="speaker-note">${s.note}</small>
              </button>`;
    })
    .join("");
}

document.querySelectorAll("[data-gender]").forEach((btn) => {
  btn.addEventListener("click", () => {
    renderSpeakers(btn.dataset.gender);
    show("age");
  });
});

$("#ageChoices").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-speaker]");
  if (!btn) return;
  const s = SPEAKERS[+btn.dataset.speaker];
  state.gender = s.gender;
  state.age = s.age;
  $("#targetLabel").textContent = `Target voice: ${s.label} (${s.note.toLowerCase()})`;
  resetRecording();
  show("record");
});

// ====== RECORDING ======
let recorder, stream, chunks = [], tick, startedAt;
const recBtn = $("#recBtn");
const statusEl = $("#recStatus");

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", isError);
}

function resetRecording() {
  state.blob = null;
  $("#player").hidden = true;
  $("#player").removeAttribute("src");
  $("#result").hidden = true;
  $("#resultRvc").hidden = true;
  $("#resultStyle").hidden = true;
  $("#convertBtn").disabled = true;
  $("#timer").textContent = "00:00";
  setStatus("Press the button to start recording.");
}

function fmt(ms) {
  const s = Math.floor(ms / 1000);
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

async function startRecording() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    setStatus("Microphone blocked. Allow microphone access in your browser and try again.", true);
    return;
  }
  resetRecording();
  chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    state.blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    const player = $("#player");
    player.src = URL.createObjectURL(state.blob);
    player.hidden = false;
    $("#convertBtn").disabled = false;
    setStatus("Recording saved. Press the button to record again, or convert.");
    stream.getTracks().forEach((t) => t.stop());
  };
  recorder.start();
  startedAt = Date.now();
  tick = setInterval(() => ($("#timer").textContent = fmt(Date.now() - startedAt)), 250);
  recBtn.classList.add("recording");
  recBtn.setAttribute("aria-label", "Stop recording");
  setStatus("Recording… press the button to stop.");
}

function stopRecording() {
  clearInterval(tick);
  recorder.stop();
  recBtn.classList.remove("recording");
  recBtn.setAttribute("aria-label", "Start recording");
}

recBtn.addEventListener("click", () => {
  if (recorder && recorder.state === "recording") stopRecording();
  else startRecording();
});

// ====== CONVERT ======
$("#convertBtn").addEventListener("click", async () => {
  if (!state.blob) return;
  const btn = $("#convertBtn");
  btn.disabled = true;
  setStatus("Converting…");
  $("#result").hidden = true;
  $("#resultRvc").hidden = true;
  $("#resultStyle").hidden = true;

  const form = new FormData();
  form.append("audio", state.blob, "recording.webm");
  form.append("gender", state.gender);
  form.append("age", state.age);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function fetchStage(job_id, stage, playerId, boxId) {
    const res = await fetch(`${API_URL}/jobs/${job_id}/audio?stage=${stage}`, { headers: NGROK });
    if (!res.ok) return false;
    const out = await res.blob();
    $(playerId).src = URL.createObjectURL(out);
    $(boxId).hidden = false;
    return true;
  }

  try {
    const res = await fetch(`${API_URL}/convert`, { method: "POST", body: form, headers: NGROK });
    if (!res.ok) throw new Error((await res.text()) || `Server returned ${res.status}`);
    const { job_id } = await res.json();

    const deadline = Date.now() + 15 * 60 * 1000;
    let gotRvc = false, gotStyle = false;
    let hasStyle = true;

    for (;;) {
      if (Date.now() > deadline) throw new Error("Timed out waiting for the server.");
      await sleep(2000);
      const job = await (await fetch(`${API_URL}/jobs/${job_id}`, { headers: NGROK })).json();
      hasStyle = job.has_style !== false;

      if (job.rvc_ready && !gotRvc) {
        gotRvc = await fetchStage(job_id, "rvc", "#resultRvcPlayer", "#resultRvc");
        if (gotRvc) setStatus("RVC voice ready. Refining with style transfer…");
      }

      if (job.status === "done") {
        if (!gotRvc) gotRvc = await fetchStage(job_id, "rvc", "#resultRvcPlayer", "#resultRvc");
        if (hasStyle) gotStyle = await fetchStage(job_id, "style", "#resultStylePlayer", "#resultStyle");
        break;
      }
      if (job.status === "error") throw new Error(job.error || "Conversion failed.");

      setStatus(job.status === "queued" ? "Waiting in queue…"
        : job.stage === "style" ? "Refining the voice (style transfer)…" : "Converting the voice (RVC)…");
    }

    $("#result").hidden = false;
    setStatus(gotStyle ? "Done. Both RVC and Seed-VC outputs are ready."
                       : "Done. RVC output ready (Seed-VC not installed for this speaker).");
  } catch (err) {
    const offline = err instanceof TypeError;
    setStatus(offline ? "The voice server is offline. Start the Kaggle notebook, then try again."
                      : "Conversion failed: " + err.message, true);
    console.error(err);
  }
  btn.disabled = false;
});

// ====== LOGIN / SIGN UP (UI only) ======
let authMode = "login";
document.querySelectorAll("[data-auth]").forEach((tab) => {
  tab.addEventListener("click", () => {
    authMode = tab.dataset.auth;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    const label = authMode === "login" ? "Log in" : "Sign up";
    $("#authTitle").textContent = label;
    $("#authSubmit").textContent = label;
    $("#authMsg").textContent = "";
  });
});

$("#authSubmit").addEventListener("click", async () => {
  const email = $("#email").value.trim();
  const password = $("#password").value;
  const msg = $("#authMsg");
  if (!email || !password) {
    msg.textContent = "Enter your email and password.";
    msg.classList.add("error");
    return;
  }
  try {
    const res = await fetch(`${API_URL}/auth/${authMode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error();
    msg.classList.remove("error");
    msg.textContent = "Success.";
    setTimeout(() => show("home"), 600);
  } catch {
    msg.classList.add("error");
    msg.textContent = "Login isn't connected to a backend yet.";
  }
});