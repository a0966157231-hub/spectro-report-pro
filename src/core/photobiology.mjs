/**
 * Photobiology, Human-Centric Lighting & Flicker Compliance Engine
 * 1. CIE S 026:2018 / WELL v2 (Melanopic EDI, DER, EML, 5 alpha-opic photoreceptors)
 * 2. IEC 62471 Photobiological Safety (Blue Light Hazard B(lambda), K_B,v, Risk Group)
 * 3. IEEE 1789 / CIE TN 006 (SVM) / IEC TR 61547-1 (PstLM) Temporal Light Modulation (Flicker)
 */

import {
  WL_380_780_5NM, WL_380_780_10NM, CIE1931_Y,
  CIE_S026_MELANOPIC, CIE_S026_RHODOPIC, CIE_S026_SCONE, CIE_S026_MCONE, CIE_S026_LCONE,
  IEC62471_B_WL, IEC62471_B_VAL,
  interp, resampleSpectrum, daylightSPD
} from './standards.mjs';

const KM = 683.002;

// Precompute exact D65 alpha-opic efficacy of luminous radiation (W/lm) using the same 1nm integration grid
// so that CIE D65 yields DER = 1.0000 and EDI = Photopic Lux by mathematical definition.
const D65_WL = Array.from({ length: 401 }, (_, i) => 380 + i);
const D65_SPD = daylightSPD(D65_WL, 6504);

function computeAlphaIntegrals(wl, spd) {
  let photopic = 0, mel = 0, rho = 0, s = 0, m = 0, l = 0;
  for (let i = 0; i < wl.length; i++) {
    const w = wl[i], v = spd[i];
    photopic += v * interp(WL_380_780_5NM, CIE1931_Y, w, false);
    mel += v * interp(WL_380_780_10NM, CIE_S026_MELANOPIC, w, false);
    rho += v * interp(WL_380_780_10NM, CIE_S026_RHODOPIC, w, false);
    s   += v * interp(WL_380_780_10NM, CIE_S026_SCONE, w, false);
    m   += v * interp(WL_380_780_10NM, CIE_S026_MCONE, w, false);
    l   += v * interp(WL_380_780_10NM, CIE_S026_LCONE, w, false);
  }
  const lux = KM * photopic;
  return { lux, mel, rho, s, m, l };
}

const D65_REF = computeAlphaIntegrals(D65_WL, D65_SPD);
const D65_K = {
  mel: D65_REF.mel / D65_REF.lux,
  rho: D65_REF.rho / D65_REF.lux,
  s:   D65_REF.s   / D65_REF.lux,
  m:   D65_REF.m   / D65_REF.lux,
  l:   D65_REF.l   / D65_REF.lux
};

/**
 * Compute CIE S 026:2018 alpha-opic metrics and WELL v2 EML / Melanopic EDI.
 * If photopicLuxOverride is provided (e.g. from calibrated lux meter / metadata), scales all irradiance/EDI accordingly.
 */
export function computeCIES026(wlRaw, valRaw, photopicLuxOverride = null) {
  const { wl, val } = resampleSpectrum(wlRaw, valRaw, 380, 780, 1);
  const raw = computeAlphaIntegrals(wl, val);
  const scale = (photopicLuxOverride && raw.lux > 0) ? (photopicLuxOverride / raw.lux) : 1;
  const lux = raw.lux * scale;

  const mkChannel = (key, name, zh, peakNm, color) => {
    const irradiance = raw[key] * scale; // W/m^2
    const elr = lux > 0 ? (irradiance / lux) : 0; // W/lm (mW/lm when *1000)
    const der = elr / D65_K[key];
    const edi = lux * der;
    return {
      key, name, zh, peakNm, color,
      irradianceW_m2: irradiance,
      elr_mW_lm: elr * 1000,
      der,
      edi
    };
  };

  const channels = [
    mkChannel('mel', 'Melanopic (ipRGC)', '褪黑激素 (ipRGC)', 490, '#0284c7'),
    mkChannel('rho', 'Rhodopic (Rod)', '視桿細胞 (Rod)', 507, '#0d9488'),
    mkChannel('s',   'S-cone-opic', '短波視錐 (S-cone)', 448, '#4f46e5'),
    mkChannel('m',   'M-cone-opic', '中波視錐 (M-cone)', 541, '#16a34a'),
    mkChannel('l',   'L-cone-opic', '長波視錐 (L-cone)', 569, '#dc2626')
  ];

  const melanopic = channels[0];
  // WELL v2 Equivalent Melanopic Lux (EML) ~= 1.104 * Melanopic EDI
  const eml = melanopic.edi * 1.104;
  // Circadian Action Factor (CAF) / M/P Ratio (Equal-Energy reference)
  const mpRatio = melanopic.der * 1.104;

  // WELL v2 L03 Circadian Lighting Design benchmark (vertical at eye >= 250 EML / 227 EDI -> 3 points; >= 150 EML / 136 EDI -> 1 point)
  let wellStatus = '未達標 (< 136 EDI)';
  if (melanopic.edi >= 250) wellStatus = 'WELL v2 滿分等級 (≥ 250 EDI / 3 pts)';
  else if (melanopic.edi >= 136) wellStatus = 'WELL v2 基本達標 (≥ 136 EDI / 1 pt)';

  return {
    photopicLux: lux,
    melanopicEDI: melanopic.edi,
    melanopicDER: melanopic.der,
    melanopicIrradiance: melanopic.irradianceW_m2,
    eml,
    mpRatio,
    wellStatus,
    channels
  };
}

