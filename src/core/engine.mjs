/**
 * Master Spectrometer Report Computation Engine (v1.1)
 * Supports:
 * - All 6 spectrometer domains
 * - Configurable Lab Profile, Custom Logo & Pass/Fail Thresholds
 * - Report Presets ('summary' 1-page, 'engineering', 'iso17025')
 * - Multi-Shot Repeatability Averaging (Step 11 SOP)
 * - Dual-Spectrum A/B or Aging Comparison (Step 24)
 */

import { resampleSpectrum } from './standards.mjs';
import { computeXYZ, computeCCTAndDuv, computeSDCM, computeSpectralFeatures } from './colorimetry.mjs';
import { computeCRI, computeTM30 } from './rendition.mjs';
import { computeCIES026, computeIEC62471, computeFlicker } from './photobiology.mjs';
import { computeCinemaMetrics, computeHorticultureMetrics, computeDisplayMetrics } from './specialized.mjs';
import { computeAnalyticalMetrics } from './analytical.mjs';
import { computeMedicalMetrics } from './medical.mjs';

export const ALL_MODULES = [
  'lighting',
  'hcl_safety',
  'medical',
  'cinema',
  'horticulture',
  'display',
  'analytical'
];

export const DEFAULT_THRESHOLDS = {
  criRaPass: 90,
  criRaWarn: 80,
  criR9Pass: 50,
  tm30RfPass: 85,
  tm30RfWarn: 75,
  sdcmPass: 3.0,
  sdcmWarn: 5.0,
  svmMax: 0.4,
  pstLmMax: 1.0,
  tlciPass: 85,
  tlciWarn: 75,
  ssiPass: 80,
  melanopicEdiGoal: 250,
  displayDEAvgMax: 2.0,
  displayWhiteDeltaUVMax: 0.004
};

/**
 * Average multiple repeated optical SPD captures (Step 11: 3-shot repeatability check).
 * Returns merged parsed input with averaged SPD + repeatability statistics.
 */
export function averageParsedSpectra(parsedList) {
  if (!parsedList || parsedList.length === 0) throw new Error('無有效光譜數據可供平均');
  if (parsedList.length === 1) return parsedList[0];

  const valid = parsedList.filter(p => p && p.spd && p.spd.wl && p.spd.wl.length >= 3);
  if (valid.length === 0) return parsedList[0];

  const minWl = Math.max(...valid.map(p => Math.floor(Math.min(...p.spd.wl))));
  const maxWl = Math.min(...valid.map(p => Math.ceil(Math.max(...p.spd.wl))));
  const start = Math.max(280, minWl);
  const end = Math.min(1100, maxWl);

  const resampled = valid.map(p => resampleSpectrum(p.spd.wl, p.spd.val, start, end, 1));
  const wl = resampled[0].wl;
  const avgVal = wl.map((_, idx) => resampled.reduce((s, r) => s + r.val[idx], 0) / resampled.length);

  // Per-shot colorimetric & photometric repeatability metrics
  const shots = valid.map(p => {
    const c = computeXYZ(p.spd.wl, p.spd.val);
    const { cct } = computeCCTAndDuv(c.u, c.v);
    const lux = p.metadata?.photopicLuxOverride || c.illuminanceLux;
    return { cct, lux, x: c.x, y: c.y };
  });

  const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
  const std = arr => {
    const m = mean(arr);
    return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
  };

  const ccts = shots.map(s => s.cct);
  const luxes = shots.map(s => s.lux);
  const cctMean = mean(ccts);
  const cctStd = std(ccts);
  const maxDeltaCCT = Math.max(...ccts) - Math.min(...ccts);
  const luxMean = mean(luxes) || 1;
  const luxRsdPct = (std(luxes) / luxMean) * 100;

  let maxDeltaXY = 0;
  for (let i = 0; i < shots.length; i++) {
    for (let j = i + 1; j < shots.length; j++) {
      const d = Math.hypot(shots[i].x - shots[j].x, shots[i].y - shots[j].y);
      if (d > maxDeltaXY) maxDeltaXY = d;
    }
  }

  const base = structuredClone(valid[0]);
  base.spd = { wl, val: avgVal, unit: valid[0].spd.unit };
  if (valid.some(p => p.metadata?.photopicLuxOverride)) {
    base.metadata = { ...base.metadata, photopicLuxOverride: luxMean };
  }
  base.repeatability = {
    count: valid.length,
    cctMean,
    cctStd,
    maxDeltaCCT,
    luxRsdPct,
    maxDeltaXY,
    pass: luxRsdPct <= 1.5 && maxDeltaCCT <= 20 && maxDeltaXY <= 0.002
  };
  return base;
}

