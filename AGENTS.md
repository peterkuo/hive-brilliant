# 昆蟲棋妙手大師 (`hive-brilliant`) — Workspace Guide

- **母版來源**：`C:\projects\webApp\hive`（MIT License，純前端零相依 Base + PLM 擴充）
- **定位**：專為「甲蟲登頂壓制／落地絕殺、蚱蜢越門盲點突襲、PLM 球潮蟲神救援傳送、行軍蟻釘子牽制與蜂后絕境解圍」打造的昆蟲棋妙手大師版。
- **核心模組**：
  - `engine.js`：無邊界六角網格（Pointy-top axial）、Tarjan 關節點（One Hive Rule）、門禁（Freedom to Move）、Base 11 子＋PLM 14 子、UHP 與 HIVE1 編解碼。
  - `brilliant.js`：昆蟲棋 `!!` 妙手偵測器、`buildGhostPath()` 多步虛影推演、6 組精選妙手擺局 `BRILLIANT_SETUPS`。
  - `ai.js`：支援 `normal` / `magician` / `sparring` 三種 AI 風格，以及 `off` / `prefer` / `active` / `romantic` 四段評估策略與 `rolloutPV()`。
  - `app.js` / `index.html` / `style.css`：青色 `!!` 徽章與半透明虛影箭頭＋六角框（`②③④`）、`#evalBrilliantSelect`、`#setupPresetSelect`、`#studyBrilliantJumpBtn`、`#sparringHintBtn`。
- **驗收命令**：
  - `node tools/offline.mjs`
  - `node --test tools/verify.mjs tests/hive-brilliant.test.mjs`
  - `node ../webapp-kit/tools/test-profile.mjs . --require-confirmed`
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict`
  - `node ../webapp-kit/tools/stability-smoke.mjs .`
