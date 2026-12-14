/**
 * @file test/tables/accuracy.test.js
 * @description Cell-level accuracy test comparing tablesJson output against visually transcribed LoRA page 8 Table 4.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tablesJson } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LORA_PDF = path.resolve(__dirname, '../fixtures/benchmarks/03-lora-low-rank-adaptation.pdf');
const EXPECTED_JSON = path.resolve(__dirname, '../fixtures/expected/lora-p8-table1.json');

function normalizeCell(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim().replace(/\s+/g, ' ');
}

test(
  'LoRA page 8 p8-table1 extraction accuracy',
  { todo: 'full-grid row/column segmentation, see diagnosis in barbara/general' },
  async () => {
  const expected = JSON.parse(fs.readFileSync(EXPECTED_JSON, 'utf-8'));
  const tables = await tablesJson(LORA_PDF, { pages: '8' });
  const actual = tables.find(t => t.id === 'p8-table1');

  assert.ok(actual, 'Expected table p8-table1 to be extracted on page 8');

  const expectedGrid = [expected.headers, ...expected.rows];
  const actualGrid = [actual.headers, ...actual.rows];

  let totalCells = 0;
  let matchingCells = 0;
  const mismatches = [];

  for (let r = 0; r < expectedGrid.length; r++) {
    const expRow = expectedGrid[r];
    const actRow = actualGrid[r] || [];
    for (let c = 0; c < expRow.length; c++) {
      totalCells++;
      const expVal = normalizeCell(expRow[c]);
      const actVal = c < actRow.length ? normalizeCell(actRow[c]) : '<missing>';
      if (expVal === actVal) {
        matchingCells++;
      } else if (mismatches.length < 10) {
        mismatches.push({ row: r, col: c, expected: expVal, actual: actVal });
      }
    }
  }

  const accuracy = totalCells > 0 ? matchingCells / totalCells : 0;

  const actualNormalizedCells = actualGrid.flat().map(normalizeCell);
  let contentMatches = 0;
  for (const expRow of expectedGrid) {
    for (const cell of expRow) {
      const expVal = normalizeCell(cell);
      if (expVal && actualNormalizedCells.some(act => act.includes(expVal))) {
        contentMatches++;
      }
    }
  }
  const contentScore = totalCells > 0 ? contentMatches / totalCells : 0;

  const mismatchSummary = mismatches
    .map(m => `  (row=${m.row}, col=${m.col}) expected=${JSON.stringify(m.expected)} actual=${JSON.stringify(m.actual)}`)
    .join('\n');

  console.log(
    `[LoRA p8-table1 baseline] positional=${accuracy.toFixed(4)} (${matchingCells}/${totalCells}), content=${contentScore.toFixed(4)} (${contentMatches}/${totalCells}), rows=${actual.rows.length}/${expected.rows.length}`
  );

  assert.ok(
    accuracy >= 0.8,
    `Positional accuracy ${accuracy.toFixed(4)} (${matchingCells}/${totalCells}), content score ${contentScore.toFixed(4)} (${contentMatches}/${totalCells}) — below 0.8 threshold (actual rows=${actual.rows.length}, expected rows=${expected.rows.length}).\nFirst ${mismatches.length} mismatches:\n${mismatchSummary}`
  );

  assert.equal(
    actual.rows.length,
    expected.rows.length,
    `Row count mismatch: expected ${expected.rows.length}, got ${actual.rows.length}`
  );
  }
);
