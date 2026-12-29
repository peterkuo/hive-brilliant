# Hive Brilliant Master (`hive-brilliant`) — Handoff

- **目前版本**：`v001`
- **發布狀態**：**本機已乾淨提交，待 GH 發布員單線建倉、推送、啟用 Pages 並投遞 `directory-queue`**（依新 App 首發 GH 單線解耦規範，本對話不執行 `gh repo create`）。
- **硬防線驗收結果**：
  - `node tools/offline.mjs`：PASS
  - `node --test tools/verify.mjs tests/hive-brilliant.test.mjs`：**14 / 14 PASS**（含零母版 slug 殘留、P2P 房間命名空間隔離、6 組妙手擺局、Beetle Crown Drop-Mate、PLM Pillbug Queen Rescue 多步虛影、3 種 AI 風格、名局 `brilliantPlies`）
  - `test-profile.mjs . --require-confirmed`：PASS
  - `stability-lint.mjs . --strict`：PASS（0 error, 0 warn）
  - `stability-smoke.mjs .`：PASS（8/8 gates）
- **獨立唯讀評審團 2.1 結果**：
  - Round 1：88/100（2 項 P1：P2P 房間命名空間改用 `CFG.id`、自動鏡頭納入虛影六角格並保留上方評估條空間＋手機 `#evalSlot` 換行）
  - Round 2：**PASS · 98 / 100（0 P0, 0 P1）**
- **本機預覽指令**：`node C:\projects\webApp\hive-brilliant\tools\preview.mjs`

## 2026-12-29 多語增量（v002）

補齊手牌、昆蟲、規則與評估選項。依 R234 r2 核對 18 語入口、德語與阿語切換及已存偏好，已重建 offline.html。verify、嚴格 lint、smoke 通過。由 v001 升至 v002。僅複驗此變動及直接影響，未重評整款。

## 2026-12-29　R236 單庫驗證

預覽及煙霧測試依頁面實際依賴允許 brilliant.js。僅調整開發工具與測試，交付內容與版號不變。

## v003 回歸檢查

切桌時撤銷單人 AI，防止舊局干預新局。R252 檢查局面與控制權，保留正常單人回合。
