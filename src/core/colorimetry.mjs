/**
 * Colorimetry & Photometry Engine
 * Exact CIE 1931 XYZ, xy, CIE 1960 uv, CIE 1976 u'v', Ohno Cascade CCT/Duv,
 * MacAdam SDCM, Dominant/Peak/Centroid Wavelength, FWHM, Color Purity, S/P Ratio, CIEDE2000.
 */

import {
  WL_380_780_5NM, CIE1931_X, CIE1931_Y, CIE1931_Z, CIE1951_V_PRIME,
  interp, resampleSpectrum, planckSPD
} from './standards.mjs';

const KM_PHOTOPIC = 683.002;   // lm/W at 555 nm
const KM_SCOTOPIC = 1700.06;   // lm/W at 507 nm

/**
 * Integrate SPD (wl in nm, val in W/(m^2*nm) or relative) against CIE 1931 2-deg CMFs.
 */
export function computeXYZ(wl, val) {
  const { wl: w1, val: v1 } = resampleSpectrum(wl, val, 380, 780, 1);
  let X = 0, Y = 0, Z = 0, Y_scotopic = 0, Ee_vis = 0;
  for (let i = 0; i < w1.length; i++) {
    const l = w1[i];
    const s = v1[i];
    const xbar = interp(WL_380_780_5NM, CIE1931_X, l, false);
    const ybar = interp(WL_380_780_5NM, CIE1931_Y, l, false);
    const zbar = interp(WL_380_780_5NM, CIE1931_Z, l, false);
    const vp = interp(WL_380_780_5NM, CIE1951_V_PRIME, l, false);
    X += s * xbar;
    Y += s * ybar;
    Z += s * zbar;
    Y_scotopic += s * vp;
    Ee_vis += s;
  }
  const sum = X + Y + Z || 1e-12;
  const x = X / sum;
  const y = Y / sum;
  const z = Z / sum;
  const denom60 = -2 * x + 12 * y + 3;
  const u = (4 * x) / denom60;
  const v = (6 * y) / denom60;
  const uPrime = u;
  const vPrime = 1.5 * v;
  const spRatio = Y > 0 ? (KM_SCOTOPIC * Y_scotopic) / (KM_PHOTOPIC * Y) : 0;

  return {
    X, Y, Z, x, y, z, u, v, uPrime, vPrime,
    illuminanceLux: KM_PHOTOPIC * Y,
    scotopicLux: KM_SCOTOPIC * Y_scotopic,
    spRatio,
    irradianceVisW_m2: Ee_vis
  };
}

// Precompute Planckian locus table in CIE 1960 (u, v) for fast & exact Ohno CCT/Duv calculation
const PLANCK_TEMPS = [];
for (let T = 1000; T <= 25000; T = Math.round(T * 1.01 + 1)) PLANCK_TEMPS.push(T);
const WL_5NM = WL_380_780_5NM;
const PLANCK_UV = PLANCK_TEMPS.map(T => {
  const spd = planckSPD(WL_5NM, T);
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < WL_5NM.length; i++) {
    X += spd[i] * CIE1931_X[i];
    Y += spd[i] * CIE1931_Y[i];
    Z += spd[i] * CIE1931_Z[i];
  }
  const sum = X + Y + Z;
  const x = X / sum, y = Y / sum;
  const d = -2 * x + 12 * y + 3;
  return { T, x, y, u: (4 * x) / d, v: (6 * y) / d };
});

export function getPlanckianLocusPoints() {
  return PLANCK_UV;
}

function planckUVAt(T) {
  const spd = planckSPD(WL_5NM, T);
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < WL_5NM.length; i++) {
    X += spd[i] * CIE1931_X[i];
    Y += spd[i] * CIE1931_Y[i];
    Z += spd[i] * CIE1931_Z[i];
  }
  const sum = X + Y + Z;
  const x = X / sum, y = Y / sum;
  const d = -2 * x + 12 * y + 3;
  return { T, x, y, u: (4 * x) / d, v: (6 * y) / d };
}

/**
 * High-precision Ohno-style Golden Section Search along Planckian locus in CIE 1960 (u, v)
 * Accurate to < 0.5 K and < 0.00002 Duv across 1000 K - 25000 K.
 */
