/**
 * @file test/tables/csv.test.js
 * @description Unit tests for toCsv in src/tables/csv.js.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../../src/tables/csv.js';

test('toCsv', async (t) => {
  await t.test('quotes commas, embedded double quotes, and newlines per RFC 4180', () => {
    const table = {
      headers: ['Col,1', 'Col"2', 'Col\n3'],
      rows: [
        ['a,b', 'say "hi"', 'line1\nline2'],
        ['plain', 'x""y', 'r1\r\nr2']
      ]
    };

    const expected =
      '"Col,1","Col""2","Col\n3"\r\n' +
      '"a,b","say ""hi""","line1\nline2"\r\n' +
      'plain,"x""""y","r1\r\nr2"';

    assert.equal(toCsv(table), expected);
  });

  await t.test('quotes fields with leading or trailing whitespace', () => {
    const table = {
      headers: ['A', 'B', 'C'],
      rows: [[' lead', 'trail ', ' both ']]
    };

    assert.equal(toCsv(table), 'A,B,C\r\n" lead","trail "," both "');
  });

  await t.test('keeps empty strings as unquoted empty fields', () => {
    const table = {
      headers: ['A', 'B', 'C'],
      rows: [
        ['', 'mid', ''],
        ['x', '', 'z']
      ]
    };

    assert.equal(toCsv(table), 'A,B,C\r\n,mid,\r\nx,,z');
  });

  await t.test('leaves formula-like values unchanged by default', () => {
    const table = {
      headers: ['Eq', 'Plus', 'Minus', 'At'],
      rows: [['=SUM(A1:A2)', '+1+2', '-5', '@cmd']]
    };

    assert.equal(toCsv(table), 'Eq,Plus,Minus,At\r\n=SUM(A1:A2),+1+2,-5,@cmd');
  });

  await t.test('escapes formula prefixes =, +, -, @ when escapeFormulas is true', () => {
    const table = {
      headers: ['Eq', 'Plus', 'Minus', 'At'],
      rows: [
        ['=SUM(A1:A2)', '+1+2', '-5', '@cmd'],
        ['=A1,B1', 'normal', '-1', '@"x"']
      ]
    };

    const expected =
      'Eq,Plus,Minus,At\r\n' +
      "'=SUM(A1:A2),'+1+2,'-5,'@cmd\r\n" +
      '"\'=A1,B1",normal,\'-1,"\'@""x"""';

    assert.equal(toCsv(table, { escapeFormulas: true }), expected);
  });

  await t.test('prepends UTF-8 BOM when bom option is true', () => {
    const table = {
      headers: ['A', 'B'],
      rows: [['1', '2']]
    };

    const withBom = toCsv(table, { bom: true });
    const withoutBom = toCsv(table);

    assert.equal(withBom, '\uFEFFA,B\r\n1,2');
    assert.ok(!withoutBom.startsWith('\uFEFF'));
  });

  await t.test('uses CRLF line endings with no trailing CRLF', () => {
    const table = {
      headers: ['A', 'B'],
      rows: [
        ['1', '2'],
        ['3', '4']
      ]
    };

    const csv = toCsv(table);

    assert.equal(csv, 'A,B\r\n1,2\r\n3,4');
    assert.ok(!csv.endsWith('\r\n'));
    assert.ok(!csv.endsWith('\n'));
  });

  await t.test('throws TypeError with exact message on ragged rows', () => {
    const table = {
      headers: ['A', 'B', 'C'],
      rows: [['1', '2']]
    };

    assert.throws(
      () => toCsv(table),
      (err) => err instanceof TypeError && err.message === 'Row 0 has length 2, expected 3'
    );
  });
});