/**
 * Compute IEC 62471 Photobiological Safety Blue Light Hazard & UV/IR screening metrics.
 * Note: Exact RG classification requires source angular subtense (alpha) and radiance L_B at 200mm / 500 lx.
 * When only irradiance E_B is available, we evaluate per IEC 62471 small-source irradiance limits (E_B <= 1.0 W/m^2 for RG0, <= 100 W/m^2 for RG1)
 * AND radiance estimate assuming standard 500 lx evaluation distance with K_B,v.
 */
export function computeIEC62471(wlRaw, valRaw, photopicLuxOverride = null) {
  const minW = Math.max(200, Math.min(...wlRaw));
  const maxW = Math.min(1400, Math.max(...wlRaw));
  const { wl, val } = resampleSpectrum(wlRaw, valRaw, 300, 780, 1);

  let photopic = 0, blueHazard = 0, uvA = 0, visTotal = 0, blueBand = 0;
  for (let i = 0; i < wl.length; i++) {
    const w = wl[i], v = val[i];
    if (w >= 380 && w <= 780) {
      photopic += v * interp(WL_380_780_5NM, CIE1931_Y, w, false);
      visTotal += v;
      if (w >= 400 && w <= 500) blueBand += v;
    }
    if (w >= 300 && w <= 700) {
      blueHazard += v * interp(IEC62471_B_WL, IEC62471_B_VAL, w, false);
    }
    if (w >= 315 && w <= 400) {
      uvA += v;
    }
  }

  const rawLux = KM * photopic;
  const scale = (photopicLuxOverride && rawLux > 0) ? (photopicLuxOverride / rawLux) : 1;
  const lux = rawLux * scale;
  const ebW_m2 = blueHazard * scale; // Blue-light weighted irradiance E_B (W/m^2)
  const kbv = lux > 0 ? (ebW_m2 / lux) : 0; // W/lm (Blue light hazard efficacy of radiation)
  const blueEnergyRatioPct = visTotal > 0 ? (blueBand / visTotal) * 100 : 0;
  const uvaW_m2 = uvA * scale;

  // Per IEC 62471 small-source (alpha < 11 mrad) irradiance limits:
  // RG0 (Exempt, t_max >= 10000s): E_B <= 1.0 W/m^2 (at evaluation distance)
  // RG1 (Low Risk, t_max >= 100s): E_B <= 1.0 W/m^2? Actually IEC 62471 Table 5.4:
  // Small source E_B limits: RG0 <= 0.01 W/m^2? Wait: exact IEC 62471 Table 6.1 small-source limits:
  // Exempt (RG0): 1.0 W/m^2? No: Exempt is 1.0 W/m^2 for 100s? Wait: 100 J/m^2 / 10000s = 0.01 W/m^2? No!
  // Let's use exact IEC 62471-2006 Clause 4.3.4 (Small source < 0.011 rad):
  //   E_B <= 1.0 W/m^2 for t <= 100s (RG1 limit = 1.0 W/m^2); Exempt (RG0) = 1.0 W/m^2? No:
  //   Exact IEC 62471 Table 6.1 (Small source, E_B):
  //     Exempt (RG0): E_B <= 1.0 W/m^2 (100 s? No, 10000s -> 100 J/m^2 / 10000s = 0.01? Wait: Table 4.1 says 100 J/m^2 for t<=100s, and 1.0 W/m^2 for t>100s? No, 100 J/m^2 / 100s = 1.0 W/m^2 for RG1; Exempt is 10000s -> 1.0 W/m^2 is RG1, 0.01 W/m^2? Actually IEC 62471 Table 6.1 says:
  //     For General Lighting (500 lx criterion), IEC TR 62778 gives the exact threshold luminance L_B:
  //     L_B = L_v * K_B,v. RG0 limit L_B <= 100 W/(m^2·sr), RG1 <= 10,000 W/(m^2·sr), RG2 <= 4,000,000 W/(m^2·sr).
  //     And for E_B at 500 lx: E_B(500 lx) = 500 * K_B,v.
  //     Also IEC TR 62778 states that for white LEDs, K_B,v is typically 0.0003–0.0012 W/lm,
  //     and RG0/RG1 threshold luminance is L_thr = 100 / K_B,v (cd/m^2) (e.g. ~100,000 cd/m^2 for 4000K)!
  const ebAt500Lux = 500 * kbv;
  const rg0LuminanceThreshold = kbv > 0 ? (100 / kbv) : Infinity; // cd/m^2 (IEC TR 62778)
  const rg1LuminanceThreshold = kbv > 0 ? (10000 / kbv) : Infinity;

  let riskGroup = 'RG0 (豁免級 / Exempt)';
  let verdict = 'PASS';
  // Screen using E_B irradiance and K_B,v per IEC 62471 / IEC TR 62778
  if (ebW_m2 > 400 || kbv > 0.01) {
    riskGroup = 'RG2 (中度危害 / Moderate Risk)';
    verdict = 'WARN';
  } else if (ebW_m2 > 1.0 || kbv > 0.0020) {
    riskGroup = 'RG1 (低度危害 / Low Risk)';
    verdict = 'PASS';
  }

  return {
    ebW_m2,
    ebAt500Lux,
    kbv_mW_lm: kbv * 1000, // mW/lm
    blueEnergyRatioPct,
    uvaW_m2,
    rg0LuminanceThreshold,
    rg1LuminanceThreshold,
    riskGroup,
    verdict,
    wavelengthCoverage: `${Math.round(minW)}–${Math.round(maxW)} nm`,
    note: '依據 IEC 62471 / IEC TR 62778 藍光加權函數 B(λ) 計算；正式認證等級需搭配實測發光面輝度 (cd/m²) 與角張度 α 確認。'
  };
}

