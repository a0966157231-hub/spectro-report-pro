/**
 * Medical Optical Device Compliance Engine (Biomedical Engineering / TFDA / IEC / ISO)
 *
 * Universal Safety Layer:
 *   - IEC 60601-2-57 (Non-laser medical optical radiation sources, 200-3000 nm)
 *   - IEC 62471 / Taiwan CNS 15592 (Photobiological safety RG0-RG3)
 *
 * 5 Clinical Device Sub-Profiles:
 *   1. surgical     — IEC 60601-2-41:2021 Ed.3 (Surgical & Diagnostic Luminaires)
 *   2. phototherapy — IEC 60601-2-50 (Infant Bilirubin Phototherapy Equipment)
 *   3. dental       — ISO 10650:2018/2026 (Dental Powered Polymerization Activators)
 *   4. oximeter     — ISO 80601-2-61 (Pulse Oximeter Dual-Wavelength 660nm + 940nm)
 *   5. endoscope    — IEC 60601-2-18 (Endoscopic Cold Light Sources)
 */

import { resampleSpectrum } from './standards.mjs';

export const MEDICAL_PROFILES = {
  surgical: {
    id: 'surgical',
    name: '手術燈與診斷燈',
    en: 'Surgical & Diagnostic Luminaire',
    standard: 'IEC 60601-2-41:2021 (Ed.3)',
    secondary: 'IEC 60601-2-57 / IEC 62471 (CNS 15592)'
  },
  phototherapy: {
    id: 'phototherapy',
    name: '嬰兒黃疸光療設備',
    en: 'Infant Phototherapy Equipment',
    standard: 'IEC 60601-2-50',
    secondary: 'IEC 60601-2-57 / IEC 62471 (CNS 15592)'
  },
  dental: {
    id: 'dental',
    name: '牙科樹脂光聚合器',
    en: 'Dental Polymerization Activator',
    standard: 'ISO 10650:2018 / 2026',
    secondary: 'IEC 60601-2-57 / IEC 62471 (CNS 15592)'
  },
  oximeter: {
    id: 'oximeter',
    name: '脈搏血氧儀光學模組',
    en: 'Pulse Oximeter Optical Emitter',
    standard: 'ISO 80601-2-61',
    secondary: 'IEC 60601-2-57 / IEC 62471 (CNS 15592)'
  },
  endoscope: {
    id: 'endoscope',
    name: '內視鏡冷光源',
    en: 'Endoscopic Cold Light Source',
    standard: 'IEC 60601-2-18',
    secondary: 'IEC 60601-2-57 / IEC 62471 (CNS 15592)'
  }
};

// Normalized Bilirubin action / absorption curve (400..550nm) for phototherapy overlay
export const BILIRUBIN_WL = [380, 400, 415, 430, 445, 455, 465, 480, 495, 510, 530, 550];
export const BILIRUBIN_ABS = [0.05, 0.18, 0.45, 0.78, 0.96, 1.00, 0.94, 0.65, 0.30, 0.12, 0.03, 0.01];

// Normalized HbO2 & Hb relative absorption indicators (600..1000nm) for Pulse Oximeter overlay
export const HB_WL = [600, 620, 640, 660, 680, 700, 740, 760, 805, 850, 900, 940, 980, 1000];
export const HB_DEOXY = [0.95, 0.72, 0.58, 0.48, 0.36, 0.28, 0.21, 0.25, 0.14, 0.11, 0.10, 0.09, 0.08, 0.07];
export const HB_OXY   = [0.40, 0.18, 0.09, 0.05, 0.04, 0.04, 0.07, 0.09, 0.14, 0.18, 0.22, 0.23, 0.21, 0.19];

function integrateBand(wl, val, minW, maxW) {
  let sum = 0;
  for (let i = 0; i < wl.length; i++) {
    if (wl[i] >= minW && wl[i] <= maxW) sum += val[i];
  }
  return sum;
}

