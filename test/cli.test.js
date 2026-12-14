/**
 * @file test/cli.test.js
 * @description Automated test suite for paper-drift CLI and programmatic API.
 * Validates CLI flags, WebAssembly PDF parsing, dual-layer HTML generation, and page filters.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import { execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'assert';
import { fileURLToPath } from 'url';
import { convertPdfToHtml, convertPdfToImages, parsePageRange, tablesJson } from '../src/index.js';
import { toCsv } from '../src/tables/csv.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const samplePdfPath = path.resolve(__dirname, 'fixtures/sample.pdf');
const resultsOutputDir = path.resolve(__dirname, 'results/cli-test');

function runTest(name, fn) {
  try {
    fn();
    console.log(`  \x1b[32m✔\x1b[0m ${name}`);
  } catch (err) {
    console.error(`  \x1b[31m✖\x1b[0m ${name}`);
    console.error(`    ${err.message}`);
    process.exit(1);
  }
}

async function runAsyncTest(name, fn) {
  try {
    await fn();
    console.log(`  \x1b[32m✔\x1b[0m ${name}`);
  } catch (err) {
    console.error(`  \x1b[31m✖\x1b[0m ${name}`);
    console.error(`    ${err.message}`);
    process.exit(1);
  }
}

console.log('\n\x1b[1m\x1b[36mRunning paper-drift Test Suite\x1b[0m');

// Ensure fixture exists
if (!fs.existsSync(samplePdfPath)) {
  execSync(`node "${path.resolve(__dirname, 'scripts/generate-sample.js')}"`, { stdio: 'inherit' });
}

// Clean stale previous outputs before starting this run to avoid overlapping
if (fs.existsSync(resultsOutputDir)) {
  fs.rmSync(resultsOutputDir, { recursive: true, force: true });
}
fs.mkdirSync(resultsOutputDir, { recursive: true });

try {
  // 1. Page range parser unit test
  runTest('parsePageRange() parses numeric ranges and lists correctly', () => {
    const range1 = parsePageRange('1-3', 5);
    if (JSON.stringify(range1) !== JSON.stringify([0, 1, 2])) throw new Error(`Unexpected range: ${JSON.stringify(range1)}`);

    const range2 = parsePageRange('1,3,5', 5);
    if (JSON.stringify(range2) !== JSON.stringify([0, 2, 4])) throw new Error(`Unexpected range: ${JSON.stringify(range2)}`);

    const range3 = parsePageRange('all', 3);
    if (JSON.stringify(range3) !== JSON.stringify([0, 1, 2])) throw new Error(`Unexpected range: ${JSON.stringify(range3)}`);

    const range4 = parsePageRange(2, 5);
    if (JSON.stringify(range4) !== JSON.stringify([1])) throw new Error(`Unexpected single number range: ${JSON.stringify(range4)}`);

    const range5 = parsePageRange([1, 3], 5);
    if (JSON.stringify(range5) !== JSON.stringify([0, 2])) throw new Error(`Unexpected array range: ${JSON.stringify(range5)}`);

    const range6 = parsePageRange([4, 2, 2, 1, 4], 5);
    if (JSON.stringify(range6) !== JSON.stringify([0, 1, 3])) throw new Error(`Array range should be deduplicated and sorted: ${JSON.stringify(range6)}`);
  });

  runTest('parsePageRange() throws on invalid syntax (1,foo, foo, 1,,2, 0, 5-2)', () => {
    const invalidRanges = ['1,foo', 'foo', '1,,2', '0', '5-2'];
    for (const invalid of invalidRanges) {
      assert.throws(
        () => parsePageRange(invalid, 10),
        /Invalid page range syntax/,
        `Expected parsePageRange to throw for "${invalid}"`
      );
    }
  });

  // 2. CLI --help flag
  runTest('CLI responds to --help flag', () => {
    const output = execSync('node bin/cli.js --help', { encoding: 'utf-8' });
    if (!output.includes('paper-drift') || !output.includes('USAGE:')) {
      throw new Error('Help output missing expected headers');
    }
  });

  // 3. CLI --version flag
  runTest('CLI responds to --version flag', () => {
    const output = execSync('node bin/cli.js --version', { encoding: 'utf-8' });
    if (!output.includes('paper-drift v')) {
      throw new Error('Version output missing expected version string');
    }
  });

  // 4. CLI file conversion test
  const cliOutputFile = path.join(resultsOutputDir, 'sample.html');
  runTest('CLI converts PDF to standalone HTML with background', () => {
    if (fs.existsSync(cliOutputFile)) fs.unlinkSync(cliOutputFile);
    execSync(`node bin/cli.js "${samplePdfPath}" "${cliOutputFile}" --scale 1.5`, { stdio: 'pipe' });

    if (!fs.existsSync(cliOutputFile)) throw new Error('Output HTML was not created');
    const content = fs.readFileSync(cliOutputFile, 'utf-8');
    if (!content.includes('class="pdf-page"') || !content.includes('paper-drift')) {
      throw new Error('Output HTML missing expected page markup');
    }
  });

  // 4a. CLI auto-creates non-existent destination directory
  runTest('CLI auto-creates non-existent destination directory for HTML and JSON outputs', () => {
    const nestedDir = path.join(resultsOutputDir, 'nested', 'deep', 'dir');
    const nestedHtml = path.join(nestedDir, 'out.html');
    const nestedJson = path.join(nestedDir, 'out.json');
    if (fs.existsSync(nestedDir)) fs.rmSync(nestedDir, { recursive: true, force: true });

    execSync(`node bin/cli.js "${samplePdfPath}" "${nestedHtml}"`, { stdio: 'pipe' });
    if (!fs.existsSync(nestedHtml)) throw new Error('Nested output HTML was not created');

    execSync(`node bin/cli.js "${samplePdfPath}" "${nestedJson}" --format json`, { stdio: 'pipe' });
    if (!fs.existsSync(nestedJson)) throw new Error('Nested output JSON was not created');
  });

  // 7. CLI format validation test
  runTest('CLI rejects unsupported --format and exits with non-zero code', () => {
    let failed = false;
    try {
      execSync(`node bin/cli.js "${samplePdfPath}" --format invalidFormat`, { stdio: 'pipe' });
    } catch (err) {
      failed = true;
    }
    if (!failed) throw new Error('CLI should have failed with invalid format');
  });

  // 7a. CLI argument validation tests
  runTest('CLI rejects missing arguments for flags and invalid scales or page ranges', () => {
    // Missing scale argument
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --scale`, { stdio: 'pipe' });
    });
    // Non-positive or non-numeric scale argument
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --scale abc`, { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --scale 0`, { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --scale -1.5`, { stdio: 'pipe' });
    });
    // Missing format argument
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --format`, { stdio: 'pipe' });
    });
    // Missing pages argument
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --pages`, { stdio: 'pipe' });
    });
    // Malformed page range syntax
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --pages invalid-range`, { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --pages 5-1`, { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --pages 0`, { stdio: 'pipe' });
    });
    // Missing output argument
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" -o`, { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" --output`, { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync(`node bin/cli.js "${samplePdfPath}" -o --format chunks`, { stdio: 'pipe' });
    });
    // Non-existent PDF input
    assert.throws(() => {
      execSync('node bin/cli.js non_existent_file.pdf', { stdio: 'pipe' });
    });
  });

  // 7c. CLI -o and --output flag support
  const cliOutputFlagAfter = path.join(resultsOutputDir, 'sample-flag-after.json');
  runTest('CLI supports -o flag after input file', () => {
    if (fs.existsSync(cliOutputFlagAfter)) fs.unlinkSync(cliOutputFlagAfter);
    execSync(`node bin/cli.js "${samplePdfPath}" --format chunks -o "${cliOutputFlagAfter}"`, { stdio: 'pipe' });
    if (!fs.existsSync(cliOutputFlagAfter)) throw new Error('Output file was not created');
    const parsed = JSON.parse(fs.readFileSync(cliOutputFlagAfter, 'utf-8'));
    assert.ok(Array.isArray(parsed));
  });

  const cliOutputFlagBefore = path.join(resultsOutputDir, 'sample-flag-before.json');
  runTest('CLI supports -o flag before input file', () => {
    if (fs.existsSync(cliOutputFlagBefore)) fs.unlinkSync(cliOutputFlagBefore);
    execSync(`node bin/cli.js -o "${cliOutputFlagBefore}" "${samplePdfPath}" --format chunks`, { stdio: 'pipe' });
    if (!fs.existsSync(cliOutputFlagBefore)) throw new Error('Output file was not created');
    const parsed = JSON.parse(fs.readFileSync(cliOutputFlagBefore, 'utf-8'));
    assert.ok(Array.isArray(parsed));
  });

  const cliOutputLongFlag = path.join(resultsOutputDir, 'sample-long-flag.json');
  runTest('CLI supports --output flag', () => {
    if (fs.existsSync(cliOutputLongFlag)) fs.unlinkSync(cliOutputLongFlag);
    execSync(`node bin/cli.js "${samplePdfPath}" --output "${cliOutputLongFlag}" --format json`, { stdio: 'pipe' });
    if (!fs.existsSync(cliOutputLongFlag)) throw new Error('Output file was not created');
    const parsed = JSON.parse(fs.readFileSync(cliOutputLongFlag, 'utf-8'));
    assert.strictEqual(typeof parsed.metadata.title, 'string');
  });

  // 7b. CLI JSON format export
  const cliOutputJson = path.join(resultsOutputDir, 'sample-ir.json');
  runTest('CLI exports Structured Document IR via --format json', () => {
    if (fs.existsSync(cliOutputJson)) fs.unlinkSync(cliOutputJson);
    execSync(`node bin/cli.js "${samplePdfPath}" "${cliOutputJson}" --format json`, { stdio: 'pipe' });
    if (!fs.existsSync(cliOutputJson)) throw new Error('Output IR JSON was not created');
    const parsed = JSON.parse(fs.readFileSync(cliOutputJson, 'utf-8'));
    assert.strictEqual(typeof parsed.metadata.title, 'string');
    assert.strictEqual(typeof parsed.metadata.pageCount, 'number');
    assert.ok(Array.isArray(parsed.pages) && parsed.pages.length > 0);
  });

  // 8. CLI image conversion test
  const cliOutputImage = path.join(resultsOutputDir, 'sample.png');
  runTest('CLI converts PDF to high-res PNG image via --format image', () => {
    if (fs.existsSync(cliOutputImage)) fs.unlinkSync(cliOutputImage);
    execSync(`node bin/cli.js "${samplePdfPath}" "${cliOutputImage}" --format image --scale 1.5`, { stdio: 'pipe' });

    if (!fs.existsSync(cliOutputImage)) throw new Error('Output PNG was not created');
    const stats = fs.statSync(cliOutputImage);
    if (stats.size < 1000) throw new Error('Generated PNG file is too small');
  });

  // 9. CLI base64 export test
  const cliOutputBase64 = path.join(resultsOutputDir, 'sample-base64.json');
  runTest('CLI exports Base64 JSON via --format base64', () => {
    if (fs.existsSync(cliOutputBase64)) fs.unlinkSync(cliOutputBase64);
    execSync(`node bin/cli.js "${samplePdfPath}" "${cliOutputBase64}" --format base64`, { stdio: 'pipe' });

    if (!fs.existsSync(cliOutputBase64)) throw new Error('Output Base64 JSON was not created');
    const jsonContent = JSON.parse(fs.readFileSync(cliOutputBase64, 'utf-8'));
    if (!jsonContent.pages || jsonContent.pages.length === 0) throw new Error('Base64 JSON missing pages array');
    if (!jsonContent.pages[0].dataUrl.startsWith('data:image/png;base64,')) throw new Error('Invalid dataUrl format');
  });

  // 9b. CLI bundle export test
  const cliOutputBundle = path.join(resultsOutputDir, 'sample-bundle.json');
  runTest('CLI exports Unified Bundle JSON via --format bundle', () => {
    if (fs.existsSync(cliOutputBundle)) fs.unlinkSync(cliOutputBundle);
    execSync(`node bin/cli.js "${samplePdfPath}" "${cliOutputBundle}" --format bundle`, { stdio: 'pipe' });

    if (!fs.existsSync(cliOutputBundle)) throw new Error('Output Bundle JSON was not created');
    const jsonContent = JSON.parse(fs.readFileSync(cliOutputBundle, 'utf-8'));
    assert.strictEqual(jsonContent.success, true);
    assert.ok(jsonContent.metadata);
    assert.ok(Array.isArray(jsonContent.pages) && jsonContent.pages.length === 1);
    assert.ok(Array.isArray(jsonContent.sections));
    assert.ok(typeof jsonContent.markdown === 'string');
  });

  // 10. Programmatic convertPdfToImages API test
  await runAsyncTest('Programmatic convertPdfToImages API returns PNG buffer and base64', async () => {
    const result = await convertPdfToImages(samplePdfPath, { scale: 1.0 });
    if (result.pagesProcessed !== 1) throw new Error(`Expected 1 page, got ${result.pagesProcessed}`);
    const page = result.pages[0];
    if (!Buffer.isBuffer(page.buffer)) throw new Error('page.buffer is not a Buffer');
    if (!page.base64 || page.base64.length < 500) throw new Error('page.base64 is missing or invalid');
    if (!page.dataUrl.startsWith('data:image/png;base64,')) throw new Error('page.dataUrl is invalid');
  });

  // 11. Programmatic API with Buffer input
  await runAsyncTest('Programmatic API converts Buffer input with text layer', async () => {
    const buffer = fs.readFileSync(samplePdfPath);
    const result = await convertPdfToHtml(buffer, {
      title: 'Buffer Test',
      withBg: false
    });

    if (result.pagesProcessed !== 1) throw new Error(`Expected 1 page, got ${result.pagesProcessed}`);
    if (!result.html.includes('Buffer Test')) throw new Error('Title missing from generated document');
    if (!result.html.includes('pdf-text-layer')) throw new Error('Text layer missing from generated document');
  });

  // 12. CLI exports single page to target directory
  const cliDirTarget = path.join(resultsOutputDir, 'target-dir');
  runTest('CLI places single matching page into specified destination directory', () => {
    if (fs.existsSync(cliDirTarget)) fs.rmSync(cliDirTarget, { recursive: true, force: true });
    execSync(`node bin/cli.js "${samplePdfPath}" "${cliDirTarget}" --pages 1 --format image`, { stdio: 'pipe' });

    const expectedFile = path.join(cliDirTarget, 'sample.png');
    if (!fs.existsSync(expectedFile)) throw new Error(`Expected image in target directory: ${expectedFile}`);
    if (fs.existsSync(path.join(process.cwd(), 'sample.png'))) {
      fs.unlinkSync(path.join(process.cwd(), 'sample.png'));
      throw new Error('Image was erroneously placed in cwd instead of target directory');
    }
  });

  // 13. convertPdfToHtml with format text skips background rendering
  await runAsyncTest('convertPdfToHtml with format: text skips background image generation', async () => {
    const result = await convertPdfToHtml(samplePdfPath, { format: 'text' });
    if (result.html.includes('class="pdf-bg-layer"')) {
      throw new Error('Text format should not generate background image layers');
    }
  });

  // 14. CLI serve command tests
  runTest('CLI serve --help displays microservice daemon usage and endpoints', () => {
    const output = execSync('node bin/cli.js serve --help', { encoding: 'utf-8' });
    assert.ok(output.includes('paper-drift serve'));
    assert.ok(output.includes('--port'));
    assert.ok(output.includes('/api/health'));
  });

  runTest('CLI serve rejects invalid port range (> 65535 or <= 0)', () => {
    let threw = false;
    try {
      execSync('node bin/cli.js serve --port 99999', { stdio: 'pipe' });
    } catch (err) {
      threw = true;
      assert.strictEqual(err.status, 1);
    }
    assert.strictEqual(threw, true, 'Expected invalid port to exit with non-zero status');

    // Strict integer validation: trailing garbage, decimals, non-numeric
    assert.throws(() => {
      execSync('node bin/cli.js serve --port 7490abc', { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync('node bin/cli.js serve --port 7490.5', { stdio: 'pipe' });
    });
    assert.throws(() => {
      execSync('node bin/cli.js serve -p abc', { stdio: 'pipe' });
    });
  });

  runTest('CLI serve rejects unknown arguments', () => {
    let threw = false;
    try {
      execSync('node bin/cli.js serve --unknown-flag', { stdio: 'pipe' });
    } catch (err) {
      threw = true;
      assert.strictEqual(err.status, 1);
    }
    assert.strictEqual(threw, true, 'Expected unknown flag to exit with non-zero status');
  });

  // 15. CLI extract-tables command tests
  await runAsyncTest('CLI extract-tables writes one CSV per table for LoRA page 8', async () => {
    const loraPdf = path.resolve(__dirname, 'fixtures/benchmarks/03-lora-low-rank-adaptation.pdf');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-drift-extract-tables-'));
    try {
      const out = execSync(
        `node bin/cli.js extract-tables "${loraPdf}" --out "${tmpDir}" --page 8`,
        { cwd: path.resolve(__dirname, '..'), encoding: 'utf-8' }
      );
      const writtenLines = out.trim().split(/\r?\n/);
      assert.strictEqual(writtenLines.length, 3);

      const expectedNames = ['p8-table1.csv', 'p8-table2.csv', 'p8-table3.csv'];
      for (const name of expectedNames) {
        const filePath = path.join(tmpDir, name);
        assert.ok(fs.existsSync(filePath), `Expected CSV file: ${filePath}`);
      }

      const expectedTables = await tablesJson(loraPdf, { pages: '8' });
      const firstExpectedHeaderLine = toCsv({ headers: expectedTables[0].headers, rows: [] });
      const firstActualLine = fs.readFileSync(path.join(tmpDir, 'p8-table1.csv'), 'utf-8').split(/\r?\n/)[0];
      assert.strictEqual(firstActualLine, firstExpectedHeaderLine);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  console.log('\n\x1b[32m✔ All tests completed successfully! Outputs preserved in test/results/cli-test/\x1b[0m\n');
} finally {
  // Retain output results on disk per user request
}
