/**
 * Generates physically realistic sample spectral datasets for all 6 spectrometer domains.
 */

import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('samples');
fs.mkdirSync(OUT, { recursive: true });

const gauss = (x, mu, sig, amp) => amp * Math.exp(-0.5 * ((x - mu) / sig) ** 2);

// 1. High-CRI 4000K Full-Spectrum White LED (380..780nm @ 1nm) + Electrical metadata
{
  const lines = [
    '# Sample: ProLux SunLike 4000K Ra97 LED 商業筒燈 (18W)',
    '# Client: 光電研發中心 Lighting R&D',
    '# Instrument: High-Accuracy Array Spectroradiometer + 1.5m Integrating Sphere',
    '# Serial: HAAS-2026-0419',
    '# Calibration: 2026-08-01 (NIST/PTB Traceable)',
    '# Integration Time: 16.5 ms',
    '# Temperature: 25.0 ± 0.5 °C',
    '# Humidity: 48 %RH',
    '# Voltage: 110.2',
    '# Current: 0.168',
    '# Power: 18.15',
    '# Power Factor: 0.980',
    '# Flux: 1965.4',
    '# Lux: 650.0',
    'Wavelength(nm),Irradiance(W/m2/nm)'
  ];
  for (let w = 380; w <= 780; w += 1) {
    // Violet-pumped + blue-cyan-green-red phosphor full spectrum (~4000K, Ra>95, R9>85)
    const v =
      gauss(w, 418, 12, 0.0042) +
      gauss(w, 452, 14, 0.0098) +
      gauss(w, 495, 24, 0.0072) +
      gauss(w, 550, 42, 0.0145) +
      gauss(w, 615, 38, 0.0185) +
      gauss(w, 660, 28, 0.0085) +
      gauss(w, 710, 35, 0.0022);
    lines.push(`${w},${v.toFixed(6)}`);
  }
  fs.writeFileSync(path.join(OUT, '01_led_full_lighting.csv'), lines.join('\n'), 'utf8');
}

// 1b. Flicker Waveform CSV (10 kHz sampling, 100 ms duration, mild 120 Hz driver ripple ~3.8%)
{
  const lines = [
    '# Sample: ProLux SunLike 4000K LED Driver Waveform',
    'Time(ms),Intensity(a.u.)'
  ];
  const fsHz = 10000;
  const n = 1000; // 100 ms
  for (let i = 0; i < n; i++) {
    const tMs = (i / fsHz) * 1000;
    const tSec = tMs / 1000;
    const val = 1.0 + 0.036 * Math.sin(2 * Math.PI * 120 * tSec) + 0.006 * Math.sin(2 * Math.PI * 240 * tSec + 0.4);
    lines.push(`${tMs.toFixed(2)},${val.toFixed(5)}`);
  }
  fs.writeFileSync(path.join(OUT, '01_led_flicker_waveform.csv'), lines.join('\n'), 'utf8');
}

// 2. Cinema 5600K COB Studio Light (High TLCI & High SSI)
{
  const lines = [
    '# Sample: CinePro 300D Daylight 5600K COB 影視主燈',
    '# Client: 影視器材光學實驗室',
    '# Instrument: Sekonic / UPRtek CV600 Reference Mode',
    '# Serial: CV-2026-1024',
    '# Integration Time: 8.2 ms',
    '# Lux: 2450.0',
    'Wavelength(nm),Irradiance(W/m2/nm)'
  ];
  for (let w = 380; w <= 780; w += 1) {
    // Daylight-matched cinema phosphor blend (~5550K)
    const v =
      gauss(w, 420, 18, 0.022) +
      gauss(w, 455, 16, 0.046) +
      gauss(w, 495, 28, 0.038) +
      gauss(w, 545, 42, 0.048) +
      gauss(w, 608, 40, 0.045) +
      gauss(w, 658, 32, 0.024) +
      gauss(w, 710, 40, 0.008);
    lines.push(`${w},${v.toFixed(6)}`);
  }
  fs.writeFileSync(path.join(OUT, '02_cinema_cob_5600k.csv'), lines.join('\n'), 'utf8');
}

