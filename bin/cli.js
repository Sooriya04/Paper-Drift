#!/usr/bin/env node
/**
 * @file bin/cli.js
 * @description Command-line interface executable for paper-drift.
 * High-performance WebAssembly PDF to Image & Base64 rasterizer, HTML viewer, GFM Markdown converter,
 * spatial text extractor, and Structured Document IR JSON export.
 * Part of paper-drift - https://github.com/Sooriya04/Paper-Drift
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { convertPdfToImages, streamPdfPages, convertPdfToHtml, convertPdfToMarkdown, extractPdfImages, convertPdfToDocumentIR, exportToJson, parsePdfBundle, chunkPdfForRag, validatePageRangeSyntax, tablesJson } from '../src/index.js';
import { toCsv } from '../src/tables/csv.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read package metadata for version flag
const packageJson = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../package.json'), 'utf-8')
);

function printHelp() {
  console.log(`
\x1b[1m\x1b[36mpaper-drift\x1b[0m v${packageJson.version}
High-performance, zero-Chromium WebAssembly PDF to Image, Markdown (GFM), HTML, and Structured Document IR engine.

\x1b[1mUSAGE:\x1b[0m
  $ paper-drift <input.pdf> [output] [options]
  $ paper-drift extract-tables <input.pdf> --out <dir> [--page <range>]
  $ paper-drift serve [--port <num>]

\x1b[1mARGUMENTS:\x1b[0m
  input.pdf        Path to the PDF file to convert
  output           (Optional) Destination file or directory path

\x1b[1mOPTIONS:\x1b[0m
  -o, --output <path>  Destination file or directory path (alternative to positional [output])
  --format <fmt>       Output format: image (png) | base64 | html | markdown (md) | text | json | ir | bundle | chunks (default: image)
  -i, --extract-images [dir] Extract embedded raster images & vector figures (optional directory)
  --scale <num>        DPI resolution scale factor (default: 2.0 = Retina 144 DPI, 3.0 = 216 DPI)
  --max-chunk-chars <num> Maximum character limit for semantic RAG chunks (default: 1500)
  --pages <range>      Target pages to convert (e.g. "1-5", "2,4,6", 1, default: "all")
  --no-bg              Text-only mode for HTML format (disables background raster rendering)
  -p, --port <num>     Port number for daemon server (used with serve, default: 7490)
  -v, --version        Show version number
  -h, --help           Display this help message

\x1b[1mEXAMPLES:\x1b[0m
  $ paper-drift serve --port 7490                        # Launch persistent microservice daemon on port 7490
  $ paper-drift paper.pdf --format image                 # Convert all pages to high-res PNG images
  $ paper-drift paper.pdf output.png --pages 1           # Convert page 1 to output.png
  $ paper-drift paper.pdf images/ --format image         # Export pages into an images/ directory
  $ paper-drift paper.pdf --format base64                # Export pages as Base64 JSON
  $ paper-drift paper.pdf --format json                  # Export Structured Document IR JSON
  $ paper-drift paper.pdf bundle.json --format bundle    # Export Unified All-in-One Bundle JSON
  $ paper-drift paper.pdf chunks.json --format chunks    # Export Semantic RAG Chunks JSON
  $ paper-drift paper.pdf --format chunks -o chunks.json # Export Semantic RAG Chunks JSON via -o flag
  $ paper-drift paper.pdf output.html --format html      # Export standalone HTML viewer
  $ paper-drift paper.pdf output.md --format markdown    # Convert to publication-grade GFM Markdown
  $ paper-drift paper.pdf output.md -i                   # Markdown with embedded images & figures
  $ paper-drift paper.pdf -i assets/                     # Extract all images & vector figures directly
`);
}

async function run() {
  const args = process.argv.slice(2);

  // Handle CLI daemon subcommand: paper-drift serve [--port <num>]
  if (args[0] === 'serve') {
    let port = (process.env.PORT && /^\d+$/.test(process.env.PORT)) ? parseInt(process.env.PORT, 10) : 7490;
    for (let i = 1; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--port' || arg === '-p') {
        const portStr = args[++i];
        if (!portStr || !/^\d+$/.test(portStr)) {
          console.error(`\x1b[31m[ERROR]\x1b[0m Invalid or missing port number after ${arg}`);
          process.exit(1);
        }
        port = parseInt(portStr, 10);
        if (port < 1 || port > 65535) {
          console.error(`\x1b[31m[ERROR]\x1b[0m Port must be an integer between 1 and 65535, received: ${port}`);
          process.exit(1);
        }
      } else if (arg === '-h' || arg === '--help') {
        console.log(`
\x1b[1m\x1b[36mpaper-drift serve\x1b[0m
Start the paper-drift HTTP microservice daemon and WebAssembly document studio.

\x1b[1mUSAGE:\x1b[0m
  $ paper-drift serve [options]

\x1b[1mOPTIONS:\x1b[0m
  -p, --port <num>   Port number to listen on (default: 7490 or $PORT)
  -h, --help         Display this help message

\x1b[1mENDPOINTS:\x1b[0m
  GET  /api/health            Health check & status endpoint (JSON)
  POST /api/parse-full        Unified All-in-One document bundle parser
  POST /api/chunk-rag         Semantic RAG chunking with table/math isolation
  POST /api/convert-markdown  GFM Markdown converter
`);
        process.exit(0);
      } else {
        console.error(`\x1b[31m[ERROR]\x1b[0m Unknown option for serve: ${arg}`);
        process.exit(1);
      }
    }

    const { startServer } = await import('../server/server.js');
    await startServer(port);
    return;
  }

  // Handle extract-tables subcommand: paper-drift extract-tables <pdf> --out <dir> [--page <range>]
  if (args[0] === 'extract-tables') {
    const printExtractTablesUsage = () => {
      console.error('Usage: paper-drift extract-tables <pdf> --out <dir> [--page <range>]');
    };

    let pdfArg = null;
    let outDirArg = null;
    let pageArg = null;

    for (let i = 1; i < args.length; i++) {
      const arg = args[i];
      if (arg === '-h' || arg === '--help') {
        console.log('Usage: paper-drift extract-tables <pdf> --out <dir> [--page <range>]');
        process.exit(0);
      } else if (arg === '--out') {
        const val = args[++i];
        if (!val || val.startsWith('-')) {
          printExtractTablesUsage();
          process.exit(1);
        }
        outDirArg = val;
      } else if (arg === '--page' || arg === '--pages') {
        const val = args[++i];
        if (!val || val.startsWith('-')) {
          printExtractTablesUsage();
          process.exit(1);
        }
        if (!validatePageRangeSyntax(val)) {
          console.error(`Error: Invalid page range "${val}".`);
          process.exit(1);
        }
        pageArg = val;
      } else if (arg.startsWith('-')) {
        console.error(`Error: Unknown option for extract-tables: ${arg}`);
        printExtractTablesUsage();
        process.exit(1);
      } else if (!pdfArg) {
        pdfArg = arg;
      } else {
        console.error(`Error: Unexpected argument: ${arg}`);
        printExtractTablesUsage();
        process.exit(1);
      }
    }

    if (!pdfArg || !outDirArg) {
      printExtractTablesUsage();
      process.exit(1);
    }

    const resolvedPdf = path.resolve(process.cwd(), pdfArg);
    if (!fs.existsSync(resolvedPdf)) {
      console.error(`Error: Input file does not exist: ${resolvedPdf}`);
      process.exit(1);
    }

    const resolvedOut = path.resolve(process.cwd(), outDirArg);
    fs.mkdirSync(resolvedOut, { recursive: true });

    const tables = await tablesJson(resolvedPdf, pageArg ? { pages: pageArg } : {});
    if (tables.length === 0) {
      console.log('no tables found');
      process.exit(0);
    }

    for (const table of tables) {
      const destPath = path.join(resolvedOut, `${table.id}.csv`);
      fs.writeFileSync(destPath, toCsv(table), 'utf-8');
      console.log(destPath);
    }
    process.exit(0);
  }

  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printHelp();
    process.exit(0);
  }

  if (args.includes('-v') || args.includes('--version')) {
    console.log(`paper-drift v${packageJson.version}`);
    process.exit(0);
  }

  // Parse positional and flag arguments
  let inputFile = null;
  let outputFile = null;
  let format = null;
  let scale = 2.0;
  let withBg = true;
  let pageRange = 'all';
  let extractImages = null;
  let maxChunkChars = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--format') {
      const val = args[++i];
      if (!val || val.startsWith('-')) {
        console.error('\x1b[31mError: Missing argument for --format\x1b[0m');
        process.exit(1);
      }
      format = val.toLowerCase();
    } else if (arg === '-o' || arg === '--output') {
      const val = args[++i];
      if (!val || val.startsWith('-')) {
        console.error(`\x1b[31mError: Missing argument for ${arg}\x1b[0m`);
        process.exit(1);
      }
      outputFile = val;
    } else if (arg === '--scale') {
      const val = args[++i];
      if (!val || val.startsWith('-')) {
        console.error('\x1b[31mError: Missing argument for --scale\x1b[0m');
        process.exit(1);
      }
      const parsedScale = parseFloat(val);
      if (isNaN(parsedScale) || parsedScale <= 0) {
        console.error(`\x1b[31mError: Invalid scale "${val}". Scale must be a positive number.\x1b[0m`);
        process.exit(1);
      }
      scale = parsedScale;
    } else if (arg === '--max-chunk-chars') {
      const val = args[++i];
      if (!val || val.startsWith('-')) {
        console.error('\x1b[31mError: Missing argument for --max-chunk-chars\x1b[0m');
        process.exit(1);
      }
      const parsed = parseInt(val, 10);
      if (isNaN(parsed) || parsed <= 50) {
        console.error(`\x1b[31mError: Invalid --max-chunk-chars "${val}". Must be a number greater than 50.\x1b[0m`);
        process.exit(1);
      }
      maxChunkChars = parsed;
    } else if (arg === '--no-bg') {
      withBg = false;
    } else if (arg === '--pages') {
      const val = args[++i];
      if (!val || val.startsWith('-')) {
        console.error('\x1b[31mError: Missing argument for --pages\x1b[0m');
        process.exit(1);
      }
      if (!validatePageRangeSyntax(val)) {
        console.error(`\x1b[31mError: Invalid page range "${val}". Expected "all", a single page (e.g. 1), list (e.g. 1,3,5), or range (e.g. 1-5).\x1b[0m`);
        process.exit(1);
      }
      pageRange = val;
    } else if (arg === '-i' || arg === '--extract-images') {
      const next = args[i + 1];
      if (next && !next.startsWith('-') && !next.toLowerCase().endsWith('.pdf') && !next.toLowerCase().endsWith('.md') && !next.toLowerCase().endsWith('.html') && !next.toLowerCase().endsWith('.json')) {
        extractImages = next;
        i++;
      } else {
        extractImages = true;
      }
    } else if (!arg.startsWith('-')) {
      if (!inputFile) {
        inputFile = arg;
      } else if (!outputFile) {
        outputFile = arg;
      }
    }
  }

  // Infer format from output file extension if not explicitly specified, otherwise default to image
  if (!format) {
    if (outputFile) {
      const ext = path.extname(outputFile).toLowerCase();
      if (ext === '.html') format = 'html';
      else if (ext === '.md' || ext === '.markdown') format = 'markdown';
      else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') format = 'image';
      else if (ext === '.json') format = 'json';
      else if (ext === '.txt') format = 'text';
      else if (extractImages) format = 'extract-images';
      else format = 'image';
    } else if (extractImages) {
      format = 'extract-images';
    } else {
      format = 'image';
    }
  }

  if (!inputFile) {
    console.error('\x1b[31mError: Missing required argument <input.pdf>\x1b[0m');
    printHelp();
    process.exit(1);
  }

  const resolvedInput = path.resolve(process.cwd(), inputFile);
  if (!fs.existsSync(resolvedInput)) {
    console.error(`\x1b[31mError: Input file does not exist: ${resolvedInput}\x1b[0m`);
    process.exit(1);
  }

  const validFormats = ['image', 'png', 'img', 'base64', 'html', 'text', 'json', 'ir', 'markdown', 'md', 'extract-images', 'images', 'assets', 'bundle', 'full', 'chunks', 'rag'];
  if (!validFormats.includes(format)) {
    console.error(`\x1b[31mError: Unsupported format "${format}". Supported: image (png) | base64 | html | markdown (md) | text | json | ir | bundle | chunks | extract-images\x1b[0m`);
    process.exit(1);
  }

  const isImageMode = format === 'image' || format === 'png' || format === 'img';
  const isBase64Mode = format === 'base64';
  const isJsonMode = format === 'json' || format === 'ir';
  const isMarkdownMode = format === 'markdown' || format === 'md';
  const isBundleMode = format === 'bundle' || format === 'full';
  const isChunksMode = format === 'chunks' || format === 'rag';
  const isExtractImagesMode = format === 'extract-images' || format === 'images' || format === 'assets';

  console.log(`\x1b[36mpaper-drift\x1b[0m v${packageJson.version}`);
  console.log(`Input:   ${resolvedInput}`);
  console.log(`Format:  ${format.toUpperCase()}`);
  console.log(`Config:  Scale=${scale}x (DPI=${Math.round(scale * 72)}), Pages=${pageRange}`);
  console.log('Running WebAssembly PDF engine...');

  try {
    const parsedInput = path.parse(resolvedInput);

    if (isImageMode) {
      const startTime = Date.now();
      const generatedFiles = [];
      let pagesProcessed = 0;

      let outDir = process.cwd();
      let namePrefix = parsedInput.name;
      let singleFileTarget = null;

      if (outputFile) {
        const resolvedOut = path.resolve(process.cwd(), outputFile);
        const parsedOut = path.parse(resolvedOut);
        if (parsedOut.ext) {
          singleFileTarget = resolvedOut.toLowerCase().endsWith('.png') ? resolvedOut : `${resolvedOut}.png`;
          outDir = parsedOut.dir;
          namePrefix = parsedOut.name;
        } else {
          outDir = resolvedOut;
          namePrefix = parsedInput.name;
        }
      }

      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      for await (const page of streamPdfPages(resolvedInput, {
        scale,
        pages: pageRange,
        onProgress: ({ current, total, pageNumber }) => {
          process.stdout.write(`Rendering page ${pageNumber} (${current}/${total})...\r`);
        }
      })) {
        pagesProcessed++;

        let destFile;
        if (page.totalMatchingPages === 1) {
          destFile = singleFileTarget || path.join(outDir, `${parsedInput.name}.png`);
        } else {
          destFile = path.join(outDir, `${namePrefix}-${page.pageNumber}.png`);
        }

        fs.writeFileSync(destFile, page.buffer);
        generatedFiles.push(destFile);
      }

      const durationMs = Date.now() - startTime;
      console.log(`\n\x1b[32m[OK] Rendered ${pagesProcessed} page(s) in ${durationMs}ms\x1b[0m`);
      for (const f of generatedFiles) {
        const stats = fs.statSync(f);
        const kb = (stats.size / 1024).toFixed(1);
        console.log(`  - ${path.relative(process.cwd(), f) || f} (${kb} KB)`);
      }
      console.log(`Completed successfully.\n`);
    } else if (isBase64Mode) {
      const result = await convertPdfToImages(resolvedInput, {
        scale,
        pages: pageRange,
        onProgress: ({ current, total, pageNumber }) => {
          process.stdout.write(`Extracting base64 page ${pageNumber} (${current}/${total})...\r`);
        }
      });

      let destFile = outputFile ? path.resolve(process.cwd(), outputFile) : path.join(process.cwd(), `${parsedInput.name}-base64.json`);
      if (!destFile.endsWith('.json') && !destFile.endsWith('.txt')) {
        destFile += '.json';
      }

      const destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      const outputJson = {
        document: parsedInput.base,
        scale,
        totalPages: result.totalPages,
        pagesProcessed: result.pagesProcessed,
        pages: result.pages.map(p => ({
          pageNumber: p.pageNumber,
          width: p.width,
          height: p.height,
          dataUrl: p.dataUrl,
          base64: p.base64
        }))
      };

      fs.writeFileSync(destFile, JSON.stringify(outputJson, null, 2), 'utf-8');
      const stats = fs.statSync(destFile);
      const kb = (stats.size / 1024).toFixed(1);

      console.log(`\n\x1b[32m[OK] Exported Base64 for ${result.pagesProcessed} page(s) in ${result.durationMs}ms\x1b[0m`);
      console.log(`Output: ${destFile} (${kb} KB)`);
      console.log(`File path: file://${destFile}\n`);
    } else if (isJsonMode) {
      const startTime = Date.now();
      const irDoc = await convertPdfToDocumentIR(resolvedInput, {
        pages: pageRange,
        scale,
        title: parsedInput.name
      });

      let destFile = outputFile ? path.resolve(process.cwd(), outputFile) : path.join(process.cwd(), `${parsedInput.name}-ir.json`);
      if (!destFile.endsWith('.json')) {
        destFile += '.json';
      }

      const destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      const jsonStr = exportToJson(irDoc);
      fs.writeFileSync(destFile, jsonStr, 'utf-8');
      const stats = fs.statSync(destFile);
      const kb = (stats.size / 1024).toFixed(1);
      const durationMs = Date.now() - startTime;
      console.log(`\n\x1b[32m[OK] Exported Structured Document IR (${irDoc.pages.length} pages) in ${durationMs}ms\x1b[0m`);
      console.log(`Output: ${destFile} (${kb} KB)`);
      console.log(`File path: file://${destFile}\n`);
    } else if (isBundleMode) {
      const startTime = Date.now();
      const result = await parsePdfBundle(resolvedInput, {
        scale,
        pages: pageRange,
        includeImages: true
      });

      let destFile = outputFile ? path.resolve(process.cwd(), outputFile) : path.join(process.cwd(), `${parsedInput.name}-bundle.json`);
      if (!destFile.endsWith('.json')) {
        destFile += '.json';
      }

      const destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      fs.writeFileSync(destFile, JSON.stringify(result, null, 2), 'utf-8');
      const stats = fs.statSync(destFile);
      const kb = (stats.size / 1024).toFixed(1);
      const durationMs = Date.now() - startTime;

      console.log(`\n\x1b[32m[OK] Unified Bundle exported in ${durationMs}ms\x1b[0m`);
      console.log(`  - Title:    ${result.metadata.title || 'Untitled'}`);
      console.log(`  - Authors:  ${result.metadata.authors.join(', ') || 'Unknown'}`);
      if (result.metadata.arxiv_id) console.log(`  - arXiv:    ${result.metadata.arxiv_id}`);
      console.log(`  - Pages:    ${result.pages.length} page(s) with dataUrls`);
      console.log(`  - Sections: ${result.sections.length} RAG chunk(s)`);
      console.log(`  - Output:   ${path.relative(process.cwd(), destFile) || destFile} (${kb} KB)`);
      console.log(`File path: file://${destFile}\n`);
    } else if (isChunksMode) {
      const startTime = Date.now();
      const chunks = await chunkPdfForRag(resolvedInput, {
        pages: pageRange,
        max_chunk_chars: maxChunkChars || undefined
      });

      let destFile = outputFile ? path.resolve(process.cwd(), outputFile) : path.join(process.cwd(), `${parsedInput.name}-chunks.json`);
      if (!destFile.endsWith('.json')) {
        destFile += '.json';
      }

      const destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      fs.writeFileSync(destFile, JSON.stringify(chunks, null, 2), 'utf-8');
      const stats = fs.statSync(destFile);
      const kb = (stats.size / 1024).toFixed(1);
      const durationMs = Date.now() - startTime;

      console.log(`\n\x1b[32m[OK] Semantic RAG Chunks (${chunks.length} chunks) generated in ${durationMs}ms\x1b[0m`);
      console.log(`Output: ${destFile} (${kb} KB)`);
      console.log(`File path: file://${destFile}\n`);
    } else if (isMarkdownMode) {
      let destFile = outputFile ? path.resolve(process.cwd(), outputFile) : path.join(process.cwd(), `${parsedInput.name}.md`);
      if (!destFile.endsWith('.md') && !destFile.endsWith('.markdown')) {
        destFile += '.md';
      }

      const destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      let extractImagesOption = false;
      if (extractImages) {
        let imagesDir;
        let linkPrefix;
        if (typeof extractImages === 'string') {
          imagesDir = path.resolve(process.cwd(), extractImages);
          linkPrefix = path.relative(destDir, imagesDir).replace(/\\/g, '/');
        } else {
          imagesDir = path.join(destDir, `${parsedInput.name}_assets`);
          linkPrefix = `${parsedInput.name}_assets`;
        }
        extractImagesOption = {
          dir: imagesDir,
          linkPrefix,
          scale
        };
      }

      const result = await convertPdfToMarkdown(resolvedInput, {
        pages: pageRange,
        extractImages: extractImagesOption,
        onProgress: ({ current, total, pageNumber }) => {
          process.stdout.write(`Converting page ${pageNumber} (${current}/${total})...\r`);
        }
      });

      fs.writeFileSync(destFile, result.markdown, 'utf-8');
      const stats = fs.statSync(destFile);
      const kb = (stats.size / 1024).toFixed(1);

      console.log(`\n\x1b[32m[OK] Converted ${result.pagesProcessed} of ${result.totalPages} pages in ${result.durationMs}ms\x1b[0m`);
      console.log(`Tables detected: ${result.tablesCount}`);
      if (result.imagesCount > 0) {
        console.log(`Assets extracted: ${result.imagesCount}`);
        for (const asset of result.assets) {
          const assetKb = asset.sizeKb ? ` (${asset.sizeKb} KB)` : '';
          const captionNote = asset.caption ? ` - "${asset.caption.slice(0, 45)}..."` : '';
          console.log(`  - [P.${asset.pageNumber}] [${asset.type}] ${asset.filename || asset.link}${assetKb}${captionNote}`);
        }
      }
      console.log(`Output: ${destFile} (${kb} KB)`);
      console.log(`File path: file://${destFile}\n`);
    } else if (isExtractImagesMode) {
      const startTime = Date.now();
      let targetDir;
      if (typeof extractImages === 'string') {
        targetDir = path.resolve(process.cwd(), extractImages);
      } else if (outputFile) {
        targetDir = path.resolve(process.cwd(), outputFile);
      } else {
        targetDir = path.join(process.cwd(), `${parsedInput.name}_extracted_images`);
      }

      const result = await extractPdfImages(resolvedInput, {
        pages: pageRange,
        dir: targetDir,
        scale,
        onProgress: ({ current, total, pageNumber }) => {
          process.stdout.write(`Extracting images from page ${pageNumber} (${current}/${total})...\r`);
        }
      });

      const durationMs = Date.now() - startTime;
      console.log(`\n\x1b[32m[OK] Extracted ${result.assets.length} asset(s) in ${durationMs}ms\x1b[0m`);
      console.log(`Raster images:   ${result.totalImages}`);
      console.log(`Vector figures:  ${result.totalFigures}`);
      console.log(`Directory:       ${targetDir}`);
      for (const asset of result.assets) {
        const assetKb = asset.sizeKb ? ` (${asset.sizeKb} KB)` : '';
        const dim = asset.width && asset.height ? ` [${asset.width}x${asset.height}]` : '';
        console.log(`  - [P.${asset.pageNumber}] [${asset.type}] ${asset.filename}${dim}${assetKb}`);
      }
      console.log(`Completed successfully.\n`);
    } else {
      // HTML or text format modes
      let destFile = outputFile ? path.resolve(process.cwd(), outputFile) : null;
      const ext = format === 'text' ? 'txt' : 'html';
      if (!destFile) {
        destFile = path.join(process.cwd(), `${parsedInput.name}.${ext}`);
      }

      const destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      const result = await convertPdfToHtml(resolvedInput, {
        scale,
        withBg,
        pageRange,
        format,
        onProgress: ({ current, total, pageNumber }) => {
          process.stdout.write(`Processing page ${pageNumber} (${current}/${total})...\r`);
        }
      });

      let outputContent;
      if (format === 'text') {
        outputContent = result.text;
      } else {
        outputContent = result.html;
      }

      fs.writeFileSync(destFile, outputContent, 'utf-8');
      const stats = fs.statSync(destFile);
      const kb = (stats.size / 1024).toFixed(1);

      console.log(`\n\x1b[32m[OK] Conversion complete in ${result.durationMs}ms\x1b[0m`);
      console.log(`Converted ${result.pagesProcessed} of ${result.totalPages} pages (${kb} KB)`);
      console.log(`File path: file://${destFile}\n`);
    }
  } catch (err) {
    console.error(`\n\x1b[31m[ERROR] Operation failed:\x1b[0m ${err.message}`);
    process.exit(1);
  }
}

run();