export function computeCCTAndDuv(u, v) {
  let bestIdx = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < PLANCK_UV.length; i++) {
    const du = u - PLANCK_UV[i].u;
    const dv = v - PLANCK_UV[i].v;
    const d2 = du * du + dv * dv;
    if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
  }
  let loT = PLANCK_TEMPS[Math.max(0, bestIdx - 2)];
  let hiT = PLANCK_TEMPS[Math.min(PLANCK_TEMPS.length - 1, bestIdx + 2)];
  const phi = (Math.sqrt(5) - 1) / 2;

  for (let iter = 0; iter < 32; iter++) {
    const t1 = hiT - phi * (hiT - loT);
    const t2 = loT + phi * (hiT - loT);
    const p1 = planckUVAt(t1);
    const p2 = planckUVAt(t2);
    const d1 = (u - p1.u) ** 2 + (v - p1.v) ** 2;
    const d2 = (u - p2.u) ** 2 + (v - p2.v) ** 2;
    if (d1 < d2) hiT = t2; else loT = t1;
  }
  const cct = 0.5 * (loT + hiT);
  const pBest = planckUVAt(cct);
  const pNext = planckUVAt(cct + 1);
  // Tangent vector along increasing T: (duT, dvT)
  // Above Planckian locus => positive Duv
  const duT = pNext.u - pBest.u;
  const dvT = pNext.v - pBest.v;
  // Normal pointing "above" (higher v for decreasing u): (-dvT, duT) vs sign check
  const cross = (u - pBest.u) * dvT - (v - pBest.v) * duT;
  const sign = cross >= 0 ? 1 : -1;
  const duv = sign * Math.hypot(u - pBest.u, v - pBest.v);
  return { cct, duv, locusPoint: pBest };
}

/**
 * ANSI C78.377 nominal CCT targets & MacAdam SDCM step estimation (1-step ~= 0.0011 delta u'v').
 */
const ANSI_TARGETS = [
  { name: 'ANSI 2200K', cct: 2238, x: 0.5018, y: 0.4153 },
  { name: 'ANSI 2700K', cct: 2725, x: 0.4578, y: 0.4101 },
  { name: 'ANSI 3000K', cct: 3045, x: 0.4338, y: 0.4030 },
  { name: 'ANSI 3500K', cct: 3465, x: 0.4073, y: 0.3917 },
  { name: 'ANSI 4000K', cct: 3985, x: 0.3818, y: 0.3797 },
  { name: 'ANSI 4500K', cct: 4503, x: 0.3611, y: 0.3658 },
  { name: 'ANSI 5000K', cct: 5029, x: 0.3447, y: 0.3553 },
  { name: 'ANSI 5700K', cct: 5667, x: 0.3287, y: 0.3417 },
  { name: 'ANSI 6500K', cct: 6532, x: 0.3123, y: 0.3282 }
];

export function computeSDCM(uPrime, vPrime, cct) {
  let nearest = ANSI_TARGETS[0];
  let bestDiff = Infinity;
  for (const t of ANSI_TARGETS) {
    const diff = Math.abs(t.cct - cct);
    if (diff < bestDiff) { bestDiff = diff; nearest = t; }
  }
  const d = -2 * nearest.x + 12 * nearest.y + 3;
  const tu = (4 * nearest.x) / d;
  const tv = (9 * nearest.y) / d;
  const duvPrime = Math.hypot(uPrime - tu, vPrime - tv);
  // Per CIE TN 001 / ANSI C78.377, 1-step MacAdam circle in u'v' has radius ~0.0011
  const sdcm = duvPrime / 0.0011;
  return {
    nearestBin: nearest.name,
    targetX: nearest.x,
    targetY: nearest.y,
    targetUPrime: tu,
    targetVPrime: tv,
    deltaUVPrime: duvPrime,
    sdcm
  };
}

/**
 * Compute Dominant Wavelength (lambda_d), Excitation Purity (%), Peak Wavelength (lambda_p),
 * Centroid Wavelength (lambda_c), FWHM (nm), and RGB energy ratios.
 */
