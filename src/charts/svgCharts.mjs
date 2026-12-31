/**
 * Pure Vector SVG Scientific Chart Generators
 * Produces crisp, print-ready SVG graphics for all 6 spectrometer domains.
 */

import {
  WL_380_780_5NM, CIE1931_X, CIE1931_Y, CIE1931_Z,
  CHL_WL, CHL_A, CHL_B, DISPLAY_GAMUTS, referenceSPD, wavelengthToRGB
} from '../core/standards.mjs';
import { getPlanckianLocusPoints } from '../core/colorimetry.mjs';
import { BILIRUBIN_WL, BILIRUBIN_ABS, HB_WL, HB_DEOXY, HB_OXY } from '../core/medical.mjs';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * 1. Spectral Power Distribution (SPD) Chart with Rainbow Gradient Fill + Optional Reference / Chlorophyll Overlay
 */
export function renderSPDChart(spdRaw, opts = {}) {
  const { width = 460, height = 230, refCCT = null, showChlorophyll = false, compareSpd = null, compareLabel = '基準光源', title = '相對光譜能量分佈 (SPD)' } = opts;
  const pad = { top: 24, right: 16, bottom: 32, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minW = Math.min(380, spdRaw.minWl);
  const maxW = Math.max(780, spdRaw.maxWl);
  const xMap = w => pad.left + ((w - minW) / (maxW - minW)) * plotW;
  const yMap = r => pad.top + (1 - Math.max(0, Math.min(1.05, r))) * plotH;

  // Build SVG linear gradient stops across visible spectrum
  const stops = [];
  for (let w = minW; w <= maxW; w += 20) {
    const pct = (((w - minW) / (maxW - minW)) * 100).toFixed(1);
    stops.push(`<stop offset="${pct}%" stop-color="${wavelengthToRGB(w)}" stop-opacity="0.72"/>`);
  }

  // Main SPD polyline & filled polygon
  const pts = spdRaw.wl.map((w, i) => `${xMap(w).toFixed(1)},${yMap(spdRaw.rel[i]).toFixed(1)}`);
  const areaPath = `M${xMap(spdRaw.wl[0]).toFixed(1)},${yMap(0).toFixed(1)} L${pts.join(' L')} L${xMap(spdRaw.wl[spdRaw.wl.length - 1]).toFixed(1)},${yMap(0).toFixed(1)} Z`;

  // Optional Reference Illuminant dashed overlay
  let refSvg = '';
  if (refCCT) {
    const refWl = [];
    for (let w = 380; w <= 780; w += 5) refWl.push(w);
    const refRaw = referenceSPD(refWl, refCCT, 'tm30');
    const rMax = Math.max(...refRaw) || 1;
    const refPts = refWl.map((w, i) => `${xMap(w).toFixed(1)},${yMap(refRaw[i] / rMax).toFixed(1)}`).join(' ');
    refSvg = `<polyline points="${refPts}" fill="none" stroke="#334155" stroke-width="1.3" stroke-dasharray="4,3" opacity="0.75"/>`;
  }

  // Optional Chlorophyll a & b overlays for horticulture
  let chlSvg = '';
  if (showChlorophyll) {
    const caPts = CHL_WL.map((w, i) => `${xMap(w).toFixed(1)},${yMap(CHL_A[i] * 0.92).toFixed(1)}`).join(' ');
    const cbPts = CHL_WL.map((w, i) => `${xMap(w).toFixed(1)},${yMap(CHL_B[i] * 0.92).toFixed(1)}`).join(' ');
    chlSvg = `
      <polyline points="${caPts}" fill="none" stroke="#15803d" stroke-width="1.5" stroke-dasharray="5,2"/>
      <polyline points="${cbPts}" fill="none" stroke="#0369a1" stroke-width="1.5" stroke-dasharray="2,2"/>
      <g transform="translate(${pad.left + plotW - 102}, ${pad.top + 6})" font-size="8.2">
        <rect x="-4" y="-6" width="102" height="15" rx="3" fill="#ffffff" fill-opacity="0.9" stroke="#e2e8f0" stroke-width="0.6"/>
        <line x1="0" y1="1.5" x2="13" y2="1.5" stroke="#15803d" stroke-width="1.6" stroke-dasharray="4,2"/>
        <text x="16" y="4.5" fill="#15803d" font-weight="700">Chl-a</text>
        <line x1="48" y1="1.5" x2="61" y2="1.5" stroke="#0369a1" stroke-width="1.6" stroke-dasharray="2,2"/>
        <text x="64" y="4.5" fill="#0369a1" font-weight="700">Chl-b</text>
      </g>`;
  }

  // Optional Dual-Spectrum Baseline Overlay (A/B or Aging Comparison)
  let cmpSvg = '';
  if (compareSpd && compareSpd.wl && compareSpd.rel) {
    const cmpPts = compareSpd.wl.map((w, i) => `${xMap(w).toFixed(1)},${yMap(compareSpd.rel[i]).toFixed(1)}`).join(' ');
    cmpSvg = `<polyline points="${cmpPts}" fill="none" stroke="#7c3aed" stroke-width="1.6" stroke-dasharray="5,2.5" opacity="0.9"/>`;
  }

  // Grid lines & ticks
  const yTicks = [0, 0.25, 0.5, 0.75, 1.0];
  const gridY = yTicks.map(t => {
    const y = yMap(t).toFixed(1);
    return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-width="0.7"/>
            <text x="${pad.left - 6}" y="${+y + 3}" text-anchor="end" font-size="8.5" fill="#64748b">${(t * 100).toFixed(0)}%</text>`;
  }).join('');

  const xStep = (maxW - minW) > 450 ? 100 : 50;
  const firstTick = Math.ceil(minW / xStep) * xStep;
  const gridX = [];
  for (let w = firstTick; w <= maxW; w += xStep) {
    const x = xMap(w).toFixed(1);
    gridX.push(`<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${pad.top + plotH}" stroke="#e2e8f0" stroke-width="0.7"/>
                <text x="${x}" y="${pad.top + plotH + 13}" text-anchor="middle" font-size="8.5" fill="#64748b">${w}</text>`);
  }

  const gradId = `spdGrad_${Math.random().toString(36).slice(2, 7)}`;

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <defs>
      <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="0%">${stops.join('')}</linearGradient>
    </defs>
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="10.5" font-weight="700" fill="#0f172a">${esc(title)}</text>
    ${compareSpd ? `<text x="${width - pad.right}" y="14" text-anchor="end" font-size="8.2" font-weight="700" fill="#7c3aed">--- 對照：${esc(compareLabel)}</text>` : (refCCT ? `<text x="${width - pad.right}" y="14" text-anchor="end" font-size="8.5" fill="#475569">--- 參考光源 (${Math.round(refCCT)}K)</text>` : '')}
    ${gridY}
    ${gridX.join('')}
    <path d="${areaPath}" fill="url(#${gradId})"/>
    <polyline points="${pts.join(' ')}" fill="none" stroke="#0f172a" stroke-width="1.4"/>
    ${refSvg}
    ${cmpSvg}
    ${chlSvg}
    <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#94a3b8" stroke-width="0.9"/>
    <text x="${pad.left + plotW / 2}" y="${height - 4}" text-anchor="middle" font-size="8.5" fill="#475569">波長 Wavelength (nm)</text>
    <text x="11" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="8.5" fill="#475569" transform="rotate(-90 11 ${pad.top + plotH / 2})">相對強度 (%)</text>
  </svg>`;
}

/**
 * 2. CIE 1931 Chromaticity Diagram with Planckian Locus + Zoomed MacAdam SDCM Inset (or Display Gamut Triangles)
 */
export function renderCIE1931Chart(opts = {}) {
  const {
    width = 270, height = 230,
    point = null,        // { x, y, cct }
    sdcm = null,         // { targetX, targetY, sdcm, nearestBin }
    displayPrimaries = null, // { R:[x,y], G:[x,y], B:[x,y] }
    title = 'CIE 1931 色度座標圖'
  } = opts;

  const pad = { top: 22, right: 14, bottom: 28, left: 32 };
  const plotSize = Math.min(width - pad.left - pad.right, height - pad.top - pad.bottom);
  const ox = pad.left, oy = pad.top;
  const xMap = x => ox + (x / 0.8) * plotSize;
  const yMap = y => oy + (1 - y / 0.9) * plotSize;

  // Spectral locus horseshoe
  const locusPts = [];
  for (let i = 0; i < WL_380_780_5NM.length; i++) {
    const s = CIE1931_X[i] + CIE1931_Y[i] + CIE1931_Z[i];
    if (s > 0) locusPts.push([CIE1931_X[i] / s, CIE1931_Y[i] / s, WL_380_780_5NM[i]]);
  }
  const horseshoePath = `M${locusPts.map(p => `${xMap(p[0]).toFixed(1)},${yMap(p[1]).toFixed(1)}`).join(' L')} Z`;

  // Colored boundary segments along spectral locus
  const locusSegs = [];
  for (let i = 0; i < locusPts.length - 1; i++) {
    locusSegs.push(`<line x1="${xMap(locusPts[i][0]).toFixed(1)}" y1="${yMap(locusPts[i][1]).toFixed(1)}" x2="${xMap(locusPts[i + 1][0]).toFixed(1)}" y2="${yMap(locusPts[i + 1][1]).toFixed(1)}" stroke="${wavelengthToRGB(locusPts[i][2])}" stroke-width="2.2"/>`);
  }

  // Soft RGB triangle gradient fill inside horseshoe
  const uid = Math.random().toString(36).slice(2, 7);

  // Planckian locus curve (1800K..15000K)
  const planckPts = getPlanckianLocusPoints()
    .filter(p => p.T >= 1800 && p.T <= 15000)
    .map(p => `${xMap(p.x).toFixed(1)},${yMap(p.y).toFixed(1)}`).join(' ');

  // Optional Display Gamut Triangles
  let gamutSvg = '';
  if (displayPrimaries) {
    for (const [name, g] of Object.entries(DISPLAY_GAMUTS)) {
      if (name === 'Adobe RGB') continue; // keep chart clean with sRGB, DCI-P3, Rec.2020
      const pts = [g.R, g.G, g.B].map(p => `${xMap(p[0]).toFixed(1)},${yMap(p[1]).toFixed(1)}`).join(' ');
      gamutSvg += `<polygon points="${pts}" fill="none" stroke="${g.color}" stroke-width="1.1" stroke-dasharray="3,2"/>`;
    }
    const devPts = [displayPrimaries.R, displayPrimaries.G, displayPrimaries.B]
      .map(p => `${xMap(p[0]).toFixed(1)},${yMap(p[1]).toFixed(1)}`).join(' ');
    gamutSvg += `<polygon points="${devPts}" fill="#0f172a" fill-opacity="0.10" stroke="#0f172a" stroke-width="1.8"/>`;
  }

  // Measured Point marker
  let ptSvg = '';
  if (point) {
    const px = xMap(point.x).toFixed(1), py = yMap(point.y).toFixed(1);
    ptSvg = `
      <circle cx="${px}" cy="${py}" r="5.5" fill="none" stroke="#dc2626" stroke-width="1.4"/>
      <line x1="${+px - 7}" y1="${py}" x2="${+px + 7}" y2="${py}" stroke="#dc2626" stroke-width="1.1"/>
      <line x1="${px}" y1="${+py - 7}" x2="${px}" y2="${+py + 7}" stroke="#dc2626" stroke-width="1.1"/>
      <circle cx="${px}" cy="${py}" r="2" fill="#dc2626"/>`;
  }

  // Zoomed SDCM Inset Box (top-right corner) for Lighting mode
  let insetSvg = '';
  if (point && sdcm && !displayPrimaries) {
    const isize = 78;
    const ix = width - isize - 6, iy = pad.top + 4;
    const cx = ix + isize / 2, cy = iy + isize / 2;
    const span = 0.025; // +/- 0.025 in x,y
    const zX = x => cx + ((x - sdcm.targetX) / span) * (isize / 2);
    const zY = y => cy - ((y - sdcm.targetY) / span) * (isize / 2);
    const r3 = (0.0055 / span) * (isize / 2);
    const r5 = (0.0092 / span) * (isize / 2);
    const mx = Math.max(ix + 5, Math.min(ix + isize - 5, zX(point.x)));
    const my = Math.max(iy + 5, Math.min(iy + isize - 5, zY(point.y)));
    insetSvg = `
      <g>
        <rect x="${ix}" y="${iy}" width="${isize}" height="${isize}" rx="4" fill="#ffffff" stroke="#94a3b8" stroke-width="0.9"/>
        <text x="${ix + isize / 2}" y="${iy + 10}" text-anchor="middle" font-size="7" font-weight="700" fill="#334155">${esc(sdcm.nearestBin)}</text>
        <ellipse cx="${cx}" cy="${cy}" rx="${(r5 * 1.25).toFixed(1)}" ry="${(r5 * 0.72).toFixed(1)}" transform="rotate(-45 ${cx} ${cy})" fill="#fef3c7" fill-opacity="0.55" stroke="#d97706" stroke-width="0.8" stroke-dasharray="2,1"/>
        <ellipse cx="${cx}" cy="${cy}" rx="${(r3 * 1.25).toFixed(1)}" ry="${(r3 * 0.72).toFixed(1)}" transform="rotate(-45 ${cx} ${cy})" fill="#dcfce7" fill-opacity="0.75" stroke="#16a34a" stroke-width="0.9"/>
        <circle cx="${cx}" cy="${cy}" r="1.5" fill="#475569"/>
        <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="2.8" fill="#dc2626" stroke="#fff" stroke-width="0.8"/>
        <text x="${ix + isize / 2}" y="${iy + isize - 4}" text-anchor="middle" font-size="7" font-weight="700" fill="#0f172a">SDCM ${sdcm.sdcm.toFixed(1)}</text>
      </g>`;
  }

  // Grid ticks
  const ticks = [0, 0.2, 0.4, 0.6, 0.8];
  const grid = ticks.map(t => {
    const gx = xMap(t).toFixed(1), gy = yMap(t).toFixed(1);
    return `
      <line x1="${gx}" y1="${oy}" x2="${gx}" y2="${oy + plotSize}" stroke="#e2e8f0" stroke-width="0.6"/>
      <text x="${gx}" y="${oy + plotSize + 11}" text-anchor="middle" font-size="8" fill="#64748b">${t.toFixed(1)}</text>
      <line x1="${ox}" y1="${gy}" x2="${ox + plotSize}" y2="${gy}" stroke="#e2e8f0" stroke-width="0.6"/>
      <text x="${ox - 4}" y="${+gy + 3}" text-anchor="end" font-size="8" fill="#64748b">${t.toFixed(1)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <defs>
      <clipPath id="cieClip_${uid}"><path d="${horseshoePath}"/></clipPath>
      <radialGradient id="cieG_${uid}" cx="15%" cy="15%" r="85%"><stop offset="0%" stop-color="#22c55e" stop-opacity="0.45"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
      <radialGradient id="cieR_${uid}" cx="85%" cy="65%" r="85%"><stop offset="0%" stop-color="#ef4444" stop-opacity="0.45"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
      <radialGradient id="cieB_${uid}" cx="20%" cy="95%" r="75%"><stop offset="0%" stop-color="#3b82f6" stop-opacity="0.45"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${ox}" y="14" font-size="10.5" font-weight="700" fill="#0f172a">${esc(title)}</text>
    ${grid}
    <g clip-path="url(#cieClip_${uid})">
      <rect x="${ox}" y="${oy}" width="${plotSize}" height="${plotSize}" fill="#f8fafc"/>
      <rect x="${ox}" y="${oy}" width="${plotSize}" height="${plotSize}" fill="url(#cieG_${uid})"/>
      <rect x="${ox}" y="${oy}" width="${plotSize}" height="${plotSize}" fill="url(#cieR_${uid})"/>
      <rect x="${ox}" y="${oy}" width="${plotSize}" height="${plotSize}" fill="url(#cieB_${uid})"/>
    </g>
    <path d="${horseshoePath}" fill="none" stroke="#64748b" stroke-width="1"/>
    ${locusSegs.join('')}
    <polyline points="${planckPts}" fill="none" stroke="#1e293b" stroke-width="1.2" opacity="0.8"/>
    ${gamutSvg}
    ${ptSvg}
    ${insetSvg}
    <rect x="${ox}" y="${oy}" width="${plotSize}" height="${plotSize}" fill="none" stroke="#94a3b8" stroke-width="0.9"/>
    <text x="${ox + plotSize / 2}" y="${height - 3}" text-anchor="middle" font-size="8.5" fill="#475569">CIE x</text>
    <text x="10" y="${oy + plotSize / 2}" text-anchor="middle" font-size="8.5" fill="#475569" transform="rotate(-90 10 ${oy + plotSize / 2})">CIE y</text>
  </svg>`;
}

/**
 * 3. CRI R1-R15 Colored Bar Chart with Ra & R9 Reference Thresholds
 */
export function renderCRIChart(cri, opts = {}) {
  const { width = 500, height = 185 } = opts;
  const pad = { top: 24, right: 16, bottom: 26, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minY = Math.min(0, ...cri.scores.map(s => Math.floor(s.value / 20) * 20));
  const maxY = 100;
  const yMap = v => pad.top + ((maxY - v) / (maxY - minY)) * plotH;
  const yZero = yMap(0);

  const barStep = plotW / cri.scores.length;
  const barW = barStep * 0.66;

  const bars = cri.scores.map((s, i) => {
    const x = pad.left + i * barStep + (barStep - barW) / 2;
    const yVal = yMap(Math.max(minY, s.value));
    const top = Math.min(yVal, yZero);
    const h = Math.max(1, Math.abs(yZero - yVal));
    const isR9 = s.id === 'R9';
    return `
      <rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${s.hex}" stroke="${isR9 ? '#991b1b' : '#334155'}" stroke-width="${isR9 ? 1.5 : 0.4}"/>
      <text x="${(x + barW / 2).toFixed(1)}" y="${(s.value >= 0 ? top - 3 : top + h + 9).toFixed(1)}" text-anchor="middle" font-size="7.5" font-weight="${isR9 ? '700' : '600'}" fill="${isR9 ? '#b91c1c' : '#1e293b'}">${s.value.toFixed(0)}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="${pad.top + plotH + 12}" text-anchor="middle" font-size="8" font-weight="${isR9 ? '700' : '500'}" fill="${isR9 ? '#b91c1c' : '#475569'}">${s.id}</text>`;
  }).join('');

  const gridVals = [0, 20, 40, 60, 80, 100];
  if (minY < 0) gridVals.unshift(minY);
  const grid = gridVals.map(v => {
    const y = yMap(v).toFixed(1);
    return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="${v === 0 ? '#64748b' : '#e2e8f0'}" stroke-width="${v === 0 ? 1 : 0.7}"/>
            <text x="${pad.left - 5}" y="${+y + 3}" text-anchor="end" font-size="8" fill="#64748b">${v}</text>`;
  }).join('');

  const yRa = yMap(cri.ra).toFixed(1);

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="10.5" font-weight="700" fill="#0f172a">CIE 13.3 演色指數分佈 (CRI Ra = ${cri.ra.toFixed(1)} | R9 = ${cri.r9.toFixed(1)})</text>
    ${grid}
    <line x1="${pad.left}" y1="${yRa}" x2="${width - pad.right}" y2="${yRa}" stroke="#0284c7" stroke-width="1.2" stroke-dasharray="4,2"/>
    <text x="${width - pad.right - 2}" y="${+yRa - 3}" text-anchor="end" font-size="7.5" font-weight="700" fill="#0284c7">Ra = ${cri.ra.toFixed(1)}</text>
    ${bars}
  </svg>`;
}

/**
 * 4. ANSI/IES TM-30-20 Color Vector Graphic (CVG)
 */
export function renderTM30VectorChart(tm30, opts = {}) {
  const { size = 215 } = opts;
  const cx = size / 2, cy = size / 2 + 12;
  const R = size * 0.305;

  // Hue bin background colors
  const binColors = [
    '#e63946','#ef6c35','#f4a261','#e9c46a','#b5c93b','#6ab04c','#2a9d8f','#00a8cc',
    '#1d70b8','#3f51b5','#6c5ce7','#9b59b6','#c44569','#d63074','#e84393','#e1495c'
  ];

  // Radial hue wedges (subtle)
  let wedges = '';
  for (let i = 0; i < 16; i++) {
    const a0 = (i * 22.5 * Math.PI) / 180;
    const a1 = ((i + 1) * 22.5 * Math.PI) / 180;
    const rOut = R * 1.24;
    const x1 = cx + rOut * Math.cos(a0), y1 = cy - rOut * Math.sin(a0);
    const x2 = cx + rOut * Math.cos(a1), y2 = cy - rOut * Math.sin(a1);
    wedges += `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${rOut.toFixed(1)},${rOut.toFixed(1)} 0 0,0 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${binColors[i]}" fill-opacity="0.10" stroke="#e2e8f0" stroke-width="0.5"/>`;
    const am = 0.5 * (a0 + a1);
    const lx = cx + (rOut + 8) * Math.cos(am), ly = cy - (rOut + 8) * Math.sin(am);
    wedges += `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" font-size="7" fill="#64748b">${i + 1}</text>`;
  }

  // Reference circle (100% chroma) + +/-20% dashed rings
  const testPts = tm30.hueBins.map(h => {
    const tx = cx + R * h.testUnit.x;
    const ty = cy - R * h.testUnit.y;
    return `${tx.toFixed(1)},${ty.toFixed(1)}`;
  }).join(' ');

  const arrows = tm30.hueBins.map(h => {
    const x1 = cx + R * h.refUnit.x, y1 = cy - R * h.refUnit.y;
    const x2 = cx + R * h.testUnit.x, y2 = cy - R * h.testUnit.y;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#dc2626" stroke-width="1.3"/>
            <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="1.8" fill="#dc2626"/>`;
  }).join('');

  return `<svg viewBox="0 0 ${size} ${size}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${size}" height="${size}" rx="6" fill="#ffffff"/>
    <text x="${cx}" y="13" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a">TM-30 色彩向量圖 (CVG)</text>
    ${wedges}
    <circle cx="${cx}" cy="${cy}" r="${(R * 1.2).toFixed(1)}" fill="none" stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="2,2"/>
    <circle cx="${cx}" cy="${cy}" r="${(R * 0.8).toFixed(1)}" fill="none" stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="2,2"/>
    <circle cx="${cx}" cy="${cy}" r="${R.toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="1.5"/>
    <polygon points="${testPts}" fill="#dc2626" fill-opacity="0.12" stroke="#dc2626" stroke-width="1.6"/>
    ${arrows}
    <text x="${cx}" y="${cy - 3}" text-anchor="middle" font-size="9" font-weight="700" fill="#0f172a">Rf ${tm30.rf.toFixed(0)}</text>
    <text x="${cx}" y="${cy + 9}" text-anchor="middle" font-size="9" font-weight="700" fill="#dc2626">Rg ${tm30.rg.toFixed(0)}</text>
  </svg>`;
}

/**
 * 5. TM-30 16-Bin Local Chroma Shift (%) & Local Fidelity Bar Chart
 */
export function renderTM30BinsChart(tm30, opts = {}) {
  const { width = 330, height = 215 } = opts;
  const pad = { top: 24, right: 12, bottom: 24, left: 36 };
  const plotW = width - pad.left - pad.right;
  const halfH = (height - pad.top - pad.bottom - 18) / 2;

  const binColors = [
    '#e63946','#ef6c35','#f4a261','#e9c46a','#b5c93b','#6ab04c','#2a9d8f','#00a8cc',
    '#1d70b8','#3f51b5','#6c5ce7','#9b59b6','#c44569','#d63074','#e84393','#e1495c'
  ];

  // Top subplot: Local Chroma Shift (-25%..+25%)
  const topY0 = pad.top + halfH / 2;
  const step = plotW / 16;
  const bw = step * 0.68;

  const chromaBars = tm30.hueBins.map((h, i) => {
    const x = pad.left + i * step + (step - bw) / 2;
    const clamped = Math.max(-25, Math.min(25, h.rcs_h));
    const bh = (Math.abs(clamped) / 25) * (halfH / 2);
    const y = clamped >= 0 ? topY0 - bh : topY0;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}" fill="${binColors[i]}" rx="1.5"/>`;
  }).join('');

  // Bottom subplot: Local Fidelity Rf,hj (0..100)
  const botTop = pad.top + halfH + 18;
  const fidBars = tm30.hueBins.map((h, i) => {
    const x = pad.left + i * step + (step - bw) / 2;
    const bh = (Math.max(0, Math.min(100, h.rf_h)) / 100) * halfH;
    const y = botTop + halfH - bh;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}" fill="${binColors[i]}" fill-opacity="0.85" rx="1.5"/>
            <text x="${(x + bw / 2).toFixed(1)}" y="${botTop + halfH + 11}" text-anchor="middle" font-size="7" fill="#475569">${i + 1}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="9.5" font-weight="700" fill="#0f172a">局部色度偏移 Rcs,hj (%) 與局部保真度 Rf,hj</text>
    <line x1="${pad.left}" y1="${pad.top}" x2="${width - pad.right}" y2="${pad.top}" stroke="#e2e8f0" stroke-width="0.6"/>
    <line x1="${pad.left}" y1="${topY0}" x2="${width - pad.right}" y2="${topY0}" stroke="#64748b" stroke-width="0.9"/>
    <line x1="${pad.left}" y1="${pad.top + halfH}" x2="${width - pad.right}" y2="${pad.top + halfH}" stroke="#e2e8f0" stroke-width="0.6"/>
    <text x="${pad.left - 4}" y="${pad.top + 4}" text-anchor="end" font-size="7.5" fill="#64748b">+25%</text>
    <text x="${pad.left - 4}" y="${topY0 + 3}" text-anchor="end" font-size="7.5" fill="#64748b">0%</text>
    <text x="${pad.left - 4}" y="${pad.top + halfH + 2}" text-anchor="end" font-size="7.5" fill="#64748b">-25%</text>
    ${chromaBars}

    <line x1="${pad.left}" y1="${botTop}" x2="${width - pad.right}" y2="${botTop}" stroke="#e2e8f0" stroke-width="0.6"/>
    <line x1="${pad.left}" y1="${botTop + halfH * 0.2}" x2="${width - pad.right}" y2="${botTop + halfH * 0.2}" stroke="#e2e8f0" stroke-width="0.6" stroke-dasharray="2,2"/>
    <line x1="${pad.left}" y1="${botTop + halfH}" x2="${width - pad.right}" y2="${botTop + halfH}" stroke="#64748b" stroke-width="0.9"/>
    <text x="${pad.left - 4}" y="${botTop + 4}" text-anchor="end" font-size="7.5" fill="#64748b">100</text>
    <text x="${pad.left - 4}" y="${botTop + halfH * 0.2 + 3}" text-anchor="end" font-size="7.5" fill="#64748b">80</text>
    <text x="${pad.left - 4}" y="${botTop + halfH + 2}" text-anchor="end" font-size="7.5" fill="#64748b">0</text>
    ${fidBars}
  </svg>`;
}

/**
 * 6. CIE S 026 Alpha-opic Horizontal Bar Chart
 */
export function renderAlphaOpicChart(s026, opts = {}) {
  const { width = 360, height = 165 } = opts;
  const pad = { top: 24, right: 56, bottom: 20, left: 105 };
  const plotW = width - pad.left - pad.right;
  const maxEDI = Math.max(s026.photopicLux, ...s026.channels.map(c => c.edi), 1) * 1.22;
  const rowH = (height - pad.top - pad.bottom) / s026.channels.length;

  const luxX = pad.left + (s026.photopicLux / maxEDI) * plotW;

  const rows = s026.channels.map((ch, i) => {
    const y = pad.top + i * rowH;
    const bw = (ch.edi / maxEDI) * plotW;
    return `
      <text x="${pad.left - 6}" y="${(y + rowH * 0.62).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="600" fill="#1e293b">${esc(ch.zh)}</text>
      <rect x="${pad.left}" y="${(y + 4).toFixed(1)}" width="${plotW}" height="${(rowH - 8).toFixed(1)}" rx="3" fill="#f1f5f9"/>
      <rect x="${pad.left}" y="${(y + 4).toFixed(1)}" width="${Math.max(2, bw).toFixed(1)}" height="${(rowH - 8).toFixed(1)}" rx="3" fill="${ch.color}"/>
      <rect x="${(pad.left + bw + 3).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="38" height="${(rowH - 8).toFixed(1)}" rx="2" fill="#ffffff" fill-opacity="0.88"/>
      <text x="${(pad.left + bw + 5).toFixed(1)}" y="${(y + rowH * 0.62).toFixed(1)}" font-size="8.5" font-weight="700" fill="#0f172a">${ch.edi.toFixed(0)} lx</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="10" y="14" font-size="10" font-weight="700" fill="#0f172a">CIE S 026 五類感光細胞 α-opic EDI (lx)</text>
    <line x1="${luxX.toFixed(1)}" y1="${pad.top}" x2="${luxX.toFixed(1)}" y2="${height - pad.bottom}" stroke="#64748b" stroke-width="1.1" stroke-dasharray="3,2"/>
    ${rows}
    <text x="${luxX.toFixed(1)}" y="${height - 5}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#0f172a">Photopic ${s026.photopicLux.toFixed(0)} lx</text>
  </svg>`;
}

/**
 * 7. Flicker Time-Domain Waveform Chart
 */
export function renderFlickerChart(flicker, opts = {}) {
  const { width = 360, height = 155 } = opts;
  const pad = { top: 24, right: 14, bottom: 24, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const wf = flicker.plotWaveform;
  const t0 = wf[0].t_ms, t1 = wf[wf.length - 1].t_ms;
  const maxV = Math.max(...wf.map(p => p.val), 1e-6) * 1.1;
  const xMap = t => pad.left + ((t - t0) / ((t1 - t0) || 1)) * plotW;
  const yMap = v => pad.top + (1 - v / maxV) * plotH;

  const pts = wf.map(p => `${xMap(p.t_ms).toFixed(1)},${yMap(p.val).toFixed(1)}`).join(' ');
  const meanV = wf.reduce((a, b) => a + b.val, 0) / wf.length;
  const yMean = yMap(meanV).toFixed(1);

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="10" font-weight="700" fill="#0f172a">時域頻閃光輸出波形 (${flicker.dominantFreqHz.toFixed(1)} Hz | ${flicker.percentFlicker.toFixed(1)}%)</text>
    <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.8"/>
    <line x1="${pad.left}" y1="${yMean}" x2="${width - pad.right}" y2="${yMean}" stroke="#0284c7" stroke-width="1" stroke-dasharray="3,2"/>
    <polyline points="${pts}" fill="none" stroke="#dc2626" stroke-width="1.4"/>
    <text x="${pad.left}" y="${height - 6}" font-size="7.5" fill="#64748b">${t0.toFixed(1)} ms</text>
    <text x="${width - pad.right}" y="${height - 6}" text-anchor="end" font-size="7.5" fill="#64748b">${t1.toFixed(1)} ms</text>
    <text x="${pad.left + plotW / 2}" y="${height - 6}" text-anchor="middle" font-size="8" fill="#475569">時間 Time (ms)</text>
  </svg>`;
}

/**
 * 8. Horticulture Waveband Distribution Bar Chart (UV / Blue / Green / Red / Far-Red)
 */
export function renderHorticultureBandsChart(hort, opts = {}) {
  const { width = 330, height = 165 } = opts;
  const pad = { top: 24, right: 16, bottom: 30, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxPct = Math.max(50, ...hort.bands.map(b => b.pct)) * 1.15;
  const step = plotW / hort.bands.length;
  const bw = step * 0.56;

  const bars = hort.bands.map((b, i) => {
    const x = pad.left + i * step + (step - bw) / 2;
    const bh = (b.pct / maxPct) * plotH;
    const y = pad.top + plotH - bh;
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}" rx="3" fill="${b.color}"/>
      <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0f172a">${b.pct.toFixed(1)}%</text>
      <text x="${(x + bw / 2).toFixed(1)}" y="${pad.top + plotH + 12}" text-anchor="middle" font-size="8.5" font-weight="600" fill="#334155">${b.key}</text>
      <text x="${(x + bw / 2).toFixed(1)}" y="${pad.top + plotH + 22}" text-anchor="middle" font-size="6.8" fill="#64748b">${b.pfd.toFixed(1)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="10" font-weight="700" fill="#0f172a">植物波段光子分佈占比 (% / μmol·m⁻²·s⁻¹)</text>
    <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#64748b" stroke-width="0.9"/>
    ${bars}
  </svg>`;
}

/**
 * 9. Display Gamma / EOTF Tracking Curve
 */
export function renderDisplayGammaChart(display, opts = {}) {
  const { width = 330, height = 185 } = opts;
  const pad = { top: 24, right: 16, bottom: 28, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const gs = [...(display.grayscale || [])].sort((a, b) => a.ire - b.ire);
  const peak = display.peakLuminance || Math.max(...gs.map(p => p.nits), 1);
  const xMap = ire => pad.left + (ire / 100) * plotW;
  const yMap = norm => pad.top + (1 - Math.max(0, Math.min(1.05, norm))) * plotH;

  // Target gamma curve
  const tgtG = display.targetGamma || 2.2;
  const refPts = [];
  for (let ire = 0; ire <= 100; ire += 5) {
    refPts.push(`${xMap(ire).toFixed(1)},${yMap(Math.pow(ire / 100, tgtG)).toFixed(1)}`);
  }

  const measPts = gs.map(p => `${xMap(p.ire).toFixed(1)},${yMap(p.nits / peak).toFixed(1)}`).join(' ');
  const dots = gs.map(p => `<circle cx="${xMap(p.ire).toFixed(1)}" cy="${yMap(p.nits / peak).toFixed(1)}" r="2.6" fill="#0284c7" stroke="#fff" stroke-width="0.8"/>`).join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="10" font-weight="700" fill="#0f172a">灰階電光轉換曲線 (Target γ=${tgtG} vs Measured γ=${display.avgGamma ? display.avgGamma.toFixed(2) : '—'})</text>
    <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.8"/>
    <polyline points="${refPts.join(' ')}" fill="none" stroke="#94a3b8" stroke-width="1.3" stroke-dasharray="4,3"/>
    <polyline points="${measPts}" fill="none" stroke="#0284c7" stroke-width="1.8"/>
    ${dots}
    <text x="${pad.left + plotW / 2}" y="${height - 4}" text-anchor="middle" font-size="8" fill="#475569">輸入灰階 Stimulus (IRE %)</text>
    <text x="11" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="8" fill="#475569" transform="rotate(-90 11 ${pad.top + plotH / 2})">相對輝度</text>
  </svg>`;
}

/**
 * 10. Analytical Spectrum Plot (FTIR / Raman / UV-Vis) with Automatic Peak Callouts
 */
export function renderAnalyticalSpectrumChart(analytical, opts = {}) {
  const { width = 560, height = 215 } = opts;
  const pad = { top: 26, right: 18, bottom: 32, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { x, y, invertX, isTransmittance } = analytical.spectrum;
  const minX = Math.min(...x), maxX = Math.max(...x);
  const minY = Math.min(...y), maxY = Math.max(...y);
  const yPad = (maxY - minY) * 0.12 || 1;
  const yLo = Math.max(isTransmittance ? 0 : -Infinity, minY - yPad);
  const yHi = maxY + yPad;

  const xMap = v => invertX
    ? pad.left + ((maxX - v) / ((maxX - minX) || 1)) * plotW
    : pad.left + ((v - minX) / ((maxX - minX) || 1)) * plotW;
  const yMap = v => pad.top + ((yHi - v) / ((yHi - yLo) || 1)) * plotH;

  // Sort by plot order
  const indices = x.map((_, i) => i).sort((a, b) => invertX ? (x[b] - x[a]) : (x[a] - x[b]));
  const pts = indices.map(i => `${xMap(x[i]).toFixed(1)},${yMap(y[i]).toFixed(1)}`).join(' ');

  // Annotate detected peaks
  const peakMarks = (analytical.peaks || []).slice(0, 8).map(p => {
    const px = xMap(p.x), py = yMap(p.y);
    const labelY = isTransmittance ? Math.min(pad.top + plotH - 4, py + 14) : Math.max(pad.top + 10, py - 8);
    return `
      <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.6" fill="#dc2626"/>
      <text x="${px.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#b91c1c">${p.x.toFixed(0)}</text>`;
  }).join('');

  // Ticks
  const xTicks = [];
  for (let k = 0; k <= 5; k++) {
    const val = invertX ? (maxX - (k / 5) * (maxX - minX)) : (minX + (k / 5) * (maxX - minX));
    const tx = pad.left + (k / 5) * plotW;
    xTicks.push(`<line x1="${tx.toFixed(1)}" y1="${pad.top}" x2="${tx.toFixed(1)}" y2="${pad.top + plotH}" stroke="#e2e8f0" stroke-width="0.6"/>
                 <text x="${tx.toFixed(1)}" y="${pad.top + plotH + 13}" text-anchor="middle" font-size="8" fill="#64748b">${Math.round(val)}</text>`);
  }

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="15" font-size="10.5" font-weight="700" fill="#0f172a">${esc(analytical.technique)} 分析光譜圖譜 (${esc(analytical.samplingMode)})</text>
    ${xTicks.join('')}
    <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#94a3b8" stroke-width="0.9"/>
    <polyline points="${pts}" fill="none" stroke="#0f172a" stroke-width="1.35"/>
    ${peakMarks}
    <text x="${pad.left + plotW / 2}" y="${height - 4}" text-anchor="middle" font-size="8.5" fill="#475569">${esc(analytical.xUnit)}</text>
    <text x="12" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="8.5" fill="#475569" transform="rotate(-90 12 ${pad.top + plotH / 2})">${esc(analytical.yUnit)}</text>
  </svg>`;
}

/**
 * 11. Medical Optical Device Spectral Chart (Bilirubin / HbO2-Hb Oximeter / Dental CQ-TPO / Surgical Thermal Band)
 */
export function renderMedicalChart(spdRaw, medical, opts = {}) {
  const { width = 560, height = 195 } = opts;
  const pad = { top: 24, right: 16, bottom: 30, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const isOximeter = medical.deviceType === 'oximeter';
  const minW = isOximeter ? Math.min(580, spdRaw.minWl) : Math.min(350, spdRaw.minWl);
  const maxW = isOximeter ? Math.max(1000, spdRaw.maxWl) : Math.max(780, spdRaw.maxWl);
  const xMap = w => pad.left + ((Math.max(minW, Math.min(maxW, w)) - minW) / ((maxW - minW) || 1)) * plotW;
  const yMap = r => pad.top + (1 - Math.max(0, Math.min(1.05, r))) * plotH;

  // Shaded functional/safety band highlight
  let bandSvg = '';
  if (medical.deviceType === 'phototherapy') {
    const x1 = xMap(400), x2 = xMap(550);
    bandSvg += `<rect x="${x1.toFixed(1)}" y="${pad.top}" width="${(x2 - x1).toFixed(1)}" height="${plotH}" fill="#0ea5e9" fill-opacity="0.10"/>`;
    const bilPts = BILIRUBIN_WL.map((w, i) => `${xMap(w).toFixed(1)},${yMap(BILIRUBIN_ABS[i] * 0.94).toFixed(1)}`).join(' ');
    bandSvg += `<polyline points="${bilPts}" fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4,2"/>`;
    bandSvg += `<g transform="translate(${pad.left + plotW - 196}, ${pad.top + 6})">
      <rect x="0" y="0" width="190" height="30" rx="4" fill="#ffffff" fill-opacity="0.92" stroke="#cbd5e1" stroke-width="0.7"/>
      <rect x="6" y="6" width="10" height="7" fill="#0ea5e9" fill-opacity="0.35"/>
      <text x="20" y="12.5" font-size="7.6" font-weight="700" fill="#0369a1">IEC 60601-2-50 膽紅素區 (400–550nm)</text>
      <line x1="6" y1="22" x2="16" y2="22" stroke="#d97706" stroke-width="1.6" stroke-dasharray="3,1.5"/>
      <text x="20" y="24.5" font-size="7.6" font-weight="700" fill="#b45309">膽紅素吸收曲線 (~455 nm)</text>
    </g>`;
  } else if (medical.deviceType === 'dental') {
    const x1 = xMap(380), x2 = xMap(515);
    bandSvg += `<rect x="${x1.toFixed(1)}" y="${pad.top}" width="${(x2 - x1).toFixed(1)}" height="${plotH}" fill="#2563eb" fill-opacity="0.10"/>`;
    const xCQ = xMap(468), xTPO = xMap(405);
    bandSvg += `<line x1="${xTPO.toFixed(1)}" y1="${pad.top}" x2="${xTPO.toFixed(1)}" y2="${pad.top + plotH}" stroke="#7c3aed" stroke-width="1.1" stroke-dasharray="3,2"/>`;
    bandSvg += `<line x1="${xCQ.toFixed(1)}" y1="${pad.top}" x2="${xCQ.toFixed(1)}" y2="${pad.top + plotH}" stroke="#1d4ed8" stroke-width="1.1" stroke-dasharray="3,2"/>`;
    bandSvg += `<text x="${(xTPO + 3).toFixed(1)}" y="${pad.top + 12}" font-size="7.5" font-weight="700" fill="#7c3aed">TPO 405nm</text>`;
    bandSvg += `<text x="${(xCQ + 3).toFixed(1)}" y="${pad.top + 12}" font-size="7.5" font-weight="700" fill="#1d4ed8">CQ 468nm</text>`;
    bandSvg += `<text x="${(x2 + 6).toFixed(1)}" y="${pad.top + 12}" font-size="7.8" font-weight="700" fill="#b91c1c">區外熱輻射 (&gt;515nm)</text>`;
  } else if (isOximeter) {
    const oxyPts = HB_WL.map((w, i) => `${xMap(w).toFixed(1)},${yMap(HB_OXY[i]).toFixed(1)}`).join(' ');
    const deoxyPts = HB_WL.map((w, i) => `${xMap(w).toFixed(1)},${yMap(HB_DEOXY[i]).toFixed(1)}`).join(' ');
    const xIso = xMap(805);
    bandSvg += `<polyline points="${oxyPts}" fill="none" stroke="#dc2626" stroke-width="1.4" stroke-dasharray="4,2"/>`;
    bandSvg += `<polyline points="${deoxyPts}" fill="none" stroke="#2563eb" stroke-width="1.4" stroke-dasharray="2,2"/>`;
    bandSvg += `<line x1="${xIso.toFixed(1)}" y1="${pad.top}" x2="${xIso.toFixed(1)}" y2="${pad.top + plotH}" stroke="#64748b" stroke-width="0.9" stroke-dasharray="3,2"/>`;
    bandSvg += `<text x="${(xIso + 4).toFixed(1)}" y="${pad.top + 12}" font-size="7.5" fill="#475569">等吸收點 805nm</text>`;
    bandSvg += `<g transform="translate(${pad.left + 8}, ${pad.top + 6})" font-size="8">
      <line x1="0" y1="2" x2="14" y2="2" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="4,2"/><text x="17" y="5" fill="#dc2626" font-weight="700">HbO2</text>
      <line x1="48" y1="2" x2="62" y2="2" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="2,2"/><text x="65" y="5" fill="#2563eb" font-weight="700">Hb</text>
    </g>`;
  } else {
    // Surgical / Endoscope: highlight NIR thermal >700nm zone
    const xNir = xMap(700), xEnd = xMap(maxW);
    if (xEnd > xNir) {
      bandSvg += `<rect x="${xNir.toFixed(1)}" y="${pad.top}" width="${(xEnd - xNir).toFixed(1)}" height="${plotH}" fill="#ef4444" fill-opacity="0.09"/>`;
      bandSvg += `<text x="${(xNir + 5).toFixed(1)}" y="${pad.top + 12}" font-size="7.5" font-weight="700" fill="#b91c1c">近紅外熱輻射區 (&gt;700 nm)</text>`;
    }
  }

  // Spectrum curve
  const pts = spdRaw.wl
    .filter(w => w >= minW && w <= maxW)
    .map(w => {
      const idx = spdRaw.wl.indexOf(w);
      return `${xMap(w).toFixed(1)},${yMap(spdRaw.rel[idx]).toFixed(1)}`;
    });

  // Peak annotations for Oximeter
  let peakNotes = '';
  if (isOximeter && medical.extraData) {
    const { redPeak, nirPeak } = medical.extraData;
    if (redPeak?.detected) {
      const rx = xMap(redPeak.peakWl);
      peakNotes += `<text x="${(rx + 8).toFixed(1)}" y="${pad.top + 16}" text-anchor="start" font-size="8" font-weight="700" fill="#b91c1c">Red ${redPeak.peakWl}nm</text>`;
    }
    if (nirPeak?.detected) {
      const nx = xMap(nirPeak.peakWl);
      peakNotes += `<text x="${(nx - 8).toFixed(1)}" y="${pad.top + 16}" text-anchor="end" font-size="8" font-weight="700" fill="#0f172a">NIR ${nirPeak.peakWl}nm</text>`;
    }
  }

  const xStep = (maxW - minW) > 500 ? 100 : 50;
  const firstTick = Math.ceil(minW / xStep) * xStep;
  const xTicks = [];
  for (let w = firstTick; w <= maxW; w += xStep) {
    const x = xMap(w).toFixed(1);
    xTicks.push(`<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${pad.top + plotH}" stroke="#e2e8f0" stroke-width="0.6"/>
                 <text x="${x}" y="${pad.top + plotH + 13}" text-anchor="middle" font-size="8" fill="#64748b">${w}</text>`);
  }

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" xmlns="http://www.w3.org/2000/svg" class="svg-chart">
    <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#ffffff"/>
    <text x="${pad.left}" y="14" font-size="10.2" font-weight="700" fill="#0f172a">${esc(medical.profile.name)}光譜合規分析圖 (${esc(medical.profile.standard)})</text>
    ${xTicks.join('')}
    ${bandSvg}
    <polyline points="${pts.join(' ')}" fill="none" stroke="#0f172a" stroke-width="1.6"/>
    ${peakNotes}
    <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#94a3b8" stroke-width="0.9"/>
    <text x="${pad.left + plotW / 2}" y="${height - 4}" text-anchor="middle" font-size="8.5" fill="#475569">波長 Wavelength (nm)</text>
    <text x="11" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="8.5" fill="#475569" transform="rotate(-90 11 ${pad.top + plotH / 2})">相對強度</text>
  </svg>`;
}
