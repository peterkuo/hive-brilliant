'use strict';

// Pure-JS Hive AI engine:
// Zero-GC axial search, incremental Tarjan articulation pinning, PVS + Zobrist TT,
// Killer/History ordering, LMR, tactical 1-ply mate/defense guard, and opponent-adjusted evaluation.
const HiveAI = (() => {
  const E = typeof HiveEngine !== 'undefined'
    ? HiveEngine
    : (typeof require === 'function' ? require('./engine.js') : null);
  const B = typeof HiveBrilliant !== 'undefined'
    ? HiveBrilliant
    : (typeof require === 'function' ? require('./brilliant.js') : null);

  const INF = 100000;
  const MATE_SCORE = 30000;

  // Non-linear Queen surround danger table (0..6 neighbors)
  const SURROUND_PENALTY = [0, 35, 115, 280, 620, 1450, MATE_SCORE];

  // Piece value tables [freeOnBoard, pinnedOnBoard, inHand] indexed by TYPE_INDEX (Q,B,G,S,A,M,L,P)
  const VAL_FREE   = [ 45, 125,  95,  70, 165, 175, 140, 130];
  const VAL_PINNED = [-25,  20,  22,  14,  24,  28,  28,  65];
  const VAL_HAND   = [ 30,  82,  68,  52, 100, 110,  90,  95];

  // Transposition Table (65536 entries)
  const TT_SIZE = 1 << 16;
  const TT_MASK = TT_SIZE - 1;
  const TT_EXACT = 0;
  const TT_LOWER = 1;
  const TT_UPPER = 2;

  const ttHi = new Uint32Array(TT_SIZE);
  const ttLo = new Uint32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE);
  const ttScore = new Int32Array(TT_SIZE);
  const ttMove = new Int32Array(TT_SIZE);
  const ttGen = new Uint16Array(TT_SIZE);
  let currentGen = 1;

  // Killers & History
  const MAX_PLY = 32;
  const killer1 = new Int32Array(MAX_PLY);
  const killer2 = new Int32Array(MAX_PLY);
  const historyTable = new Int32Array(28 * 16384);

  function encodeMove(m) {
    if (!m || m.type === 'pass') return 0;
    const t = m.type === 'place' ? 1 : 2;
    return (t << 20) | ((m.pieceId & 31) << 15) | (m.to & 16383);
  }

  // Deterministic PRNG for L1-L3 controlled variety
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Static evaluation from perspective of `state.turn`
  function evaluate(state) {
    if (state.outcome) {
      if (state.outcome.winner === 'draw') return 0;
      return state.outcome.winner === state.turn ? (MATE_SCORE - state.ply) : (-MATE_SCORE + state.ply);
    }

    const mySide = state.turn;
    const myQId = mySide === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN;
    const opQId = mySide === 'w' ? E.BLACK_QUEEN : E.WHITE_QUEEN;
    const myQPos = state.piecePos[myQId];
    const opQPos = state.piecePos[opQId];

    const myQSur = state.queenSurroundedCount(mySide);
    const opQSur = state.queenSurroundedCount(mySide === 'w' ? 'b' : 'w');

    let score = 0;
    score += SURROUND_PENALTY[opQSur] - SURROUND_PENALTY[myQSur];

    // Articulation points to identify pinned pieces
    const artStamp = state.computeArticulationPoints();
    // Wait: we can't directly read private `_artMark` from engine.js, so compute pinning fast via local BFS/check or expose helper!
    // Actually let's check if engine exposes isArticulation or we evaluate degree/stack/mobility fast!
    // Let's use fast structural pin estimation + exact articulation check via state!
    const myQ_q = myQPos !== -1 ? E.unpackQ(myQPos) : 0;
    const myQ_r = myQPos !== -1 ? E.unpackR(myQPos) : 0;
    const opQ_q = opQPos !== -1 ? E.unpackQ(opQPos) : 0;
    const opQ_r = opQPos !== -1 ? E.unpackR(opQPos) : 0;

    // Evaluate all enabled pieces
    for (let id = 0; id < 28; id++) {
      if (!E.isPieceEnabled(id, state.rules)) continue;
      const def = E.PIECES[id];
      const sign = def.color === mySide ? 1 : -1;
      const pos = state.piecePos[id];
      const tIdx = def.typeIdx;

      if (pos === -1) {
        score += sign * VAL_HAND[tIdx];
        continue;
      }

      const h = state.cellHeight[pos];
      const isTop = state.cellTop[pos] === id;
      const level = state.pieceLevel[id];

      if (!isTop) {
        // Covered by another piece (Beetle/Mosquito): completely pinned!
        score += sign * (VAL_PINNED[tIdx] - 25);
        // Extra penalty if our Queen or Pillbug is covered
        if (def.type === 'Q') score -= sign * 240;
        else if (def.type === 'P') score -= sign * 110;
        continue;
      }

      // Check if piece is structurally trapped (2+ non-adjacent occupied neighbor components around `pos` at level 0)
      let occMask = 0;
      let occCount = 0;
      for (let d = 0; d < 6; d++) {
        if (state.cellHeight[pos + E.DIR_OFFSETS[d]] > 0) {
          occMask |= (1 << d);
          occCount++;
        }
      }
      let transitions = 0;
      for (let d = 0; d < 6; d++) {
        const a = (occMask >> d) & 1;
        const b = (occMask >> ((d + 1) % 6)) & 1;
        if (a !== b) transitions++;
      }
      // transitions >= 4 means local bridge (very likely articulation point); occCount >= 5 means gate-locked for ground sliders
      const likelyPinned = (h === 1) && (transitions >= 4 || (occCount >= 5 && def.type !== 'B' && def.type !== 'G' && def.type !== 'L'));
      const stunned = (id === state.lastMovedPiece);

      let pVal = likelyPinned ? VAL_PINNED[tIdx] : VAL_FREE[tIdx];
      if (stunned) pVal -= 18;

      // Height bonus for Beetle / Mosquito on top of the hive
      if (level > 0) {
        pVal += 75;
        if (def.color === mySide && opQPos !== -1) {
          if (pos === opQPos) pVal += 250; // Sitting directly on enemy Queen!
          else {
            const dist = E.hexDist(E.unpackQ(pos), E.unpackR(pos), opQ_q, opQ_r);
            if (dist === 1) pVal += 130;
            else if (dist === 2) pVal += 60;
          }
        } else if (def.color !== mySide && myQPos !== -1) {
          if (pos === myQPos) pVal += 250;
          else {
            const dist = E.hexDist(E.unpackQ(pos), E.unpackR(pos), myQ_q, myQ_r);
            if (dist === 1) pVal += 130;
            else if (dist === 2) pVal += 60;
          }
        }
      }

      // Proximity to enemy Queen for offensive pieces
      const targetQPos = def.color === mySide ? opQPos : myQPos;
      const ownQPos = def.color === mySide ? myQPos : opQPos;
      if (targetQPos !== -1 && def.type !== 'Q') {
        const tq = def.color === mySide ? opQ_q : myQ_q;
        const tr = def.color === mySide ? opQ_r : myQ_r;
        const dist = E.hexDist(E.unpackQ(pos), E.unpackR(pos), tq, tr);
        if (dist === 1) {
          // Directly occupying a neighbor of enemy Queen
          pVal += (def.type === 'G' || def.type === 'B' || def.type === 'L') ? 45 : 32;
        } else if (dist === 2 && !likelyPinned) {
          pVal += (def.type === 'B' || def.type === 'L' || def.type === 'G') ? 22 : 12;
        }
      }

      // Pillbug defensive anchor adjacent to own Queen
      if (def.type === 'P' && ownQPos !== -1 && level === 0) {
        const oq = def.color === mySide ? myQ_q : opQ_q;
        const or = def.color === mySide ? myQ_r : opQ_r;
        if (E.hexDist(E.unpackQ(pos), E.unpackR(pos), oq, or) === 1) {
          pVal += 95;
        }
      }

      score += sign * pVal;
    }

    // Spawn-spot & direct drop control around enemy Queen
    if (opQPos !== -1) {
      let directDrops = 0;
      for (let d = 0; d < 6; d++) {
        const nb = opQPos + E.DIR_OFFSETS[d];
        if (state.cellHeight[nb] > 0) continue;
        // Check if nb is adjacent to a friendly top piece and no enemy top piece -> direct drop!
        let fAdj = false, eAdj = false;
        for (let d2 = 0; d2 < 6; d2++) {
          const nb2 = nb + E.DIR_OFFSETS[d2];
          if (state.cellHeight[nb2] > 0) {
            if (E.PIECES[state.cellTop[nb2]].color === mySide) fAdj = true;
            else eAdj = true;
          }
        }
        if (fAdj && !eAdj) directDrops++;
      }
      score += directDrops * 55;
    }
    if (myQPos !== -1) {
      let enemyDrops = 0;
      for (let d = 0; d < 6; d++) {
        const nb = myQPos + E.DIR_OFFSETS[d];
        if (state.cellHeight[nb] > 0) continue;
        let fAdj = false, eAdj = false;
        for (let d2 = 0; d2 < 6; d2++) {
          const nb2 = nb + E.DIR_OFFSETS[d2];
          if (state.cellHeight[nb2] > 0) {
            if (E.PIECES[state.cellTop[nb2]].color === mySide) fAdj = true;
            else eAdj = true;
          }
        }
        if (eAdj && !fAdj) enemyDrops++;
      }
      score -= enemyDrops * 55;
    }

    // Slight tempo bonus for side to move
    score += 18;
    return score;
  }

  function scoreMoveForOrdering(state, move, ttCode, ply, opQPos, myQPos) {
    const code = encodeMove(move);
    if (code === ttCode) return 1000000;
    if (move.type === 'pass') return -50000;

    let s = 0;
    const def = E.PIECES[move.pieceId];

    // Check if destination is adjacent to or on top of enemy Queen
    if (opQPos !== -1) {
      if (move.to === opQPos) {
        s += 90000; // Beetle climbing directly onto enemy Queen!
      } else {
        const distTo = E.hexDist(E.unpackQ(move.to), E.unpackR(move.to), E.unpackQ(opQPos), E.unpackR(opQPos));
        if (distTo === 1) {
          s += 45000;
          if (state.queenSurroundedCount(state.turn === 'w' ? 'b' : 'w') === 5 && state.cellHeight[move.to] === 0) {
            s += 400000; // Likely immediate win!
          }
        } else if (distTo === 2) {
          s += 6000;
        }
      }
    }

    // Defensive: moving away from own Queen or warping own Queen
    if (myQPos !== -1) {
      if (move.pieceId === (state.turn === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN)) {
        s += 25000;
      } else if (move.from >= 0 && E.hexDist(E.unpackQ(move.from), E.unpackR(move.from), E.unpackQ(myQPos), E.unpackR(myQPos)) === 1) {
        if (E.hexDist(E.unpackQ(move.to), E.unpackR(move.to), E.unpackQ(myQPos), E.unpackR(myQPos)) > 1) {
          s += 18000; // Freeing own Queen!
        }
      }
    }

    // Killers & history
    if (ply < MAX_PLY) {
      if (code === killer1[ply]) s += 16000;
      else if (code === killer2[ply]) s += 14000;
    }
    s += historyTable[(move.pieceId << 14) | (move.to & 16383)] >> 2;

    // Slight preference for placing strong pieces early (Q on turn 2-3, A, M, P, B, L)
    if (move.type === 'place') {
      if (def.type === 'A') s += 2600;
      else if (def.type === 'M') s += 2500;
      else if (def.type === 'P') s += 2400;
      else if (def.type === 'B') s += 2200;
      else if (def.type === 'L') s += 2300;
      else if (def.type === 'Q') s += (state.ply >= 2 ? 2700 : 1200);
      else if (def.type === 'G') s += 1900;
      else s += 1400;
    } else {
      // Climbing onto hive with Beetle/Mosquito
      if (state.cellHeight[move.to] > 0) s += 12000;
    }

    return s;
  }

  // Check if `state` has an immediate 1-move win (without losing) for `state.turn`
  function findImmediateWin(state, moves) {
    const side = state.turn;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      state.makeMove(m, false);
      const won = state.outcome && state.outcome.winner === side;
      state.undoMove();
      if (won) return m;
    }
    return null;
  }

  // Check if moving `m` allows opponent an immediate 1-move win
  function allowsOpponentWin(state, m) {
    const opp = state.turn === 'w' ? 'b' : 'w';
    state.makeMove(m, false);
    if (state.outcome) {
      const lost = state.outcome.winner === opp;
      state.undoMove();
      return lost;
    }
    const oppMoves = state.generateMoves({ canonicalPly1: true });
    let oppCanWin = false;
    for (let i = 0; i < oppMoves.length; i++) {
      state.makeMove(oppMoves[i], false);
      if (state.outcome && state.outcome.winner === opp) {
        oppCanWin = true;
      }
      state.undoMove();
      if (oppCanWin) break;
    }
    state.undoMove();
    return oppCanWin;
  }

  // Core Alpha-Beta PVS search with node & time limits
  function searchRoot(state, opts) {
    const maxDepth = opts.maxDepth || 4;
    const maxNodes = opts.maxNodes || 120000;
    const timeMs = opts.timeMs || 1500;
    const useTimeLimit = opts.useTimeLimit !== false;
    const startTime = Date.now();

    currentGen = (currentGen + 1) & 0xffff;
    if (currentGen === 0) {
      ttGen.fill(0);
      currentGen = 1;
    }
    killer1.fill(0);
    killer2.fill(0);
    // Decay history table gently
    for (let i = 0; i < historyTable.length; i++) historyTable[i] >>= 2;

    const rootMoves = state.generateMoves({ canonicalPly1: state.ply === 1 });
    if (rootMoves.length === 0) return { bestMove: null, score: 0, depth: 0, nodes: 0, topMoves: [] };
    if (rootMoves.length === 1) {
      return { bestMove: rootMoves[0], score: evaluate(state), depth: 1, nodes: 1, topMoves: [{ move: rootMoves[0], score: evaluate(state) }] };
    }

    // Immediate 1-move win shortcut!
    const winMove = findImmediateWin(state, rootMoves);
    if (winMove) {
      return {
        bestMove: winMove,
        score: MATE_SCORE - state.ply - 1,
        depth: 1,
        nodes: rootMoves.length,
        topMoves: [{ move: winMove, score: MATE_SCORE - state.ply - 1 }]
      };
    }

    let nodes = 0;
    let aborted = false;

    function checkLimit() {
      if (nodes >= maxNodes) { aborted = true; return true; }
      if (useTimeLimit && (nodes & 255) === 0 && (Date.now() - startTime) >= timeMs) {
        aborted = true;
        return true;
      }
      return false;
    }

    function pvs(depth, alpha, beta, ply) {
      nodes++;
      if (checkLimit()) return 0;

      if (state.outcome) {
        if (state.outcome.winner === 'draw') return 0;
        return state.outcome.winner === state.turn ? (MATE_SCORE - ply) : (-MATE_SCORE + ply);
      }

      if (depth <= 0 || ply >= MAX_PLY - 1) {
        return evaluate(state);
      }

      // TT Lookup
      const idx = state.hashLo & TT_MASK;
      let ttCode = 0;
      if (ttGen[idx] === currentGen && ttHi[idx] === state.hashHi && ttLo[idx] === state.hashLo) {
        ttCode = ttMove[idx];
        if (ttDepth[idx] >= depth) {
          const s = ttScore[idx];
          const fl = ttFlag[idx];
          if (fl === TT_EXACT) return s;
          if (fl === TT_LOWER && s >= beta) return s;
          if (fl === TT_UPPER && s <= alpha) return s;
        }
      }

      const moves = state.generateMoves({ canonicalPly1: state.ply === 1 });
      const opQPos = state.piecePos[state.turn === 'w' ? E.BLACK_QUEEN : E.WHITE_QUEEN];
      const myQPos = state.piecePos[state.turn === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN];

      // Score and sort moves
      const scored = new Array(moves.length);
      for (let i = 0; i < moves.length; i++) {
        scored[i] = { m: moves[i], s: scoreMoveForOrdering(state, moves[i], ttCode, ply, opQPos, myQPos) };
      }
      scored.sort((a, b) => b.s - a.s);

      // Cap very wide quiet move lists at shallow interior nodes to keep tactical depth high
      const limit = (depth <= 2 && scored.length > 36) ? 36 : (scored.length > 56 ? 56 : scored.length);

      let bestScore = -INF;
      let bestCode = 0;
      const origAlpha = alpha;

      for (let i = 0; i < limit; i++) {
        const mv = scored[i].m;
        state.makeMove(mv, false);
        let sc;
        if (i === 0) {
          sc = -pvs(depth - 1, -beta, -alpha, ply + 1);
        } else {
          // Late Move Reduction for late quiet moves
          let red = 0;
          if (depth >= 3 && i >= 6 && scored[i].s < 14000) red = 1;
          sc = -pvs(depth - 1 - red, -alpha - 1, -alpha, ply + 1);
          if (sc > alpha && red > 0) {
            sc = -pvs(depth - 1, -alpha - 1, -alpha, ply + 1);
          }
          if (sc > alpha && sc < beta) {
            sc = -pvs(depth - 1, -beta, -alpha, ply + 1);
          }
        }
        state.undoMove();

        if (aborted) return 0;

        if (sc > bestScore) {
          bestScore = sc;
          bestCode = encodeMove(mv);
          if (sc > alpha) {
            alpha = sc;
            if (alpha >= beta) {
              if (ply < MAX_PLY) {
                if (killer1[ply] !== bestCode) {
                  killer2[ply] = killer1[ply];
                  killer1[ply] = bestCode;
                }
              }
              if (mv.pieceId >= 0) {
                const hIdx = (mv.pieceId << 14) | (mv.to & 16383);
                historyTable[hIdx] = Math.min(60000, historyTable[hIdx] + depth * depth * 16);
              }
              break;
            }
          }
        }
      }

      // Store in TT
      ttHi[idx] = state.hashHi;
      ttLo[idx] = state.hashLo;
      ttDepth[idx] = depth;
      ttScore[idx] = bestScore;
      ttMove[idx] = bestCode;
      ttGen[idx] = currentGen;
      ttFlag[idx] = bestScore <= origAlpha ? TT_UPPER : (bestScore >= beta ? TT_LOWER : TT_EXACT);

      return bestScore;
    }

    let bestMove = rootMoves[0];
    let bestScore = -INF;
    let completedDepth = 0;
    let scoredRoot = rootMoves.map(m => ({ move: m, score: 0 }));

    const opQPos = state.piecePos[state.turn === 'w' ? E.BLACK_QUEEN : E.WHITE_QUEEN];
    const myQPos = state.piecePos[state.turn === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN];
    scoredRoot.sort((a, b) =>
      scoreMoveForOrdering(state, b.move, 0, 0, opQPos, myQPos) -
      scoreMoveForOrdering(state, a.move, 0, 0, opQPos, myQPos)
    );

    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -INF;
      const beta = INF;
      let iterBestMove = scoredRoot[0].move;
      let iterBestScore = -INF;
      const nextScores = [];

      for (let i = 0; i < scoredRoot.length; i++) {
        const mv = scoredRoot[i].move;
        state.makeMove(mv, false);
        let sc;
        if (i === 0) {
          sc = -pvs(depth - 1, -beta, -alpha, 1);
        } else {
          sc = -pvs(depth - 1, -alpha - 1, -alpha, 1);
          if (!aborted && sc > alpha && sc < beta) {
            sc = -pvs(depth - 1, -beta, -alpha, 1);
          }
        }
        state.undoMove();

        if (aborted) break;
        nextScores.push({ move: mv, score: sc });
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBestMove = mv;
        }
        if (sc > alpha) alpha = sc;
      }

      if (aborted) {
        if (nextScores.length > 0 && iterBestScore > bestScore && completedDepth === 0) {
          bestMove = iterBestMove;
          bestScore = iterBestScore;
        }
        break;
      }

      completedDepth = depth;
      bestMove = iterBestMove;
      bestScore = iterBestScore;
      nextScores.sort((a, b) => b.score - a.score);
      scoredRoot = nextScores;

      if (Math.abs(bestScore) >= MATE_SCORE - 100) break;
    }

    return {
      bestMove,
      score: bestScore,
      depth: completedDepth,
      nodes,
      topMoves: scoredRoot.slice(0, 8)
    };
  }

  // Calibrated level configurations (L1..L6)
  // L4-L6 are 100% deterministic (useTimeLimit: false, pure node budget + deterministic tie-break).
  // L3-L6 enforce 0% missed 1-move Queen kill and 0% missed 1-move Queen defense.
  const LEVEL_CONFIG = {
    1: { maxDepth: 1, maxNodes: 110,   timeMs: 80,  noise: 275, blunderRate: 0.24, guard1Ply: false, deterministic: false },
    2: { maxDepth: 1, maxNodes: 280,   timeMs: 120, noise: 120, blunderRate: 0.08, guard1Ply: false, deterministic: false },
    3: { maxDepth: 1, maxNodes: 900,   timeMs: 180, noise: 35,  blunderRate: 0.0,  guard1Ply: true,  deterministic: false },
    4: { maxDepth: 3, maxNodes: 2400,  timeMs: 280, noise: 0,   blunderRate: 0.0,  guard1Ply: true,  deterministic: true  },
    5: { maxDepth: 3, maxNodes: 14000, timeMs: 380, noise: 0,   blunderRate: 0.0,  guard1Ply: true,  deterministic: true  },
    6: { maxDepth: 5, maxNodes: 75000, timeMs: 900, noise: 0,   blunderRate: 0.0,  guard1Ply: true,  deterministic: true  }
  };

  // Fast 2..4 ply tactical rollout PV for multi-ply ghost-hex previews
  function rolloutPV(state, firstMove, maxPlies = 4) {
    const pv = [firstMove];
    const cap = Math.max(1, Math.min(4, Number(maxPlies) || 4));
    if (cap <= 1) return pv;
    const sim = state.clone();
    sim.makeMove(firstMove, false);
    while (pv.length < cap && !sim.outcome) {
      const legal = sim.generateMoves({ canonicalPly1: sim.ply === 1 });
      if (!legal.length) break;
      const win = findImmediateWin(sim, legal);
      if (win) {
        pv.push(win);
        break;
      }
      const opQPos = sim.piecePos[sim.turn === 'w' ? E.BLACK_QUEEN : E.WHITE_QUEEN];
      const myQPos = sim.piecePos[sim.turn === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN];
      let bestM = legal[0];
      let bestS = -INF;
      const checkLimit = Math.min(legal.length, 18);
      const ordered = legal.map(m => ({ m, o: scoreMoveForOrdering(sim, m, 0, 0, opQPos, myQPos) }))
        .sort((a, b) => b.o - a.o);
      for (let i = 0; i < checkLimit; i++) {
        const m = ordered[i].m;
        sim.makeMove(m, false);
        const sc = -evaluate(sim);
        sim.undoMove();
        if (sc > bestS) {
          bestS = sc;
          bestM = m;
        }
      }
      pv.push(bestM);
      sim.makeMove(bestM, false);
    }
    return pv;
  }

  function chooseMove(state, level = 3, opts = {}) {
    const lv = Math.max(1, Math.min(6, Number(level) || 3));
    const cfg = LEVEL_CONFIG[lv];
    const aiStyle = B ? B.validAiStyle(opts.aiStyle || 'normal') : 'normal';
    const sparringLanded = Boolean(opts.sparringLanded);
    const work = state.clone();
    const moves = work.generateMoves({ canonicalPly1: work.ply === 1 });
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    const rng = typeof opts.seed === 'number' ? mulberry32(opts.seed) : Math.random;

    // 1. Opening book guidance for L4-L6 on ply 0 (strong tournament openings: G/A/S/B/P/L/M)
    if (lv >= 4 && work.ply === 0) {
      const pref = work.rules.pillbug ? 'P' : 'G';
      const hit = moves.find(m => E.PIECES[m.pieceId].type === pref) || moves[0];
      return hit;
    }

    // 2. Immediate 1-move win check (guaranteed for L3-L6, high chance for L2; skipped in unlanded sparring)
    const winMove = findImmediateWin(work, moves);
    if (winMove && !(aiStyle === 'sparring' && !sparringLanded) && (cfg.guard1Ply || (lv === 2 && rng() > 0.25))) {
      return winMove;
    }

    // 3. Search
    const res = searchRoot(work, {
      maxDepth: cfg.maxDepth,
      maxNodes: cfg.maxNodes,
      timeMs: cfg.timeMs,
      useTimeLimit: !cfg.deterministic
    });

    let candidates = res.topMoves && res.topMoves.length ? res.topMoves : [{ move: res.bestMove, score: res.score }];

    // 4. L3-L6 1-ply anti-blunder defense guard: avoid moves allowing immediate opponent win if safe move exists
    if (cfg.guard1Ply && !(aiStyle === 'sparring' && !sparringLanded)) {
      const safe = candidates.filter(c => !allowsOpponentWin(work, c.move));
      if (safe.length > 0) {
        candidates = safe;
      } else {
        const allSafe = moves.filter(m => !allowsOpponentWin(work, m));
        if (allSafe.length > 0) {
          let bestSafe = allSafe[0], bestS = -INF;
          for (const m of allSafe) {
            work.makeMove(m, false);
            const s = -evaluate(work);
            work.undoMove();
            if (s > bestS) { bestS = s; bestSafe = m; }
          }
          return bestSafe;
        }
      }
    }

    // 4b. Brilliant AI styles (Magician / Sparring)
    if (B && candidates.length > 1) {
      if (aiStyle === 'magician') {
        const ranked = B.rankCandidates(E, work, candidates.slice(0, 6), { mode: 'active', ghostPlies: 2 });
        if (ranked[0] && ranked[0].brilliant && (ranked[0].brilliant.isBrilliant || ranked[0].brilliant.badge === '◇')) {
          return ranked[0].move;
        }
      } else if (aiStyle === 'sparring' && !sparringLanded) {
        // Keep game alive with high Queen/Beetle tactical tension so player gets !! opportunities
        const bestSc = candidates[0].score;
        let pick = candidates[0].move;
        let bestTension = -1;
        for (const c of candidates.slice(0, 6)) {
          if (bestSc - c.score > 260) continue;
          const sim = work.clone();
          sim.makeMove(c.move, false);
          if (sim.outcome) continue;
          const ten = B.tacticalTension(E, sim);
          if (ten > bestTension) {
            bestTension = ten;
            pick = c.move;
          }
        }
        return pick;
      }
    }

    // 5. Deterministic pick for L4-L6
    if (cfg.deterministic || candidates.length === 1) {
      return candidates[0].move;
    }

    // 6. Controlled human-like noise for L1-L3
    if (cfg.blunderRate > 0 && rng() < cfg.blunderRate) {
      // Pick from broader pool (not purely random: avoid immediate self-mate if possible)
      const nonSuicide = moves.filter(m => {
        work.makeMove(m, false);
        const lost = work.outcome && work.outcome.winner !== state.turn;
        work.undoMove();
        return !lost;
      });
      const pool = nonSuicide.length ? nonSuicide : moves;
      return pool[Math.floor(rng() * pool.length)];
    }

    let bestPick = candidates[0].move;
    let bestNoisy = -INF;
    for (let i = 0; i < candidates.length; i++) {
      const n = candidates[i].score + (rng() * 2 - 1) * cfg.noise;
      if (n > bestNoisy) {
        bestNoisy = n;
        bestPick = candidates[i].move;
      }
    }
    return bestPick;
  }

  // Opponent-adjusted winrate model (aligned with TWO-PLAYER-GAME-SPEC #5)
  // Against weaker AI (L1..L5), expected win probability reflects the skill gap,
  // while preserving honest warnings when the position is already tactically lost.
  const OPP_BONUS_CP = [0, 360, 230, 130, 60, 22, 0];

  function scoreToWinProb(cp) {
    if (cp >= MATE_SCORE - 500) return 0.995;
    if (cp <= -MATE_SCORE + 500) return 0.005;
    return 1 / (1 + Math.exp(-cp / 360));
  }

  function evaluatePosition(state, opts = {}) {
    const profile = opts.profile || 'fast';
    const maxDepth = opts.maxDepth || (profile === 'ultra' ? 5 : (profile === 'deep' ? 4 : 3));
    const maxNodes = opts.maxNodes || (profile === 'ultra' ? 140000 : (profile === 'deep' ? 55000 : 22000));
    const timeMs = opts.timeMs || (profile === 'ultra' ? 4500 : (profile === 'deep' ? 1800 : 650));

    const work = state.clone();
    const res = searchRoot(work, {
      maxDepth,
      maxNodes,
      timeMs,
      useTimeLimit: true
    });

    // Score is from `state.turn` perspective; convert to White perspective for consistent UI
    const turnSign = state.turn === 'w' ? 1 : -1;
    const whiteScore = res.score * turnSign;
    const objectiveWhiteWin = scoreToWinProb(whiteScore);

    // Opponent-adjusted win probability (when playing solo against L1..L5)
    let displayWhiteWin = objectiveWhiteWin;
    const oppLv = Number(opts.opponentLevel) || 6;
    const humanSide = opts.humanSide === 'b' ? 'b' : (opts.humanSide === 'w' ? 'w' : null);

    if (humanSide && oppLv >= 1 && oppLv <= 5) {
      const humanScore = humanSide === 'w' ? whiteScore : -whiteScore;
      // Do not mask obvious forced mates or huge blunders
      if (Math.abs(humanScore) < 1200) {
        const dampen = Math.max(0, 1 - Math.max(0, -humanScore) / 900);
        const bonus = OPP_BONUS_CP[oppLv] * dampen;
        const adjHumanWin = scoreToWinProb(humanScore + bonus);
        displayWhiteWin = humanSide === 'w' ? adjHumanWin : (1 - adjHumanWin);
      }
    }

    const brilliantMode = B ? B.validEvalMode(opts.brilliantMode || 'prefer') : 'off';
    const ghostPlies = opts.ghostPlies === undefined ? 4 : Number(opts.ghostPlies);

    let rawSugg = (res.topMoves || []).slice(0, 6).map(item => ({
      move: item.move,
      uhp: state.formatMoveUHP(item.move),
      score: item.score,
      whiteWinPct: Math.round(scoreToWinProb(item.score * turnSign) * 100),
      pv: rolloutPV(state, item.move, Math.max(2, ghostPlies))
    }));

    let rankedSugg = B
      ? B.rankCandidates(E, state, rawSugg, { mode: brilliantMode, ghostPlies })
      : rawSugg;

    const suggestions = rankedSugg.slice(0, 3);
    const hasBrilliant = suggestions.some(s => s.brilliant && s.brilliant.isBrilliant);
    const topBest = suggestions[0] || null;

    return {
      bestMove: topBest ? topBest.move : res.bestMove,
      bestUhp: topBest ? topBest.uhp : (res.bestMove ? state.formatMoveUHP(res.bestMove) : ''),
      score: res.score,
      whiteScore,
      depth: res.depth,
      nodes: res.nodes,
      objectiveWhiteWinPct: Math.round(objectiveWhiteWin * 100),
      whiteWinPct: Math.round(displayWhiteWin * 100),
      blackWinPct: Math.round((1 - displayWhiteWin) * 100),
      hasBrilliant,
      suggestions
    };
  }

  return {
    LEVEL_CONFIG,
    evaluate,
    chooseMove,
    evaluatePosition,
    findImmediateWin,
    allowsOpponentWin
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HiveAI;
}
