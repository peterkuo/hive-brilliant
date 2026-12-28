# 昆蟲棋妙手大師 (Hive Brilliant Master)

基於 `hive` 打造的**妙手大師版（Brilliant Edition）**，聚焦昆蟲棋最具張力的戰術美學——**甲蟲登頂壓制與落地絕殺（Beetle Crown / Drop-Mate）**、**蚱蜢越門盲點突襲（Grasshopper Gate-Bypass）**、**PLM 球潮蟲神救援傳送（Pillbug Queen Warp）**、**行軍蟻外圍收口（Ant Pin Strike）**與**五面受敵蜂后解圍**。

## 核心特色

- **AI 風格切換（開新局對話框）**：
  - `正常（純最強）`：純粹以 PVS + Zobrist TT + 1-ply 絕殺防線走最強手。
  - `魔術師（積極打 !!）`：在安全底線內優先打出甲蟲登頂、蚱蜢突襲與強迫包圍妙手。
  - `餵球陪練（製造 !! 機會）`：維持蜂巢包圍與疊子張力讓玩家練習在實戰中打出 `!!`；提醒預設關閉，可開啟並使用兩段分級提示；玩家打出 `!!` 後 AI 立即轉為最強防守。
- **我方 `◎ 評估` 妙手模式與多步虛影推演**：
  - 提供 `標準評估` / `!! 優先` / `!! 積極` / `!! 浪漫進攻` 四段策略。
  - 盤面上以青色 `!!` 徽章、實線／虛線箭頭與半透明六角虛影（`②③④`，可調 `0/2/4` 步）展示後續攻防路線（猜步模式自動隱藏，截圖/分享標記 `data-share-omit="1"`）。
- **精選妙手擺局與名局直達**：
  - 擺殘局內建 6 組精選妙手局面（甲蟲落地絕殺、蚱蜢越門絕殺、PLM 球潮蟲神救援、行軍蟻繞邊絕殺、蚱蜢跳離救蜂后、甲蟲登頂壓制黑后）。
  - 名局與詰題新增 `!! 妙手名局` 分類與 `!! 直達妙手` 一鍵跳轉按鈕。
- **完全離線可用與 18 國語系**：保留單檔離線 HTML、PWA Service Worker、護眼背景與 P2P 連線對弈。

## 本機開發與驗收

```bash
node tools/preview.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/hive-brilliant.test.mjs
```

## 授權

MIT License — © 2026 TaiOne.