function analyzePeakInRange(wl, val, minW, maxW) {
  let maxV = 0, peakWl = null;
  let sumW = 0, sumV = 0;
  const sub = [];
  for (let i = 0; i < wl.length; i++) {
    if (wl[i] >= minW && wl[i] <= maxW) {
      sub.push({ w: wl[i], v: val[i] });
      sumW += wl[i] * val[i];
      sumV += val[i];
      if (val[i] > maxV) { maxV = val[i]; peakWl = wl[i]; }
    }
  }
  if (!sub.length || maxV <= 0) return { detected: false, peakWl: null, centroidWl: null, fwhm: null, irradiance: 0 };

  const centroidWl = sumV > 0 ? sumW / sumV : peakWl;
  const half = maxV * 0.5;
  const pIdx = sub.findIndex(p => p.w === peakWl);
  let leftW = sub[0].w, rightW = sub[sub.length - 1].w;
  for (let i = pIdx; i > 0; i--) {
    if (sub[i].v <= half) { leftW = sub[i].w; break; }
  }
  for (let i = pIdx; i < sub.length - 1; i++) {
    if (sub[i].v <= half) { rightW = sub[i].w; break; }
  }
  return {
    detected: true,
    peakWl,
    centroidWl,
    fwhm: Math.max(1, rightW - leftW),
    irradiance: sumV,
    peakVal: maxV
  };
}

/**
 * Compute Medical Optical Compliance metrics & clause-by-clause Pass/Fail table.
 */