// 3. Horticulture Full-Spectrum + Deep Red 660nm + Far-Red 730nm Grow Light (350..800nm)
{
  const lines = [
    '# Sample: AgroMax QuantumBar 640W 植物工廠全光譜生長燈',
    '# Client: 智慧溫室農業光配方部門',
    '# Instrument: UPRtek PG200N Spectral PAR Meter (350-800nm)',
    '# Serial: PG200-2026-088',
    '# Power: 640.0',
    '# Flux: 96500.0',
    'Wavelength(nm),Irradiance(W/m2/nm)'
  ];
  for (let w = 350; w <= 800; w += 1) {
    const v =
      gauss(w, 385, 10, 0.045) +   // UV-A boost
      gauss(w, 450, 12, 0.880) +   // Royal Blue 450nm
      gauss(w, 545, 48, 0.560) +   // White phosphor mid-band
      gauss(w, 600, 35, 0.420) +   // Broad warm phosphor
      gauss(w, 660, 11, 1.950) +   // Hyper Red 660nm peak
      gauss(w, 730, 14, 0.280);    // Far-Red 730nm Emerson enhancement
    lines.push(`${w},${v.toFixed(6)}`);
  }
  fs.writeFileSync(path.join(OUT, '03_horticulture_fullspec.csv'), lines.join('\n'), 'utf8');
}

