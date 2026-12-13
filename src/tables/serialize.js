/**
 * @file src/tables/serialize.js
 * @description Serializes a ReconstructedTable from grid.js into a normalized ExtractedTable payload.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 *
 * Rules:
 * - Rectangular output: every row in `rows` has exactly `headers.length` cells; empty cells are "".
 * - Merged cells (colspans) are repeated into each covered column, not stored as spans.
 * - Rowspan limitation: `reconstructTables` does not detect rowspans, so cells covered by a rowspan appear as "" in subsequent rows.
 * - No dependence on `table.cells` (works strictly from `table.matrix`, `table.bbox`, `table.geometry`, and `table.headers`).
 */

/**
 * @typedef {import('./types.js').TableDetection} TableDetection
 * @typedef {import('./types.js').ExtractedTable} ExtractedTable
 */

/**
 * Converts one ReconstructedTable into an ExtractedTable.
 *
 * @param {Object} table - Output element from reconstructTables
 * @param {{ page: number, index: number }} meta - 1-based page and table index on page
 * @returns {ExtractedTable}
 */
export function toExtractedTable(table, meta) {
  const page = meta.page;
  const index = meta.index;
  const id = `p${page}-table${index}`;
  const bbox = Array.isArray(table?.bbox)
    ? /** @type {[number, number, number, number]} */ ([
        table.bbox[0],
        table.bbox[1],
        table.bbox[2],
        table.bbox[3]
      ])
    : /** @type {[number, number, number, number]} */ ([0, 0, 0, 0]);

  const matrix = Array.isArray(table?.matrix) ? table.matrix : [];
  const colCount = Math.max(0, ...matrix.map(r => (Array.isArray(r) ? r.length : 0)));

  // Mirror pipe-renderer.js default (options.headerRows || 1) when headerRows is undefined/null,
  // while preserving an explicit 0.
  const rawHeaderRows = table?.geometry?.headerRows;
  const headerRows = rawHeaderRows === undefined || rawHeaderRows === null ? 1 : Math.max(0, rawHeaderRows);

  /** @type {TableDetection} */
  let detection = 'unstructured';
  if (table?.geometry?.isFullGrid) {
    detection = 'full-grid';
  } else if (table?.geometry?.isBorderless) {
    detection = 'borderless';
  } else if (
    headerRows > 0 &&
    (headerRows > 1 || (Array.isArray(table?.headers) && table.headers.some(h => (h?.colspan || 1) > 1)))
  ) {
    detection = 'booktabs';
  }

  /** @type {string[]} */
  const warnings = [];

  /** @type {string[]} */
  const headers = [];
  if (headerRows === 0) {
    warnings.push('no header row detected');
    for (let c = 0; c < colCount; c++) {
      headers.push(`Column ${c + 1}`);
    }
  } else {
    const effectiveHeaderRows = Math.min(headerRows, matrix.length);
    for (let c = 0; c < colCount; c++) {
      const parts = [];
      for (let r = 0; r < effectiveHeaderRows; r++) {
        const row = Array.isArray(matrix[r]) ? matrix[r] : [];
        const raw = row[c];
        const val = raw === undefined || raw === null ? '' : String(raw).trim();
        if (val && parts[parts.length - 1] !== val) {
          parts.push(val);
        }
      }
      headers.push(parts.join(' / '));
    }
  }

  const rawBodyRows = matrix.slice(headerRows);
  let raggedPadded = false;
  /** @type {string[][]} */
  const rows = rawBodyRows.map(rawRow => {
    const src = Array.isArray(rawRow) ? rawRow : [];
    if (src.length < colCount) {
      raggedPadded = true;
    }
    /** @type {string[]} */
    const outRow = [];
    for (let c = 0; c < colCount; c++) {
      const cell = src[c];
      outRow.push(cell === undefined || cell === null ? '' : String(cell));
    }
    return outRow;
  });

  if (raggedPadded) {
    warnings.push('ragged rows padded');
  }
  if (rows.length === 0) {
    warnings.push('empty table');
  }

  return {
    id,
    page,
    index,
    bbox,
    detection,
    headers,
    rows,
    headerRows,
    confidence: null,
    warnings
  };
}
