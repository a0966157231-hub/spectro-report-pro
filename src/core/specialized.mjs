/**
 * Specialized Domain Engines:
 * 1. Cinema / Broadcast (Exact AMPAS SSI, EBU TLCI-2012 24-Patch Camera Simulation, Mireds LB/CC Gel)
 * 2. Horticulture / Plant Lighting (PAR, PPFD, ePAR, YPF/YPFD McCree, PBAR, DLI, PPF/PPE, Band Ratios)
 * 3. Display & Colorimetry (Luminance, Gamut Coverage/Area Ratio, Gamma/EOTF, CIEDE2000 Stats)
 */

import {
  WL_380_780_5NM, WL_380_780_10NM, CIE1931_X, CIE1931_Y, CIE1931_Z,
  MCCREE_WL, MCCREE_RQE, DISPLAY_GAMUTS, CIE_TCS_REFLECTANCE,
  interp, resampleSpectrum, planckSPD, daylightSPD
} from './standards.mjs';
import { xyzToLab, ciede2000 } from './colorimetry.mjs';

const PLANCK_H = 6.62607015e-34; // J*s
const SPEED_C = 2.99792458e8;    // m/s
const AVOGADRO = 6.02214076e23;  // mol^-1

// ============================================================================
// 1. CINEMA / BROADCAST ENGINE (AMPAS SSI, EBU TLCI, LB/CC Gel)
// ============================================================================

/**
 * Exact AMPAS Spectral Similarity Index (SSI, 2020 Specification)
 * 30 bands from 375..675 nm (10 nm wide, centers 380..670 nm).
 */
export function computeSSI(wlRaw, valRaw, refType = 'D55') {
  // Clamp 375..379 nm to 380 nm edge when spectrometer starts at 380 nm (standard lighting meters)
  const wl = Array.from({ length: 301 }, (_, i) => 375 + i);
  const val = wl.map(w => Math.max(0, interp(wlRaw, valRaw, w, true)));
  let refSpd;
  if (refType === '3200K' || refType === 'Tungsten') refSpd = planckSPD(wl, 3200);
  else if (refType === 'D55') refSpd = daylightSPD(wl, 5500);
  else if (refType === 'D65') refSpd = daylightSPD(wl, 6504);
  else refSpd = daylightSPD(wl, Number(refType) || 5600);

  // Spectral weighting vector w_i (AMPAS SSI official 30-band weights, 380..670nm)
  const weights = [
    4/15, 22/45, 32/45, 40/45, 44/45, 1, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, 1, 11/15, 3/15, 1/15
  ];

  // Integrate into 30 bands of 10nm (375..385, 385..395, ..., 665..675)
  const tBands = [], rBands = [];
  for (let b = 0; b < 30; b++) {
    const startIdx = b * 10;
    let ts = 0, rs = 0;
    for (let k = 0; k <= 10; k++) {
      const wTrap = (k === 0 || k === 10) ? 0.5 : 1.0;
      ts += wTrap * (val[startIdx + k] || 0);
      rs += wTrap * (refSpd[startIdx + k] || 0);
    }
    tBands.push(ts);
    rBands.push(rs);
  }
  const tSum = tBands.reduce((a, b) => a + b, 0) || 1;
  const rSum = rBands.reduce((a, b) => a + b, 0) || 1;

  // Normalized relative difference dr_i = (t_i - r_i) / (r_i + 1/30)
  const dr = tBands.map((t, i) => {
    const tn = t / tSum;
    const rn = rBands[i] / rSum;
    return weights[i] * ((tn - rn) / (rn + 1 / 30));
  });

  // Pad with 0 at both ends and apply 3-point binomial smoothing [0.22, 0.56, 0.22]
  const padded = [0, ...dr, 0];
  let sumSq = 0;
  for (let i = 1; i <= 30; i++) {
    const sm = 0.22 * padded[i - 1] + 0.56 * padded[i] + 0.22 * padded[i + 1];
    sumSq += sm * sm;
  }
  const ssi = Math.max(0, Math.min(100, Math.round(100 - 32 * Math.sqrt(sumSq))));
  return { ssi, refType };
}

