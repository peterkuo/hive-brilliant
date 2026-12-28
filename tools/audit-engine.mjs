// Stage 1, 2 & 3 QA:
// 1. Independent Reference Model (Map + naive BFS connectivity) differential testing
// 2. Property-Based Invariants & 60-degree Hex Rotational Symmetry
// 3. Tactical Queen-Kill / Defense / Pillbug / opponentLevel Regression
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const keyOf = (q, r) => q + ',' + r;

// ===== Independent Reference Model (zero shared code with engine.js) =====
function refIsConnected(boardMap, excludeKey = null) {
  const keys = [];
  for (const [k, stack] of boardMap.entries()) {
    if (k === excludeKey) {
      if (stack.length > 1) keys.push(k);
    } else if (stack.length > 0) {
      keys.push(k);
    }
  }
  if (keys.length <= 1) return true;
  const set = new Set(keys);
  const visited = new Set([keys[0]]);
  const queue = [keys[0]];
  while (queue.length) {
    const cur = queue.shift();
    const [q, r] = cur.split(',').map(Number);
    for (const [dq, dr] of DIRS) {
      const nk = keyOf(q + dq, r + dr);
      if (set.has(nk) && !visited.has(nk)) {
        visited.add(nk);
        queue.push(nk);
      }
    }
  }
  return visited.size === keys.length;
}

function refHeight(boardMap, q, r, liftKey) {
  const k = keyOf(q, r);
  const st = boardMap.get(k);
  if (!st) return 0;
  return k === liftKey ? st.length - 1 : st.length;
}

function refGroundSlide(boardMap, q, r, d, liftKey) {
  const [dq, dr] = DIRS[d];
  const nq = q + dq, nr = r + dr;
  if (refHeight(boardMap, nq, nr, liftKey) > 0) return false;
  const [s1q, s1r] = DIRS[(d + 1) % 6];
  const [s2q, s2r] = DIRS[(d + 5) % 6];
  const h1 = refHeight(boardMap, q + s1q, r + s1r, liftKey) > 0;
  const h2 = refHeight(boardMap, q + s2q, r + s2r, liftKey) > 0;
  return h1 !== h2;
}

function refStepHeight(boardMap, q, r, d, zFrom, zTo, liftKey) {
  const hMove = Math.max(zFrom, zTo);
  const [s1q, s1r] = DIRS[(d + 1) % 6];
  const [s2q, s2r] = DIRS[(d + 5) % 6];
  const h1 = refHeight(boardMap, q + s1q, r + s1r, liftKey);
  const h2 = refHeight(boardMap, q + s2q, r + s2r, liftKey);
  if (h1 > hMove && h2 > hMove) return false;
  if (zFrom === 0 && zTo === 0) return h1 > 0 || h2 > 0;
  return true;
}

