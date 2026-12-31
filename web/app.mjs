/**
 * SpectroReport Pro — 6-Stage Interactive Web Application Controller
 */

import { parseSpectralText } from '../src/core/parsers.mjs';
import { analyzeSpectrometerData, averageParsedSpectra } from '../src/core/engine.mjs';
import { renderHTMLReport } from '../src/render/htmlReport.mjs';

const state = {
  stage: 1,
  isLocalApi: false,
  profile: {},
  currentParsed: null,
  baselineParsed: null,
  rawFiles: [],
  localFiles: [],
  customLogoDataUrl: null,
  report: null
};

const SAMPLES = {
  med_surgical: { main: '../samples/07_medical_surgical_light.csv', mods: ['lighting','hcl_safety','medical'], medType: 'surgical' },
  med_photo:    { main: '../samples/08_medical_infant_phototherapy.csv', mods: ['lighting','hcl_safety','medical'], medType: 'phototherapy' },
  med_oximeter: { main: '../samples/09_medical_pulse_oximeter_660_940.csv', mods: ['lighting','medical'], medType: 'oximeter' },
  led:     { main: '../samples/01_led_full_lighting.csv', flicker: '../samples/01_led_flicker_waveform.csv', mods: ['lighting','hcl_safety','cinema','horticulture'] },
  cinema:  { main: '../samples/02_cinema_cob_5600k.csv', mods: ['lighting','cinema'] },
  hort:    { main: '../samples/03_horticulture_fullspec.csv', mods: ['lighting','horticulture'] },
  display: { main: '../samples/04_oled_display_bundle.json', mods: ['lighting','display'] },
  ftir:    { main: '../samples/05_analytical_ftir_polymer.csv', mods: ['analytical'] },
  xrf:     { main: '../samples/06_analytical_xrf_alloy.json', mods: ['analytical'] }
};

const $ = id => document.getElementById(id);

function showToast(msg, ms = 3200) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove('show'), ms);
}

function goStage(n) {
  state.stage = Number(n);
  document.querySelectorAll('.step-btn').forEach(btn => {
    const s = Number(btn.dataset.stage);
    btn.classList.toggle('active', s === state.stage);
    btn.classList.toggle('done', s < state.stage);
  });
  document.querySelectorAll('.stage-view').forEach(v => {
    v.classList.toggle('active', Number(v.dataset.stageView) === state.stage);
  });

  const left = $('leftPane');
  const right = $('rightPane');
  if (state.stage === 6) {
    left.classList.add('wide');
    right.classList.add('hidden');
    loadArchives();
  } else {
    left.classList.remove('wide');
    right.classList.remove('hidden');
  }
}

function getSelectedModules() {
  return [...document.querySelectorAll('#moduleChecks input:checked')].map(el => el.value);
}
function setSelectedModules(mods) {
  document.querySelectorAll('#moduleChecks input').forEach(el => { el.checked = mods.includes(el.value); });
}

function gatherElectricalOverride() {
  const v = parseFloat($('elV').value);
  const i = parseFloat($('elI').value);
  const p = parseFloat($('elP').value);
  const lm = parseFloat($('elLm').value);
  if (![v, i, p, lm].some(Number.isFinite)) return null;
  return {
    voltageV: Number.isFinite(v) ? v : null,
    currentA: Number.isFinite(i) ? i : null,
    powerW: Number.isFinite(p) ? p : null,
    powerFactor: (Number.isFinite(v) && Number.isFinite(i) && Number.isFinite(p) && v * i > 0) ? Math.min(1, p / (v * i)) : null,
    luminousFluxLm: Number.isFinite(lm) ? lm : null
  };
}