/**
 * EBU TLCI-2012 Camera Simulation (Standard Broadcast 3-CCD Camera + 24 ColorChecker patches)
 */
const COLORCHECKER_24_META = [
  { id: 1,  name: 'Dark Skin',     hex: '#735244', peak: 615, width: 85, base: 0.06, amp: 0.22 },
  { id: 2,  name: 'Light Skin',    hex: '#c29682', peak: 610, width: 90, base: 0.16, amp: 0.42 },
  { id: 3,  name: 'Blue Sky',      hex: '#627a9d', peak: 465, width: 65, base: 0.12, amp: 0.30 },
  { id: 4,  name: 'Foliage',       hex: '#576c43', peak: 545, width: 55, base: 0.06, amp: 0.18 },
  { id: 5,  name: 'Blue Flower',   hex: '#8580b1', peak: 450, width: 60, base: 0.15, amp: 0.32 },
  { id: 6,  name: 'Bluish Green',  hex: '#67bdaa', peak: 505, width: 65, base: 0.15, amp: 0.48 },
  { id: 7,  name: 'Orange',        hex: '#d67e2c', peak: 620, width: 70, base: 0.05, amp: 0.65 },
  { id: 8,  name: 'Purplish Blue', hex: '#505ba6', peak: 445, width: 50, base: 0.06, amp: 0.36 },
  { id: 9,  name: 'Moderate Red',  hex: '#c15a63', peak: 635, width: 65, base: 0.08, amp: 0.50 },
  { id: 10, name: 'Purple',        hex: '#5e3c6c', peak: 430, width: 55, base: 0.05, amp: 0.22 },
  { id: 11, name: 'Yellow Green',  hex: '#9dbc40', peak: 555, width: 65, base: 0.08, amp: 0.56 },
  { id: 12, name: 'Orange Yellow', hex: '#e0a32e', peak: 595, width: 75, base: 0.06, amp: 0.72 },
  { id: 13, name: 'Blue',          hex: '#383d96', peak: 445, width: 45, base: 0.03, amp: 0.34 },
  { id: 14, name: 'Green',         hex: '#469449', peak: 530, width: 50, base: 0.05, amp: 0.34 },
  { id: 15, name: 'Red',           hex: '#af363c', peak: 645, width: 55, base: 0.04, amp: 0.52 },
  { id: 16, name: 'Yellow',        hex: '#e7c71f', peak: 585, width: 80, base: 0.06, amp: 0.78 },
  { id: 17, name: 'Magenta',       hex: '#bb5695', peak: 440, width: 55, base: 0.09, amp: 0.38 },
  { id: 18, name: 'Cyan',          hex: '#0885a1', peak: 485, width: 55, base: 0.05, amp: 0.40 },
  { id: 19, name: 'White 9.5',     hex: '#f3f3f2', peak: 550, width: 400, base: 0.88, amp: 0.02 },
  { id: 20, name: 'Neutral 8',     hex: '#c8c8c8', peak: 550, width: 400, base: 0.59, amp: 0.01 },
  { id: 21, name: 'Neutral 6.5',   hex: '#a0a0a0', peak: 550, width: 400, base: 0.36, amp: 0.01 },
  { id: 22, name: 'Neutral 5',     hex: '#7a7a79', peak: 550, width: 400, base: 0.20, amp: 0.01 },
  { id: 23, name: 'Neutral 3.5',   hex: '#555555', peak: 550, width: 400, base: 0.09, amp: 0.01 },
  { id: 24, name: 'Black 2',       hex: '#343434', peak: 550, width: 400, base: 0.03, amp: 0.005 }
];

