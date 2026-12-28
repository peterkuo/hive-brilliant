// L1-L6 Monotonic AI Calibration Gate for Hive (Base + PLM).
// Checks:
// 1. Adjacent win rate (high vs low) in 65%..92% across fixed-seed openings & swapped colors
// 2. L3-L6 1-move Queen kill & 1-move Queen defense blunder rate === 0%
// 3. L4-L6 100% deterministic across 5 repeated runs on identical positions
// 4. Move latency P95 <= 400ms (L1-L5) and <= 1000ms (L6)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

const MAX_PLIES = 110;
const OPENING_SEEDS = [
  ['wG1', 'bS1 wG1-', 'wA1 \\wG1', 'bQ bS1-'],
  ['wS1', 'bG1 wS1-', 'wQ /wS1', 'bA1 bG1/'],
  ['wB1', 'bA1 wB1-', 'wQ -wB1', 'bQ bA1\\'],
  ['wA1', 'bG1 wA1-', 'wG1 \\wA1', 'bS1 bG1-'],
  ['wG1', 'bB1 wG1-', 'wQ /wG1', 'bQ bB1/'],
  ['wS1', 'bA1 wS1-', 'wB1 -wS1', 'bQ bA1-'],
  ['wA1', 'bS1 wA1-', 'wQ \\wA1', 'bB1 bS1\\'],
  ['wB1', 'bG1 wB1-', 'wA1 /wB1', 'bQ bG1-'],
  ['wG1', 'bG1 wG1-', 'wS1 -wG1', 'bA1 bG1/'],
  ['wA1', 'bB1 wA1-', 'wQ /wA1', 'bG1 bB1-']
];

function stateFromOpening(moves, rules) {
  const st = new E.HiveState(rules);
  for (const m of moves) {
    const mv = st.parseMoveUHP(m);
    if (!mv) throw Error('Bad opening move: ' + m);
    st.makeMove(mv, true);
  }
  return st;
}

function playMatch(highLv, lowLv, opening, highIsWhite, seedBase) {
  const st = stateFromOpening(opening, { expansion: 'base', tournament: true });
  const latencies = { [highLv]: [], [lowLv]: [] };
  let step = 0;
  while (!st.outcome && st.ply < MAX_PLIES) {
    const lv = (st.turn === 'w') === highIsWhite ? highLv : lowLv;
    const t0 = performance.now();
    const mv = AI.chooseMove(st, lv, { seed: seedBase + step * 97 + lv * 13 });
    const dt = performance.now() - t0;
    latencies[lv].push(dt);
    st.makeMove(mv, true);
    step++;
  }
  let res = 0.5;
  if (st.outcome && st.outcome.winner !== 'draw') {
    res = ((st.outcome.winner === 'w') === highIsWhite) ? 1 : 0;
  } else {
    // Adjudicate unfinished long games by Queen surround differential + static eval
    const wSur = st.queenSurroundedCount('w');
    const bSur = st.queenSurroundedCount('b');
    const diff = (bSur - wSur) * (highIsWhite ? 1 : -1);
    if (diff >= 2) res = 1;
    else if (diff <= -2) res = 0;
    else {
      const ev = AI.evaluate(st) * (st.turn === 'w' ? 1 : -1) * (highIsWhite ? 1 : -1);
      if (ev >= 220) res = 1;
      else if (ev <= -220) res = 0;
    }
  }
  return { res, latencies };
}

