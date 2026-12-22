// Reading displayed numbers. No DOM access: works on cells {text, info}.
// Taken over from Jedox RKA Cell Aggregator 0.6.1.
(() => {
  const JTT = (globalThis.JTT = globalThis.JTT || {});

  const SEPS = { "en-US": [",", "."], "de-DE": [".", ","] };
  function parseCore(s, loc) {
    const [T, D] = SEPS[loc];
    // Swiss grouping 1'234.56 is never ambiguous
    if (/^[1-9]\d{0,2}('\d{3})+([.,]\d+)?$/.test(s)) return Number(s.replace(/'/g, "").replace(",", "."));
    // a grouped number never starts with 0, so "0,125" is a decimal
    const re = new RegExp(`^([1-9]\\d{0,2}(\\${T}\\d{3})+|\\d+)?(\\${D}\\d+)?$`);
    if (!s || !re.test(s)) return null;
    const n = Number(s.split(T).join("").replace(D, "."));
    return isFinite(n) ? n : null;
  }

  // Split the text into sign, number, unit and % and read it in both formats.
  function readText(text) {
    let s = (text || "").replace(/[\s\u00a0\u200b\u202f]/g, "").replace(/[\u2019\u02bc`\u00b4]/g, "'");
    if (!s) return { empty: true };
    if (/^[-–—]$/.test(s)) return { dash: true };

    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/^[-−]/.test(s)) { neg = !neg; s = s.slice(1); }
    if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }       // SAP style 123-

    const pct = /%$/.test(s);
    if (pct) s = s.slice(0, -1);
    const m = s.match(/^([^\d.,]*)([\d.,'][\d.,']*?)([^\d.,'][^\d]*)?$/);   // currency, number, unit
    if (!m) return { text: true };
    const u = (m[3] || "").match(/^(k|mio|mn|mrd|bn|m|b)(?![a-z]*\d)/i);
    const mult = u ? { k: 1e3, m: 1e6, mn: 1e6, mio: 1e6, b: 1e9, bn: 1e9, mrd: 1e9 }[u[1].toLowerCase()] : 1;
    const f = (neg ? -1 : 1) * mult / (pct ? 100 : 1);
    const en = parseCore(m[2], "en-US"), de = parseCore(m[2], "de-DE");
    if (en === null && de === null) return { text: true };
    return {
      core: m[2], pct, prefix: m[1],
      "en-US": en === null ? null : en * f,
      "de-DE": de === null ? null : de * f,
      ambiguous: en !== null && de !== null && en !== de,
    };
  }

  // Exact value from Jedox; it has no thousands separators, but may use a decimal comma.
  function rawOf(info) {
    if (!info || info.v === null || info.v === undefined || info.v === "") return NaN;
    const s = String(info.v).trim();
    return Number(/^[-+]?\d*,\d+(e[-+]?\d+)?$/i.test(s) ? s.replace(",", ".") : s);
  }

  // ---------- number format of the report ----------
  function voteByText(reads) {
    const v = { "en-US": 0, "de-DE": 0 };
    for (const r of reads) {
      if (r.core === undefined || /^\d{1,2}\.\d{4}$/.test(r.core)) continue;   // 12.2025 = month
      const swiss = r.core.match(/'\d{3}([.,])/);                              // 1'234.56
      if (swiss) v[swiss[1] === "." ? "en-US" : "de-DE"]++;
      else if (r["de-DE"] === null) v["en-US"]++;
      else if (r["en-US"] === null) v["de-DE"]++;
    }
    return v;
  }
  // Ambiguous texts where exactly one reading equals the (rounded) exact value.
  // Scaled displays (thousands, millions) match neither and abstain.
  function voteByRaw(cells, reads) {
    const v = { "en-US": 0, "de-DE": 0 };
    cells.forEach((c, i) => {
      const r = reads[i], raw = rawOf(c.info);
      if (!r.ambiguous || !isFinite(raw) || raw === 0) return;
      const fits = (loc) => Math.abs(r[loc] / raw - 1) < 0.006;
      const a = fits("en-US"), b = fits("de-DE");
      if (a !== b) v[a ? "en-US" : "de-DE"]++;
    });
    return v;
  }
  const winner = (v) => (v["en-US"] === v["de-DE"] ? null : v["en-US"] > v["de-DE"] ? "en-US" : "de-DE");

  // -> { loc, sure, mixed }. pageTexts() delivers the texts of all cells of the report.
  function detectFormat(cells, read, pageTexts) {
    if (read !== "auto") return { loc: read, sure: true, mixed: false };
    const reads = cells.map((c) => readText(c.text));
    const own = voteByText(reads);
    let loc = winner(own);
    const ambiguous = reads.some((r) => r.ambiguous);
    if (!loc && ambiguous) {
      loc = winner(voteByText((pageTexts ? pageTexts() : []).map(readText))) || winner(voteByRaw(cells, reads));
    }
    return { loc, sure: !!loc || !ambiguous, mixed: own["en-US"] > 0 && own["de-DE"] > 0 };
  }

  const CURRENCY = /[$€£¥]|^(EUR|USD|CHF|GBP|SEK|NOK|DKK|PLN|CZK|HUF|JPY|CNY|RMB|INR|AUD|CAD|BRL|MXN|SGD)$/i;
  // ctx: { format, manual, dashIsZero, exact, scales }
  function parseText(cell, ctx) {
    const r = readText(cell.text);
    if (r.empty || r.text) return r;
    if (r.dash) return ctx.dashIsZero ? { value: 0, pct: false, dash: true } : { text: true };
    // "Q1 2025", "FY2025": a label, unless Jedox holds a number for it
    if (/[a-z]/i.test(r.prefix) && !CURRENCY.test(r.prefix) && cell.info && cell.info.co && !isFinite(rawOf(cell.info))) return { text: true };
    let n = r[ctx.format.loc || "en-US"];
    if (n === null) {
      if (ctx.manual) return { text: true, misfit: true };   // never guess against the user's choice
      n = r["en-US"] === null ? r["de-DE"] : r["en-US"];
    }
    return { value: n, pct: r.pct };
  }

  // ---------- exact values ----------
  // The cache holds the raw number, the display may be scaled (%, thousands, millions).
  // Keep the display unit, take the precision from the cache.
  const scaleOf = (shown, raw) => Math.pow(10, Math.round(Math.log10(Math.abs(shown / raw))));

  // A small value can be rounded to "0", "0%" or "-" on screen: use the scale of the
  // other cells in the column, or the first usual one for which it really rounds to zero.
  function zeroScale(text, d, raw, scales) {
    const dec = d.dash ? 0 : (text.match(/[.,](0+)(?!.*\d)/) || ["", ""])[1].length;
    const limit = 0.5000001 * Math.pow(10, -dec) / (d.pct ? 100 : 1);
    const usual = d.dash ? [1] : d.pct ? [1, 0.01] : [1, 1e-3, 1e-6, 1e-9];
    const known = scales[d.pct ? "pct" : "abs"];
    const s = (known ? [known, ...usual] : usual).find((x) => Math.abs(raw * x) <= limit);
    return s === undefined ? null : s;
  }

  // Usual scale of the cells of one column.
  function columnScales(cells, ctx) {
    const count = { abs: {}, pct: {} };
    for (const c of cells) {
      const raw = rawOf(c.info), d = parseText(c, ctx);
      if (!d.value || !isFinite(raw) || raw === 0) continue;
      const m = count[d.pct ? "pct" : "abs"], s = scaleOf(d.value, raw);
      m[s] = (m[s] || 0) + 1;
    }
    const top = (c) => Number(Object.keys(c).sort((x, y) => c[y] - c[x])[0]) || null;
    return { abs: top(count.abs), pct: top(count.pct) };
  }

  // -> { value, pct, exact } or { text } / { empty }
  function valueOf(cell, ctx) {
    const raw = rawOf(cell.info), d = parseText(cell, ctx);
    if (d.value === undefined || !ctx.exact || !isFinite(raw)) return d;
    if (raw === 0) return { value: 0, pct: d.pct, exact: true };
    const s = d.value === 0 ? zeroScale(cell.text, d, raw, ctx.scales || {}) : scaleOf(d.value, raw);
    return s === null ? d : { value: raw * s, pct: d.pct, exact: true };
  }

  // Number typed by the user into a filter. In a % column "5" means 5 %.
  function parseInput(s, loc, pctColumn) {
    const r = readText(s);
    if (r.core === undefined || r.prefix) return NaN;
    const other = loc === "en-US" ? "de-DE" : "en-US";
    const n = r[loc] !== null ? r[loc] : r[other];
    return pctColumn && !r.pct ? n / 100 : n;
  }

  JTT.num = { readText, rawOf, detectFormat, columnScales, valueOf, parseInput };
})();
