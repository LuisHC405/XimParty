import {createAudioLibrary} from "./audioLibrary.js";

export function createSoundboard({$, getCall, addStream, closeSettings}) {
  const audioLibrary = createAudioLibrary();
  let savedAudio = [], soundObjectUrl = null, loadedSoundId = null, soundContext = null, soundSource = null, soundGain = null;
function showSavedAudio() {
  const select = $("#soundTrack"), previous = select.value;
  select.replaceChildren(new Option("Escolha um audio", ""));
  savedAudio.forEach(track => select.add(new Option(track.name, track.id)));
  if (savedAudio.some(track => track.id === previous)) select.value = previous;
  else if (savedAudio.length) select.value = savedAudio[0].id;
  loadSelectedAudio();
}
function loadSelectedAudio() {
  const track = savedAudio.find(item => item.id === $("#soundTrack").value);
  if ((track && track.id) === loadedSoundId) return;
  const player = $("#soundPlayer"); player.pause();
  if (soundObjectUrl) URL.revokeObjectURL(soundObjectUrl);
  soundObjectUrl = track ? URL.createObjectURL(track.blob) : null;
  loadedSoundId = track ? track.id : null;
  player.src = soundObjectUrl || "";
  $("#soundDelete").disabled = !track;
  $("#soundPlay").disabled = !track;
}
async function refreshSavedAudio() {
  try { savedAudio = await audioLibrary.list(); showSavedAudio(); }
  catch (error) { $("#soundStatus").textContent = "O navegador n\u00e3o conseguiu abrir a biblioteca de \u00e1udio."; }
}
async function attachSoundToCall() {
  if (!getCall()) { $("#soundStatus").textContent = "Entre em uma sala de voz para transmitir o \u00e1udio."; return false; }
  if (!$("#soundPlayer").src) return false;
  try {
    if (!soundContext) {
      soundContext = new (window.AudioContext || window.webkitAudioContext)();
      soundSource = soundContext.createMediaElementSource($("#soundPlayer"));
      soundGain = soundContext.createGain();
      soundGain.gain.value = Number($("#soundVolume").value) / 100;
      soundSource.connect(soundGain);
      soundGain.connect(soundContext.destination);
    }
    await soundContext.resume();
    if (!getCall().soundDestination) {
      getCall().soundDestination = soundContext.createMediaStreamDestination();
      getCall().soundStream = getCall().soundDestination.stream;
      soundGain.connect(getCall().soundDestination);
      Object.values(getCall().pcs).forEach(pc => addStream(pc, getCall().soundStream));
    }
    $("#soundStatus").textContent = "O \u00e1udio est\u00e1 tocando na chamada. Ajuste o volume pelo controle acima.";
    return true;
  } catch (error) {
    console.error("Falha ao enviar audio na chamada:", error);
    $("#soundStatus").textContent = "N\u00e3o foi poss\u00edvel enviar o \u00e1udio. Verifique se o navegador permite \u00e1udio e tente novamente.";
    return false;
  }
}
function closeSoundPanel() {
  $("#soundPanel").classList.add("hide");
  $("#bsounds").classList.remove("on");
  $("#bsounds").setAttribute("aria-expanded", "false");
}
$("#bsounds").onclick = () => {
  const open = $("#soundPanel").classList.contains("hide");
  if (!open) return closeSoundPanel();
  closeSettings(); $("#soundPanel").classList.remove("hide");
  $("#bsounds").classList.add("on"); $("#bsounds").setAttribute("aria-expanded", "true");
  void refreshSavedAudio();
};
$("#soundClose").onclick = closeSoundPanel;
$("#soundTrack").onchange = loadSelectedAudio;
$("#soundFile").onchange = async event => {
  const file = event.target.files[0]; event.target.value = ""; if (!file) return;
  if (!/\.mp3$/i.test(file.name) || (file.type && !["audio/mpeg", "audio/mp3"].includes(file.type))) {
    $("#soundStatus").textContent = "Escolha um arquivo MP3."; return;
  }
  if (file.size > 25 * 1024 * 1024) { $("#soundStatus").textContent = "O arquivo deve ter no m\u00e1ximo 25 MB."; return; }
  try {
    const record = {id: crypto.randomUUID(), name: file.name, type: "audio/mpeg", size: file.size, blob: file, createdAt: Date.now()};
    await audioLibrary.save(record); savedAudio.push(record); showSavedAudio(); $("#soundTrack").value = record.id; loadSelectedAudio();
    $("#soundStatus").textContent = "MP3 salvo neste navegador e pronto para tocar.";
  } catch (error) { $("#soundStatus").textContent = "N\u00e3o foi poss\u00edvel salvar. O armazenamento do navegador pode estar cheio."; }
};
$("#soundVolume").value = localStorage.getItem("soundVolume") || "80";
$("#soundVolumeValue").textContent = $("#soundVolume").value + "%";
$("#soundVolume").oninput = event => {
  const value = Number(event.target.value); $("#soundVolumeValue").textContent = value + "%";
  if (soundGain) soundGain.gain.setTargetAtTime(value / 100, soundContext.currentTime, 0.02);
  try { localStorage.setItem("soundVolume", String(value)); } catch (e) {}
};
$("#soundPlay").onclick = async () => {
  if (!$("#soundPlayer").src) { $("#soundStatus").textContent = "Adicione ou escolha um MP3 primeiro."; return; }
  const attached = await attachSoundToCall();
  try { await $("#soundPlayer").play(); if (!attached && !getCall()) $("#soundStatus").textContent = "Tocando apenas para voc\u00ea; entre em uma sala de voz para transmitir."; }
  catch (error) { $("#soundStatus").textContent = "N\u00e3o foi poss\u00edvel reproduzir esse arquivo."; }
};
$("#soundStop").onclick = () => { $("#soundPlayer").pause(); $("#soundPlayer").currentTime = 0; };
$("#soundDelete").onclick = async () => {
  const id = $("#soundTrack").value; if (!id) return;
  try { await audioLibrary.remove(id); savedAudio = savedAudio.filter(track => track.id !== id); showSavedAudio(); $("#soundStatus").textContent = "\u00c1udio removido deste navegador."; }
  catch (error) { $("#soundStatus").textContent = "N\u00e3o foi poss\u00edvel excluir esse \u00e1udio."; }
};
$("#soundPlayer").addEventListener("play", () => { if (getCall()) void attachSoundToCall(); });
document.addEventListener("click", event => { if (!event.target.closest("#soundPanel,#bsounds")) closeSoundPanel(); });
document.addEventListener("keydown", event => { if (event.key === "Escape") closeSoundPanel(); });
  function cleanupCall(call) {
    closeSoundPanel();
    $("#soundPlayer").pause(); $("#soundPlayer").currentTime = 0;
    if (call && call.soundDestination) {
      try { soundGain.disconnect(call.soundDestination); } catch (e) {}
      call.soundDestination.stream.getTracks().forEach(track => track.stop());
    }
  }
  return {attachToCall: attachSoundToCall, isPlaying: () => !$("#soundPlayer").paused, closePanel: closeSoundPanel, cleanupCall};
}

