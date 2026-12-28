// Stage 5 QA: P2P Fault Injection & Protocol Adversarial Test.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../engine.js');
const PvP = require('../pvp.js');

// 1. Rules normalization & AI assist gating
{
  const rOff = PvP.normalizeRules({ undo: 'none', assist: 'off' });
  assert.equal(rOff.undo, 'none');
  assert.equal(PvP.canUseAssist(rOff, 'w'), false);
  assert.equal(PvP.canUseAssist(rOff, 'b'), false);

  const rWhite = PvP.normalizeRules({ undo: 'consent', assist: 'white' });
  assert.equal(PvP.canUseAssist(rWhite, 'w'), true);
  assert.equal(PvP.canUseAssist(rWhite, 'b'), false);

  const rBlack = PvP.normalizeRules({ undo: 'consent', assist: 'black' });
  assert.equal(PvP.canUseAssist(rBlack, 'w'), false);
  assert.equal(PvP.canUseAssist(rBlack, 'b'), true);

  const rBoth = PvP.normalizeRules({ undo: 'consent', assist: 'both' });
  assert.equal(PvP.canUseAssist(rBoth, 'w'), true);
  assert.equal(PvP.canUseAssist(rBoth, 'b'), true);

  // Tampered / malformed rules safely fall back
  const rBad = PvP.normalizeRules({ undo: 'hack', assist: 'inject', assistCap: 99 });
  assert.equal(rBad.undo, 'consent');
  assert.equal(rBad.assist, 'off');
  assert.equal(rBad.assistCap, 6);
}

// 2. Room code sanitization & invalid code rejection
{
  assert.equal(PvP.sanitizeRoomCode('ab-48 29!'), '4829');
  let errCode = null;
  PvP.createRoom('hive', '12', { onStatus: (st, reason) => { if (st === 'error') errCode = reason; } });
  assert.equal(errCode, 'invalidCode');
}

// 3. Adversarial packet simulation: duplicate ply, out-of-order ply, illegal move, stale game replay
{
  const st = new E.HiveState({ expansion: 'base', tournament: true });
  let ply = 0;
  function receivePacket(msg) {
    if (!msg || msg.type !== 'move') return false;
    if (typeof msg.ply !== 'number' || msg.ply !== ply + 1) return false;
    const mv = st.parseMoveUHP(msg.uhp);
    if (!mv) return false;
    st.makeMove(mv, true);
    ply++;
    return true;
  }

  // Valid ply 1
  assert.equal(receivePacket({ type: 'move', ply: 1, uhp: 'wG1' }), true);
  // Duplicate ply 1 -> rejected
  assert.equal(receivePacket({ type: 'move', ply: 1, uhp: 'wG1' }), false);
  // Out-of-order ply 3 -> rejected
  assert.equal(receivePacket({ type: 'move', ply: 3, uhp: 'wA1 \\wG1' }), false);
  // Illegal Tournament Queen on turn 1 (ply 2) -> rejected
  assert.equal(receivePacket({ type: 'move', ply: 2, uhp: 'bQ wG1-' }), false);
  // Illegal PLM piece in Base game -> rejected
  assert.equal(receivePacket({ type: 'move', ply: 2, uhp: 'bP wG1-' }), false);
  // Valid ply 2
  assert.equal(receivePacket({ type: 'move', ply: 2, uhp: 'bS1 wG1-' }), true);
  // Stale replay of ply 1 -> rejected
  assert.equal(receivePacket({ type: 'move', ply: 1, uhp: 'wS1' }), false);
  assert.equal(ply, 2);
}

console.log('[PASS] Stage 5 P2P Fault Injection & Protocol Adversarial Test: 100% passed');
