/**
 * Publication-Grade Multi-Page A4 HTML5/CSS3 Spectrometer Report Renderer
 * Designed for crisp screen viewing AND exact A4 print / Headless Chrome PDF export.
 */

import {
  renderSPDChart, renderCIE1931Chart, renderCRIChart,
  renderTM30VectorChart, renderTM30BinsChart, renderAlphaOpicChart,
  renderFlickerChart, renderHorticultureBandsChart, renderDisplayGammaChart,
  renderAnalyticalSpectrumChart, renderMedicalChart
} from '../charts/svgCharts.mjs';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n, d = 2) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const v = Number(n);
  if (Math.abs(v) >= 1e7) return v.toExponential(2);
  return v.toFixed(d);
};

function badgeHtml(text, status = 'INFO') {
  const cls = { PASS: 'b-pass', WARN: 'b-warn', REVIEW: 'b-warn', FAIL: 'b-fail', INVALID: 'b-fail', INFO: 'b-info' }[status] || 'b-info';
  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

function pageHeader(meta, sectionTitle, pageNum, totalPages) {
  const logoHtml = meta.logoDataUrl
    ? `<img src="${meta.logoDataUrl}" class="brand-logo" alt="Logo"/>`
    : (meta.logoSvg ? `<span class="brand-svg">${meta.logoSvg}</span>` : `<span class="brand-dot"></span>`);
  return `
  <header class="rpt-header">
    <div class="hdr-left">
      <div class="lab-brand">
        ${logoHtml}
        <span>${esc(meta.labName)}</span>
      </div>
      <div class="hdr-title">${esc(meta.reportTitle)} <span class="hdr-sec">— ${esc(sectionTitle)}</span></div>
      <div class="hdr-sub">${esc(meta.accreditation)}</div>
    </div>
    <div class="hdr-right">
      <div><strong>報告編號：</strong>${esc(meta.reportId)} (${esc(meta.revision || 'Rev00')})</div>
      <div><strong>檢測日期：</strong>${esc(meta.testDate)}</div>
      <div><strong>頁次：</strong>Page ${pageNum} of ${totalPages}</div>
    </div>
  </header>`;
}

function pageFooter(meta, pageNum, totalPages, isLast = false) {
  return `
  <footer class="rpt-footer">
    <span>樣品：${esc(meta.sampleName)} (${esc(meta.sampleId)}) | 儀器：${esc(meta.instrument)}</span>
    <span>${isLast ? '*** END OF REPORT ***' : `Page ${pageNum} / ${totalPages} — 未經書面許可不得部分複製`}</span>
  </footer>`;
}

/**
 * Render complete self-contained HTML5 document for the analyzed ReportModel.
 */
export function renderHTMLReport(report, opts = {}) {
  const { meta } = report;
  const pages = [];

  // --------------------------------------------------------------------------
  // PAGE 1: Executive Summary & Core Lighting / Colorimetry (when lighting enabled)
  // --------------------------------------------------------------------------
  if (report.lighting) {
    const L = report.lighting;
    const spdSvg = renderSPDChart(report.spdRaw, {
      refCCT: report.comparison ? null : L.cct,
      compareSpd: report.comparison?.baselineSpd || null,
      compareLabel: report.comparison?.baselineName || '基準光源',
      title: `相對光譜能量分佈 SPD (${report.spdRaw.minWl}–${report.spdRaw.maxWl} nm)`
    });
    const cieSvg = renderCIE1931Chart({
      point: { x: L.color.x, y: L.color.y, cct: L.cct },
      sdcm: L.sdcm,
      title: 'CIE 1931 色度圖與 SDCM 放大'
    });

    const elecCard = L.electrical ? `
      <div class="card">
        <div class="card-title">電氣與積分球光效參數 (LM-79)</div>
        <table class="kv-table">
          <tr><td>輸入電壓 / 電流</td><td class="num">${fmt(L.electrical.voltageV, 1)} V / ${fmt(L.electrical.currentA, 3)} A</td></tr>
          <tr><td>消耗功率 (P) / 功因 (PF)</td><td class="num">${fmt(L.electrical.powerW, 2)} W / ${fmt(L.electrical.powerFactor, 3)}</td></tr>
          <tr><td>總光通量 (Φv)</td><td class="num hi">${fmt(L.electrical.luminousFluxLm, 1)} lm</td></tr>
          <tr><td>發光效率 (Efficacy)</td><td class="num hi">${fmt(L.electrical.efficacyLmW, 1)} lm/W</td></tr>
        </table>
      </div>` : `
      <div class="card">
        <div class="card-title">輻射與視覺光譜特徵</div>
        <table class="kv-table">
          <tr><td>可見光輻照度 (Ee)</td><td class="num">${fmt(L.color.irradianceVisW_m2, 3)} W/m²</td></tr>
          <tr><td>明暗視覺比 (S/P Ratio)</td><td class="num">${fmt(L.color.spRatio, 3)}</td></tr>
          <tr><td>RGB 能量占比</td><td class="num">R ${fmt(L.features.redRatioPct,1)}% · G ${fmt(L.features.greenRatioPct,1)}% · B ${fmt(L.features.blueRatioPct,1)}%</td></tr>
          <tr><td>半高寬 (FWHM)</td><td class="num">${fmt(L.features.fwhm, 1)} nm</td></tr>
        </table>
      </div>`;

    pages.push({
      title: '執行摘要與光色電總覽',
      body: `
        <div class="meta-strip">
          <div><label>委託單位</label><span>${esc(meta.client)}</span></div>
          <div><label>樣品名稱 / 編號</label><span>${esc(meta.sampleName)} (${esc(meta.sampleId)})</span></div>
          <div><label>儀器型號 / 序號</label><span>${esc(meta.instrument)} / ${esc(meta.serialNumber)}</span></div>
          <div><label>校正溯源 / 積分時間</label><span>${esc(meta.calibrationDate)} | ${esc(meta.integrationTimeMs)}</span></div>
          <div><label>環境溫濕度</label><span>${esc(meta.temperatureC)} / ${esc(meta.humidityPct)}</span></div>
          <div class="verdict-box"><label>綜合判定</label>${badgeHtml(report.overallVerdict, report.overallVerdict)}</div>
        </div>

        ${report.dataWarnings && report.dataWarnings.length ? `
        <div class="alert-box">
          <strong>⚠️ 原始光譜數據品質警示 (Data Quality Alert)：</strong>
          <ul>${report.dataWarnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
        </div>` : ''}

        ${report.repeatability ? `
        <div class="rep-bar">
          <strong>🔁 ${report.repeatability.count} 次連拍重複性驗證 (SOP Step 11)：</strong>
          Lux RSD = <b>${fmt(report.repeatability.luxRsdPct, 2)}%</b> ｜ 最大 ΔCCT = <b>${fmt(report.repeatability.maxDeltaCCT, 1)} K</b> ｜ 最大 Δ(x,y) = <b>${fmt(report.repeatability.maxDeltaXY, 4)}</b>
          ${badgeHtml(report.repeatability.pass ? '重複性 PASS' : '重複性 REVIEW', report.repeatability.pass ? 'PASS' : 'WARN')}
        </div>` : ''}

        ${report.comparison ? `
        <div class="cmp-bar">
          <strong>⚖️ 雙光源比對 (vs ${esc(report.comparison.baselineName)})：</strong>
          ΔCCT <b>${report.comparison.deltaCCT >= 0 ? '+' : ''}${fmt(report.comparison.deltaCCT, 0)} K</b> ｜
          Δu'v' <b>${fmt(report.comparison.deltaUVPrime, 4)}</b> ｜
          ΔLux <b>${report.comparison.deltaLuxPct >= 0 ? '+' : ''}${fmt(report.comparison.deltaLuxPct, 1)}%</b> ｜
          ΔRa <b>${report.comparison.deltaRa >= 0 ? '+' : ''}${fmt(report.comparison.deltaRa, 1)}</b> ｜
          ΔR9 <b>${report.comparison.deltaR9 >= 0 ? '+' : ''}${fmt(report.comparison.deltaR9, 1)}</b> ｜
          ΔPPFD <b>${report.comparison.deltaPPFD >= 0 ? '+' : ''}${fmt(report.comparison.deltaPPFD, 1)}</b>
        </div>` : ''}

        <div class="badge-row">
          ${report.complianceBadges.map(b => badgeHtml(b.label, b.status)).join('')}
        </div>

        <div class="kpi-strip">
          <div class="kpi"><div class="kpi-lbl">相關色溫 CCT</div><div class="kpi-val">${Math.round(L.cct)} <span>K</span></div><div class="kpi-sub">Duv ${L.duv >= 0 ? '+' : ''}${fmt(L.duv, 4)}</div></div>
          <div class="kpi"><div class="kpi-lbl">照度 Illuminance</div><div class="kpi-val">${fmt(L.color.illuminanceLux, 1)} <span>lx</span></div><div class="kpi-sub">${fmt(L.color.footCandles, 1)} fc</div></div>
          <div class="kpi"><div class="kpi-lbl">演色指數 CRI</div><div class="kpi-val">${fmt(L.cri.ra, 1)} <span>Ra</span></div><div class="kpi-sub">R9 = ${fmt(L.cri.r9, 1)} | R15 = ${fmt(L.cri.r15, 1)}</div></div>
          <div class="kpi"><div class="kpi-lbl">IES TM-30-20</div><div class="kpi-val">${fmt(L.tm30.rf, 0)} / ${fmt(L.tm30.rg, 0)}</div><div class="kpi-sub">Annex E: ${esc(L.tm30.annexE.summary)}</div></div>
          <div class="kpi"><div class="kpi-lbl">色容差 SDCM</div><div class="kpi-val">${fmt(L.sdcm.sdcm, 1)} <span>Step</span></div><div class="kpi-sub">${esc(L.sdcm.nearestBin)}</div></div>
        </div>

        <div class="grid-2-uneven">
          <div class="chart-box">${spdSvg}</div>
          <div class="chart-box">${cieSvg}</div>
        </div>

        <div class="grid-3">
          <div class="card">
            <div class="card-title">色度座標與偏差 (CIE 1931 / 1976)</div>
            <table class="kv-table">
              <tr><td>CIE 1931 (x, y)</td><td class="num">${fmt(L.color.x, 4)}, ${fmt(L.color.y, 4)}</td></tr>
              <tr><td>CIE 1976 (u', v')</td><td class="num">${fmt(L.color.uPrime, 4)}, ${fmt(L.color.vPrime, 4)}</td></tr>
              <tr><td>CIE 1960 (u, v)</td><td class="num">${fmt(L.color.u, 4)}, ${fmt(L.color.v, 4)}</td></tr>
              <tr><td>Duv / SDCM</td><td class="num">${L.duv >= 0 ? '+' : ''}${fmt(L.duv, 4)} / ${fmt(L.sdcm.sdcm, 2)}</td></tr>
            </table>
          </div>
          <div class="card">
            <div class="card-title">波長與色純度參數</div>
            <table class="kv-table">
              <tr><td>峰值波長 (λp)</td><td class="num">${fmt(L.features.peakWl, 1)} nm</td></tr>
              <tr><td>主波長 (λd)</td><td class="num">${L.features.dominantWl < 0 ? `${Math.abs(L.features.dominantWl).toFixed(1)}c` : fmt(L.features.dominantWl, 1)} nm</td></tr>
              <tr><td>質心波長 (λc)</td><td class="num">${fmt(L.features.centroidWl, 1)} nm</td></tr>
              <tr><td>色純度 (Purity)</td><td class="num">${fmt(L.features.purity, 1)} %</td></tr>
            </table>
          </div>
          ${elecCard}
        </div>
        ${meta.preset === 'summary' ? `
        <div class="sign-grid" style="margin-top:10px;">
          <div class="sign-box" style="min-height:54px;"><div class="sign-lbl">檢測工程師 (Tested By)</div><div class="sign-val">${esc(meta.operator)}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
          <div class="sign-box" style="min-height:54px;"><div class="sign-lbl">技術複核 (Reviewed By)</div><div class="sign-val">${esc(meta.reviewer || '品保審核')}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
          <div class="sign-box" style="min-height:54px;"><div class="sign-lbl">報告核准 (Authorized Signatory)</div><div class="sign-val">${esc(meta.approver)}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
        </div>` : ''}
      `
    });

    // ------------------------------------------------------------------------
    // PAGE 2: Advanced Color Rendition (skipped in 1-page 'summary' preset)
    // ------------------------------------------------------------------------
    if (meta.preset !== 'summary') {
      const criSvg = renderCRIChart(L.cri);
      const tm30VecSvg = renderTM30VectorChart(L.tm30);
      const tm30BinsSvg = renderTM30BinsChart(L.tm30);

      pages.push({
        title: '進階演色性與色彩品質分析 (CRI & TM-30-20)',
        body: `
          <div class="chart-box" style="margin-bottom:10px;">${criSvg}</div>

          <div class="cri-grid">
            ${L.cri.scores.map(s => `
              <div class="cri-chip ${s.id === 'R9' ? 'cri-r9' : ''}">
                <span class="swatch" style="background:${s.hex};"></span>
                <span class="cid">${s.id}</span>
                <span class="cval">${fmt(s.value, 1)}</span>
              </div>`).join('')}
          </div>

          <div class="section-bar">ANSI/IES TM-30-20 色彩還原與 Annex E 設計意圖評估</div>
          <div class="grid-tm30">
            <div class="chart-box">${tm30VecSvg}</div>
            <div class="chart-box">${tm30BinsSvg}</div>
          </div>

          <div class="grid-2" style="margin-top:8px;">
            <div class="card">
              <div class="card-title">TM-30 核心指標與 CQS</div>
              <table class="kv-table">
                <tr><td>保真度指數 Fidelity (Rf)</td><td class="num hi">${fmt(L.tm30.rf, 1)} / 100</td></tr>
                <tr><td>色域指數 Gamut (Rg)</td><td class="num hi">${fmt(L.tm30.rg, 1)}</td></tr>
                <tr><td>紅色區色度偏移 (Rcs,h1)</td><td class="num">${L.tm30.rcs_h1 >= 0 ? '+' : ''}${fmt(L.tm30.rcs_h1, 1)} %</td></tr>
                <tr><td>紅色區保真度 (Rf,h1)</td><td class="num">${fmt(L.tm30.rf_h1, 1)}</td></tr>
                <tr><td>NIST 色彩品質尺度 (CQS Qa)</td><td class="num">${fmt(L.tm30.cqs, 1)}</td></tr>
              </table>
            </div>
            <div class="card">
              <div class="card-title">TM-30-20 Annex E 設計意圖分級</div>
              <table class="kv-table">
                <tr><td>偏好度 Preference (P)</td><td class="num">${badgeHtml(L.tm30.annexE.P, L.tm30.annexE.P === 'P1' ? 'PASS' : 'INFO')}</td></tr>
                <tr><td>鮮豔度 Vividness (V)</td><td class="num">${badgeHtml(L.tm30.annexE.V, 'INFO')}</td></tr>
                <tr><td>高保真 Fidelity (F)</td><td class="num">${badgeHtml(L.tm30.annexE.F, L.tm30.annexE.F === 'F1' || L.tm30.annexE.F === 'F2' ? 'PASS' : 'INFO')}</td></tr>
                <tr><td>綜合意圖代碼</td><td class="num hi">${esc(L.tm30.annexE.summary)}</td></tr>
                <tr><td>評估說明</td><td style="font-size:8pt;color:#475569;">1 為最高等級；P 著重自然舒適、F 著重精準還原</td></tr>
              </table>
            </div>
          </div>
        `
      });
    }
  }

  // --------------------------------------------------------------------------
  // PAGE 3: Human-Centric Lighting (CIE S 026), Flicker (IEEE 1789/SVM) & Safety (IEC 62471)
  // --------------------------------------------------------------------------
  if (report.hclSafety) {
    const { s026, iec62471, flicker } = report.hclSafety;
    const alphaSvg = renderAlphaOpicChart(s026);
    const flickerSvg = flicker ? renderFlickerChart(flicker) : '';

    pages.push({
      title: '人因健康照明、頻閃與光生物安全評估',
      body: `
        <div class="section-bar">1. CIE S 026:2018 / WELL v2 非視覺生理節律光評估</div>
        <div class="grid-2-uneven" style="margin-bottom:10px;">
          <div class="chart-box">${alphaSvg}</div>
          <div class="card">
            <div class="card-title">節律光核心指標 (Circadian Metrics)</div>
            <table class="kv-table">
              <tr><td>明視覺照度 (Photopic)</td><td class="num">${fmt(s026.photopicLux, 1)} lx</td></tr>
              <tr><td>Melanopic EDI (D65等效)</td><td class="num hi">${fmt(s026.melanopicEDI, 1)} lx</td></tr>
              <tr><td>Melanopic DER (日光比)</td><td class="num">${fmt(s026.melanopicDER, 3)}</td></tr>
              <tr><td>WELL v2 EML</td><td class="num">${fmt(s026.eml, 1)} EML</td></tr>
              <tr><td>M/P 比值 (節律刺激比)</td><td class="num">${fmt(s026.mpRatio, 3)}</td></tr>
              <tr><td>WELL v2 L03 參考判定</td><td class="num" style="font-size:8pt;">${esc(s026.wellStatus)}</td></tr>
            </table>
          </div>
        </div>

        <table class="data-table" style="margin-bottom:12px;">
          <thead>
            <tr><th>感光細胞通道 (α-opic)</th><th>峰值波長</th><th>有效輻照度 (W/m²)</th><th>輻射光效 ELR (mW/lm)</th><th>日光等效比 DER</th><th>等效照度 EDI (lx)</th></tr>
          </thead>
          <tbody>
            ${s026.channels.map(c => `
              <tr>
                <td><span class="dot" style="background:${c.color};"></span>${esc(c.zh)} (${esc(c.name)})</td>
                <td class="num">${c.peakNm} nm</td>
                <td class="num">${fmt(c.irradianceW_m2, 4)}</td>
                <td class="num">${fmt(c.elr_mW_lm, 3)}</td>
                <td class="num">${fmt(c.der, 3)}</td>
                <td class="num hi">${fmt(c.edi, 1)}</td>
              </tr>`).join('')}
          </tbody>
        </table>

        <div class="section-bar">2. IEC 62471 光生物安全 (藍光危害) 與時域頻閃合規 (IEEE 1789 / EU Ecodesign)</div>
        <div class="grid-2">
          <div class="card">
            <div class="card-title">IEC 62471 / IEC TR 62778 藍光危害篩檢 ${badgeHtml(iec62471.riskGroup.split(' ')[0], iec62471.verdict)}</div>
            <table class="kv-table">
              <tr><td>危害等級初評</td><td class="num hi">${esc(iec62471.riskGroup)}</td></tr>
              <tr><td>藍光加權輻照度 (EB)</td><td class="num">${fmt(iec62471.ebW_m2, 4)} W/m²</td></tr>
              <tr><td>500 lx 處藍光輻照度</td><td class="num">${fmt(iec62471.ebAt500Lux, 4)} W/m²</td></tr>
              <tr><td>藍光危害光效 (KB,v)</td><td class="num">${fmt(iec62471.kbv_mW_lm, 3)} mW/lm</td></tr>
              <tr><td>400–500 nm 藍光能量比</td><td class="num">${fmt(iec62471.blueEnergyRatioPct, 1)} %</td></tr>
              <tr><td>RG0 輝度安全門檻 (Lthr)</td><td class="num">${iec62471.rg0LuminanceThreshold < 1e8 ? `${Math.round(iec62471.rg0LuminanceThreshold).toLocaleString()} cd/m²` : '—'}</td></tr>
            </table>
            <div class="note-sm">${esc(iec62471.note)}</div>
          </div>

          ${flicker ? `
          <div class="card">
            <div class="card-title">頻閃分析 (IEEE 1789 / SVM / PstLM) ${badgeHtml(flicker.euPass ? 'EU PASS' : 'EU FAIL', flicker.euPass ? 'PASS' : 'FAIL')}</div>
            <div style="margin-bottom:6px;">${flickerSvg}</div>
            <table class="kv-table">
              <tr><td>閃爍百分比 / 閃爍指數</td><td class="num">${fmt(flicker.percentFlicker, 2)}% / ${fmt(flicker.flickerIndex, 4)}</td></tr>
              <tr><td>主頻率 (Dominant Freq)</td><td class="num">${fmt(flicker.dominantFreqHz, 1)} Hz</td></tr>
              <tr><td>SVM (歐盟標準 ≤ 0.4)</td><td class="num ${flicker.svm <= 0.4 ? 'ok' : 'bad'}">${fmt(flicker.svm, 3)}</td></tr>
              <tr><td>PstLM (歐盟標準 ≤ 1.0)</td><td class="num ${flicker.pstLM <= 1.0 ? 'ok' : 'bad'}">${fmt(flicker.pstLM, 3)}</td></tr>
              <tr><td>IEEE 1789 風險分區</td><td class="num">${badgeHtml(flicker.ieeeZone, flicker.ieeeVerdict)}</td></tr>
            </table>
          </div>` : `
          <div class="card">
            <div class="card-title">時域頻閃分析 (IEEE 1789 / CIE TN 006)</div>
            <div class="empty-box">未提供高速時域頻閃波形 CSV（<code>time_ms, intensity</code>）。<br/>若需產生 PstLM、SVM 與 IEEE 1789 風險報告，請附加頻閃波形數據檔重新執行。</div>
          </div>`}
        </div>
      `
    });
  }

  // --------------------------------------------------------------------------
  // MEDICAL DEVICE PAGE: IEC 60601-2-41 / 2-50 / 2-57 / 2-18 & ISO 10650 / 80601-2-61
  // --------------------------------------------------------------------------
  if (report.medical) {
    const M = report.medical;
    const medSvg = renderMedicalChart(report.spdRaw, M);

    pages.push({
      title: `醫用光學器材合規評估 (${M.profile.name} — ${M.profile.standard})`,
      body: `
        <div class="meta-strip">
          <div><label>醫材專科類別</label><span>${esc(M.profile.name)} (${esc(M.profile.en)})</span></div>
          <div><label>主適用專科標準</label><span>${esc(M.profile.standard)}</span></div>
          <div><label>併用安全標準</label><span>${esc(M.profile.secondary)}</span></div>
          <div><label>實測波段覆蓋</label><span>${esc(M.wavelengthRange)}</span></div>
          <div><label>總光輻照度 (Ee)</label><span>${fmt(M.totalEe, 3)} W/m² (UV ${fmt(M.uvEe, 3)} | NIR ${fmt(M.nirEe, 3)})</span></div>
          <div class="verdict-box"><label>醫材合規初評</label>${badgeHtml(M.verdict, M.verdict)}</div>
        </div>

        <div class="kpi-strip" style="grid-template-columns:repeat(4,1fr);">
          ${M.highlights.map(h => `
            <div class="kpi" style="border-top-color:#0f766e;">
              <div class="kpi-lbl">${esc(h.label)}</div>
              <div class="kpi-val" style="font-size:12pt;">${esc(h.value)}</div>
              <div class="kpi-sub">${esc(h.sub)}</div>
            </div>`).join('')}
        </div>

        <div class="chart-box" style="margin-bottom:9px;">${medSvg}</div>

        <div class="card" style="margin-bottom:9px;">
          <div class="card-title">醫用光學條款符合性檢驗表 (Clause-by-Clause Verification)</div>
          <table class="data-table">
            <thead>
              <tr>
                <th>依據標準 / 條款</th>
                <th>檢驗項目</th>
                <th>法規要求 / 臨床門檻</th>
                <th>實測結果</th>
                <th>判定</th>
              </tr>
            </thead>
            <tbody>
              ${M.clauses.map(c => `
                <tr>
                  <td style="font-weight:600;color:#0f766e;font-size:7.6pt;">${esc(c.clause)}</td>
                  <td>${esc(c.item)}</td>
                  <td style="font-size:7.6pt;color:#475569;">${esc(c.requirement)}</td>
                  <td class="num hi">${esc(c.measured)}</td>
                  <td class="num">${badgeHtml(c.verdict, c.verdict)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>

        <div class="iso-box">
          <strong>🏥 醫材法規工程審查備註 (TFDA / FDA / EU MDR 預檢聲明)：</strong><br/>
          ${M.clinicalNotes.map((n, i) => `${i + 1}. ${esc(n)}`).join('<br/>')}
        </div>
      `
    });
  }

  // --------------------------------------------------------------------------
  // PAGE 4: Cinema/Broadcast (SSI & TLCI) + Horticulture (PPFD/ePAR/YPF/PBAR)
  // --------------------------------------------------------------------------
  if (report.cinema || report.horticulture) {
    let cinemaHtml = '';
    if (report.cinema) {
      const C = report.cinema;
      cinemaHtml = `
        <div class="section-bar">影視、廣播與攝影光譜評估 (AMPAS SSI / EBU TLCI-2012 / 濾色紙補償)</div>
        <div class="grid-2" style="margin-bottom:10px;">
          <div class="card">
            <div class="card-title">影視核心分數與濾紙補償建議</div>
            <table class="kv-table">
              <tr><td>AMPAS SSI (對照 ${esc(C.ssiMatchedRef)})</td><td class="num hi">${C.ssiMatched} / 100</td></tr>
              <tr><td>SSI (D55 日光) / SSI (3200K 鎢絲)</td><td class="num">${C.ssiD55} / ${C.ssi3200}</td></tr>
              <tr><td>EBU TLCI-2012 廣播一致性</td><td class="num hi">${fmt(C.tlci, 1)} / 100</td></tr>
              <tr><td>TLCI 分級評估</td><td class="num" style="font-size:8pt;">${esc(C.tlciGrade)}</td></tr>
              <tr><td>色溫濾紙建議 (目標 ${C.targetCCT}K)</td><td class="num" style="font-size:8pt;">${esc(C.lbFilter)}</td></tr>
              <tr><td>綠/洋紅補償 (CC Index)</td><td class="num" style="font-size:8pt;">${esc(C.ccFilter)}</td></tr>
            </table>
          </div>
          <div class="card">
            <div class="card-title">EBU TLCI 24 色卡模擬偏差 (ΔE2000)</div>
            <div class="cc24-grid">
              ${C.patches.map(p => `
                <div class="cc-cell" style="border-top:5px solid ${p.hex};">
                  <div class="cc-id">#${p.id}</div>
                  <div class="cc-de ${p.dE > 3 ? 'bad' : ''}">Δ${fmt(p.dE, 1)}</div>
                </div>`).join('')}
            </div>
            <div class="note-sm">上方色條為標準 ColorChecker 24 色，數值為模擬廣播攝影機之 CIEDE2000 偏差（越接近 0 越精準）。</div>
          </div>
        </div>`;
    }

    let hortHtml = '';
    if (report.horticulture) {
      const H = report.horticulture;
      const chlSpdSvg = renderSPDChart(report.spdRaw, { width: 390, height: 165, showChlorophyll: true, title: '植物光合作用光譜疊圖 (SPD vs Chl-a / Chl-b)' });
      const bandsSvg = renderHorticultureBandsChart(H);

      hortHtml = `
        <div class="section-bar">植物照明與可控環境農業光譜評估 (PPFD / ePAR / YPF / PBAR)</div>
        <div class="grid-2" style="margin-bottom:8px;">
          <div class="chart-box">${chlSpdSvg}</div>
          <div class="chart-box">${bandsSvg}</div>
        </div>
        <div class="grid-2">
          <div class="card">
            <div class="card-title">光合光子與生物活性指標</div>
            <table class="kv-table">
              <tr><td>PPFD (400–700 nm)</td><td class="num hi">${fmt(H.ppfd, 2)} μmol·m⁻²·s⁻¹</td></tr>
              <tr><td>ePAR (400–750 nm 延伸光合)</td><td class="num">${fmt(H.epar, 2)} μmol·m⁻²·s⁻¹</td></tr>
              <tr><td>YPFD (McCree 有效光子)</td><td class="num">${fmt(H.ypfd, 2)} μmol·m⁻²·s⁻¹</td></tr>
              <tr><td>PBAR (280–800 nm 生物活性)</td><td class="num">${fmt(H.pbar, 2)} μmol·m⁻²·s⁻¹</td></tr>
              <tr><td>PAR 輻照度 / DLI (${H.photoperiodHours}h)</td><td class="num">${fmt(H.parW_m2, 2)} W/m² | ${fmt(H.dli, 2)} mol·m⁻²·d⁻¹</td></tr>
            </table>
          </div>
          <div class="card">
            <div class="card-title">光配方比值與燈具光子效率</div>
            <table class="kv-table">
              <tr><td>紅藍光比值 (R : B)</td><td class="num hi">${fmt(H.rbRatio, 2)} : 1</td></tr>
              <tr><td>紅光 / 遠紅光比值 (R : FR)</td><td class="num">${H.rfrRatio > 50 ? '> 50 : 1' : `${fmt(H.rfrRatio, 2)} : 1`}</td></tr>
              <tr><td>總光合光子通量 (PPF)</td><td class="num">${H.ppf ? `${fmt(H.ppf, 1)} μmol/s` : '需輸入積分球光通量'}</td></tr>
              <tr><td>光合光子效率 (PPE)</td><td class="num hi">${H.ppe ? `${fmt(H.ppe, 2)} μmol/J` : '需輸入電功率'}</td></tr>
              <tr><td>各波段總覽 (UV/B/G/R/FR)</td><td class="num" style="font-size:7.6pt;">${H.bands.map(b => `${b.key[0]}:${fmt(b.pct,0)}%`).join(' ')}</td></tr>
            </table>
          </div>
        </div>`;
    }

    pages.push({
      title: '專業應用模組：影視廣播與植物照明',
      body: cinemaHtml + hortHtml
    });
  }

  // --------------------------------------------------------------------------
  // PAGE 5 (Optional): Display & Panel Colorimetry (CS-2000 / Calman style)
  // --------------------------------------------------------------------------
  if (report.display) {
    const D = report.display;
    const cieGamutSvg = renderCIE1931Chart({
      width: 310, height: 225,
      point: report.lighting ? { x: report.lighting.color.x, y: report.lighting.color.y } : null,
      displayPrimaries: D.primaries,
      title: '顯示器色域覆蓋圖 (實線:待測 / 虛線:標準)'
    });
    const gammaSvg = D.grayscale.length >= 2 ? renderDisplayGammaChart(D) : '<div class="empty-box">無灰階量測數據</div>';

    pages.push({
      title: '顯示器與面板光學色度報告 (OLED / LCD)',
      body: `
        <div class="meta-strip">
          <div><label>面板類型</label><span>${esc(D.panelType)}</span></div>
          <div><label>量測視場角</label><span>${esc(D.apertureDeg)}</span></div>
          <div><label>標準觀察者</label><span>${esc(D.observer)}</span></div>
          <div><label>峰值輝度</label><span>${fmt(D.peakLuminance, 1)} cd/m²</span></div>
          <div><label>對比度</label><span>${D.contrastRatio === Infinity ? '∞ : 1 (True Black)' : (D.contrastRatio ? `${D.contrastRatio.toLocaleString()} : 1` : '—')}</span></div>
          <div class="verdict-box"><label>色準判定</label>${badgeHtml(D.verdict, D.verdict)}</div>
        </div>

        <div class="grid-2" style="margin-bottom:10px;">
          <div class="chart-box">${cieGamutSvg}</div>
          <div class="chart-box">${gammaSvg}</div>
        </div>

        <div class="grid-2" style="margin-bottom:10px;">
          <div class="card">
            <div class="card-title">標準色域覆蓋率與面積比 (CIE 1931)</div>
            <table class="data-table">
              <thead><tr><th>目標色域標準</th><th>覆蓋率 (Coverage)</th><th>面積比 (Area Ratio)</th></tr></thead>
              <tbody>
                ${D.gamuts.map(g => `
                  <tr>
                    <td><span class="dot" style="background:${g.color};"></span>${esc(g.name)}</td>
                    <td class="num hi">${fmt(g.coveragePct, 1)} %</td>
                    <td class="num">${fmt(g.areaRatioPct, 1)} %</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div class="card">
            <div class="card-title">白點準確度與色差統計 (CIEDE2000)</div>
            <table class="kv-table">
              <tr><td>白點偏移 Δu'v' (vs D65)</td><td class="num">${fmt(D.whiteDeltaUV, 4)}</td></tr>
              <tr><td>平均 Gamma / 目標 Gamma</td><td class="num">${fmt(D.avgGamma, 2)} / ${fmt(D.targetGamma, 1)}</td></tr>
              <tr><td>平均色差 ΔE2000 (Avg)</td><td class="num hi">${fmt(D.dEAvg, 2)}</td></tr>
              <tr><td>最大色差 ΔE2000 (Max)</td><td class="num">${fmt(D.dEMax, 2)}</td></tr>
              <tr><td>95% 分位數 ΔE2000 (P95)</td><td class="num">${fmt(D.dEP95, 2)}</td></tr>
            </table>
          </div>
        </div>

        ${D.colorPatches.length ? `
        <div class="card">
          <div class="card-title">色卡驗證明細 (ColorChecker ΔE2000)</div>
          <div class="cc24-grid">
            ${D.colorPatches.map((p, idx) => `
              <div class="cc-cell" style="border-top:5px solid ${p.hex || '#64748b'};">
                <div class="cc-id">${esc(p.name || `#${idx + 1}`)}</div>
                <div class="cc-de ${p.dE2000 > 2.5 ? 'bad' : 'ok'}">ΔE ${fmt(p.dE2000, 2)}</div>
              </div>`).join('')}
          </div>
        </div>` : ''}
      `
    });
  }

  // --------------------------------------------------------------------------
  // PAGE 6 (Optional): Analytical / Material Spectroscopy (ISO/IEC 17025)
  // --------------------------------------------------------------------------
  if (report.analytical) {
    const A = report.analytical;
    const specSvg = A.spectrum ? renderAnalyticalSpectrumChart(A) : '';

    pages.push({
      title: `材料與化學分析光譜報告 (${A.technique} — ISO/IEC 17025)`,
      body: `
        <div class="meta-strip">
          <div><label>分析技術</label><span>${esc(A.technique)}</span></div>
          <div><label>依據標準 / SOP</label><span>${esc(A.standardMethod)}</span></div>
          <div><label>採樣條件</label><span>${esc(A.samplingMode)}</span></div>
          <div><label>樣品 / 牌號</label><span>${esc(A.alloyGrade || meta.sampleName)}</span></div>
          <div><label>判定規則</label><span>${esc(A.decisionRule)}</span></div>
          <div class="verdict-box"><label>符合性判定</label>${badgeHtml(A.verdict, A.verdict)}</div>
        </div>

        ${specSvg ? `<div class="chart-box" style="margin-bottom:10px;">${specSvg}</div>` : ''}

        ${A.peaks.length ? `
        <div class="card" style="margin-bottom:10px;">
          <div class="card-title">自動偵測特徵峰與光譜指認表 (${esc(A.technique)})</div>
          <table class="data-table">
            <thead><tr><th>特徵峰位置 (${esc(A.xUnit)})</th><th>量測值 (${esc(A.yUnit)})</th><th>強度</th><th>官能基 / 振動模式指認</th><th>推測結構 / 材質</th><th>備註</th></tr></thead>
            <tbody>
              ${A.peaks.map(p => `
                <tr>
                  <td class="num hi">${fmt(p.x, 1)}</td>
                  <td class="num">${fmt(p.y, 2)}</td>
                  <td class="num">${esc(p.strength)}</td>
                  <td>${esc(p.assignment)}</td>
                  <td>${esc(p.compound)}</td>
                  <td style="font-size:8pt;color:#475569;">${esc(p.note)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>` : ''}

        ${A.elements.length ? `
        <div class="card" style="margin-bottom:10px;">
          <div class="card-title">元素定量成分與規範符合性檢驗表 (${esc(A.technique)}${A.alloyGrade ? ` — ${esc(A.alloyGrade)}` : ''})</div>
          <table class="data-table">
            <thead><tr><th>元素</th><th>實測含量</th><th>擴充不確定度 (±U, k=2)</th><th>偵測極限 (LOD)</th><th>規範上下限</th><th>判定</th></tr></thead>
            <tbody>
              ${A.elements.map(e => `
                <tr>
                  <td class="hi">${esc(e.symbol)} (${esc(e.name)})</td>
                  <td class="num hi">${fmt(e.value, 3)} ${esc(e.unit)}</td>
                  <td class="num">± ${fmt(e.uncertainty, 4)}</td>
                  <td class="num">${esc(e.lod)}</td>
                  <td class="num">${esc(e.specText)}</td>
                  <td class="num">${badgeHtml(e.status, e.status)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>` : ''}

        <div class="iso-box" style="margin-bottom:10px;">
          <strong>ISO/IEC 17025:2017 第 7.8 條合規聲明：</strong><br/>
          1. ${esc(A.uncertaintyNote)}<br/>
          2. 本報告結果僅對本批次收樣待測件（as received）有效；未經實驗室書面授權，不得部分影印或摘錄使用。<br/>
          3. 符合性判定規則採用 ${esc(A.decisionRule)}。
        </div>

        ${!report.spdTable5nm ? `
        <div class="sign-grid">
          <div class="sign-box"><div class="sign-lbl">分析檢測人員 (Tested By)</div><div class="sign-val">${esc(meta.operator)}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
          <div class="sign-box"><div class="sign-lbl">技術複核 (Reviewed By)</div><div class="sign-val">材料品保審核</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
          <div class="sign-box"><div class="sign-lbl">授權簽署人 (Authorized Signatory)</div><div class="sign-val">${esc(meta.approver)}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
        </div>` : ''}
      `
    });
  }

  // --------------------------------------------------------------------------
  // FINAL PAGE: Appendix — 5nm Raw Spectral Matrix + ISO 17025 Sign-Off Block
  // --------------------------------------------------------------------------
  if (report.spdTable5nm && meta.preset !== 'summary') {
    // Format 81 points (380..780nm @ 5nm) into compact 4-column matrix (21 rows)
    const rows = [];
    const perCol = 21;
    for (let r = 0; r < perCol; r++) {
      const cells = [];
      for (let c = 0; c < 4; c++) {
        const idx = c * perCol + r;
        const item = report.spdTable5nm[idx];
        if (item) {
          cells.push(`<td class="num wl-col">${item.wl}</td><td class="num">${(item.rel * 100).toFixed(2)}%</td><td class="num">${item.abs.toExponential(2)}</td>`);
        } else {
          cells.push('<td></td><td></td><td></td>');
        }
      }
      rows.push(`<tr>${cells.join('')}</tr>`);
    }

    pages.push({
      title: '附錄：標準光譜數據表 (5 nm 間隔) 與報告簽署',
      body: `
        <div class="card" style="margin-bottom:10px;">
          <div class="card-title">相對與絕對光譜分佈數據表 (380–780 nm, 5 nm 步長, 單位：${esc(report.spdRaw.unit)})</div>
          <table class="matrix-table">
            <thead>
              <tr>
                <th>nm</th><th>相對</th><th>絕對值</th>
                <th>nm</th><th>相對</th><th>絕對值</th>
                <th>nm</th><th>相對</th><th>絕對值</th>
                <th>nm</th><th>相對</th><th>絕對值</th>
              </tr>
            </thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>

        <div class="iso-box" style="margin-bottom:12px;">
          <strong>量測不確定度與溯源聲明 (Traceability & Uncertainty)：</strong><br/>
          ${esc(meta.uncertaintyStatement)}<br/>
          儀器序號：${esc(meta.serialNumber)} ｜ 校正紀錄：${esc(meta.calibrationDate)} ｜ 積分時間：${esc(meta.integrationTimeMs)}
        </div>

        <div class="sign-grid">
          <div class="sign-box"><div class="sign-lbl">檢測工程師 (Tested By)</div><div class="sign-val">${esc(meta.operator)}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
          <div class="sign-box"><div class="sign-lbl">技術複核 (Reviewed By)</div><div class="sign-val">${esc(meta.reviewer || '品保審核')}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
          <div class="sign-box"><div class="sign-lbl">報告核准 (Authorized Signatory)</div><div class="sign-val">${esc(meta.approver)}</div><div class="sign-date">日期：${esc(meta.testDate)}</div></div>
        </div>
      `
    });
  }

  const totalPages = pages.length;
  const pagesHtml = pages.map((pg, idx) => `
    <section class="a4-page">
      ${pageHeader(meta, pg.title, idx + 1, totalPages)}
      <main class="rpt-body">${pg.body}</main>
      ${pageFooter(meta, idx + 1, totalPages, idx === totalPages - 1)}
    </section>
  `).join('\n');

  const showToolbar = opts.embedToolbar !== false;

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${esc(meta.reportTitle)} - ${esc(meta.sampleName)} (${esc(meta.reportId)})</title>
<style>
  :root {
    --ink: #0f172a;
    --muted: #475569;
    --line: #cbd5e1;
    --soft: #f8fafc;
    --accent: #0284c7;
    --accent-dark: #0c4a6e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: #e2e8f0;
    color: var(--ink);
    font-family: "Noto Sans TC", "Microsoft JhengHei", "Segoe UI", system-ui, sans-serif;
    font-size: 9pt;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .toolbar {
    position: sticky; top: 0; z-index: 50;
    background: #0f172a; color: #f8fafc;
    padding: 10px 20px; display: flex; align-items: center; justify-content: space-between;
    box-shadow: 0 2px 10px rgba(0,0,0,0.2);
  }
  .toolbar button {
    background: #0284c7; color: #fff; border: none; border-radius: 6px;
    padding: 7px 14px; font-weight: 600; cursor: pointer; font-size: 13px;
  }
  .toolbar button:hover { background: #0369a1; }
  .a4-page {
    width: 210mm;
    min-height: 297mm;
    margin: 14px auto;
    padding: 11mm 12mm 10mm 12mm;
    background: #ffffff;
    box-shadow: 0 6px 24px rgba(15,23,42,0.14);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
  }
  .rpt-header {
    display: flex; justify-content: space-between; align-items: flex-start;
    border-bottom: 2.2px solid var(--ink);
    padding-bottom: 6px; margin-bottom: 9px;
  }
  .lab-brand { display: flex; align-items: center; gap: 6px; font-size: 8.5pt; font-weight: 700; color: var(--accent-dark); letter-spacing: 0.4px; }
  .brand-dot { width: 9px; height: 9px; border-radius: 2px; background: linear-gradient(135deg, #2563eb, #10b981, #ef4444); display: inline-block; }
  .brand-svg { display: inline-flex; align-items: center; }
  .brand-logo { height: 22px; width: auto; max-width: 110px; object-fit: contain; }
  .rep-bar { background: #ecfeff; border: 1px solid #67e8f9; border-left: 3.5px solid #0891b2; border-radius: 4px; padding: 4px 8px; margin-bottom: 6px; font-size: 7.7pt; color: #155e75; }
  .cmp-bar { background: #f5f3ff; border: 1px solid #c4b5fd; border-left: 3.5px solid #7c3aed; border-radius: 4px; padding: 4px 8px; margin-bottom: 6px; font-size: 7.7pt; color: #4c1d95; }
  .hdr-title { font-size: 13.5pt; font-weight: 800; color: var(--ink); margin-top: 2px; }
  .hdr-sec { font-size: 10pt; font-weight: 600; color: var(--accent); }
  .hdr-sub { font-size: 7.5pt; color: var(--muted); margin-top: 2px; }
  .hdr-right { text-align: right; font-size: 8pt; color: var(--muted); line-height: 1.5; white-space: nowrap; flex-shrink: 0; margin-left: 12px; }
  .hdr-right strong { color: var(--ink); }
  .rpt-body { flex: 1; }
  .rpt-footer {
    border-top: 1px solid var(--line);
    margin-top: 8px; padding-top: 5px;
    display: flex; justify-content: space-between;
    font-size: 7.5pt; color: var(--muted);
  }
  .meta-strip {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px 10px;
    background: var(--soft); border: 1px solid var(--line); border-radius: 6px;
    padding: 7px 10px; margin-bottom: 8px; font-size: 8pt;
  }
  .meta-strip label { display: block; font-size: 7pt; color: var(--muted); text-transform: uppercase; letter-spacing: 0.3px; }
  .meta-strip span { font-weight: 600; color: var(--ink); }
  .badge-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 7.5pt; font-weight: 700; border: 1px solid transparent; }
  .b-pass { background: #dcfce7; color: #166534; border-color: #86efac; }
  .b-warn { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
  .b-fail { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
  .b-info { background: #e0f2fe; color: #075985; border-color: #7dd3fc; }
  .kpi-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 7px; margin-bottom: 9px; }
  .kpi {
    background: #ffffff; border: 1px solid var(--line); border-top: 3px solid var(--accent);
    border-radius: 6px; padding: 6px 8px;
  }
  .kpi-lbl { font-size: 7.2pt; color: var(--muted); font-weight: 600; }
  .kpi-val { font-size: 13pt; font-weight: 800; color: var(--ink); margin: 2px 0; }
  .kpi-val span { font-size: 8pt; font-weight: 600; color: var(--muted); }
  .kpi-sub { font-size: 7.2pt; color: var(--muted); }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
  .grid-2-uneven { display: grid; grid-template-columns: 1.55fr 1fr; gap: 9px; margin-bottom: 9px; }
  .grid-tm30 { display: grid; grid-template-columns: 0.9fr 1.3fr; gap: 9px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .chart-box { border: 1px solid var(--line); border-radius: 6px; padding: 4px; background: #fff; }
  .svg-chart { display: block; height: auto; }
  .card { border: 1px solid var(--line); border-radius: 6px; padding: 7px 9px; background: #fff; }
  .card-title { font-size: 8.8pt; font-weight: 700; color: var(--accent-dark); border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 5px; display: flex; justify-content: space-between; align-items: center; }
  .section-bar {
    background: #f1f5f9; border-left: 3.5px solid var(--accent);
    padding: 4px 8px; font-size: 9pt; font-weight: 700; color: var(--ink);
    margin: 8px 0 7px 0; border-radius: 0 4px 4px 0;
  }
  .kv-table { width: 100%; border-collapse: collapse; font-size: 8.2pt; }
  .kv-table td { padding: 3px 2px; border-bottom: 1px dashed #e2e8f0; }
  .kv-table tr:last-child td { border-bottom: none; }
  .num { text-align: right; font-variant-numeric: tabular-nums; font-family: "Consolas", "SFMono-Regular", monospace; white-space: nowrap; }
  .hi { font-weight: 700; color: var(--ink); }
  .ok { color: #15803d; font-weight: 700; }
  .bad { color: #b91c1c; font-weight: 700; }
  .data-table { width: 100%; border-collapse: collapse; font-size: 8pt; }
  .data-table th { background: #f1f5f9; color: var(--ink); text-align: left; padding: 4px 6px; border-bottom: 1.5px solid #94a3b8; font-weight: 700; }
  .data-table td { padding: 3.5px 6px; border-bottom: 1px solid #e2e8f0; }
  .data-table th:not(:first-child) { text-align: right; }
  .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 5px; }
  .cri-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-bottom: 10px; }
  .cri-chip { display: flex; align-items: center; gap: 5px; border: 1px solid #e2e8f0; border-radius: 4px; padding: 3px 6px; font-size: 8pt; background: #fff; }
  .cri-r9 { border-color: #ef4444; background: #fef2f2; }
  .swatch { width: 10px; height: 10px; border-radius: 2px; flex-shrink: 0; }
  .cid { font-weight: 700; color: var(--muted); }
  .cval { margin-left: auto; font-weight: 700; font-family: "Consolas", monospace; }
  .cc24-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
  .cc-cell { border: 1px solid #e2e8f0; border-radius: 3px; padding: 3px 4px; text-align: center; background: #fafafa; }
  .cc-id { font-size: 6.8pt; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cc-de { font-size: 7.5pt; font-weight: 700; font-family: "Consolas", monospace; }
  .note-sm { font-size: 7.2pt; color: var(--muted); margin-top: 5px; line-height: 1.35; }
  .empty-box { padding: 24px 12px; text-align: center; color: var(--muted); font-size: 8.2pt; background: #f8fafc; border-radius: 4px; border: 1px dashed #cbd5e1; }
  .iso-box { background: #f8fafc; border: 1px solid var(--line); border-left: 3.5px solid #0f172a; border-radius: 4px; padding: 7px 10px; font-size: 7.8pt; color: #334155; line-height: 1.5; }
  .alert-box { background: #fef2f2; border: 1px solid #fca5a5; border-left: 4px solid #dc2626; border-radius: 5px; padding: 6px 10px; margin-bottom: 8px; font-size: 7.8pt; color: #991b1b; }
  .alert-box ul { margin: 3px 0 0 16px; padding: 0; }
  .matrix-table { width: 100%; border-collapse: collapse; font-size: 6.8pt; }
  .matrix-table th { background: #f1f5f9; padding: 2.5px 3px; border-bottom: 1px solid #94a3b8; text-align: right; }
  .matrix-table td { padding: 1.8px 3px; border-bottom: 1px solid #f1f5f9; }
  .wl-col { background: #f8fafc; font-weight: 700; color: var(--accent-dark); }
  .sign-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .sign-box { border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; min-height: 68px; display: flex; flex-direction: column; justify-content: space-between; }
  .sign-lbl { font-size: 7.5pt; color: var(--muted); }
  .sign-val { font-size: 10.5pt; font-weight: 700; color: var(--ink); border-bottom: 1px solid #94a3b8; padding-bottom: 3px; margin: 10px 0 4px 0; }
  .sign-date { font-size: 7.5pt; color: var(--muted); }

  @page { size: A4 portrait; margin: 0; }
  @media print {
    body { background: #fff; }
    .toolbar { display: none !important; }
    .a4-page {
      margin: 0;
      box-shadow: none;
      page-break-after: always;
      break-after: page;
      height: 297mm;
      overflow: hidden;
    }
    .a4-page:last-child { page-break-after: auto; break-after: auto; }
  }
</style>
</head>
<body>
${showToolbar ? `
<div class="toolbar">
  <div><strong>SpectroReport Pro</strong> — ${esc(meta.sampleName)} (${esc(meta.reportId)}) ｜ 共 ${totalPages} 頁 A4 專業報告</div>
  <button onclick="window.print()">🖨️ 列印 / 儲存為 PDF</button>
</div>` : ''}
${pagesHtml}
</body>
</html>`;
}
