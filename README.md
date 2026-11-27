# 銀山温泉 — 冬夜散策（Ginzan Onsen Winter Night 3D）

以 Three.js WebGL2 與 Blender 5.3 管線打造的大正浪漫山形銀山溫泉 110 公尺冬夜即時互動 3D 網頁。場景重現能登屋望樓木造旅館、白漆喰彩繪玻璃立面、雪見緣側、和樂足湯與昭和圓筒郵筒、三座拱橋、銀山川即時平面倒影，以及最北端的白銀瀑布玄武岩雪峽谷。

## 主要特色

- **寫實冬夜光影與四種氣候預設**：藍調時刻（預設）、深夜濃墨、大雪紛飛、冷冽晴夜，獨立切換實體冷月與月暈、雙層銀邊雪雲、多色溫閃爍星空／冬銀河、月光陰影、大氣霧、飄雪風場與瓦斯燈散射暈光。
- **物理材質與街道收邊**：Poly Haven 2K PBR 共用 BasisU KTX2 貼圖庫、6 棟英雄資產 Cycles UV1 AO 光照貼圖、融雪濕石板局部燈光倒影、障子窗和紙光影層次、和樂足湯 FBM 波紋法線、隨風微擺的暖簾與提燈，以及南北兩端實景收邊（案内茶屋、白漆喰土藏、燒杉板塀、山道石階與山神朱紅鳥居）。
- **三種體驗模式**：
  - **自由漫步**：`three-mesh-bvh` 膠囊碰撞體，支援橫跨南／中／北三座拱橋、白銀觀瀑平台與和樂足湯避障，並提供觸控單指環顧。
  - **電影導覽**：Catmull-Rom 平滑運鏡軌道，支援暫停、切段、倍速與按鍵無縫接手。
  - **專業攝影模式**：14–135mm 全片幅等效焦距、點擊畫面自動對焦（含 AF 視覺準星）與實體景深、EV／色溫／色調微調、5 款冬夜底片模擬（標準藍調 / CineStill 800T / Portra 400 / Classic Chrome / Ilford HP5 黑白）與銀鹽微粒、動態時間流凍結（`0×` / `0.25×` / `1×`），以及 VRAM 保護的 4K 多幀抗鋸齒 PNG 匯出（預設純淨無浮水印，可選和風明信片邊框與落款印章）。
- **日文／繁體中文即時雙語切換**與 7 處 3D 文化名所導覽點。
- **空間聲景系統（Web Audio HRTF）**：結合公有領域／CC0 真實錄音（銀山川礫石溪流、冬夜峽谷風、北端白銀瀑布）、材質感知腳步聲與機械快門音效。

## 操作鍵位

| 按鍵／手勢 | 功能 |
|---|---|
| `WASD` / 方向鍵 | 自由漫步（`Shift` 快走、`Ctrl` 緩步） |
| 滑鼠拖曳／單指觸控／「鎖定視角」 | 環顧四周 |
| `1` – `8` | 切換 8 組精選觀景機位 |
| `P` | 進入／離開專業攝影模式（攝影模式中 `Q/E` 升降、點擊畫面自動對焦） |
| `H` | 隱藏／顯示所有介面（純淨賞景模式） |

## 開發與建置指令

```bash
# 安裝相依套件
npm install

# 啟動本機開發伺服器 (http://localhost:5173)
npm run dev

# 型別檢查與單元測試
npm run typecheck
npm run test

# 正式建置與預覽
npm run build
npm run preview
```

### 資產最佳化管線

```bash
# 重新壓縮 Blender 原始匯出的 GLB（Meshopt）與貼圖（BasisU KTX2）
npm run assets:optimize
```

## 靜態部署（Cloudflare Pages）

- **Build command**：`npm run build`
- **Build output directory**：`dist`
- **Node 版本**：建議 `NODE_VERSION=22`
- **資產與快取配置**：`public/_headers` 已設定靜態模型、BasisU KTX2 貼圖與解碼器長效快取；建置步驟會自動自 `dist/` 剃除已有 `.ktx2` / `.webp` 對應檔的冗餘 PNG 原圖。

## 技術架構與效能指標

- **渲染引擎**：Three.js `0.187` + `postprocessing`（單次 ACES Filmic 色調映射）+ `n8ao` + `three-mesh-bvh`。
- **資產策略**：所有 GLB 均採零內嵌貼圖 Meshopt 壓縮，於執行期對應共用 KTX2 材質庫，確保 8GB 顯存（如 RTX 2060 SUPER）在 Ultra 藍調時刻下維持穩定高幀率。
- **外部素材授權**：完整 PBR 貼圖、HDRI 與公有領域／CC0 錄音出處見 [`ASSETS_LICENSES.md`](./ASSETS_LICENSES.md)。
