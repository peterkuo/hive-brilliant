// Stage 4 QA: Isolated 12-Mutant Targeted Mutation Testing (100% KILLED required).
// Never modifies production files; runs each mutant in an isolated temporary directory.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const engineSrc = readFileSync('engine.js', 'utf8').replaceAll('\r\n', '\n');

const MUTANTS = [
  {
    id: 'M01-tarjan-art-disabled',
    target: 'if (_low[u] >= _disc[p] && _parent[p] !== -1) {',
    replace: 'if (false && _low[u] >= _disc[p] && _parent[p] !== -1) {'
  },
  {
    id: 'M02-ground-slide-gate',
    target: 'return o1 !== o2; // Freedom to move + constant contact',
    replace: 'return o1 || o2; // MUTANT: ignores gate block'
  },
  {
    id: 'M03-beetle-height-gate',
    target: 'if (h1 > hMove && h2 > hMove) return false; // Blocked by tall gate',
    replace: 'if (false && h1 > hMove && h2 > hMove) return false;'
  },
  {
    id: 'M04-turn4-must-queen',
    target: 'const mustPlaceQueen = !queenPlaced && sideTurns >= 3;',
    replace: 'const mustPlaceQueen = false;'
  },
  {
    id: 'M05-tournament-no-q1',
    target: 'const forbidQueen = this.rules.tournament && sideTurns === 0;',
    replace: 'const forbidQueen = false;'
  },
  {
    id: 'M06-grasshopper-single-step',
    target: 'while (this.cellHeight[cur] > 0) cur += step;',
    replace: 'if (this.cellHeight[cur] > 0) cur += step;'
  },
  {
    id: 'M07-spider-allow-revisit',
    target: 'if (p3 === from || p3 === p1) continue;',
    replace: 'if (p3 === from) continue;'
  },
  {
    id: 'M08-double-surround-draw',
    target: "if (wSur && bSur) {\n        this.outcome = { winner: 'draw', reason: 'both_surrounded' };",
    replace: "if (false && wSur && bSur) {\n        this.outcome = { winner: 'draw', reason: 'both_surrounded' };"
  },
  {
    id: 'M09-pillbug-stun-ignored',
    target: 'if (topId === this.lastMovedPiece) continue; // Stunned',
    replace: 'if (false && topId === this.lastMovedPiece) continue;'
  },
  {
    id: 'M10-pillbug-warp-stacked',
    target: 'if (this.cellHeight[fromCell] !== 1) continue; // Cannot warp stacked pieces',
    replace: 'if (this.cellHeight[fromCell] === 0) continue;'
  },
  {
    id: 'M11-mosquito-elevated-beetle',
    target: 'if (this.pieceLevel[pieceId] > 0) {',
    replace: 'if (false && this.pieceLevel[pieceId] > 0) {'
  },
  {
    id: 'M12-ladybug-empty-step3',
    target: 'if (p3 === from || this.cellHeight[p3] > 0) continue;',
    replace: 'if (p3 === from) continue;'
  }
];