/**
 * Build complete ReportModel from parsed input bundle & options.
 */
export function analyzeSpectrometerData(input, options = {}) {
  const profile = options.profile || {};
  const th = { ...DEFAULT_THRESHOLDS, ...(profile.thresholds || {}), ...(options.thresholds || {}) };
  const preset = options.preset || 'iso17025'; // 'summary' | 'engineering' | 'iso17025'

  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const prefix = profile.reportIdPrefix || 'SR';
  const reportId = options.reportId || input.metadata?.reportId || `${prefix}-${dateStr.replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 900))}`;

  const meta = {
    reportId,
    revision: options.revision || 'Rev00',
    preset,
    reportTitle: options.reportTitle || input.metadata?.reportTitle || '專業光譜儀綜合量測報告',
    labName: options.labName || profile.labName || input.metadata?.labName || 'SpectroReport Pro 光學與光譜檢測實驗室',
    accreditation: options.accreditation || profile.accreditation || input.metadata?.accreditation || 'ISO/IEC 17025 參考格式 | IES LM-79 / CIE S 026 / TM-30-20',
    logoSvg: options.logoSvg ?? profile.logoSvg ?? null,
    logoDataUrl: options.logoDataUrl || null,
    sampleName: options.sampleName || input.metadata?.sampleName || '未命名待測樣品',
    sampleId: options.sampleId || input.metadata?.sampleId || 'EUT-001',
    client: options.client || input.metadata?.client || '內部研發 / 品管單位',
    instrument: options.instrument || input.metadata?.instrument || 'High-Resolution Array Spectroradiometer',
    serialNumber: options.serialNumber || input.metadata?.serialNumber || 'SN-2026-0842',
    calibrationDate: options.calibrationDate || input.metadata?.calibrationDate || '2026-06-15 (NIST/PTB 溯源有效)',
    integrationTimeMs: input.metadata?.integrationTimeMs ?? 'Auto (18.4 ms)',
    exposureStatus: input.metadata?.exposureStatus || null,
    temperatureC: input.metadata?.temperatureC || '25.0 ± 1.0 °C',
    humidityPct: input.metadata?.humidityPct || '50 ± 5 %RH',
    testDate: input.metadata?.testDate || dateStr,
    operator: options.operator || profile.defaultOperator || input.metadata?.operator || '光學工程師',
    reviewer: options.reviewer || profile.defaultReviewer || '品保技術複核員',
    approver: options.approver || profile.defaultApprover || input.metadata?.approver || '實驗室技術主管',
    uncertaintyStatement: options.uncertaintyStatement || profile.uncertaintyStatement || '色度座標擴充不確定度 U(x,y) = ±0.0015，照度/光通量 U = ±2.5%（涵蓋因子 k = 2，約 95% 信賴區間）。'
  };

  let enabledModules = options.modules;
  if (!enabledModules || enabledModules.includes('all')) {
    enabledModules = [];
    if (input.spd) enabledModules.push('lighting', 'hcl_safety', 'cinema', 'horticulture');
    if (input.display) enabledModules.push('display');
    if (input.analytical) enabledModules.push('analytical');
    if (enabledModules.length === 0) enabledModules.push('lighting');
  }
  if (preset === 'summary' && enabledModules.includes('lighting')) {
    enabledModules = ['lighting'];
  }

  const report = {
    meta,
    thresholds: th,
    enabledModules,
    repeatability: input.repeatability || null,
    comparison: null,
    spdRaw: null,
    spdTable5nm: null,
    lighting: null,
    hclSafety: null,
    medical: null,
    cinema: null,
    horticulture: null,
    display: null,
    analytical: null,
    overallVerdict: 'PASS',
    complianceBadges: [],
    dataWarnings: []
  };

  const fmtB = (v, d = 1) => Number.isFinite(v) ? (Math.abs(v) >= 1e6 ? v.toExponential(2) : v.toFixed(d)) : '—';

  // Optical SPD Pipeline
  if (input.spd && input.spd.wl && input.spd.wl.length >= 3) {
    const { wl, val } = input.spd;
    const minWl = Math.min(...wl);
    const maxWl = Math.max(...wl);

    const nonZeroPts = val.map((v, i) => ({ wl: wl[i], v })).filter(p => p.v > 0);
    const rawMax = Math.max(...val, 0);
    if (meta.exposureStatus && meta.exposureStatus.toLowerCase() !== 'normal') {
      report.dataWarnings.push(`曝光狀態異常 (${meta.exposureStatus})：建議調整量測距離或曝光時間後重新擷取。`);
    }
    if (rawMax > 1e6) {
      const spike = nonZeroPts.find(p => p.v === rawMax);
      report.dataWarnings.push(`偵測到非物理數值溢位：${spike ? spike.wl : '?'} nm 處出現 ${rawMax.toExponential(3)} ${input.spd.unit || 'W/m²/nm'}（遠超物理極限，常見於感測器飽和、校正檔異常或傳輸溢位）。`);
    }
    if (nonZeroPts.length <= 3 && wl.length > 50) {
      report.dataWarnings.push(`有效非零波段過少（全 ${wl.length} 點中僅 ${nonZeroPts.length} 點有數值）：可能為過短曝光（如 0.2 ms）、暗背景雜訊或感測器未正確對準光源。`);
    }

    const resampled1nm = resampleSpectrum(wl, val, Math.max(280, Math.floor(minWl)), Math.min(1100, Math.ceil(maxWl)), 1);
    const resampled5nm = resampleSpectrum(wl, val, 380, 780, 5);
    const maxVal = Math.max(...resampled1nm.val) || 1;

    let uvAIrr = 0, nirIrr = 0;
    for (let i = 0; i < resampled1nm.wl.length; i++) {
      const w = resampled1nm.wl[i], v = resampled1nm.val[i];
      if (w >= 340 && w < 400) uvAIrr += v;
      else if (w > 780 && w <= 1020) nirIrr += v;
    }

    report.spdRaw = {
      wl: resampled1nm.wl,
      val: resampled1nm.val,
      rel: resampled1nm.val.map(v => v / maxVal),
      minWl: Math.round(minWl),
      maxWl: Math.round(maxWl),
      uvAIrradianceW_m2: uvAIrr,
      nirIrradianceW_m2: nirIrr,
      unit: input.spd.unit || 'W/(m²·nm)'
    };
    report.spdTable5nm = resampled5nm.wl.map((w, i) => ({
      wl: w,
      abs: resampled5nm.val[i],
      rel: resampled5nm.val[i] / maxVal
    }));

    const color = computeXYZ(wl, val);
    const cctInfo = computeCCTAndDuv(color.u, color.v);
    const sdcmInfo = computeSDCM(color.uPrime, color.vPrime, cctInfo.cct);
    const features = computeSpectralFeatures(wl, val, color.x, color.y);
    const cri = computeCRI(wl, val, cctInfo.cct);
    const tm30 = computeTM30(wl, val, cctInfo.cct);

    const photopicLux = input.metadata?.photopicLuxOverride || color.illuminanceLux;
    const electrical = input.electrical ? {
      ...input.electrical,
      efficacyLmW: (input.electrical.luminousFluxLm && input.electrical.powerW > 0)
        ? input.electrical.luminousFluxLm / input.electrical.powerW
        : null
    } : null;

    if (enabledModules.includes('lighting')) {
      const isNonWhitePrimary = enabledModules.includes('display') ||
        (enabledModules.includes('medical') && ['phototherapy', 'dental', 'oximeter'].includes(options.medicalDeviceType || input.metadata?.medicalDeviceType)) ||
        (enabledModules.includes('horticulture') && !enabledModules.includes('hcl_safety') && !enabledModules.includes('cinema'));
      report.lighting = {
        color: { ...color, illuminanceLux: photopicLux, footCandles: photopicLux / 10.76391 },
        cct: cctInfo.cct,
        duv: cctInfo.duv,
        sdcm: sdcmInfo,
        features,
        cri,
        tm30,
        electrical
      };
      report.complianceBadges.push({
        label: `CRI Ra ${fmtB(cri.ra, 1)}`,
        status: isNonWhitePrimary ? 'INFO' : (cri.ra >= th.criRaPass ? 'PASS' : (cri.ra >= th.criRaWarn ? 'WARN' : 'FAIL'))
      });
      report.complianceBadges.push({
        label: `TM-30 Rf ${fmtB(tm30.rf, 0)} / Rg ${fmtB(tm30.rg, 0)}`,
        status: isNonWhitePrimary ? 'INFO' : (tm30.rf >= th.tm30RfPass ? 'PASS' : (tm30.rf >= th.tm30RfWarn ? 'WARN' : 'INFO'))
      });
      report.complianceBadges.push({
        label: `SDCM ${fmtB(sdcmInfo.sdcm, 1)}`,
        status: isNonWhitePrimary ? 'INFO' : (sdcmInfo.sdcm <= th.sdcmPass ? 'PASS' : (sdcmInfo.sdcm <= th.sdcmWarn ? 'WARN' : 'FAIL'))
      });
    }

    if (enabledModules.includes('hcl_safety')) {
      const s026 = computeCIES026(wl, val, photopicLux);
      const iec62471 = computeIEC62471(wl, val, photopicLux);
      const flicker = input.waveform ? computeFlicker(input.waveform) : null;
      report.hclSafety = { s026, iec62471, flicker };
      report.complianceBadges.push({
        label: iec62471.riskGroup.split(' ')[0],
        status: iec62471.verdict
      });
      if (flicker) {
        const flOk = flicker.svm <= th.svmMax && flicker.pstLM <= th.pstLmMax;
        report.complianceBadges.push({
          label: `SVM ${fmtB(flicker.svm, 2)}`,
          status: flOk ? 'PASS' : 'FAIL'
        });
      }
    }

    if (enabledModules.includes('medical')) {
      const iec62471 = report.hclSafety?.iec62471 || computeIEC62471(wl, val, photopicLux);
      report.medical = computeMedicalMetrics(wl, val, {
        deviceType: options.medicalDeviceType || input.metadata?.medicalDeviceType || 'surgical',
        surgicalClass: options.surgicalClass || input.metadata?.surgicalClass || 'surgical',
        uniformityG2: options.uniformityG2 ?? input.metadata?.uniformityG2 ?? null,
        declaredIrradiance_mW_cm2: options.declaredIrradiance_mW_cm2 ?? input.metadata?.declaredIrradiance_mW_cm2 ?? null,
        rawPhotopicLux: color.illuminanceLux,
        photopicLux,
        cct: cctInfo.cct,
        cri,
        iec62471
      });
      report.complianceBadges.push({
        label: `${report.medical.profile.standard.split(' ')[0]} ${report.medical.profile.standard.split(' ')[1] || ''} ${report.medical.verdict}`.trim(),
        status: report.medical.verdict
      });
    }

    if (enabledModules.includes('cinema')) {
      report.cinema = computeCinemaMetrics(wl, val, cctInfo.cct, cctInfo.duv);
      report.complianceBadges.push({
        label: `TLCI ${fmtB(report.cinema.tlci, 0)} / SSI ${report.cinema.ssiMatched}`,
        status: report.cinema.tlci >= th.tlciPass ? 'PASS' : (report.cinema.tlci >= th.tlciWarn ? 'WARN' : 'FAIL')
      });
    }

    if (enabledModules.includes('horticulture')) {
      report.horticulture = computeHorticultureMetrics(wl, val, {
        photoperiodHours: input.metadata?.photoperiodHours || 16,
        powerW: electrical?.powerW || null,
        luminousFluxLm: electrical?.luminousFluxLm || null,
        photopicLux
      });
      report.complianceBadges.push({
        label: `PPFD ${fmtB(report.horticulture.ppfd, 0)} μmol/m²/s`,
        status: 'INFO'
      });
    }

    // Optional Dual-Spectrum A/B or Aging Comparison (Step 24)
    if (options.baselineInput && options.baselineInput.spd) {
      const bSpd = options.baselineInput.spd;
      const bColor = computeXYZ(bSpd.wl, bSpd.val);
      const bCct = computeCCTAndDuv(bColor.u, bColor.v);
      const bCri = computeCRI(bSpd.wl, bSpd.val, bCct.cct);
      const bTm30 = computeTM30(bSpd.wl, bSpd.val, bCct.cct);
      const bHort = computeHorticultureMetrics(bSpd.wl, bSpd.val);
      const bLux = options.baselineInput.metadata?.photopicLuxOverride || bColor.illuminanceLux;
      const bRes = resampleSpectrum(bSpd.wl, bSpd.val, report.spdRaw.minWl, report.spdRaw.maxWl, 1);
      const bMax = Math.max(...bRes.val) || 1;

      const deltaUVPrime = Math.hypot(color.uPrime - bColor.uPrime, color.vPrime - bColor.vPrime);
      report.comparison = {
        baselineName: options.baselineInput.metadata?.sampleName || '基準參考光源 (Baseline)',
        deltaCCT: cctInfo.cct - bCct.cct,
        deltaDuv: cctInfo.duv - bCct.duv,
        deltaUVPrime,
        deltaLuxPct: bLux > 0 ? ((photopicLux - bLux) / bLux) * 100 : 0,
        deltaRa: cri.ra - bCri.ra,
        deltaR9: cri.r9 - bCri.r9,
        deltaRf: tm30.rf - bTm30.rf,
        deltaPPFD: (report.horticulture?.ppfd ?? computeHorticultureMetrics(wl, val).ppfd) - bHort.ppfd,
        baselineSpd: { wl: bRes.wl, rel: bRes.val.map(v => v / bMax) }
      };
    }
  }

  // Display Module
  if (enabledModules.includes('display') && input.display) {
    const whiteRef = report.lighting?.color || null;
    report.display = computeDisplayMetrics(input.display, whiteRef);
    if (report.display?.dEAvg !== null) {
      report.complianceBadges.push({
        label: `ΔE2000 Avg ${fmtB(report.display.dEAvg, 2)}`,
        status: report.display.dEAvg <= th.displayDEAvgMax ? 'PASS' : 'WARN'
      });
    }
  }

  // Analytical Module
  if (enabledModules.includes('analytical') && input.analytical) {
    report.analytical = computeAnalyticalMetrics(input.analytical);
    report.complianceBadges.push({
      label: `${report.analytical.technique} ${report.analytical.verdict}`,
      status: report.analytical.verdict
    });
  }

  // Overall Verdict
  if (report.dataWarnings.length > 0) {
    report.complianceBadges.unshift({ label: '⚠ 原始數據異常', status: 'FAIL' });
    report.overallVerdict = 'INVALID';
  } else if (report.complianceBadges.some(b => b.status === 'FAIL')) report.overallVerdict = 'FAIL';
  else if (report.complianceBadges.some(b => b.status === 'WARN')) report.overallVerdict = 'REVIEW';
  else report.overallVerdict = 'PASS';

  return report;
}
