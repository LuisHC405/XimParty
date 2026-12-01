export function createVideoTiles({$, getCall, getCameraMirror, relabelPeers, note}) {
function addTile(stream, label, local, audioOnly, peer, sourceType = "") {
  if (audioOnly) return;
  if (getCall().tiles[stream.id]) return;
  const t = document.createElement("div"); t.className = "tile";
  const v = document.createElement("video"); v.autoplay = true; v.playsInline = true; v.muted = true; v.srcObject = stream;
  v.classList.toggle("mirrored", local && sourceType === "cam" && getCameraMirror());
  const s = document.createElement("span"); s.textContent = label;
  const focusButton = document.createElement("button");
  focusButton.type = "button";
  focusButton.className = "tile-focus";
  focusButton.textContent = "⛶";
  focusButton.title = "Ampliar esta transmissão";
  focusButton.setAttribute("aria-label", "Ampliar esta transmissão");
  focusButton.setAttribute("aria-pressed", "false");
  focusButton.addEventListener("click", () => toggleTileFocus(stream.id));
  const fullscreenButton = document.createElement("button");
  fullscreenButton.type = "button";
  fullscreenButton.className = "tile-fullscreen";
  fullscreenButton.textContent = "MAX";
  fullscreenButton.title = "Abrir esta transmissão em tela cheia";
  fullscreenButton.setAttribute("aria-label", fullscreenButton.title);
  fullscreenButton.setAttribute("aria-pressed", "false");
  fullscreenButton.addEventListener("click", () => toggleTileFullscreen(stream.id));
  let controlsTimeout = 0;
  const hideControls = () => {
    window.clearTimeout(controlsTimeout);
    if (!t.matches(":focus-within")) t.classList.remove("controls-visible");
  };
  const showControls = () => {
    t.classList.add("controls-visible");
    window.clearTimeout(controlsTimeout);
    if (!t.matches(":focus-within")) controlsTimeout = window.setTimeout(hideControls, 2200);
  };
  t.addEventListener("pointerenter", showControls);
  t.addEventListener("pointermove", showControls);
  t.addEventListener("pointerleave", event => {
    if (event.pointerType === "touch") showControls();
    else hideControls();
  });
  t.addEventListener("focusin", () => {
    window.clearTimeout(controlsTimeout);
    t.classList.add("controls-visible");
  });
  t.addEventListener("focusout", event => {
    if (t.contains(event.relatedTarget)) return;
    if (t.matches(":hover")) showControls();
    else hideControls();
  });
  t.append(v, s, focusButton, fullscreenButton); $("#grid").append(t);
  getCall().tiles[stream.id] = {el: t, label: s, video: v, sourceType, focusButton, fullscreenButton, peer, local};
  syncTileFocus();
  syncTileFullscreen();
  relabelPeers();
}
function rmTile(id) {
  const t = getCall() && getCall().tiles[id];
  if (!t) return;
  if (document.fullscreenElement === t.el) void document.exitFullscreen().catch(() => {});
  if (getCall().focusedTileId === id) getCall().focusedTileId = null;
  t.el.remove(); delete getCall().tiles[id];
  syncTileFocus();
}
function toggleTileFocus(id) {
  if (!getCall() || !getCall().tiles[id]) return;
  getCall().focusedTileId = getCall().focusedTileId === id ? null : id;
  syncTileFocus();
}
async function toggleTileFullscreen(id) {
  const tile = getCall() && getCall().tiles[id];
  if (!tile) return;
  try {
    if (document.fullscreenElement === tile.el) await document.exitFullscreen();
    else await tile.el.requestFullscreen();
  } catch (error) {
    console.warn("Não foi possível abrir a transmissão em tela cheia.", error);
    note("O navegador não permitiu abrir esta transmissão em tela cheia.");
  }
}
function syncTileFullscreen() {
  if (!getCall()) return;
  Object.values(getCall().tiles).forEach(tile => {
    const active = document.fullscreenElement === tile.el;
    tile.fullscreenButton.textContent = active ? "Sair" : "MAX";
    tile.fullscreenButton.title = active ? "Sair da tela cheia (Esc)" : "Abrir esta transmissão em tela cheia";
    tile.fullscreenButton.setAttribute("aria-label", tile.fullscreenButton.title);
    tile.fullscreenButton.setAttribute("aria-pressed", String(active));
  });
}
document.addEventListener("fullscreenchange", syncTileFullscreen);
function syncTileFocus() {
  const grid = $("#grid");
  const focusedId = getCall() && getCall().tiles[getCall().focusedTileId] ? getCall().focusedTileId : null;
  grid.classList.toggle("focused-layout", !!focusedId);
  if (!getCall()) {
    grid.classList.remove("only-focused");
    grid.style.removeProperty("--thumb-count");
    return;
  }
  const tileCount = Object.keys(getCall().tiles).length;
  grid.classList.toggle("only-focused", !!focusedId && tileCount === 1);
  grid.style.removeProperty("--thumb-count");
  let rail = grid.querySelector(".tile-rail");
  if (focusedId && tileCount > 1) {
    if (!rail) {
      rail = document.createElement("div");
      rail.className = "tile-rail";
      grid.append(rail);
    }
    const focusedTile = getCall().tiles[focusedId].el;
    if (focusedTile.parentElement !== grid) grid.insertBefore(focusedTile, rail);
    Object.entries(getCall().tiles).forEach(([id, tile]) => {
      if (id !== focusedId) rail.append(tile.el);
    });
  } else if (focusedId) {
    if (rail) rail.remove();
    const focusedTile = getCall().tiles[focusedId].el;
    if (focusedTile.parentElement !== grid) grid.append(focusedTile);
  } else if (rail) {
    Object.values(getCall().tiles).forEach(tile => grid.insertBefore(tile.el, rail));
    rail.remove();
  }
  Object.entries(getCall().tiles).forEach(([id, tile]) => {
    const focused = id === focusedId;
    tile.el.classList.toggle("focused", focused);
    tile.focusButton.textContent = focused ? "↙" : "⛶";
    tile.focusButton.title = focused ? "Voltar à grade de transmissões" : "Ampliar esta transmissão";
    tile.focusButton.setAttribute("aria-label", tile.focusButton.title);
    tile.focusButton.setAttribute("aria-pressed", String(focused));
  });
}
  return {addTile, removeTile: rmTile, syncFocus: syncTileFocus};
}