const testHarness = `
const assert = require('node:assert/strict');
const E = require('./engine.js');

// 1. Tarjan articulation point (non-root bridge): bG1(-2,0) - wG1(-1,0) - wQ(0,0) - bQ(1,0)
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base|T|w|3,3|-|bG1@-2,0;wG1@-1,0;wQ@0,0;bQ@1,0');
  const qMoves = s.generateMoves().filter(m => m.pieceId === E.WHITE_QUEEN);
  assert.equal(qMoves.length, 0, 'Non-root articulation Queen must not move');
}
// 2. Ground slide gate (non-articulation ring): wQ(0,0) trying to slide to (1,0) blocked by (1,-1) and (0,1), connected via (2,-1)-(2,0)-(1,1)
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@1,-1;wG1@0,1;bG1@2,-1;bA1@2,0;bS1@1,1');
  const bad = s.generateMoves().find(m => m.pieceId === E.WHITE_QUEEN && m.to === E.pack(1, 0));
  assert.equal(bad, undefined, 'Gate-blocked slide must be illegal');
}
// 3. Beetle tall gate: Beetle at (0,0) lv0 trying to climb onto (1,0) lv1 blocked by height-2 stacks at (1,-1) & (0,1)
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base|T|w|4,4|-|wB1@0,0;bQ@1,0;wQ+wB2@1,-1;bG1+bB1@0,1');
  const bad = s.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wB1.id && m.to === E.pack(1, 0));
  assert.equal(bad, undefined, 'Tall gate must block Beetle climb');
}
// 4. Turn 4 must place Queen
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base|T|w|3,3|-|wG1@0,0;bQ@1,0;wS1@-1,0;wB1@-2,0');
  const nonQ = s.generateMoves().filter(m => m.pieceId !== E.WHITE_QUEEN);
  assert.equal(nonQ.length, 0, 'Turn 4 must only allow Queen placement');
}
// 5. Tournament rule no Q on Turn 1
{
  const s = new E.HiveState({ expansion: 'base', tournament: true });
  const qMove = s.generateMoves().find(m => m.pieceId === E.WHITE_QUEEN);
  assert.equal(qMove, undefined, 'Tournament rule forbids Q on turn 1');
}
// 6. Grasshopper multi-hop over 2 pieces
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base|T|w|3,3|-|wG1@-1,0;wQ@0,0;bQ@1,0');
  const hop = s.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wG1.id && m.to === E.pack(2, 0));
  assert.ok(hop, 'Grasshopper must jump over 2 pieces to (2,0)');
}
// 7. Spider cannot backtrack (3-step exact, no revisit)
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base|T|w|3,3|-|wS1@-1,0;wQ@0,0;bQ@1,0');
  // 1-step neighbor of (-1,0) along (0,0) is (0,-1); Spider must NOT land on (0,-1) by backtracking!
  const back = s.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wS1.id && m.to === E.pack(0, -1));
  assert.equal(back, undefined, 'Spider must not backtrack to 1-step hex');
}
// 8. Double-surround draw
{
  const dbl = E.HiveState.fromPositionCode('HIVE1|Base|T|w|6,6|-|wQ@0,0;bQ@1,0;wS1@0,-1;bS1@-1,0;wG1@-1,1;bG1@0,1;wB1@1,1;bB1@2,0;wA1@2,-1;wG2@-2,2');
  const jm = dbl.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wG2.id && m.to === E.pack(1, -1));
  dbl.makeMove(jm, true);
  assert.equal(dbl.outcome?.winner, 'draw', 'Simultaneous surround must be draw');
}
// 9. Pillbug stun prevents moving lastMovedPiece
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base+MLP|T|w|4,4|wA1|wQ@0,0;bQ@1,0;wA1@-1,0');
  const antMoves = s.generateMoves().filter(m => m.pieceId === E.PIECE_BY_NAME.wA1.id);
  assert.equal(antMoves.length, 0, 'Stunned piece must not move');
}
// 10. Pillbug cannot warp stacked piece
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base+MLP|T|w|4,4|-|wQ@0,0;wP@-1,0;bQ+bB1@-2,0');
  const badWarp = s.generateMoves().find(m => m.warpBy !== undefined && m.from === E.pack(-2, 0));
  assert.equal(badWarp, undefined, 'Pillbug must not warp stacked piece');
}
// 11. Elevated Mosquito moves only as Beetle (cannot jump as Grasshopper)
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base+MLP|T|w|4,4|-|wQ+wM@0,0;bG1@1,0;bQ@2,0');
  const badHop = s.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wM.id && m.to === E.pack(3, 0));
  assert.equal(badHop, undefined, 'Elevated Mosquito must move only as Beetle');
}
// 12. Ladybug step 3 must land on empty hex
{
  const s = E.HiveState.fromPositionCode('HIVE1|Base+MLP|T|w|4,4|-|wL@-1,0;wQ@0,0;bQ@1,0;bG1@2,0');
  const badStack = s.generateMoves().find(m => m.pieceId === E.PIECE_BY_NAME.wL.id && s.cellHeight[m.to] > 0);
  assert.equal(badStack, undefined, 'Ladybug must land on empty ground hex');
}
`;

const workDir = mkdtempSync(join(tmpdir(), 'hive-mut-'));
let killed = 0;
try {
  // First confirm baseline passes
  writeFileSync(join(workDir, 'engine.js'), engineSrc);
  writeFileSync(join(workDir, 'harness.js'), testHarness);
  execFileSync(process.execPath, ['harness.js'], { cwd: workDir, stdio: 'pipe' });

  for (const m of MUTANTS) {
    if (!engineSrc.includes(m.target)) {
      throw Error('Mutant target not found: ' + m.id);
    }
    const mutated = engineSrc.replace(m.target, m.replace);
    writeFileSync(join(workDir, 'engine.js'), mutated);
    let survived = false;
    try {
      execFileSync(process.execPath, ['harness.js'], { cwd: workDir, stdio: 'pipe' });
      survived = true;
    } catch {
      killed++;
    }
    console.log(`  [${survived ? 'SURVIVED' : 'KILLED'}] ${m.id}`);
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

console.log(`Mutation summary: ${killed}/${MUTANTS.length} KILLED (${Math.round((killed / MUTANTS.length) * 100)}%)`);
if (killed !== MUTANTS.length) process.exit(1);
