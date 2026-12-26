# Sketch Board (`sketch-whiteboard`) 專案規範

本專案遵循同層 `../webapp-kit/AGENTS.md`（若無法存取共用庫，參閱備援快照 `docs/WEBAPP-RULES.md`）與 `../webapp-kit/docs/TASTE.md`。

## 範圍與定位
- Top 100 公投榜 **#043｜攝影設計與繪畫工藝**（對標 Excalidraw+ / Miro / Concepts）。
- 100% 純前端靜態網頁（零後端、零帳號、零廣告、零外部執行期 CDN），支援桌機與手機 RWD、離線單檔 `offline.html` 與本機 `localStorage` 自動存檔。
- 目錄歸類：**(C) 可泛化工具**（不加硬地區限定 `data-region` 標記）。
- 當前版本：**`v001 · Beta`**（`version.js` 嚴格保持 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta`）。

## 語系與 Beta 策略
- 共用外殼（說明、更新、歷史版本、安裝教學、作者與回饋連結）沿用 `webapp-kit` 完整 18 語系。
- 畫布產品介面於 `v001 · Beta` 先提供精緻**英文（`en`）與繁體中文（`zh-TW`）雙語 UI**（其餘語系回退英文，維持 `ar` RTL 版面兼容）；轉正前再補齊 18 語系產品文案並執行 Persona QA 畢業考。
- `tools/directory-names.json` 已填齊全部 18 語系公開目錄名稱。

## 專案例外與技術護欄
- Canvas DPR 上限 `2`，PNG 匯出上限單邊 `4096px` / 總面積 `12MP`，避免 iOS Safari 繪圖緩衝記憶體溢位。
- 頁首 `#helpDialog` 必須維持文件中第一個 `<dialog>` 節點，以相容 `site.js` 的更新重載保護邏輯。
- 手機（`≤ 430px`）頂部工具列採上下兩排避免重疊，`#stylePanel` 於 `top: 114px` 展開，底部繪圖工具列採 `5 × 2` 對稱格線，確保所有主要觸控區達 `≥ 44×44px` 且零水平溢位。
- 統計路徑嚴格限定 `https://peterkuo.github.io/sketch-whiteboard/`（與 `/index.html`）且無任何使用者草圖、文字或參數外傳。

## 常用指令
```powershell
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```
