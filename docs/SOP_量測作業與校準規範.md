# 光譜儀標準量測作業與校準規範 (SOP-OPT-001)

> **適用設備**：Torch Bearer（盜火者）微型光譜儀（如 `B42B4K10234CBPD-432-0202`）及各廠牌通用光譜儀  
> **配套系統**：SpectroReport Pro 自動化報告系統（v1.1）  
> **參考標準**：ISO/IEC 17025:2017、IES LM-79、CIE 015、CIE 13.3、ANSI/IES TM-30-20、CIE S 026、IEC 62471、IEEE 1789

---

## 1. 環境與設備整備檢核表（量測前）

- [ ] **環境溫濕度**：確認量測區維持在 $25^\circ\text{C} \pm 1^\circ\text{C}$、相對濕度 $\le 65\%\text{RH}$。
- [ ] **雜散光控制**：關閉非待測環境照明，使用暗室或黑色霧面遮光治具隔離窗外日光。
- [ ] **連線檢查**：執行 `node tools/diagnose_torchbearer.mjs` 檢查 USB-SERIAL CH340 連線與資料夾內 CSV 健康狀態。
- [ ] **校正檔驗證**：確認原廠軟體已載入對應機台序號之出廠校正檔，無 `0.2 ms` 鎖死或單點 `e+30` 溢位異常。
- [ ] **暗電流校準（Dark Calibration）**：以不透光黑蓋完全覆蓋餘弦漫射窗，於軟體中執行一次扣暗。

## 2. 標準量測與三連拍重複性程序（SOP）

1. **樣品登錄**：記錄委託單位、樣品名稱、批號與唯一樣品編號（`EUT-XXX`）。
2. **預熱穩定**：待測 LED 燈具點亮預熱 **15–30 分鐘**，直至亮度與電功率波動 $< 0.5\%$。
3. **固定距離**：將餘弦校正窗垂直對準光源中心並固定量測距離（建議 $0.5\text{ m}$ 或 $1.0\text{ m}$）。
4. **最佳曝光設定**：優先啟用自動曝光，確認軟體顯示 `曝光状态：正常` 且曲線平滑無削頂（建議峰值位於量程 60%–85%）。若自動曝光異常，改以手動 `20 / 50 / 100 ms` 測試。
5. **三連拍擷取**：同一測點連續擷取並匯出 **3 份 CSV**（`shot1.csv`, `shot2.csv`, `shot3.csv`），交由系統自動計算平均光譜與重複性誤差（$\Delta\text{CCT}$、$\text{Lux RSD\%}$、$\Delta x,y$）。
6. **保留原始檔**：禁止手動編修原始 CSV 內容。

## 3. 自動化報告產出、比對與正式歸檔指令

### A. 單筆或三連拍平均產出正式報告（含自動 ISO 歸檔）
```powershell
# 1. 客戶簡報一頁版 (summary)
node cli.mjs --input shot1.csv --preset summary --out output/client_summary

# 2. 三連拍平均 + ISO 17025 完整版 + 自動 SHA-256 歸檔
node cli.mjs --input shot1.csv,shot2.csv,shot3.csv --preset iso17025 --sample "樣品型號" --client "客戶名稱" --archive

# 3. 雙光源比對報告（例如 A 燈 vs B 燈，或 0h vs 6000h 老化比對）
node cli.mjs --input lamp_B.csv --compare lamp_A.csv --sample "樣品B (對照樣品A)" --out output/ab_compare
```

### B. 網頁工作台操作（拖曳上傳 + 即時預覽 + 匯出 PDF）
```powershell
npm run serve
# 開啟瀏覽器前往 http://127.0.0.1:3456/web/
```

## 4. 期間核查與年度校準週期

| 項目 | 週期 | 執行方法 | 允收標準 |
| :--- | :---: | :--- | :--- |
| **暗背景歸零** | 每次量測前 | 遮光扣暗並確認基線為零 | 無單點突波 / 溢位 |
| **三連拍重複性** | 每批樣品 | `cli.mjs --input a.csv,b.csv,c.csv` | $\text{Lux RSD} < 1.5\%$、$\Delta\text{CCT} < 20\text{ K}$ |
| **月度標準燈核查** | 每月一次 | 測專用穩定標準燈並加 `--archive` 記錄於 `archive/monthly_check_log.csv` | $\Delta x, y < 0.003$、$\Delta\text{Lux} < 3\%$ |
| **正式實驗室校準** | 每年一次 | 送原廠或 TAF / NIST 溯源機構校正並更新 `config/lab-profile.json` 校正日期 | 取得最新校正證書 |
