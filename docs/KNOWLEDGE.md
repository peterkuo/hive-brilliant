# Hive Brilliant Master — Project Knowledge

## 🎯 願景、憲法與真人原話
- 承襲全系列妙手大師規格（系列第 12 款大滿貫）：介面維持與母版 `hive` 一致；AI 支援「正常 / 魔術師 / 餵球陪練（預設不提示，可開關與分級提示）」；我方 `◎ 評估` 支援 `off / prefer / active / romantic` 與多步半透明虛影推演（`②③④`）；擺殘局內建精選妙手局、名局新增 `!! 妙手名局` 分類與直達按鈕。
- 嚴格隔離母版識別：`config.js`、GoatCounter、歷史版本下載檔名、localStorage key、Service Worker、manifest、sitemap、canonical/hreflang URL 均須完全指向 `hive-brilliant`，並以單元測試防呆。

## 💡 給人看的技術真相與決策依據
- **昆蟲棋的妙手靈魂**：昆蟲棋沒有傳統棋盤與吃子，但「單一蟲群連通限制（One Hive）」、「門禁（Freedom to Move）」、「甲蟲爬頂改色壓制」與「PLM 球潮蟲傳送救援」構成了極具戲劇性的反直覺妙手。
- **虛影疊加防重疊**：昆蟲棋同一格可能被甲蟲反覆爬上爬下或同點進出，因此 `layer-ghost` 記錄 `usedPts` 並對同座標的後續編號圓標自動垂直偏移，確保 `!! → ② → ③ → ④` 清楚易讀。

## ⭐ 核心決策與踩坑解法
- `HiveEngine.HiveState.fromPositionCode(...)` 是解碼 `HIVE1|...` 的正確靜態方法。
- `layer-ghost` 標記 `data-share-omit="1"` 且在猜步模式（`studyGuess`）下強制隱藏。
- 幫助頁其他作品連結改為 `id="moreApps"` 以對齊共通規範。

## 📥 近期收件區
- `v001` 已通過全套硬防線（14/14 測試、`stability-lint` 0/0、`stability-smoke` 8/8）與獨立唯讀評審團 2.1 Round 2（**98/100 PASS**，0 P0/P1），修正了 P2P 房間命名空間隔離、`updateCameraAuto()` 虛影取景與上方評估條留白，以及手機 `#evalSlot` 換行；本機已提交並登記 `catalog.mjs`，待 GH 發布員單線建倉上架。
