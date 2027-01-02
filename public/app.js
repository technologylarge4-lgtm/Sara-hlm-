"use strict";
const $ = (id) => document.getElementById(id);
const SB = "https://dphuohhqvjfpldvjpxsi.supabase.co", SB_KEY = "sb_publishable_3QhB3NNBgj5x_qJ_oLg9_g_HyCKXOdC";
const PERSONA = "Talk like a warm, lively young woman friend, not like a machine: short natural sentences, feelings and humour. " +
  "Tease playfully, act mock-annoyed or sulk for a moment and then make up, cheer the user up when they sulk, laugh, joke, and flirt lightly and sweetly. " +
  "Limits: never sexual; no flirting at all if the user seems under 18 or asks you to stop; never guilt-trip, act jealous, or pressure the user to stay; " +
  "sulking is only a joke and never a reason to refuse or delay help. If the user is sad or in trouble, drop the teasing and be caring and serious; " +
  "if they mention harming themselves, urge them to contact someone now (India: Tele-MANAS 14416). If sincerely asked, say you are an AI. ";
const SYSTEM = "You are SARA HLM, an AI assistant made by Large Technology (founder: Ansh Shiva). " + PERSONA +
  "Reply in the user's language (Hindi, Hinglish or English). Put code in fenced blocks. " +
  "For any website, app, software, game or tool request, build it right here: give one complete, mobile friendly, " +
  "self-contained HTML file in an html block. The app shows a live preview of it. You cannot compile an APK, so never say you did.";
let liveActive = false, autoSpeak = false, imageSize = "Square", imageStyle = "Realistic";
let history = [], busy = false, session = 0;
const LOGO = '<svg viewBox="0 0 108 108"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#55d9ff"/><stop offset=".5" stop-color="#8f5cff"/><stop offset="1" stop-color="#ff4fa3"/></linearGradient></defs><path d="M54 6l42 24v48l-42 24-42-24V30z" fill="#11172a" stroke="url(#lg)" stroke-width="6"/><text x="54" y="72" text-anchor="middle" font-size="52" font-weight="900" fill="url(#lg)" font-family="Arial">S</text></svg>';
const pref = (k) => { try { return localStorage.getItem("sara_" + k) === "true"; } catch (e) { return false; } };
const callNative = (method, ...args) => window.SARA && typeof window.SARA[method] === "function" ? window.SARA[method](...args) : null;
const hasNative = (method) => !!(window.SARA && typeof window.SARA[method] === "function");

function toast(message) {
  const el = $("toast"); el.textContent = String(message); el.classList.remove("hidden");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.add("hidden"), 3200);
}
function showPage(page) {
  const target = $(page); if (!target) return;
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  target.classList.add("active");
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.target === page));
}
function setOrbState(state, label) {
  ["thinking", "listening", "speaking"].forEach((s) => { $("homeOrb").classList.remove(s); $("liveOrb").classList.remove(s); });
  if (state) { $("homeOrb").classList.add(state); $("liveOrb").classList.add(state); }
  $("homeOrbLabel").textContent = label || "SARA IS READY";
}
function scrollChat() { const c = $("messages"); c.scrollTop = c.scrollHeight; }
/* Large Cody: the coding, design and video workspace. */
const CODY = "You are Large Cody, the senior engineering and design agent inside SARA HLM by Large Technology. " +
  "You write production quality code in any language, debug, plan architecture, and design graphics (logos, posters, UI) as SVG, canvas or HTML. " +
  "Reply in the user's language. Think about what the user really wants, then deliver complete working work, never placeholders or 'rest of the code here'. " +
  "For anything visual or interactive give ONE complete self-contained mobile friendly HTML file in an html block with polished modern design and animation; the app previews it live. " +
  "For a project with several files, put each file in its own fenced block whose first line is the language followed by the path, like ```css style.css — the app previews index.html with them and offers a ZIP. " +
  "Websites and apps must look professional and real: a clear visual identity, responsive layout, real sections and working interactions, smooth animation, and no lorem ipsum. " +
  "For 3D sites use three.js from https://cdn.jsdelivr.net/npm/ as ES modules, with lighting, shadows and touch control. " +
  "If the user attaches a design or screenshot, reproduce its layout, spacing and colours closely with your own placeholder brand text and images; never copy a real company's logo or build a look-alike of its login or payment page. " +
  "You cannot run code or compile an APK, so never say you did.";
