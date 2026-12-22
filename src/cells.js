// Jedox cells in the DOM: find them, read text and bridge info, classify them.
//   td.ssheet    - tables in Jedox Canvas frames
//   div.gridCell - classic Jedox spreadsheet grid (workbook)
(() => {
  const JTT = (globalThis.JTT = globalThis.JTT || {});
  const SELECTOR = "td.ssheet, div.gridCell";

  const KINDS = {
    palo:    { label: "Palo data",  color: "#1a73e8" },
    calc:    { label: "Calculated", color: "#e8710a" },
    const:   { label: "Constant",   color: "#188038" },
    unknown: { label: "Unknown",    color: "#80868b" },
  };

  // Synchronous: bridge.js handles the event during dispatchEvent().
  function lookup(els) {
    const list = [...els];
    list.forEach((el) => el.setAttribute("data-jtt-q", "1"));
    document.dispatchEvent(new CustomEvent("jtt-lookup"));
    const res = new Map();
    for (const el of list) {
      el.removeAttribute("data-jtt-q");
      const raw = el.getAttribute("data-jtt-info");
      el.removeAttribute("data-jtt-info");
      let info = null;
      try { info = raw ? JSON.parse(raw) : null; } catch { /* ignore */ }
      res.set(el, info);
    }
    return res;
  }

  function classify(info) {
    if (!info || !info.co) return { kind: "unknown" };
    const f = info.f || "";
    const m = f.match(/PALO\.DATA[CXV]?(?=\s*\()/i);
    if (m) return { kind: "palo", fn: m[0].toUpperCase() };
    return { kind: f ? "calc" : "const" };
  }

  // Key that survives a re-render: sheet + coordinates. Cells the bridge cannot map
  // (some merged cells) are tied to their element.
  const elIds = new WeakMap();
  let nextEl = 1;
  function keyOf(el, info) {
    if (info && info.co) return `${info.s}|${info.co[0]}|${info.co[1]}`;
    if (!elIds.has(el)) elIds.set(el, "u" + nextEl++);
    return elIds.get(el);
  }

  const textOf = (el) => (el.innerText || el.textContent || "").replace(/\u200b/g, "").trim();
  const isEmpty = (el) => !(el.textContent || "").replace(/[\s\u200b]/g, "");
  const all = () => [...document.querySelectorAll(SELECTOR)];
  const at = (t) => (t && t.closest ? t.closest(SELECTOR) : null);

  // Everything the table needs to know about a cell, independent of the DOM.
  function snapshot(el, info) {
    const b = el.getBoundingClientRect();
    return { text: textOf(el), info: info || {}, top: b.top, left: b.left, ...classify(info) };
  }

  function colName(i) {
    let s = ""; i++;
    while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  const address = (info) => (info && info.co ? colName(info.co[0]) + (info.co[1] + 1) : "");

  JTT.cells = { SELECTOR, KINDS, lookup, classify, keyOf, textOf, isEmpty, all, at, snapshot, colName, address };
})();
