// Table model: cells -> columns and rows, filter, sort, totals, export. No DOM access.
(() => {
  const JTT = (globalThis.JTT = globalThis.JTT || {});
  const num = JTT.num;
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

  // ---------- position of the cells ----------
  // One sheet: Jedox coordinates. Several sheets, or nothing mapped: position on screen.
  function place(snaps) {
    const known = snaps.filter((s) => s.info.co);
    const sheets = new Set(known.map((s) => s.info.s));
    if (sheets.size === 1) {
      const out = known.map((s) => ({ s, c: s.info.co[0], r: s.info.co[1] }));
      let lost = 0;
      for (const s of snaps) {
        if (s.info.co) continue;
        // unmapped (merged) cell: take row and column from neighbours on screen
        const row = known.find((k) => Math.abs(k.top - s.top) < 5), col = known.find((k) => Math.abs(k.left - s.left) < 5);
        if (row && col) out.push({ s, c: col.info.co[0], r: row.info.co[1] });
        else if (s.text) lost++;
      }
      return { cells: out, lost, byScreen: false };
    }
    const cluster = (vals) => {
      const a = [...new Set(vals)].sort((x, y) => x - y), idx = new Map();
      let n = -1, last = -Infinity;
      for (const v of a) { if (v - last > 5) { n++; last = v; } idx.set(v, n); }
      return idx;
    };
    const rows = cluster(snaps.map((s) => s.top)), cols = cluster(snaps.map((s) => s.left));
    return { cells: snaps.map((s) => ({ s, c: cols.get(s.left), r: rows.get(s.top) })), lost: 0, byScreen: true };
  }

  const isYear = (c, v) => c.kind === "const" && !v.pct && Number.isInteger(v.value) && v.value >= 1900 && v.value <= 2100;

  // Leading rows without numbers are the header (years count as header texts).
  function guessHeader(rows, colIds, ctx) {
    const types = rows.map((r) => {
      let n = 0, t = 0;
      for (const c of colIds) {
        const cell = r.get(c);
        if (!cell || !cell.text) continue;
        const v = num.valueOf(cell, ctx);
        if (v.value === undefined || isYear(cell, v)) t++; else n++;
      }
      return n ? "num" : t ? "text" : "empty";
    });
    const first = types.indexOf("num");
    if (first < 0) return rows.length > 1 ? 1 : 0;
    return Math.min(first, 3);
  }

  // opts: { read, dashIsZero, exact, header: "auto"|0..3, pageTexts }
  function build(snaps, opts) {
    const { cells, lost, byScreen } = place(snaps);
    const filled = cells.filter((x) => x.s.text);
    const colIds = [...new Set(filled.map((x) => x.c))].sort((a, b) => a - b);
    const rowIds = [...new Set(filled.map((x) => x.r))].sort((a, b) => a - b);
    const byRow = new Map(rowIds.map((r) => [r, new Map()]));
    for (const x of filled) byRow.get(x.r).set(x.c, x.s);
    const grid = rowIds.map((r) => byRow.get(r));

    const format = num.detectFormat(filled.map((x) => x.s), opts.read, opts.pageTexts);
    const ctx = { format, manual: opts.read !== "auto", dashIsZero: opts.dashIsZero, exact: opts.exact, scales: {} };
    const autoHeader = guessHeader(grid, colIds, ctx);
    const headerRows = Math.min(opts.header === "auto" ? autoHeader : Number(opts.header), Math.max(0, grid.length));
    const head = grid.slice(0, headerRows), body = grid.slice(headerRows);

    // Upper header rows are often merged: an empty cell takes the text on its left.
    const names = colIds.map(() => []);
    head.forEach((row, h) => {
      let last = "";
      colIds.forEach((c, i) => {
        const own = row.get(c) ? row.get(c).text : "";
        if (own) last = own;
        const t = own || (h < headerRows - 1 ? last : "");
        if (t && !names[i].includes(t)) names[i].push(t);
      });
    });

    let misfit = 0, inexact = 0;
    const cols = colIds.map((c, i) => {
      const name = names[i].join(" / ").replace(/\s+/g, " ");
      return { key: "c" + c, id: c, name: name || (byScreen ? `Column ${i + 1}` : `Column ${JTT.cells.colName(c)}`) };
    });
    const rows = body.map((_, i) => ({ no: byScreen ? i + 1 : rowIds[headerRows + i] + 1, index: i, cells: {} }));
    for (const col of cols) {
      const src = body.map((row) => row.get(col.id) || null);
      const colCtx = { ...ctx, scales: num.columnScales(src.filter(Boolean), ctx) };
      let n = 0, t = 0, p = 0;
      src.forEach((cell, i) => {
        if (!cell) { rows[i].cells[col.key] = { text: "" }; return; }
        const v = num.valueOf(cell, colCtx);
        if (v.misfit) misfit++;
        if (v.value !== undefined) { n++; if (v.pct) p++; if (opts.exact && !v.exact) inexact++; } else t++;
        rows[i].cells[col.key] = { text: cell.text, value: v.value, shown: opts.exact ? num.valueOf(cell, { ...colCtx, exact: false }).value : v.value, pct: !!v.pct, dash: !!v.dash, kind: v.value === undefined && cell.kind === "const" ? null : cell.kind, fn: cell.fn, info: cell.info };
      });
      col.numeric = n > 0 && n >= t;
      col.pct = p > 0 && p >= n / 2;
    }
    return { cols, rows, headerRows, autoHeader, format, lost, misfit, inexact };
  }

  // ---------- filter ----------
  // list: { type:"list", values:Set<text> }     cond: { type:"cond", op, a, b }
  const NUM_OPS = [["=", "equals"], ["<>", "does not equal"], [">", "greater than"], [">=", "greater or equal"], ["<", "less than"], ["<=", "less or equal"],
    ["between", "between"], ["top", "top N"], ["bottom", "bottom N"], ["above", "above average"], ["below", "below average"]];
  const TXT_OPS = [["contains", "contains"], ["ncontains", "does not contain"], ["begins", "begins with"], ["ends", "ends with"], ["eq", "equals"], ["ne", "does not equal"]];
  const isBlank = (c) => !c.text;

  // Turns a filter into a test function (top N / average need the whole column).
  function tester(f, key, rows) {
    if (f.type === "list") return (c) => f.values.has(c.text);
    const { op, a, b } = f;
    const s = String(a ?? "").toLowerCase(), t = (c) => c.text.toLowerCase();
    switch (op) {
      case "contains": return (c) => t(c).includes(s);
      case "ncontains": return (c) => !t(c).includes(s);
      case "begins": return (c) => t(c).startsWith(s);
      case "ends": return (c) => t(c).endsWith(s);
      case "eq": return (c) => t(c) === s;
      case "ne": return (c) => t(c) !== s;
    }
    const isNum = (c) => c.value !== undefined;
    const same = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
    // "equals 1234" also finds 1234.44 shown as 1,234: the user types what is on screen
    const equal = (c) => isNum(c) && (same(c.value, a) || same(c.shown, a));
    const vals = rows.map((r) => r.cells[key]).filter(isNum).map((c) => c.value);
    switch (op) {
      case "=": return equal;
      case "<>": return (c) => !equal(c);
      case ">": return (c) => isNum(c) && c.value > a && !same(c.value, a);
      case ">=": return (c) => isNum(c) && (c.value > a || same(c.value, a));
      case "<": return (c) => isNum(c) && c.value < a && !same(c.value, a);
      case "<=": return (c) => isNum(c) && (c.value < a || same(c.value, a));
      case "between": { const lo = Math.min(a, b), hi = Math.max(a, b); return (c) => isNum(c) && (c.value > lo || same(c.value, lo)) && (c.value < hi || same(c.value, hi)); }
      case "top": { const lim = vals.sort((x, y) => y - x)[Math.min(a, vals.length) - 1]; return (c) => isNum(c) && c.value >= lim; }
      case "bottom": { const lim = vals.sort((x, y) => x - y)[Math.min(a, vals.length) - 1]; return (c) => isNum(c) && c.value <= lim; }
      case "above": case "below": {
        const avg = vals.reduce((x, y) => x + y, 0) / (vals.length || 1);
        return (c) => isNum(c) && (op === "above" ? c.value > avg : c.value < avg);
      }
    }
    return () => true;
  }

  function applyFilters(table, filters, exceptKey) {
    const tests = [];
    for (const [key, f] of filters) {
      if (key !== exceptKey && table.cols.some((c) => c.key === key)) tests.push([key, tester(f, key, table.rows)]);
    }
    return table.rows.filter((r) => tests.every(([key, t]) => t(r.cells[key])));
  }

  // ---------- sort ----------
  // Like Excel: numbers before texts, descending reverses that, blanks always last.
  function compare(a, b, dir) {
    if (isBlank(a) || isBlank(b)) return isBlank(a) - isBlank(b);
    const na = a.value !== undefined, nb = b.value !== undefined;
    const d = na && nb ? a.value - b.value : na !== nb ? (na ? -1 : 1) : collator.compare(a.text, b.text);
    return dir === "desc" ? -d : d;
  }

  // sorts: [{ key, dir }], first one is the main sort
  function view(table, filters, sorts) {
    const act = sorts.filter((s) => table.cols.some((c) => c.key === s.key));
    return applyFilters(table, filters).sort((x, y) => {
      for (const s of act) { const d = compare(x.cells[s.key], y.cells[s.key], s.dir); if (d) return d; }
      return x.index - y.index;
    });
  }

  // Entries of the filter list: values that pass the filters of the other columns.
  function distinct(table, filters, key) {
    const m = new Map();
    for (const r of applyFilters(table, filters, key)) {
      const c = r.cells[key], e = m.get(c.text);
      if (e) e.count++; else m.set(c.text, { cell: c, text: c.text, count: 1 });
    }
    return [...m.values()].sort((a, b) => compare(a.cell, b.cell, "asc"));
  }

  // ---------- totals / export ----------
  function total(rows, key, fn) {
    const v = rows.map((r) => r.cells[key]).filter((c) => c.value !== undefined).map((c) => c.value);
    if (fn === "count") return rows.filter((r) => r.cells[key].text).length;
    if (!v.length) return NaN;
    const sum = v.reduce((a, b) => a + b, 0);
    return fn === "sum" ? sum : fn === "avg" ? sum / v.length : v.reduce((a, b) => (fn === "min" ? Math.min(a, b) : Math.max(a, b)));
  }

  // Tab-separated for Excel: exact values without thousands separators.
  function toTsv(table, rows, locale) {
    const nf = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 10 });
    const clean = (s) => s.replace(/[\t\r\n]+/g, " ");
    const val = (c) => (c.value === undefined ? clean(c.text) : c.pct ? nf.format(c.value * 100) + "%" : nf.format(c.value));
    return [table.cols.map((c) => clean(c.name)), ...rows.map((r) => table.cols.map((c) => val(r.cells[c.key])))]
      .map((r) => r.join("\t")).join("\r\n");
  }

  JTT.model = { build, view, distinct, total, toTsv, NUM_OPS, TXT_OPS };
})();