// 4. OLED Reference Monitor Bundle (JSON: White SPD + RGB Primaries + Grayscale + 24 ColorChecker ΔE2000)
{
  const wl = [], val = [];
  for (let w = 380; w <= 780; w += 2) {
    wl.push(w);
    // Narrow-band QD-OLED RGB white spectrum (D65)
    const v =
      gauss(w, 455, 11, 0.0152) +
      gauss(w, 532, 14, 0.0148) +
      gauss(w, 628, 13, 0.0155);
    val.push(+v.toFixed(6));
  }
  const bundle = {
    kind: 'bundle',
    metadata: {
      reportTitle: '顯示器光譜與色準校正檢驗報告',
      sampleName: 'ProArt QD-OLED 32" 4K 參考監視器',
      sampleId: 'DISP-OLED-32U',
      client: '顯示器色彩工程部',
      instrument: 'Konica Minolta CS-2000A Spectroradiometer',
      serialNumber: 'CS2K-2026-309',
      calibrationDate: '2026-07-10 (JIS Z 8724 / NIST)'
    },
    spd: { wl, val, unit: 'W/(sr·m²·nm)' },
    display: {
      panelType: 'QD-OLED (10-bit, 120Hz)',
      apertureDeg: '1.0° (量測距離 500 mm)',
      observer: 'CIE 1931 2°',
      targetGamma: 2.2,
      peakLuminanceNits: 251.4,
      blackLuminanceNits: 0.0005,
      primaries: {
        R: [0.692, 0.305],
        G: [0.228, 0.728],
        B: [0.144, 0.052]
      },
      grayscale: [
        { ire: 0,   nits: 0.0005 },
        { ire: 10,  nits: 1.58 },
        { ire: 20,  nits: 7.25 },
        { ire: 30,  nits: 17.8 },
        { ire: 40,  nits: 33.4 },
        { ire: 50,  nits: 54.6 },
        { ire: 60,  nits: 81.2 },
        { ire: 70,  nits: 114.5 },
        { ire: 80,  nits: 153.8 },
        { ire: 90,  nits: 199.6 },
        { ire: 100, nits: 251.4 }
      ],
      colorPatches: [
        { name: 'Dark Skin',     hex: '#735244', dE2000: 0.72 },
        { name: 'Light Skin',    hex: '#c29682', dE2000: 0.58 },
        { name: 'Blue Sky',      hex: '#627a9d', dE2000: 0.84 },
        { name: 'Foliage',       hex: '#576c43', dE2000: 0.91 },
        { name: 'Blue Flower',   hex: '#8580b1', dE2000: 1.12 },
        { name: 'Bluish Green',  hex: '#67bdaa', dE2000: 0.66 },
        { name: 'Orange',        hex: '#d67e2c', dE2000: 0.95 },
        { name: 'Purplish Blue', hex: '#505ba6', dE2000: 1.24 },
        { name: 'Moderate Red',  hex: '#c15a63', dE2000: 0.88 },
        { name: 'Purple',        hex: '#5e3c6c', dE2000: 1.35 },
        { name: 'Yellow Green',  hex: '#9dbc40', dE2000: 0.61 },
        { name: 'Orange Yellow', hex: '#e0a32e', dE2000: 0.79 },
        { name: 'Blue',          hex: '#383d96', dE2000: 1.48 },
        { name: 'Green',         hex: '#469449', dE2000: 0.82 },
        { name: 'Red',           hex: '#af363c', dE2000: 1.05 },
        { name: 'Yellow',        hex: '#e7c71f', dE2000: 0.54 },
        { name: 'Magenta',       hex: '#bb5695', dE2000: 1.16 },
        { name: 'Cyan',          hex: '#0885a1', dE2000: 0.93 },
        { name: 'White 9.5',     hex: '#f3f3f2', dE2000: 0.42 },
        { name: 'Neutral 8',     hex: '#c8c8c8', dE2000: 0.39 },
        { name: 'Neutral 6.5',   hex: '#a0a0a0', dE2000: 0.45 },
        { name: 'Neutral 5',     hex: '#7a7a79', dE2000: 0.51 },
        { name: 'Neutral 3.5',   hex: '#555555', dE2000: 0.63 },
        { name: 'Black 2',       hex: '#343434', dE2000: 0.48 }
      ]
    }
  };
  fs.writeFileSync(path.join(OUT, '04_oled_display_bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');
}

// 5. Analytical ATR-FTIR Polymer Film (PET Polyethylene Terephthalate, 4000..400 cm^-1)
{
  const lines = [
    '# Sample: 光學級 PET 聚酯保護膜 (Batch #2026-P08)',
    '# Client: 高分子材料分析實驗室',
    '# Instrument: Thermo Scientific Nicolet iS50 ATR-FTIR',
    '# Serial: FTIR-IS50-882',
    '# Technique: FTIR',
    'Wavenumber(cm-1),Transmittance(%T)'
  ];
  for (let wn = 4000; wn >= 400; wn -= 4) {
    // Realistic PET characteristic absorption bands (dips in %T)
    let T = 96.5 - 0.0012 * (4000 - wn);
    T -= gauss(wn, 2968, 22, 18);  // C-H stretching
    T -= gauss(wn, 1716, 16, 68);  // Strong C=O ester carbonyl
    T -= gauss(wn, 1505, 14, 22);  // Aromatic ring C=C
    T -= gauss(wn, 1409, 15, 28);  // Aromatic ring / CH2
    T -= gauss(wn, 1244, 20, 62);  // Strong C-O-C ester stretching
    T -= gauss(wn, 1096, 18, 55);  // C-O stretching
    T -= gauss(wn, 1018, 14, 34);  // Aromatic in-plane
    T -= gauss(wn, 872,  12, 32);  // Para-substituted aromatic C-H
    T -= gauss(wn, 724,  12, 58);  // Strong aromatic C-H out-of-plane
    lines.push(`${wn},${Math.max(5, T).toFixed(2)}`);
  }
  fs.writeFileSync(path.join(OUT, '05_analytical_ftir_polymer.csv'), lines.join('\n'), 'utf8');
}

// 6. Analytical XRF / OES Alloy Verification (AISI 316L Stainless Steel, ISO/IEC 17025)
{
  const bundle = {
    kind: 'analytical',
    metadata: {
      reportTitle: '金屬材料元素成分分析檢驗報告 (ISO/IEC 17025)',
      sampleName: '精密閥體法蘭毛坯 (Lot #SS-2026-316L)',
      sampleId: 'MAT-316L-09',
      client: '精密機械品保部',
      instrument: 'Bruker S8 TIGER WDXRF / Optical Emission Spectrometer',
      serialNumber: 'XRF-S8-4410',
      calibrationDate: '2026-05-20 (NIST SRM 1155a 溯源有效)'
    },
    analytical: {
      technique: 'XRF',
      standardMethod: 'ISO 14707 / ASTM E572 (WDXRF 合金定量分析)',
      samplingMode: '真空模式 (Vacuum), 34mm 光闌, 拋光表面',
      alloyGrade: 'AISI 316L / UNS S31603 不鏽鋼',
      decisionRule: 'Simple Acceptance (ILAC-G8:09/2019, k=2, 95% 信賴區間)',
      elements: [
        { symbol: 'Cr', name: '鉻 Chromium',   value: 16.84, unit: 'wt%', uncertainty: 0.08,  lod: '0.005', min: 16.00, max: 18.00 },
        { symbol: 'Ni', name: '鎳 Nickel',     value: 10.62, unit: 'wt%', uncertainty: 0.06,  lod: '0.005', min: 10.00, max: 14.00 },
        { symbol: 'Mo', name: '鉬 Molybdenum', value: 2.18,  unit: 'wt%', uncertainty: 0.03,  lod: '0.003', min: 2.00,  max: 3.00  },
        { symbol: 'Mn', name: '錳 Manganese',  value: 1.42,  unit: 'wt%', uncertainty: 0.02,  lod: '0.005', min: null,  max: 2.00  },
        { symbol: 'Si', name: '矽 Silicon',    value: 0.48,  unit: 'wt%', uncertainty: 0.015, lod: '0.010', min: null,  max: 0.75  },
        { symbol: 'C',  name: '碳 Carbon',     value: 0.021, unit: 'wt%', uncertainty: 0.003, lod: '0.002', min: null,  max: 0.030 },
        { symbol: 'P',  name: '磷 Phosphorus', value: 0.028, unit: 'wt%', uncertainty: 0.003, lod: '0.002', min: null,  max: 0.045 },
        { symbol: 'S',  name: '硫 Sulfur',     value: 0.012, unit: 'wt%', uncertainty: 0.002, lod: '0.002', min: null,  max: 0.030 },
        { symbol: 'Fe', name: '鐵 Iron',       value: 68.40, unit: 'wt%', uncertainty: 0.15,  lod: '0.010', min: null,  max: null  }
      ]
    }
  };
  fs.writeFileSync(path.join(OUT, '06_analytical_xrf_alloy.json'), JSON.stringify(bundle, null, 2), 'utf8');
}

// 7. Medical Surgical Luminaire (IEC 60601-2-41:2021 Ed.3 — 340..1020nm, 4200K, Ra~97, R9>92, Ec~120,000 lx, Ee~405 W/m^2, Ee/Ec~3.35)
{
  const lines = [
    '# Sample: MedLux OR-160 無影手術燈 (1m 中心量測)',
    '# Client: 生醫器材光學檢測實驗室 (醫材系)',
    '# Instrument: Torch Bearer / Reference Array Spectroradiometer (340-1020nm)',
    '# Serial: MED-OR160-01',
    '# Medical Device: surgical',
    'Wavelength(nm),Irradiance(W/m2/nm)'
  ];
  for (let w = 340; w <= 1020; w += 1) {
    // 100% physically self-consistent surgical LED irradiance (W/m2/nm) -> Ec ~120,000 lx, Ee ~405 W/m2, Ee/Ec ~3.35
    const v = 0.69 * (
      gauss(w, 448, 15, 1.35) +
      gauss(w, 492, 28, 1.05) +
      gauss(w, 550, 44, 1.62) +
      gauss(w, 610, 38, 1.68) +
      gauss(w, 658, 28, 1.72)
    );
    lines.push(`${w},${v.toFixed(6)}`);
  }
  fs.writeFileSync(path.join(OUT, '07_medical_surgical_light.csv'), lines.join('\n'), 'utf8');
}

// 8. Medical Infant Bilirubin Phototherapy Equipment (IEC 60601-2-50 — 458nm Blue LED, Ebi ~2.4 mW/cm^2, G2=0.68)
{
  const lines = [
    '# Sample: NeoBlue Pro 新生兒黃疸光療箱 (距床面 40 cm)',
    '# Client: 生醫器材光學檢測實驗室 (醫材系)',
    '# Instrument: Torch Bearer / Reference Spectroradiometer (340-1020nm)',
    '# Serial: MED-NB458-02',
    '# Medical Device: phototherapy',
    '# Uniformity G2: 0.68',
    'Wavelength(nm),Irradiance(W/m2/nm)'
  ];
  for (let w = 340; w <= 1020; w += 1) {
    // Narrow-band bilirubin-targeted 458 nm LED (integral 400-550nm ~= 24 W/m^2 = 2.4 mW/cm^2; AAP 430-490nm ~= 39 uW/cm^2/nm)
    const v = gauss(w, 458, 10.5, 0.92);
    lines.push(`${w},${v.toFixed(6)}`);
  }
  fs.writeFileSync(path.join(OUT, '08_medical_infant_phototherapy.csv'), lines.join('\n'), 'utf8');
}

// 9. Medical Pulse Oximeter Dual-Wavelength Emitter (ISO 80601-2-61 — 660nm Red + 940nm NIR, 340..1020nm!)
{
  const lines = [
    '# Sample: SpO2-Dual 脈搏血氧儀指夾式雙波長發光模組 (660nm + 940nm)',
    '# Client: 生醫器材光學檢測實驗室 (醫材系)',
    '# Instrument: Torch Bearer Micro Spectrometer (340-1020 nm)',
    '# Serial: MED-OXI-660940',
    '# Medical Device: oximeter',
    'Wavelength(nm),Irradiance(W/m2/nm)'
  ];
  for (let w = 340; w <= 1020; w += 1) {
    // Realistic Red 660nm LED (FWHM ~18nm) + NIR 940nm LED (FWHM ~36nm)
    const v =
      gauss(w, 660, 7.6, 0.28) +
      gauss(w, 940, 15.2, 0.22);
    lines.push(`${w},${v.toFixed(6)}`);
  }
  fs.writeFileSync(path.join(OUT, '09_medical_pulse_oximeter_660_940.csv'), lines.join('\n'), 'utf8');
}

console.log('✔ 已產生 9 大領域範例數據（含 3 份醫材系專科標準示範）於 samples/ 目錄。');
