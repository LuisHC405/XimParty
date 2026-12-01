export function createPreferences({$, getCall}) {
const ACC = [["Verde-azulado", "#0f766e", "#3bd4c1"], ["Azul", "#1d4ed8", "#8ab4ff"], ["Violeta", "#6d28d9", "#b79bff"], ["Rosa", "#be185d", "#ff8fbd"], ["Laranja", "#b45309", "#ffb454"], ["Verde", "#15803d", "#6fe39a"]];
const FONTS = [["Atkinson Hyperlegible", '"Atkinson Hyperlegible",system-ui,sans-serif'], ["Lexend", "Lexend,system-ui,sans-serif"], ["Sistema", 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'], ["Serifada", 'Georgia,"Times New Roman",serif'], ["Monoespa?ada", 'ui-monospace,"SF Mono",Consolas,monospace'], ["Segoe UI", '"Segoe UI Variable","Segoe UI",system-ui,sans-serif']];
const userPreferences = {theme: "black", acc: 0, font: 5, size: 87.5, vol: 100, sens: 100, nr: true, agc: true, cameraDevice: "", cameraResolution: 0, cameraFps: 0, cameraMirror: true, cameraMirrorRemote: false};
try { Object.assign(userPreferences, JSON.parse(localStorage.getItem("prefs") || "{}")); } catch (e) {}
const mq = matchMedia("(prefers-color-scheme: dark)");
const thr = () => userPreferences.sens >= 100 ? 0 : (100 - userPreferences.sens) / 100 * 0.05;
function savePrefs() { try { localStorage.setItem("prefs", JSON.stringify(userPreferences)); } catch (e) {} }
function applyTheme() {
  const r = document.documentElement;
  if (userPreferences.theme === "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", userPreferences.theme);
  const dark = userPreferences.theme === "dark" || userPreferences.theme === "black" || (userPreferences.theme === "auto" && mq.matches), a = ACC[userPreferences.acc] || ACC[0];
  r.style.setProperty("--accent", userPreferences.theme === "black" ? "#39d0bf" : (dark ? a[2] : a[1]));
  r.style.setProperty("--on-accent", userPreferences.theme === "black" ? "#111418" : "#fff");
  r.style.fontSize = userPreferences.size + "%"; document.body.style.fontFamily = (FONTS[userPreferences.font] || FONTS[0])[1];
}
mq.addEventListener("change", applyTheme);
function applyAudio(constraints) {
  if (!getCall()) return;
  if (getCall().vol) getCall().vol.gain.value = userPreferences.vol / 100;
  const t = constraints && getCall().raw && getCall().raw.getAudioTracks()[0];
  if (t) t.applyConstraints({echoCancellation: userPreferences.nr, noiseSuppression: userPreferences.nr, autoGainControl: userPreferences.agc}).catch(() => {});
}
function buildMic(v, raw) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const src = ac.createMediaStreamSource(raw), vol = ac.createGain(), an = ac.createAnalyser(), gate = ac.createGain(), dst = ac.createMediaStreamDestination();
    vol.gain.value = userPreferences.vol / 100; an.fftSize = 1024;
    src.connect(vol); vol.connect(an); vol.connect(gate); gate.connect(dst); ac.resume().catch(() => {});
    v.raw = raw; v.ac = ac; v.vol = vol;
    const buf = new Float32Array(an.fftSize); let open = true, hold = 0;
    v.gt = setInterval(() => {
      an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length);
      if (rms > thr()) { open = true; hold = 8; } else if (hold > 0) hold--; else open = false;
      gate.gain.setTargetAtTime(open ? 1 : 0, ac.currentTime, 0.03);
      if (!$("#prefs").classList.contains("hide")) $("#lvl i").style.width = Math.min(100, Math.round(Math.sqrt(rms) * 220)) + "%";
    }, 50);
    return dst.stream;
  } catch (e) { v.raw = raw; return raw; }
}
function renderAcc() {
  $("#pacc").replaceChildren(...ACC.map((a, i) => {
    const b = document.createElement("button"); b.type = "button"; b.style.background = a[1]; b.setAttribute("aria-label", a[0]);
    b.setAttribute("aria-pressed", String(i === userPreferences.acc)); b.className = i === userPreferences.acc ? "on" : "";
    b.onclick = () => { userPreferences.acc = i; upd(); renderAcc(); }; return b;
  }));
}
function labels() {
  $("#pvolv").textContent = userPreferences.vol + "%"; $("#psensv").textContent = userPreferences.sens >= 100 ? "máxima" : userPreferences.sens + "%";
  $("#lvt").style.left = Math.min(100, Math.round(Math.sqrt(thr()) * 220)) + "%"; $("#lvt").classList.toggle("hide", userPreferences.sens >= 100);
}
function upd(constraints) { savePrefs(); applyTheme(); applyAudio(constraints); labels(); }
const preferenceTabs = [
  {button: "#prefsTabAppearance", panel: "#prefsPanelAppearance"},
  {button: "#prefsTabMicrophone", panel: "#prefsPanelMicrophone"},
  {button: "#prefsTabAudio", panel: "#prefsPanelAudio"}
];
function selectPreferenceTab(index, moveFocus = false) {
  preferenceTabs.forEach((tab, tabIndex) => {
    const selected = tabIndex === index;
    const button = $(tab.button), panel = $(tab.panel);
    button.classList.toggle("on", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    panel.classList.toggle("hide", !selected);
    panel.hidden = !selected;
    if (selected && moveFocus) button.focus();
  });
}
preferenceTabs.forEach((tab, index) => { $(tab.button).onclick = () => selectPreferenceTab(index); });
$(".prefs-tabs").onkeydown = event => {
  const currentIndex = preferenceTabs.findIndex(tab => $(tab.button) === event.target);
  if (currentIndex < 0) return;
  let nextIndex = currentIndex;
  if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % preferenceTabs.length;
  else if (event.key === "ArrowLeft") nextIndex = (currentIndex + preferenceTabs.length - 1) % preferenceTabs.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = preferenceTabs.length - 1;
  else return;
  event.preventDefault();
  selectPreferenceTab(nextIndex, true);
};
FONTS.forEach((font, index) => { const fontOption = document.createElement("option"); fontOption.value = index; fontOption.textContent = font[0]; $("#pfont").append(fontOption); });
$("#ptheme").onchange = e => { userPreferences.theme = e.target.value; upd(); };
$("#pfont").onchange = e => { userPreferences.font = +e.target.value; upd(); };
$("#psize").onchange = e => { userPreferences.size = +e.target.value; upd(); };
$("#pvol").oninput = e => { userPreferences.vol = +e.target.value; upd(); };
$("#psens").oninput = e => { userPreferences.sens = +e.target.value; upd(); };
$("#pnr").onchange = e => { userPreferences.nr = e.target.checked; upd(true); };
$("#pagc").onchange = e => { userPreferences.agc = e.target.checked; upd(true); };
function openPrefs() {
  $("#ptheme").value = userPreferences.theme; $("#pfont").value = userPreferences.font; $("#psize").value = String(userPreferences.size);
  $("#pvol").value = userPreferences.vol; $("#psens").value = userPreferences.sens; $("#pnr").checked = userPreferences.nr; $("#pagc").checked = userPreferences.agc;
  renderAcc(); labels(); $("#prefs").classList.remove("hide"); $("#pclose").focus();
}
function closePrefs() { $("#prefs").classList.add("hide"); $("#bprefs").focus(); }
$("#bprefs").onclick = openPrefs;
$("#pclose").onclick = $("#pdone").onclick = closePrefs;
$("#prefs").onclick = e => { if (e.target.id === "prefs") closePrefs(); };
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#prefs").classList.contains("hide")) closePrefs(); });
  return {userPreferences, savePrefs, buildMic, applyAudio, applyTheme, openPrefs, closePrefs};
}

