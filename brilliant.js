'use strict';

// Hive Brilliant Move Classifier (Beetle Crown Climb/Drop, Pillbug Warp Rescue,
// Grasshopper Gate-Bypass Strike, Ant Pin / Queen Surround Mate, Queen Escape),
// Multi-Ply Ghost-Hex Preview, Tactical Tension Heuristic (Sparring AI),
// 6 Curated Setups, and Isolated Collection.
const HiveBrilliant = (() => {
  const COLLECTION_KEY = 'hive-brilliant.collection';
  const AI_STYLES = ['normal', 'magician', 'sparring'];
  const EVAL_MODES = ['off', 'prefer', 'active', 'romantic'];

  function validAiStyle(v) {
    return AI_STYLES.includes(v) ? v : 'normal';
  }

  function validEvalMode(v) {
    return EVAL_MODES.includes(v) ? v : 'prefer';
  }

  function analyzeHiveTactics(E, state, move) {
    const out = {
      isQueenMate: false,
      isBeetleCrown: false,
      isBeetleDrop: false,
      isPillbugWarp: false,
      isGrasshopperStrike: false,
      isQueenRescue: false,
      isPinStrike: false,
      isClimb: false,
      opQSurBefore: 0,
      opQSurAfter: 0,
      myQSurBefore: 0,
      myQSurAfter: 0
    };
    if (!state || state.outcome || !move || move.type === 'pass') return out;

    const mySide = state.turn;
    const opSide = mySide === 'w' ? 'b' : 'w';
    const myQId = mySide === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN;
    const opQId = mySide === 'w' ? E.BLACK_QUEEN : E.WHITE_QUEEN;
    const myQPos = state.piecePos[myQId];
    const opQPos = state.piecePos[opQId];

    out.opQSurBefore = state.queenSurroundedCount(opSide);
    out.myQSurBefore = state.queenSurroundedCount(mySide);

    const def = E.PIECES[move.pieceId];
    const destHeightBefore = state.cellHeight[move.to];
    const fromLevelBefore = move.type === 'move' ? state.pieceLevel[move.pieceId] : 0;

    out.isClimb = destHeightBefore > 0;
    out.isPillbugWarp = Boolean(move.warpBy !== undefined && move.warpBy >= 0);

    if (opQPos !== -1) {
      if (move.to === opQPos) {
        out.isBeetleCrown = true;
      } else if (fromLevelBefore > 0 && destHeightBefore === 0) {
        const dTo = E.hexDist(E.unpackQ(move.to), E.unpackR(move.to), E.unpackQ(opQPos), E.unpackR(opQPos));
        if (dTo === 1) out.isBeetleDrop = true;
      }
      if ((def.type === 'G' || def.type === 'L') && move.type === 'move') {
        const dTo = E.hexDist(E.unpackQ(move.to), E.unpackR(move.to), E.unpackQ(opQPos), E.unpackR(opQPos));
        if (dTo === 1) out.isGrasshopperStrike = true;
      }
      if ((def.type === 'A' || def.type === 'M' || def.type === 'S') && move.type === 'move') {
        const dTo = E.hexDist(E.unpackQ(move.to), E.unpackR(move.to), E.unpackQ(opQPos), E.unpackR(opQPos));
        if (dTo === 1) out.isPinStrike = true;
      }
    }

    const sim = state.clone();
    sim.makeMove(move, false);
    out.opQSurAfter = sim.queenSurroundedCount(opSide);
    out.myQSurAfter = sim.queenSurroundedCount(mySide);

    if (sim.outcome && sim.outcome.winner === mySide) {
      out.isQueenMate = true;
    }
    if (out.myQSurBefore >= 4 && out.myQSurAfter < out.myQSurBefore) {
      out.isQueenRescue = true;
    }
    return out;
  }

  // Build multi-ply ghost-hex preview along PV [move1, move2, ...].
  function buildGhostPath(E, state, pvMoves, maxPlies = 4, brilliantPlyIdx = 0) {
    const cap = Math.max(0, Math.min(4, Number(maxPlies) || 0));
    if (cap === 0 || !Array.isArray(pvMoves) || pvMoves.length === 0) return [];
    const sim = state.clone();
    const steps = [];
    for (let i = 0; i < pvMoves.length && steps.length < cap; i++) {
      const m = pvMoves[i];
      if (!m || m.type === 'pass' || sim.outcome) break;
      const uhp = sim.formatMoveUHP(m);
      const def = E.PIECES[m.pieceId];
      const isClimb = sim.cellHeight[m.to] > 0;
      const fromQ = m.from >= 0 ? E.unpackQ(m.from) : null;
      const fromR = m.from >= 0 ? E.unpackR(m.from) : null;
      const toQ = E.unpackQ(m.to);
      const toR = E.unpackR(m.to);
      sim.makeMove(m, false);
      steps.push({
        ply: steps.length + 1,
        move: m,
        uhp,
        pieceId: m.pieceId,
        pieceType: def ? def.type : '',
        color: def ? def.color : 'w',
        from: m.from,
        to: m.to,
        fromQ,
        fromR,
        toQ,
        toR,
        isClimb,
        isBrilliant: steps.length === brilliantPlyIdx
      });
    }
    return steps;
  }

  function classifyCandidate(E, state, cand, allCands, opts = {}) {
    const mode = validEvalMode(opts.mode || 'prefer');
    if (!cand || !cand.move || cand.move.type === 'pass') {
      return { isBrilliant: false, badge: '', tag: '', score: 0, ghostPath: [], tactics: null };
    }

    const best = allCands[0] || cand;
    const second = allCands.find(x => x.move !== cand.move) || null;
    const bestScore = Number.isFinite(best.score) ? best.score : 0;
    const candScore = Number.isFinite(cand.score) ? cand.score : 0;
    const scoreLoss = Math.max(0, bestScore - candScore);
    const scoreGap = second ? (candScore - (Number.isFinite(second.score) ? second.score : 0)) : 0;
    const tactics = cand.tactics || analyzeHiveTactics(E, state, cand.move);
    const pv = Array.isArray(cand.pv) && cand.pv.length > 0 ? cand.pv : [cand.move];
    const ghostPlies = opts.ghostPlies === undefined ? 4 : opts.ghostPlies;

    const isTop = (cand.move === best.move) || (scoreLoss <= 35);

    let tag = '';
    let badge = '';
    let isBrilliant = false;
    let score = 0;

    if (isTop) {
      if (tactics.isQueenMate) {
        if (tactics.isBeetleDrop) {
          tag = 'beetle_drop_mate_brilliant';
          score = 99;
        } else if (tactics.isGrasshopperStrike) {
          tag = 'hopper_leap_mate_brilliant';
          score = 99;
        } else {
          tag = 'queen_mate_brilliant';
          score = 98;
        }
        badge = '!!';
        isBrilliant = true;
      } else if (tactics.isBeetleCrown && (scoreGap >= 60 || candScore >= 120)) {
        tag = 'beetle_crown_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 98;
      } else if (tactics.isPillbugWarp && (tactics.isQueenRescue || scoreGap >= 80)) {
        tag = 'pillbug_warp_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 97;
      } else if (tactics.isQueenRescue && (scoreGap >= 100 || tactics.myQSurBefore >= 5)) {
        tag = 'queen_rescue_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 95;
      } else if (tactics.isGrasshopperStrike && (tactics.opQSurAfter >= 4 || scoreGap >= 120)) {
        tag = 'hopper_strike_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 94;
      } else if (tactics.isPinStrike && (tactics.opQSurAfter >= 5 || scoreGap >= 160)) {
        tag = 'pin_strike_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 93;
      } else if (scoreGap >= 240) {
        tag = 'only_move_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 91;
      }
    }

    // Active / Romantic setup modes (strict safety floor — never throw a mate or walk into loss)
    if (!isBrilliant && (mode === 'active' || mode === 'romantic')) {
      const maxLoss = mode === 'romantic' ? 220 : 95;
      const throwsWin = bestScore >= 20000 && candScore < 10000;
      const walksIntoLoss = candScore <= -15000 && bestScore > -10000;
      const hasSpark = tactics.isBeetleCrown || tactics.isBeetleDrop || tactics.isPillbugWarp ||
        tactics.isGrasshopperStrike || tactics.isQueenRescue || tactics.isClimb ||
        (tactics.opQSurAfter > tactics.opQSurBefore);
      if (!throwsWin && !walksIntoLoss && scoreLoss <= maxLoss && hasSpark) {
        if (mode === 'romantic' && scoreLoss > 95) {
          tag = 'romantic_risk';
          badge = '⚠';
          score = 74;
        } else {
          tag = 'tactical_setup';
          badge = '◇';
          score = 82;
        }
      }
    }

    const showGhost = isBrilliant || badge === '◇' || badge === '⚠' || (cand.move === best.move && pv.length > 1);
    const ghostPath = showGhost ? buildGhostPath(E, state, pv, ghostPlies, 0) : [];

    return {
      isBrilliant,
      badge,
      tag,
      score: Math.round(score),
      ghostPath,
      tactics
    };
  }

  function rankCandidates(E, state, cands, opts = {}) {
    const mode = validEvalMode(opts.mode || 'prefer');
    if (!Array.isArray(cands) || cands.length === 0) return [];
    const bestMove = cands[0].move;

    const enriched = cands.map(c => {
      const brilliant = mode === 'off'
        ? {
            isBrilliant: false,
            badge: '',
            tag: '',
            score: 0,
            ghostPath: c.move === bestMove && Array.isArray(c.pv) && c.pv.length > 1
              ? buildGhostPath(E, state, c.pv, opts.ghostPlies === undefined ? 4 : opts.ghostPlies, -1)
              : [],
            tactics: null
          }
        : classifyCandidate(E, state, c, cands, opts);
      return { ...c, brilliant };
    });

    if (mode === 'off') {
      for (const c of enriched) c.isObjectiveBest = c.move === bestMove;
      return enriched;
    }

    const ordered = enriched.slice().sort((a, b) => {
      const aPri = a.brilliant.isBrilliant ? 3 : (a.brilliant.badge === '◇' ? 2 : (a.brilliant.badge === '⚠' ? 1 : 0));
      const bPri = b.brilliant.isBrilliant ? 3 : (b.brilliant.badge === '◇' ? 2 : (b.brilliant.badge === '⚠' ? 1 : 0));
      if (mode === 'prefer') {
        if ((aPri === 3) !== (bPri === 3)) return bPri - aPri;
      } else if (mode === 'active' || mode === 'romantic') {
        if (aPri !== bPri) return bPri - aPri;
      }
      return (b.score || 0) - (a.score || 0);
    });

    for (const c of ordered) c.isObjectiveBest = c.move === bestMove;
    return ordered;
  }

  function tacticalTension(E, state) {
    const wSur = state.queenSurroundedCount('w');
    const bSur = state.queenSurroundedCount('b');
    let stacked = 0;
    for (let i = 0; i < state.occupied.length; i++) {
      if (state.cellHeight[state.occupied[i]] > 1) stacked++;
    }
    return (wSur + bSur) * 4 + stacked * 6;
  }

  // 6 Curated Iconic Hive Brilliant Setups (available inside Setup Mode)
  const BRILLIANT_SETUPS = [
    {
      id: 'setup-beetle-crown-drop',
      position: 'HIVE1|Base|T|w|6,6|-|wQ@-1,0;bQ+wB1@1,0;wS1@0,0;bS1@1,1;wG1@2,0;wG2@0,1;bG1@1,-1;wA1@-2,0',
      hintUhp: 'wB1 \\wG1',
      title: {
        en: '!! Beetle Crown Drop-Mate (wB1 \\wG1)',
        'zh-TW': '!! 甲蟲登頂落地絕殺（wB1 \\wG1）',
        'zh-CN': '!! 甲虫登顶落地绝杀（wB1 \\wG1）',
        ja: '!! ビートル降下詰め（wB1 \\wG1）'
      }
    },
    {
      id: 'setup-hopper-pocket-mate',
      position: 'HIVE1|Base|T|w|5,5|-|wQ@0,0;bQ@1,0;wS1@1,-1;bS1@2,0;wB1@1,1;bG1@0,1;wG1@-1,2',
      hintUhp: 'wG1 \\bS1',
      title: {
        en: '!! Grasshopper Gate-Bypass Mate (wG1 \\bS1)',
        'zh-TW': '!! 蚱蜢越門盲點絕殺（wG1 \\bS1）',
        'zh-CN': '!! 蚱蜢越门盲点绝杀（wG1 \\bS1）',
        ja: '!! バッタ門越え詰め（wG1 \\bS1）'
      }
    },
    {
      id: 'setup-pillbug-queen-rescue',
      position: 'HIVE1|Base+MLP|T|w|5,5|-|wQ@0,0;wP@-1,0;bQ@2,0;bA1@1,-1;bS1@1,0;bG1@0,1;bB1@0,-1',
      hintUhp: 'wQ -wP',
      title: {
        en: '!! PLM Pillbug Queen Warp Rescue (wQ -wP)',
        'zh-TW': '!! PLM 球潮蟲神救援傳送蜂后（wQ -wP）',
        'zh-CN': '!! PLM 球潮虫神救援传送蜂后（wQ -wP）',
        ja: '!! PLM ダンゴムシ女王救出（wQ -wP）'
      }
    },
    {
      id: 'setup-ant-ring-mate',
      position: 'HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@1,0;wG1@1,-1;bS1@2,0;wS1@1,1;bG1@0,1;wA1@-1,0',
      hintUhp: 'wA1 wG1-',
      title: {
        en: '!! Soldier Ant Perimeter Mate (wA1 wG1-)',
        'zh-TW': '!! 行軍蟻繞邊收口絕殺（wA1 wG1-）',
        'zh-CN': '!! 行军蚁绕边收口绝杀（wA1 wG1-）',
        ja: '!! アリの外周詰め（wA1 wG1-）'
      }
    },
    {
      id: 'setup-queen-escape-defense',
      position: 'HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@2,0;wG1@0,1;bS1@1,-1;wS1@1,0;bG1@0,-1;bA1@2,-1;wB1@-1,1',
      hintUhp: 'wG1 bA1/',
      title: {
        en: '!! Hop-Out Queen Rescue Defense (wG1 bA1/)',
        'zh-TW': '!! 蚱蜢跳離解圍救蜂后（wG1 bA1/）',
        'zh-CN': '!! 蚱蜢跳离解围救蜂后（wG1 bA1/）',
        ja: '!! バッタ離脱の女王防衛（wG1 bA1/）'
      }
    },
    {
      id: 'setup-beetle-climb-crown',
      position: 'HIVE1|Base|T|w|5,5|-|wQ@-1,0;bQ@1,0;wB1@0,0;bS1@2,0;bG1@1,-1;wA1@-2,0;bA1@2,-1',
      hintUhp: 'wB1 bQ',
      title: {
        en: '!! Beetle Crown Climb Attack (wB1 bQ)',
        'zh-TW': '!! 甲蟲登頂壓制黑后（wB1 bQ）',
        'zh-CN': '!! 甲虫登顶压制黑后（wB1 bQ）',
        ja: '!! ビートル女王制圧（wB1 bQ）'
      }
    }
  ];

  function buildSetupState(E, setup) {
    if (!setup || !setup.position) return null;
    return E.HiveState.fromPositionCode(setup.position);
  }

  function loadCollection() {
    try {
      const raw = localStorage.getItem(COLLECTION_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCollectionEntry(entry) {
    try {
      const list = loadCollection();
      const key = `${entry.uhp || ''}|${entry.tag || ''}`;
      if (!list.some(x => `${x.uhp || ''}|${x.tag || ''}` === key)) {
        list.unshift({ ...entry, ts: Date.now() });
        if (list.length > 50) list.length = 50;
        localStorage.setItem(COLLECTION_KEY, JSON.stringify(list));
      }
      return list.length;
    } catch {
      return 0;
    }
  }

  return {
    AI_STYLES,
    EVAL_MODES,
    BRILLIANT_SETUPS,
    validAiStyle,
    validEvalMode,
    analyzeHiveTactics,
    buildGhostPath,
    classifyCandidate,
    rankCandidates,
    tacticalTension,
    buildSetupState,
    loadCollection,
    saveCollectionEntry
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HiveBrilliant;
}
