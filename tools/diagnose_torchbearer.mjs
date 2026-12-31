#!/usr/bin/env node
/**
 * Torch Bearer (盜火者) Hardware & CSV Diagnostic Tool (Plan Phase 2: Step 5-6)
 * Usage:
 *   node tools/diagnose_torchbearer.mjs [csv_file_or_directory]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseSpectralText } from '../src/core/parsers.mjs';
import { analyzeSpectrometerData } from '../src/core/engine.mjs';

console.log('=== Torch Bearer 盜火者微型光譜儀連線與數據健康診斷工具 ===\n');

// 1. Check Windows Serial / USB CH340 COM ports (read-only WMI)
console.log('[1/2] 檢查 Windows USB 串口 (CH340 / COM Port) 連線狀態...');
try {
  const ps = `Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match 'COM\\d+|CH340|USB-SERIAL|CP210|FTDI' } | Select-Object Name, Status, DeviceID | ConvertTo-Json -Compress`;
  const raw = execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 8000 }).trim();
  if (!raw) {
    console.log('  ⚠ 未偵測到任何 USB 串口裝置（若已插入光譜儀，請檢查 USB 線材或安裝 CH340 驅動）。');
  } else {
    const items = JSON.parse(raw);
    const list = Array.isArray(items) ? items : [items];
    for (const dev of list) {
      console.log(`  ✔ 偵測到：${dev.Name} | 狀態: ${dev.Status}`);
    }
  }
} catch (err) {
  console.log(`  (略過串口查詢：${err.message})`);
}

// 2. Inspect CSV file or directory
const target = process.argv[2];
console.log('\n[2/2] 檢驗光譜 CSV 數據品質...');
if (!target) {
  console.log('  用法提示：node tools/diagnose_torchbearer.mjs <檔案.csv 或 資料夾路徑>');
  process.exit(0);
}

const files = [];
if (fs.existsSync(target)) {
  if (fs.statSync(target).isDirectory()) {
    for (const f of fs.readdirSync(target)) {
      if (f.toLowerCase().endsWith('.csv')) files.push(path.join(target, f));
    }
  } else {
    files.push(target);
  }
} else {
  console.error(`  ✘ 找不到路徑：${target}`);
  process.exit(1);
}

for (const fp of files) {
  try {
    const parsed = parseSpectralText(fs.readFileSync(fp, 'utf8'), path.basename(fp));
    const rpt = analyzeSpectrometerData(parsed, { modules: ['lighting'] });
    const nz = parsed.spd ? parsed.spd.val.filter(v => v > 0).length : 0;
    const tot = parsed.spd ? parsed.spd.val.length : 0;
    console.log(`\n  檔案：${path.basename(fp)}`);
    console.log(`  序號：${rpt.meta.serialNumber} | 曝光：${rpt.meta.integrationTimeMs} | 狀態：${rpt.meta.exposureStatus || '未知'}`);
    console.log(`  有效非零點：${nz} / ${tot} | 綜合健康判定：${rpt.overallVerdict}`);
    if (rpt.dataWarnings.length) {
      for (const w of rpt.dataWarnings) console.log(`  ⚠ 異常：${w}`);
    } else if (rpt.lighting) {
      console.log(`  ✔ 數據健康！CCT=${Math.round(rpt.lighting.cct)}K, Lux=${rpt.lighting.color.illuminanceLux.toFixed(1)}, Ra=${rpt.lighting.cri.ra.toFixed(1)}`);
    }
  } catch (err) {
    console.log(`  ✘ 解析失敗 (${path.basename(fp)}): ${err.message}`);
  }
}
