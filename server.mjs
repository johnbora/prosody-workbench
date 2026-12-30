#!/usr/bin/env node
/**
 * Local development server that serves `public/` and dispatches `/api/*`
 * through the exact same Web-standard Vercel Function handlers in `api/*.mjs`.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as scanHandler from './api/scan.mjs';
import * as searchHandler from './api/search.mjs';
import * as completeHandler from './api/complete.mjs';
import * as atlasHandler from './api/atlas.mjs';
import * as healthHandler from './api/health.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3080);

const API_ROUTES = {
  '/api/scan': scanHandler,
  '/api/search': searchHandler,
  '/api/complete': completeHandler,
  '/api/atlas': atlasHandler,
  '/api/health': healthHandler,
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (API_ROUTES[url.pathname]) {
    const mod = API_ROUTES[url.pathname];
    const fn = mod[req.method];
    if (!fn) {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }
    try {
      let bodyBuf = null;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        bodyBuf = Buffer.concat(chunks);
      }
      const webReq = new Request(url.toString(), {
        method: req.method,
        headers: req.headers,
        body: bodyBuf && bodyBuf.length ? bodyBuf : undefined,
      });
      const webRes = await fn(webReq);
      const outHeaders = Object.fromEntries(webRes.headers.entries());
      res.writeHead(webRes.status, outHeaders);
      const arr = Buffer.from(await webRes.arrayBuffer());
      res.end(arr);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err?.message || 'Internal Server Error' }));
    }
    return;
  }

  // Static file serving from public/
  let relPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const fullPath = path.resolve(PUBLIC_DIR, '.' + relPath);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(fullPath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Prosody Workbench running at http://localhost:${PORT}`);
});