export function computeMedicalMetrics(wlRaw, valRaw, ctx = {}) {
  const deviceType = MEDICAL_PROFILES[ctx.deviceType] ? ctx.deviceType : 'surgical';
  const profile = MEDICAL_PROFILES[deviceType];

  const rawMin = Math.round(Math.min(...wlRaw));
  const rawMax = Math.round(Math.max(...wlRaw));
  const { wl, val: valUnscaled } = resampleSpectrum(wlRaw, valRaw, Math.max(250, rawMin), Math.min(1100, rawMax), 1);
  // Keep irradiance physically scaled if user supplied a calibrated lux override
  const scale = (ctx.rawPhotopicLux > 0 && ctx.photopicLux > 0) ? (ctx.photopicLux / ctx.rawPhotopicLux) : 1;
  const val = scale === 1 ? valUnscaled : valUnscaled.map(v => v * scale);

  const totalEe = integrateBand(wl, val, rawMin, rawMax); // W/m^2
  const uvEe = integrateBand(wl, val, 250, 400);          // W/m^2
  const visEe = integrateBand(wl, val, 400, 700);         // W/m^2
  const nirEe = integrateBand(wl, val, 700, 1100);        // W/m^2

  const lux = ctx.photopicLux || 0;
  const cct = ctx.cct || 0;
  const ra = ctx.cri?.ra ?? null;
  const r9 = ctx.cri?.r9 ?? null;
  const iec62471 = ctx.iec62471 || null;

  const clauses = [];
  const highlights = [];
  const clinicalNotes = [];
  let extraData = {};

  // Universal IEC 60601-2-57 + IEC 62471 / CNS 15592 Safety Clauses
  const rgCode = iec62471 ? iec62471.riskGroup.split(' ')[0] : 'RG0';
  const isTherapeuticBlue = deviceType === 'phototherapy' || deviceType === 'dental';
  const rgPass = rgCode === 'RG0' || rgCode === 'RG1' || (isTherapeuticBlue && rgCode === 'RG2');
  clauses.push({
    clause: 'IEC 60601-2-57 / CNS 15592',
    item: '光生物安全危害等級 (藍光危害)',
    requirement: isTherapeuticBlue
      ? '治療性藍光常屬 RG1/RG2（法規強制要求病患配戴遮光眼罩／操作者戴濾藍光護目鏡）'
      : 'RG0 (豁免級) 或 RG1（並依風險等級加註警語）',
    measured: iec62471 ? `${iec62471.riskGroup} (EB=${iec62471.ebW_m2.toFixed(3)} W/m²)` : '—',
    verdict: rgPass ? 'PASS' : 'WARN'
  });

  // Spectral coverage honesty note (critical for biomedical engineering & TFDA audits!)
  const coverageGaps = [];
  if (rawMin > 200) coverageGaps.push(`200–${rawMin} nm (UV-C/UV-B)`);
  if (rawMax < 3000) coverageGaps.push(`${rawMax}–3000 nm (中遠紅外熱輻射)`);
  clinicalNotes.push(
    `本量測波段為 ${rawMin}–${rawMax} nm；IEC 60601-2-57 / IEC 62471 全光譜法規範圍為 200–3000 nm，` +
    (coverageGaps.length ? `正式 TFDA / FDA / MDR 送檢時，${coverageGaps.join(' 與 ')} 須另以對應探頭補測確認。` : '已涵蓋完整波段。')
  );

  // --------------------------------------------------------------------------
  // 1. Surgical & Diagnostic Luminaire — IEC 60601-2-41:2021 (Ed.3)
  // --------------------------------------------------------------------------
  if (deviceType === 'surgical') {
    const isMinor = ctx.surgicalClass === 'diagnostic';
    const luxMin = isMinor ? 10000 : 40000;
    const luxMax = 160000;
    // Ee / Ec in mW/(m^2 * lx) = (totalEe * 1000) / lux
    const eeEcRatio = lux > 0 ? (totalEe * 1000) / lux : 0;

    clauses.push(
      {
        clause: 'IEC 60601-2-41 §201.12.1.101',
        item: isMinor ? '診斷燈中心照度 (Ec)' : '手術燈中心照度 (Ec, 1m 處)',
        requirement: isMinor ? '≥ 10,000 lx' : '40,000 – 160,000 lx',
        measured: `${Math.round(lux).toLocaleString()} lx`,
        verdict: (lux >= luxMin && lux <= luxMax) ? 'PASS' : (lux < luxMin ? 'WARN' : 'FAIL')
      },
      {
        clause: 'IEC 60601-2-41 §201.12.1.102',
        item: '相關色溫 (CCT)',
        requirement: '3,000 – 6,700 K',
        measured: `${Math.round(cct)} K`,
        verdict: (cct >= 3000 && cct <= 6700) ? 'PASS' : 'FAIL'
      },
      {
        clause: 'IEC 60601-2-41 §201.12.1.103',
        item: '一般演色指數 (CRI Ra)',
        requirement: '85 ≤ Ra ≤ 100',
        measured: ra !== null ? `Ra ${ra.toFixed(1)}` : '—',
        verdict: (ra !== null && ra >= 85) ? 'PASS' : 'FAIL'
      },
      {
        clause: 'IEC 60601-2-41 組織顯色建議',
        item: '飽和紅演色指數 (R9 血液/組織辨識)',
        requirement: '臨床高階手術燈建議 R9 ≥ 90 (最低 > 40)',
        measured: r9 !== null ? `R9 ${r9.toFixed(1)}` : '—',
        verdict: (r9 !== null && r9 >= 90) ? 'PASS' : ((r9 !== null && r9 >= 40) ? 'WARN' : 'FAIL')
      },
      {
        clause: 'IEC 60601-2-41:2021 §201.12.1.105',
        item: '總輻照度熱危害上限 (Ee)',
        requirement: '≤ 700 W/m² (Ed.3) / ≤ 1,000 W/m² (Ed.2)',
        measured: `${totalEe.toFixed(2)} W/m²`,
        verdict: totalEe <= 700 ? 'PASS' : (totalEe <= 1000 ? 'WARN' : 'FAIL')
      },
      {
        clause: 'IEC 60601-2-41:2021 §201.12.1.105',
        item: '冷光輻照照度比 (Ee / Ec)',
        requirement: '≤ 4.4 mW/(m²·lx) (Ed.3) / ≤ 6.0 (Ed.2)',
        measured: `${eeEcRatio.toFixed(2)} mW/(m²·lx)`,
        verdict: eeEcRatio <= 4.4 ? 'PASS' : (eeEcRatio <= 6.0 ? 'WARN' : 'FAIL')
      }
    );

    highlights.push(
      { label: '中心照度 Ec', value: `${Math.round(lux).toLocaleString()} lx`, sub: '規範 40k–160k lx' },
      { label: '總輻照度 Ee', value: `${totalEe.toFixed(1)} W/m²`, sub: 'Ed.3 上限 ≤ 700' },
      { label: '冷光比 Ee/Ec', value: `${eeEcRatio.toFixed(2)}`, sub: 'mW/(m²·lx) ≤ 4.4' },
      { label: '組織顯色 Ra / R9', value: `${ra?.toFixed(1) ?? '—'} / ${r9?.toFixed(1) ?? '—'}`, sub: 'Ra ≥ 85 | R9 越佳' }
    );
    clinicalNotes.push('手術燈除單點光譜與冷光比外，正式認證尚需量測光斑直徑 (d10/d50)、光柱深度 (L1+L2) 與雙遮罩陰影稀釋率。');
    extraData = { eeEcRatio, totalEe };
  }

  // --------------------------------------------------------------------------
  // 2. Infant Phototherapy Equipment — IEC 60601-2-50
  // --------------------------------------------------------------------------
  else if (deviceType === 'phototherapy') {
    // E_bi: integrated irradiance 400-550 nm (1 W/m^2 = 100 uW/cm^2 = 0.1 mW/cm^2)
    const ebiW_m2 = integrateBand(wl, val, 400, 550);
    const ebi_uW_cm2 = ebiW_m2 * 100;
    const ebi_mW_cm2 = ebiW_m2 * 0.1;
    // AAP clinical intensive phototherapy band (430-490 nm): average spectral irradiance >= 30 uW/(cm^2*nm)
    const aapW_m2 = integrateBand(wl, val, 430, 490);
    const aapMeanSpectral_uW_cm2_nm = (aapW_m2 * 100) / 60;
    const bandPurityPct = totalEe > 0 ? (ebiW_m2 / totalEe) * 100 : 0;
    const uvRatioPct = totalEe > 0 ? (uvEe / totalEe) * 100 : 0;
    const nirRatioPct = totalEe > 0 ? (nirEe / totalEe) * 100 : 0;
    const peakInfo = analyzePeakInRange(wl, val, 400, 550);
    const uniformityG2 = ctx.uniformityG2 ?? null; // Ebi_min / Ebi_max across 60x30cm grid

    clauses.push(
      {
        clause: 'IEC 60601-2-50 §201.12.1.101',
        item: '總膽紅素輻照度 Ebi (400–550 nm)',
        requirement: '須明確宣告 Ebi (臨床常規 ≥ 1.0 mW/cm²)',
        measured: `${ebi_mW_cm2.toFixed(2)} mW/cm² (${Math.round(ebi_uW_cm2)} μW/cm²)`,
        verdict: ebi_mW_cm2 >= 1.0 ? 'PASS' : 'WARN'
      },
      {
        clause: 'AAP 臨床高強度黃疸光療指標',
        item: '430–490 nm 平均光譜輻照度',
        requirement: '高強度光療 ≥ 30 μW/(cm²·nm)',
        measured: `${aapMeanSpectral_uW_cm2_nm.toFixed(1)} μW/(cm²·nm)`,
        verdict: aapMeanSpectral_uW_cm2_nm >= 30 ? 'PASS' : (aapMeanSpectral_uW_cm2_nm >= 10 ? 'WARN' : 'FAIL')
      },
      {
        clause: 'IEC 60601-2-50 治療波段對準',
        item: '峰值波長與膽紅素吸收峰 (450–475 nm)',
        requirement: '450 – 475 nm (最佳異構化波段)',
        measured: peakInfo.peakWl ? `${peakInfo.peakWl.toFixed(1)} nm (FWHM ${peakInfo.fwhm.toFixed(1)} nm)` : '—',
        verdict: (peakInfo.peakWl >= 445 && peakInfo.peakWl <= 480) ? 'PASS' : 'WARN'
      },
      {
        clause: 'IEC 60601-2-50 §201.12.1.102',
        item: '有效治療面 (60×30 cm) 均勻度 G2',
        requirement: 'G2 = Ebi,min / Ebi,max ≥ 0.40',
        measured: uniformityG2 !== null ? `G2 = ${uniformityG2.toFixed(2)}` : '單點量測 (需 60×30 cm 網格多點輸入)',
        verdict: uniformityG2 !== null ? (uniformityG2 >= 0.4 ? 'PASS' : 'FAIL') : 'INFO'
      },
      {
        clause: 'IEC 60601-2-50 區外輻射抑制',
        item: '非必要 UV (<400nm) 與近紅外 (>700nm) 占比',
        requirement: 'UV < 1% 且 IR 熱輻射最小化',
        measured: `UV ${uvRatioPct.toFixed(2)}% ｜ IR ${nirRatioPct.toFixed(2)}%`,
        verdict: (uvRatioPct < 1.0 && nirRatioPct < 5.0) ? 'PASS' : 'WARN'
      }
    );

    highlights.push(
      { label: '總膽紅素 Ebi', value: `${ebi_mW_cm2.toFixed(2)} mW/cm²`, sub: '400–550 nm 積分' },
      { label: 'AAP 平均光譜輻照', value: `${aapMeanSpectral_uW_cm2_nm.toFixed(1)}`, sub: 'μW/(cm²·nm) ≥ 30' },
      { label: '治療波段峰值 λp', value: `${peakInfo.peakWl ?? '—'} nm`, sub: `純度 ${bandPurityPct.toFixed(1)}%` },
      { label: '均勻度 G2', value: uniformityG2 !== null ? uniformityG2.toFixed(2) : '待網格量測', sub: '規範 ≥ 0.40' }
    );
    clinicalNotes.push('依 IEC 60601-2-50 規定，嬰兒光療設備須於 60×30 cm 有效區域內以 ≤10 cm 間距量測多點計算均勻度 G2，並確認新生兒體表溫升防護。');
    extraData = { ebi_mW_cm2, ebi_uW_cm2, aapMeanSpectral_uW_cm2_nm, bandPurityPct, peakInfo, overlayType: 'bilirubin' };
  }

  // --------------------------------------------------------------------------
  // 3. Dental Polymerization Activator — ISO 10650:2018 / 2026
  // --------------------------------------------------------------------------
  else if (deviceType === 'dental') {
    const core_mW_cm2 = integrateBand(wl, val, 380, 515) * 0.1;  // W/m^2 * 0.1 = mW/cm^2
    const uv_mW_cm2 = integrateBand(wl, val, 250, 380) * 0.1;
    const redIr_mW_cm2 = integrateBand(wl, val, 516, 1100) * 0.1;
    const cq_mW_cm2 = integrateBand(wl, val, 430, 500) * 0.1;    // Camphorquinone (CQ ~468nm)
    const tpo_mW_cm2 = integrateBand(wl, val, 380, 425) * 0.1;   // TPO / Ivocerin (~405nm)
    const declared_mW_cm2 = ctx.declaredIrradiance_mW_cm2 || null;
    const devPct = declared_mW_cm2 ? ((core_mW_cm2 - declared_mW_cm2) / declared_mW_cm2) * 100 : null;

    clauses.push(
      {
        clause: 'ISO 10650 §5.3 安全上限',
        item: '主固化波段輻照度 (380–515 nm)',
        requirement: '≤ 4,000 mW/cm² (防止牙髓熱傷害)',
        measured: `${core_mW_cm2.toFixed(1)} mW/cm²`,
        verdict: (core_mW_cm2 > 0 && core_mW_cm2 <= 4000) ? 'PASS' : 'FAIL'
      },
      {
        clause: 'ISO 10650 廠家宣告允差',
        item: '與說明書宣告輻照度之偏差',
        requirement: '實測值須落在宣告值 ±20% 以內',
        measured: declared_mW_cm2 ? `${devPct >= 0 ? '+' : ''}${devPct.toFixed(1)}% (宣告 ${declared_mW_cm2} mW/cm²)` : '未填入廠家宣告值 (INFO)',
        verdict: devPct !== null ? (Math.abs(devPct) <= 20 ? 'PASS' : 'FAIL') : 'INFO'
      },
      {
        clause: 'ISO 10650 區外紫外限制',
        item: '紫外線洩漏輻照度 (< 380 nm)',
        requirement: '≤ 100 mW/cm² (越低越安全)',
        measured: `${uv_mW_cm2.toFixed(2)} mW/cm²`,
        verdict: uv_mW_cm2 <= 100 ? 'PASS' : 'FAIL'
      },
      {
        clause: 'ISO 10650 區外熱輻射限制',
        item: '長波熱輻射 (> 515 nm)',
        requirement: '≤ 100 mW/cm² (減少牙齒溫升)',
        measured: `${redIr_mW_cm2.toFixed(2)} mW/cm²`,
        verdict: redIr_mW_cm2 <= 100 ? 'PASS' : 'FAIL'
      },
      {
        clause: '臨床光起始劑匹配分析',
        item: 'CQ (430–500nm) / TPO (380–425nm) 分佈',
        requirement: '單峰固化主涵蓋 CQ；寬頻雙峰同時涵蓋 CQ + TPO',
        measured: `CQ ${cq_mW_cm2.toFixed(1)} ｜ TPO ${tpo_mW_cm2.toFixed(1)} mW/cm²`,
        verdict: 'INFO'
      }
    );

    highlights.push(
      { label: '固化輻照 (380–515)', value: `${core_mW_cm2.toFixed(0)}`, sub: 'mW/cm² (≤ 4000)' },
      { label: 'CQ 藍光區 (468nm)', value: `${cq_mW_cm2.toFixed(0)}`, sub: 'mW/cm² 樟腦醌固化' },
      { label: 'TPO 紫藍區 (405nm)', value: `${tpo_mW_cm2.toFixed(0)}`, sub: 'mW/cm² 輔助起始劑' },
      { label: '區外熱洩漏 (>515)', value: `${redIr_mW_cm2.toFixed(1)}`, sub: 'mW/cm² (≤ 100)' }
    );
    clinicalNotes.push('牙科光固化機出口光斑極小且能量集中，正式測試須依據 ISO 10650 搭配 4 mm / 導光棒孔徑積分球或衰減片，避免直接曝照光譜儀造成感測器過曝。');
    extraData = { core_mW_cm2, uv_mW_cm2, redIr_mW_cm2, cq_mW_cm2, tpo_mW_cm2, overlayType: 'dental' };
  }

  // --------------------------------------------------------------------------
  // 4. Pulse Oximeter Optical Emitter — ISO 80601-2-61 (660 nm Red + 940 nm NIR)
  // --------------------------------------------------------------------------
  else if (deviceType === 'oximeter') {
    const redPeak = analyzePeakInRange(wl, val, 620, 710);
    const nirPeak = analyzePeakInRange(wl, val, 840, 990);
    const redNirRatio = (redPeak.irradiance > 0 && nirPeak.irradiance > 0)
      ? redPeak.irradiance / nirPeak.irradiance
      : null;

    clauses.push(
      {
        clause: 'ISO 80601-2-61 紅光發射規格',
        item: '紅光波段峰值波長 (λp,Red) 與質心',
        requirement: '典型設計 650 – 670 nm (標稱 660 nm)',
        measured: redPeak.detected ? `λp ${redPeak.peakWl.toFixed(1)} nm (λc ${redPeak.centroidWl.toFixed(1)} nm)` : '未偵測到紅光峰',
        verdict: (redPeak.detected && redPeak.peakWl >= 645 && redPeak.peakWl <= 675) ? 'PASS' : 'FAIL'
      },
      {
        clause: 'ISO 80601-2-61 紅光頻寬穩定度',
        item: '紅光半高寬 (FWHM_Red)',
        requirement: '建議 ≤ 30 nm (避免血氧 R-Curve 校正漂移)',
        measured: redPeak.detected ? `${redPeak.fwhm.toFixed(1)} nm` : '—',
        verdict: (redPeak.detected && redPeak.fwhm <= 30) ? 'PASS' : 'WARN'
      },
      {
        clause: 'ISO 80601-2-61 近紅外發射規格',
        item: '近紅外峰值波長 (λp,NIR) 與質心',
        requirement: '典型設計 880 – 950 nm (標稱 905 / 940 nm)',
        measured: nirPeak.detected ? `λp ${nirPeak.peakWl.toFixed(1)} nm (λc ${nirPeak.centroidWl.toFixed(1)} nm)` : '未偵測到近紅外峰 (需測至 ≥960nm)',
        verdict: (nirPeak.detected && nirPeak.peakWl >= 875 && nirPeak.peakWl <= 960) ? 'PASS' : 'FAIL'
      },
      {
        clause: 'ISO 80601-2-61 近紅外頻寬',
        item: '近紅外半高寬 (FWHM_NIR)',
        requirement: '建議 ≤ 55 nm',
        measured: nirPeak.detected ? `${nirPeak.fwhm.toFixed(1)} nm` : '—',
        verdict: (nirPeak.detected && nirPeak.fwhm <= 55) ? 'PASS' : 'WARN'
      },
      {
        clause: 'ISO 80601-2-61 皮膚接觸安全',
        item: '總光輻照度熱安全篩檢',
        requirement: '遠低於皮膚熱灼傷門檻 (並確認探頭表面溫度 ≤ 41°C)',
        measured: `${totalEe.toFixed(3)} W/m² (Red/NIR 比 = ${redNirRatio ? redNirRatio.toFixed(2) : '—'})`,
        verdict: totalEe < 50 ? 'PASS' : 'WARN'
      }
    );

    highlights.push(
      { label: '紅光峰值 λp,Red', value: redPeak.detected ? `${redPeak.peakWl.toFixed(1)} nm` : '未檢出', sub: `FWHM ${redPeak.fwhm?.toFixed(1) ?? '—'} nm` },
      { label: '紅外峰值 λp,NIR', value: nirPeak.detected ? `${nirPeak.peakWl.toFixed(1)} nm` : '未檢出', sub: `FWHM ${nirPeak.fwhm?.toFixed(1) ?? '—'} nm` },
      { label: 'Red / NIR 能量比', value: redNirRatio ? `${redNirRatio.toFixed(2)} : 1` : '—', sub: '雙通道發光平衡' },
      { label: '探頭總光輻照', value: `${totalEe.toFixed(2)} W/m²`, sub: '熱安全參考' }
    );
    clinicalNotes.push('脈搏血氧儀 SpO2 準確度高度依賴紅光 LED 中心波長（±2 nm 偏移即可能造成低血氧區誤差）；使用 340–1020 nm 寬波段光譜儀（如盜火者）可一次同步驗證 660 nm 與 940 nm 雙峰。');
    extraData = { redPeak, nirPeak, redNirRatio, overlayType: 'oximeter' };
  }

  // --------------------------------------------------------------------------
  // 5. Endoscopic Cold Light Source — IEC 60601-2-18
  // --------------------------------------------------------------------------
  else if (deviceType === 'endoscope') {
    const visPct = totalEe > 0 ? (visEe / totalEe) * 100 : 0;
    const nirPct = totalEe > 0 ? (nirEe / totalEe) * 100 : 0;
    const uvPct = totalEe > 0 ? (uvEe / totalEe) * 100 : 0;

    clauses.push(
      {
        clause: 'IEC 60601-2-18 冷光源熱防護',
        item: '近紅外熱輻射洩漏比例 (> 700 nm)',
        requirement: '建議 < 10% (防止內視鏡尖端黏膜灼傷)',
        measured: `${nirPct.toFixed(2)}% (${nirEe.toFixed(3)} W/m²)`,
        verdict: nirPct < 10 ? 'PASS' : (nirPct < 20 ? 'WARN' : 'FAIL')
      },
      {
        clause: 'IEC 60601-2-18 紫外線抑制',
        item: '紫外光洩漏比例 (< 400 nm)',
        requirement: '建議 < 1.0%',
        measured: `${uvPct.toFixed(2)}%`,
        verdict: uvPct < 1.0 ? 'PASS' : 'WARN'
      },
      {
        clause: '內視鏡黏膜組織演色性',
        item: '一般演色指數 Ra / 飽和紅 R9',
        requirement: '臨床建議 Ra ≥ 90 且 R9 ≥ 70',
        measured: `Ra ${ra?.toFixed(1) ?? '—'} ｜ R9 ${r9?.toFixed(1) ?? '—'}`,
        verdict: (ra >= 90 && r9 >= 70) ? 'PASS' : ((ra >= 80 && r9 >= 40) ? 'WARN' : 'FAIL')
      },
      {
        clause: '內視鏡白平衡色溫',
        item: '相關色溫 (CCT)',
        requirement: '3,500 – 6,500 K (匹配醫用內視鏡攝影機)',
        measured: `${Math.round(cct)} K`,
        verdict: (cct >= 3500 && cct <= 6500) ? 'PASS' : 'WARN'
      }
    );

    highlights.push(
      { label: '可見光純度', value: `${visPct.toFixed(1)} %`, sub: '400–700 nm 有效光' },
      { label: 'NIR 熱洩漏占比', value: `${nirPct.toFixed(2)} %`, sub: '建議 < 10%' },
      { label: '黏膜演色 Ra/R9', value: `${ra?.toFixed(1) ?? '—'} / ${r9?.toFixed(1) ?? '—'}`, sub: '血管微細辨識' },
      { label: '光源色溫 CCT', value: `${Math.round(cct)} K`, sub: '3500–6500 K' }
    );
    clinicalNotes.push('依 IEC 60601-2-18，內視鏡冷光源除光譜紅外洩漏檢核外，正式查驗登記須於導光束遠端實測組織接觸溫升（≤ 41°C / 43°C）。');
    extraData = { visPct, nirPct, uvPct };
  }

  let verdict = 'PASS';
  if (clauses.some(c => c.verdict === 'FAIL')) verdict = 'FAIL';
  else if (clauses.some(c => c.verdict === 'WARN')) verdict = 'REVIEW';

  return {
    deviceType,
    profile,
    wavelengthRange: `${rawMin}–${rawMax} nm`,
    totalEe,
    uvEe,
    visEe,
    nirEe,
    highlights,
    clauses,
    clinicalNotes,
    extraData,
    verdict
  };
}
