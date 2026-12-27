# 專案交接（Sketch Board / `sketch-whiteboard`）

> **狀態：本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**

## 目標與使用情境
- Top 100 陪審團公投榜 **#043｜攝影設計與繪畫工藝**（對標 Excalidraw+ / Miro / Concepts）。
- 零登入無限畫布手繪白板與架構草圖工具：免帳號、免訂閱、零廣告、零雲端上傳、3 秒即開；開箱內建可編輯範例流程圖，支援透明 PNG / SVG 匯出、一鍵 JSON 備份還原與離線單檔下載。

## 使用者已確認的偏好、專案例外及原因
- 使用者當次明確授權一次完成建置、實作、自動化驗收、本機 Git 首次提交、填妥 `tools/directory-names.json`、登記 Local 清單並釋放鎖，**嚴守 GH 單線發布解耦規範**（不在本對話跑 `gh repo create`、不推送 GitHub、不改 `webApps`）。
- 採 `v001 · Beta` 試作版標記（`version.js` 保持 `v001`，頁首低調顯示 `v001 · Beta` 與不可點擊純文字 `by TaiOne`）。
- Beta 期介面採繁中＋英文雙語 UI，共用說明外殼保留全 18 語系，`tools/directory-names.json` 已填妥全 18 語系名稱；屬 (C) 可泛化工具（不標記 `data-region`）。

## 檔案分工、資料保存、版本與快取機制
- `index.html`：主畫面、浮動工具列、`#stylePanel`、`#helpDialog`（首位 `<dialog>`，相容 `site.js` 更新護欄）、`#exportDialog`。
- `sketch.js`：決定性手繪幾何引擎（Mulberry32 種子抖動不閃爍）、Canvas2D 與 SVG 雙端渲染、箭頭吸附邊界演算法、SVG / 透明 PNG 匯出（單邊 `≤ 4096px`、面積 `≤ 12MP` 保護 iOS 記憶體）、JSON 結構淨化驗證。
- `app.js`：無限畫布縮放平移（滾輪／雙指捏合／空白鍵拖曳）、選取與多選框選、移動／縮放／端點拖曳、連點原地編輯文字、60 步 Undo/Redo、防抖 `localStorage` 自動存檔（鍵名 `sketch-whiteboard.board.v1`、`sketch-whiteboard.language`）與損毀自癒。
- `locales.js`：保留 18 語系共用鍵 `messages`，附加 `en` / `zh-TW` 畫布詞彙 `uiMessages`。
- `sw.js`：快取清單含 `./sketch.js` 與全部本地資源；區分瀏覽器自動更新與安裝版手動更新。
- `version.js`：`const RELEASE = 'v001';`

## 單檔離線版產生與驗收、授權和素材來源
- `offline.html` 由 `node tools/prepare-preview.mjs`（呼叫 `tools/offline.mjs`）產生，內嵌 CSS/JS/`LICENSE`，零外部 CDN 與統計，僅保留 `#feedback` 精確白名單連結。
- 全部程式、SVG 圖示與 `tools/icons.mjs` PNG 圖示皆為原創 MIT 授權（TaiOne）。詳見 `docs/RIGHTS.md`。

## 本次更新的通用偏好與範本同步狀態
- 2026-12-26 由 `webapp-kit` 最新範本建立（保留 `.webapp-kit` 基準與 `docs/WEBAPP-RULES.md` 規則快照）。
- 依 `TASTE.md`：低彩度暖紙與森綠墨色、統一線條 SVG 圖示、零 emoji 按鈕、等寬縮放讀數、首屏 1 秒可用。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- Local 測試清單（`webapp-kit/catalog.local`）：已登記 `sketch-whiteboard`（顯示名稱 `Sketch Board`）並執行 `--refresh`。
- GitHub 公開 `webApps` 目錄：**尚未登記（待 GH 發布員單線建倉、啟用 Pages 與投遞 `directory-queue`）**。