function recomputeAndRender() {
  if (!state.currentParsed) return;
  const input = structuredClone(state.currentParsed);
  const elOv = gatherElectricalOverride();
  if (elOv) input.electrical = { ...(input.electrical || {}), ...elOv };

  const thresholds = {
    criRaPass: Number($('thRa').value) || 90,
    tm30RfPass: Number($('thRf').value) || 85,
    sdcmPass: Number($('thSdcm').value) || 3.0,
    svmMax: Number($('thSvm').value) || 0.4,
    pstLmMax: Number($('thPst').value) || 1.0,
    tlciPass: Number($('thTlci').value) || 85
  };

  const g2Val = parseFloat($('medG2').value);
  const declVal = parseFloat($('medDeclIrr').value);

  state.report = analyzeSpectrometerData(input, {
    profile: state.profile,
    preset: $('presetSelect').value,
    modules: getSelectedModules(),
    medicalDeviceType: $('medicalTypeSelect').value,
    uniformityG2: Number.isFinite(g2Val) ? g2Val : undefined,
    declaredIrradiance_mW_cm2: Number.isFinite(declVal) ? declVal : undefined,
    baselineInput: state.baselineParsed,
    logoDataUrl: state.customLogoDataUrl,
    labName: $('profLabName').value || undefined,
    accreditation: $('profAccred').value || undefined,
    sampleName: $('metaSample').value || undefined,
    sampleId: $('metaSampleId').value || undefined,
    client: $('metaClient').value || undefined,
    instrument: $('metaInst').value || undefined,
    operator: $('metaOp').value || undefined,
    reviewer: $('metaRev').value || undefined,
    approver: $('metaApp').value || undefined,
    thresholds
  });

  // Update live preview iframe
  const html = renderHTMLReport(state.report, { embedToolbar: false });
  $('previewFrame').srcdoc = html;

  // Update Top Verdict Pill
  const v = state.report.overallVerdict;
  const pill = $('navVerdict');
  pill.textContent = `${state.report.meta.reportId} ｜ 判定：${v}`;
  pill.className = 'pill ' + (v === 'PASS' ? 'pill-pass' : (v === 'REVIEW' ? 'pill-warn' : 'pill-fail'));

  // Update preview bar
  $('previewStatus').textContent = `${state.report.meta.sampleName} — ${state.report.complianceBadges.map(b => b.label).join(' ｜ ')}`;

  // Update Stage 4 QA & KPI Dashboard
  updateStage4Dashboard();
}

