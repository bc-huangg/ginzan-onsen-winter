import { type QualityTier } from './qualityPresets';
import { type FilmProfileId } from '../engine/PostProcessPipeline';

export type UiLocale = 'ja' | 'zh-Hant';

export function getInitialLocale(): UiLocale {
  try {
    const saved = localStorage.getItem('ginzan_locale');
    if (saved === 'ja' || saved === 'zh-Hant') return saved;
  } catch {
    // Ignore storage restrictions or SSR/test environments without localStorage
  }
  return 'ja';
}

export interface LocaleBundle {
  htmlLang: string;
  pageTitle: string;
  brandSub: string;
  audioOn: string;
  audioOff: string;
  fullscreenEnter: string;
  fullscreenExit: string;
  pointerLock: string;
  pointerUnlock: string;
  tourPause: string;
  tourResume: string;
  tourReadout: (index: number, total: number) => string;
  vpAnnounce: (label: string) => string;
  loadingManifest: string;
  loadingHdri: string;
  loadingMaterials: string;
  loadingModel: (id: string) => string;
  loadingProp: (id: string, count: number) => string;
  loadingCollision: string;
  loadingReady: string;
  photoRendering: string;
  photoFailed: string;
  touchHint: string;
  touchPhotoNote: string;
  localeToggleLabel: string;
  postcardTitle: string;
  postcardSubtitle: string;
  postcardSeal: string;
  filmProfiles: Record<FilmProfileId, string>;
  qualityDescriptions: Record<QualityTier, string>;
  viewpoints: Record<string, string>;
  hotspots: Record<string, { title: string; summary: string }>;
  textById: Record<string, string>;
  textBySelector: Array<[string, string]>;
  optionTextBySelector: Array<[string, string]>;
}

