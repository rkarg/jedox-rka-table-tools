// Floating window with the data grid, filter menus and settings (shadow DOM).
(() => {
  const JTT = (globalThis.JTT = globalThis.JTT || {});
  const { KINDS, address } = JTT.cells;
  const M = JTT.model;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const FMT = { "en-US": "1,234.56", "de-DE": "1.234,56" };
  const MAX_LIST = 1000;

  // app: { state, setActive, clear, close, changed, saved }  (see main.js)
  JTT.createGrid = function (app) {
    const state = app.state;
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        * { box-sizing:border-box; }
        .p { font:12px "Segoe UI",sans-serif; background:#fff; color:#222; width:min(680px, calc(100vw - 24px)); height:min(440px, calc(100vh - 24px));
             min-width:320px; min-height:180px; max-width:calc(100vw - 8px); max-height:calc(100vh - 8px); display:flex; flex-direction:column;
             border:1px solid #c7c7c7; border-radius:8px; box-shadow:0 6px 24px rgba(0,0,0,.18); overflow:hidden; resize:both; }
        /* nothing selected yet: small, so the report stays visible */
        .p.small { width:320px !important; height:auto !important; resize:none; }
        .p.small .bar { display:none; }
        .h { display:flex; align-items:center; gap:6px; padding:6px 8px; background:#000; color:#fff; cursor:move; flex:none; }
        .h b { flex:1; min-width:0; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .h .x { all:unset; cursor:pointer; padding:0 2px 0 4px; font-size:14px; }
        .h .hb { font:inherit; font-size:11px; color:#fff; background:rgba(255,255,255,.15); border:1px solid rgba(255,255,255,.55); border-radius:4px; padding:1px 7px; cursor:pointer; }
        .h .hb:hover { background:rgba(255,255,255,.3); }
        .h .hb:disabled { opacity:.45; cursor:default; }
        .sw { position:relative; display:inline-block; width:32px; height:18px; flex:none; cursor:pointer; }
        .sw input { opacity:0; width:0; height:0; position:absolute; }
        .sw span { position:absolute; inset:0; background:rgba(255,255,255,.35); border-radius:18px; transition:background .2s; }
        .sw span::before { content:""; position:absolute; width:14px; height:14px; left:2px; top:2px; background:#fff; border-radius:50%; transition:transform .2s; }
        .sw input:checked + span { background:#34a853; }
        .sw input:checked + span::before { transform:translateX(14px); }
        .sw input:focus-visible + span { outline:2px solid #fff; outline-offset:1px; }
        .bar { display:flex; gap:4px 10px; flex-wrap:wrap; align-items:center; padding:5px 8px; font-size:11px; border-bottom:1px solid #e3e3e3; flex:none; }
        .bar select { font:inherit; }
        .bar input { margin:0 2px 0 0; vertical-align:-2px; }
        .bar .info { flex-basis:100%; color:#555; display:flex; gap:8px; align-items:center; }
        .link { all:unset; cursor:pointer; color:#1a73e8; } .link:hover { text-decoration:underline; }
        .link:focus-visible { outline:2px solid #1a73e8; }
        .note { padding:4px 8px; color:#9a5b00; font-size:11px; flex:none; background:#fff8e6; }
        .note:empty { display:none; }
        .g { flex:1; overflow:auto; }
        .hint { padding:14px 16px; color:#555; text-align:center; line-height:1.7; }
        table { border-collapse:separate; border-spacing:0; min-width:100%; }
        th, td { padding:3px 8px; border-right:1px solid #ececec; border-bottom:1px solid #ececec; white-space:nowrap; text-align:left; }
        thead th { position:sticky; top:0; background:#f1f4fa; font-weight:600; z-index:2; padding:0; }
        thead .c { display:flex; align-items:stretch; }
        thead .n { all:unset; cursor:pointer; flex:1; padding:4px 4px 4px 8px; max-width:240px; overflow:hidden; text-overflow:ellipsis; }
        thead .n:hover { color:#1a73e8; }
        thead .m { all:unset; cursor:pointer; padding:0 6px; color:#777; font-size:10px; display:flex; align-items:center; }
        thead .m:hover { background:#dde6f7; }
        thead .m.on { color:#fff; background:#1a73e8; }
        thead .n:focus-visible, thead .m:focus-visible { outline:2px solid #1a73e8; outline-offset:-2px; }
        td.r, tfoot td.r { text-align:right; font-variant-numeric:tabular-nums; }
        .no { color:#999; font-size:10px; text-align:right; background:#fafafa; }
        tbody tr:hover td { background:#f3f7ff; }
        tbody td[data-k]::before { content:""; display:inline-block; width:5px; height:5px; border-radius:50%; margin-right:5px; vertical-align:2px; background:var(--k); }
        tfoot td { position:sticky; bottom:0; background:#f6f8fc; font-weight:600; border-top:1px solid #c7c7c7; z-index:1; }
        tfoot select { font:inherit; font-size:10px; }
        .menu { position:fixed; width:250px; background:#fff; border:1px solid #bbb; border-radius:6px; box-shadow:0 6px 20px rgba(0,0,0,.22); padding:6px; font:12px "Segoe UI",sans-serif; color:#222; z-index:5; }
        .menu .i { all:unset; display:block; width:100%; padding:4px 6px; border-radius:4px; cursor:pointer; }
        .menu .i:hover, .menu .i:focus-visible { background:#e8f0fe; }
        .menu .i:disabled { color:#aaa; background:none; cursor:default; }
        .menu hr { border:0; border-top:1px solid #e5e5e5; margin:5px 0; }
        .menu .cond { display:flex; gap:4px; flex-wrap:wrap; }
        .menu select, .menu input[type=text] { font:inherit; padding:3px 5px; border:1px solid #bbb; border-radius:4px; min-width:0; }
        .menu .cond select { flex-basis:100%; }
        .menu .cond input { flex:1; width:40%; }
        .menu .bad { border-color:#c5221f !important; background:#fdeceb; }
        .menu #q { width:100%; margin-bottom:4px; }
        .menu .l { height:140px; overflow:auto; border:1px solid #ddd; border-radius:4px; padding:3px 5px; }
        .menu .l label { display:block; white-space:nowrap; padding:1px 0; cursor:pointer; }
        .menu .l input { margin:0 5px 0 0; vertical-align:-2px; }
        .menu .l small { color:#888; }
        .menu .b { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
        .menu .b button { font:inherit; padding:3px 12px; border:1px solid #bbb; border-radius:4px; background:#f6f6f6; cursor:pointer; }
        .menu .b .ok { background:#1a73e8; border-color:#1a73e8; color:#fff; }
        .menu .b .ok:disabled { opacity:.45; cursor:default; }
      </style>
      <div class="p" id="p">
        <div class="h" id="head">
          <label class="sw" title="Select mode on/off (Alt+Shift+T)"><input type="checkbox" id="sel"><span></span></label>
          <b title="Jedox RKA Table Tools">Jedox RKA Table Tools</b>
          <button class="hb" id="copy" title="Copy the rows as shown (filtered and sorted), with column names">Copy</button>
          <button class="hb" id="clear" title="Clear selection, filters and sorting">Clear</button>
          <button class="x" id="x" title="Close and clear the selection">✕</button>
        </div>
        <div class="bar">
          <label title="Rows at the top that hold the column names">Header rows
            <select id="header"><option value="auto">Auto</option><option>0</option><option>1</option><option>2</option><option>3</option></select></label>
          <label title="How the report shows numbers. Choose a format if values are wrong.">Report
            <select id="read"><option value="auto">Auto</option><option value="en-US">1,234.56</option><option value="de-DE">1.234,56</option></select></label>
          <label title="Number format for totals and Copy">Output
            <select id="loc"><option value="en-US">1,234.56</option><option value="de-DE">1.234,56</option></select></label>
          <label><input type="checkbox" id="dash">"-" = 0</label>
          <label title="Sort, filter and add up with the unrounded values from Jedox"><input type="checkbox" id="exact">exact values</label>
          <div class="info"><span id="count"></span><button class="link" id="reset">Reset filters and sorting</button></div>
        </div>
        <div class="note" id="note"></div>
        <div class="g" id="g"></div>
      </div>`;
    document.documentElement.appendChild(host);
    const $ = (id) => root.getElementById(id);

    // Mouse events stay inside the window. Keys are handled in main.js.
    for (const t of ["mousedown", "mouseup", "click", "dblclick", "contextmenu", "wheel"]) {
      host.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    }

    $("x").onclick = app.close;
    $("sel").onchange = (e) => app.setActive(e.target.checked);
    $("clear").onclick = app.clear;
    $("copy").onclick = () => copy();
    $("reset").onclick = () => { state.filters.clear(); state.sorts = []; closeMenu(); draw(); };
    $("header").onchange = (e) => { state.header = e.target.value; app.changed(); };
    $("read").onchange = (e) => { state.read = e.target.value; app.changed(); };
    $("loc").onchange = (e) => { state.locale = e.target.value; app.saved(); draw(); };
    $("dash").onchange = (e) => { state.dashIsZero = e.target.checked; app.saved(); app.changed(); };
    $("exact").onchange = (e) => { state.exact = e.target.checked; app.saved(); app.changed(); };

    $("head").addEventListener("mousedown", (e) => {
      if (e.target.closest("button, label, input")) return;
      const r = host.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (ev) => {
        closeMenu();
        host.style.left = Math.min(innerWidth - 60, Math.max(60 - r.width, ev.clientX - dx)) + "px";
        host.style.top = Math.min(innerHeight - 30, Math.max(0, ev.clientY - dy)) + "px";
        host.style.right = "auto";
      };
      const up = () => { removeEventListener("mousemove", move, true); removeEventListener("mouseup", up, true); };
      addEventListener("mousemove", move, true); addEventListener("mouseup", up, true);
      e.preventDefault();
    });

    let table = null, shown = [];
    const fmt = (v, pct, digits = 2) => (!isFinite(v) ? "" : new Intl.NumberFormat(state.locale, { style: pct ? "percent" : "decimal", maximumFractionDigits: digits }).format(v));

    // ---------- drawing ----------
    function draw(newTable) {
      if (newTable !== undefined) table = newTable;
      $("sel").checked = state.active;
      $("header").value = state.header; $("read").value = state.read; $("loc").value = state.locale;
      $("dash").checked = state.dashIsZero; $("exact").checked = state.exact;
      const has = table && table.cols.length;
      $("p").classList.toggle("small", !has);
      $("copy").disabled = $("clear").disabled = !has;
      $("header").options[0].textContent = has && state.header === "auto" ? `Auto (${table.autoHeader})` : "Auto";
      $("read").options[0].textContent = has && state.read === "auto" && table.format.loc ? `Auto (${FMT[table.format.loc]})` : "Auto";
      if (!has) {
        shown = [];
        $("note").textContent = "";
        $("g").innerHTML = !state.active ? `<div class="hint">Select mode off – switch it on to mark a table.</div>` : `<div class="hint"><b>Drag a box around the table in the report, including its column headings.</b><br>
          More boxes add rows or columns · Ctrl+drag removes · Shift+click selects a range · Esc ends select mode</div>`;
        return;
      }
      shown = M.view(table, state.filters, state.sorts);
      const changed = state.filters.size || state.sorts.length;
      $("reset").style.display = changed ? "" : "none";
      $("count").textContent = shown.length === table.rows.length ? `${table.rows.length} rows, ${table.cols.length} columns` : `${shown.length} of ${table.rows.length} rows, ${table.cols.length} columns`;

      const notes = [];
      if (!table.format.sure) notes.push("Number format unclear (e.g. 1.234) – please choose it under Report.");
      if (table.format.mixed) notes.push("Selected cells use different number formats.");
      if (table.misfit) notes.push(`${table.misfit} cell(s) do not fit the chosen report format and are treated as text.`);
      if (state.exact && table.inexact) notes.push(`${table.inexact} number(s) without exact value from Jedox: the displayed (rounded) number is used.`);
      if (table.lost) notes.push(`${table.lost} merged cell(s) could not be placed in the table.`);
      if (state.stale) notes.push(`${state.stale} cell(s) are not on screen at the moment: last known values.`);
      $("note").innerHTML = notes.map(esc).join("<br>");

      const g = $("g"), top = g.scrollTop, left = g.scrollLeft;
      const order = (key) => {
        const i = state.sorts.findIndex((s) => s.key === key);
        return i < 0 ? "" : (state.sorts[i].dir === "asc" ? " ▲" : " ▼") + (state.sorts.length > 1 ? i + 1 : "");
      };
      const headHtml = table.cols.map((c) => `<th><div class="c"><button class="n" data-s="${c.key}" title="${esc(c.name)}&#10;Click: sort · Shift+click: add to sorting">${esc(c.name)}${order(c.key)}</button>` +
        `<button class="m${state.filters.has(c.key) ? " on" : ""}" data-m="${c.key}" title="Filter and sort" aria-label="Filter and sort ${esc(c.name)}">▼</button></div></th>`).join("");
      const body = shown.map((r) => `<tr><td class="no">${r.no}</td>` + table.cols.map((c) => {
        const x = r.cells[c.key];
        const k = x.kind && x.value !== undefined ? ` data-k style="--k:${KINDS[x.kind].color}"` : "";
        return `<td data-r="${r.index}" data-c="${c.key}"${x.value !== undefined ? ' class="r"' : ""}${k}>${esc(x.text)}</td>`;
      }).join("") + "</tr>").join("");
      const foot = table.cols.map((c) => {
        const v = c.numeric || state.total === "count" ? M.total(shown, c.key, state.total) : NaN, pct = c.pct && state.total !== "count";
        return `<td class="r" title="${esc(fmt(v, pct, 10))}">${esc(fmt(v, pct))}</td>`;
      }).join("");
      const opt = [["sum", "Sum"], ["avg", "Avg"], ["min", "Min"], ["max", "Max"], ["count", "Count"]].map(([v, l]) => `<option value="${v}"${v === state.total ? " selected" : ""}>${l}</option>`).join("");
      g.innerHTML = `<table><thead><tr><th class="no" title="Row in the sheet"></th>${headHtml}</tr></thead><tbody>${body}</tbody>` +
        `<tfoot><tr><td><select id="total" title="Total of the visible rows">${opt}</select></td>${foot}</tr></tfoot></table>` +
        (shown.length ? "" : `<div class="hint">No row matches the filters.</div>`);
      $("total").onchange = (e) => { state.total = e.target.value; draw(); };
      g.scrollTop = top; g.scrollLeft = left;
    }

    // type, address, exact value and formula as native tooltip, filled on demand
    $("g").addEventListener("mouseover", (e) => {
      const td = e.target.closest("td[data-c]");
      if (!td || td.title || !table) return;
      const x = table.rows[td.dataset.r].cells[td.dataset.c];
      if (!x.info) return;
      const v = x.info.v !== null && x.info.v !== undefined && x.info.v !== "" ? String(x.info.v) : "";
      td.title = [[x.fn || (x.kind ? KINDS[x.kind].label : "Text"), address(x.info), v].filter(Boolean).join(" · "), x.info.f || ""].filter(Boolean).join("\n");
    });

    $("g").addEventListener("click", (e) => {
      const s = e.target.closest("[data-s]"), m = e.target.closest("[data-m]");
      if (s) {
        const key = s.dataset.s, cur = state.sorts.find((x) => x.key === key);
        setSort(key, !cur ? "asc" : cur.dir === "asc" ? "desc" : null, e.shiftKey);
      } else if (m) {
        if (menu && menu.key === m.dataset.m) closeMenu(); else openMenu(m.dataset.m, m);
      }
    });
    $("g").addEventListener("scroll", () => closeMenu());

    function setSort(key, dir, add) {
      const i = state.sorts.findIndex((x) => x.key === key);
      if (!add) state.sorts = dir ? [{ key, dir }] : [];
      else if (i >= 0) { if (dir) state.sorts[i].dir = dir; else state.sorts.splice(i, 1); }
      else if (dir) state.sorts.push({ key, dir });
      draw();
    }

    // ---------- filter menu ----------
    let menu = null;   // { key, el, apply }
    function closeMenu() { if (menu) { menu.el.remove(); menu = null; } }

    function openMenu(key, button) {
      closeMenu();
      const col = table.cols.find((c) => c.key === key), old = state.filters.get(key);
      const entries = M.distinct(table, state.filters, key);
      const checked = new Set(entries.map((e) => e.text).filter((t) => !old || old.type !== "list" || old.values.has(t)));
      const ops = col.numeric ? M.NUM_OPS : M.TXT_OPS;
      const cond = old && old.type === "cond" ? old : null;
      const inText = (v) => (v === undefined || v === null || v === "" ? "" : typeof v !== "number" ? v
        : new Intl.NumberFormat(state.locale, { useGrouping: false, maximumFractionDigits: 10 }).format(col.pct && !["top", "bottom"].includes(cond.op) ? v * 100 : v));
      const el = document.createElement("div");
      el.className = "menu";
      el.innerHTML = `
        <button class="i" data-a="asc">${col.numeric ? "Sort smallest to largest" : "Sort A to Z"}</button>
        <button class="i" data-a="desc">${col.numeric ? "Sort largest to smallest" : "Sort Z to A"}</button>
        <button class="i" data-a="none"${state.sorts.some((s) => s.key === key) ? "" : " disabled"}>Remove sorting</button>
        <button class="i" data-a="clear"${old ? "" : " disabled"}>Clear filter</button><hr>
        <div class="cond"><select id="op"><option value="">${col.numeric ? "Number" : "Text"} filter…</option>${ops.map(([v, l]) => `<option value="${esc(v)}">${l}</option>`).join("")}</select>
          <input type="text" id="a"><input type="text" id="b" placeholder="and"></div><hr>
        <div id="lst"><input type="text" id="q" placeholder="Search"><div class="l" id="l"></div></div>
        <div class="b"><button class="ok">OK</button><button class="no2">Cancel</button></div>`;
      root.appendChild(el);
      const q = (s) => el.querySelector(s), op = q("#op"), a = q("#a"), b = q("#b"), search = q("#q"), list = q("#l"), ok = q(".ok");
      if (cond) { op.value = cond.op; a.value = inText(cond.a); b.value = inText(cond.b); }

      const matches = () => { const s = search.value.trim().toLowerCase(); return s ? entries.filter((x) => x.text.toLowerCase().includes(s)) : entries; };
      function drawList() {
        const m = matches(), n = m.filter((x) => checked.has(x.text)).length;
        list.innerHTML = (m.length ? `<label><input type="checkbox" data-all>${search.value.trim() ? "(Select all results)" : "(Select all)"}</label>` : "No matches") +
          m.slice(0, MAX_LIST).map((x) => `<label title="${esc(x.text)}"><input type="checkbox" data-i="${entries.indexOf(x)}"${checked.has(x.text) ? " checked" : ""}>${x.text ? esc(x.text) : "(Blanks)"} <small>${x.count > 1 ? x.count : ""}</small></label>`).join("") +
          (m.length > MAX_LIST ? `<small>${m.length - MAX_LIST} more – use Search</small>` : "");
        const all = list.querySelector("[data-all]");
        if (all) { all.checked = n === m.length; all.indeterminate = n > 0 && n < m.length; }
        ok.disabled = !op.value && !n;
      }
      function drawCond() {
        const o = op.value, one = !!o && !["above", "below"].includes(o);
        a.style.display = one ? "" : "none"; b.style.display = o === "between" ? "" : "none";
        a.placeholder = ["top", "bottom"].includes(o) ? "N, e.g. 10" : col.pct ? "in %, e.g. 5" : "value";
        q("#lst").style.display = o ? "none" : "";
        a.classList.remove("bad"); b.classList.remove("bad");
        drawList(); placeMenu();
      }
      function placeMenu() {
        const r = button.isConnected ? button.getBoundingClientRect() : host.getBoundingClientRect(), w = el.getBoundingClientRect();
        el.style.left = Math.max(4, Math.min(innerWidth - w.width - 4, r.right - w.width)) + "px";
        el.style.top = Math.max(4, Math.min(innerHeight - w.height - 4, r.bottom + 2)) + "px";
      }
      list.addEventListener("change", (e) => {
        if (e.target.dataset.i !== undefined) { const t = entries[e.target.dataset.i].text; if (e.target.checked) checked.add(t); else checked.delete(t); }
        else matches().forEach((x) => (e.target.checked ? checked.add(x.text) : checked.delete(x.text)));
        const y = list.scrollTop; drawList(); list.scrollTop = y;
      });
      search.addEventListener("input", () => { if (search.value.trim()) matches().forEach((x) => checked.add(x.text)); drawList(); });
      op.addEventListener("change", () => { drawCond(); if (a.style.display === "") a.focus(); });

      function apply() {
        if (ok.disabled) return;
        const o = op.value;
        if (o) {
          const f = { type: "cond", op: o };
          if (col.numeric) {
            const count = ["top", "bottom"].includes(o);
            let bad = false;
            const readIn = (inp) => {
              const v = JTT.num.parseInput(inp.value, state.locale, col.pct && !count);
              const wrong = !isFinite(v) || (count && !(Number.isInteger(v) && v > 0));
              inp.classList.toggle("bad", wrong); bad = bad || wrong; return v;
            };
            if (a.style.display === "") f.a = readIn(a);
            if (b.style.display === "") f.b = readIn(b);
            if (bad) return;
          } else {
            f.a = a.value.trim();
            a.classList.toggle("bad", !f.a);
            if (!f.a) return;
          }
          state.filters.set(key, f);
        } else {
          // like Excel: with a search text, only the ticked results stay
          const on = matches().filter((x) => checked.has(x.text)).map((x) => x.text);
          if (on.length === entries.length) state.filters.delete(key);
          else state.filters.set(key, { type: "list", values: new Set(on) });
        }
        closeMenu(); draw();
      }
      ok.onclick = apply;
      q(".no2").onclick = closeMenu;
      el.addEventListener("click", (e) => {
        const act = e.target.closest("[data-a]");
        if (!act) return;
        const k = act.dataset.a;
        closeMenu();
        if (k === "clear") { state.filters.delete(key); draw(); }
        else if (k === "none") { state.sorts = state.sorts.filter((s) => s.key !== key); draw(); }
        else setSort(key, k, false);
      });
      menu = { key, el, apply };
      drawCond();
      if (cond) a.focus(); else search.focus();
    }
    root.addEventListener("mousedown", (e) => { if (menu && !menu.el.contains(e.target) && !e.target.closest("[data-m]")) closeMenu(); });

    // ---------- copy ----------
    async function copy() {
      if (!table || !table.cols.length) return;
      const txt = M.toTsv(table, shown, state.locale);
      let ok = true;
      try { await navigator.clipboard.writeText(txt); }
      catch {
        const ta = document.createElement("textarea");
        ta.value = txt; root.appendChild(ta); ta.select();
        ok = document.execCommand("copy"); ta.remove();
      }
      $("copy").textContent = ok ? "Copied ✓" : "Failed";
      setTimeout(() => { $("copy").textContent = "Copy"; }, 1200);
    }

    return {
      host, draw, copy, closeMenu,
      show(on) { host.style.display = on ? "" : "none"; if (!on) closeMenu(); },
      menuOpen: () => !!menu,
      applyMenu: () => menu && menu.apply(),
      typing: () => { const f = root.activeElement; return !!f && f.tagName === "INPUT" && f.type === "text"; },
      focusIsButton: () => { const f = root.activeElement; return !!f && f.tagName === "BUTTON"; },
      get view() { return { table, shown }; },
    };
  };
})();
