/**
 * Metrological & Functional Verification Suite for SpectroReport Pro
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WL_380_780_5NM, planckSPD, daylightSPD } from '../src/core/standards.mjs';
import { computeXYZ, computeCCTAndDuv } from '../src/core/colorimetry.mjs';
import { computeCRI, computeTM30 } from '../src/core/rendition.mjs';
import { computeCIES026, computeFlicker } from '../src/core/photobiology.mjs';
import { computeSSI, computeHorticultureMetrics, computeDisplayMetrics } from '../src/core/specialized.mjs';
import { parseSpectralText } from '../src/core/parsers.mjs';
import { analyzeSpectrometerData, averageParsedSpectra } from '../src/core/engine.mjs';
import { renderHTMLReport } from '../src/render/htmlReport.mjs';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✔ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✘ ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('=== SpectroReport Pro 演算法精確度驗證 ===');

test('CIE 1931 Equal Energy E (x=0.3333, y=0.3333)', () => {
  const ones = WL_380_780_5NM.map(() => 1);
  const c = computeXYZ(WL_380_780_5NM, ones);
  assert.ok(Math.abs(c.x - 0.3333) < 0.001, `x=${c.x}`);
  assert.ok(Math.abs(c.y - 0.3333) < 0.001, `y=${c.y}`);
});

test('CIE D65 Daylight (x≈0.3127, y≈0.3290, CCT≈6504K, CRI=100, TM-30 Rf=100, S026 DER=1.000)', () => {
  const d65 = daylightSPD(WL_380_780_5NM, 6504);
  const c = computeXYZ(WL_380_780_5NM, d65);
  const { cct, duv } = computeCCTAndDuv(c.u, c.v);
  assert.ok(Math.abs(c.x - 0.3127) < 0.0015, `D65 x=${c.x}`);
  assert.ok(Math.abs(c.y - 0.3290) < 0.0015, `D65 y=${c.y}`);
  assert.ok(Math.abs(cct - 6504) < 30, `D65 CCT=${cct}`);
  assert.ok(Math.abs(duv - 0.0032) < 0.0008, `D65 Duv=${duv}`);

  const cri = computeCRI(WL_380_780_5NM, d65, cct);
  assert.ok(cri.ra > 99.8, `D65 CRI Ra=${cri.ra}`);

  const tm30 = computeTM30(WL_380_780_5NM, d65, cct);
  assert.ok(tm30.rf > 99.5, `D65 TM-30 Rf=${tm30.rf}`);
  assert.ok(Math.abs(tm30.rg - 100) < 0.5, `D65 TM-30 Rg=${tm30.rg}`);

  const s026 = computeCIES026(WL_380_780_5NM, d65, 500);
  assert.ok(Math.abs(s026.melanopicDER - 1.0) < 0.005, `D65 DER=${s026.melanopicDER}`);
  assert.ok(Math.abs(s026.melanopicEDI - 500) < 3, `D65 EDI=${s026.melanopicEDI}`);
});

test('CIE Illuminant A / Planckian 2856K (CCT=2856K, Duv≈0, CRI Ra=100)', () => {
  const spdA = planckSPD(WL_380_780_5NM, 2856);
  const c = computeXYZ(WL_380_780_5NM, spdA);
  const { cct, duv } = computeCCTAndDuv(c.u, c.v);
  assert.ok(Math.abs(cct - 2856) < 4, `Illum A CCT=${cct}`);
  assert.ok(Math.abs(duv) < 0.0002, `Illum A Duv=${duv}`);
  const cri = computeCRI(WL_380_780_5NM, spdA, cct);
  assert.ok(cri.ra > 99.9, `Illum A CRI Ra=${cri.ra}`);
});

test('AMPAS SSI Self-Similarity Identity (D55=100, 3200K=100)', () => {
  const wl = Array.from({ length: 401 }, (_, i) => 380 + i);
  const d55 = daylightSPD(wl, 5500);
  const p32 = planckSPD(wl, 3200);
  assert.equal(computeSSI(wl, d55, 'D55').ssi, 100);
  assert.equal(computeSSI(wl, p32, '3200K').ssi, 100);
});

test('Flicker Engine: DC=0% PASS vs 100Hz 50% Ripple FAIL', () => {
  const dc = Array.from({ length: 500 }, (_, i) => ({ t_ms: i * 0.1, val: 1.0 }));
  const rDC = computeFlicker(dc);
  assert.equal(rDC.percentFlicker, 0);
  assert.equal(rDC.euPass, true);

  const ac = Array.from({ length: 1000 }, (_, i) => ({
    t_ms: i * 0.1,
    val: 1.0 + 0.5 * Math.sin(2 * Math.PI * 100 * (i * 0.0001))
  }));
  const rAC = computeFlicker(ac);
  assert.ok(Math.abs(rAC.percentFlicker - 50) < 0.5, `PF=${rAC.percentFlicker}`);
  assert.ok(Math.abs(rAC.dominantFreqHz - 100) < 2, `Freq=${rAC.dominantFreqHz}`);
  assert.ok(rAC.svm > 1.0, `SVM=${rAC.svm}`);
  assert.equal(rAC.euPass, false);
});

test('Horticulture Photon Physics: 1 W/m² @ 555nm ≈ 4.639 μmol·m⁻²·s⁻¹', () => {
  const wl = Array.from({ length: 401 }, (_, i) => 380 + i);
  const val = wl.map(w => (w === 555 ? 1.0 : 0));
  const h = computeHorticultureMetrics(wl, val);
  assert.ok(Math.abs(h.ppfd - 4.6394) < 0.02, `PPFD=${h.ppfd}`);
});

test('Display Gamut Exact Clipping: DCI-P3 Primaries -> 100% DCI-P3 & 100% sRGB', () => {
  const d = computeDisplayMetrics({
    primaries: { R: [0.680, 0.320], G: [0.265, 0.690], B: [0.150, 0.060] }
  });
  const p3 = d.gamuts.find(g => g.name === 'DCI-P3');
  const srgb = d.gamuts.find(g => g.name === 'sRGB / Rec.709');
  assert.ok(Math.abs(p3.coveragePct - 100) < 0.1, `P3=${p3.coveragePct}`);
  assert.ok(srgb.coveragePct > 99.5, `sRGB=${srgb.coveragePct}`);
});

test('End-to-End Sample Parsing & Analysis (LED + FTIR + XRF)', () => {
  if (!fs.existsSync('samples/01_led_full_lighting.csv')) throw new Error('Samples not generated yet');
  const led = analyzeSpectrometerData(parseSpectralText(fs.readFileSync('samples/01_led_full_lighting.csv', 'utf8'), '01.csv'));
  assert.ok(led.lighting.cct > 3500 && led.lighting.cct < 4500, `LED CCT=${led.lighting.cct}`);
  assert.ok(led.lighting.cri.ra > 92, `LED Ra=${led.lighting.cri.ra}`);

  const ftir = analyzeSpectrometerData(parseSpectralText(fs.readFileSync('samples/05_analytical_ftir_polymer.csv', 'utf8'), '05_ftir.csv'));
  assert.ok(ftir.analytical.peaks.some(p => Math.abs(p.x - 1716) < 12), 'FTIR should detect PET C=O peak near 1716 cm^-1');

  const xrf = analyzeSpectrometerData(parseSpectralText(fs.readFileSync('samples/06_analytical_xrf_alloy.json', 'utf8'), '06_xrf.json'));
  assert.equal(xrf.analytical.verdict, 'PASS');
});

test('Torch Bearer Native CSV Format (UTF-8 BOM, exposure time/status, 340-1020nm, Anomaly Detection)', () => {
  const tbCsv = `\uFEFFexposure time(ms),0.2\r\nexposure status: normal\r\nwavelength(nm), spectral_data(W/m²/nm)\r\n` +
    Array.from({ length: 681 }, (_, i) => `${340 + i},${340 + i === 647 ? '1.5678e+30' : '0'}`).join('\r\n');
  const parsed = parseSpectralText(tbCsv, 'torchbearer.csv');
  assert.equal(parsed.metadata.integrationTimeMs, '0.2 ms');
  assert.equal(parsed.metadata.exposureStatus, 'normal');
  assert.ok(parsed.metadata.instrument.includes('Torch Bearer'));
  assert.equal(parsed.spd.wl[0], 340);
  assert.equal(parsed.spd.wl[parsed.spd.wl.length - 1], 1020);
  const rpt = analyzeSpectrometerData(parsed);
  assert.equal(rpt.overallVerdict, 'INVALID');
  assert.ok(rpt.dataWarnings.length >= 2, 'Should flag both overflow spike and sparse zeros');
});

test('Multi-Shot Repeatability Averaging & Dual-Spectrum A/B Comparison & Summary Preset', () => {
  const s1 = parseSpectralText(fs.readFileSync('samples/01_led_full_lighting.csv', 'utf8'), 'shot1.csv');
  const s2 = structuredClone(s1);
  s2.spd.val = s2.spd.val.map(v => v * 1.005); // +0.5% intensity variation
  const s3 = structuredClone(s1);
  s3.spd.val = s3.spd.val.map(v => v * 0.996); // -0.4% intensity variation

  const avg = averageParsedSpectra([s1, s2, s3]);
  assert.equal(avg.repeatability.count, 3);
  assert.equal(avg.repeatability.pass, true);
  assert.ok(avg.repeatability.luxRsdPct < 1.0, `RSD=${avg.repeatability.luxRsdPct}`);

  const base = parseSpectralText(fs.readFileSync('samples/02_cinema_cob_5600k.csv', 'utf8'), 'base.csv');
  const rpt = analyzeSpectrometerData(avg, { preset: 'summary', baselineInput: base });
  assert.ok(rpt.comparison && Math.abs(rpt.comparison.deltaCCT) > 1000, 'Should compute A/B ΔCCT');
  const html = renderHTMLReport(rpt);
  const pageCount = (html.match(/<section class="a4-page">/g) || []).length;
  assert.equal(pageCount, 1, `Summary preset must render exactly 1 A4 page, got ${pageCount}`);
});

test('Medical Device Standards: IEC 60601-2-41 Surgical, IEC 60601-2-50 Phototherapy, ISO 80601-2-61 Oximeter', () => {
  const surg = analyzeSpectrometerData(
    parseSpectralText(fs.readFileSync('samples/07_medical_surgical_light.csv', 'utf8'), '07.csv'),
    { modules: ['lighting', 'hcl_safety', 'medical'], medicalDeviceType: 'surgical' }
  );
  assert.equal(surg.medical.verdict, 'PASS', `Surgical verdict=${surg.medical.verdict}`);
  assert.ok(surg.medical.extraData.eeEcRatio <= 4.4, `Ee/Ec=${surg.medical.extraData.eeEcRatio}`);

  const photo = analyzeSpectrometerData(
    parseSpectralText(fs.readFileSync('samples/08_medical_infant_phototherapy.csv', 'utf8'), '08.csv'),
    { modules: ['lighting', 'hcl_safety', 'medical'], medicalDeviceType: 'phototherapy' }
  );
  assert.equal(photo.medical.verdict, 'PASS', `Phototherapy verdict=${photo.medical.verdict}`);
  assert.ok(photo.medical.extraData.aapMeanSpectral_uW_cm2_nm >= 30, `AAP=${photo.medical.extraData.aapMeanSpectral_uW_cm2_nm}`);

  const oxi = analyzeSpectrometerData(
    parseSpectralText(fs.readFileSync('samples/09_medical_pulse_oximeter_660_940.csv', 'utf8'), '09.csv'),
    { modules: ['lighting', 'medical'], medicalDeviceType: 'oximeter' }
  );
  assert.equal(oxi.medical.verdict, 'PASS', `Oximeter verdict=${oxi.medical.verdict}`);
  assert.ok(Math.abs(oxi.medical.extraData.redPeak.peakWl - 660) <= 1);
  assert.ok(Math.abs(oxi.medical.extraData.nirPeak.peakWl - 940) <= 1);
});

console.log(`\n共通過 ${passed} 項科學驗證測試。`);
