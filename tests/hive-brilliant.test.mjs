import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');

const HiveEngine = require(path.join(ROOT, 'engine.js'));
global.HiveEngine = HiveEngine;
const HiveBrilliant = require(path.join(ROOT, 'brilliant.js'));
global.HiveBrilliant = HiveBrilliant;
const HiveAI = require(path.join(ROOT, 'ai.js'));
const HiveClassics = require(path.join(ROOT, 'classics.js'));

test('zero residual parent slug in identity, config, analytics, and downloads', () => {
  const checks = [
    ['site.js', /\/hive\/(?!-brilliant)|&t=hive(?![-\w])/g],
    ['versions.js', /'hive-'/g],
    ['config.js', /'hive'|\/hive\/(?!-brilliant)|\/hive(?=['"`])/g],
    ['sitemap.xml', /\/hive\/(?!-brilliant)/g],
    ['index.html', /\/hive\/(?!-brilliant)|download="hive\.html"/g],
    ['app.js', /createRoom\('hive'|joinRoom\('hive'/g],
    ['tools/history.mjs', /'hive-'|archive:hive:/g],
    ['tools/directory-names.mjs', /project = 'hive'/g]
  ];
  for (const [rel, rx] of checks) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const bad = content.match(rx) || [];
    assert.equal(bad.length, 0, `${rel} has residual parent slug: ${bad.join(', ')}`);
  }
});

test('curated BRILLIANT_SETUPS are all valid, connected, and non-finished', () => {
  assert.ok(Array.isArray(HiveBrilliant.BRILLIANT_SETUPS));
  assert.ok(HiveBrilliant.BRILLIANT_SETUPS.length >= 6);
  for (const preset of HiveBrilliant.BRILLIANT_SETUPS) {
    const st = HiveBrilliant.buildSetupState(HiveEngine, preset);
    assert.ok(st, `Preset ${preset.id} failed to decode`);
    assert.equal(st.outcome, null, `Preset ${preset.id} should not already be finished`);
    const v = st.validateSetup();
    assert.equal(v.ok, true, `Preset ${preset.id} failed One Hive validation`);
  }
});

test('Beetle Crown Drop-Mate preset detects beetle_drop_mate_brilliant', () => {
  const preset = HiveBrilliant.BRILLIANT_SETUPS.find(p => p.id === 'setup-beetle-crown-drop');
  assert.ok(preset);
  const st = HiveBrilliant.buildSetupState(HiveEngine, preset);
  const ev = HiveAI.evaluatePosition(st, { profile: 'fast', brilliantMode: 'active', ghostPlies: 4 });
  assert.equal(ev.hasBrilliant, true, 'Expected a brilliant move on Beetle Drop-Mate');
  const top = ev.suggestions[0];
  assert.equal(top.brilliant.isBrilliant, true);
  assert.equal(top.brilliant.tag, 'beetle_drop_mate_brilliant');
});

test('PLM Pillbug Queen Rescue preset detects brilliant rescue with multi-ply ghostPath', () => {
  const preset = HiveBrilliant.BRILLIANT_SETUPS.find(p => p.id === 'setup-pillbug-queen-rescue');
  assert.ok(preset);
  const st = HiveBrilliant.buildSetupState(HiveEngine, preset);
  const ev = HiveAI.evaluatePosition(st, { profile: 'fast', brilliantMode: 'active', ghostPlies: 4 });
  assert.equal(ev.hasBrilliant, true, 'Expected a brilliant move on Pillbug Queen Rescue');
  assert.ok(
    Array.isArray(ev.suggestions[0].brilliant.ghostPath) && ev.suggestions[0].brilliant.ghostPath.length >= 2,
    'Expected multi-ply ghostPath on non-terminal Pillbug rescue'
  );
});

test('AI styles (normal, magician, sparring) all return legal moves', () => {
  const preset = HiveBrilliant.BRILLIANT_SETUPS.find(p => p.id === 'setup-beetle-climb-crown');
  const st = HiveBrilliant.buildSetupState(HiveEngine, preset);
  for (const aiStyle of ['normal', 'magician', 'sparring']) {
    const mv = HiveAI.chooseMove(st, 4, { aiStyle });
    assert.ok(mv, `AI style ${aiStyle} returned null`);
    const legal = st.generateMoves();
    const ok = legal.some(m => m.type === mv.type && m.pieceId === mv.pieceId && m.to === mv.to);
    assert.equal(ok, true, `AI style ${aiStyle} must return a legal move`);
  }
});

test('Classics library includes brilliant category and brilliantPlies', () => {
  assert.ok(HiveClassics.CATEGORIES.some(c => c.id === 'brilliant'));
  const brGames = HiveClassics.GAMES.filter(g => Array.isArray(g.brilliantPlies) && g.brilliantPlies.length > 0);
  assert.ok(brGames.length >= 5, 'Expected at least 5 studies with brilliantPlies');
});