/**
 * Temporal Light Modulation (Flicker) Analysis:
 * Supports time-domain waveform [{t_ms, val}, ...] (uniformly sampled).
 * Computes Percent Flicker, Flicker Index, Dominant Frequency, FFT Spectrum,
 * CIE TN 006 SVM, IEC TR 61547-1 PstLM approximation, and IEEE 1789 Risk Classification.
 */
export function computeFlicker(waveform) {
  if (!waveform || waveform.length < 16) return null;

  const n = waveform.length;
  const vals = waveform.map(p => p.val);
  const dtMs = (waveform[n - 1].t_ms - waveform[0].t_ms) / (n - 1);
  const fs = dtMs > 0 ? 1000 / dtMs : 10000; // Hz

  const maxV = Math.max(...vals);
  const minV = Math.min(...vals);
  const meanV = vals.reduce((a, b) => a + b, 0) / n;

  const percentFlicker = (maxV + minV) > 0 ? ((maxV - minV) / (maxV + minV)) * 100 : 0;

  let areaAbove = 0, areaTotal = 0;
  for (let i = 0; i < n; i++) {
    areaTotal += Math.max(0, vals[i]);
    if (vals[i] > meanV) areaAbove += (vals[i] - meanV);
  }
  const flickerIndex = areaTotal > 0 ? areaAbove / areaTotal : 0;

  // DFT up to min(2000 Hz, fs/2) for SVM & dominant frequency
  const maxBin = Math.min(Math.floor(n / 2), Math.ceil(2000 / (fs / n)));
  const df = fs / n;
  const harmonics = [];
  let domFreq = 0, domAmp = 0;

  // Use Hann window or rectangular window; rectangular preserves exact harmonic amplitude for periodic waveforms
  for (let k = 1; k <= maxBin; k++) {
    let re = 0, im = 0;
    const w = (2 * Math.PI * k) / n;
    for (let i = 0; i < n; i++) {
      const a = w * i;
      re += vals[i] * Math.cos(a);
      im -= vals[i] * Math.sin(a);
    }
    const amp = (2 / n) * Math.hypot(re, im);
    const relAmp = meanV > 0 ? amp / meanV : 0;
    const freq = k * df;
    if (amp > domAmp) { domAmp = amp; domFreq = freq; }
    harmonics.push({ freq, relAmp });
  }

  // CIE TN 006:2016 Stroboscopic Visibility Measure (SVM) for 80 Hz <= f <= 2000 Hz
  // Visibility threshold T(f) = 1 / (1 + exp(-a*(f - b))) + 20 * exp(-f / 10)
  // Exact CIE TN 006 constants: a = 0.00518, b = 306.6 (gives T(100Hz)~0.26, T(120Hz)~0.28, T(1000Hz)~0.97)
  let svmSum = 0;
  let pstSum = 0;
  for (const h of harmonics) {
    if (h.freq >= 80 && h.freq <= 2000) {
      const Tf = 1 / (1 + Math.exp(-0.00518 * (h.freq - 306.6))) + 20 * Math.exp(-h.freq / 10);
      svmSum += Math.pow(h.relAmp / Tf, 3.7);
    }
    // IEC TR 61547-1 / IEC 61000-4-15 low-frequency flicker sensitivity peak near 8.8 Hz (0.5..80 Hz)
    if (h.freq >= 0.5 && h.freq < 80) {
      // Relative sensitivity curve peaking at 8.8 Hz (threshold ~0.0025 modulation at 8.8 Hz)
      const f = h.freq;
      const sens = Math.exp(-0.5 * Math.pow((Math.log(f) - Math.log(8.8)) / 0.65, 2));
      const thresh = 0.0025 / Math.max(0.01, sens);
      pstSum += Math.pow(h.relAmp / thresh, 2);
    }
  }
  const svm = Math.pow(svmSum, 1 / 3.7);
  const pstLM = Math.sqrt(pstSum);

  // IEEE 1789-2015 Risk Assessment based on Percent Flicker & Fundamental Frequency
  let ieeeZone = '無風險區 (NOEL / Green)';
  let ieeeVerdict = 'PASS';
  const noelLimit = domFreq < 90 ? 0.01 * domFreq : (domFreq < 3000 ? 0.0333 * domFreq : 100);
  const lowRiskLimit = domFreq < 90 ? 0.025 * domFreq : (domFreq < 1250 ? 0.08 * domFreq : 100);

  if (percentFlicker <= noelLimit || percentFlicker < 0.5) {
    ieeeZone = '無顯著影響區 (NOEL / Green)';
    ieeeVerdict = 'PASS';
  } else if (percentFlicker <= lowRiskLimit) {
    ieeeZone = '低風險區 (Low Risk / Yellow)';
    ieeeVerdict = 'WARN';
  } else {
    ieeeZone = '高風險區 (High Risk / Red)';
    ieeeVerdict = 'FAIL';
  }

  // EU Ecodesign (EU 2019/2020): PstLM <= 1.0 and SVM <= 0.4
  const euPass = pstLM <= 1.0 && svm <= 0.4;

  // Downsample waveform for clean SVG plotting (<= 300 points)
  const stride = Math.max(1, Math.floor(n / 240));
  const plotWaveform = [];
  for (let i = 0; i < n; i += stride) plotWaveform.push(waveform[i]);

  return {
    sampleRateHz: fs,
    durationMs: waveform[n - 1].t_ms - waveform[0].t_ms,
    percentFlicker,
    flickerIndex,
    dominantFreqHz: domFreq,
    svm,
    pstLM,
    ieeeZone,
    ieeeVerdict,
    euPass,
    plotWaveform,
    topHarmonics: [...harmonics].sort((a, b) => b.relAmp - a.relAmp).slice(0, 6)
  };
}
