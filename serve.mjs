/**
 * SpectroReport Pro Full-Stack Local Web Application Server (Zero npm dependencies)
 * Run: npm run serve -> http://127.0.0.1:3456/
 *
 * Endpoints:
 *   GET  /api/profile            Read config/lab-profile.json
 *   POST /api/profile            Save updated config/lab-profile.json
 *   GET  /api/diagnose/ports     Scan Windows USB-Serial (CH340/CH343/COM) ports
 *   POST /api/export-pdf         Render A4 HTML & generate crisp Headless Chrome/Edge PDF
 *   POST /api/archive            Export PDF/HTML/JSON + SHA-256 ISO 17025 archive + monthly log
 *   GET  /api/archives           List all archived reports & monthly check log entries
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { renderHTMLReport } from './src/render/htmlReport.mjs';
import { exportHtmlToPdf } from './src/render/pdfExport.mjs';
import { archiveReportPackage } from './src/core/archive.mjs';

const ROOT = process.cwd();
const PORT = Number(process.env.PORT) || 3456;
const PROFILE_PATH = path.resolve(ROOT, 'config/lab-profile.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.mjs':  'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv':  'text/csv; charset=utf-8',
  '.txt':  'text/plain; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.pdf':  'application/pdf'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function scanComPorts() {
  try {
    const ps = `Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match 'COM\\d+|CH340|CH343|USB-SERIAL|CP210|FTDI' } | Select-Object Name, Status, DeviceID | ConvertTo-Json -Compress`;
    const raw = execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 8000 }).trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (err) {
    return [{ Name: '掃描失敗', Status: err.message, DeviceID: '' }];
  }
}

function collectArchives() {
  const archiveRoot = path.resolve(ROOT, 'archive');
  const items = [];
  if (!fs.existsSync(archiveRoot)) return items;

  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === 'manifest.json') {
        try {
          const m = JSON.parse(fs.readFileSync(full, 'utf8'));
          const relDir = path.relative(ROOT, dir).replace(/\\/g, '/');
          items.push({
            ...m,
            relDir,
            pdfUrl: m.files?.find(f => f.role === 'pdf_report') ? `/${relDir}/${m.files.find(f => f.role === 'pdf_report').filename}` : null,
            htmlUrl: m.files?.find(f => f.role === 'html_report') ? `/${relDir}/${m.files.find(f => f.role === 'html_report').filename}` : null,
            manifestUrl: `/${relDir}/manifest.json`
          });
        } catch {}
      }
    }
  };
  walk(archiveRoot);
  items.sort((a, b) => String(b.archivedAt).localeCompare(String(a.archivedAt)));
  return items;
}

function listLocalSpectralFiles(customDir = '') {
  const dirs = [];
  if (customDir && fs.existsSync(customDir)) {
    dirs.push({ label: path.basename(customDir) || customDir, dir: path.resolve(customDir) });
  } else {
    dirs.push({ label: 'samples (範例)', dir: path.resolve(ROOT, 'samples') });
    dirs.push({ label: '工作資料夾', dir: ROOT });
    const desktopOneDrive = path.join(os.homedir(), 'OneDrive', 'Desktop');
    const desktopStd = path.join(os.homedir(), 'Desktop');
    if (fs.existsSync(desktopOneDrive)) dirs.push({ label: '桌面 (Desktop)', dir: desktopOneDrive });
    else if (fs.existsSync(desktopStd)) dirs.push({ label: '桌面 (Desktop)', dir: desktopStd });
  }

  const exts = new Set(['.csv', '.txt', '.json', '.tsv']);
  const results = [];
  const seen = new Set();

  for (const d of dirs) {
    if (!fs.existsSync(d.dir)) continue;
    try {
      for (const entry of fs.readdirSync(d.dir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (!exts.has(ext)) continue;
        if (['package.json', 'package-lock.json'].includes(entry.name.toLowerCase())) continue;
        const full = path.join(d.dir, entry.name);
        if (seen.has(full)) continue;
        seen.add(full);
        const st = fs.statSync(full);
        results.push({
          name: entry.name,
          source: d.label,
          fullPath: full,
          size: st.size,
          mtime: st.mtime.toISOString()
        });
      }
    } catch {}
  }
  results.sort((a, b) => b.mtime.localeCompare(a.mtime));
  return results.slice(0, 60);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  try {
    // --- API Routes ---
    if (pathname === '/api/profile' && req.method === 'GET') {
      const profile = fs.existsSync(PROFILE_PATH) ? JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8')) : {};
      return sendJson(res, 200, profile);
    }

    if (pathname === '/api/profile' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req));
      fs.mkdirSync(path.dirname(PROFILE_PATH), { recursive: true });
      fs.writeFileSync(PROFILE_PATH, JSON.stringify(body, null, 2), 'utf8');
      return sendJson(res, 200, { ok: true, savedPath: PROFILE_PATH });
    }

    if (pathname === '/api/diagnose/ports' && req.method === 'GET') {
      const ports = scanComPorts();
      return sendJson(res, 200, { ok: true, ports, checkedAt: new Date().toISOString() });
    }

    if (pathname === '/api/local-files' && req.method === 'GET') {
      const dir = urlObj.searchParams.get('dir') || '';
      const files = listLocalSpectralFiles(dir);
      return sendJson(res, 200, { ok: true, files });
    }

    if (pathname === '/api/read-local-file' && req.method === 'POST') {
      const { fullPath } = JSON.parse(await readBody(req));
      if (!fullPath || !fs.existsSync(fullPath)) return sendJson(res, 404, { error: '找不到指定檔案' });
      const ext = path.extname(fullPath).toLowerCase();
      if (!['.csv', '.txt', '.json', '.tsv'].includes(ext)) {
        return sendJson(res, 400, { error: '僅支援讀取 .csv / .txt / .json / .tsv 光譜檔案' });
      }
      const content = fs.readFileSync(fullPath, 'utf8');
      return sendJson(res, 200, { ok: true, name: path.basename(fullPath), fullPath, content });
    }

    if (pathname === '/api/archives' && req.method === 'GET') {
      const items = collectArchives();
      const logPath = path.resolve(ROOT, 'archive/monthly_check_log.csv');
      const logCsv = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
      return sendJson(res, 200, { ok: true, items, logCsv });
    }

    if (pathname === '/api/export-pdf' && req.method === 'POST') {
      const { report } = JSON.parse(await readBody(req));
      if (!report || !report.meta) return sendJson(res, 400, { error: 'Missing report payload' });
      const safeId = String(report.meta.reportId || 'report').replace(/[^A-Za-z0-9_-]/g, '_');
      const outDir = path.resolve(ROOT, 'output/web_exports');
      fs.mkdirSync(outDir, { recursive: true });
      const htmlPath = path.join(outDir, `${safeId}.html`);
      const pdfPath = path.join(outDir, `${safeId}.pdf`);
      fs.writeFileSync(htmlPath, renderHTMLReport(report, { embedToolbar: true }), 'utf8');
      exportHtmlToPdf(htmlPath, pdfPath);
      const pdfBuf = fs.readFileSync(pdfPath);
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeId}.pdf"`,
        'Content-Length': pdfBuf.length
      });
      return res.end(pdfBuf);
    }

    if (pathname === '/api/archive' && req.method === 'POST') {
      const { report, rawFiles = [] } = JSON.parse(await readBody(req));
      if (!report || !report.meta) return sendJson(res, 400, { error: 'Missing report payload' });

      const safeId = String(report.meta.reportId || 'report').replace(/[^A-Za-z0-9_-]/g, '_');
      const tmpDir = path.resolve(ROOT, 'output/web_exports');
      fs.mkdirSync(tmpDir, { recursive: true });

      const htmlPath = path.join(tmpDir, `${safeId}.html`);
      const pdfPath = path.join(tmpDir, `${safeId}.pdf`);
      const jsonPath = path.join(tmpDir, `${safeId}.json`);
      fs.writeFileSync(htmlPath, renderHTMLReport(report, { embedToolbar: true }), 'utf8');
      fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

      let generatedPdf = null;
      try {
        generatedPdf = exportHtmlToPdf(htmlPath, pdfPath);
      } catch (e) {
        console.warn('[WARN] PDF generation skipped during archive:', e.message);
      }

      // Persist raw uploaded files temporarily so archiveReportPackage can copy & SHA-256 hash them
      const rawPaths = [];
      for (const rf of rawFiles) {
        if (rf && rf.name && typeof rf.content === 'string') {
          const safeName = path.basename(rf.name).replace(/[^A-Za-z0-9._-]/g, '_');
          const rp = path.join(tmpDir, `tmp_${Date.now()}_${safeName}`);
          fs.writeFileSync(rp, rf.content, 'utf8');
          rawPaths.push(rp);
        }
      }

      const archived = archiveReportPackage({
        report,
        inputPaths: rawPaths,
        htmlPath,
        pdfPath: generatedPdf,
        jsonPath
      });

      // Clean up temporary raw copies
      for (const rp of rawPaths) { try { fs.unlinkSync(rp); } catch {} }

      const relDir = path.relative(ROOT, archived.targetDir).replace(/\\/g, '/');
      return sendJson(res, 200, {
        ok: true,
        revision: archived.revision,
        relDir,
        pdfUrl: generatedPdf ? `/${relDir}/${report.meta.reportId}.pdf` : null,
        htmlUrl: `/${relDir}/${report.meta.reportId}.html`,
        manifest: archived.manifest
      });
    }

    // --- Static Files ---
    if (pathname === '/' || pathname === '/web' || pathname === '/web/') {
      res.writeHead(302, { Location: '/web/index.html' });
      return res.end();
    }
    const safePath = pathname;
    const fullPath = path.resolve(ROOT, '.' + safePath);

    if (!fullPath.startsWith(ROOT)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404);
      return res.end('Not Found');
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    console.error('[Server Error]', err);
    return sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`SpectroReport Pro 網頁版已啟動：http://127.0.0.1:${PORT}/`);
});