function updateStage4Dashboard() {
  const r = state.report;
  if (!r) return;

  if (r.dataWarnings.length) {
    $('qaGateBox').innerHTML = `<div class="alert"><b>⚠️ 偵測到原始光譜異常 (${r.overallVerdict})：</b><ul style="margin:5px 0 0 16px;padding:0;">${r.dataWarnings.map(w => `<li>${w}</li>`).join('')}</ul></div>`;
  } else {
    $('qaGateBox').innerHTML = `<div class="alert ok">✔ <b>原始光譜健康檢查通過</b>：波長覆蓋 ${r.spdRaw ? `${r.spdRaw.minWl}–${r.spdRaw.maxWl} nm` : '分析光譜'}，曝光狀態正常（${r.meta.integrationTimeMs}），無非物理溢位或全零異常。</div>`;
  }

  const cards = [];
  if (r.lighting) {
    const L = r.lighting;
    cards.push({ lbl: '相關色溫 CCT', val: `${Math.round(L.cct)} K`, sub: `Duv ${L.duv >= 0 ? '+' : ''}${L.duv.toFixed(4)}` });
    cards.push({ lbl: '照度 Lux', val: `${L.color.illuminanceLux.toFixed(1)}`, sub: `${L.color.footCandles.toFixed(1)} fc` });
    cards.push({ lbl: 'CRI Ra / R9', val: `${L.cri.ra.toFixed(1)}`, sub: `R9 = ${L.cri.r9.toFixed(1)}` });
    cards.push({ lbl: 'TM-30 Rf / Rg', val: `${L.tm30.rf.toFixed(0)} / ${L.tm30.rg.toFixed(0)}`, sub: `Annex E: ${L.tm30.annexE.summary}` });
    cards.push({ lbl: '色容差 SDCM', val: `${L.sdcm.sdcm.toFixed(1)}`, sub: L.sdcm.nearestBin });
  }
  if (r.medical) {
    cards.push({ lbl: `🏥 ${r.medical.profile.name}`, val: r.medical.verdict, sub: r.medical.profile.standard });
    for (const h of r.medical.highlights.slice(0, 2)) {
      cards.push({ lbl: h.label, val: h.value, sub: h.sub });
    }
  }
  if (r.hclSafety) {
    cards.push({ lbl: 'Melanopic EDI', val: `${r.hclSafety.s026.melanopicEDI.toFixed(0)} lx`, sub: `DER ${r.hclSafety.s026.melanopicDER.toFixed(3)}` });
  }
  if (r.cinema) {
    cards.push({ lbl: 'TLCI / SSI', val: `${r.cinema.tlci.toFixed(0)} / ${r.cinema.ssiMatched}`, sub: `對照 ${r.cinema.ssiMatchedRef}` });
  }
  if (r.horticulture) {
    cards.push({ lbl: 'PPFD (400-700)', val: `${r.horticulture.ppfd.toFixed(1)}`, sub: `R:B = ${r.horticulture.rbRatio.toFixed(2)}:1` });
  }
  if (r.display) {
    cards.push({ lbl: '顯示器 ΔE2000', val: `${r.display.dEAvg?.toFixed(2) ?? '—'}`, sub: `對比 ${r.display.contrastRatio === Infinity ? '∞:1' : (r.display.contrastRatio?.toLocaleString() + ':1')}` });
  }
  if (r.analytical) {
    cards.push({ lbl: `${r.analytical.technique} 判定`, val: r.analytical.verdict, sub: r.analytical.standardMethod });
  }

  $('kpiDashboard').innerHTML = cards.slice(0, 9).map(c =>
    `<div class="kpi-card"><div class="lbl">${c.lbl}</div><div class="val">${c.val}</div><div class="sub">${c.sub}</div></div>`
  ).join('');

  let extra = '';
  if (r.repeatability) {
    extra += `<div class="alert ok" style="margin-bottom:6px;">🔁 <b>${r.repeatability.count} 次連拍重複性</b>：Lux RSD ${r.repeatability.luxRsdPct.toFixed(2)}% ｜ 最大 ΔCCT ${r.repeatability.maxDeltaCCT.toFixed(1)} K ｜ 最大 Δ(x,y) ${r.repeatability.maxDeltaXY.toFixed(4)}</div>`;
  }
  if (r.comparison) {
    extra += `<div class="alert ok" style="border-left-color:#8b5cf6;background:rgba(139,92,246,0.12);border-color:rgba(139,92,246,0.4);color:#ddd6fe;">⚖️ <b>雙光源比對 vs ${r.comparison.baselineName}</b>：ΔCCT ${r.comparison.deltaCCT >= 0 ? '+' : ''}${r.comparison.deltaCCT.toFixed(0)} K ｜ Δu'v' ${r.comparison.deltaUVPrime.toFixed(4)} ｜ ΔRa ${r.comparison.deltaRa >= 0 ? '+' : ''}${r.comparison.deltaRa.toFixed(1)}</div>`;
  }
  $('extraSummaryBox').innerHTML = extra;
}

async function loadProfile() {
  try {
    const resp = await fetch('/api/profile');
    if (resp.ok && (resp.headers.get('content-type') || '').includes('json')) {
      state.profile = await resp.json();
      state.isLocalApi = true;
    } else {
      throw new Error('static');
    }
  } catch {
    state.isLocalApi = false;
    try {
      const base = await (await fetch('../config/lab-profile.json')).json();
      const saved = JSON.parse(localStorage.getItem('spectro_lab_profile') || 'null');
      state.profile = saved ? { ...base, ...saved } : base;
    } catch { state.profile = {}; }
  }
  $('profLabName').value = state.profile.labName || '';
  $('profAccred').value = state.profile.accreditation || '';
  $('profPrefix').value = state.profile.reportIdPrefix || 'SR';
  $('metaOp').value = state.profile.defaultOperator || '光學量測工程師';
  $('metaRev').value = state.profile.defaultReviewer || '品保技術複核員';
  $('metaApp').value = state.profile.defaultApprover || '實驗室技術主管';
  const th = state.profile.thresholds || {};
  if (th.criRaPass !== undefined) $('thRa').value = th.criRaPass;
  if (th.tm30RfPass !== undefined) $('thRf').value = th.tm30RfPass;
  if (th.sdcmPass !== undefined) $('thSdcm').value = th.sdcmPass;
  if (th.svmMax !== undefined) $('thSvm').value = th.svmMax;
  if (th.pstLmMax !== undefined) $('thPst').value = th.pstLmMax;
  if (th.tlciPass !== undefined) $('thTlci').value = th.tlciPass;
}

