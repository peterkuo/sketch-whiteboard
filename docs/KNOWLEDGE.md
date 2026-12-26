# Sketch Board 專案知識庫（`docs/KNOWLEDGE.md`）

## 🎯 願景、憲法與真人原話
- Top 100 #043「極簡手繪白板與架構草圖 Sketch Board」，對標 Excalidraw+ / Miro / Concepts。
- 80/20 純淨核心：零登入無限畫布、手繪感幾何圖形與連接箭頭，支援本地存檔與匯出透明 PNG/SVG，免訂閱、零廣告、零雲端上傳。
- 嚴守新 App 首發 GH 單線解耦規範：本機完成驗收與首次 commit 後交由 GH 發布員單線建倉。

## 💡 給人看的技術真相與決策依據
- **手繪抖動不閃爍**：採用 Mulberry32 決定性亂數種子（依元素 `seed` 產生），避免每次重繪／移動時線條跳動，同時讓 Canvas 即時畫面與 SVG 匯出保持一致手感。
- **iOS Safari 記憶體防線**：即時畫布 DPR 上限 `2`、PNG 匯出上限單邊 `4096px` 與總面積 `12MP`，避免行動裝置 Safari 因超大 canvas 崩潰空白。
- **Beta 雙語策略**：共用外殼（說明／更新／安裝／回饋）完整維持 18 語系，`uiMessages` 在 `v001 · Beta` 先聚焦 `en` 與 `zh-TW`（其餘回退英文，維持 `ar` RTL 版面），`tools/directory-names.json` 則一次填妥 18 語系名稱。

## ⭐ 核心決策與踩坑解法
- **`#helpDialog` 必須排第一個 `<dialog>`**：`site.js` 的更新判斷使用 `document.querySelector('dialog').open`，把 `#exportDialog` 放在後面才能避免誤判。
- **手機 `≤ 430px` 雙排頂部浮動列**：將 `.bar-left` 置於 `top: 8px`、`.bar-right` 置於 `top: 60px`，並把 `#stylePanel` 設為 `top: 114px`，讓所有按鈕維持 `≥ 44×44px` 且展開樣式面板不遮擋按鈕。

## 📥 近期收件區
- 2026-12-26：`v001 · Beta` 首版實作、直向手機範例排版與縮放格點倍增優化完成，通過全部自動化驗收（`verify.mjs` 19/19、`stability-lint` 0 錯 0 警、`stability-smoke` 5/5、無頭 Edge CDP 端對端），本機首次提交並標註待 GH 發布。
