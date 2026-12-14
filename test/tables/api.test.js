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
});
