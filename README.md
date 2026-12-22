# Jedox RKA Table Tools

Browser extension for Chrome and Edge (111+). Mark a range in a Jedox report, in a
workbook or a Canvas, and filter and sort it in a data grid, like in Excel.
The report itself is not changed. Nothing leaves the browser.

## Install

1. Download **Source code (zip)** from the [latest release](https://github.com/rkarg/jedox-rka-table-tools/releases/latest) and extract it to a permanent folder.
2. Open `chrome://extensions` or `edge://extensions` and switch on **Developer mode**.
3. **Load unpacked** and select the extracted folder (the one with `manifest.json`).
4. Reload open Jedox tabs (F5).

Active on `https://*.jedox.com/*`. For another server add its address to both `matches` lists in `manifest.json`.

## Use

Switch on select mode with the toolbar icon, **Alt+Shift+T** or a report link.

| Action | Effect |
|---|---|
| Drag | add all cells in the box; more boxes add rows or columns |
| Click | add or remove one cell |
| Shift+click | add the range from the last clicked cell |
| Ctrl+drag | remove the cells in the box |
| Esc | close the filter menu, or leave select mode |
| Ctrl+C / Copy | copy the rows as shown, with column names |

Include the column headings in the box. Empty cells are not highlighted; empty rows and columns are left out.

**Grid**
- Click a column name: ascending, descending, original order. Shift+click adds a sort level.
- Arrow next to the name: list of values with search, text filters (contains, begins with, ...) and number filters (greater than, between, top N, above average, ...). Filters of several columns are combined.
- "Equals" finds the exact value and the value as displayed. In % columns `5` means 5 %.
- Last row: Sum, Avg, Min, Max or Count of the visible rows. Subtotal rows in the selection are added up as well; filter them out first.
- Hover over a cell: type, address, exact value and formula. Dots: blue = Palo data, orange = calculated, green = constant.

**Settings**
- **Header rows**: detected; merged upper rows are joined, e.g. `Total Market / Value`.
- **Report**: number format of the report, detected; choose it by hand if values are wrong.
- **Output**: number format for totals and Copy.
- **"-" = 0** and **exact values** (unrounded values from Jedox).

Closing the window clears the selection; it stays closed until select mode is switched on again.

## Report link

    =HYPERLINK("https://<your-jedox-server>/pr/custom/rka/table-tools.html#jtt=on", "Table Tools")

Commands: `#jtt=on`, `#jtt=off`, `#jtt=toggle`. Put `help/table-tools.html` on the Jedox server; it opens if the extension is missing.

## Structure

| File | Content |
|---|---|
| `bridge.js` | page world: reads formula, exact value and coordinates from Jedox; catches report links |
| `src/numbers.js` | reading numbers, number format, exact values |
| `src/cells.js` | Jedox cells in the DOM, cell type |
| `src/model.js` | table, header, filter, sort, totals, export (no DOM) |
| `src/grid.js` | window, data grid, filter menu |
| `src/main.js` | selection, live refresh, commands |

`build-zip.ps1` creates `dist\jedox-rka-table-tools-<version>.zip`.

## Together with [Jedox RKA Cell Aggregator](https://github.com/rkarg/jedox-rka-cell-aggregator)

Both can be installed side by side (own shortcut, link command and names). Use select mode of one at a time.

## Limits

- Only cells that are on screen can be marked. In workbooks: mark, scroll, mark again; cells scrolled away keep their last known values, and the window says so.
- Uses internal, undocumented Jedox Web objects; a Jedox upgrade may change them.
- Merged cells that Jedox does not map are placed by their position on screen.
- The grid is read-only.

MIT license