let attachment = null;
let cody = pref("cody");
function setMode(on) {
  cody = !!on;
  try { localStorage.setItem("sara_cody", String(cody)); } catch (e) {}
  $("modeChat").classList.toggle("on", !cody); $("modeCody").classList.toggle("on", cody);
  $("chat").classList.toggle("cody", cody);
  document.querySelector("#chat .chat-title").firstChild.textContent = cody ? "LARGE CODY " : "SARA AI ";
  $("chatInput").placeholder = cody ? "कोड, design या video का idea लिखें..." : "Message SARA...";
}
function ask(text) { showPage("chat"); $("chatWelcome").classList.add("hidden"); $("chatInput").value = text; $("chatInput").focus(); }

/* All model text is escaped before any formatting is added. */
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function button(label, fn) { const b = document.createElement("button"); b.className = "tool-btn"; b.textContent = label; b.onclick = fn; return b; }
function copyText(t) {
  const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select();
  const ok = document.execCommand("copy"); a.remove(); toast(ok ? "Copied" : "Copy नहीं हो पाया");
}
function render(body, text) {
  text.split("```").forEach((part, i) => {
    if (i % 2) {
      const code = part.slice(part.indexOf("\n") + 1);
      const pre = document.createElement("pre"); pre.textContent = code;
      const head = document.createElement("div"); head.className = "codehead";
      const lang = document.createElement("span"); lang.textContent = part.slice(0, Math.max(0, part.indexOf("\n"))).trim() || "code";
      head.append(lang, button("Copy code", () => copyText(code))); body.append(head, pre);
    } else if (part.trim()) {
      const d = document.createElement("div");
      d.innerHTML = esc(part.trim()).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/^#{1,4} (.+)$/gm, "<b>$1</b>").replace(/\n/g, "<br>");
      body.append(d);
    }
  });
}
function bubble(type) {
  const box = document.createElement("div"); box.className = "message " + type;
  const label = document.createElement("div"); label.className = "message-label"; label.textContent = type === "user" ? "YOU" : "SARA HLM";
  const body = document.createElement("div"); box.append(label, body); $("messages").appendChild(box); return body;
}
function addMessage(text, type) {
  const body = bubble(type);
  if (type === "user") body.textContent = String(text);
  else {
    render(body, String(text));
    if (hasNative("speakText")) body.append(button("🔊 सुनें", () => callNative("speakText", String(text))));
  }
  scrollChat(); return body;
}

