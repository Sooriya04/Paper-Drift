/**
 * @file src/tables/types.js
 * @description JSDoc type definitions for extracted table payloads.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 *
 * Rules:
 * - Rows are rectangular. Empty cells are "", never undefined.
 * - Merged cells (colspans) are repeated into each covered column, not stored as spans.
 * - Rowspan limitation: `reconstructTables` does not detect rowspans, so cells covered by a rowspan appear as "" in subsequent rows.
 * - The serializer must not depend on the `cells` array, because the full-grid path does not populate it.
 */

/**
 * @typedef {'full-grid' | 'booktabs' | 'borderless' | 'unstructured'} TableDetection
 */

/**
 * @typedef {Object} ExtractedTable
 * @property {string} id                 e.g. "p3-table1"
 * @property {number} page               1-based page number
 * @property {number} index              1-based order on the page, by reading order
 * @property {[number, number, number, number]} bbox  [left, top, right, bottom], top-left origin in PDF points (matches IR)
 * @property {TableDetection} detection
 * @property {string[]} headers          one label per column; multi-row headers flattened with " / "
 * @property {string[][]} rows           body rows only; every row has exactly headers.length cells
 * @property {number} headerRows         grid rows treated as header
 * @property {number | null} confidence  0..1, or null until confidence scoring is implemented
 * @property {string[]} warnings         human-readable notes, e.g. "no header row detected"
 */

export {};
