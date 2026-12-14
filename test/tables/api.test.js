/**
 * @file test/tables/api.test.js
 * @description Smoke test for public tablesJson API in src/index.js.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tablesJson } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ATTENTION_PDF = path.resolve(__dirname, '../fixtures/benchmarks/01-attention-is-all-you-need.pdf');
const LORA_PDF = path.resolve(__dirname, '../fixtures/benchmarks/03-lora-low-rank-adaptation.pdf');

test('tablesJson public API', async (t) => {
  await t.test('extracts normalized ExtractedTable objects from a PDF path and Buffer', async () => {
    assert.ok(fs.existsSync(ATTENTION_PDF), 'Attention PDF fixture exists');

    const fromPath = await tablesJson(ATTENTION_PDF, { pages: '6' });
    assert.ok(Array.isArray(fromPath));
    assert.ok(fromPath.length >= 1, 'Expected at least 1 table on page 6 of Attention PDF');

    const first = fromPath[0];
    assert.equal(first.page, 6);
    assert.equal(first.index, 1);
    assert.equal(first.id, 'p6-table1');
    assert.ok(Array.isArray(first.headers) && first.headers.length > 0);
    assert.ok(Array.isArray(first.rows));
    assert.ok(first.rows.every(r => r.length === first.headers.length));

    const buf = fs.readFileSync(ATTENTION_PDF);
    const fromBuffer = await tablesJson(buf, { pageRange: '6' });
    assert.deepEqual(fromBuffer, fromPath);
  });

  await t.test('rejects invalid input types with TypeError', async () => {
    await assert.rejects(() => tablesJson(123), TypeError);
  });

  await t.test('assigns index in reading order (bbox top, then left) even when reconstructTables detects lower table first', async () => {
    assert.ok(fs.existsSync(LORA_PDF), 'LoRA PDF fixture exists');

    const tables = await tablesJson(LORA_PDF, { pages: '8' });
    assert.equal(tables.length, 3);

    assert.deepEqual(
      tables.map(tbl => ({ id: tbl.id, page: tbl.page, index: tbl.index })),
      [
        { id: 'p8-table1', page: 8, index: 1 },
        { id: 'p8-table2', page: 8, index: 2 },
        { id: 'p8-table3', page: 8, index: 3 }
      ]
    );

    for (let i = 1; i < tables.length; i++) {
      const prev = tables[i - 1];
      const curr = tables[i];
      assert.ok(
        prev.bbox[1] < curr.bbox[1] || (prev.bbox[1] === curr.bbox[1] && prev.bbox[0] <= curr.bbox[0]),
        `Expected table ${i} top/left (${prev.bbox[1]}, ${prev.bbox[0]}) <= table ${i + 1} (${curr.bbox[1]}, ${curr.bbox[0]})`
      );
    }
  });

  await t.test('restarts index at 1 on each page across multi-page extraction', async () => {
    assert.ok(fs.existsSync(LORA_PDF), 'LoRA PDF fixture exists');

    const tables = await tablesJson(LORA_PDF, { pages: '7-8' });
    const page7 = tables.filter(tbl => tbl.page === 7);
    const page8 = tables.filter(tbl => tbl.page === 8);

    assert.ok(page7.length >= 1, 'Expected at least 1 table on page 7');
    assert.ok(page8.length >= 1, 'Expected at least 1 table on page 8');

    assert.deepEqual(page7.map(tbl => tbl.index), page7.map((_, i) => i + 1));
    assert.deepEqual(page8.map(tbl => tbl.index), page8.map((_, i) => i + 1));
    assert.equal(page7[0].id, 'p7-table1');
    assert.equal(page8[0].id, 'p8-table1');
  });
});
