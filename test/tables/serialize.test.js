/**
 * @file test/tables/serialize.test.js
 * @description Unit tests for toExtractedTable in src/tables/serialize.js.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { toExtractedTable } from '../../src/tables/serialize.js';

test('toExtractedTable', async (t) => {
  await t.test('serializes a full 3x4 grid with 1 header row', () => {
    const table = {
      bbox: [10, 20, 410, 220],
      geometry: { isFullGrid: true, headerRows: 1 },
      matrix: [
        ['Model', 'Params', 'BLEU', 'Notes'],
        ['Base', '65M', '28.4', 'Baseline'],
        ['Big', '213M', '29.3', 'Scaled']
      ]
    };

    const result = toExtractedTable(table, { page: 2, index: 3 });

    assert.deepEqual(result, {
      id: 'p2-table3',
      page: 2,
      index: 3,
      bbox: [10, 20, 410, 220],
      detection: 'full-grid',
      headers: ['Model', 'Params', 'BLEU', 'Notes'],
      rows: [
        ['Base', '65M', '28.4', 'Baseline'],
        ['Big', '213M', '29.3', 'Scaled']
      ],
      headerRows: 1,
      confidence: null,
      warnings: []
    });
  });

  await t.test('pads ragged rows to column count and emits warning', () => {
    const table = {
      bbox: [0, 0, 100, 100],
      geometry: { isBorderless: true, headerRows: 1 },
      matrix: [
        ['A', 'B', 'C'],
        ['1', '2'],
        ['4', '5', '6']
      ]
    };

    const result = toExtractedTable(table, { page: 1, index: 1 });

    assert.equal(result.detection, 'borderless');
    assert.deepEqual(result.rows, [
      ['1', '2', ''],
      ['4', '5', '6']
    ]);
    assert.ok(result.warnings.includes('ragged rows padded'));
  });

  await t.test('generates fallback headers and warning when headerRows is 0', () => {
    const table = {
      bbox: [0, 0, 100, 100],
      geometry: { headerRows: 0 },
      matrix: [
        ['x1', 'y1', 'z1'],
        ['x2', 'y2', 'z2']
      ]
    };

    const result = toExtractedTable(table, { page: 1, index: 1 });

    assert.equal(result.headerRows, 0);
    assert.deepEqual(result.headers, ['Column 1', 'Column 2', 'Column 3']);
    assert.deepEqual(result.rows, [
      ['x1', 'y1', 'z1'],
      ['x2', 'y2', 'z2']
    ]);
    assert.ok(result.warnings.includes('no header row detected'));
  });

  await t.test('flattens merged multi-row headers without cross-column deduplication', () => {
    const table = {
      bbox: [10, 20, 400, 200],
      geometry: { isFullGrid: true, headerRows: 2 },
      matrix: [
        ['Model', 'Results', 'Results', 'Notes'],
        ['', 'BLEU', 'Params', ''],
        ['Transformer', '28.4', '65M', 'Base']
      ]
    };

    const result = toExtractedTable(table, { page: 1, index: 1 });

    assert.deepEqual(result.headers, [
      'Model',
      'Results / BLEU',
      'Results / Params',
      'Notes'
    ]);
    assert.deepEqual(result.rows, [['Transformer', '28.4', '65M', 'Base']]);
  });

  await t.test('emits empty table warning when there are no body rows', () => {
    const table = {
      bbox: [0, 0, 100, 50],
      geometry: { isFullGrid: true, headerRows: 1 },
      matrix: [['Col1', 'Col2']]
    };

    const result = toExtractedTable(table, { page: 1, index: 1 });

    assert.deepEqual(result.headers, ['Col1', 'Col2']);
    assert.deepEqual(result.rows, []);
    assert.ok(result.warnings.includes('empty table'));
  });

  await t.test('converts null and undefined cells to empty strings', () => {
    const table = {
      bbox: [0, 0, 100, 100],
      geometry: { isFullGrid: true, headerRows: 1 },
      matrix: [
        ['A', 'B', 'C', 'D'],
        ['val', null, undefined, 'end']
      ]
    };

    const result = toExtractedTable(table, { page: 1, index: 1 });

    assert.deepEqual(result.rows, [['val', '', '', 'end']]);
  });

  await t.test('never accesses table.cells', () => {
    const table = {
      bbox: [0, 0, 100, 100],
      geometry: { isFullGrid: true, headerRows: 1 },
      matrix: [
        ['H1', 'H2'],
        ['v1', 'v2']
      ]
    };
    Object.defineProperty(table, 'cells', {
      get() {
        throw new Error('cells must not be accessed');
      }
    });

    const result = toExtractedTable(table, { page: 1, index: 1 });

    assert.deepEqual(result.headers, ['H1', 'H2']);
    assert.deepEqual(result.rows, [['v1', 'v2']]);
  });
});