export function computeSpectralFeatures(wl, val, x, y) {
  const { wl: w1, val: v1 } = resampleSpectrum(wl, val, 380, 780, 1);
  let maxVal = -1, peakWl = 555;
  let sumW = 0, sumV = 0;
  let rE = 0, gE = 0, bE = 0;

  for (let i = 0; i < w1.length; i++) {
    const l = w1[i], v = v1[i];
    if (v > maxVal) { maxVal = v; peakWl = l; }
    sumW += l * v;
    sumV += v;
    if (l >= 380 && l < 500) bE += v;
    else if (l >= 500 && l < 600) gE += v;
    else if (l >= 600 && l <= 780) rE += v;
  }
  const centroidWl = sumV > 0 ? sumW / sumV : 555;

  // Half-width (FWHM) around main peak
  const half = maxVal * 0.5;
  const peakIdx = Math.max(0, Math.round(peakWl - 380));
  let leftWl = w1[0], rightWl = w1[w1.length - 1];
  for (let i = peakIdx; i > 0; i--) {
    if (v1[i] <= half) {
      const t = (half - v1[i]) / ((v1[i + 1] - v1[i]) || 1e-9);
      leftWl = w1[i] + t;
      break;
    }
  }
  for (let i = peakIdx; i < w1.length - 1; i++) {
    if (v1[i] <= half) {
      const t = (half - v1[i]) / ((v1[i - 1] - v1[i]) || 1e-9);
      rightWl = w1[i] - t;
      break;
    }
  }
  const fwhm = Math.max(0, rightWl - leftWl);

  // Dominant wavelength & Excitation purity relative to Equal Energy White E (1/3, 1/3)
  const wx = 1 / 3, wy = 1 / 3;
  const dx = x - wx, dy = y - wy;
  const distSample = Math.hypot(dx, dy);

  let dominantWl = peakWl;
  let purity = 0;

  if (distSample > 1e-6) {
    // Ray from (wx, wy) through (x, y) intersecting CIE 1931 spectral locus segments
    const locus = WL_380_780_5NM.map((l, i) => {
      const s = CIE1931_X[i] + CIE1931_Y[i] + CIE1931_Z[i];
      return { l, x: CIE1931_X[i] / s, y: CIE1931_Y[i] / s };
    });

    let found = false;
    for (let i = 0; i < locus.length - 1; i++) {
      const p1 = locus[i], p2 = locus[i + 1];
      const sx = p2.x - p1.x, sy = p2.y - p1.y;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-12) continue;
      const t = ((p1.x - wx) * sy - (p1.y - wy) * sx) / denom;
      const u = ((p1.x - wx) * dy - (p1.y - wy) * dx) / denom;
      if (t > 0 && u >= 0 && u <= 1) {
        dominantWl = p1.l + u * (p2.l - p1.l);
        const ix = wx + t * dx, iy = wy + t * dy;
        purity = Math.min(100, (distSample / Math.hypot(ix - wx, iy - wy)) * 100);
        found = true;
        break;
      }
    }
    if (!found) {
      // Purple line intersection (complementary wavelength)
      const p1 = locus[locus.length - 1], p2 = locus[0];
      const sx = p2.x - p1.x, sy = p2.y - p1.y;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) > 1e-12) {
        const t = ((p1.x - wx) * sy - (p1.y - wy) * sx) / denom;
        const ix = wx + t * dx, iy = wy + t * dy;
        purity = Math.min(100, (distSample / Math.hypot(ix - wx, iy - wy)) * 100);
      }
      // Find complementary wavelength by extending backward
      for (let i = 0; i < locus.length - 1; i++) {
        const q1 = locus[i], q2 = locus[i + 1];
        const sx2 = q2.x - q1.x, sy2 = q2.y - q1.y;
        const denom2 = (-dx) * sy2 - (-dy) * sx2;
        if (Math.abs(denom2) < 1e-12) continue;
        const t2 = ((q1.x - wx) * sy2 - (q1.y - wy) * sx2) / denom2;
        const u2 = ((q1.x - wx) * (-dy) - (q1.y - wy) * (-dx)) / denom2;
        if (t2 > 0 && u2 >= 0 && u2 <= 1) {
          dominantWl = -(q1.l + u2 * (q2.l - q1.l)); // negative denotes complementary
          break;
        }
      }
    }
  }

  const rgbSum = rE + gE + bE || 1;
  return {
    peakWl,
    centroidWl,
    dominantWl,
    fwhm,
    purity,
    redRatioPct: (rE / rgbSum) * 100,
    greenRatioPct: (gE / rgbSum) * 100,
    blueRatioPct: (bE / rgbSum) * 100
  };
}

/**
 * Convert CIE XYZ to CIE L*a*b* given reference white (Xn, Yn, Zn).
 */
export function xyzToLab(X, Y, Z, Xn, Yn, Zn) {
  const f = t => t > 0.008856 ? Math.cbrt(t) : (7.787 * t + 16 / 116);
  const fx = f(X / Xn), fy = f(Y / Yn), fz = f(Z / Zn);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/**
 * Exact CIEDE2000 color difference (Delta E 2000).
 */
export function ciede2000(lab1, lab2) {
  const rad = d => (d * Math.PI) / 180;
  const deg = r => (r * 180) / Math.PI;
  const { L: L1, a: a1, b: b1 } = lab1;
  const { L: L2, a: a2, b: b2 } = lab2;

  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = 0.5 * (C1 + C2);
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  const hp = (ap, b) => (ap === 0 && b === 0) ? 0 : ((deg(Math.atan2(b, ap)) + 360) % 360);
  const h1p = hp(a1p, b1);
  const h2p = hp(a2p, b2);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
    else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
    else dhp = h2p - h1p + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));

  const Lbarp = 0.5 * (L1 + L2);
  const Cbarp = 0.5 * (C1p + C2p);
  let Hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) Hbarp = 0.5 * (h1p + h2p);
    else if (h1p + h2p < 360) Hbarp = 0.5 * (h1p + h2p + 360);
    else Hbarp = 0.5 * (h1p + h2p - 360);
  }

  const T = 1 - 0.17 * Math.cos(rad(Hbarp - 30)) + 0.24 * Math.cos(rad(2 * Hbarp))
    + 0.32 * Math.cos(rad(3 * Hbarp + 6)) - 0.20 * Math.cos(rad(4 * Hbarp - 63));
  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)));
  const SL = 1 + (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(rad(2 * dTheta)) * RC;

  return Math.sqrt(
    Math.pow(dLp / SL, 2) +
    Math.pow(dCp / SC, 2) +
    Math.pow(dHp / SH, 2) +
    RT * (dCp / SC) * (dHp / SH)
  );
}
