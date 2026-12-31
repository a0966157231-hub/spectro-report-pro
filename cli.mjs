#!/usr/bin/env node
/**
 * SpectroReport Pro CLI (v1.1)
 * Supports:
 *   --input a.csv[,b.csv,c.csv]  Single file or comma-separated multi-shot averaging (SOP Step 11)
 *   --compare baseline.csv       Dual-spectrum A/B or aging comparison overlay (Plan Step 24)
 *   --flicker waveform.csv       Attach high-speed flicker waveform
 *   --preset summary|engineering|iso17025  Report depth preset (Plan Step 2)
 *   --profile config/lab-profile.json      Lab profile, logo & custom thresholds (Plan Step 3)
 *   --archive                    Save immutable SHA-256 archived package + monthly check log (Plan Step 21)
 *   --demo-all                   Generate all 6 domain demos + summary & comparison demos
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseSpectralText } from './src/core/parsers.mjs';
import { analyzeSpectrometerData, averageParsedSpectra } from './src/core/engine.mjs';
import { renderHTMLReport } from './src/render/htmlReport.mjs';
import { exportHtmlToPdf } from './src/render/pdfExport.mjs';
import { archiveReportPackage } from './src/core/archive.mjs';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    }
  }
  return args;
}

function loadLabProfile(profilePath = 'config/lab-profile.json') {
  if (profilePath && fs.existsSync(profilePath)) {
    return JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  }
  return {};
}

export function generateReportFromFiles({
  inputPath,
  flickerPath,
  comparePath,
  outBase,
  modules,
  medicalDeviceType,
  uniformityG2,
  declaredIrradiance_mW_cm2,
  preset = 'iso17025',
  profilePath = 'config/lab-profile.json',
  archive = false,
  noPdf = false,
  metadataOverrides = {}
}) {
  const profile = loadLabProfile(profilePath);
  const inputList = String(inputPath).split(',').map(s => s.trim()).filter(Boolean);
  const parsedList = inputList.map(fp => parseSpectralText(fs.readFileSync(fp, 'utf8'), path.basename(fp)));
  const parsed = parsedList.length > 1 ? averageParsedSpectra(parsedList) : parsedList[0];

  if (flickerPath && fs.existsSync(flickerPath)) {
    const flParsed = parseSpectralText(fs.readFileSync(flickerPath, 'utf8'), path.basename(flickerPath));
    if (flParsed.waveform) parsed.waveform = flParsed.waveform;
  }

  let baselineInput = null;
  if (comparePath && fs.existsSync(comparePath)) {
    baselineInput = parseSpectralText(fs.readFileSync(comparePath, 'utf8'), path.basename(comparePath));
  }

  const report = analyzeSpectrometerData(parsed, {
    ...metadataOverrides,
    profile,
    preset,
    medicalDeviceType,
    uniformityG2,
    declaredIrradiance_mW_cm2,
    baselineInput,
    modules: modules ? modules.split(',').map(s => s.trim()) : undefined
  });

  const absOutBase = path.resolve(outBase);
  fs.mkdirSync(path.dirname(absOutBase), { recursive: true });

  const htmlPath = `${absOutBase}.html`;
  const pdfPath = `${absOutBase}.pdf`;
  const jsonPath = `${absOutBase}.json`;

  fs.writeFileSync(htmlPath, renderHTMLReport(report), 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

  let generatedPdf = null;
  if (!noPdf) {
    try {
      generatedPdf = exportHtmlToPdf(htmlPath, pdfPath);
    } catch (err) {
      console.warn(`[WARN] PDF 匯出略過：${err.message}`);
    }
  }

  let archiveInfo = null;
  if (archive) {
    archiveInfo = archiveReportPackage({
      report,
      inputPaths: [...inputList, flickerPath, comparePath].filter(Boolean),
      htmlPath,
      pdfPath: generatedPdf,
      jsonPath
    });
  }

  return { report, htmlPath, pdfPath: generatedPdf, jsonPath, archiveInfo };
}

function runDemoAll() {
  const demos = [
    {
      name: '01_全功能照明_人因_影視_植物綜合報告 (ISO 17025 5頁完整版)',
      inputPath: 'samples/01_led_full_lighting.csv',
      flickerPath: 'samples/01_led_flicker_waveform.csv',
      outBase: 'output/01_led_comprehensive_report',
      modules: 'lighting,hcl_safety,cinema,horticulture',
      preset: 'iso17025',
      archive: true
    },
    {
      name: '01b_客戶簡報一頁版 + 雙光源對比示範 (Summary + A/B Compare)',
      inputPath: 'samples/01_led_full_lighting.csv',
      comparePath: 'samples/02_cinema_cob_5600k.csv',
      outBase: 'output/01b_client_summary_compare',
      preset: 'summary'
    },
    {
      name: '02_影視廣播燈具光譜報告 (5600K COB Studio Light)',
      inputPath: 'samples/02_cinema_cob_5600k.csv',
      outBase: 'output/02_cinema_broadcast_report',
      modules: 'lighting,cinema'
    },
    {
      name: '03_植物工廠全光譜遠紅光報告 (Horticulture Grow Light)',
      inputPath: 'samples/03_horticulture_fullspec.csv',
      outBase: 'output/03_horticulture_grow_report',
      modules: 'lighting,horticulture'
    },
    {
      name: '04_OLED 顯示器光譜與色域色準報告 (Calman / CS-2000 風格)',
      inputPath: 'samples/04_oled_display_bundle.json',
      outBase: 'output/04_oled_display_report',
      modules: 'lighting,display'
    },
    {
      name: '05_材料分析 ATR-FTIR 聚合物紅外光譜報告 (ISO 17025)',
      inputPath: 'samples/05_analytical_ftir_polymer.csv',
      outBase: 'output/05_analytical_ftir_report',
      modules: 'analytical'
    },
    {
      name: '06_合金成分 EDXRF / OES 檢驗報告 (316L 不鏽鋼 ISO 17025)',
      inputPath: 'samples/06_analytical_xrf_alloy.json',
      outBase: 'output/06_analytical_xrf_report',
      modules: 'analytical'
    },
    {
      name: '07_醫材專科：手術燈合規檢驗報告 (IEC 60601-2-41:2021)',
      inputPath: 'samples/07_medical_surgical_light.csv',
      outBase: 'output/07_medical_surgical_report',
      modules: 'lighting,hcl_safety,medical',
      medicalDeviceType: 'surgical'
    },
    {
      name: '08_醫材專科：嬰兒黃疸光療設備報告 (IEC 60601-2-50)',
      inputPath: 'samples/08_medical_infant_phototherapy.csv',
      outBase: 'output/08_medical_phototherapy_report',
      modules: 'lighting,hcl_safety,medical',
      medicalDeviceType: 'phototherapy'
    },
    {
      name: '09_醫材專科：脈搏血氧儀雙峰光譜報告 (ISO 80601-2-61, 660+940nm)',
      inputPath: 'samples/09_medical_pulse_oximeter_660_940.csv',
      outBase: 'output/09_medical_oximeter_report',
      modules: 'lighting,medical',
      medicalDeviceType: 'oximeter'
    }
  ];

  console.log('=== SpectroReport Pro v1.1：批次產生全領域示範報告 ===\n');
  for (const d of demos) {
    const res = generateReportFromFiles(d);
    console.log(`✔ ${d.name}`);
    console.log(`  PDF : ${res.pdfPath || '(略過)'}`);
    if (res.archiveInfo) console.log(`  歸檔: ${res.archiveInfo.targetDir} (${res.archiveInfo.revision})`);
    console.log(`  判定: ${res.report.overallVerdict} | ${res.report.complianceBadges.map(b => b.label).join(' | ')}\n`);
  }
}

const isMain = import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('cli.mjs');
if (isMain) {
  const args = parseArgs(process.argv);
  if (args['demo-all']) {
    runDemoAll();
  } else if (args.input) {
    const firstFile = String(args.input).split(',')[0].trim();
    const outBase = args.out || path.join('output', path.basename(firstFile, path.extname(firstFile)) + '_report');
    const res = generateReportFromFiles({
      inputPath: args.input,
      flickerPath: args.flicker,
      comparePath: args.compare,
      outBase,
      modules: args.modules,
      medicalDeviceType: args['medical-type'],
      uniformityG2: args['uniformity-g2'] ? parseFloat(args['uniformity-g2']) : undefined,
      declaredIrradiance_mW_cm2: args['declared-irradiance'] ? parseFloat(args['declared-irradiance']) : undefined,
      preset: args.preset || 'iso17025',
      profilePath: args.profile || 'config/lab-profile.json',
      archive: Boolean(args.archive),
      noPdf: Boolean(args['no-pdf']),
      metadataOverrides: {
        sampleName: args.sample,
        client: args.client,
        labName: args.lab,
        operator: args.operator,
        approver: args.approver
      }
    });
    console.log(`✔ 報告產出完成！判定：${res.report.overallVerdict}`);
    if (res.report.dataWarnings.length) {
      for (const w of res.report.dataWarnings) console.warn(`  ⚠ ${w}`);
    }
    console.log(`  HTML: ${res.htmlPath}`);
    if (res.pdfPath) console.log(`  PDF : ${res.pdfPath}`);
    console.log(`  JSON: ${res.jsonPath}`);
    if (res.archiveInfo) console.log(`  歸檔: ${res.archiveInfo.targetDir} (SHA-256 manifest 已建立)`);
  } else {
    console.log(`SpectroReport Pro v1.1 — 全領域專業光譜儀報告自動產生器

用法：
  node cli.mjs --demo-all
  node cli.mjs --input <file1.csv[,file2.csv,file3.csv]> [--compare <baseline.csv>] [--flicker <flicker.csv>] [--preset summary|engineering|iso17025] [--archive] [--out output/report]`);
  }
}
