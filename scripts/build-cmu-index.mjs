#!/usr/bin/env node
/**
 * Compiles the official cmusphinx/cmudict (~135,166 entries) into a compact,
 * gzip-compressed TSV index (`data/cmu-compact.tsv.gz`) suitable for fast
 * in-memory loading inside Vercel Serverless Functions (~100ms cold start).
 *
 * Output format (one line per unique lowercased headword, tab-separated):
 *   word \t variants (pipe-separated ARPABET strings)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rawPath = path.join(rootDir, 'cmudict.dict');
const outDir = path.join(rootDir, 'data');
const outPath = path.join(outDir, 'cmu-compact.tsv.gz');

if (!fs.existsSync(rawPath)) {
  console.error(`Missing ${rawPath}. Download cmudict.dict from cmusphinx/cmudict first.`);
  process.exit(1);
}

const raw = fs.readFileSync(rawPath, 'utf8');
const lines = raw.split(/\r?\n/);

const map = new Map();
let totalPronunciations = 0;

for (const rawLine of lines) {
  const line = rawLine.split('#')[0].trim();
  if (!line) continue;
  const firstSpace = line.indexOf(' ');
  if (firstSpace === -1) continue;

  let headword = line.slice(0, firstSpace).toLowerCase();
  const phones = line.slice(firstSpace + 1).trim().replace(/\s+/g, ' ');
  if (!phones) continue;

  // Strip variant suffix like record(2) -> record
  headword = headword.replace(/\(\d+\)$/, '');

  // Keep standard English words & contractions (letters, apostrophes, hyphens, periods in abbr skipped)
  if (!/^[a-z']+(?:-[a-z']+)*$/.test(headword)) continue;

  let list = map.get(headword);
  if (!list) {
    list = [];
    map.set(headword, list);
  }
  if (!list.includes(phones)) {
    list.push(phones);
    totalPronunciations++;
  }
}

const tsvLines = [];
for (const [word, variants] of map.entries()) {
  tsvLines.push(`${word}\t${variants.join('|')}`);
}
tsvLines.sort();

fs.mkdirSync(outDir, { recursive: true });
const tsvBuffer = Buffer.from(tsvLines.join('\n') + '\n', 'utf8');
const gzBuffer = zlib.gzipSync(tsvBuffer, { level: 9 });
fs.writeFileSync(outPath, gzBuffer);

console.log(
  `Built ${outPath}: ${map.size.toLocaleString()} unique words, ` +
  `${totalPronunciations.toLocaleString()} pronunciations, ` +
  `${(tsvBuffer.length / 1024 / 1024).toFixed(2)} MB raw -> ${(gzBuffer.length / 1024 / 1024).toFixed(2)} MB gzip`
);
