'use strict';

// Classic Hive openings, tactical puzzles, and championship-style studies (Base + PLM).
// Every study uses engine-verified UHP move strings or HIVE1 position codes.
const HiveClassics = (() => {
  const CATEGORIES = [
    { id: 'all', key: 'studyCatAll' },
    { id: 'brilliant', key: 'studyCatBrilliant' },
    { id: 'opening', key: 'studyCatOpening' },
    { id: 'tactic', key: 'studyCatTactic' },
    { id: 'plm', key: 'studyCatPlm' },
    { id: 'endgame', key: 'studyCatEndgame' }
  ];

  const GAMES = [
    {
      id: 'base-c-opening',
      cat: 'opening',
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Classic C-Opening & Ant Pin',
        'zh-TW': '經典 C 型開局與行軍蟻釘子',
        'zh-CN': '经典 C 型开局与行军蚁钉子',
        ja: '定番C型定跡とアリのピン'
      },
      note: {
        en: 'White opens with Spider and Grasshopper, develops the Queen safely, and pins Black attackers with Soldier Ants.',
        'zh-TW': '白方以蜘蛛與蚱蜢起手建立 C 型陣勢，安全下出蜂后並以行軍蟻封鎖黑方主力。',
        'zh-CN': '白方以蜘蛛与蚱蜢起手建立 C 型阵势，安全下出蜂后并以行军蚁封锁黑方主力。'
      },
      moves: [
        'wS1', 'bG1 wS1-', 'wG1 \\wS1', 'bQ bG1-', 'wQ /wS1',
        'bA1 bG1\\', 'wG1 -bA1', 'bA1 /wQ', 'wA1 wG1\\', 'bS1 bA1\\',
        'wA1 /bS1', 'bA2 bQ-', 'wA1 bQ\\'
      ]
    },
    {
      id: 'base-beetle-climb',
      cat: 'opening',
      brilliantPlies: [6],
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Beetle Factory & Hive Climb',
        'zh-TW': '甲蟲工廠與爬頂壓制',
        'zh-CN': '甲虫工厂与爬顶压制',
        ja: 'ビートル・ファクトリー'
      },
      note: {
        en: 'Demonstrates climbing a Beetle onto the hive to shut down enemy spawn spots and threaten the enemy Queen.',
        'zh-TW': '示範甲蟲爬上蜂巢頂部，壓制對手產卵點並逐步逼近敵方蜂后。',
        'zh-CN': '示范甲虫爬上蜂巢顶部，压制对手产卵点并逐步逼近敌方蜂后。'
      },
      moves: [
        'wG1', 'bS1 wG1-', 'wB1 -wG1', 'bQ bS1\\', 'wQ /wG1',
        'bA1 bQ-', 'wB1 wG1', 'bB1 bS1/', 'wB1 bS1', 'bA2 bQ\\'
      ]
    },
    {
      id: 'base-grasshopper-strike',
      cat: 'opening',
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Grasshopper Jump Lines',
        'zh-TW': '蚱蜢直線狙擊佈陣',
        'zh-CN': '蚱蜢直线狙击布阵',
        ja: 'バッタの直線強襲'
      },
      note: {
        en: 'Aligning Grasshoppers early creates unblockable jump threats directly into pockets around the enemy Queen.',
        'zh-TW': '早期對準直線部署蚱蜢，製造無法被門禁阻擋的直跳殺著。',
        'zh-CN': '早期对准直线部署蚱蜢，制造无法被门禁阻挡的直跳杀着。'
      },
      moves: [
        'wG1', 'bG1 wG1-', 'wG2 -wG1', 'bQ bG1-', 'wQ wG2\\',
        'bA1 bG1\\', 'wG2 bQ-', 'bA1 \\wG1', 'wS1 wG2-', 'bA1 wS1\\',
        'wA1 \\wG1', 'bA2 bA1-', 'wA1 bA2/'
      ]
    },
    {
      id: 'base-ant-ring',
      cat: 'opening',
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Dual Ant Ring Formation',
        'zh-TW': '雙蟻封鎖與環形牽制',
        'zh-CN': '双蚁封锁与环形牵制',
        ja: 'ダブルアリの封鎖陣'
      },
      note: {
        en: 'Deploying two Soldier Ants early lets you pin enemy defenders while keeping your own Queen mobile.',
        'zh-TW': '早期雙行軍蟻出擊，一面釘死對手防禦主力，一面維持己方蜂后機動空間。',
        'zh-CN': '早期双行军蚁出击，一面钉死对手防御主力，一面维持己方蜂后机动空间。'
      },
      moves: [
        'wA1', 'bG1 wA1-', 'wQ \\wA1', 'bQ bG1/', 'wA2 /wA1',
        'bB1 bG1\\', 'wA2 bB1\\', 'bB2 bB1/', 'wA3 /wA1', 'bB2 bG1',
        'wB1 -wA1', 'bS1 bB1/'
      ]
    },
    {
      id: 'tactic-mate-in-1-ant',
      cat: 'tactic',
      brilliantPlies: [0],
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Puzzle: Ant Mate in 1',
        'zh-TW': '詰題：行軍蟻一步殺蜂后',
        'zh-CN': '残局题：行军蚁一步杀蜂后',
        ja: '詰み問題：アリの一手詰め'
      },
      note: {
        en: 'Black Queen is surrounded on 5 sides. Find the winning Ant slide to seal the final hex!',
        'zh-TW': '黑方蜂后已被包圍 5 面，找出行軍蟻沿外緣滑入最後一格的一步殺！',
        'zh-CN': '黑方蜂后已被包围 5 面，找出行军蚁沿外缘滑入最后一格的一步杀！'
      },
      position: 'HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@1,0;wG1@1,-1;bS1@2,0;wS1@1,1;bG1@0,1;wA1@-1,0',
      solution: ['wA1 wG1-']
    },
    {
      id: 'tactic-mate-in-1-hopper',
      cat: 'tactic',
      brilliantPlies: [0],
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Puzzle: Grasshopper Pocket Strike',
        'zh-TW': '詰題：蚱蜢飛躍盲點絕殺',
        'zh-CN': '残局题：蚱蜢飞跃盲点绝杀',
        ja: '詰み問題：バッタの飛び込み詰め'
      },
      note: {
        en: 'A gate blocks ground sliders from entering the pocket, but your Grasshopper can leap straight over the hive!',
        'zh-TW': '門禁擋住了地面滑行棋子，但蚱蜢可直接越過蜂巢精準落入最後缺口！',
        'zh-CN': '门禁挡住了地面滑行棋子，但蚱蜢可直接越过蜂巢精准落入最后缺口！'
      },
      position: 'HIVE1|Base|T|w|5,5|-|wQ@0,0;bQ@1,0;wS1@1,-1;bS1@2,0;wB1@1,1;bG1@0,1;wG1@-1,2',
      solution: ['wG1 \\bS1']
    },
    {
      id: 'tactic-defend-queen',
      cat: 'tactic',
      brilliantPlies: [0],
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Puzzle: Save the Surrounded Queen',
        'zh-TW': '詰題：解圍五面受敵的蜂后',
        'zh-CN': '残局题：解围五面受敌的蜂后',
        ja: '防衛問題：包囲寸前の女王を救え'
      },
      note: {
        en: 'White Queen has only 1 breathing space left and Black Ant threatens mate next turn. Relieve the pressure!',
        'zh-TW': '白后僅剩 1 氣且黑蟻虎視眈眈，立刻調動己方蚱蜢跳離己后周圍解圍！',
        'zh-CN': '白后仅剩 1 气且黑蚁虎视眈眈，立刻调动己方蚱蜢跳离己后周围解围！'
      },
      position: 'HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@2,0;wG1@0,1;bS1@1,-1;wS1@1,0;bG1@0,-1;bA1@2,-1;wB1@-1,1',
      solution: ['wG1 bA1/']
    },
    {
      id: 'plm-pillbug-fortress',
      cat: 'plm',
      rules: { expansion: 'plm', tournament: true },
      title: {
        en: 'PLM: Pillbug Fortress & Mosquito',
        'zh-TW': 'PLM 擴充：球潮蟲堡壘與蚊子開局',
        'zh-CN': 'PLM 扩展：球潮虫堡垒与蚊子开局',
        ja: 'PLM拡張：ダンゴムシ要塞定跡'
      },
      note: {
        en: 'Modern championship PLM opening: Ladybug and Pillbug protect the Queen while Mosquito mirrors the strongest neighbor.',
        'zh-TW': '現代世界賽標準 PLM 開局：瓢蟲與球潮蟲拱衛蜂后，蚊子伺機複製最強鄰子能力。',
        'zh-CN': '现代世界赛标准 PLM 开局：瓢虫与球潮虫拱卫蜂后，蚊子伺机复制最强邻子能力。'
      },
      moves: [
        'wL', 'bM wL-', 'wQ -wL', 'bQ bM-', 'wP \\wQ',
        'bA1 bM\\', 'wA1 \\wL', 'bA1 wA1/', 'wA2 -wP', 'bA2 \\bA1',
        'wA2 -bA2', 'bL bA1/', 'wA2 \\bA2'
      ]
    },
    {
      id: 'plm-pillbug-warp',
      cat: 'plm',
      brilliantPlies: [0],
      rules: { expansion: 'plm', tournament: true },
      title: {
        en: 'PLM Puzzle: Pillbug Queen Rescue',
        'zh-TW': 'PLM 詰題：球潮蟲神救援傳送蜂后',
        'zh-CN': 'PLM 残局题：球潮虫神救援传送蜂后',
        ja: 'PLM問題：ダンゴムシの女王救出'
      },
      note: {
        en: 'Use the Pillbug special ability to lift and warp your own Queen out of a 5-piece trap!',
        'zh-TW': '運用球潮蟲的特殊傳送能力，將陷入五面包圍的己方蜂后直接抬走脫險！',
        'zh-CN': '运用球潮虫的特殊传送能力，将陷入五面包围的己方蜂后直接抬走脱险！'
      },
      position: 'HIVE1|Base+MLP|T|w|5,5|-|wQ@0,0;wP@-1,0;bQ@2,0;bA1@1,-1;bS1@1,0;bG1@0,1;bB1@0,-1',
      solution: ['wQ -wP']
    },
    {
      id: 'endgame-beetle-crush',
      cat: 'endgame',
      brilliantPlies: [0],
      rules: { expansion: 'base', tournament: true },
      title: {
        en: 'Endgame: Beetle Crown Drop-Mate',
        'zh-TW': '殘局：甲蟲登頂落地絕殺',
        'zh-CN': '残局：甲虫登顶落地绝杀',
        ja: '終盤：ビートル降下詰め'
      },
      note: {
        en: 'White Beetle perched atop the Black Queen can drop straight down into the final empty hex for an instant win!',
        'zh-TW': '穩坐黑后頭頂的白方甲蟲直接滑落至最後一個空位，瞬間完成六面絕殺！',
        'zh-CN': '稳坐黑后头顶的白方甲虫直接滑落至最后一个空位，瞬间完成六面绝杀！'
      },
      position: 'HIVE1|Base|T|w|6,6|-|wQ@-1,0;bQ+wB1@1,0;wS1@0,0;bS1@1,1;wG1@2,0;wG2@0,1;bG1@1,-1;wA1@-2,0',
      solution: ['wB1 \\wG1']
    }
  ];

  function getTitle(g, lang) {
    return (g.title && (g.title[lang] || g.title.en)) || g.id;
  }

  function getNote(g, lang) {
    return (g.note && (g.note[lang] || g.note.en)) || '';
  }

  return { CATEGORIES, GAMES, getTitle, getNote };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HiveClassics;
}
