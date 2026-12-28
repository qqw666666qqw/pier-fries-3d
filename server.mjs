import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const THREE_DIR = path.join(__dirname, 'node_modules', 'three', 'build');
const PORT = Number(process.env.PORT || 3456);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

let weatherCache = { data: null, fetchedAt: 0 };
const WEATHER_TTL_MS = 180_000;

async function fetchBeijingWeather() {
  const now = Date.now();
  if (weatherCache.data && now - weatherCache.fetchedAt < WEATHER_TTL_MS) {
    return weatherCache.data;
  }

  const url =
    'https://api.open-meteo.com/v1/forecast' +
    '?latitude=39.9042&longitude=116.4074' +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m' +
    '&daily=sunrise,sunset' +
    '&timezone=Asia%2FShanghai&forecast_days=1';

  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();
  weatherCache = { data, fetchedAt: now };
  return data;
}

async function serveFile(res, filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  if (pathname === '/api/weather') {
    try {
      const data = await fetchBeijingWeather();
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(JSON.stringify({ ok: true, source: 'open-meteo', data }));
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: false,
          error: String(err?.message || err),
        })
      );
    }
    return;
  }

  if (pathname.startsWith('/vendor/three/')) {
    const rel = path.normalize(pathname.slice('/vendor/three/'.length));
    if (rel.startsWith('..')) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    await serveFile(res, path.join(THREE_DIR, rel));
    return;
  }

  if (pathname.startsWith('/audio/bgm/')) {
    const rel = path.normalize(pathname.slice('/audio/bgm/'.length));
    if (rel.startsWith('..')) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    await serveFile(res, path.join(__dirname, 'audio', 'bgm', rel));
    return;
  }

  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  relPath = path.normalize(relPath);
  if (relPath.startsWith('..')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  await serveFile(res, path.join(PUBLIC_DIR, relPath));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Pier Fries 3D demo running at http://127.0.0.1:${PORT}`);
});
