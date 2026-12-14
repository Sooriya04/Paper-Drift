/**
 * @file src/tables/index.js
 * @description Public table extraction API returning normalized ExtractedTable payloads.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import fs from 'fs';
import mupdf from 'mupdf';
import { parsePageRange } from '../converter.js';
import { extractPageVectorsAndText } from '../vectors/walker.js';
import { rulesFromVector } from '../vectors/rules.js';
import { reconstructTables } from './grid.js';
import { toExtractedTable } from './serialize.js';

/**
 * @typedef {import('./types.js').ExtractedTable} ExtractedTable
 */

/**
 * Extracts tables from a PDF document as normalized ExtractedTable JSON objects.
 *
 * @param {string|Buffer|Uint8Array} input - File path or binary buffer of the PDF.
 * @param {Object} [options={}] - Extraction options.
 * @param {string|number|number[]} [options.pages='all'] - Page range specification (e.g. "1-5", "2,4", "all").
 * @param {string|number|number[]} [options.pageRange='all'] - Legacy alias for `pages`.
 * @returns {Promise<ExtractedTable[]>}
 */
export async function tablesJson(input, options = {}) {
  const pageRangeStr = options?.pages !== undefined ? options.pages : (options?.pageRange ?? 'all');

  let pdfBuffer;
  if (typeof input === 'string') {
    if (!fs.existsSync(input)) {
      throw new Error(`File not found: ${input}`);
    }
    pdfBuffer = fs.readFileSync(input);
  } else if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    pdfBuffer = input;
  } else {
    throw new TypeError('Input must be a valid file path string, Buffer, or Uint8Array.');
  }

  const doc = mupdf.Document.openDocument(pdfBuffer, 'application/pdf');
  try {
    const totalPages = doc.countPages();
    const targetIndices = parsePageRange(pageRangeStr, totalPages);

    if (targetIndices.length === 0) {
      throw new Error(`No matching pages found for page range: "${pageRangeStr}" (Document has ${totalPages} pages).`);
    }

    /** @type {ExtractedTable[]} */
    const extracted = [];

    for (const pageIndex of targetIndices) {
      const pageNumber = pageIndex + 1;
      const page = doc.loadPage(pageIndex);
      try {
        const bounds = page.getBounds();
        const width = bounds[2] - bounds[0];
        const height = bounds[3] - bounds[1];

        const { lines, vectors } = extractPageVectorsAndText(page);
        const rules = [];
        for (const v of vectors) {
          rules.push(...rulesFromVector(v));
        }

        const pageTables = reconstructTables(rules, lines, width, height);
        pageTables.sort((a, b) => (a.bbox[1] - b.bbox[1]) || (a.bbox[0] - b.bbox[0]));

        for (let i = 0; i < pageTables.length; i++) {
          extracted.push(toExtractedTable(pageTables[i], { page: pageNumber, index: i + 1 }));
        }
      } finally {
        try {
          page.destroy();
        } catch {}
      }
    }

    return extracted;
  } finally {
    try {
      doc.destroy();
    } catch {}
  }
}
