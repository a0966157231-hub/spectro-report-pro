/**
 * Headless Chrome / Edge PDF Exporter (Zero npm dependencies)
 * Converts rendered A4 HTML report directly into crisp vector PDF.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CANDIDATE_BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
];

export function findBrowserExecutable() {
  for (const p of CANDIDATE_BROWSERS) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function exportHtmlToPdf(htmlPath, pdfPath) {
  const browser = findBrowserExecutable();
  if (!browser) {
    throw new Error('找不到 Chrome 或 Edge 瀏覽器以進行無頭 PDF 轉換。請直接在瀏覽器開啟 HTML 並按「列印 -> 另存為 PDF」。');
  }
  const absHtml = path.resolve(htmlPath);
  const absPdf = path.resolve(pdfPath);
  fs.mkdirSync(path.dirname(absPdf), { recursive: true });

  const fileUrl = pathToFileURL(absHtml).href;
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--print-to-pdf-no-header',
    `--print-to-pdf=${absPdf}`,
    fileUrl
  ];

  execFileSync(browser, args, { stdio: 'pipe', timeout: 30000 });
  if (!fs.existsSync(absPdf)) {
    throw new Error(`PDF 產出失敗：${absPdf}`);
  }
  return absPdf;
}