function p95(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

// 1. Tactical 1-move kill & 1-move defense test suite for L3-L6
function testTacticalGuards() {
  // Position A: White has 1-move Queen kill (Black Queen at (1,0) surrounded on 5 sides, White Ant at (-1,0) free to fill (2,-1))
  const killCode = 'HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@1,0;wG1@1,-1;bS1@2,0;wS1@1,1;bG1@0,1;wA1@-1,0';
  const killState = E.HiveState.fromPositionCode(killCode);
  // Verify 5 neighbors around bQ(1,0): (0,0) wQ, (1,-1) wG1, (2,0) bS1, (1,1) wS1, (0,1) bG1. Missing: (2,-1)!
  if (killState.queenSurroundedCount('b') !== 5) throw Error('Kill puzzle setup wrong: ' + killState.queenSurroundedCount('b'));

  // Position B: White Queen at (0,0) has 5 neighbors, missing (-1,0). Black has free bA1 at (2,0) ready to kill!
  // White must move wQ out or block/win. Wait: if wQ is at (0,0) surrounded by 5 pieces, wQ is gate-locked!
  // Let's make wG1 at (0,1) free to jump away from wQ so wQ drops to 4 neighbors!
  const defCode = 'HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@2,0;wG1@0,1;bS1@1,-1;wS1@1,0;bG1@0,-1;bA1@2,-1;wB1@-1,1';
  const defState = E.HiveState.fromPositionCode(defCode);
  if (defState.queenSurroundedCount('w') !== 5) throw Error('Def puzzle setup wrong: ' + defState.queenSurroundedCount('w'));

  let failures = 0;
  for (const lv of [3, 4, 5, 6]) {
    const km = AI.chooseMove(killState, lv, { seed: 42 + lv });
    const kTest = killState.clone();
    kTest.makeMove(km, false);
    if (!kTest.outcome || kTest.outcome.winner !== 'w') {
      console.error(`FAIL L${lv} missed 1-move kill!`);
      failures++;
    }

    const dm = AI.chooseMove(defState, lv, { seed: 99 + lv });
    if (AI.allowsOpponentWin(defState.clone(), dm)) {
      console.error(`FAIL L${lv} missed 1-move defense!`);
      failures++;
    }
  }
  return failures;
}

// 2. Determinism check for L4-L6 (5 repeated runs on 3 positions)
function testDeterminism() {
  const positions = [
    stateFromOpening(OPENING_SEEDS[0], { expansion: 'base', tournament: true }),
    stateFromOpening(OPENING_SEEDS[2], { expansion: 'base', tournament: true }),
    stateFromOpening(OPENING_SEEDS[4], { expansion: 'plm', tournament: true })
  ];
  let failures = 0;
  for (const lv of [4, 5, 6]) {
    for (let p = 0; p < positions.length; p++) {
      const ref = positions[p].formatMoveUHP(AI.chooseMove(positions[p], lv));
      for (let r = 0; r < 4; r++) {
        const cur = positions[p].formatMoveUHP(AI.chooseMove(positions[p], lv));
        if (cur !== ref) {
          console.error(`FAIL L${lv} non-deterministic on pos ${p}: ${ref} vs ${cur}`);
          failures++;
        }
      }
    }
  }
  return failures;
}

console.log('=== Hive L1-L6 Calibration ===');
const tacFail = testTacticalGuards();
const detFail = testDeterminism();
console.log(`Tactical 1-ply guard failures (L3-L6): ${tacFail}`);
console.log(`Determinism failures (L4-L6): ${detFail}`);

const allLat = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
let pairFailures = 0;

for (const [hi, lo] of [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]]) {
  let score = 0;
  const total = OPENING_SEEDS.length * 2; // swapped colors
  for (let i = 0; i < OPENING_SEEDS.length; i++) {
    for (const hiWhite of [true, false]) {
      const { res, latencies } = playMatch(hi, lo, OPENING_SEEDS[i], hiWhite, 1000 + i * 31 + (hiWhite ? 7 : 0));
      score += res;
      allLat[hi].push(...latencies[hi]);
      allLat[lo].push(...latencies[lo]);
    }
  }
  const pct = (score / total) * 100;
  const ok = pct >= 65 && pct <= 92;
  if (!ok) pairFailures++;
  console.log(`L${hi} vs L${lo}: ${score.toFixed(1)}/${total} (${pct.toFixed(1)}%) [${ok ? 'PASS' : 'OUT-OF-RANGE'}]`);
}

let latFailures = 0;
for (let lv = 1; lv <= 6; lv++) {
  const p = p95(allLat[lv]);
  const cap = lv === 6 ? 1000 : 400;
  const ok = p <= cap;
  if (!ok) latFailures++;
  console.log(`L${lv} P95 latency: ${p.toFixed(1)}ms (limit ${cap}ms) [${ok ? 'PASS' : 'SLOW'}]`);
}

const totalFail = tacFail + detFail + pairFailures + latFailures;
console.log(totalFail === 0 ? 'ALL CALIBRATION GATES PASSED!' : `CALIBRATION HAD ${totalFail} FAILURE(S)`);
process.exit(totalFail === 0 ? 0 : 1);
