import {createAudioLibrary} from "./audioLibrary.js";

export function createSoundboard({$, getCall, addStream}) {
  const audioLibrary = createAudioLibrary();
  let savedAudio = [], soundObjectUrl = null, loadedSoundId = null, soundContext = null, soundSource = null, soundGain = null;
const audioMimeByExtension = {
  mp3: "audio/mpeg", mpag: "audio/mpeg", mpeg: "audio/mpeg", mpg: "audio/mpeg", mpga: "audio/mpeg",
  mp2: "audio/mpeg", mp1: "audio/mpeg", wav: "audio/wav", wave: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg",
  opus: "audio/opus", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", webm: "audio/webm", weba: "audio/webm"
};
function showSavedAudio() {
  const select = $("#soundTrack"), previous = select.value;
  select.replaceChildren(new Option("Escolha um áudio", ""));
  savedAudio.forEach(track => select.add(new Option(track.name, track.id)));
  if (savedAudio.some(track => track.id === previous)) select.value = previous;
  else if (savedAudio.length) select.value = savedAudio[0].id;
  loadSelectedAudio();
  renderQuickAudioList();
}
function loadSelectedAudio() {
  const track = savedAudio.find(item => item.id === $("#soundTrack").value);
  if ((track && track.id) === loadedSoundId) return;
  const player = $("#soundPlayer"); player.pause();
  if (soundObjectUrl) URL.revokeObjectURL(soundObjectUrl);
  soundObjectUrl = track ? URL.createObjectURL(track.blob) : null;
  loadedSoundId = track ? track.id : null;
  player.src = soundObjectUrl || "";
  player.load();
  $("#soundDelete").disabled = !track;
  $("#soundPlay").disabled = !track;
  syncQuickAudioButtons();
}
function renderQuickAudioList() {
  const list = $("#quickAudioList");
  $("#quickAudioCount").textContent = String(savedAudio.length);
  if (!savedAudio.length) {
    const emptyMessage = document.createElement("div");
    emptyMessage.className = "quick-audio-empty";
    emptyMessage.textContent = "Nenhum áudio salvo. Adicione um nas preferências ⚙.";
    list.replaceChildren(emptyMessage);
    return;
  }
  list.replaceChildren(...savedAudio.map(track => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quick-audio-item";
    button.dataset.trackId = track.id;
    button.textContent = track.name;
    button.title = "Tocar " + track.name;
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => { void playSavedAudio(track.id); };
    return button;
  }));
  syncQuickAudioButtons();
}
function syncQuickAudioButtons() {
  const player = $("#soundPlayer");
  document.querySelectorAll(".quick-audio-item").forEach(button => {
    const isPlaying = button.dataset.trackId === loadedSoundId && !player.paused;
    button.classList.toggle("playing", isPlaying);
    button.setAttribute("aria-pressed", String(isPlaying));
  });
}
async function playSavedAudio(trackId) {
  const track = savedAudio.find(item => item.id === trackId);
  if (!track) return;
  const player = $("#soundPlayer");
  if (loadedSoundId === trackId && !player.paused) {
    player.pause();
    syncQuickAudioButtons();
    return;
  }
  $("#soundTrack").value = trackId;
  loadSelectedAudio();
  await attachSoundToCall();
  try {
    player.currentTime = 0;
    await player.play();
    if (!getCall()) $("#soundStatus").textContent = "Tocando apenas neste navegador. Entre em uma sala de voz para transmitir.";
  } catch (error) {
    $("#soundStatus").textContent = "Não foi possível reproduzir esse áudio.";
  }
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
function closeQuickAudioList() {
  $("#quickAudioList").classList.add("hide");
  $("#bsounds").classList.remove("on");
  $("#bsounds").setAttribute("aria-expanded", "false");
}
$("#bsounds").onclick = () => {
  const open = $("#quickAudioList").classList.contains("hide");
  if (!open) return closeQuickAudioList();
  $("#quickAudioList").classList.remove("hide");
  $("#bsounds").classList.add("on"); $("#bsounds").setAttribute("aria-expanded", "true");
};
$("#soundTrack").onchange = loadSelectedAudio;
$("#soundFile").onchange = async event => {
  const file = event.target.files[0]; event.target.value = ""; if (!file) return;
  const extension = file.name.split(".").pop().toLowerCase();
  const audioType = file.type && file.type.startsWith("audio/") ? file.type : audioMimeByExtension[extension];
  if (!audioType || !$("#soundPlayer").canPlayType(audioType)) {
    $("#soundStatus").textContent = "Formato não reconhecido ou não compatível com este navegador. Tente MP3/MPAG, WAV, OGG, Opus, M4A, AAC, FLAC ou WebM."; return;
  }
  if (file.size > 25 * 1024 * 1024) { $("#soundStatus").textContent = "O arquivo deve ter no m\u00e1ximo 25 MB."; return; }
  try {
    const record = {id: crypto.randomUUID(), name: file.name, type: audioType, size: file.size, blob: file, createdAt: Date.now()};
    await audioLibrary.save(record); savedAudio.push(record); showSavedAudio(); $("#soundTrack").value = record.id; loadSelectedAudio(); renderQuickAudioList();
    $("#soundStatus").textContent = "Áudio salvo neste navegador e pronto para tocar.";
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
  if (!$("#soundPlayer").src) { $("#soundStatus").textContent = "Adicione ou escolha um áudio primeiro."; return; }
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
$("#soundPlayer").addEventListener("pause", syncQuickAudioButtons);
$("#soundPlayer").addEventListener("ended", syncQuickAudioButtons);
document.addEventListener("click", event => { if (!event.target.closest("#quickAudioSection")) closeQuickAudioList(); });
void refreshSavedAudio();
  function cleanupCall(call) {
    $("#soundPlayer").pause(); $("#soundPlayer").currentTime = 0;
    syncQuickAudioButtons();
    if (call && call.soundDestination) {
      try { soundGain.disconnect(call.soundDestination); } catch (e) {}
      call.soundDestination.stream.getTracks().forEach(track => track.stop());
    }
  }
  return {attachToCall: attachSoundToCall, isPlaying: () => !$("#soundPlayer").paused, cleanupCall};
}