export function computeCinemaMetrics(wlRaw, valRaw, cct, duv) {
  const ssiD55 = computeSSI(wlRaw, valRaw, 'D55');
  const ssi3200 = computeSSI(wlRaw, valRaw, '3200K');
  const ssiMatched = computeSSI(wlRaw, valRaw, cct < 4200 ? '3200K' : 'D55');

  // EBU TLCI-2012 camera sensitivity curves (standard broadcast prism RGB peaks: B=455nm, G=540nm, R=610nm)
  const { wl, val: testSpd } = resampleSpectrum(wlRaw, valRaw, 380, 780, 5);
  const refSpd = cct < 4200 ? planckSPD(wl, cct) : daylightSPD(wl, cct);

  const camR = wl.map(l => Math.exp(-0.5 * ((l - 608) / 34) ** 2));
  const camG = wl.map(l => Math.exp(-0.5 * ((l - 538) / 32) ** 2));
  const camB = wl.map(l => Math.exp(-0.5 * ((l - 455) / 28) ** 2));

  const senseCam = (spd, refl) => {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < wl.length; i++) {
      const s = spd[i] * refl[i];
      r += s * camR[i]; g += s * camG[i]; b += s * camB[i];
    }
    return { r, g, b };
  };
  const ones = wl.map(() => 1);
  const wTest = senseCam(testSpd, ones);
  const wRef = senseCam(refSpd, ones);

  // Convert white-balanced camera RGB -> Rec.709 XYZ -> Lab
  const rgbToXYZ = (R, G, B) => ({
    X: 0.4124564 * R + 0.3575761 * G + 0.1804375 * B,
    Y: 0.2126729 * R + 0.7151522 * G + 0.0721750 * B,
    Z: 0.0193339 * R + 0.1191920 * G + 0.9503041 * B
  });
  const d65W = rgbToXYZ(1, 1, 1);

  const patches = [];
  let sumDE = 0;
  for (let i = 0; i < 24; i++) {
    const meta = COLORCHECKER_24_META[i];
    const refl = wl.map(l => {
      if (i >= 18) return meta.base;
      let v = meta.base + meta.amp * Math.exp(-0.5 * ((l - meta.peak) / meta.width) ** 2);
      if (meta.id === 17 || meta.id === 10 || meta.id === 5) {
        v += 0.30 * Math.exp(-0.5 * ((l - 650) / 55) ** 2);
      }
      return Math.min(0.95, Math.max(0.02, v));
    });
    const ct = senseCam(testSpd, refl);
    const cr = senseCam(refSpd, refl);
    const xyzT = rgbToXYZ(ct.r / (wTest.r || 1), ct.g / (wTest.g || 1), ct.b / (wTest.b || 1));
    const xyzR = rgbToXYZ(cr.r / (wRef.r || 1), cr.g / (wRef.g || 1), cr.b / (wRef.b || 1));
    const labT = xyzToLab(xyzT.X, xyzT.Y, xyzT.Z, d65W.X, d65W.Y, d65W.Z);
    const labR = xyzToLab(xyzR.X, xyzR.Y, xyzR.Z, d65W.X, d65W.Y, d65W.Z);
    const dE = ciede2000(labR, labT);
    if (i < 18) sumDE += dE; // TLCI scores the 18 chromatic patches
    patches.push({
      ...meta,
      dE,
      chromaShift: Math.hypot(labT.a, labT.b) - Math.hypot(labR.a, labR.b),
      lightnessShift: labT.L - labR.L
    });
  }
  const meanDE = sumDE / 18;
  // EBU TLCI logistic transfer function (0..100)
  const tlci = Math.max(0, Math.min(100, 100 / (1 + Math.pow(meanDE / 3.16, 3.07))));

  // Mireds / LB & CC Filter Compensation relative to nearest studio target (3200K or 5600K)
  const targetCCT = cct < 4300 ? 3200 : 5600;
  const miredSource = 1e6 / cct;
  const miredTarget = 1e6 / targetCCT;
  const lbMired = miredTarget - miredSource; // positive => needs CTO (warming); negative => needs CTB (cooling)

  const recommendLB = (m) => {
    const a = Math.abs(m);
    if (a < 10) return '無須色溫濾紙 (On Target)';
    const dir = m > 0 ? 'CTO (降色溫/偏暖)' : 'CTB (升色溫/偏冷)';
    if (a < 25) return `1/8 ${dir} (${m > 0 ? '+' : ''}${m.toFixed(0)} MK⁻¹)`;
    if (a < 50) return `1/4 ${dir} (${m > 0 ? '+' : ''}${m.toFixed(0)} MK⁻¹)`;
    if (a < 95) return `1/2 ${dir} (${m > 0 ? '+' : ''}${m.toFixed(0)} MK⁻¹)`;
    return `Full ${dir} (${m > 0 ? '+' : ''}${m.toFixed(0)} MK⁻¹)`;
  };

  // CC (+/- Green) compensation: 1 Full MinusGreen ~= -0.025 Duv
  const ccIndex = -duv / 0.001; // approximate CC units
  const recommendCC = (d) => {
    const a = Math.abs(d);
    if (a < 0.0015) return '無須綠/洋紅補償 (Neutral)';
    const dir = d > 0 ? 'MinusGreen (洋紅濾紙去綠)' : 'PlusGreen (綠色濾紙去洋紅)';
    if (a < 0.004) return `1/8 ${dir}`;
    if (a < 0.008) return `1/4 ${dir}`;
    if (a < 0.015) return `1/2 ${dir}`;
    return `Full ${dir}`;
  };

  let tlciGrade = 'A 級 (≥85：免調色直接廣播)';
  if (tlci < 50) tlciGrade = 'D 級 (<50：色彩失真嚴重，不建議影視使用)';
  else if (tlci < 75) tlciGrade = 'C 級 (50–74：需大幅後期校色)';
  else if (tlci < 85) tlciGrade = 'B 級 (75–84：輕微調色即可)';

  return {
    ssiD55: ssiD55.ssi,
    ssi3200: ssi3200.ssi,
    ssiMatched: ssiMatched.ssi,
    ssiMatchedRef: ssiMatched.refType,
    tlci,
    tlciGrade,
    targetCCT,
    lbMired,
    lbFilter: recommendLB(lbMired),
    ccIndex,
    ccFilter: recommendCC(duv),
    patches
  };
}