## 本機預覽、測試、建置及發布指令
```powershell
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 預期儲存庫：`peterkuo/sketch-whiteboard`（公開，分支 `main`，Pages 來源 `main` 根目錄）。
- 預期正式網址：`https://peterkuo.github.io/sketch-whiteboard/`
- 當前遠端狀態：**尚未建倉、尚未設定 `origin`、尚未推送**（待 GH 發布員接手）。

## 如何查核線上版本與本機待發布內容
- 發布後比對 `git rev-parse HEAD` 與 `git ls-remote origin refs/heads/main`，並核對 `https://peterkuo.github.io/sketch-whiteboard/version.js` 與首頁 `v001 · Beta`。

## 統計、搜尋驗證及索引狀態
- GoatCounter 端點 `https://taione.goatcounter.com/count`，路徑 `/sketch-whiteboard/`，標題 `sketch-whiteboard`；僅在 `https://peterkuo.github.io` 正式入口啟用（已通過 `tools/verify.mjs` 模擬攔截驗證）。
- Google Search Console：尚未設定（待正式發布後視需要處理）。

## 已測項目與結果、實機待測項目
- **`node tools/prepare-preview.mjs`**：PASS（輸出 `Preview v001`，重建 `offline.html`）。
- **`node --test tools/verify.mjs`**：PASS（19/19 通過，含 18 語共用鍵、`directory-names.json`、GoatCounter 路徑隔離、離線白名單、歷史封存防呆、預覽放行清單、零孤兒互動控件與 `site.js` `boardDirty` 更新護欄）。
- **`webapp-kit/tools/stability-lint.mjs sketch-whiteboard`**：PASS（0 error, 0 warn）。
- **`webapp-kit/tools/stability-smoke.mjs sketch-whiteboard`**：PASS（5/5 gates）。
- **無頭 Edge CDP 端對端驗收（測後已刪除暫存腳本與截圖）**：
  - 靜態掃描：53 個 DOM `id` 無重複、無寫死根路徑。
  - 桌機（`1280×800`）與手機（`390×844`）：0 水平溢位、0 被遮擋控件、手機全按鈕 ≥ 44×44px、`#stylePanel` 展開無重疊、頁首顯示 `v001 · Beta` 與 `by TaiOne`。
  - 核心流程：範例流程圖渲染（桌機橫向 140%、手機直向 89%）、繪製矩形／箭頭／手繪畫筆、Undo/Redo、透明 SVG 與紙底 SVG 匯出、透明 PNG `Blob` 匯出（134,195 bytes）、`localStorage` 重載保留、清空後 Undo 救回、`zh-TW` 切換（`手繪白板`）。
  - 極端語系與離線：`de` / `ar` RTL 手機版零溢位與零遮擋；`file://.../offline.html` 實開互動正常、無 SW 更新按鈕；全程 0 `console.error`、0 `pageerror`、0 失敗請求。
- 實機待測：iPhone/iPad Safari 與 Android Chrome 雙指捏合縮放、主畫面加入名稱、觸控連點編輯文字、PNG/JSON 下載行為。

## 已知限制與下一步
1. GH 發布員單線建立 `peterkuo/sketch-whiteboard`、推送 `main`、啟用 Pages、線上驗收後投遞 `directory-queue`。
2. 轉正前（移除 `Beta` 標記）補齊剩餘 16 語系畫布 UI 文案並通過 Persona QA 畢業考。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T15:18:59.823Z
- **GitHub 儲存庫**：https://github.com/peterkuo/sketch-whiteboard（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/sketch-whiteboard/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs sketch-whiteboard --sync --queue` 投遞至 `webApps` 待合批收錄。

- 2026-12-27 (v002): 依 R105/R154 補齊 `[hidden] { display: none !important; }` / `#toast:not(:popover-open):not(.show)` 防護，`stability-lint` 0 錯誤與 `stability-smoke` 8/8 通過。