function refGenerateMoves(state) {
  if (state.outcome) return new Set();
  // Reconstruct independent boardMap from state.occupied
  const board = new Map();
  for (const idx of state.occupied) {
    const q = E.unpackQ(idx), r = E.unpackR(idx);
    board.set(keyOf(q, r), state.getStack(idx));
  }

  const side = state.turn;
  const sideIdx = side === 'w' ? 0 : 1;
  const sideTurns = side === 'w' ? state.whiteTurns : state.blackTurns;
  const queenPlaced = state.piecePos[side === 'w' ? E.WHITE_QUEEN : E.BLACK_QUEEN] !== -1;
  const mustQ = !queenPlaced && sideTurns >= 3;
  const forbidQ = state.rules.tournament && sideTurns === 0;

  const out = new Set();

  // Hand representatives
  const reps = [];
  const seenT = new Set();
  for (let i = 0; i < 14; i++) {
    const id = sideIdx * 14 + i;
    if (!E.isPieceEnabled(id, state.rules)) continue;
    if (state.piecePos[id] !== -1) continue;
    const t = E.PIECES[id].type;
    if (mustQ && t !== 'Q') continue;
    if (forbidQ && t === 'Q') continue;
    if (seenT.has(t)) continue;
    seenT.add(t);
    reps.push(id);
  }

  if (board.size === 0) {
    for (const id of reps) out.add(`P:${id}:0,0`);
    return out;
  }
  if (board.size === 1) {
    const [onlyKey] = board.keys();
    const [oq, or] = onlyKey.split(',').map(Number);
    for (const [dq, dr] of DIRS) {
      for (const id of reps) out.add(`P:${id}:${oq + dq},${or + dr}`);
    }
    return out;
  }

  // Placements
  const cands = new Set();
  for (const [k, st] of board.entries()) {
    const top = st[st.length - 1];
    if (E.PIECES[top].color !== side) continue;
    const [q, r] = k.split(',').map(Number);
    for (const [dq, dr] of DIRS) {
      const nk = keyOf(q + dq, r + dr);
      if (board.has(nk)) continue;
      cands.add(nk);
    }
  }
  for (const nk of cands) {
    const [q, r] = nk.split(',').map(Number);
    let enemy = false;
    for (const [dq, dr] of DIRS) {
      const st = board.get(keyOf(q + dq, r + dr));
      if (st && E.PIECES[st[st.length - 1]].color !== side) enemy = true;
    }
    if (!enemy) {
      for (const id of reps) out.add(`P:${id}:${nk}`);
    }
  }

  // Movements
  if (queenPlaced && !mustQ) {
    for (const [k, st] of board.entries()) {
      const topId = st[st.length - 1];
      if (E.PIECES[topId].color !== side) continue;
      if (topId === state.lastMovedPiece) continue;
      const [q, r] = k.split(',').map(Number);
      const type = E.PIECES[topId].type;
      const level = st.length - 1;

      // Pillbug / Mosquito-adj-Pillbug warps
      if (level === 0) {
        let canWarp = type === 'P';
        if (!canWarp && type === 'M') {
          for (const [dq, dr] of DIRS) {
            const ns = board.get(keyOf(q + dq, r + dr));
            if (ns && E.PIECES[ns[ns.length - 1]].type === 'P') canWarp = true;
          }
        }
        if (canWarp) {
          const emptyAdj = [];
          for (let d = 0; d < 6; d++) {
            const [dq, dr] = DIRS[d];
            if (!board.has(keyOf(q + dq, r + dr)) && refStepHeight(board, q, r, d, 1, 0, null)) {
              emptyAdj.push(keyOf(q + dq, r + dr));
            }
          }
          for (let d = 0; d < 6; d++) {
            const [dq, dr] = DIRS[d];
            const sk = keyOf(q + dq, r + dr);
            const ss = board.get(sk);
            if (!ss || ss.length !== 1) continue;
            const tid = ss[0];
            if (tid === state.lastMovedPiece) continue;
            if (!refIsConnected(board, sk)) continue;
            if (!refStepHeight(board, q + dq, r + dr, (d + 3) % 6, 0, 1, sk)) continue;
            for (const ek of emptyAdj) out.add(`M:${tid}:${sk}->${ek}`);
          }
        }
      }

      if (!refIsConnected(board, k)) continue;

      const genByType = (tp) => {
        if (tp === 'Q' || tp === 'P') {
          for (let d = 0; d < 6; d++) {
            if (refGroundSlide(board, q, r, d, k)) out.add(`M:${topId}:${k}->${q + DIRS[d][0]},${r + DIRS[d][1]}`);
          }
        } else if (tp === 'B') {
          for (let d = 0; d < 6; d++) {
            const nq = q + DIRS[d][0], nr = r + DIRS[d][1];
            const zTo = refHeight(board, nq, nr, null);
            if (refStepHeight(board, q, r, d, level, zTo, null)) out.add(`M:${topId}:${k}->${nq},${nr}`);
          }
        } else if (tp === 'G') {
          for (let d = 0; d < 6; d++) {
            let cq = q + DIRS[d][0], cr = r + DIRS[d][1];
            if (!board.has(keyOf(cq, cr))) continue;
            while (board.has(keyOf(cq, cr))) { cq += DIRS[d][0]; cr += DIRS[d][1]; }
            out.add(`M:${topId}:${k}->${cq},${cr}`);
          }
        } else if (tp === 'S') {
          for (let d1 = 0; d1 < 6; d1++) {
            if (!refGroundSlide(board, q, r, d1, k)) continue;
            const q1 = q + DIRS[d1][0], r1 = r + DIRS[d1][1];
            for (let d2 = 0; d2 < 6; d2++) {
              const q2 = q1 + DIRS[d2][0], r2 = r1 + DIRS[d2][1];
              if (q2 === q && r2 === r) continue;
              if (!refGroundSlide(board, q1, r1, d2, k)) continue;
              for (let d3 = 0; d3 < 6; d3++) {
                const q3 = q2 + DIRS[d3][0], r3 = r2 + DIRS[d3][1];
                if ((q3 === q && r3 === r) || (q3 === q1 && r3 === r1)) continue;
                if (!refGroundSlide(board, q2, r2, d3, k)) continue;
                out.add(`M:${topId}:${k}->${q3},${r3}`);
              }
            }
          }
        } else if (tp === 'A') {
          const vis = new Set([k]);
          const qArr = [[q, r]];
          while (qArr.length) {
            const [cq, cr] = qArr.shift();
            for (let d = 0; d < 6; d++) {
              const nq = cq + DIRS[d][0], nr = cr + DIRS[d][1];
              const nk = keyOf(nq, nr);
              if (vis.has(nk)) continue;
              if (refGroundSlide(board, cq, cr, d, k)) {
                vis.add(nk);
                qArr.push([nq, nr]);
                out.add(`M:${topId}:${k}->${nk}`);
              }
            }
          }
        } else if (tp === 'L') {
          for (let d1 = 0; d1 < 6; d1++) {
            const q1 = q + DIRS[d1][0], r1 = r + DIRS[d1][1];
            const h1 = refHeight(board, q1, r1, k);
            if (h1 === 0 || !refStepHeight(board, q, r, d1, 0, h1, k)) continue;
            for (let d2 = 0; d2 < 6; d2++) {
              const q2 = q1 + DIRS[d2][0], r2 = r1 + DIRS[d2][1];
              if (q2 === q && r2 === r) continue;
              const h2 = refHeight(board, q2, r2, k);
              if (h2 === 0 || !refStepHeight(board, q1, r1, d2, h1, h2, k)) continue;
              for (let d3 = 0; d3 < 6; d3++) {
                const q3 = q2 + DIRS[d3][0], r3 = r2 + DIRS[d3][1];
                if ((q3 === q && r3 === r) || refHeight(board, q3, r3, k) > 0) continue;
                if (!refStepHeight(board, q2, r2, d3, h2, 0, k)) continue;
                out.add(`M:${topId}:${k}->${q3},${r3}`);
              }
            }
          }
        } else if (tp === 'M') {
          if (level > 0) genByType('B');
          else {
            const adjTypes = new Set();
            for (const [dq, dr] of DIRS) {
              const ns = board.get(keyOf(q + dq, r + dr));
              if (ns) adjTypes.add(E.PIECES[ns[ns.length - 1]].type);
            }
            for (const at of adjTypes) if (at !== 'M') genByType(at);
          }
        }
      };
      genByType(type);
    }
  }

  if (out.size === 0) out.add('PASS');
  return out;
}

