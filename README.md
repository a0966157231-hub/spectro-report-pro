# SpectroReport Pro — 全領域專業光譜儀報告自動產生器

整合市面上六大光譜儀報告標準與演算法（**零外部套件依賴**，純 Node.js + 瀏覽器原生執行），輸入原始光譜 CSV / TXT / JSON 數據即可自動計算所有國際指標，並輸出**向量圖表 A4 精美 HTML 報告、自動轉換 PDF 與結構化 JSON**。

## 涵蓋六大專業光譜報告領域

1. **通用照明與 LED 光色電 (`lighting`)**
   - 支援 UPRtek / Everfine / Lisun / Konica Minolta / OceanView / 通用 CSV 格式
   - 自動計算：CIE 1931 ($x,y$)、CIE 1960 ($u,v$)、CIE 1976 ($u',v'$)、Ohno 精確相關色溫 CCT 與 $D_{uv}$、ANSI C78.377 MacAdam 色容差 SDCM、峰值/主/質心波長、FWHM、色純度、明暗視覺比 S/P Ratio、電氣光效 (LM-79)
   - 演色性：**CIE 13.3 CRI ($R_a$, $R_1$–$R_{15}$ 含 $R_9$)**、**ANSI/IES TM-30-20 ($R_f$, $R_g$, 16 色相向量圖 CVG, 局部色度偏移與保真度, Annex E `P/V/F` 等級)**、NIST CQS
2. **人因健康照明、頻閃與光生物安全 (`hcl_safety`)**
   - **CIE S 026:2018 / WELL v2**：Melanopic EDI、Melanopic DER、EML、5 類感光細胞 ($\alpha$-opic) 有效輻照度與等效照度
   - **IEC 62471 / IEC TR 62778**：藍光危害加權函數 $B(\lambda)$、藍光加權輻照度 $E_B$、危害光效 $K_{B,v}$、RG0 輝度安全門檻初評
   - **IEEE 1789 / CIE TN 006 / IEC TR 61547-1**：輸入時域頻閃波形 CSV 自動計算閃爍百分比、閃爍指數、主頻率、**SVM**、**$P_{st}^{LM}$** 與歐盟 Ecodesign / IEEE 1789 風險分區
3. **影視、廣播與攝影燈具 (`cinema`)**
   - 精確 **AMPAS SSI**（對照 D55 / 3200K）、**EBU TLCI-2012** 攝影機 24 色卡模擬與 $\Delta E_{2000}$ 偏差表、Mireds 色溫濾紙（CTO/CTB）與綠/洋紅（PlusGreen/MinusGreen）補償建議
4. **植物照明與農業 (`horticulture`)**
   - **PAR**、**PPFD** (400–700 nm)、**ePAR** (400–750 nm)、**YPFD** (McCree 有效光合曲線)、**PBAR** (280–800 nm)、**DLI**、**PPF / PPE ($\mu\text{mol/J}$)**、UV/B/G/R/FR 波段占比、R:B / R:FR 比值與葉綠素 Chl-a / Chl-b 疊圖
5. **顯示器與光學色度 (`display`)**
   - 峰值/黑階輝度與對比度、CIE 1931 色域覆蓋率與面積比（**sRGB / Adobe RGB / DCI-P3 / Rec.2020** 多邊形精確交集演算法）、Gamma / EOTF 追蹤曲線與 **CIEDE2000 ($\Delta E_{2000}$)** 統計
6. **材料與化學分析實驗室 (`analytical` — ISO/IEC 17025:2017)**
   - **UV-Vis / FTIR / Raman** 自動特徵峰偵測與官能基/拉曼位移指認表
   - **XRF / OES** 元素成分表、擴充不確定度 ($\pm U, k=2$)、偵測極限 (LOD)、規範上下限 Pass/Fail 判定與 ISO 17025 溯源簽署頁

---

## 快速使用方式

### 1. 一次產生六大領域示範報告（HTML + PDF + JSON）
```powershell
npm run demo
```
輸出位於 `output/` 目錄（包含 6 份完整多頁 A4 `.html` 與 `.pdf` 報告）。

### 2. 用自己的光譜 CSV 檔產出專業報告
```powershell
# 一般照明光譜 + 頻閃波形 -> 自動產出 HTML、PDF 與 JSON
node cli.mjs --input samples/01_led_full_lighting.csv --flicker samples/01_led_flicker_waveform.csv --out output/my_led_report

# 指定只要照明 + 植物照明模組
node cli.mjs --input samples/03_horticulture_fullspec.csv --modules lighting,horticulture --out output/my_grow_report

# 分析光譜 (FTIR / Raman / UV-Vis / XRF)
node cli.mjs --input samples/05_analytical_ftir_polymer.csv --modules analytical --out output/my_ftir_report
```

### 3. 啟動互動式網頁工作台（拖曳上傳 CSV 即時預覽與印製 PDF）
```powershell
npm run serve
```
開啟瀏覽器前往 `http://127.0.0.1:3456/web/` 即可切換範例、拖曳上傳自己的光譜檔、自由勾選模組並一鍵匯出 PDF / HTML / JSON。

### 4. 執行科學演算法驗證測試
```powershell
npm test
```