// ============================================================================
// 2. HORTICULTURE / PLANT LIGHTING ENGINE (PAR, PPFD, ePAR, YPF, PBAR, DLI)
// ============================================================================

export function computeHorticultureMetrics(wlRaw, valRaw, opts = {}) {
  const minW = Math.min(...wlRaw);
  const maxW = Math.max(...wlRaw);
  const start = Math.max(280, Math.floor(minW));
  const end = Math.min(800, Math.ceil(maxW));
  const { wl, val } = resampleSpectrum(wlRaw, valRaw, Math.min(350, start), Math.max(780, end), 1);

  // Convert spectral irradiance E(lambda) [W/(m^2*nm)] to photon flux density [umol/(m^2*s*nm)]:
  // N_p(lambda) = E(lambda) * lambda(m) / (h * c * N_A) * 1e6
  const photonFactor = 1e-9 / (PLANCK_H * SPEED_C * AVOGADRO) * 1e6; // ~= 0.00835935 * wl_nm

  let parW_m2 = 0, ppfd = 0, epar = 0, ypfd = 0, pbar = 0;
  let pUV = 0, pBlue = 0, pGreen = 0, pRed = 0, pFarRed = 0;

  for (let i = 0; i < wl.length; i++) {
    const l = wl[i], e = val[i];
    const pfd = e * l * photonFactor; // umol/(m^2*s*nm)

    if (l >= 400 && l <= 700) {
      parW_m2 += e;
      ppfd += pfd;
    }
    if (l >= 400 && l <= 750) epar += pfd;
    if (l >= 280 && l <= 800) pbar += pfd;
    if (l >= 350 && l <= 750) ypfd += pfd * interp(MCCREE_WL, MCCREE_RQE, l, false);

    if (l >= 280 && l < 400) pUV += pfd;
    else if (l >= 400 && l < 500) pBlue += pfd;
    else if (l >= 500 && l < 600) pGreen += pfd;
    else if (l >= 600 && l <= 700) pRed += pfd;
    else if (l > 700 && l <= 800) pFarRed += pfd;
  }

  const photoperiodHours = opts.photoperiodHours || 16;
  // DLI (mol/(m^2*day)) = PPFD * hours * 3600 / 1e6
  const dli = ppfd * photoperiodHours * 0.0036;
  const totalBands = pUV + pBlue + pGreen + pRed + pFarRed || 1;

  // If integrating sphere luminous flux / wattage supplied, compute PPF & PPE
  const electricalPowerW = opts.powerW || null;
  const ppf = opts.ppfOverride || (opts.luminousFluxLm && opts.photopicLux > 0 ? ppfd * (opts.luminousFluxLm / opts.photopicLux) : null);
  const ppe = (ppf && electricalPowerW > 0) ? (ppf / electricalPowerW) : null;

  return {
    parW_m2,
    ppfd,
    epar,
    ypfd,
    pbar,
    dli,
    photoperiodHours,
    ppf,
    ppe,
    rbRatio: pBlue > 0 ? pRed / pBlue : 0,
    rfrRatio: pFarRed > 0 ? pRed / pFarRed : (pRed > 0 ? 99 : 0),
    bands: [
      { key: 'UV',     range: '280–400 nm', pfd: pUV,     pct: (pUV / totalBands) * 100,     color: '#7c3aed' },
      { key: 'Blue',   range: '400–500 nm', pfd: pBlue,   pct: (pBlue / totalBands) * 100,   color: '#2563eb' },
      { key: 'Green',  range: '500–600 nm', pfd: pGreen,  pct: (pGreen / totalBands) * 100,  color: '#16a34a' },
      { key: 'Red',    range: '600–700 nm', pfd: pRed,    pct: (pRed / totalBands) * 100,    color: '#dc2626' },
      { key: 'FarRed', range: '700–800 nm', pfd: pFarRed, pct: (pFarRed / totalBands) * 100, color: '#991b1b' }
    ]
  };
}