async function saveProfile() {
  const updated = {
    ...state.profile,
    labName: $('profLabName').value,
    accreditation: $('profAccred').value,
    reportIdPrefix: $('profPrefix').value || 'SR',
    defaultOperator: $('metaOp').value,
    defaultReviewer: $('metaRev').value,
    defaultApprover: $('metaApp').value,
    thresholds: {
      ...(state.profile.thresholds || {}),
      criRaPass: Number($('thRa').value) || 90,
      tm30RfPass: Number($('thRf').value) || 85,
      sdcmPass: Number($('thSdcm').value) || 3.0,
      svmMax: Number($('thSvm').value) || 0.4,
      pstLmMax: Number($('thPst').value) || 1.0,
      tlciPass: Number($('thTlci').value) || 85
    }
  };
  if (state.isLocalApi) {
    const resp = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated)
    });
    if (resp.ok) {
      state.profile = updated;
      showToast('✔ 已永久儲存實驗室設定至 config/lab-profile.json');
      recomputeAndRender();
      return;
    }
  }
  localStorage.setItem('spectro_lab_profile', JSON.stringify(updated));
  state.profile = updated;
  showToast('✔ 已儲存實驗室設定至本機瀏覽器 (Static/Pages 模式)');
  recomputeAndRender();
}

async function scanPorts() {
  if (!state.isLocalApi) {
    $('portsResult').innerHTML = '<div class="alert">目前為純靜態線上網頁模式（GitHub Pages），無法直接讀取本機 Windows COM 串口。如需掃描 CH340/CH343 串口，請於本機執行 <code>npm run serve</code>。</div>';
    return;
  }
  $('portsResult').innerHTML = '掃描中...';
  const res = await (await fetch('/api/diagnose/ports')).json();
  if (!res.ports || res.ports.length === 0) {
    $('portsResult').innerHTML = '<div class="alert">未偵測到 USB 串口（CH340 / CH343）。若已插上盜火者光譜儀，請檢查 USB 線或驅動。</div>';
  } else {
    $('portsResult').innerHTML = res.ports.map(p =>
      `<div class="alert ok" style="margin-bottom:5px;">✔ <b>${p.Name}</b> ｜ 狀態：${p.Status}</div>`
    ).join('');
  }
}

async function loadSample(key) {
  const cfg = SAMPLES[key];
  state.baselineParsed = null;
  const mainText = await (await fetch(cfg.main)).text();
  const parsed = parseSpectralText(mainText, cfg.main.split('/').pop());
  state.rawFiles = [{ name: cfg.main.split('/').pop(), content: mainText }];
  if (cfg.flicker) {
    const flText = await (await fetch(cfg.flicker)).text();
    const flParsed = parseSpectralText(flText, cfg.flicker.split('/').pop());
    parsed.waveform = flParsed.waveform;
    state.rawFiles.push({ name: cfg.flicker.split('/').pop(), content: flText });
  }
  state.currentParsed = parsed;
  $('metaSample').value = parsed.metadata?.sampleName || '';
  $('metaInst').value = parsed.metadata?.instrument || '';
  $('elV').value = parsed.electrical?.voltageV ?? '';
  $('elI').value = parsed.electrical?.currentA ?? '';
  $('elP').value = parsed.electrical?.powerW ?? '';
  $('elLm').value = parsed.electrical?.luminousFluxLm ?? '';
  if (cfg.medType) $('medicalTypeSelect').value = cfg.medType;
  $('medG2').value = parsed.metadata?.uniformityG2 ?? '';
  $('medDeclIrr').value = parsed.metadata?.declaredIrradiance_mW_cm2 ?? '';
  $('uploadedFilesInfo').textContent = `已載入範例：${state.rawFiles.map(f => f.name).join(' + ')}`;
  setSelectedModules(cfg.mods);
  recomputeAndRender();
  showToast(`✔ 已載入範例：${parsed.metadata?.sampleName || key}`);
}

