/**
 * @file src/tables/csv.js
 * @description Serializes an ExtractedTable (headers and rows) into an RFC 4180 CSV string.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 *
 * Rules:
 * - Follows RFC 4180 quoting with CRLF (\r\n) line endings and no trailing newline.
 * - Assumes rectangular input: every row in `rows` must have length === `headers.length` (throws TypeError otherwise).
 * - Formula escaping is opt-in (`escapeFormulas: true`) and prefixes fields starting with =, +, -, or @ with `'`.
 * - Reads only `table.headers` and `table.rows`; never accesses `matrix` or `cells`.
 */

/**
 * @typedef {import('./types.js').ExtractedTable} ExtractedTable
 */

const FORMULA_PREFIX_RE = /^[=+\-@]/;
const NEEDS_QUOTING_RE = /[,"\r\n]|^\s|\s$/;

/**
 * Formats a single CSV field according to RFC 4180 and optional formula escaping.
 *
 * @param {unknown} value
 * @param {boolean} escapeFormulas
 * @returns {string}
 */
function formatField(value, escapeFormulas) {
  let str = value === null || value === undefined ? '' : String(value);

  if (escapeFormulas && FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }

  if (str.length === 0) {
    return '';
  }

  if (NEEDS_QUOTING_RE.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Formats a row of cells into a CSV line.
 *
 * @param {unknown[]} row
 * @param {boolean} escapeFormulas
 * @returns {string}
 */
function formatRow(row, escapeFormulas) {
  return row.map(cell => formatField(cell, escapeFormulas)).join(',');
}

/**
 * Converts an ExtractedTable into an RFC 4180 CSV string.
 *
 * @param {Pick<ExtractedTable, 'headers' | 'rows'>} table
 * @param {{ bom?: boolean, escapeFormulas?: boolean }} [options]
 * @returns {string}
 */
export function toCsv(table, options = {}) {
  if (!table || !Array.isArray(table.headers) || !Array.isArray(table.rows)) {
    throw new TypeError('Expected table with array headers and rows');
  }

  const { bom = false, escapeFormulas = false } = options || {};
  const { headers, rows } = table;
  const expectedLength = headers.length;

  const lines = [formatRow(headers, escapeFormulas)];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length !== expectedLength) {
      const actual = Array.isArray(row) ? row.length : typeof row;
      throw new TypeError(`Row ${i} has length ${actual}, expected ${expectedLength}`);
    }
    lines.push(formatRow(row, escapeFormulas));
  }

  const csv = lines.join('\r\n');
  return bom ? `\uFEFF${csv}` : csv;
}
