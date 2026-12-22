// Jedox RKA Table Tools - page bridge (runs in the page's MAIN world).
//
// The isolated content script cannot see the page's `Jedox` object, so it asks this
// bridge. Protocol (synchronous, via shared DOM):
//   1. content.js sets  data-jtt-q  on the cell elements it wants to know about
//   2. content.js dispatches  "jtt-lookup"  on document
//   3. this bridge writes  data-jtt-info = JSON {s: sheet id, f, v, t, co}  (or {} if unknown)
//      and removes data-jtt-q
//
// It uses Jedox's client-side cell cache:
//   Jedox.wss.book.reg            -> all workbooks of the frameset
//   book._sheets[*]._panes[*]     -> panes (canvas frames, sheet panes)
//   pane.getCoordsByCell(domEl)   -> [col,row] in the sheet
//   pane.getCell(col,row)         -> {v: value, t: type, f: formula, ...}
//
// It also catches report links ending in #jtt=on|off|toggle (see below).
(() => {
  if (window.__jttBridge) return;
  window.__jttBridge = true;

  // Stable number per sheet: panes of one sheet (frozen panes) share coordinates.
  const ids = new WeakMap();
  let nextId = 1;
  function sheetId(s) {
    if (!ids.has(s)) ids.set(s, nextId++);
    return ids.get(s);
  }

  function allPanes() {
    const J = window.Jedox;
    const reg = J && J.wss && J.wss.book && J.wss.book.reg;
    const out = [];
    if (!reg) return out;
    for (const b of Object.values(reg)) {
      if (!b || !b._sheets) continue;
      for (const s of Object.values(b._sheets)) {
        for (const p of Object.values((s && s._panes) || {})) if (p && p.dom) out.push({ p, s: sheetId(s) });
      }
    }
    return out;
  }

  // ---------- start from a report link ----------
  // Jedox opens HYPERLINK URLs with window.open (in Studio from the top frame,
  // standalone from the report frame). A URL whose anchor is #jtt=on|off|toggle
  // is caught here: no window opens, the command goes to every same-origin frame,
  // and the frame showing the report switches select mode.
  // Without the extension nothing catches it and the URL (the help page) opens.
  const CMD_RE = /#jtt=(on|off|toggle)\b/i;

  function broadcast(cmd) {
    const send = (w) => {
      try { w.postMessage({ __jtt: "cmd", cmd }, location.origin); } catch (e) { /* other origin */ }
      let n = 0;
      try { n = w.frames.length; } catch (e) { return; }
      for (let i = 0; i < n; i++) send(w.frames[i]);
    };
    send(window.top);
  }

  const origOpen = window.open;
  window.open = function (url, ...rest) {
    const m = url != null ? String(url).match(CMD_RE) : null;
    if (m) { broadcast(m[1].toLowerCase()); return null; }
    return origOpen.call(this, url, ...rest);
  };

  document.addEventListener("jtt-lookup", () => {
    const els = document.querySelectorAll("[data-jtt-q]");
    if (!els.length) return;
    const panes = allPanes();
    for (const el of els) {
      el.removeAttribute("data-jtt-q");
      let info = {};
      try {
        const hit = panes.find((x) => x.p.dom.contains(el));
        const p = hit && hit.p;
        const co = p && p.getCoordsByCell(el);
        const c = co && p.getCell(co[0], co[1]);
        if (co) info = { s: hit.s, co, f: (c && c.f) || null, v: c ? c.v : null, t: c ? c.t : null };
      } catch (e) { /* leave info empty -> "unknown" */ }
      el.setAttribute("data-jtt-info", JSON.stringify(info));
    }
  });
})();