async function loadLocalFilesList(customDir = '') {
  const box = $('localFilesList');
  if (!state.isLocalApi) {
    state.localFiles = Object.entries(SAMPLES).map(([k, v]) => ({
      name: v.main.split('/').pop(),
      source: '內建範例',
      url: v.main,
      size: 8192
    }));
  } else {
    const qs = customDir ? `?dir=${encodeURIComponent(customDir)}` : '';
    try {
      const res = await (await fetch(`/api/local-files${qs}`)).json();
      state.localFiles = res.files || [];
    } catch (err) {
      box.innerHTML = `<div style="color:#fca5a5;font-size:11.5px;">掃描失敗：${err.message}</div>`;
      return;
    }
  }

  if (!state.localFiles.length) {
    box.innerHTML = '<div style="color:#94a3b8;font-size:11.5px;padding:6px;">此目錄下找不到 .csv / .txt / .json 光譜檔。</div>';
  } else {
    box.innerHTML = state.localFiles.map((f, idx) => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;background:#1e293b;border:1px solid #334155;border-radius:6px;padding:5px 8px;font-size:11.5px;">
        <div style="min-width:0;overflow:hidden;">
          <div style="font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${f.fullPath || f.url}">${f.name}</div>
          <div style="font-size:10px;color:#94a3b8;">${f.source} ｜ ${(f.size / 1024).toFixed(1)} KB</div>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          <button class="btn btn-primary" data-load-local="${idx}" style="padding:3px 8px;font-size:11px;">載入</button>
          <button class="btn" data-compare-local="${idx}" style="padding:3px 7px;font-size:11px;" title="設為 A/B 基準對照光譜">對照</button>
        </div>
      </div>`).join('');

    box.querySelectorAll('[data-load-local]').forEach(btn => {
      btn.addEventListener('click', () => loadLocalFileByIndex(Number(btn.dataset.loadLocal), false));
    });
    box.querySelectorAll('[data-compare-local]').forEach(btn => {
      btn.addEventListener('click', () => loadLocalFileByIndex(Number(btn.dataset.compareLocal), true));
    });
  }

  const sel = $('quickFileSwitcher');
  sel.innerHTML = '<option value="">📂 快速切換光譜檔...</option>' +
    state.localFiles.map((f, idx) => `<option value="${idx}">[${f.source}] ${f.name}</option>`).join('');
}

async function loadLocalFileByIndex(idx, asCompare = false) {
  const item = state.localFiles[idx];
  if (!item) return;
  try {
    let content = '', name = item.name;
    if (item.url) {
      content = await (await fetch(item.url)).text();
    } else {
      const res = await (await fetch('/api/read-local-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullPath: item.fullPath })
      })).json();
      if (!res.ok) throw new Error(res.error || '讀取失敗');
      content = res.content;
      name = res.name;
    }

    const parsed = parseSpectralText(content, name);
    if (asCompare) {
      state.baselineParsed = parsed;
      recomputeAndRender();
      showToast(`✔ 已設為 A/B 基準對照檔：${name}`);
      return;
    }

    state.rawFiles = [{ name, content }];
    state.currentParsed = parsed;
    $('metaSample').value = parsed.metadata?.sampleName || name;
    $('metaInst').value = parsed.metadata?.instrument || 'Uploaded Spectrometer';
    $('elV').value = parsed.electrical?.voltageV ?? '';
    $('elI').value = parsed.electrical?.currentA ?? '';
    $('elP').value = parsed.electrical?.powerW ?? '';
    $('elLm').value = parsed.electrical?.luminousFluxLm ?? '';
    $('uploadedFilesInfo').textContent = `✔ 已切換光譜檔：${name} (${item.source})`;

    if (parsed.kind === 'analytical') setSelectedModules(['analytical']);
    else if (parsed.display) setSelectedModules(['lighting', 'display']);
    else setSelectedModules(['lighting', 'hcl_safety', 'cinema', 'horticulture']);

    recomputeAndRender();
    showToast(state.report.dataWarnings.length ? `⚠ 已切換 ${name}（偵測到異常數據，請看警示）` : `✔ 已切換光譜檔：${name}`);
  } catch (err) {
    alert('切換光譜檔失敗：' + err.message);
  }
}

async function handleUploadedFiles(files) {
  try {
    const parsedList = [];
    const raws = [];
    for (const f of files) {
      const txt = await f.text();
      raws.push({ name: f.name, content: txt });
      parsedList.push(parseSpectralText(txt, f.name));
    }
    state.rawFiles = raws;
    state.currentParsed = parsedList.length > 1 ? averageParsedSpectra(parsedList) : parsedList[0];
    $('metaSample').value = state.currentParsed.metadata?.sampleName || files[0].name;
    $('metaInst').value = state.currentParsed.metadata?.instrument || 'Uploaded Spectrometer';
    $('elV').value = state.currentParsed.electrical?.voltageV ?? '';
    $('elI').value = state.currentParsed.electrical?.currentA ?? '';
    $('elP').value = state.currentParsed.electrical?.powerW ?? '';
    $('elLm').value = state.currentParsed.electrical?.luminousFluxLm ?? '';
    $('uploadedFilesInfo').textContent = parsedList.length > 1
      ? `✔ 已更換為 ${parsedList.length} 份光譜並自動計算平均與重複性：${raws.map(r => r.name).join(', ')}`
      : `✔ 已更換為：${files[0].name}`;

    if (state.currentParsed.kind === 'analytical') setSelectedModules(['analytical']);
    else if (state.currentParsed.display) setSelectedModules(['lighting', 'display']);
    else setSelectedModules(['lighting', 'hcl_safety', 'cinema', 'horticulture']);

    recomputeAndRender();
    if (state.stage === 6) goStage(4);
    showToast(state.report.dataWarnings.length ? '⚠ 已更換光譜檔，偵測到數據品質警示！' : `✔ 已更換光譜檔：${files[0].name}`);
  } catch (err) {
    alert('檔案解析失敗：' + err.message);
  }
}

async function exportVectorPdf() {
  if (!state.report) return;
  if (!state.isLocalApi) {
    showToast('🖨️ 靜態線上模式：已開啟瀏覽器列印視窗，請選擇「另存為 PDF」');
    $('previewFrame').contentWindow.focus();
    $('previewFrame').contentWindow.print();
    return;
  }
  showToast('⏳ 正在由伺服器生成高解析 A4 向量 PDF...');
  const resp = await fetch('/api/export-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ report: state.report })
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: 'PDF 生成失敗' }));
    showToast('✘ ' + err.error);
    return;
  }
  const blob = await resp.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${state.report.meta.reportId}.pdf`;
  a.click();
  showToast(`✔ 向量 PDF 已下載：${state.report.meta.reportId}.pdf`);
}

async function archiveCurrentReport() {
  if (!state.report) return;
  if (!state.isLocalApi) {
    const list = JSON.parse(localStorage.getItem('spectro_static_archives') || '[]');
    list.unshift({
      archivedAt: new Date().toISOString(),
      reportId: state.report.meta.reportId,
      revision: 'Local',
      sampleName: state.report.meta.sampleName,
      serialNumber: state.report.meta.serialNumber,
      overallVerdict: state.report.overallVerdict,
      files: []
    });
    localStorage.setItem('spectro_static_archives', JSON.stringify(list.slice(0, 30)));
    $('archiveResultBox').innerHTML = '<div class="alert ok">✔ 已記錄至瀏覽器本機歷史紀錄（如需實體 SHA-256 歸檔包，請於本機執行 <code>npm run serve</code>）。</div>';
    showToast('✔ 已儲存至本機瀏覽器歸檔紀錄');
    return;
  }
  showToast('⏳ 正在執行 ISO 17025 簽發歸檔與 SHA-256 雜湊計算...');
  const resp = await fetch('/api/archive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ report: state.report, rawFiles: state.rawFiles })
  });
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    showToast('✘ 歸檔失敗：' + (data.error || '未知錯誤'));
    return;
  }
  $('archiveResultBox').innerHTML = `
    <div class="alert ok">
      ✔ <b>已正式歸檔 (${data.revision})！</b><br/>
      目錄：<code>${data.relDir}</code><br/>
      ${data.pdfUrl ? `<a href="${data.pdfUrl}" target="_blank" style="color:#6ee7b7;font-weight:700;">📄 開啟已歸檔 PDF</a> ｜ ` : ''}
      <a href="${data.htmlUrl}" target="_blank" style="color:#7dd3fc;font-weight:700;">🌐 開啟 HTML</a>
    </div>`;
  showToast(`✔ 已完成 ISO 17025 歸檔 (${data.revision})！`);
}