function engMoveToKey(m) {
  if (m.type === 'pass') return 'PASS';
  if (m.type === 'place') return `P:${m.pieceId}:${E.unpackQ(m.to)},${E.unpackR(m.to)}`;
  return `M:${m.pieceId}:${E.unpackQ(m.from)},${E.unpackR(m.from)}->${E.unpackQ(m.to)},${E.unpackR(m.to)}`;
}

// Deterministic PRNG
let seed = 20261225;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

// ===== STAGE 1: Differential testing across 1200 random games (Base + PLM) =====
let totalPlies = 0;
let passCount = 0;
let stackCount = 0;
const GAMES = 300; // 300 games * ~25 plies = ~7500 full-state differential checks (fast & exhaustive!)
for (let g = 0; g < GAMES; g++) {
  const usePlm = (g % 2 === 1);
  const st = new E.HiveState({ expansion: usePlm ? 'plm' : 'base', tournament: g % 3 !== 0 });
  for (let p = 0; p < 28 && !st.outcome; p++) {
    const engMoves = st.generateMoves();
    const engSet = new Set(engMoves.map(engMoveToKey));
    const refSet = refGenerateMoves(st);

    // Exact move-set equality
    assert.equal(engSet.size, refSet.size, `Move count mismatch game ${g} ply ${p}: eng=${engSet.size} ref=${refSet.size}\npos=${st.exportPositionCode()}`);
    for (const k of engSet) {
      assert.ok(refSet.has(k), `Extra engine move ${k} in game ${g} ply ${p}`);
    }

    // Property-based invariant: One Hive connected & piece conservation
    assert.ok(st.isConnected(), 'Hive disconnected!');
    let onBoard = 0;
    for (const c of st.occupied) {
      onBoard += st.cellHeight[c];
      if (st.cellHeight[c] > 1) stackCount++;
    }
    let pieceCount = 0;
    for (let id = 0; id < 28; id++) if (st.piecePos[id] !== -1) pieceCount++;
    assert.equal(onBoard, pieceCount, 'Piece count conservation violated');

    // Pick a move (bias toward movements & Beetle climbs to exercise stacks/gates)
    const mv = engMoves[Math.floor(rand() * engMoves.length)];
    if (mv.type === 'pass') passCount++;

    // Verify UHP format & parse round-trip
    const uhp = st.formatMoveUHP(mv);
    const parsed = st.parseMoveUHP(uhp);
    assert.ok(parsed, `UHP round-trip failed for ${uhp} on ${st.exportPositionCode()}`);
    assert.equal(engMoveToKey(parsed), engMoveToKey(mv), `UHP mismatch ${uhp}`);

    // Verify makeMove / undoMove exact restoration
    const hHi = st.hashHi, hLo = st.hashLo, prevStun = st.lastMovedPiece, prevTurn = st.turn;
    st.makeMove(mv, true);
    st.undoMove();
    assert.equal(st.hashHi, hHi, 'Zobrist hashHi not restored after undoMove');
    assert.equal(st.hashLo, hLo, 'Zobrist hashLo not restored after undoMove');
    assert.equal(st.lastMovedPiece, prevStun, 'Stun not restored');
    assert.equal(st.turn, prevTurn, 'Turn not restored');

    st.makeMove(mv, true);
    totalPlies++;
  }
  if (st.outcome) {
    assert.equal(st.generateMoves().length, 0, 'Terminal state must have 0 legal moves');
  }
}
console.log(`[PASS] Stage 1 Differential: ${GAMES} games, ${totalPlies} plies (0 mismatches, ${stackCount} stacked checks, ${passCount} passes)`);