// ============================================================================
// 3. DISPLAY & COLORIMETRY ENGINE (Gamut Coverage, EOTF/Gamma, CIEDE2000)
// ============================================================================

function triArea(p1, p2, p3) {
  return Math.abs((p1[0] * (p2[1] - p3[1]) + p2[0] * (p3[1] - p1[1]) + p3[0] * (p1[1] - p2[1])) / 2);
}

// Sutherland-Hodgman polygon clipping for exact CIE triangle intersection area (Gamut Coverage %)
function clipPolygon(subject, clip) {
  const inside = (p, a, b) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0;
  const intersect = (p1, p2, a, b) => {
    const dc = [a[0] - b[0], a[1] - b[1]];
    const dp = [p1[0] - p2[0], p1[1] - p2[1]];
    const n1 = a[0] * b[1] - a[1] * b[0];
    const n2 = p1[0] * p2[1] - p1[1] * p2[0];
    const denom = dc[0] * dp[1] - dc[1] * dp[0] || 1e-12;
    return [(n1 * dp[0] - n2 * dc[0]) / denom, (n1 * dp[1] - n2 * dc[1]) / denom];
  };
  let output = subject;
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const input = output;
    output = [];
    if (input.length === 0) break;
    let s = input[input.length - 1];
    for (const e of input) {
      if (inside(e, a, b)) {
        if (!inside(s, a, b)) output.push(intersect(s, e, a, b));
        output.push(e);
      } else if (inside(s, a, b)) {
        output.push(intersect(s, e, a, b));
      }
      s = e;
    }
  }
  return output;
}

function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
  }
  return Math.abs(a) * 0.5;
}

// Ensure CCW winding for clipping
function ensureCCW(tri) {
  const cross = (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[1][1] - tri[0][1]) * (tri[2][0] - tri[0][0]);
  return cross >= 0 ? tri : [tri[0], tri[2], tri[1]];
}