async function loadArchives() {
  let res = { items: [], logCsv: '' };
  if (state.isLocalApi) {
    res = await (await fetch('/api/archives')).json();
  } else {
    res.items = JSON.parse(localStorage.getItem('spectro_static_archives') || '[]');
  }
  const tbody = document.querySelector('#archiveTable tbody');
  if (!res.items || res.items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="color:#94a3b8;text-align:center;">尚無已歸檔報告，請於階段五點擊「正式簽發並寫入歸檔庫」。</td></tr>';
  } else {
    tbody.innerHTML = res.items.map(it => {
      const pdfFile = (it.files || []).find(f => f.role === 'pdf_report');
      const shortHash = pdfFile ? pdfFile.sha256.slice(0, 12) + '…' : '—';
      const vCls = it.overallVerdict === 'PASS' ? 'pill-pass' : (it.overallVerdict === 'REVIEW' ? 'pill-warn' : 'pill-fail');
      return `<tr>
        <td>${String(it.archivedAt || '').replace('T', ' ').slice(0, 16)}</td>
        <td><b>${it.reportId}</b> <span class="pill pill-info">${it.revision}</span></td>
        <td>${it.sampleName || '—'}</td>
        <td><code>${it.serialNumber || '—'}</code></td>
        <td><span class="pill ${vCls}">${it.overallVerdict}</span></td>
        <td><code title="${pdfFile?.sha256 || ''}">${shortHash}</code></td>
        <td>
          ${it.pdfUrl ? `<a href="${it.pdfUrl}" target="_blank">PDF</a> · ` : ''}
          ${it.htmlUrl ? `<a href="${it.htmlUrl}" target="_blank">HTML</a> · ` : ''}
          <a href="${it.manifestUrl}" target="_blank">Manifest</a>
        </td>
      </tr>`;
    }).join('');
  }

  // Monthly log preview
  if (res.logCsv && res.logCsv.trim()) {
    const lines = res.logCsv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const cols = lines[0].split(',');
    const rows = lines.slice(1).reverse().slice(0, 15).map(l => l.split(','));
    $('monthlyLogBox').innerHTML = `<table class="tbl"><thead><tr>${cols.slice(0, 10).map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.slice(0, 10).map(v => `<td>${v.replace(/^"|"$/g, '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  } else {
    $('monthlyLogBox').innerHTML = '<span style="color:#94a3b8;">尚無月度核查紀錄。</span>';
  }
}

// Wire up events
document.querySelectorAll('.step-btn').forEach(b => b.addEventListener('click', () => goStage(b.dataset.stage)));
document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => goStage(b.dataset.goto)));
document.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', () => loadSample(b.dataset.sample)));