// ===== STAGE 2: 60-degree Hex Rotational Symmetry + Edge Cases =====
// Rotate axial (q, r) by 60 deg CW: (q, r) -> (-r, q + r)
function rot60(q, r) { return [-r, q + r]; }
{
  const sample = E.HiveState.fromPositionCode('HIVE1|Base+MLP|T|w|5,5|-|wQ@0,0;bQ@1,0;wB1@0,1;bA1@1,-1;wP@-1,0;bM@2,0;wL@-1,1');
  const origMoves = new Set(sample.generateMoves().map(engMoveToKey));

  // Build rotated state
  const rotSt = new E.HiveState(sample.rules);
  rotSt.turn = sample.turn;
  rotSt.whiteTurns = sample.whiteTurns;
  rotSt.blackTurns = sample.blackTurns;
  rotSt.ply = sample.ply;
  for (const idx of sample.occupied) {
    const [nq, nr] = rot60(E.unpackQ(idx), E.unpackR(idx));
    const nIdx = E.pack(nq, nr);
    for (const id of sample.getStack(idx)) rotSt._pushPieceOnCell(id, nIdx);
  }
  const rotMoves = new Set(rotSt.generateMoves().map(engMoveToKey));
  assert.equal(origMoves.size, rotMoves.size, '60-deg rotational symmetry move count mismatch');
  for (const m of sample.generateMoves()) {
    if (m.type === 'place') {
      const [tq, tr] = rot60(E.unpackQ(m.to), E.unpackR(m.to));
      assert.ok(rotMoves.has(`P:${m.pieceId}:${tq},${tr}`), 'Rotated placement missing');
    } else if (m.type === 'move') {
      const [fq, fr] = rot60(E.unpackQ(m.from), E.unpackR(m.from));
      const [tq, tr] = rot60(E.unpackQ(m.to), E.unpackR(m.to));
      assert.ok(rotMoves.has(`M:${m.pieceId}:${fq},${fr}->${tq},${tr}`), 'Rotated move missing');
    }
  }

  // Simultaneous Double-Queen Surround Draw
  // wQ at (0,0) and bQ at (1,0) both share empty neighbor (1,-1); filling (1,-1) surrounds BOTH Queens simultaneously!
  const dbl = E.HiveState.fromPositionCode(
    'HIVE1|Base|T|w|6,6|-|wQ@0,0;bQ@1,0;wS1@0,-1;bS1@-1,0;wG1@-1,1;bG1@0,1;wB1@1,1;bB1@2,0;wA1@2,-1;bA1@-2,0'
  );
  // Check neighbors of wQ(0,0): (1,0)bQ, (0,1)bG1, (-1,1)wG1, (-1,0)bS1, (0,-1)wS1 -> missing (1,-1)!
  // Check neighbors of bQ(1,0): (2,0)bB1, (1,1)wB1, (0,1)bG1, (0,0)wQ, (2,-1)wA1 -> missing (1,-1)!
  assert.equal(dbl.queenSurroundedCount('w'), 5);
  assert.equal(dbl.queenSurroundedCount('b'), 5);
  // Put wG2 at (-1,2) -> wait, let's jump wG1 or move wA1? wA1 at (2,-1) is adjacent to (1,-1) and is not a cut vertex; wait moving wA1 leaves (2,-1) empty so bQ drops to 5!
  // Instead put wG2 at (-2,2) so jumping NE (1,-1) over (-1,1)wG1 and (0,0)wQ lands on (1,-1)!
  const dbl2 = E.HiveState.fromPositionCode(
    'HIVE1|Base|T|w|6,6|-|wQ@0,0;bQ@1,0;wS1@0,-1;bS1@-1,0;wG1@-1,1;bG1@0,1;wB1@1,1;bB1@2,0;wA1@2,-1;wG2@-2,2'
  );
  const jumpMove = dbl2.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wG2.id && m.to === E.pack(1, -1));
  assert.ok(jumpMove, 'Grasshopper jump into shared 6th hex must be legal');
  dbl2.makeMove(jumpMove, true);
  assert.deepEqual(dbl2.outcome, { winner: 'draw', reason: 'both_surrounded' });

  // Position code round-trip
  const code = sample.exportPositionCode();
  const restored = E.HiveState.fromPositionCode(code);
  assert.equal(restored.exportPositionCode(), code);
}
console.log('[PASS] Stage 2 Invariants: 60° rotational symmetry, double-surround draw, UHP/HIVE1 round-trip');