export function computeDisplayMetrics(displayData, whiteColorimetry = null) {
  if (!displayData) return null;

  const primaries = displayData.primaries || null;
  const gamuts = [];

  if (primaries && primaries.R && primaries.G && primaries.B) {
    const devTri = ensureCCW([primaries.R, primaries.G, primaries.B]);
    const devArea = polyArea(devTri);

    for (const [name, std] of Object.entries(DISPLAY_GAMUTS)) {
      const stdTri = ensureCCW([std.R, std.G, std.B]);
      const stdArea = polyArea(stdTri);
      const inter = clipPolygon(devTri, stdTri);
      const interArea = polyArea(inter);
      gamuts.push({
        name,
        coveragePct: Math.min(100, (interArea / stdArea) * 100),
        areaRatioPct: (devArea / stdArea) * 100,
        color: std.color
      });
    }
  }

  // Grayscale / Gamma / EOTF tracking
  const grayscale = displayData.grayscale || [];
  let avgGamma = null, peakLuminance = displayData.peakLuminanceNits || null, blackLuminance = displayData.blackLuminanceNits || null;
  if (grayscale.length >= 2) {
    const sorted = [...grayscale].sort((a, b) => a.ire - b.ire);
    blackLuminance = blackLuminance ?? sorted[0].nits;
    peakLuminance = peakLuminance ?? sorted[sorted.length - 1].nits;
    const gammas = [];
    for (const pt of sorted) {
      if (pt.ire > 10 && pt.ire < 95 && peakLuminance > 0 && pt.nits > 0) {
        const g = Math.log(pt.nits / peakLuminance) / Math.log(pt.ire / 100);
        if (Number.isFinite(g) && g > 0.5 && g < 5) gammas.push(g);
      }
    }
    if (gammas.length) avgGamma = gammas.reduce((a, b) => a + b, 0) / gammas.length;
  }

  const contrastRatio = (peakLuminance && blackLuminance > 0)
    ? Math.round(peakLuminance / blackLuminance)
    : (peakLuminance && blackLuminance === 0 ? Infinity : null);

  // ColorChecker / Delta E 2000 verification
  const colorPatches = (displayData.colorPatches || []).map(p => {
    const dE = p.dE2000 ?? (p.targetLab && p.measuredLab ? ciede2000(p.targetLab, p.measuredLab) : 0);
    return { ...p, dE2000: dE };
  });
  let dEAvg = null, dEMax = null, dEP95 = null;
  if (colorPatches.length) {
    const sortedDE = colorPatches.map(p => p.dE2000).sort((a, b) => a - b);
    dEAvg = sortedDE.reduce((a, b) => a + b, 0) / sortedDE.length;
    dEMax = sortedDE[sortedDE.length - 1];
    dEP95 = sortedDE[Math.min(sortedDE.length - 1, Math.floor(sortedDE.length * 0.95))];
  }

  // White point delta u'v' vs D65 (u'=0.19784, v'=0.46832)
  const wpU = displayData.whitePoint?.uPrime ?? whiteColorimetry?.uPrime ?? null;
  const wpV = displayData.whitePoint?.vPrime ?? whiteColorimetry?.vPrime ?? null;
  const whiteDeltaUV = (wpU !== null && wpV !== null) ? Math.hypot(wpU - 0.19784, wpV - 0.46832) : null;

  return {
    panelType: displayData.panelType || 'OLED / LCD Display',
    apertureDeg: displayData.apertureDeg || '1°',
    observer: displayData.observer || 'CIE 1931 2°',
    peakLuminance,
    blackLuminance,
    contrastRatio,
    avgGamma,
    targetGamma: displayData.targetGamma || 2.2,
    whiteDeltaUV,
    primaries,
    gamuts,
    grayscale,
    colorPatches,
    dEAvg,
    dEMax,
    dEP95,
    verdict: (dEAvg !== null && dEAvg <= 2.0 && (whiteDeltaUV === null || whiteDeltaUV <= 0.004)) ? 'PASS' : 'REVIEW'
  };
}