$('sopChecklist').addEventListener('change', () => {
  const all = document.querySelectorAll('#sopChecklist input');
  const checked = [...all].filter(i => i.checked).length;
  $('sopProgress').textContent = `${checked} / ${all.length}`;
  $('sopProgress').className = 'pill ' + (checked === all.length ? 'pill-pass' : 'pill-info');
});

const dz = $('dropzone');
const fi = $('fileInput');
const triggerFilePicker = () => { fi.value = ''; fi.click(); };
dz.addEventListener('click', triggerFilePicker);
$('btnSwitchFileTop').addEventListener('click', triggerFilePicker);
$('btnSwitchFileBar').addEventListener('click', triggerFilePicker);
$('btnClearMainFiles').addEventListener('click', triggerFilePicker);

dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag'); });
dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag'); if (e.dataTransfer.files.length) handleUploadedFiles([...e.dataTransfer.files]); });
fi.addEventListener('change', e => {
  if (e.target.files.length) handleUploadedFiles([...e.target.files]);
  e.target.value = ''; // Always reset so re-selecting same/updated filename triggers change
});

$('quickFileSwitcher').addEventListener('change', e => {
  if (e.target.value !== '') {
    loadLocalFileByIndex(Number(e.target.value), false);
    e.target.value = '';
  }
});
$('btnRefreshLocalFiles').addEventListener('click', () => loadLocalFilesList($('customDirInput').value.trim()));
$('btnScanCustomDir').addEventListener('click', () => loadLocalFilesList($('customDirInput').value.trim()));

