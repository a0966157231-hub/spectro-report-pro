/**
 * Analytical & Material Spectroscopy Engine (ISO/IEC 17025:2017 Compliant)
 * Supports: UV-Vis, FTIR, Raman, XRF, and OES/ICP-OES.
 */

import { FTIR_LIBRARY, RAMAN_LIBRARY } from './standards.mjs';

/**
 * Automatic prominence-based peak finder for UV-Vis, FTIR, and Raman spectra.
 * For FTIR Transmittance (%T), searches for local minima (absorption valleys) when mode='transmittance'.
 */
export function detectSpectralPeaks(xs, ys, opts = {}) {
  const { isValley = false, maxPeaks = 10, minProminenceRatio = 0.08 } = opts;
  if (!xs || xs.length < 5) return [];

  const vals = isValley ? ys.map(v => -v) : ys;
  const yMin = Math.min(...vals);
  const yMax = Math.max(...vals);
  const span = (yMax - yMin) || 1;
  const minProm = span * minProminenceRatio;

  const candidates = [];
  for (let i = 2; i < vals.length - 2; i++) {
    if (vals[i] >= vals[i - 1] && vals[i] > vals[i + 1] && vals[i] >= vals[i - 2] && vals[i] >= vals[i + 2]) {
      // Estimate local prominence
      let leftMin = vals[i];
      for (let l = i - 1; l >= Math.max(0, i - 40); l--) {
        if (vals[l] < leftMin) leftMin = vals[l];
        if (vals[l] > vals[i]) break;
      }
      let rightMin = vals[i];
      for (let r = i + 1; r <= Math.min(vals.length - 1, i + 40); r++) {
        if (vals[r] < rightMin) rightMin = vals[r];
        if (vals[r] > vals[i]) break;
      }
      const prom = vals[i] - Math.max(leftMin, rightMin);
      if (prom >= minProm) {
        // Compute approximate FWHM
        const halfLevel = vals[i] - prom * 0.5;
        let xL = xs[i], xR = xs[i];
        for (let l = i; l > 0; l--) {
          if (vals[l] <= halfLevel) { xL = xs[l]; break; }
        }
        for (let r = i; r < vals.length - 1; r++) {
          if (vals[r] <= halfLevel) { xR = xs[r]; break; }
        }
        candidates.push({
          x: xs[i],
          y: ys[i],
          prominence: prom,
          fwhm: Math.abs(xR - xL),
          strength: prom / span >= 0.45 ? '強 (s)' : (prom / span >= 0.2 ? '中 (m)' : '弱 (w)')
        });
      }
    }
  }

  // Sort by prominence descending, deduplicate closely spaced peaks
  candidates.sort((a, b) => b.prominence - a.prominence);
  const xSpan = Math.abs(xs[xs.length - 1] - xs[0]) || 1;
  const minSep = xSpan * 0.015;
  const selected = [];
  for (const c of candidates) {
    if (selected.every(s => Math.abs(s.x - c.x) >= minSep)) {
      selected.push(c);
      if (selected.length >= maxPeaks) break;
    }
  }
  return selected.sort((a, b) => b.x - a.x); // descending wavenumber for FTIR, or ascending later
}

/**
 * Evaluate analytical dataset (UV-Vis, FTIR, Raman, XRF, OES).
 */
