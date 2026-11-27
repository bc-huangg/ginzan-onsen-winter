# 資產來源與授權清單（Assets & Licenses）

本清單詳實紀錄本專案所有外部 CC0 資產、AI 生成貼圖與原創 Blender 建築之來源與授權。

## 1. Poly Haven PBR 材質與 HDRI（CC0 1.0 Public Domain）

| 用途分類 | Asset ID | 解析度與通道 | 授權 | 來源連結 |
|---|---|---|---|---|
| 深色古杉木板牆與橋面木板 | `dark_wooden_planks` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/dark_wooden_planks |
| 深褐結構柱樑、窗框與欄杆 | `dark_wood` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/dark_wood |
| 白漆喰灰泥牆體 | `white_plaster_02` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/white_plaster_02 |
| 融雪濕潤花崗石板步道 | `cobblestone_floor_04` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/cobblestone_floor_04 |
| 銀山川石砌護岸與橋墩 | `rustic_stone_wall_02` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/rustic_stone_wall_02 |
| 自然粉雪與屋簷積雪 | `snow_02` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/snow_02 |
| 傳統深灰瓦片屋頂 | `grey_roof_tiles_02` | 2K (ORM 合併) | CC0 1.0 | https://polyhaven.com/a/grey_roof_tiles_02 |
| 冬夜藍調環境反射 IBL HDRI | `dikhololo_night` | 2K HDR | CC0 1.0 | https://polyhaven.com/a/dikhololo_night |

## 2. AI 生成補充貼圖與向量排版招牌（專案原創，零烘焙陰影／無假文字）

| 檔案名稱 | 用途 | 製作方式 |
|---|---|---|
| `custom/shoji_warm_interior.png` | 大正旅館障子紙暖光窗景（2x2 室內亮度落差變化） | AI 正交平拍無透視生成（無文字） |
| `custom/taisho_stained_glass.png` | 大正浪漫彩繪玻璃窗花 | AI 正交平拍無透視生成（無文字） |
| `custom/kotee_plaster_relief.png` | 山牆白漆喰鏝繪浮雕 | AI 漫射正交平拍生成（無陰影、無文字） |
| `custom/kanban_*.png` | 旅館直書木招牌（能登屋／白銀楼／雪見屋） | Node SVG 向量明朝字體 + 木紋合成（零 AI 假字） |
| `custom/noren_*.png` | 傳統和風布質暖簾（藍染「湯」／茜紅「泉」） | Node SVG 向量字體 + 亞麻布紋合成（零 AI 假字） |

## 3. Blender 5.3.0 原創 3D 建築與場景資產

- 所有 GLB 均由 `blender_scripts/` 原創腳本建模、烘焙 UV1 Lightmap 並以 `scripts/optimize-assets.mjs` 進行 Meshopt 幾何壓縮與 KTX2/BasisU 貼圖壓縮。

## 4. 空間音訊錄音素材（CC0 / Public Domain）

| 檔案名稱 | 用途 | 授權 | 來源連結 |
|---|---|---|---|
| `public/assets/audio/ginzan_river_stream.ogg` | 銀山川礫石溪流空間定位音床（HRTF） | Public Domain | https://commons.wikimedia.org/wiki/File:Shallow_small_river_with_stony_riverbed.ogg |
| `public/assets/audio/winter_night_wind.ogg` | 冬夜峽谷風聲環境音床 | CC0 1.0 | https://commons.wikimedia.org/wiki/File:Howling_wind.ogg |
| `public/assets/audio/shirogane_waterfall.ogg` | 北端白銀瀑布空間定位水聲（HRTF，搭配低通濾波） | Public Domain | https://commons.wikimedia.org/wiki/File:Flowing-water-100019.ogg |