$('btnClearCompare').addEventListener('click', e => {
  e.preventDefault();
  $('compareInput').value = '';
  state.baselineParsed = null;
  recomputeAndRender();
  showToast('✔ 已清除基準對照光譜');
});
$('btnClearFlicker').addEventListener('click', e => {
  e.preventDefault();
  $('flickerInput').value = '';
  if (state.currentParsed) delete state.currentParsed.waveform;
  recomputeAndRender();
  showToast('✔ 已清除頻閃波形檔');
});

$('compareInput').addEventListener('change', async e => {
  const f = e.target.files[0];
  state.baselineParsed = f ? parseSpectralText(await f.text(), f.name) : null;
  recomputeAndRender();
  if (f) showToast(`✔ 已載入基準對照檔：${f.name}`);
  e.target.value = '';
});

$('flickerInput').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f || !state.currentParsed) return;
  const fl = parseSpectralText(await f.text(), f.name);
  if (fl.waveform) {
    state.currentParsed.waveform = fl.waveform;
    recomputeAndRender();
    showToast(`✔ 已附加頻閃波形：${f.name}`);
  }
  e.target.value = '';
});

$('logoUpload').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { state.customLogoDataUrl = r.result; recomputeAndRender(); showToast('✔ 已套用自訂 Logo'); };
  r.readAsDataURL(f);
});

['presetSelect','medicalTypeSelect','medG2','medDeclIrr','profLabName','profAccred','thRa','thRf','thSdcm','thSvm','thPst','thTlci','metaSample','metaSampleId','metaClient','metaInst','metaOp','metaRev','metaApp','elV','elI','elP','elLm']
  .forEach(id => $(id).addEventListener('change', recomputeAndRender));
document.querySelectorAll('#moduleChecks input').forEach(el => el.addEventListener('change', recomputeAndRender));

$('btnSaveProfile').addEventListener('click', saveProfile);
$('btnScanPorts').addEventListener('click', scanPorts);
$('btnRefreshPreview').addEventListener('click', recomputeAndRender);
$('btnRefreshArchives').addEventListener('click', loadArchives);
$('btnExportPdfTop').addEventListener('click', exportVectorPdf);
$('btnExportPdfStage').addEventListener('click', exportVectorPdf);
$('btnArchiveTop').addEventListener('click', archiveCurrentReport);
$('btnArchiveStage').addEventListener('click', archiveCurrentReport);
$('btnPrintTop').addEventListener('click', () => { $('previewFrame').contentWindow.focus(); $('previewFrame').contentWindow.print(); });
$('btnDownloadHtml').addEventListener('click', () => {
  if (!state.report) return;
  const blob = new Blob([renderHTMLReport(state.report, { embedToolbar: true })], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${state.report.meta.reportId}.html`; a.click();
});
$('btnDownloadJson').addEventListener('click', () => {
  if (!state.report) return;
  const blob = new Blob([JSON.stringify(state.report, null, 2)], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${state.report.meta.reportId}.json`; a.click();
});

// Boot sequence
await loadProfile();
await loadLocalFilesList();
await loadSample('led');