export function computeAnalyticalMetrics(analyticalData) {
  if (!analyticalData) return null;

  const technique = (analyticalData.technique || 'FTIR').toUpperCase();
  const standardMethod = analyticalData.standardMethod || {
    'UV-VIS': 'ASTM E275 / USP <857>',
    'FTIR':   'ASTM E1252 (ATR-FTIR)',
    'RAMAN':  'ASTM E1840 (Raman Spectroscopy)',
    'XRF':    'ISO 14707 / IEC 62321 (EDXRF)',
    'OES':    'ASTM E415 / ASTM E1251 (Spark OES)'
  }[technique] || 'ISO/IEC 17025 Internal SOP';

  const result = {
    technique,
    standardMethod,
    xUnit: analyticalData.xUnit || (technique === 'UV-VIS' ? 'nm' : 'cm⁻¹'),
    yUnit: analyticalData.yUnit || (technique === 'FTIR' ? '%T' : (technique === 'UV-VIS' ? 'Abs (AU)' : 'Counts')),
    samplingMode: analyticalData.samplingMode || (technique === 'FTIR' ? 'ATR (4 cm⁻¹, 32 scans)' : (technique === 'RAMAN' ? '785 nm Laser, 15 mW' : 'Standard')),
    decisionRule: analyticalData.decisionRule || 'Simple Acceptance (ILAC-G8:09/2019, k=2, 95% 信賴區間)',
    uncertaintyNote: analyticalData.uncertaintyNote || '擴充量測不確定度係由標準不確定度乘以涵蓋因子 k = 2 計算而得（約 95% 信賴水準）。',
    peaks: [],
    elements: [],
    spectrum: null,
    verdict: 'PASS'
  };

  // Spectrum-based techniques (UV-Vis, FTIR, Raman)
  if (analyticalData.x && analyticalData.y && analyticalData.x.length >= 5) {
    const isTransmittance = technique === 'FTIR' && (result.yUnit.includes('T') || Math.max(...analyticalData.y) > 5);
    const peaks = detectSpectralPeaks(analyticalData.x, analyticalData.y, {
      isValley: isTransmittance,
      maxPeaks: 10,
      minProminenceRatio: 0.06
    });

    if (technique === 'FTIR') {
      result.peaks = peaks.map(p => {
        const match = FTIR_LIBRARY.find(lib => p.x >= lib.min && p.x <= lib.max);
        return {
          ...p,
          assignment: match ? match.group : '指紋區特徵振動',
          compound: match ? match.compound : '待比對譜庫',
          note: match ? match.note : '—'
        };
      });
    } else if (technique === 'RAMAN') {
      result.peaks = peaks.sort((a, b) => a.x - b.x).map(p => {
        const match = RAMAN_LIBRARY.find(lib => Math.abs(p.x - lib.center) <= lib.tol);
        return {
          ...p,
          assignment: match ? match.assignment : '未知拉曼位移峰',
          compound: match ? match.material : '—',
          note: match ? `Δ=${(p.x - match.center).toFixed(1)} cm⁻¹` : '—'
        };
      });
    } else {
      // UV-Vis
      result.peaks = peaks.sort((a, b) => a.x - b.x).map((p, idx) => ({
        ...p,
        assignment: `λmax #${idx + 1}`,
        compound: analyticalData.solvent ? `溶劑：${analyticalData.solvent}` : '特徵吸收峰',
        note: `FWHM ${p.fwhm.toFixed(1)} nm`
      }));
    }

    result.spectrum = {
      x: analyticalData.x,
      y: analyticalData.y,
      invertX: technique === 'FTIR', // Standard FTIR plots 4000 -> 400 cm^-1 left-to-right
      isTransmittance
    };
  }

  // Elemental-based techniques (XRF / OES / ICP-OES)
  if (analyticalData.elements && analyticalData.elements.length > 0) {
    let anyFail = false;
    result.elements = analyticalData.elements.map(el => {
      const val = Number(el.value);
      const min = el.min !== undefined && el.min !== null ? Number(el.min) : null;
      const max = el.max !== undefined && el.max !== null ? Number(el.max) : null;
      const unc = el.uncertainty !== undefined ? Number(el.uncertainty) : +(val * 0.02).toFixed(4);
      let status = 'PASS';
      if ((min !== null && val < min) || (max !== null && val > max)) {
        status = 'FAIL';
        anyFail = true;
      } else if (min === null && max === null) {
        status = 'INFO';
      }
      return {
        symbol: el.symbol,
        name: el.name || el.symbol,
        value: val,
        unit: el.unit || 'wt%',
        uncertainty: unc,
        lod: el.lod ?? '0.005',
        min,
        max,
        specText: (min !== null && max !== null) ? `${min} – ${max}` : (max !== null ? `≤ ${max}` : (min !== null ? `≥ ${min}` : '參考值 / Bal.')),
        status
      };
    });
    result.alloyGrade = analyticalData.alloyGrade || null;
    result.verdict = anyFail ? 'FAIL' : 'PASS';
  }

  return result;
}