export const LOCALE_BUNDLES: Record<UiLocale, LocaleBundle> = {
  ja: {
    htmlLang: 'ja',
    pageTitle: '銀山温泉 — 冬夜散策 | Ginzan Onsen Winter Night 3D',
    brandSub: '山形・冬夜実景',
    audioOn: '音楽 入',
    audioOff: '音楽 切',
    fullscreenEnter: '全画面',
    fullscreenExit: '全画面解除',
    pointerLock: '視点固定',
    pointerUnlock: '視点解除 (Esc)',
    tourPause: '一時停止',
    tourResume: '再開',
    tourReadout: (index, total) => `画角 ${index + 1} / ${total}`,
    vpAnnounce: (label) => `視点切替：${label}`,
    loadingManifest: '銀山温泉シーン構成を読み込み中…',
    loadingHdri: '冬夜ブルーアワー環境光を構築中…',
    loadingMaterials: '共有 KTX2 GPU 圧縮マテリアルを読み込み中…',
    loadingModel: (id) => `建築モデルを読み込み中：${id}`,
    loadingProp: (id, count) => `街灯・小物を配置中：${id} × ${count}`,
    loadingCollision: '歩行コリジョンを初期化中…',
    loadingReady: '準備完了',
    photoRendering: '多フレームAAで高精細画像を現像中…',
    photoFailed: '撮影に失敗しました。解像度を下げてお試しください。',
    touchHint: '左スティックで移動 · 右側ドラッグで周囲見渡し · 2本指ピンチで写真ズーム',
    touchPhotoNote: '左スティックで移動 · ▲▼で高さ調整 · 画面タップでAF · 2本指ピンチで焦点距離',
    localeToggleLabel: '繁中',
    postcardTitle: '銀山温泉',
    postcardSubtitle: '山形・冬夜散策',
    postcardSeal: '銀山',
    filmProfiles: {
      standard: '標準ブルー',
      cinestill800t: 'CineStill 800T',
      portra400: 'Portra 400',
      classicChrome: 'Classic Chrome',
      ilfordHp5: 'Ilford HP5 白黒',
    },
    qualityDescriptions: {
      cinema: '最高峰シネマ画質（フル解像度N8AO・高精細反射・2.0x DPR）',
      ultra: '標準リアルタイム最高画質（1.5x DPR・MSAA 2x・半解像度N8AO）',
      high: '滑らかな高画質（1.25x DPR・軽量N8AO）',
      medium: 'フレームレート優先（1.0x DPR・ベイク済みAO）',
    },
    viewpoints: {
      'main-bridge': '中橋からの定番全景',
      'riverside-closeup': '川岸の低角水鏡',
      'street-center': '百米温泉街の奥行き',
      'elevated-overview': '雪峡谷の温泉街俯瞰',
      'lantern-corner': '南橋・提灯の路地角',
      'yukimiya-engawa': '雪見縁側と朱塗りの北橋',
      'shirogane-waterfall': '白銀の滝・雪峡谷',
      'ryokan-closeup': '望楼木造旅館の近景',
    },
    hotspots: {
      'notoya-watchtower': {
        title: '大正望楼木造旅館',
        summary: '大正末期に再建された四層木造旅館。屋根中央の望楼、唐破風の玄関庇、外廊下の朱欄干が銀山温泉の象徴的な佇まいを織りなします。',
      },
      'gas-lamp': {
        title: '大正ロマンのガス灯',
        summary: '銀山川の石欄干に沿って並ぶ鋳鉄製ガス灯。夕暮れとともに2500Kの柔らかな琥珀色の灯りがともり、蒼い雪夜を温かく照らします。',
      },
      'shikkui-kotee': {
        title: '白漆喰とステンドグラス',
        summary: '白漆喰の壁面と黒褐色の木骨が織りなす伝統意匠に、妻壁の鏝絵と大正洋風のステンドグラスが調和した和洋折衷の建築美です。',
      },
      'yukimiya-engawa': {
        title: '雪見縁側と朱塗りの橋',
        summary: '川面へせり出す木造縁側に提灯が揺れ、その先に佇む朱塗りの太鼓橋が奥の白銀公園へと旅人を導きます。',
      },
      'warashiyu-footbath': {
        title: '和楽足湯（わらし湯）',
        summary: '銀山川沿いに佇む木造の公共足湯。源泉かけ流しの温かな湯に足を浸し、立ちのぼる湯煙の向こうに大正ロマンの雪夜景を眺められます。',
      },
      'lantern-corner': {
        title: '提灯の路地角',
        summary: '南の石木古橋たもとに佇む静かな一角。深い杉庇の下に連なる和紙提灯の灯りが、雪解けの濡れた石畳に淡く映り込みます。',
      },
      'shirogane-waterfall': {
        title: '白銀の滝・冬雪峡谷',
        summary: '温泉街最奥の白銀公園に落ちる玄武岩の瀑布。厳冬期には巨大な氷柱と立ち込める水煙が幻想的な終着景を描き出します。',
      },
    },
    textById: {
      'loading-title': '冬夜散策',
      'load-status': '描画パイプラインと資産を初期化中…',
      'btn-hotspots': '名所案内',
      'btn-help': '操作',
      'btn-mode-explore': '自由散策',
      'btn-mode-tour': 'シネマ案内',
      'btn-mode-photo': '写真撮影',
      'btn-panel-atmo': '雰囲気・光',
      'btn-panel-views': '絶景視点',
      'btn-panel-settings': '画質・設定',
      'btn-reset-spawn': '初期位置',
      'btn-hide-ui': '隠す',
      'btn-tour-prev': '前へ',
      'btn-tour-next': '次へ',
      'btn-reset-scene': '環境を初期化',
      'btn-photo-shutter': 'シャッター撮影（PNG保存）',
      'btn-photo-hide-ui': 'プレビュー純化（H）',
      'btn-restore-ui': 'UIを表示（H）',
      'photo-time-label': '時間の流れ（雪・川・湯煙）',
      'photo-film-label': '冬夜フィルムシミュレーション',
      'opening-title-sub': '冬夜散策',
      'context-lost-title': 'WebGL 描画コンテキストが一時停止しました',
      'context-lost-msg': 'GPU 復帰を待機しています。戻らない場合は再読み込みしてください。',
      'btn-reload-page': '再読み込み',
    },
    textBySelector: [
      ['#hint-toast span', 'WASD 散策（Shift 早足 / Ctrl 徐行） · ドラッグまたは「視点固定」で周囲見渡し · 1–8 絶景視点 · P 写真撮影 · H UI非表示'],
      ['label[for="select-tour-speed"]', 'カメラ速度'],
      ['#panel-atmosphere .drawer-head h2', '冬夜の雰囲気と光影'],
      ['#panel-atmosphere .block-label', '光影プリセット（独立空・大気設定）'],
      ['[data-lighting="blueHour"]', '黄昏（ブルーアワー）'],
      ['[data-lighting="midnight"]', '深夜の墨黒'],
      ['[data-lighting="heavySnow"]', '大雪の夜'],
      ['[data-lighting="clearWinter"]', '晴れた冬夜'],
      ['label[for="slider-snow"]', '降雪量'],
      ['label[for="slider-fog"]', '冬霧の濃さ'],
      ['label[for="slider-lantern"]', '提灯・窓明かりの暖度'],
      ['label[for="slider-steam"]', '湯煙と川霧'],
      ['#panel-viewpoints .drawer-head h2', '厳選・撮影視点'],
      ['#panel-settings .drawer-head h2', '画質・操作設定'],
      ['#panel-settings .block-label', '描画品質プリセット'],
      ['label[for="slider-sens"]', 'マウス感度'],
      ['label[for="slider-speed"]', '歩行速度倍率'],
      ['label[for="slider-fov"]', '探索視野角 FOV'],
      ['label[for="slider-bob"]', '歩行揺れ（0で無効）'],
      ['label[for="slider-damp"]', '視点追従の滑らかさ'],
      ['#bgm-track-label', 'BGM 楽曲'],
      ['#bgm-track-grid [data-track="hanadoki"]', '和風ピアノ・花時'],
      ['#bgm-track-grid [data-track="snowyDay4"]', '雪景ピアノ・静雪'],
      ['label[for="slider-volume"]', 'BGM ボリューム'],
      ['label[for="chk-perf-hud"]', 'FPS・VRAM負荷を表示'],
      ['#panel-photo .drawer-head h2', 'プロ写真モード'],
      ['#panel-photo > .micro-note', 'WASD 移動 · Q/E 昇降 · Shift 加速 · 画面クリックでAF合焦 · H UI非表示'],
      ['label[for="photo-focal"]', '焦点距離（35mm換算）'],
      ['label[for="photo-dof-toggle"]', '被写界深度（DoF）'],
      ['label[for="photo-focus"]', 'ピント距離（クリック合焦）'],
      ['label[for="photo-aperture"]', '絞り値（F値）'],
      ['label[for="photo-ev"]', '露出補正 EV'],
      ['label[for="photo-kelvin"]', '色温度（ホワイトバランス）'],
      ['label[for="photo-tint"]', '色合い（緑 ↔ マゼンタ）'],
      ['label[for="photo-roll"]', 'カメラ水平傾き（Roll）'],
      ['label[for="photo-grain"]', 'フィルム粒状感'],
      ['label[for="photo-aspect"]', 'アスペクト比・センサー裁ち落とし'],
      ['label[for="photo-res"]', '透かし無し出力解像度'],
      ['label[for="photo-postcard-toggle"]', '和紙ポストカード枠・落款印（任意）'],
    ],
    optionTextBySelector: [
      ['#photo-film-grid [data-film="standard"]', '標準ブルー'],
      ['#photo-film-grid [data-film="cinestill800t"]', 'CineStill 800T'],
      ['#photo-film-grid [data-film="portra400"]', 'Portra 400'],
      ['#photo-film-grid [data-film="classicChrome"]', 'Classic Chrome'],
      ['#photo-film-grid [data-film="ilfordHp5"]', 'Ilford HP5 白黒'],
      ['#photo-aspect option[value="16:9"]', '16:9 ワイド'],
      ['#photo-aspect option[value="3:2"]', '3:2 フルサイズ'],
      ['#photo-aspect option[value="4:3"]', '4:3 中判'],
      ['#photo-aspect option[value="21:9"]', '21:9 シネマ'],
      ['#photo-aspect option[value="1:1"]', '1:1 スクエア'],
      ['#photo-aspect option[value="9:16"]', '9:16 縦構図'],
      ['#photo-grid option[value="none"]', 'グリッド無し'],
      ['#photo-grid option[value="thirds"]', '三分割法'],
      ['#photo-grid option[value="center"]', '中央クロス'],
      ['#photo-grid option[value="golden"]', '黄金比'],
      ['#photo-time-grid [data-timescale="0"]', '時間停止 0×'],
      ['#photo-time-grid [data-timescale="0.25"]', 'スロー 0.25×'],
      ['#photo-time-grid [data-timescale="1"]', '実時間 1×'],
      ['#photo-ss option[value="1"]', '1× + 多フレームAA'],
      ['#photo-ss option[value="2"]', '2× 安全超解像'],
    ],
  },
  'zh-Hant': {
    htmlLang: 'zh-Hant',
    pageTitle: '銀山温泉 — 冬夜巡禮 | Ginzan Onsen Winter Night 3D',
    brandSub: '山形・冬夜實景',
    audioOn: '音樂 開',
    audioOff: '音樂 關',
    fullscreenEnter: '全螢幕',
    fullscreenExit: '退出全螢幕',
    pointerLock: '鎖定視角',
    pointerUnlock: '釋放視角 (Esc)',
    tourPause: '暫停',
    tourResume: '繼續',
    tourReadout: (index, total) => `鏡頭 ${index + 1} / ${total}`,
    vpAnnounce: (label) => `切換至機位：${label}`,
    loadingManifest: '讀取銀山溫泉場景配置…',
    loadingHdri: '載入冬夜藍調環境反射貼圖…',
    loadingMaterials: '載入共用 KTX2 GPU 壓縮材質庫…',
    loadingModel: (id) => `載入場景模組：${id}`,
    loadingProp: (id, count) => `建立實例道具：${id} × ${count}`,
    loadingCollision: '初始化碰撞代理模型…',
    loadingReady: '就緒',
    photoRendering: '正在以多幀抗鋸齒渲染高畫質影像…',
    photoFailed: '拍攝失敗，請嘗試降低解析度。',
    touchHint: '左下搖桿漫步 · 右側滑動環顧四周 · 攝影模式支援雙指縮放與點擊對焦',
    touchPhotoNote: '左下搖桿移動 · ▲▼ 升降高度 · 點擊畫面自動對焦 · 雙指縮放焦距',
    localeToggleLabel: '日本語',
    postcardTitle: '銀山溫泉',
    postcardSubtitle: '山形・冬夜巡禮',
    postcardSeal: '銀山',
    filmProfiles: {
      standard: '標準藍調',
      cinestill800t: 'CineStill 800T',
      portra400: 'Portra 400',
      classicChrome: 'Classic Chrome',
      ilfordHp5: 'Ilford HP5 黑白',
    },
    qualityDescriptions: {
      cinema: '極致電影攝影畫質（完整 N8AO、高解析反射、2.0x DPR）',
      ultra: '預設即時頂級畫質（1.5x DPR、MSAA 2x、半解析 N8AO，針對 RTX 2060S+ 平衡）',
      high: '流暢高畫質（1.25x DPR、輕量 N8AO）',
      medium: '高幀率效能優先（1.0x DPR、依賴烘焙 AO）',
    },
    viewpoints: {
      'main-bridge': '主橋經典全景',
      'riverside-closeup': '河岸近景倒影',
      'street-center': '百米溫泉街縱深',
      'elevated-overview': '全鎮雪谷俯瞰',
      'lantern-corner': '南橋燈籠幽靜轉角',
      'yukimiya-engawa': '雪見緣側與北拱橋',
      'shirogane-waterfall': '白銀瀑布雪峽谷',
      'ryokan-closeup': '望樓旅館近景',
    },
    hotspots: {
      'notoya-watchtower': {
        title: '大正望樓木造旅館',
        summary: '大正末期重建的四層杉木旅館，以屋頂中央望樓、唐破風玄關與外挑陽台構成銀山溫泉最具辨識度的剪影。',
      },
      'gas-lamp': {
        title: '大正浪漫瓦斯街燈',
        summary: '沿銀山川石欄矗立的鑄鐵瓦斯燈，夜幕降臨後透出溫潤的 2500K 琥珀暖光，在冷藍雪夜裡勾勒出柔和光暈。',
      },
      'shikkui-kotee': {
        title: '白漆喰與大正彩窗',
        summary: '白灰泥與焦茶木骨交織的傳統立面，結合山牆鏝繪浮雕與大正洋風彩繪玻璃，是大正浪漫時期和洋折衷的經典代表。',
      },
      'yukimiya-engawa': {
        title: '雪見緣側茶寮與北拱橋',
        summary: '臨河外挑的木造緣側長廊懸掛一排暖紙提燈，北側連接優雅高挑的朱紅拱橋，引領旅人步入深山白銀公園。',
      },
      'warashiyu-footbath': {
        title: '和樂足湯木構湯亭',
        summary: '位於銀山川南段河畔的木構公共足湯，旅人可坐於杉木長椅將雙腳浸入暖呼呼的銀山源泉，伴隨嫋嫋湯煙靜賞冬夜雪景。',
      },
      'lantern-corner': {
        title: '南橋燈籠幽靜轉角',
        summary: '位於南側石木古橋畔的靜謐轉角，深色杉木町家簷下垂掛連排暖橘提燈，與融雪濕石板倒影交織出濃郁懷舊氛圍。',
      },
      'shirogane-waterfall': {
        title: '白銀瀑布冬雪峽谷',
        summary: '位於銀山溫泉街最北端白銀公園的玄武岩峭壁瀑布，寒冬時水幕伴隨巨型冰柱與飛散白霧傾瀉入潭，是溫泉街的壯麗終點。',
      },
    },
    textById: {
      'loading-title': '冬夜巡禮',
      'load-status': '初始化電影級渲染管線與資產…',
      'btn-hotspots': '導覽點',
      'btn-help': '操作',
      'btn-mode-explore': '自由漫步',
      'btn-mode-tour': '電影導覽',
      'btn-mode-photo': '攝影模式',
      'btn-panel-atmo': '氛圍光影',
      'btn-panel-views': '精選機位',
      'btn-panel-settings': '畫質設定',
      'btn-reset-spawn': '回安全點',
      'btn-hide-ui': '隱藏',
      'btn-tour-prev': '上一段',
      'btn-tour-next': '下一段',
      'btn-reset-scene': '重設大氣與場景',
      'btn-photo-shutter': '快門拍攝並下載 PNG',
      'btn-photo-hide-ui': '純淨預覽（H）',
      'btn-restore-ui': '顯示介面（H）',
      'photo-time-label': '動態時間流（降雪 / 河水 / 湯煙）',
      'photo-film-label': '冬夜底片模擬',
      'opening-title-sub': '冬夜巡禮',
      'context-lost-title': 'WebGL 繪圖環境暫時中斷',
      'context-lost-msg': '正在等待 GPU 自動恢復，若畫面未回復請重新整理頁面。',
      'btn-reload-page': '重新整理',
    },
    textBySelector: [
      ['#hint-toast span', 'WASD 漫步（Shift 快走 / Ctrl 緩步） · 拖曳或點「鎖定視角」環顧 · 1–8 景觀機位 · P 攝影模式 · H 隱藏介面'],
      ['label[for="select-tour-speed"]', '運鏡倍速'],
      ['#panel-atmosphere .drawer-head h2', '冬夜氛圍與光影'],
      ['#panel-atmosphere .block-label', '光影預設（獨立天光與大氣參數）'],
      ['[data-lighting="blueHour"]', '藍調時刻'],
      ['[data-lighting="midnight"]', '深夜濃墨'],
      ['[data-lighting="heavySnow"]', '大雪紛飛'],
      ['[data-lighting="clearWinter"]', '冷冽晴夜'],
      ['label[for="slider-snow"]', '降雪強度'],
      ['label[for="slider-fog"]', '冬夜霧氣'],
      ['label[for="slider-lantern"]', '燈籠與窗光暖度'],
      ['label[for="slider-steam"]', '溫泉湯煙與河霧'],
      ['#panel-viewpoints .drawer-head h2', '精選觀景機位'],
      ['#panel-settings .drawer-head h2', '畫質與操作設定'],
      ['#panel-settings .block-label', '渲染畫質分級'],
      ['label[for="slider-sens"]', '滑鼠靈敏度'],
      ['label[for="slider-speed"]', '步行速度倍率'],
      ['label[for="slider-fov"]', '探索視角 FOV'],
      ['label[for="slider-bob"]', '步態微起伏（0 為關閉）'],
      ['label[for="slider-damp"]', '鏡頭阻尼平滑'],
      ['#bgm-track-label', '背景音樂曲目'],
      ['#bgm-track-grid [data-track="hanadoki"]', '和風鋼琴・花時'],
      ['#bgm-track-grid [data-track="snowyDay4"]', '雪夜鋼琴・靜雪'],
      ['label[for="slider-volume"]', '背景音樂音量'],
      ['label[for="chk-perf-hud"]', '顯示即時效能與顯存資訊'],
      ['#panel-photo .drawer-head h2', '專業攝影模式'],
      ['#panel-photo > .micro-note', 'WASD 水平飛移 · Q/E 升降 · Shift 加速 · 點擊畫面任一處自動對焦 · H 隱藏介面'],
      ['label[for="photo-focal"]', '等效焦距（35mm 全片幅）'],
      ['label[for="photo-dof-toggle"]', '實體光圈景深（DoF）'],
      ['label[for="photo-focus"]', '對焦距離（或點擊畫面）'],
      ['label[for="photo-aperture"]', '模擬光圈'],
      ['label[for="photo-ev"]', '曝光補償 EV'],
      ['label[for="photo-kelvin"]', '白平衡色溫'],
      ['label[for="photo-tint"]', '白平衡色調（綠 ↔ 洋紅）'],
      ['label[for="photo-roll"]', '鏡頭水平微傾（Roll）'],
      ['label[for="photo-grain"]', '底片銀鹽顆粒'],
      ['label[for="photo-aspect"]', '畫面比例與感光元件裁切'],
      ['label[for="photo-res"]', '無浮水印快門解析度'],
      ['label[for="photo-postcard-toggle"]', '和風明信片邊框與落款（選用）'],
    ],
    optionTextBySelector: [
      ['#photo-film-grid [data-film="standard"]', '標準藍調'],
      ['#photo-film-grid [data-film="cinestill800t"]', 'CineStill 800T'],
      ['#photo-film-grid [data-film="portra400"]', 'Portra 400'],
      ['#photo-film-grid [data-film="classicChrome"]', 'Classic Chrome'],
      ['#photo-film-grid [data-film="ilfordHp5"]', 'Ilford HP5 黑白'],
      ['#photo-aspect option[value="16:9"]', '16:9 寬螢幕'],
      ['#photo-aspect option[value="3:2"]', '3:2 全片幅'],
      ['#photo-aspect option[value="4:3"]', '4:3 中片幅'],
      ['#photo-aspect option[value="21:9"]', '21:9 電影寬銀幕'],
      ['#photo-aspect option[value="1:1"]', '1:1 方形'],
      ['#photo-aspect option[value="9:16"]', '9:16 直式海報'],
      ['#photo-grid option[value="none"]', '無格線'],
      ['#photo-grid option[value="thirds"]', '三分線'],
      ['#photo-grid option[value="center"]', '中央十字'],
      ['#photo-grid option[value="golden"]', '黃金比例'],
      ['#photo-time-grid [data-timescale="0"]', '凍結 0×'],
      ['#photo-time-grid [data-timescale="0.25"]', '極慢 0.25×'],
      ['#photo-time-grid [data-timescale="1"]', '即時 1×'],
      ['#photo-ss option[value="1"]', '1× + 多幀 AA'],
      ['#photo-ss option[value="2"]', '2× 安全超採樣'],
    ],
  },
};
