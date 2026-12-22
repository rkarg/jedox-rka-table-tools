// Range selection in the report, live refresh, commands. Runs in every Jedox frame.
//
// Select mode (toolbar button, Alt+Shift+T or report link; Esc to leave):
//   drag             add all cells inside the box
//   click            toggle one cell
//   Shift+click      add the range from the last clicked cell
//   Ctrl+drag        remove the cells inside the box
(() => {
  if (window.__jttLoaded) return;
  window.__jttLoaded = true;
  const JTT = globalThis.JTT, C = JTT.cells;
  const hasChrome = typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id;

  const state = {
    open: false, active: false,
    picked: new Map(),        // cell key -> { el, snap }; empty cells inside a box are kept, but not highlighted
    anchor: null, hover: null, drag: null, stale: 0,
    filters: new Map(), sorts: [], total: "sum", header: "auto",
    read: "auto",             // number format of the report: auto | en-US | de-DE (not saved, differs per report)
    locale: /^de|^at|^ch/i.test(navigator.language) ? "de-DE" : "en-US",   // output
    dashIsZero: true, exact: true,
  };
  let grid = null;

  const style = document.createElement("style");
  style.textContent = `
    .jtt-hover { outline: 2px dashed #1a73e8 !important; outline-offset: -2px; }
    .jtt-sel   { outline: 1px solid #1a73e8 !important; outline-offset: -1px;
                 box-shadow: inset 0 0 0 9999px rgba(26,115,232,.16) !important; }
    .jtt-active, .jtt-active * { cursor: crosshair !important; user-select: none !important; }
    .jtt-band  { position: fixed; z-index: 2147483646; border: 1px solid #1a73e8;
                 background: rgba(26,115,232,.12); pointer-events: none; }`;
  (document.head || document.documentElement).appendChild(style);

  // ---------- picked cells ----------
  const mark = (el, on) => el.classList.toggle("jtt-sel", on && !C.isEmpty(el));

  function pick(els, on) {
    const infos = C.lookup(els);
    for (const el of els) {
      const info = infos.get(el), key = C.keyOf(el, info);
      if (on) { state.picked.set(key, { el, snap: C.snapshot(el, info) }); mark(el, true); }
      else { state.picked.delete(key); mark(el, false); }
    }
  }

  // Jedox rebuilds or recycles cells after recalculation, combobox changes and scrolling.
  // Find every picked cell again by its coordinates and read it anew.
  function refresh() {
    const els = C.all(), infos = C.lookup(els), now = new Map();
    for (const el of els) now.set(C.keyOf(el, infos.get(el)), el);
    const keep = new Set();
    state.stale = 0;
    for (const [key, p] of state.picked) {
      const el = now.get(key);
      if (el) { p.el = el; p.snap = C.snapshot(el, infos.get(el)); mark(el, true); keep.add(el); }
      else if (key[0] === "u") state.picked.delete(key);   // unmapped cell is gone for good
      else if (p.snap.text) state.stale++;
    }
    document.querySelectorAll(".jtt-sel").forEach((el) => { if (!keep.has(el)) el.classList.remove("jtt-sel"); });
  }

  function clear() {
    document.querySelectorAll(".jtt-sel").forEach((el) => el.classList.remove("jtt-sel"));
    state.picked.clear(); state.filters.clear(); state.sorts = [];
    state.anchor = null; state.stale = 0; state.header = "auto";
    if (grid) grid.closeMenu();
    changed();
  }

  // Rebuild the table from the picked cells.
  function changed() {
    if (!state.open) return;   // live updates must never reopen a closed window
    if (!grid) grid = JTT.createGrid({ state, setActive, clear, close, changed, saved });
    grid.show(true);
    const snaps = [...state.picked.values()].map((p) => p.snap);
    grid.draw(snaps.length ? JTT.model.build(snaps, {
      read: state.read, dashIsZero: state.dashIsZero, exact: state.exact, header: state.header,
      pageTexts: () => C.all().map((el) => el.textContent),
    }) : null);
  }

  // Close = select mode off, highlights removed, window stays closed until switched on again.
  function close() {
    clear();
    setActive(false);
    state.open = false;
    if (grid) grid.show(false);
  }

  function setActive(on) {
    state.active = on;
    if (on) state.open = true;
    document.documentElement.classList.toggle("jtt-active", on);
    if (!on) { if (state.hover) state.hover.classList.remove("jtt-hover"); state.hover = null; if (state.drag && state.drag.band) state.drag.band.remove(); state.drag = null; }
    changed();
  }

  // ---------- mouse ----------
  function cellsInRect(x1, y1, x2, y2) {
    const L = Math.min(x1, x2), R = Math.max(x1, x2), T = Math.min(y1, y2), B = Math.max(y1, y2);
    return C.all().filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.height && r.left < R && r.right > L && r.top < B && r.bottom > T;
    });
  }
  const centre = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const inWindow = (e) => grid && e.composedPath().includes(grid.host);
  // Capture phase: while select mode is on, Jedox does not start editing or fire links.
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };

  addEventListener("mouseover", (e) => {
    if (!state.active) return;
    let c = inWindow(e) ? null : C.at(e.target);
    if (c && C.isEmpty(c)) c = null;
    if (c === state.hover) return;
    if (state.hover) state.hover.classList.remove("jtt-hover");
    state.hover = c;
    if (c) c.classList.add("jtt-hover");
  }, true);

  addEventListener("mousedown", (e) => {
    if (!state.active || e.button !== 0 || inWindow(e)) return;
    swallow(e);
    if (grid) grid.closeMenu();
    state.drag = { x: e.clientX, y: e.clientY, band: null, remove: e.ctrlKey || e.metaKey, shift: e.shiftKey, target: C.at(e.target) };
  }, true);

  addEventListener("mousemove", (e) => {
    const d = state.drag;
    if (!state.active || !d) return;
    if (!d.band && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    if (!d.band) { d.band = document.createElement("div"); d.band.className = "jtt-band"; document.documentElement.appendChild(d.band); }
    Object.assign(d.band.style, {
      left: Math.min(d.x, e.clientX) + "px", top: Math.min(d.y, e.clientY) + "px",
      width: Math.abs(e.clientX - d.x) + "px", height: Math.abs(e.clientY - d.y) + "px",
    });
    swallow(e);
  }, true);

  addEventListener("mouseup", (e) => {
    const d = state.drag;
    if (!state.active || !d) return;
    swallow(e);
    state.drag = null;
    if (d.band) {
      d.band.remove();
      pick(cellsInRect(d.x, d.y, e.clientX, e.clientY), !d.remove);
    } else if (d.target) {
      if (d.shift && state.anchor && state.anchor.isConnected) {
        const [ax, ay] = centre(state.anchor), [bx, by] = centre(d.target);
        pick(cellsInRect(ax, ay, bx, by), true);
      } else if (!C.isEmpty(d.target)) {
        pick([d.target], !d.remove && !d.target.classList.contains("jtt-sel"));
      }
      if (!C.isEmpty(d.target)) state.anchor = d.target;
    }
    changed();
  }, true);

  for (const t of ["click", "dblclick", "contextmenu"]) {
    addEventListener(t, (e) => { if (state.active && !inWindow(e) && C.at(e.target)) swallow(e); }, true);
  }

  // ---------- keyboard ----------
  // Keys typed in the window must not reach Jedox (it would start editing a cell).
  // Stopping the event does not stop the browser from typing into the field.
  for (const t of ["keydown", "keypress", "keyup"]) {
    addEventListener(t, (e) => {
      const copyKey = (e.ctrlKey || e.metaKey) && e.code === "KeyC";
      if (grid && inWindow(e)) {
        e.stopImmediatePropagation();
        if (t !== "keydown") return;
        if (e.key === "Escape") { e.preventDefault(); if (grid.menuOpen()) grid.closeMenu(); else if (state.active) setActive(false); }
        else if (e.key === "Enter" && grid.menuOpen() && !grid.focusIsButton()) { e.preventDefault(); grid.applyMenu(); }
        else if (copyKey && !grid.typing()) { e.preventDefault(); grid.copy(); }
        return;
      }
      if (t !== "keydown" || !state.active) return;
      if (e.key === "Escape") { swallow(e); setActive(false); }
      else if (copyKey && state.picked.size) { swallow(e); grid.copy(); }
    }, true);
  }

  // ---------- live update ----------
  let timer = 0;
  new MutationObserver(() => {
    if (!state.open || !state.picked.size || timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (!state.open || !state.picked.size || state.drag) return;
      const before = JSON.stringify([...state.picked].map(([k, p]) => [k, p.snap.text, p.snap.info.v])) + state.stale;
      refresh();
      if (before !== JSON.stringify([...state.picked].map(([k, p]) => [k, p.snap.text, p.snap.info.v])) + state.stale) changed();
    }, 200);
  }).observe(document.documentElement, { subtree: true, characterData: true, childList: true });

  // ---------- commands (toolbar, shortcut, report link) ----------
  // Only a frame that actually shows Jedox cells reacts.
  function frameIsShown() {
    if (!innerWidth || !innerHeight) return false;
    return C.all().some((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.height && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    });
  }
  function command(cmd) {
    if (!frameIsShown()) return;
    setActive(cmd === "on" ? true : cmd === "off" ? false : !state.active);
  }
  // from bridge.js: report link with #jtt=on|off|toggle
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || e.data.__jtt !== "cmd") return;
    command(e.data.cmd);
  });
  // Marker so the help page can see that the extension is installed.
  if (hasChrome) document.documentElement.setAttribute("data-jtt-version", chrome.runtime.getManifest().version);

  function saved() {
    if (hasChrome) chrome.storage.sync.set({ locale: state.locale, dashIsZero: state.dashIsZero, exact: state.exact });
  }
  if (hasChrome) {
    chrome.storage.sync.get(["locale", "dashIsZero", "exact"], (v) => {
      if (v.locale) state.locale = v.locale;
      if (typeof v.dashIsZero === "boolean") state.dashIsZero = v.dashIsZero;
      if (typeof v.exact === "boolean") state.exact = v.exact;
    });
    chrome.runtime.onMessage.addListener((msg) => { if (msg.type === "jtt-toggle") command("toggle"); });
  }

  JTT.app = { state, pick, refresh, changed, clear, close, setActive, command, get grid() { return grid; } };
})();