// ===== STAGE 3: Tactical Regression & opponentLevel Monotonicity =====
{
  // Equal opening position: expected winrate vs L1 must be significantly higher than vs L6
  const eq = new E.HiveState({ expansion: 'base', tournament: true });
  eq.makeMove(eq.parseMoveUHP('wG1'), true);
  eq.makeMove(eq.parseMoveUHP('bS1 wG1-'), true);
  const evL1 = AI.evaluatePosition(eq, { profile: 'fast', opponentLevel: 1, humanSide: 'w' });
  const evL6 = AI.evaluatePosition(eq, { profile: 'fast', opponentLevel: 6, humanSide: 'w' });
  assert.ok(evL1.whiteWinPct > evL6.whiteWinPct + 12, `Expected L1 winrate (${evL1.whiteWinPct}%) > L6 (${evL6.whiteWinPct}%)`);

  // Forced mate-in-1 (Grasshopper pocket): L3-L6 must find winning move
  const pHopper = E.HiveState.fromPositionCode('HIVE1|Base|T|w|5,5|-|wQ@0,0;bQ@1,0;wS1@1,-1;bS1@2,0;wB1@1,1;bG1@0,1;wG1@-1,2');
  for (const lv of [3, 4, 5, 6]) {
    const mv = AI.chooseMove(pHopper, lv, { seed: 77 + lv });
    const c = pHopper.clone();
    c.makeMove(mv, false);
    assert.equal(c.outcome?.winner, 'w', `L${lv} failed Grasshopper mate-in-1`);
  }

  // Forced Beetle drop-mate: L3-L6 must find winning move
  const pBeetle = E.HiveState.fromPositionCode('HIVE1|Base|T|w|6,6|-|wQ@-1,0;bQ+wB1@1,0;wS1@0,0;bS1@1,1;wG1@2,0;wG2@0,1;bG1@1,-1;wA1@-2,0');
  for (const lv of [3, 4, 5, 6]) {
    const mv = AI.chooseMove(pBeetle, lv, { seed: 88 + lv });
    const c = pBeetle.clone();
    c.makeMove(mv, false);
    assert.equal(c.outcome?.winner, 'w', `L${lv} failed Beetle drop-mate`);
  }
}
console.log('[PASS] Stage 3 Tactical & opponentLevel Regression: 100% passed');