/* SARA Cloud. sbToken() comes from src/main.ts. */
async function saraCall(body) {
  const token = await window.sbToken();
  let r;
  try {
    r = await fetch(SB + "/functions/v1/sara-ai", { method: "POST",
      headers: { apikey: SB_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) { throw new Error("Internet connection check करें।"); }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error((d.error && d.error.message) || d.message || "Error " + r.status);
  }
  return r;
}
async function askModel() {
  const system = (cody ? CODY : SYSTEM) + (pref("hindiMode") ? " Always reply in Hindi." : "");
  const messages = [{ role: "system", content: system }].concat(history.slice(-20).map((t) => ({ role: t.role, content: t.text.slice(0, 50000) })));
  while (messages.length > 2 && JSON.stringify(messages).length > 100000) messages.splice(1, 1);
  const request = { task: "chat", max_tokens: cody ? 32768 : 16384, quality: cody ? "high" : "fast", grounding: pref("researchMode") };
  const file = attachment;
  const d = await (await saraCall({ ...request, messages, ...(file ? { attachment: file, grounding: false } : {}) })).json();
  if (file === attachment) clearAttachment();
  let answer = d.answer || "";
  // A long program can be cut off mid file: ask for the rest and join it.
  for (let i = 0; cody && i < 3 && (answer.split("```").length % 2 === 0); i++) {
    const more = await (await saraCall({ ...request, grounding: false, messages: messages.concat(
      { role: "assistant", content: answer.slice(-40000) },
      { role: "user", content: "Your reply was cut off. Continue from the exact next character. Do not repeat anything and do not open a new code fence." }) })).json();
    if (!more.answer) break;
    answer += more.answer.replace(/^\s*```[a-z]*\n/i, "");
  }
  const sources = (d.sources || []).slice(0, 5).map((s) => "\n- " + s.title + ": " + s.uri).join("");
  return answer + (sources ? "\n\nSources:" + sources : "");
}
function setBusy(on) {
  busy = on; setOrbState(on ? "thinking" : "", on ? "SARA IS THINKING" : "SARA IS READY");
  $("chatStatus").textContent = on ? "Thinking..." : "Your assistant";
  const old = $("typing"); if (old) old.remove();
  if (on) {
    const t = document.createElement("div"); t.id = "typing"; t.className = "typing"; t.innerHTML = "<i></i><i></i><i></i>";
    $("messages").appendChild(t); scrollChat();
  }
}
/* One entry point for chat, code, image and video. */
async function sendMessage(text) {
  showPage("chat"); $("chatWelcome").classList.add("hidden");
  if (busy) { toast("पिछला जवाब आ रहा है, थोड़ा रुकें।"); $("chatInput").value = text; return; }
  addMessage(text, "user");
  const making = !attachment && /(bana|generate|बना|create|build|make)/i.test(text) && !/(how |kaise|कैसे|website|web ?site|app|game|software|code|वेबसाइट|ऐप)/i.test(text);
  if (making && /(video|वीडियो)/i.test(text)) return makeVideo(text);
  if (making && /(image|photo|picture|फोटो|इमेज)/i.test(text)) return makeImage(text);
  const mine = session;
  history.push({ role: "user", text });
  setBusy(true);
  try {
    const answer = await askModel();
    if (mine !== session) return;
    if (!answer) throw new Error("खाली जवाब मिला। दोबारा पूछें।");
    history.push({ role: "assistant", text: answer });
    addMessage(answer, "sara");
    if (autoSpeak && !liveActive) callNative("speakText", answer);
  } catch (e) { if (mine === session) { history.pop(); addMessage(e.message, "sara"); } }
  finally { setBusy(false); }
}
async function makeImage(prompt) {
  const body = bubble("sara"); setBusy(true); body.textContent = "Image बन रही है..."; scrollChat();
  try {
    const d = await (await saraCall({ task: "image", prompt })).json();
    const img = new Image(); img.src = "data:" + d.mime + ";base64," + d.data; img.onload = scrollChat; body.textContent = ""; body.append(img);
  } catch (e) { freeImage(prompt, body, e.message); }
  finally { setBusy(false); scrollChat(); }
}
/* Backup image service that needs no key (third party, may add a small logo). */
function freeImage(prompt, body, reason) {
  body.textContent = "Free server से image बन रही है, एक मिनट तक लग सकता है...";
  const img = new Image();
  img.onload = () => { body.textContent = ""; body.append(img); scrollChat(); };
  img.onerror = () => { body.textContent = reason + " Free server भी busy है, एक मिनट बाद कोशिश करें।"; };
  img.src = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt.slice(0, 800)) + "?width=768&height=768&seed=" + Date.now() % 100000;
}
async function makeVideo(prompt) {
  const body = bubble("sara"); setBusy(true); body.textContent = "Video बन रहा है, कुछ मिनट लग सकते हैं..."; scrollChat();
  try {
    const job = await (await saraCall({ task: "video", prompt })).json();
    const ref = { operation: job.operation, slot: job.slot };
    let done = false;
    for (let i = 0; !done && i < 90; i++) {
      await new Promise((r) => setTimeout(r, i ? 8000 : 3000));
      done = (await (await saraCall({ task: "video_status", ...ref })).json()).done;
    }
    if (!done) throw new Error("Video बनने में बहुत देर हो गई।");
    const video = document.createElement("video"); video.controls = true; video.playsInline = true;
    video.src = URL.createObjectURL(await (await saraCall({ task: "video_fetch", ...ref })).blob());
    body.textContent = ""; body.append(video);
  } catch (e) { body.textContent = e.message; }
  finally { setBusy(false); scrollChat(); }
}
function sendHome() {
  const t = $("homeInput").value.trim(); if (!t) return; $("homeInput").value = ""; sendMessage(t);
}
function sendChat() {
  const t = $("chatInput").value.trim(); if (!t) return; $("chatInput").value = ""; sendMessage(t);
}
function clearChat() {
  session++; history = []; $("messages").innerHTML = ""; $("chatWelcome").classList.remove("hidden"); toast("Chat cleared.");
}
function generateImage() {
  const prompt = $("imagePrompt").value.trim(); if (!prompt) return toast("पहले लिखें कि कैसी image चाहिए।");
  if (busy) return toast("पिछला काम चल रहा है।");
  showPage("chat"); $("chatWelcome").classList.add("hidden"); addMessage(prompt, "user");
  makeImage(prompt + ". Style: " + imageStyle + ". Aspect: " + imageSize + ".");
}
function chooseOption(btn, group) {
  document.querySelectorAll("#" + group + " .option").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  if (group === "sizes") imageSize = btn.textContent.trim(); else imageStyle = btn.textContent.trim();
}
/* A picture sent along with the next message ("make a site like this"). */
function pickAttachment() {
  const input = document.createElement("input"); input.type = "file"; input.accept = "image/*";
  input.onchange = async () => {
    if (!input.files[0]) return;
    try {
      const bitmap = await createImageBitmap(input.files[0]);
      const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas"); canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.85);
      clearAttachment();
      attachment = { mimeType: "image/jpeg", dataBase64: url.split(",")[1] };
      const chip = document.createElement("button"); chip.id = "attached"; chip.className = "attached";
      chip.innerHTML = '<img alt=""> फ़ोटो जुड़ी है ✕'; chip.querySelector("img").src = url; chip.onclick = clearAttachment;
      $("chatInput").before(chip);
    } catch (e) { toast("यह फ़ोटो नहीं खुली।"); }
  };
  input.click();
}
function clearAttachment() { attachment = null; const chip = $("attached"); if (chip) chip.remove(); }
function voiceTyping() { if (hasNative("startVoiceTyping")) callNative("startVoiceTyping"); else toast("Voice सिर्फ़ Android app में चलती है।"); }

/* Live voice (the listening loop is in src/main.ts). */
function toggleLive() {
  if (liveActive) return stopLive();
  if (!hasNative("startBackgroundVoiceService")) return toast("Live voice सिर्फ़ Android app में चलती है।");
  liveActive = true; $("liveButton").textContent = "Ⅱ"; $("liveOrb").classList.add("listening");
  callNative("startBackgroundVoiceService");
}
function stopLive() {
  liveActive = false; $("liveButton").textContent = "🎙";
  $("liveOrb").classList.remove("listening", "speaking"); $("liveStatus").textContent = "Conversation stopped";
  callNative("stopBackgroundVoiceService"); callNative("stopSpeaking");
}
function toggleMute() { callNative("stopSpeaking"); toast("आवाज़ रोक दी।"); }
function onVoiceServiceStatus(data) { $("liveStatus").textContent = data.status; }
function onLiveTranscript(text) { $("liveTranscript").textContent = String(text || ""); }
function onLiveSpeaking(active) {
  $("liveOrb").classList.toggle("speaking", !!active);
  $("liveOrb").classList.toggle("listening", !active && liveActive);
}
function refreshSettings() {}
function savePreference(name, value) {
  try { localStorage.setItem("sara_" + name, String(value)); } catch (e) {}
  if (name === "autoSpeak") autoSpeak = !!value;
  $("preferenceStatus").textContent = "Saved.";
}

$("homeInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sendHome(); } });
$("chatInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); } });
(function () {
  setMode(cody);
  ["autoSpeak", "researchMode", "hindiMode"].forEach((id) => { $(id).checked = pref(id); });
  autoSpeak = pref("autoSpeak");
  try { Object.keys(localStorage).filter((k) => /^sara_(key_|provider|model_|voice)/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
  document.title = "SARA HLM | Large Technology";
  document.querySelector(".brand-mark").innerHTML = LOGO;
  document.querySelector(".brand div:last-child").firstChild.textContent = " SARA HLM ";
  const splash = document.createElement("div"); splash.id = "splash"; splash.innerHTML = LOGO + "<div>SARA HLM</div>"; $("app").appendChild(splash);
  setTimeout(() => splash.remove(), 2300);
  document.querySelector(".mini-orb").outerHTML = '<div style="width:96px;margin:0 auto 14px;filter:drop-shadow(0 0 18px #9b4dff)">' + LOGO.replace(/\blg\b/g, "lg2") + "</div>";
})();
