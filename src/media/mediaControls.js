export function createMediaControls({$, getCall, setCall, preferences, voice, tiles, accounts, soundboard, note, openText}) {
  const userPreferences = preferences.userPreferences, savePrefs = preferences.savePrefs, buildMic = preferences.buildMic;
  let cameraMirrorTask = Promise.resolve();
function setBtn(id, on, label) {
  const b = $(id); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.textContent = label;
  if (id === "#bmic") { const m = $("#vmic"); m.classList.toggle("on", on); m.setAttribute("aria-pressed", String(on)); m.textContent = label; }
}
function addLocal(kind, stream) {
  getCall()[kind] = stream;
  Object.values(getCall().pcs).forEach(pc => voice.addStream(pc, stream));
  tiles.addTile(stream, kind === "cam" ? "Você (câmera)" : "Você (tela)", true, false, null, kind);
  stream.getVideoTracks()[0].onended = () => stopLocal(kind);
  voice.updatePresence();
}
function stopLocal(kind) {
  const s = getCall() && getCall()[kind]; if (!s) return;
  const streams = kind === "cam" && getCall().camMirrorOutput ? [s, getCall().camMirrorOutput.stream] : [s];
  Object.values(getCall().pcs).forEach(pc => streams.forEach(stream => stream.getTracks().forEach(track => { const sender = pc._snd[track.id]; if (sender) { try { pc.removeTrack(sender); } catch (e) {} delete pc._snd[track.id]; } })));
  if (kind === "cam") releaseCameraMirrorOutput(getCall());
  s.getTracks().forEach(t => t.stop()); tiles.removeTile(s.id); getCall()[kind] = null;
  setBtn(kind === "cam" ? "#bcam" : "#bscr", false, kind === "cam" ? "Câmera" : "Compartilhar tela");
  voice.updatePresence();
}
async function refreshCameraDevices() {
  const select = $("#cameraDevice");
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    $("#cameraInfo").textContent = "A lista de câmeras requer uma conexão segura (HTTPS ou localhost).";
    return;
  }
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === "videoinput");
    const options = [new Option("Câmera padrão", "")];
    devices.forEach((device, index) => options.push(new Option(device.label || ("Câmera " + (index + 1)), device.deviceId)));
    select.replaceChildren(...options);
    if (userPreferences.cameraDevice && devices.some(device => device.deviceId === userPreferences.cameraDevice)) select.value = userPreferences.cameraDevice;
    else {
      userPreferences.cameraDevice = "";
      select.value = "";
      savePrefs();
    }
    $("#cameraInfo").textContent = devices.length ? devices.length + (devices.length === 1 ? " câmera detectada." : " câmeras detectadas.") : "Nenhuma câmera detectada.";
  } catch (error) {
    $("#cameraInfo").textContent = "Não foi possível listar as câmeras neste navegador.";
  }
}
async function startCamera() {
  if (!getCall()) return;
  const currentCall = getCall(), quality = voice.q();
  const height = Number(userPreferences.cameraResolution) || quality.h;
  const width = Number(userPreferences.cameraResolution) ? Math.round(height * 16 / 9) : quality.w;
  const frameRate = Number(userPreferences.cameraFps) || quality.fps;
  const video = {width: {ideal: width}, height: {ideal: height}, frameRate: {ideal: frameRate}};
  if (userPreferences.cameraDevice) video.deviceId = {exact: userPreferences.cameraDevice};
  if (currentCall.cam) stopLocal("cam");
  let cameraStream = null;
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({video});
    if (getCall() !== currentCall) { cameraStream.getTracks().forEach(track => track.stop()); return; }
    cameraStream.getVideoTracks()[0].contentHint = "motion";
    addLocal("cam", cameraStream);
    setBtn("#bcam", true, "Câmera: ligada");
    note("");
    await refreshCameraDevices();
    syncCameraPreview();
    if (userPreferences.cameraMirrorRemote) await queueCameraMirror(true);
  } catch (error) {
    console.error("Falha ao iniciar ou configurar a câmera:", error);
    const captureIsActive = cameraStream && getCall() === currentCall && currentCall.cam === cameraStream &&
      cameraStream.getVideoTracks().some(track => track.readyState === "live");
    if (captureIsActive) {
      setBtn("#bcam", true, "Câmera: ligada");
      note("");
      return;
    }
    if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    setBtn("#bcam", false, "Câmera");
    note(errText(error, "a câmera"));
  }
}
function syncCameraPreview() {
  if (!getCall()) return;
  Object.values(getCall().tiles).forEach(tile => {
    if (tile.local && tile.sourceType === "cam") tile.video.classList.toggle("mirrored", userPreferences.cameraMirror);
  });
}
function cameraStreamForPeers() {
  return getCall() && getCall().camMirrorOutput ? getCall().camMirrorOutput.stream : (getCall() && getCall().cam);
}
function disposeCameraMirrorOutput(output) {
  if (!output) return;
  cancelAnimationFrame(output.frame);
  output.video.pause(); output.video.srcObject = null;
  output.stream.getTracks().forEach(track => track.stop());
}
function releaseCameraMirrorOutput(call = getCall()) {
  const output = call && call.camMirrorOutput;
  if (!output) return;
  disposeCameraMirrorOutput(output);
  call.camMirrorOutput = null;
}
function queueCameraMirror(enabled, rebuild = false) {
  cameraMirrorTask = cameraMirrorTask.then(() => setCameraMirrorRemote(enabled, rebuild)).catch(error => {
    console.error("Falha ao espelhar a camera enviada:", error);
    userPreferences.cameraMirrorRemote = false; $("#cameraMirrorRemote").checked = false; savePrefs();
    $("#cameraMirrorInfo").textContent = "Nao foi possivel espelhar a camera neste navegador; o envio normal foi mantido.";
  });
  return cameraMirrorTask;
}
async function setCameraMirrorRemote(enabled, rebuild = false) {
  const call = getCall();
  if (!call || !call.cam) {
    $("#cameraMirrorInfo").textContent = enabled ? "A opcao sera aplicada quando voce ligar a camera." : "A imagem enviada aos outros fica normal.";
    return;
  }
  const raw = call.cam, rawTrack = raw.getVideoTracks()[0], previousOutput = call.camMirrorOutput, oldStream = previousOutput && previousOutput.stream;
  let nextStream = raw, nextOutput = null;
  if (enabled && (!oldStream || rebuild)) {
    const settings = rawTrack.getSettings(), width = settings.width || 1280, height = settings.height || 720;
    const video = document.createElement("video"); video.muted = true; video.playsInline = true; video.srcObject = raw;
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context || !canvas.captureStream) throw new Error("canvas mirroring unavailable");
    await video.play();
    if (getCall() !== call || call.cam !== raw) { video.pause(); video.srcObject = null; return; }
    const fps = Math.min(60, Number(userPreferences.cameraFps) || voice.q().fps || 30);
    const stream = canvas.captureStream(fps), track = stream.getVideoTracks()[0];
    track.contentHint = rawTrack.contentHint || "motion";
    const draw = () => {
      if (getCall() !== call || call.cam !== raw || call.camMirrorOutput !== nextOutput) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        context.save(); context.translate(width, 0); context.scale(-1, 1); context.drawImage(video, 0, 0, width, height); context.restore();
      }
      nextOutput.frame = requestAnimationFrame(draw);
    };
    nextOutput = {video, canvas, stream, frame: 0};
    call.camMirrorOutput = nextOutput;
    nextOutput.frame = requestAnimationFrame(draw);
    nextStream = stream;
  } else if (enabled && oldStream) {
    $("#cameraMirrorInfo").textContent = "A camera enviada esta espelhada para todos.";
    return;
  }
  const oldTrack = oldStream ? oldStream.getVideoTracks()[0] : rawTrack;
  const nextTrack = nextStream.getVideoTracks()[0];
  if (!enabled) call.camMirrorOutput = null;
  for (const pc of Object.values(call.pcs)) {
    const sender = pc._snd[oldTrack.id] || pc._snd[rawTrack.id];
    if (!sender) continue;
    await sender.replaceTrack(nextTrack);
    delete pc._snd[oldTrack.id]; pc._snd[nextTrack.id] = sender;
  }
  if (!enabled) disposeCameraMirrorOutput(previousOutput);
  else if (previousOutput && rebuild) disposeCameraMirrorOutput(previousOutput);
  $("#cameraMirrorInfo").textContent = enabled ? "A camera enviada esta espelhada para todos." : "A imagem enviada aos outros fica normal.";
}
async function applyCameraSettings() {
  if (!getCall() || !getCall().cam) return;
  const quality = voice.q(), height = Number(userPreferences.cameraResolution) || quality.h;
  const width = Number(userPreferences.cameraResolution) ? Math.round(height * 16 / 9) : quality.w;
  const frameRate = Number(userPreferences.cameraFps) || quality.fps;
  try {
    await getCall().cam.getVideoTracks()[0].applyConstraints({width: {ideal: width}, height: {ideal: height}, frameRate: {ideal: frameRate}});
    if (userPreferences.cameraMirrorRemote) await queueCameraMirror(true, true);
    Object.values(getCall().pcs).forEach(voice.tune);
  } catch (error) {
    $("#cameraInfo").textContent = "A câmera não aceitou essa resolução ou taxa de quadros.";
  }
}
$("#bcam").onclick = () => {
  if (!getCall()) return;
  if (getCall().cam) stopLocal("cam");
  else void startCamera();
};
$("#cameraDevice").onchange = async event => {
  userPreferences.cameraDevice = event.target.value;
  savePrefs();
  if (getCall() && getCall().cam) await startCamera();
};
$("#cameraResolution").onchange = $("#cameraFps").onchange = event => {
  if (event.target.id === "cameraResolution") userPreferences.cameraResolution = +event.target.value;
  else userPreferences.cameraFps = +event.target.value;
  savePrefs();
  void applyCameraSettings();
};
$("#cameraMirrorRemote").onchange = event => {
  userPreferences.cameraMirrorRemote = event.target.checked;
  savePrefs();
  void queueCameraMirror(userPreferences.cameraMirrorRemote);
};
$("#cameraMirror").onchange = event => {
  userPreferences.cameraMirror = event.target.checked;
  savePrefs();
  syncCameraPreview();
};
$("#refreshCameras").onclick = () => void refreshCameraDevices();
$("#bscr").onclick = async () => {
  if (!getCall()) return;
  if (getCall().scr) return stopLocal("scr");
  const quality = voice.q();
  let screenStream = null;
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({video: {width: {ideal: quality.w}, height: {ideal: quality.h}, frameRate: {ideal: quality.fps}}, audio: $("#saud").checked});
    screenStream.getVideoTracks()[0].contentHint = $("#hint").value;
    addLocal("scr", screenStream);
    setBtn("#bscr", true, "Parar tela");
    note("");
  } catch (error) {
    console.error("Falha ao iniciar ou configurar a transmissão de tela:", error);
    const captureIsActive = screenStream && getCall() && getCall().scr === screenStream &&
      screenStream.getVideoTracks().some(track => track.readyState === "live");
    if (captureIsActive) {
      setBtn("#bscr", true, "Parar tela");
      note("");
      return;
    }
    if (screenStream) screenStream.getTracks().forEach(track => track.stop());
    note(errText(error, "a tela"));
  }
};
$("#bmic").onclick = () => {
  if (!getCall()) return;
  if (!getCall().mic) { getMic(); return; }
  getCall().micOn = !getCall().micOn; getCall().mic.getAudioTracks().forEach(t => t.enabled = getCall().micOn);
  setBtn("#bmic", getCall().micOn, "Mic: " + (getCall().micOn ? "ligado" : "mudo")); voice.updatePresence();
};
$("#hintslot").replaceWith($("#hint")); $("#qual").remove();
function effText() { const quality = voice.q(); $("#seteff").textContent = "Envio: " + quality.h + "p · " + quality.fps + " fps · até " + (quality.br / 1e6).toFixed(1) + " Mbps"; }
function closeSet() { $("#setp").classList.add("hide"); $("#bset").classList.remove("on"); $("#bset").setAttribute("aria-expanded", "false"); }
function selectSettingsTab(camera) {
  $("#tabTransmission").classList.toggle("on", !camera);
  $("#tabCamera").classList.toggle("on", camera);
  $("#tabTransmission").setAttribute("aria-selected", String(!camera));
  $("#tabCamera").setAttribute("aria-selected", String(camera));
  $("#paneTransmission").classList.toggle("hide", camera);
  $("#paneCamera").classList.toggle("hide", !camera);
  if (camera) {
    $("#cameraMirror").checked = userPreferences.cameraMirror;
    $("#cameraMirrorRemote").checked = userPreferences.cameraMirrorRemote;
    $("#cameraResolution").value = String(Number(userPreferences.cameraResolution) || 0);
    $("#cameraFps").value = String(Number(userPreferences.cameraFps) || 0);
    void refreshCameraDevices();
  }
}
$("#tabTransmission").onclick = () => selectSettingsTab(false);
$("#tabCamera").onclick = () => selectSettingsTab(true);
$("#bset").onclick = () => {
  const open = $("#setp").classList.contains("hide");
  if (!open) return closeSet();
  effText(); $("#setp").classList.remove("hide"); $("#bset").classList.add("on"); $("#bset").setAttribute("aria-expanded", "true");
  selectSettingsTab(false);
};
document.addEventListener("click", e => { if (!e.target.closest("#setp,#bset")) closeSet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSet(); });
async function applySettings() {
  if (!getCall()) return;
  const quality = voice.q();
  for (const s of [getCall().cam, getCall().scr]) {
    const t = s && s.getVideoTracks()[0]; if (!t) continue;
    if (s === getCall().scr) t.contentHint = $("#hint").value;
    const camera = s === getCall().cam;
    const height = camera ? Number(userPreferences.cameraResolution) || quality.h : quality.h;
    const width = camera && Number(userPreferences.cameraResolution) ? Math.round(height * 16 / 9) : quality.w;
    const frameRate = camera ? Number(userPreferences.cameraFps) || quality.fps : quality.fps;
    try { await t.applyConstraints({width: {ideal: width}, height: {ideal: height}, frameRate: {ideal: frameRate}}); } catch (e) {}
  }
  Object.values(getCall().pcs).forEach(voice.tune);
}
$("#res").onchange = $("#fps").onchange = $("#br").onchange = $("#hint").onchange = () => { effText(); applySettings(); };
$("#saud").onchange = () => {
  $("#sethint").textContent = "";
  const t = getCall() && getCall().scr ? getCall().scr.getAudioTracks() : null; if (!t) return;
  if (t.length) t.forEach(x => x.enabled = $("#saud").checked);
  else if ($("#saud").checked) $("#sethint").textContent = "Esta tela foi iniciada sem áudio. Pare e compartilhe de novo para incluir o som.";
};
function leave() {
  if (!getCall()) return;
  if (document.fullscreenElement && $("#grid").contains(document.fullscreenElement)) {
    void document.exitFullscreen().catch(() => {});
  }
  closeSet(); soundboard.cleanupCall(getCall()); clearInterval(getCall().timer); getCall().offs.forEach(f => f());
  clearInterval(getCall().gt); try { getCall().ac && getCall().ac.close(); } catch (e) {}
  releaseCameraMirrorOutput(getCall());
  [getCall().mic, getCall().raw, getCall().cam, getCall().scr].forEach(s => s && s.getTracks().forEach(t => t.stop()));
  Object.keys(getCall().pcs).forEach(peerId => getCall().pcs[peerId].close());
  document.querySelectorAll('audio[id^="a"]').forEach(a => a.remove());
  try { getCall().r.leave(); } catch (e) {}
  setCall(null); accounts.renderVoiceRoomMembers(); $("#grid").replaceChildren(); tiles.syncFocus(); $("#stat").textContent = ""; $("#vbar").replaceChildren(); note("");
  $("#vmini").classList.add("hide"); document.querySelectorAll(".ch.live").forEach(b => b.classList.remove("live")); accounts.setWhere("");
  setBtn("#bcam", false, "Câmera"); setBtn("#bscr", false, "Compartilhar tela"); setBtn("#bmic", true, "Mic: ligado");
}

