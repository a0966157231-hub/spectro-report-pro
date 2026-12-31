/**
 * ISO/IEC 17025 Compliant Report Archive Manager
 * - Stores untouched raw inputs + PDF + HTML + JSON in archive/YYYY/MM/<ReportID>_<Sample>/
 * - Generates SHA-256 tamper-evident manifest.json
 * - Never overwrites historical issued reports (auto-bumps -Rev01, -Rev02...)
 * - Appends summary row to archive/monthly_check_log.csv for ongoing drift tracking
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sanitize(str) {
  return String(str || 'sample')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 48);
}

export function archiveReportPackage({ report, inputPaths = [], htmlPath, pdfPath, jsonPath, archiveRoot = 'archive' }) {
  const dateStr = report.meta.testDate || new Date().toISOString().slice(0, 10);
  const [yyyy, mm] = dateStr.split('-');
  const baseName = `${sanitize(report.meta.reportId)}_${sanitize(report.meta.sampleName)}`;
  const monthDir = path.resolve(archiveRoot, yyyy || '2026', mm || '01');
  fs.mkdirSync(monthDir, { recursive: true });

  // Non-destructive revision versioning
  let targetDir = path.join(monthDir, baseName);
  let revision = 'Rev00';
  let revIdx = 1;
  while (fs.existsSync(targetDir)) {
    revision = `Rev${String(revIdx).padStart(2, '0')}`;
    targetDir = path.join(monthDir, `${baseName}_${revision}`);
    revIdx++;
  }
  fs.mkdirSync(targetDir, { recursive: true });

  const archivedFiles = [];
  const copyAndHash = (src, destName, role) => {
    if (!src || !fs.existsSync(src)) return;
    const dest = path.join(targetDir, destName);
    fs.copyFileSync(src, dest);
    archivedFiles.push({
      role,
      filename: destName,
      bytes: fs.statSync(dest).size,
      sha256: sha256File(dest)
    });
  };

  inputPaths.forEach((p, i) => {
    if (p && fs.existsSync(p)) {
      const ext = path.extname(p);
      copyAndHash(p, `raw_${i + 1}_${path.basename(p, ext)}${ext}`, 'raw_input');
    }
  });
  copyAndHash(htmlPath, `${report.meta.reportId}.html`, 'html_report');
  copyAndHash(pdfPath, `${report.meta.reportId}.pdf`, 'pdf_report');
  copyAndHash(jsonPath, `${report.meta.reportId}.json`, 'json_data');

  const manifest = {
    schema: 'SpectroReport-Archive-v1',
    archivedAt: new Date().toISOString(),
    reportId: report.meta.reportId,
    revision,
    sampleName: report.meta.sampleName,
    client: report.meta.client,
    instrument: report.meta.instrument,
    serialNumber: report.meta.serialNumber,
    overallVerdict: report.overallVerdict,
    files: archivedFiles
  };
  fs.writeFileSync(path.join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  // Append to monthly instrument stability / audit log CSV
  const logPath = path.resolve(archiveRoot, 'monthly_check_log.csv');
  const header = 'ArchivedAt,ReportID,Revision,Sample,SerialNumber,Verdict,CCT_K,Duv,Lux,CRI_Ra,CRI_R9,TM30_Rf,TM30_Rg,SDCM,PPFD,ArchiveDir\n';
  if (!fs.existsSync(logPath)) {
    fs.writeFileSync(logPath, '\uFEFF' + header, 'utf8');
  }
  const L = report.lighting;
  const H = report.horticulture;
  const row = [
    manifest.archivedAt,
    report.meta.reportId,
    revision,
    `"${String(report.meta.sampleName || '').replace(/"/g, '""')}"`,
    report.meta.serialNumber || '',
    report.overallVerdict,
    L ? L.cct.toFixed(1) : '',
    L ? L.duv.toFixed(4) : '',
    L ? L.color.illuminanceLux.toFixed(1) : '',
    L ? L.cri.ra.toFixed(1) : '',
    L ? L.cri.r9.toFixed(1) : '',
    L ? L.tm30.rf.toFixed(1) : '',
    L ? L.tm30.rg.toFixed(1) : '',
    L ? L.sdcm.sdcm.toFixed(2) : '',
    H ? H.ppfd.toFixed(2) : '',
    `"${targetDir}"`
  ].join(',') + '\n';
  fs.appendFileSync(logPath, row, 'utf8');

  return { targetDir, revision, manifest, logPath };
}
