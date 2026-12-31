/**
 * Universal Auto-Detect Spectral Data Parser
 * Supports:
 * - Generic 2-column CSV/TSV (Wavelength, Intensity)
 * - UPRtek MK350 / PG200N uSpectrum CSV / TXT exports
 * - Everfine HAAS-2000 / PMS-80 exported CSV / TXT tables
 * - OceanView / AvaSoft / SpectraWiz ASCII exports (with comment headers)
 * - Sekonic C-800 CSV exports
 * - Flicker Waveform CSV (time_ms, intensity)
 * - Analytical UV-Vis / FTIR / Raman CSV (wavenumber/wavelength, transmittance/absorbance)
 * - Unified JSON Bundle (Optical + Flicker + Display + Analytical + Metadata)
 */

/**
 * Parse raw CSV / TXT text into structured spectral data and extracted metadata.
 */
export function parseSpectralText(text, filename = '') {
  // Strip UTF-8 BOM if present (common in Torch Bearer / Windows CSV exports)
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }

  const lines = trimmed.split(/\r?\n/);
  const metadata = {};
  const electrical = {};
  const pairs = [];
  let xHeader = '', yHeader = '';
  let isTorchBearer = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Comment or key:value metadata lines (# Key: Value, or Key,Value where first col isn't a number)
    const cleanLine = line.replace(/^[#;]+\s*/, '');
    const cols = cleanLine.split(/[\t,;]+/).map(s => s.trim()).filter(Boolean);

    // Check if first two tokens are numeric (spectral data row)
    if (cols.length >= 2 && isFiniteNumber(cols[0]) && isFiniteNumber(cols[1])) {
      pairs.push([Number(cols[0]), Number(cols[1])]);
      continue;
    }

    // Extract key-value metadata if present (colon or comma)
    const kvMatch = cleanLine.match(/^([^:=,\t]+?)\s*[:=,\t]\s*(.+)$/);
    if (kvMatch) {
      const k = kvMatch[1].trim().toLowerCase();
      const v = kvMatch[2].trim();
      if (k.includes('exposure time')) {
        metadata.integrationTimeMs = `${v} ms`;
        isTorchBearer = true;
      } else if (k.includes('exposure status')) {
        metadata.exposureStatus = v;
        isTorchBearer = true;
      } else if (k.includes('medical') || k.includes('醫材')) metadata.medicalDeviceType = v.toLowerCase();
      else if (k.includes('uniformity') || k === 'g2') metadata.uniformityG2 = parseFloat(v);
      else if (k.includes('declared irradiance')) metadata.declaredIrradiance_mW_cm2 = parseFloat(v);
      else if (k.includes('sample') || k.includes('model') || k.includes('樣品') || k.includes('型號')) metadata.sampleName = v;
      else if (k.includes('manufacturer') || k.includes('client') || k.includes('廠商') || k.includes('委託')) metadata.client = v;
      else if (k.includes('instrument') || k.includes('device') || k.includes('儀器')) metadata.instrument = v;
      else if (k.includes('serial') || k.includes('序號')) metadata.serialNumber = v;
      else if (k.includes('calibration') || k.includes('校正')) metadata.calibrationDate = v;
      else if (k.includes('integration') || k.includes('積分時間')) metadata.integrationTimeMs = parseFloat(v) || v;
      else if (k.includes('temp') || k.includes('溫度')) metadata.temperatureC = v;
      else if (k.includes('humid') || k.includes('濕度')) metadata.humidityPct = v;
      else if (k.includes('voltage') || k === 'v' || k === 'u') electrical.voltageV = parseFloat(v);
      else if (k.includes('current') || k === 'i') electrical.currentA = parseFloat(v);
      else if (k.includes('power factor') || k === 'pf') electrical.powerFactor = parseFloat(v);
      else if (k.includes('power') || k === 'p' || k.includes('watt')) electrical.powerW = parseFloat(v);
      else if (k.includes('flux') || k.includes('lumen')) electrical.luminousFluxLm = parseFloat(v);
      else if (k.includes('lux') || k.includes('illuminance')) metadata.photopicLuxOverride = parseFloat(v);
      else if (k.includes('technique') || k.includes('技術')) metadata.analyticalTechnique = v;
      else if (k.includes('domain') || k.includes('mode') || k.includes('模式')) metadata.domainHint = v;
      else if (k.includes('wavelength') || k.includes('wavenumber') || k.includes('time') || k.includes('raman')) {
        xHeader = cols[0] || '';
        yHeader = cols[1] || '';
        if (yHeader.toLowerCase().includes('spectral_data')) isTorchBearer = true;
      }
    }
  }

  if (isTorchBearer) {
    if (!metadata.instrument) metadata.instrument = 'Torch Bearer 盜火者微型光譜儀 (340–1020 nm)';
    // Auto-extract device SN and timestamp from Torch Bearer filename: e.g. B42B4K10234CBPD-432-0202_20261231140517221.csv
    const fnMatch = filename.match(/^([A-Z0-9-]+)_(\d{4})(\d{2})(\d{2})(\d{6,9})\./i);
    if (fnMatch) {
      if (!metadata.serialNumber) metadata.serialNumber = fnMatch[1];
      if (!metadata.testDate) metadata.testDate = `${fnMatch[2]}-${fnMatch[3]}-${fnMatch[4]}`;
      if (!metadata.sampleName) metadata.sampleName = `Torch Bearer 量測樣品 (${fnMatch[1]})`;
    }
  }

  if (pairs.length < 3) {
    throw new Error(`無法從檔案 "${filename}" 解析出足夠的光譜數值列（僅找到 ${pairs.length} 筆）。`);
  }

  const xs = pairs.map(p => p[0]);
  const ys = pairs.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const xh = xHeader.toLowerCase();
  const yh = yHeader.toLowerCase();

  // Auto-detect data type: Flicker waveform vs Analytical FTIR/Raman/UV-Vis vs Optical SPD
  if (xh.includes('time') || xh.includes('ms') || filename.toLowerCase().includes('flicker')) {
    return {
      kind: 'flicker',
      metadata,
      waveform: pairs.map(([t_ms, val]) => ({ t_ms, val }))
    };
  }

  if (
    xh.includes('cm-1') || xh.includes('cm^-1') || xh.includes('wavenumber') || xh.includes('raman') ||
    maxX > 1500 ||
    (metadata.analyticalTechnique && ['FTIR', 'RAMAN', 'UV-VIS'].includes(metadata.analyticalTechnique.toUpperCase())) ||
    filename.toLowerCase().match(/(ftir|raman|uvvis|uv-vis)/)
  ) {
    let technique = metadata.analyticalTechnique || 'FTIR';
    if (xh.includes('raman') || filename.toLowerCase().includes('raman')) technique = 'RAMAN';
    else if (maxX <= 1100 && (yh.includes('abs') || filename.toLowerCase().includes('uv'))) technique = 'UV-VIS';

    return {
      kind: 'analytical',
      metadata,
      analytical: {
        technique,
        x: xs,
        y: ys,
        xUnit: xHeader || (technique === 'UV-VIS' ? 'nm' : 'cm⁻¹'),
        yUnit: yHeader || (technique === 'FTIR' ? '%T' : (technique === 'UV-VIS' ? 'Abs (AU)' : 'Counts'))
      }
    };
  }

  // Standard Optical SPD (nm vs intensity/irradiance) — ensure sorted ascending by wavelength
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  return {
    kind: 'optical',
    metadata,
    electrical: Object.keys(electrical).length ? electrical : null,
    spd: {
      wl: sorted.map(p => p[0]),
      val: sorted.map(p => p[1]),
      unit: yHeader || 'W/(m²·nm)'
    }
  };
}

function isFiniteNumber(str) {
  if (typeof str !== 'string' || str === '') return false;
  const n = Number(str);
  return Number.isFinite(n);
}