/* ---------- tiles ---------- */
function errText(e, what) {
  const n = (e && e.name) || "";
  if (n === "NotAllowedError" || n === "SecurityError") return "O navegador bloqueou o acesso a " + what + ". Permita no ícone de permissões da barra de endereço ou abra esta página em uma aba própria do navegador. Se você só cancelou a seleção, ignore.";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "Nenhum dispositivo encontrado para " + what + ".";
  if (n === "NotReadableError") return "Outro programa está usando " + what + ".";
  return "Não foi possível acessar " + what + (n ? " (" + n + ")" : "") + ".";
}
async function getMic() {
  if (!getCall() || getCall().mic) return;
  const v = getCall();
  try {
    const raw = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: userPreferences.nr, noiseSuppression: userPreferences.nr, autoGainControl: userPreferences.agc}});
    if (getCall() !== v) { raw.getTracks().forEach(t => t.stop()); return; }
    const m = buildMic(v, raw);
    v.mic = m; m.getAudioTracks().forEach(t => t.enabled = v.micOn);
    Object.values(v.pcs).forEach(pc => voice.addStream(pc, m));
    setBtn("#bmic", v.micOn, "Mic: " + (v.micOn ? "ligado" : "mudo")); note(""); voice.updatePresence();
  } catch (e) { setBtn("#bmic", false, "Mic: sem acesso"); note(errText(e, "o microfone")); }
}
  return {leave, setBtn, getMic, cameraStreamForPeers, releaseCameraMirrorOutput, closeSettings: closeSet};
}


