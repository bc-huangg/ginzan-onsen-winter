export interface CulturalHotspot {
  id: string;
  title: string;
  japaneseTitle: string;
  summary: string;
  position: [number, number, number];
  viewpointId?: string;
}

export const CULTURAL_HOTSPOTS: CulturalHotspot[] = [
  {
    id: 'notoya-watchtower',
    title: '大正望樓木造旅館',
    japaneseTitle: '望楼木造旅館',
    summary: '大正末期重建的四層杉木旅館，以屋頂中央望樓、唐破風玄關與外挑陽台構成銀山溫泉最具辨識度的剪影。',
    position: [-7.1, 6.2, 1.5],
    viewpointId: 'ryokan-closeup',
  },
  {
    id: 'gas-lamp',
    title: '大正浪漫瓦斯街燈',
    japaneseTitle: 'ガス灯',
    summary: '沿銀山川石欄矗立的鑄鐵瓦斯燈，夜幕降臨後透出溫潤的 2500K 琥珀暖光，在冷藍雪夜裡勾勒出柔和光暈。',
    position: [-2.95, 3.1, 4.35],
    viewpointId: 'main-bridge',
  },
  {
    id: 'shikkui-kotee',
    title: '白漆喰與大正彩窗',
    japaneseTitle: '漆喰とステンドグラス',
    summary: '白灰泥與焦茶木骨交織的傳統立面，結合山牆鏝繪浮雕與大正洋風彩繪玻璃，是大正浪漫時期和洋折衷的經典代表。',
    position: [7.1, 5.4, 2.0],
    viewpointId: 'riverside-closeup',
  },
  {
    id: 'yukimiya-engawa',
    title: '雪見緣側茶寮與北拱橋',
    japaneseTitle: '雪見縁側と朱塗りの橋',
    summary: '臨河外挑的木造緣側長廊懸掛一排暖紙提燈，北側連接優雅高挑的朱紅拱橋，引領旅人步入深山白銀公園。',
    position: [-6.0, 2.8, -13.2],
    viewpointId: 'yukimiya-engawa',
  },
  {
    id: 'warashiyu-footbath',
    title: '和樂足湯木構湯亭',
    japaneseTitle: '和楽足湯（わらし湯）',
    summary: '位於銀山川南段河畔的木構公共足湯，旅人可坐於杉木長椅將雙腳浸入暖呼呼的銀山源泉，伴隨嫋嫋湯煙靜賞冬夜雪景。',
    position: [-5.9, 2.35, 10.2],
    viewpointId: 'street-center',
  },
  {
    id: 'lantern-corner',
    title: '南橋燈籠幽靜轉角',
    japaneseTitle: '提灯の路地角',
    summary: '位於南側石木古橋畔的靜謐轉角，深色杉木町家簷下垂掛連排暖橘提燈，與融雪濕石板倒影交織出濃郁懷舊氛圍。',
    position: [6.0, 2.6, 18.8],
    viewpointId: 'lantern-corner',
  },
  {
    id: 'shirogane-waterfall',
    title: '白銀瀑布冬雪峽谷',
    japaneseTitle: '白銀の滝',
    summary: '位於銀山溫泉街最北端白銀公園的玄武岩峭壁瀑布，寒冬時水幕伴隨巨型冰柱與飛散白霧傾瀉入潭，是溫泉街的壯麗終點。',
    position: [0.0, 6.8, -66.0],
    viewpointId: 'shirogane-waterfall',
  },
];
