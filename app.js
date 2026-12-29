'use strict';

// Hive main UI controller:
// Unbounded SVG hex board with auto-fit pan/zoom, crisp insect glyphs,
// 6-level AI with opponent-adjusted evaluation, Study Mode, Endgame Setup,
// UHP / HIVE1 import-export, QR sharing, and WebRTC P2P + 8-spectator rooms.
(() => {
  const E = HiveEngine;
  const B = typeof HiveBrilliant !== 'undefined' ? HiveBrilliant : window.HiveBrilliant;
  const AI = HiveAI;
  const Classics = HiveClassics;
  const CFG = typeof HiveConfig !== 'undefined' ? HiveConfig : { id: 'hive-brilliant', publicUrl: 'https://peterkuo.github.io/hive-brilliant/', downloadPrefix: 'hive-brilliant', defaultLevel: 4 };
  const STORAGE_KEY = 'taione_hive_brilliant_v1';
  const LANG_KEY = 'taione_hive_brilliant_lang';
  const SCHEMA_VERSION = 1;
  const GHOST_NUMS = ['①', '②', '③', '④', '⑤', '⑥'];

  // R163: Eye-care background + functional chrome palettes (preset + custom luminance-adaptive hex)
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', btn: '#e7e2d5', active: '#dcd5c4', ink: '#2c2a26', muted: '#5f584e', line: '#d6cfc0', accent: '#38574a', accentInk: '#ffffff', danger: '#b52b27', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', btn: '#d5cebe', active: '#c8c0ae', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentInk: '#ffffff', danger: '#a82622', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', btn: '#c8d6c9', active: '#bacab9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentInk: '#ffffff', danger: '#a42622', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', btn: '#c8d2dc', active: '#b9c5d1', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentInk: '#ffffff', danger: '#a42622', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', btn: '#3a332b', active: '#473e34', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentInk: '#141c17', danger: '#ff8c82', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', btn: '#2a312e', active: '#353e3a', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentInk: '#111814', danger: '#ff8c82', dark: true }
  };

  function hexToRgb(hex) {
    const clean = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!clean) return null;
    const n = parseInt(clean[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const clamp = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + clamp(r) + clamp(g) + clamp(b);
  }
  function relLum([r, g, b]) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    const sh = d => rgbToHex(rgb[0] + d, rgb[1] + d, rgb[2] + d);
    return {
      bg: rgbToHex(...rgb),
      surface: sh(dark ? 14 : 11),
      btn: sh(dark ? 26 : -14),
      active: sh(dark ? 38 : -26),
      line: sh(dark ? 44 : -32),
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      accent: dark ? '#7cb396' : '#2f5242',
      accentInk: dark ? '#101814' : '#ffffff',
      danger: dark ? '#ff8c82' : '#a82622',
      dark
    };
  }
  function applyBgTheme(themeKey, customHex) {
    const p = themeKey === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[themeKey] || BG_PRESETS.warm);
    const root = document.documentElement.style;
    root.setProperty('--bg', p.bg);
    root.setProperty('--surface', p.surface);
    root.setProperty('--btn', p.btn);
    root.setProperty('--btn-active', p.active);
    root.setProperty('--ink', p.ink);
    root.setProperty('--muted', p.muted);
    root.setProperty('--line', p.line);
    root.setProperty('--accent', p.accent);
    root.setProperty('--accent-ink', p.accentInk);
    root.setProperty('--danger', p.danger);
    root.setProperty('--danger-bg', p.dark ? '#4c2623' : '#f8e5e4');
    root.setProperty('--danger-border', p.dark ? '#7a3d38' : '#e2b5b2');
    root.setProperty('--badge-bg', p.dark ? '#23382c' : '#e2ebe6');
    root.setProperty('--warn-bg', p.dark ? '#3d301d' : '#fff3d6');
    root.setProperty('--warn-border', p.dark ? '#695232' : '#e2c57e');
    root.setProperty('--warn-fg', p.dark ? '#f2cf95' : '#6b4e0e');
    root.setProperty('--pvp-banner-bg', p.dark ? '#23382c' : '#eef5f1');
    root.setProperty('--pvp-banner-border', p.dark ? '#4f7a62' : '#b8d0c4');
    root.setProperty('--board-bg', p.dark ? '#2c302e' : '#efeae0');
    root.setProperty('--pill-bg', p.dark ? 'rgba(32, 37, 35, 0.92)' : 'rgba(251, 249, 243, 0.94)');
    root.setProperty('--input-bg', p.dark ? '#1c201e' : '#ffffff');
    root.setProperty('--error-bg', p.dark ? '#33201e' : '#fff6f5');
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.setAttribute('aria-checked', sw.dataset.bgTheme === themeKey ? 'true' : 'false');
    }
    const picker = document.getElementById('bgColorPicker');
    if (picker) {
      picker.value = themeKey === 'custom' && /^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : p.bg;
    }
  }

  const HEX_R = 30;
  const SQRT3 = Math.sqrt(3);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Piece accent colors and short symbols
  const PIECE_COLOR = {
    Q: '#d49b2a',
    B: '#7a4b94',
    G: '#3d7a4a',
    S: '#8c532c',
    A: '#2b6cb0',
    M: '#606c76',
    L: '#c0392b',
    P: '#218c8d'
  };

  // State
  let lang = 'en';
  let mode = 'solo'; // 'solo' | 'local' | 'online' | 'spectate' | 'study' | 'setup'
  let rules = E.defaultRules({ expansion: 'base', tournament: true });
  let level = CFG.defaultLevel || 3;
  let humanSide = 'w';
  let soundOn = true;
  let evalOn = false;
  let evalProfile = 'fast';
  let aiStyle = 'magician'; // 'normal' | 'magician' | 'sparring'
  let brilliantMode = 'active'; // 'off' | 'prefer' | 'active' | 'romantic'
  let ghostPlies = 4; // 0 | 2 | 4
  let sparringAlert = false;
  let sparringLanded = false;
  let sparringHintStage = 0;
  let lastSparringAlertPly = -1;
  let lastEval = null;
  let bgTheme = 'warm';
  let bgCustom = '#f4f1e8';

  // Game timeline (supports undo/forward/branching and clicking historical plies)
  let baseState = new E.HiveState(rules);
  let moveHistory = []; // [{ move, uhp }]
  let viewPly = 0; // 0..moveHistory.length
  let state = new E.HiveState(rules);

  // Interactive selection
  let selectedHandId = -1; // pieceId from hand
  let selectedBoardCell = -1; // packed idx on board
  let legalMovesCache = [];
  let aiTimer = null;
  let aiThinking = false;

  // Board camera (auto-fit + manual pan/zoom)
  let cam = { cx: 0, cy: 0, zoom: 1, manual: false };
  let dragState = null;

  // Study mode state
  let studyGame = null;
  let studyStartState = null;
  let studyUhpMoves = [];
  let studyPly = 0;
  let studyGuess = false;
  let studyEvalPausedByGuess = false;
  let studyPlayTimer = null;
  let studyCat = 'all';
  let returnToStudy = null;

  // Endgame setup state
  let setupState = null;
  let setupSelectedId = -1;

  // P2P / Local 2P state
  let pvpSession = null;
  let pvpRole = null; // 'host' | 'guest' | 'spectator'
  let pvpRoomCode = '';
  let pvpMySide = 'w';
  let pvpRules = BoardPvP.defaultRules();
  let pvpPendingProposal = null;
  let pvpSpectatorCount = 0;
  let pvpConnected = false;
  let pvpConnState = 'idle'; // 'idle' | 'signaling' | 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'error'
  let pvpLastError = '';

  // DOM helper
  const $ = id => document.getElementById(id);

  function t(key, vars) {
    const pack = (typeof messages !== 'undefined' && (messages[lang] || messages.en)) || {};
    let s = pack[key] || (typeof messages !== 'undefined' && messages.en && messages.en[key]) || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', String(v));
    }
    return s;
  }

  function showToast(msg, anchorEl) {
    const toast = $('appToast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('is-visible');
    try {
      if (toast.matches(':popover-open')) toast.hidePopover();
      toast.showPopover();
    } catch {
      toast.hidden = false;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = vw / 2 - toast.offsetWidth / 2;
    let top = vh - 68;
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      const r = anchorEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        left = Math.max(10, Math.min(vw - toast.offsetWidth - 10, r.left + r.width / 2 - toast.offsetWidth / 2));
        top = r.bottom + 8;
        if (top + toast.offsetHeight > vh - 10) top = Math.max(10, r.top - toast.offsetHeight - 8);
      }
    }
    toast.style.left = Math.round(left) + 'px';
    toast.style.top = Math.round(top) + 'px';
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    clearTimeout(toast._fadeTimer);
    clearTimeout(toast._timer);
    toast._fadeTimer = setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 1600);
    toast._timer = setTimeout(() => {
      try { toast.hidePopover(); } catch { toast.hidden = true; }
    }, 1820);
  }

  async function copyText(text, okMsg, anchorEl) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(okMsg || t('copiedUrl'), anchorEl);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      ta.remove();
      if (copied) {
        showToast(okMsg || t('copiedUrl'), anchorEl);
        return true;
      }
    } catch {}
    const row = $('copyFallbackRow');
    if (row) {
      $('copyFallbackLabel').textContent = t('copyFallback');
      const inp = $('copyFallbackInput');
      inp.value = text;
      row.hidden = false;
      inp.focus();
      inp.select();
    }
    showToast(t('copyFallbackShown') || okMsg || t('copiedUrl'), anchorEl);
    return false;
  }

  function getCleanShareUrl() {
    if (window.location.origin && /^https?:\/\//.test(window.location.origin)) {
      return window.location.origin + window.location.pathname;
    }
    return CFG.publicUrl;
  }

  async function shareCurrentApp(anchorEl, isResult) {
    const shareUrl = getCleanShareUrl();
    let text = t('shareAppText');
    if (isResult && state.outcome) {
      if (state.outcome.winner === 'draw') {
        text = t('shareResultDraw', { n: viewPly });
      } else if (mode === 'solo' && state.outcome.winner === humanSide) {
        text = t('shareResultWin', { n: viewPly, level: t('level' + level) });
      } else {
        const winSide = state.outcome.winner === 'w' ? t('sideWhite') : t('sideBlack');
        text = t('winQueen', { side: winSide });
      }
    }
    const shareData = {
      title: t('appTitle'),
      text,
      url: shareUrl
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyText(shareUrl, t('copiedUrl'), anchorEl);
  }

  function showErrorEscape() {
    const bar = $('errorEscapeBar');
    if (!bar) return;
    const textEl = $('errorEscapeText');
    if (textEl) textEl.textContent = t('errGuardMsg');
    bar.hidden = false;
  }

  // Subtle Web Audio wood/tile click sound (never silent keep-alive)
  let audioCtx = null;
  function playClick(high) {
    if (!soundOn || typeof AudioContext === 'undefined') return;
    try {
      if (!audioCtx) audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(high ? 520 : 340, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, audioCtx.currentTime + 0.055);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.065);
    } catch {}
  }
  window.addEventListener('pagehide', () => {
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
    }
  });

  // Coordinate conversions (pointy-top hex)
  function axialToPixel(q, r) {
    return {
      x: HEX_R * SQRT3 * (q + r / 2),
      y: HEX_R * 1.5 * r
    };
  }

  function hexPoints(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 180) * (60 * i - 30);
      pts.push((cx + r * Math.cos(ang)).toFixed(2) + ',' + (cy + r * Math.sin(ang)).toFixed(2));
    }
    return pts.join(' ');
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    }
    return el;
  }

  // Vector insect glyph inside hex tile
  function createInsectGlyph(type, strokeColor, fillColor) {
    const g = svgEl('g', { stroke: strokeColor, fill: 'none', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    if (type === 'Q') {
      // Crown + Bee stripes
      g.appendChild(svgEl('path', { d: 'M-9,-3 L-6,-10 L0,-5 L6,-10 L9,-3 Z', fill: fillColor }));
      g.appendChild(svgEl('ellipse', { cx: 0, cy: 5, rx: 8, ry: 6, fill: fillColor }));
      g.appendChild(svgEl('line', { x1: -6, y1: 3, x2: 6, y2: 3 }));
      g.appendChild(svgEl('line', { x1: -6, y1: 7, x2: 6, y2: 7 }));
    } else if (type === 'B') {
      // Beetle shell + horns
      g.appendChild(svgEl('ellipse', { cx: 0, cy: 2, rx: 8, ry: 10, fill: fillColor }));
      g.appendChild(svgEl('line', { x1: 0, y1: -8, x2: 0, y2: 12 }));
      g.appendChild(svgEl('path', { d: 'M-4,-8 L-7,-13 M4,-8 L7,-13' }));
    } else if (type === 'G') {
      // Grasshopper leap silhouette
      g.appendChild(svgEl('path', { d: 'M-10,4 Q0,-6 10,2', 'stroke-width': '2.4' }));
      g.appendChild(svgEl('path', { d: 'M-2,2 L-7,-8 L-11,6 M3,2 L9,-7 L11,7' }));
      g.appendChild(svgEl('circle', { cx: 9, cy: 0, r: 2.2, fill: fillColor }));
    } else if (type === 'S') {
      // Spider body + 8 legs
      g.appendChild(svgEl('circle', { cx: 0, cy: 3, r: 5.5, fill: fillColor }));
      g.appendChild(svgEl('circle', { cx: 0, cy: -5, r: 3.2, fill: fillColor }));
      g.appendChild(svgEl('path', { d: 'M-4,-3 L-11,-9 M-5,0 L-12,-2 M-5,3 L-12,6 M-4,6 L-10,12 M4,-3 L11,-9 M5,0 L12,-2 M5,3 L12,6 M4,6 L10,12' }));
    } else if (type === 'A') {
      // Soldier Ant 3-segment body + antennae
      g.appendChild(svgEl('circle', { cx: 0, cy: -8, r: 3.4, fill: fillColor }));
      g.appendChild(svgEl('circle', { cx: 0, cy: -1, r: 3.2, fill: fillColor }));
      g.appendChild(svgEl('ellipse', { cx: 0, cy: 7, rx: 4.5, ry: 5.2, fill: fillColor }));
      g.appendChild(svgEl('path', { d: 'M-2,-11 L-6,-15 M2,-11 L6,-15 M-3,-1 L-10,-4 M3,-1 L10,-4 M-3,2 L-10,6 M3,2 L10,6' }));
    } else if (type === 'M') {
      // Mosquito wings + proboscis
      g.appendChild(svgEl('line', { x1: 0, y1: -14, x2: 0, y2: 11, 'stroke-width': '2.2' }));
      g.appendChild(svgEl('ellipse', { cx: -6, cy: -1, rx: 5.5, ry: 3, transform: 'rotate(-25 -6 -1)', fill: fillColor }));
      g.appendChild(svgEl('ellipse', { cx: 6, cy: -1, rx: 5.5, ry: 3, transform: 'rotate(25 6 -1)', fill: fillColor }));
    } else if (type === 'L') {
      // Ladybug spotted dome
      g.appendChild(svgEl('circle', { cx: 0, cy: 2, r: 8.5, fill: fillColor }));
      g.appendChild(svgEl('path', { d: 'M-5,-5 Q0,-11 5,-5 Z', fill: strokeColor }));
      g.appendChild(svgEl('line', { x1: 0, y1: -6, x2: 0, y2: 10 }));
      g.appendChild(svgEl('circle', { cx: -3.5, cy: 1, r: 1.4, fill: strokeColor }));
      g.appendChild(svgEl('circle', { cx: 3.5, cy: 1, r: 1.4, fill: strokeColor }));
      g.appendChild(svgEl('circle', { cx: -3, cy: 6, r: 1.4, fill: strokeColor }));
      g.appendChild(svgEl('circle', { cx: 3, cy: 6, r: 1.4, fill: strokeColor }));
    } else if (type === 'P') {
      // Pillbug segmented oval
      g.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: 8.5, ry: 10.5, fill: fillColor }));
      g.appendChild(svgEl('line', { x1: -7.5, y1: -4, x2: 7.5, y2: -4 }));
      g.appendChild(svgEl('line', { x1: -8.2, y1: 0, x2: 8.2, y2: 0 }));
      g.appendChild(svgEl('line', { x1: -7.5, y1: 4, x2: 7.5, y2: 4 }));
    }
    return g;
  }

  // Rebuild `state` from `baseState` + `moveHistory[0..viewPly-1]`
  function rebuildStateAt(ply) {
    viewPly = Math.max(0, Math.min(moveHistory.length, ply));
    state = baseState.clone();
    for (let i = 0; i < viewPly; i++) {
      state.makeMove(moveHistory[i].move, true);
    }
    selectedHandId = -1;
    selectedBoardCell = -1;
    legalMovesCache = state.generateMoves();
    lastEval = null;
  }

  function currentActiveState() {
    if (mode === 'setup' && setupState) return setupState;
    return state;
  }

  // Auto-fit camera around occupied cells (+ 1 ring margin)
  function updateCameraAuto() {
    if (cam.manual) return;
    const st = currentActiveState();
    const cells = st.occupied;
    if (cells.length === 0) {
      cam.cx = 0; cam.cy = 0; cam.zoom = 1;
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < cells.length; i++) {
      const p = axialToPixel(E.unpackQ(cells[i]), E.unpackR(cells[i]));
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const includeEval = evalOn && lastEval && mode !== 'setup' && !(mode === 'study' && studyGuess);
    if (includeEval) {
      if (lastEval.bestMove && lastEval.bestMove.type !== 'pass' && lastEval.bestMove.to >= 0) {
        const bp = axialToPixel(E.unpackQ(lastEval.bestMove.to), E.unpackR(lastEval.bestMove.to));
        if (bp.x < minX) minX = bp.x;
        if (bp.x > maxX) maxX = bp.x;
        if (bp.y < minY) minY = bp.y;
        if (bp.y > maxY) maxY = bp.y;
      }
      const topSugg = (lastEval.suggestions && lastEval.suggestions[0]) || null;
      const gp = topSugg && topSugg.brilliant && Array.isArray(topSugg.brilliant.ghostPath)
        ? topSugg.brilliant.ghostPath
        : [];
      const limit = Math.min(gp.length, ghostPlies);
      for (let i = 0; i < limit; i++) {
        const gpP = axialToPixel(gp[i].toQ, gp[i].toR);
        if (gpP.x < minX) minX = gpP.x;
        if (gpP.x > maxX) maxX = gpP.x;
        if (gpP.y < minY) minY = gpP.y;
        if (gpP.y > maxY) maxY = gpP.y;
      }
      // Reserve clear vertical headroom for top .eval-bar-wrap + .eval-ghost-line pills
      minY -= HEX_R * 2.6;
    }
    cam.cx = (minX + maxX) / 2;
    cam.cy = (minY + maxY) / 2;
    const spanX = (maxX - minX) + HEX_R * (includeEval ? 5.2 : 6.5);
    const spanY = (maxY - minY) + HEX_R * (includeEval ? 5.4 : 6.0);
    const needZoom = Math.min(440 / spanX, 360 / spanY, 1.35);
    cam.zoom = Math.max(0.32, Math.min(1.35, needZoom));
  }

  function applyViewBox() {
    const svg = $('boardSvg');
    if (!svg) return;
    const w = 440 / cam.zoom;
    const h = 360 / cam.zoom;
    svg.setAttribute('viewBox', `${(cam.cx - w / 2).toFixed(1)} ${(cam.cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
  }

  function isHumanTurn() {
    if (mode === 'spectate' || mode === 'setup') return false;
    if (mode === 'study') return studyGuess;
    if (mode === 'local') return !state.outcome;
    if (mode === 'online') return pvpConnected && !state.outcome && state.turn === pvpMySide && viewPly === moveHistory.length;
    return !state.outcome && state.turn === humanSide && !aiThinking;
  }

  function canUseEval() {
    if (mode === 'online') return BoardPvP.canUseAssist(pvpRules, pvpMySide);
    if (mode === 'local') return BoardPvP.canUseAssist(pvpRules, state.turn);
    return true;
  }

  function computeTargetHexes() {
    const st = currentActiveState();
    const map = new Map(); // cellIdx -> move[]
    if (mode === 'setup') {
      if (setupSelectedId !== -1) {
        if (st.occupied.length === 0) {
          map.set(E.pack(0, 0), [{ type: 'setup-place', pieceId: setupSelectedId, to: E.pack(0, 0) }]);
        } else {
          // Allow placing adjacent to any occupied cell, OR stacking if Beetle/Mosquito
          const tType = E.PIECES[setupSelectedId].type;
          const seen = new Set();
          for (const c of st.occupied) {
            if (tType === 'B' || tType === 'M') {
              map.set(c, [{ type: 'setup-stack', pieceId: setupSelectedId, to: c }]);
            }
            for (let d = 0; d < 6; d++) {
              const nb = c + E.DIR_OFFSETS[d];
              if (st.cellHeight[nb] === 0 && !seen.has(nb)) {
                seen.add(nb);
                map.set(nb, [{ type: 'setup-place', pieceId: setupSelectedId, to: nb }]);
              }
            }
          }
        }
      }
      return map;
    }

    if (!isHumanTurn()) return map;
    for (const m of legalMovesCache) {
      if (selectedHandId !== -1 && m.type === 'place' && m.pieceId === selectedHandId) {
        if (!map.has(m.to)) map.set(m.to, []);
        map.get(m.to).push(m);
      } else if (selectedBoardCell !== -1 && m.type === 'move' && m.from === selectedBoardCell) {
        if (!map.has(m.to)) map.set(m.to, []);
        map.get(m.to).push(m);
      }
    }
    return map;
  }

  // Check if lifting the single ground piece at cellIdx would break the One Hive rule
  function isBreakingOneHive(st, cellIdx) {
    if (st.cellHeight[cellIdx] !== 1 || st.occupied.length <= 2) return false;
    let start = -1;
    for (let i = 0; i < st.occupied.length; i++) {
      if (st.occupied[i] !== cellIdx) { start = st.occupied[i]; break; }
    }
    if (start === -1) return false;
    const visited = new Set([start]);
    const queue = [start];
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      for (let d = 0; d < 6; d++) {
        const v = u + E.DIR_OFFSETS[d];
        if (v !== cellIdx && st.cellHeight[v] > 0 && !visited.has(v)) {
          visited.add(v);
          queue.push(v);
        }
      }
    }
    return visited.size < st.occupied.length - 1;
  }

  function getWarpableCellsForActor(actorId) {
    const cells = new Set();
    for (let i = 0; i < legalMovesCache.length; i++) {
      const m = legalMovesCache[i];
      if (m.type === 'move' && m.warpBy === actorId) cells.add(m.from);
    }
    return cells;
  }

  function createPieceDot(color) {
    const dot = document.createElement('span');
    dot.className = 'piece-dot ' + (color === 'w' ? 'w' : 'b');
    dot.setAttribute('aria-hidden', 'true');
    return dot;
  }

  // Render the entire SVG hex board
  function renderBoard() {
    const svg = $('boardSvg');
    if (!svg) return;
    const st = currentActiveState();
    updateCameraAuto();
    applyViewBox();

    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const targets = computeTargetHexes();
    const warpableCells = (mode !== 'setup' && isHumanTurn() && selectedBoardCell !== -1 && st.cellHeight[selectedBoardCell] > 0)
      ? getWarpableCellsForActor(st.cellTop[selectedBoardCell])
      : new Set();

    // 1. Subtle background grid hint when board is empty
    if (st.occupied.length === 0) {
      const origin = E.pack(0, 0);
      const p = axialToPixel(0, 0);
      const isTarget = targets.has(origin);
      const poly = svgEl('polygon', {
        points: hexPoints(p.x, p.y, HEX_R - 1),
        fill: isTarget ? 'rgba(56, 87, 74, 0.18)' : 'rgba(56, 87, 74, 0.06)',
        stroke: isTarget ? '#38574a' : '#bdb5a3',
        'stroke-width': isTarget ? '2.4' : '1.5',
        'stroke-dasharray': isTarget ? '5 3' : '4 4',
        style: 'cursor:pointer'
      });
      poly.addEventListener('click', () => onHexClick(origin, targets));
      svg.appendChild(poly);
    }

    // 2. Empty target hexes (valid placements / moves)
    for (const [cellIdx, mvList] of targets.entries()) {
      if (st.cellHeight[cellIdx] > 0) continue; // stacked target rendered on top of piece below
      const p = axialToPixel(E.unpackQ(cellIdx), E.unpackR(cellIdx));
      const isWarp = mvList[0] && mvList[0].warpBy !== undefined;
      const g = svgEl('g', { style: 'cursor:pointer' });
      g.appendChild(svgEl('polygon', {
        points: hexPoints(p.x, p.y, HEX_R - 1.5),
        fill: isWarp ? 'rgba(33, 140, 141, 0.22)' : 'rgba(56, 87, 74, 0.2)',
        stroke: isWarp ? '#218c8d' : '#38574a',
        'stroke-width': '2.2',
        'stroke-dasharray': '5 3'
      }));
      g.appendChild(svgEl('circle', {
        cx: p.x, cy: p.y, r: 5,
        fill: isWarp ? '#218c8d' : '#38574a',
        opacity: '0.8'
      }));
      g.addEventListener('click', e => { e.stopPropagation(); onHexClick(cellIdx, targets); });
      svg.appendChild(g);
    }

    // 3. Last move highlight
    const lastRec = (mode !== 'setup' && viewPly > 0) ? moveHistory[viewPly - 1] : null;
    const lastFrom = lastRec && lastRec.move ? lastRec.move.from : -1;
    const lastTo = lastRec && lastRec.move ? lastRec.move.to : -1;

    // 4. Occupied hexes
    for (let i = 0; i < st.occupied.length; i++) {
      const cellIdx = st.occupied[i];
      const topId = st.cellTop[cellIdx];
      const def = E.PIECES[topId];
      const h = st.cellHeight[cellIdx];
      const p = axialToPixel(E.unpackQ(cellIdx), E.unpackR(cellIdx));
      const isWhite = def.color === 'w';
      const isSelected = cellIdx === selectedBoardCell;
      const isTarget = targets.has(cellIdx);
      const isLast = cellIdx === lastTo;
      const accent = PIECE_COLOR[def.type] || '#38574a';

      const g = svgEl('g', {
        transform: `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
        style: 'cursor:pointer'
      });

      // Stacked layer depth shadow
      if (h > 1) {
        for (let lv = Math.min(h - 1, 3); lv >= 1; lv--) {
          g.appendChild(svgEl('polygon', {
            points: hexPoints(0, lv * 4, HEX_R - 1),
            fill: lv % 2 === 0 ? '#5c5850' : '#c9c0ae',
            stroke: '#4a463f',
            'stroke-width': '1'
          }));
        }
      }

      // Main tile body
      g.appendChild(svgEl('polygon', {
        points: hexPoints(0, 0, HEX_R - 1.2),
        fill: isWhite ? '#fffdf7' : '#2b2c2f',
        stroke: isSelected ? '#38574a' : (isTarget ? '#c0392b' : (isLast ? '#d49b2a' : (isWhite ? '#c3b8a2' : '#4a4c52'))),
        'stroke-width': (isSelected || isTarget || isLast) ? '3' : '1.6'
      }));

      // Colored inner ring
      g.appendChild(svgEl('polygon', {
        points: hexPoints(0, 0, HEX_R - 5.5),
        fill: 'none',
        stroke: accent,
        'stroke-width': '1.2',
        opacity: isWhite ? '0.55' : '0.75'
      }));

      // Insect glyph
      const glyph = createInsectGlyph(
        def.type,
        isWhite ? '#2c2a26' : '#f4f1e8',
        accent
      );
      g.appendChild(glyph);

      // Stack count badge (e.g. ×2) — WCAG AA contrast (#fff on #8f6106 = 5.41:1)
      if (h > 1) {
        g.appendChild(svgEl('circle', { cx: 14, cy: -13, r: 8.5, fill: '#8f6106', stroke: '#fff', 'stroke-width': '1.2' }));
        const txt = svgEl('text', {
          x: 14, y: -9.5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', fill: '#fff'
        });
        txt.textContent = '×' + h;
        g.appendChild(txt);
      }

      // Target climb ring
      if (isTarget) {
        g.appendChild(svgEl('polygon', {
          points: hexPoints(0, 0, HEX_R - 3),
          fill: 'rgba(192, 57, 43, 0.16)',
          stroke: '#c0392b',
          'stroke-width': '2',
          'stroke-dasharray': '4 3'
        }));
      } else if (warpableCells.has(cellIdx)) {
        g.appendChild(svgEl('polygon', {
          points: hexPoints(0, 0, HEX_R - 2.5),
          fill: 'rgba(33, 140, 141, 0.14)',
          stroke: '#218c8d',
          'stroke-width': '2.4',
          'stroke-dasharray': '4 3'
        }));
      }

      g.addEventListener('click', e => { e.stopPropagation(); onHexClick(cellIdx, targets); });
      svg.appendChild(g);
    }

    // 5. Last move origin indicator (if now empty)
    if (lastFrom >= 0 && st.cellHeight[lastFrom] === 0) {
      const p = axialToPixel(E.unpackQ(lastFrom), E.unpackR(lastFrom));
      svg.appendChild(svgEl('polygon', {
        points: hexPoints(p.x, p.y, HEX_R - 4),
        fill: 'none',
        stroke: '#d49b2a',
        'stroke-width': '1.6',
        'stroke-dasharray': '3 3',
        opacity: '0.75'
      }));
    }

    // 6. Eval best move & translucent multi-ply ghost-hex preview overlay (hidden in Setup & Guess Mode)
    const showEvalOverlay = evalOn && lastEval && lastEval.bestMove && lastEval.bestMove.type !== 'pass' &&
      mode !== 'setup' && !(mode === 'study' && studyGuess);
    if (showEvalOverlay) {
      const topSugg = (lastEval.suggestions && lastEval.suggestions[0]) || null;
      const isBr = Boolean(topSugg && topSugg.brilliant && topSugg.brilliant.isBrilliant);
      const gp = topSugg && topSugg.brilliant && Array.isArray(topSugg.brilliant.ghostPath)
        ? topSugg.brilliant.ghostPath
        : [];
      const primaryColor = isBr ? '#0ea5a4' : '#38574a';
      const ghostLayer = svgEl('g', { class: 'layer-ghost', 'data-share-omit': '1' });

      const usedPts = new Set();
      if (ghostPlies > 0 && gp.length > 1) {
        const limit = Math.min(gp.length, ghostPlies);
        for (let i = 1; i < limit; i++) {
          const step = gp[i];
          const toP = axialToPixel(step.toQ, step.toR);
          if (step.from >= 0 && step.fromQ !== null) {
            const fromP = axialToPixel(step.fromQ, step.fromR);
            ghostLayer.appendChild(svgEl('line', {
              x1: fromP.x, y1: fromP.y, x2: toP.x, y2: toP.y,
              stroke: '#0ea5a4', 'stroke-width': '3.4', 'stroke-dasharray': '6 4',
              'stroke-linecap': 'round', opacity: '0.68'
            }));
          }
          ghostLayer.appendChild(svgEl('polygon', {
            points: hexPoints(toP.x, toP.y, HEX_R - 3),
            fill: 'rgba(14, 165, 164, 0.16)', stroke: '#0ea5a4',
            'stroke-width': '2', 'stroke-dasharray': '5 3', opacity: '0.82'
          }));
          const key = `${step.toQ},${step.toR}`;
          const offY = usedPts.has(key) ? 14 : 0;
          usedPts.add(key);
          ghostLayer.appendChild(svgEl('circle', {
            cx: toP.x, cy: toP.y + offY, r: 9.5,
            fill: '#0f766e', stroke: '#ffffff', 'stroke-width': '1.5'
          }));
          const nt = svgEl('text', {
            x: toP.x, y: toP.y + offY + 3.5, 'text-anchor': 'middle',
            'font-size': '10.5', 'font-weight': '800', fill: '#ffffff'
          });
          nt.textContent = GHOST_NUMS[i] || String(i + 1);
          ghostLayer.appendChild(nt);
        }
      }

      const bm = lastEval.bestMove;
      const toP = axialToPixel(E.unpackQ(bm.to), E.unpackR(bm.to));
      if (bm.type === 'move' && bm.from >= 0) {
        const fromP = axialToPixel(E.unpackQ(bm.from), E.unpackR(bm.from));
        ghostLayer.appendChild(svgEl('line', {
          x1: fromP.x, y1: fromP.y, x2: toP.x, y2: toP.y,
          stroke: primaryColor, 'stroke-width': isBr ? '5.5' : '4.5',
          'stroke-linecap': 'round', opacity: '0.86'
        }));
      }
      ghostLayer.appendChild(svgEl('polygon', {
        points: hexPoints(toP.x, toP.y, HEX_R - 2),
        fill: isBr ? 'rgba(14, 165, 164, 0.24)' : 'rgba(56, 87, 74, 0.22)',
        stroke: primaryColor, 'stroke-width': isBr ? '3.4' : '3'
      }));
      ghostLayer.appendChild(svgEl('rect', {
        x: toP.x - 13, y: toP.y - 10, width: 26, height: 20, rx: 7, ry: 7,
        fill: primaryColor, stroke: '#ffffff', 'stroke-width': '1.4'
      }));
      const bTxt = svgEl('text', {
        x: toP.x, y: toP.y + 3.8, 'text-anchor': 'middle',
        'font-size': '11', 'font-weight': '800', fill: '#ffffff'
      });
      bTxt.textContent = isBr ? '!!' : '★';
      ghostLayer.appendChild(bTxt);
      svg.appendChild(ghostLayer);
    }
  }

  function renderHands() {
    const st = currentActiveState();
    const bottomColor = (mode === 'online' ? (pvpMySide || 'w') : (mode === 'solo' ? humanSide : 'w'));
    const topColor = bottomColor === 'w' ? 'b' : 'w';

    $('handTopLabel').textContent = topColor === 'w' ? t('handWhite') : t('handBlack');
    $('handBottomLabel').textContent = bottomColor === 'w' ? t('handWhite') : t('handBlack');

    renderSingleHand($('handTop'), st, topColor);
    renderSingleHand($('handBottom'), st, bottomColor);
  }

  function renderSingleHand(container, st, color) {
    container.textContent = '';
    const sideIdx = color === 'w' ? 0 : 1;
    const startId = sideIdx * 14;
    const groups = new Map(); // type -> { repId, count }

    for (let i = 0; i < 14; i++) {
      const id = startId + i;
      if (!E.isPieceEnabled(id, st.rules)) continue;
      if (st.piecePos[id] !== -1) continue;
      const type = E.PIECES[id].type;
      if (!groups.has(type)) groups.set(type, { repId: id, count: 0 });
      groups.get(type).count++;
    }

    const activeSel = mode === 'setup' ? setupSelectedId : selectedHandId;
    const canPick = mode === 'setup' || (isHumanTurn() && st.turn === color);

    for (const [type, info] of groups.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hand-chip ' + (color === 'w' ? 'white-chip' : 'black-chip') + (activeSel === info.repId ? ' selected' : '');
      const hasLegal = mode === 'setup' || legalMovesCache.some(m => m.type === 'place' && m.pieceId === info.repId);
      btn.disabled = !canPick || !hasLegal;
      btn.dataset.pieceId = String(info.repId);

      const iconSvg = svgEl('svg', {
        viewBox: '-15 -16 30 32',
        class: 'chip-glyph',
        'aria-hidden': 'true'
      });
      iconSvg.appendChild(createInsectGlyph(
        type,
        color === 'w' ? '#2c2a26' : '#f4f1e8',
        PIECE_COLOR[type] || '#38574a'
      ));
      btn.appendChild(iconSvg);

      const nm = document.createElement('span');
      nm.textContent = t('piece' + type);
      btn.appendChild(nm);

      if (info.count > 1) {
        const cnt = document.createElement('span');
        cnt.className = 'chip-count';
        cnt.textContent = '×' + info.count;
        btn.appendChild(cnt);
      }

      btn.addEventListener('click', () => {
        if (mode === 'setup') {
          setupSelectedId = setupSelectedId === info.repId ? -1 : info.repId;
          renderAll();
          return;
        }
        selectedBoardCell = -1;
        selectedHandId = selectedHandId === info.repId ? -1 : info.repId;
        renderAll();
      });
      container.appendChild(btn);
    }
  }

  function renderMoveLog() {
    const log = $('moveLog');
    if (!log) return;
    log.textContent = '';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'move-chip' + (viewPly === 0 ? ' active' : '');
    startBtn.textContent = t('studyStartChip');
    startBtn.addEventListener('click', () => {
      if (mode === 'online' || mode === 'spectate') return;
      rebuildStateAt(0);
      renderAll();
      if (evalOn) runEval();
    });
    log.appendChild(startBtn);

    for (let i = 0; i < moveHistory.length; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'move-chip' + (viewPly === i + 1 ? ' active' : '');
      const num = document.createElement('span');
      num.className = 'ply-num';
      num.textContent = (i + 1) + '.';
      btn.appendChild(num);
      btn.appendChild(document.createTextNode(moveHistory[i].uhp));
      btn.addEventListener('click', () => {
        if (mode === 'online' || mode === 'spectate') return;
        rebuildStateAt(i + 1);
        renderAll();
        if (evalOn) runEval();
      });
      log.appendChild(btn);
    }
    log.scrollTop = log.scrollHeight;
  }

  function renderStatus() {
    const st = currentActiveState();
    const badge = $('modeBadge');
    const modeMap = {
      solo: t('modeSolo'),
      local: t('modeLocal'),
      online: t('modeOnline'),
      spectate: t('modeSpectate'),
      study: t('modeStudy'),
      setup: t('modeSetup')
    };
    badge.textContent = modeMap[mode] || '';

    const ruleParts = [
      (st.rules.mosquito || st.rules.ladybug || st.rules.pillbug) ? t('rulePlm') : t('ruleBase'),
      st.rules.tournament ? t('ruleTournament') : t('ruleCasual')
    ];
    $('ruleTag').textContent = ruleParts.join(' · ');

    const statusEl = $('statusText');
    const metaEl = $('statusMeta');
    const resumeBtn = $('resumeAiBtn');
    const backStudyBtn = $('backToStudyBtn');
    const gameOverShareBtn = $('gameOverShareBtn');

    resumeBtn.hidden = !(mode === 'solo' && !state.outcome && state.turn !== humanSide && !aiThinking);
    backStudyBtn.hidden = !returnToStudy;
    if (gameOverShareBtn) gameOverShareBtn.hidden = !(mode !== 'setup' && Boolean(state.outcome));

    if (mode === 'setup') {
      statusEl.textContent = t('modeSetup') + ' · ' + (st.turn === 'w' ? t('whiteFirst') : t('blackFirst'));
      metaEl.textContent = '';
      return;
    }

    const wSur = st.queenSurroundedCount('w');
    const bSur = st.queenSurroundedCount('b');
    metaEl.textContent = '';
    metaEl.appendChild(createPieceDot('w'));
    metaEl.appendChild(document.createTextNode(`Q ${wSur}/6 · `));
    metaEl.appendChild(createPieceDot('b'));
    metaEl.appendChild(document.createTextNode(`Q ${bSur}/6`));

    if (mode === 'online' && !pvpConnected) {
      if (pvpConnState === 'error' && pvpLastError) {
        statusEl.textContent = pvpLastError;
      } else if (pvpConnState === 'waiting') {
        statusEl.textContent = t('pvpStatusWaiting', { code: pvpRoomCode });
      } else if (pvpConnState === 'connecting') {
        statusEl.textContent = t('pvpStatusConnecting');
      } else if (pvpConnState === 'disconnected') {
        statusEl.textContent = t('pvpStatusDisconnected');
      } else {
        statusEl.textContent = t('pvpStatusSignaling');
      }
      return;
    }

    if (st.outcome) {
      if (st.outcome.winner === 'draw') {
        statusEl.textContent = st.outcome.reason === 'repetition' ? t('drawRep') : t('drawBoth');
      } else {
        const winSide = st.outcome.winner === 'w' ? t('sideWhite') : t('sideBlack');
        statusEl.textContent = t('winQueen', { side: winSide });
      }
      return;
    }

    if (aiThinking) {
      statusEl.textContent = t('aiThinking');
      return;
    }

    const sideName = st.turn === 'w' ? t('sideWhite') : t('sideBlack');
    const sideTurns = st.turn === 'w' ? st.whiteTurns : st.blackTurns;
    if (mode === 'spectate') {
      statusEl.textContent = t('pvpSpectatingTurn', { side: sideName });
    } else if (mode === 'online') {
      if (st.turn === pvpMySide && !st.queenOnBoard(st.turn) && sideTurns >= 3) {
        statusEl.textContent = `${sideName} · ${t('turnMustQueen')}`;
      } else {
        statusEl.textContent = st.turn === pvpMySide ? t('pvpYourTurn', { side: sideName }) : t('pvpOppTurn');
      }
    } else if (mode === 'local') {
      if (!st.queenOnBoard(st.turn) && sideTurns >= 3) {
        statusEl.textContent = `${sideName} · ${t('turnMustQueen')}`;
      } else {
        statusEl.textContent = t('pvpLocalTurn', { side: sideName });
      }
    } else if (!st.queenOnBoard(st.turn) && sideTurns >= 3) {
      statusEl.textContent = `${sideName} · ${t('turnMustQueen')}`;
    } else if (mode === 'solo') {
      statusEl.textContent = st.turn === humanSide ? t('yourTurn', { side: sideName }) : t('aiTurn');
    } else {
      statusEl.textContent = t('yourTurn', { side: sideName });
    }
  }

  function renderControls() {
    $('playBar').hidden = (mode === 'setup' || mode === 'study');
    $('setupBar').hidden = (mode !== 'setup');
    $('studyBar').hidden = (mode !== 'study');
    $('levelSelect').hidden = (mode !== 'solo');
    $('pvpRoomBadge').hidden = !(mode === 'online' || mode === 'spectate');
    $('pvpRulesBtn').hidden = !(mode === 'online' || mode === 'local');

    if (mode === 'online' || mode === 'spectate') {
      const specSuffix = pvpSpectatorCount > 0 ? ` · ${t('pvpSpectatorCount', { n: pvpSpectatorCount })}` : '';
      $('pvpRoomBadge').textContent = `#${pvpRoomCode}${specSuffix}`;
    }

    $('undoBtn').disabled = (mode === 'spectate' || viewPly === 0 || (mode === 'online' && pvpRules.undo === 'none'));
    $('redoBtn').disabled = (mode === 'online' || mode === 'spectate' || viewPly >= moveHistory.length);
    $('swapBtn').disabled = (mode === 'online' || mode === 'spectate' || mode === 'local');
    const allowEval = canUseEval();
    $('evalBtn').disabled = !allowEval || (mode === 'study' && studyGuess);
    $('evalBtn').setAttribute('aria-pressed', String(evalOn));
    if ($('evalBrilliantSelect')) {
      $('evalBrilliantSelect').value = brilliantMode;
      $('evalBrilliantSelect').disabled = !allowEval || (mode === 'study' && studyGuess);
    }
    $('evalProfileSelect').hidden = !evalOn || !allowEval;
    $('evalBarWrap').hidden = !evalOn || !lastEval || mode === 'setup' || (mode === 'study' && studyGuess);
    if ($('studyEvalBtn')) $('studyEvalBtn').disabled = mode === 'study' && studyGuess;
    if ($('sparringHintBtn')) {
      $('sparringHintBtn').hidden = !(mode === 'solo' && aiStyle === 'sparring' && !state.outcome && state.turn === humanSide);
    }
    if ($('studyBrilliantJumpBtn')) {
      const hasBrPlies = mode === 'study' && studyGame && Array.isArray(studyGame.brilliantPlies) && studyGame.brilliantPlies.length > 0;
      $('studyBrilliantJumpBtn').hidden = !hasBrPlies;
    }

    if (mode === 'setup' && setupState) {
      $('setupTurnBtn').textContent = setupState.turn === 'w' ? t('whiteFirst') : t('blackFirst');
      $('setupRulesBtn').textContent = setupState.rules.pillbug ? t('rulePlm') : t('ruleBase');
    }
  }

  function tacticLabel(tag) {
    if (!tag) return '';
    const map = {
      beetle_drop_mate_brilliant: 'tacticBeetleDrop',
      hopper_leap_mate_brilliant: 'tacticHopperMate',
      queen_mate_brilliant: 'tacticQueenMate',
      beetle_crown_brilliant: 'tacticBeetleCrown',
      pillbug_warp_brilliant: 'tacticPillbugWarp',
      queen_rescue_brilliant: 'tacticQueenRescue',
      hopper_strike_brilliant: 'tacticHopperStrike',
      pin_strike_brilliant: 'tacticPinStrike',
      only_move_brilliant: 'tacticOnlyMove',
      tactical_setup: 'tacticSetup',
      romantic_risk: 'tacticRomantic'
    };
    return map[tag] ? t(map[tag]) : tag;
  }

  function populateSetupPresets() {
    const sel = $('setupPresetSelect');
    if (!sel || !B || !Array.isArray(B.BRILLIANT_SETUPS)) return;
    const prev = sel.value;
    sel.textContent = '';
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = t('setupPresetPlaceholder');
    sel.appendChild(ph);
    for (const p of B.BRILLIANT_SETUPS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = (p.title && (p.title[lang] || p.title.en)) || p.id;
      sel.appendChild(opt);
    }
    if (prev) sel.value = prev;
  }

  function renderEvalBar() {
    const wrap = $('evalBarWrap');
    const ghostEl = $('evalGhostText');
    if (!evalOn || !lastEval || mode === 'setup' || (mode === 'study' && studyGuess)) {
      wrap.hidden = true;
      if (ghostEl) ghostEl.hidden = true;
      return;
    }
    wrap.hidden = false;
    $('evalBarWhite').style.width = lastEval.whiteWinPct + '%';
    const topSugg = (lastEval.suggestions && lastEval.suggestions[0]) || null;
    const isBr = Boolean(topSugg && topSugg.brilliant && topSugg.brilliant.isBrilliant);
    const brTag = isBr && topSugg.brilliant.tag ? ` · ${tacticLabel(topSugg.brilliant.tag)}` : '';
    const bestTxt = lastEval.bestUhp ? ` · ${isBr ? '!! ' : ''}${lastEval.bestUhp}${brTag}` : '';
    const txtEl = $('evalBarText');
    txtEl.classList.toggle('is-brilliant', isBr);
    txtEl.textContent = '';
    txtEl.appendChild(createPieceDot('w'));
    txtEl.appendChild(document.createTextNode(`${lastEval.whiteWinPct}% / `));
    txtEl.appendChild(createPieceDot('b'));
    txtEl.appendChild(document.createTextNode(`${lastEval.blackWinPct}% (d${lastEval.depth})${bestTxt}`));

    if (ghostEl) {
      const gp = topSugg && topSugg.brilliant && Array.isArray(topSugg.brilliant.ghostPath)
        ? topSugg.brilliant.ghostPath
        : [];
      if (ghostPlies > 0 && gp.length > 1) {
        const seq = gp.slice(0, ghostPlies).map((s, i) => `${GHOST_NUMS[i] || (i + 1)}${s.uhp}`).join(' → ');
        ghostEl.textContent = `${t('ghostLinePrefix')}: ${seq}`;
        ghostEl.hidden = false;
      } else {
        ghostEl.hidden = true;
      }
    }
  }

  function renderAll() {
    renderBoard();
    renderHands();
    renderStatus();
    renderControls();
    renderMoveLog();
    renderEvalBar();
  }

  // Click handler on any hex
  function onHexClick(cellIdx, targets) {
    const st = currentActiveState();

    // Setup mode interaction
    if (mode === 'setup') {
      if (targets.has(cellIdx)) {
        const act = targets.get(cellIdx)[0];
        setupState._pushPieceOnCell(act.pieceId, act.to);
        setupSelectedId = -1;
        $('setupStatus').textContent = '';
        playClick(true);
        renderAll();
        return;
      }
      if (st.cellHeight[cellIdx] > 0) {
        const topId = st.cellTop[cellIdx];
        setupState._popPieceFromCell(topId);
        $('setupStatus').textContent = '';
        playClick(false);
        renderAll();
      }
      return;
    }

    // Show stack details when clicking a stacked hex
    if (st.cellHeight[cellIdx] > 1) {
      const stack = st.getStack(cellIdx).map(id => {
        const d = E.PIECES[id];
        return (d.color === 'w' ? t('sideWhite') : t('sideBlack')) + ' ' + t('piece' + d.type);
      });
      $('stackBanner').textContent = t('stackInfo', { n: stack.length, list: stack.join(' → ') });
      $('stackBanner').hidden = false;
    } else {
      $('stackBanner').hidden = true;
    }

    if (!isHumanTurn()) return;

    // 1. If clicked a valid target hex, execute move!
    if (targets.has(cellIdx)) {
      const mv = targets.get(cellIdx)[0];
      if (mode === 'study') {
        handleStudyGuessMove(mv);
      } else {
        commitMove(mv, true);
      }
      return;
    }

    // 2. Otherwise select a board piece if it has legal moves OR Pillbug warp ability
    if (st.cellHeight[cellIdx] > 0) {
      const topId = st.cellTop[cellIdx];
      const def = E.PIECES[topId];
      const hasMoves = legalMovesCache.some(m => m.type === 'move' && m.from === cellIdx);
      const warpCells = getWarpableCellsForActor(topId);
      const hasWarpAbility = warpCells.size > 0;
      if (hasMoves || hasWarpAbility) {
        selectedHandId = -1;
        const nextSel = selectedBoardCell === cellIdx ? -1 : cellIdx;
        selectedBoardCell = nextSel;
        if (nextSel !== -1 && hasWarpAbility) {
          showToast(t('pillbugSelectNeighbor'));
        }
        renderAll();
        return;
      }

      // 3. Piece cannot move — explain why to the player
      if (def.color === st.turn) {
        const sideTurns = st.turn === 'w' ? st.whiteTurns : st.blackTurns;
        if (!st.queenOnBoard(st.turn)) {
          showToast(sideTurns >= 3 ? t('turnMustQueen') : t('blockedNeedQueen'));
        } else if (topId === st.lastMovedPiece) {
          showToast(t('blockedStunned'));
        } else if (isBreakingOneHive(st, cellIdx)) {
          showToast(t('blockedOneHive'));
        } else {
          showToast(t('blockedNoGate'));
        }
      } else if (selectedBoardCell !== -1 && st.cellHeight[selectedBoardCell] > 0) {
        const prevActorId = st.cellTop[selectedBoardCell];
        const prevWarp = getWarpableCellsForActor(prevActorId);
        if (prevWarp.size > 0) {
          if (topId === st.lastMovedPiece) showToast(t('blockedStunned'));
          else if (isBreakingOneHive(st, cellIdx)) showToast(t('blockedOneHive'));
        }
      }
    }

    // Deselect
    selectedHandId = -1;
    selectedBoardCell = -1;
    renderAll();
  }

  function commitMove(move, fromLocalUser) {
    // Truncate future branch if user plays from a historical ply
    if (viewPly < moveHistory.length) {
      moveHistory = moveHistory.slice(0, viewPly);
    }
    let landedTag = '';
    if (B && mode === 'solo' && fromLocalUser && state.turn === humanSide && move.type !== 'pass') {
      const tac = B.analyzeHiveTactics(E, state, move);
      if (tac.isQueenMate) landedTag = tac.isBeetleDrop ? 'beetle_drop_mate_brilliant' : (tac.isGrasshopperStrike ? 'hopper_leap_mate_brilliant' : 'queen_mate_brilliant');
      else if (tac.isBeetleCrown) landedTag = 'beetle_crown_brilliant';
      else if (tac.isPillbugWarp && tac.isQueenRescue) landedTag = 'pillbug_warp_brilliant';
      else if (tac.isQueenRescue && tac.myQSurBefore >= 5) landedTag = 'queen_rescue_brilliant';
      if (landedTag && aiStyle === 'sparring') sparringLanded = true;
    }
    const uhp = state.formatMoveUHP(move);
    state.makeMove(move, true);
    moveHistory.push({ move, uhp });
    viewPly = moveHistory.length;
    selectedHandId = -1;
    selectedBoardCell = -1;
    sparringHintStage = 0;
    legalMovesCache = state.generateMoves();
    lastEval = null;
    playClick(move.type === 'place');

    if (fromLocalUser && mode === 'online' && pvpSession) {
      pvpSession.send({ type: 'move', uhp, ply: viewPly });
      if (pvpRole === 'host') broadcastSpectatorSync();
    }

    saveLocalState();
    renderAll();

    if (landedTag) {
      showToast(`!! ${t('brilliantLandedToast')} (${tacticLabel(landedTag)})`, $('boardWrap'));
    } else if (mode === 'solo' && aiStyle === 'sparring' && sparringAlert && state.turn === humanSide && !state.outcome && viewPly !== lastSparringAlertPly) {
      const check = AI.evaluatePosition(state, { profile: 'fast', brilliantMode: 'active', ghostPlies: 2 });
      if (check && check.hasBrilliant) {
        lastSparringAlertPly = viewPly;
        showToast(t('sparringAlertToast'), $('boardWrap'));
      }
    }

    // Auto-pass if the next player has only 'pass'
    if (!state.outcome && legalMovesCache.length === 1 && legalMovesCache[0].type === 'pass') {
      const passSide = state.turn === 'w' ? t('sideWhite') : t('sideBlack');
      showToast(t('turnAutoPass', { side: passSide }));
      setTimeout(() => {
        if (!state.outcome && legalMovesCache.length === 1 && legalMovesCache[0].type === 'pass') {
          commitMove(legalMovesCache[0], fromLocalUser && mode === 'online' && state.turn === pvpMySide);
        }
      }, 450);
      return;
    }

    if (evalOn && canUseEval()) runEval();
    maybeTriggerAI();
  }

  function maybeTriggerAI() {
    clearTimeout(aiTimer);
    if (mode !== 'solo' || state.outcome || state.turn === humanSide || viewPly !== moveHistory.length) {
      aiThinking = false;
      return;
    }
    aiThinking = true;
    renderStatus();
    const scheduledGame = state;
    const timer = aiTimer = setTimeout(() => {
      if (aiTimer !== timer || state !== scheduledGame || mode !== 'solo' || state.outcome || state.turn === humanSide || viewPly !== moveHistory.length) return;
      try {
        const mv = AI.chooseMove(state, level, { aiStyle, sparringLanded });
        aiThinking = false;
        if (mv) commitMove(mv, false);
      } catch {
        aiThinking = false;
        renderAll();
      }
    }, 60);
  }

  function runEval() {
    if (!evalOn || !canUseEval() || mode === 'setup' || (mode === 'study' && studyGuess)) return;
    const oppLv = mode === 'solo' ? level : 6;
    const hSide = mode === 'solo' ? humanSide : null;
    lastEval = AI.evaluatePosition(state, {
      profile: evalProfile,
      opponentLevel: oppLv,
      humanSide: hSide,
      brilliantMode,
      ghostPlies
    });
    renderBoard();
    renderEvalBar();
  }

  function startNewGame(opts = {}) {
    clearTimeout(aiTimer);
    stopStudyAutoPlay();
    aiThinking = false;
    returnToStudy = null;
    if (opts.rules) rules = E.defaultRules(opts.rules);
    if (opts.humanSide) humanSide = opts.humanSide;
    if (opts.mode) mode = opts.mode;

    baseState = opts.startState ? opts.startState.clone() : new E.HiveState(rules);
    rules = { ...baseState.rules };
    moveHistory = [];
    viewPly = 0;
    sparringLanded = false;
    sparringHintStage = 0;
    lastSparringAlertPly = -1;
    cam.manual = false;
    rebuildStateAt(0);
    saveLocalState();
    renderAll();
    if (evalOn && canUseEval()) runEval();
    maybeTriggerAI();
  }

  // ===== Study Mode =====
  function openStudyDialog() {
    renderStudyDialog();
    $('studyDialog').showModal();
  }

  function renderStudyDialog() {
    const catsEl = $('studyCats');
    catsEl.textContent = '';
    for (const c of Classics.CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.setAttribute('aria-pressed', String(studyCat === c.id));
      btn.textContent = t(c.key);
      btn.addEventListener('click', () => { studyCat = c.id; renderStudyDialog(); });
      catsEl.appendChild(btn);
    }

    const q = ($('studySearch').value || '').trim().toLowerCase();
    const listEl = $('studyList');
    listEl.textContent = '';
    for (const g of Classics.GAMES) {
      if (studyCat === 'brilliant') {
        const hasBr = g.cat === 'brilliant' || (Array.isArray(g.brilliantPlies) && g.brilliantPlies.length > 0);
        if (!hasBr) continue;
      } else if (studyCat !== 'all' && g.cat !== studyCat) {
        continue;
      }
      const title = Classics.getTitle(g, lang);
      const note = Classics.getNote(g, lang);
      if (q && !title.toLowerCase().includes(q) && !note.toLowerCase().includes(q)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'study-item';
      const strong = document.createElement('strong');
      strong.textContent = title;
      const sm = document.createElement('small');
      sm.textContent = note;
      btn.appendChild(strong);
      btn.appendChild(sm);
      btn.addEventListener('click', () => {
        $('studyDialog').close();
        loadStudyGame(g);
      });
      listEl.appendChild(btn);
    }
  }

  function loadStudyGame(g) {
    leavePvpIfActive();
    stopStudyAutoPlay();
    mode = 'study';
    studyGame = g;
    studyGuess = false;
    if (g.position) {
      studyStartState = E.HiveState.fromPositionCode(g.position);
      studyUhpMoves = (g.solution || []).slice();
    } else {
      studyStartState = new E.HiveState(g.rules);
      studyUhpMoves = (g.moves || []).slice();
    }
    baseState = studyStartState.clone();
    rules = { ...baseState.rules };
    moveHistory = [];
    const tmp = baseState.clone();
    for (const u of studyUhpMoves) {
      const mv = tmp.parseMoveUHP(u);
      if (!mv) break;
      const fmt = tmp.formatMoveUHP(mv);
      tmp.makeMove(mv, true);
      moveHistory.push({ move: mv, uhp: fmt });
    }
    studyPly = 0;
    cam.manual = false;
    rebuildStateAt(0);
    $('studyTitle').textContent = Classics.getTitle(g, lang);
    const note = Classics.getNote(g, lang);
    $('studyNote').textContent = note;
    $('studyNote').hidden = !note;
    $('studyStatus').textContent = '';
    $('studyGuessBtn').setAttribute('aria-pressed', 'false');
    renderStudyMoves();
    renderAll();
  }

  function renderStudyMoves() {
    const box = $('studyMoves');
    box.textContent = '';
    const s0 = document.createElement('button');
    s0.type = 'button';
    s0.className = 'move-chip' + (viewPly === 0 ? ' active' : '');
    s0.textContent = t('studyStartChip');
    s0.addEventListener('click', () => goStudyPly(0));
    box.appendChild(s0);
    for (let i = 0; i < moveHistory.length; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'move-chip' + (viewPly === i + 1 ? ' active' : '');
      b.textContent = (i + 1) + '. ' + moveHistory[i].uhp;
      b.addEventListener('click', () => goStudyPly(i + 1));
      box.appendChild(b);
    }
  }

  function goStudyPly(ply) {
    studyPly = Math.max(0, Math.min(moveHistory.length, ply));
    rebuildStateAt(studyPly);
    renderStudyMoves();
    renderAll();
    if (evalOn) runEval();
  }

  function handleStudyGuessMove(mv) {
    if (viewPly >= moveHistory.length) return;
    const expected = moveHistory[viewPly].move;
    const match = mv.type === expected.type && mv.pieceId === expected.pieceId && mv.to === expected.to;
    if (match) {
      playClick(true);
      $('studyStatus').textContent = '✓ ' + moveHistory[viewPly].uhp;
      goStudyPly(viewPly + 1);
    } else {
      playClick(false);
      $('studyStatus').textContent = '✗ ' + state.formatMoveUHP(mv);
    }
  }

  function stopStudyAutoPlay() {
    clearInterval(studyPlayTimer);
    studyPlayTimer = null;
    if ($('studyPlayBtn')) $('studyPlayBtn').setAttribute('aria-pressed', 'false');
  }

  // ===== Endgame Setup =====
  function enterSetupMode(initialState) {
    leavePvpIfActive();
    stopStudyAutoPlay();
    clearTimeout(aiTimer);
    aiThinking = false;
    mode = 'setup';
    setupState = initialState ? initialState.clone() : state.clone();
    setupSelectedId = -1;
    cam.manual = false;
    populateSetupPresets();
    if ($('setupPresetSelect')) $('setupPresetSelect').value = '';
    $('setupStatus').textContent = '';
    renderAll();
  }

  // ===== Share / QR / Export / Import =====
  function buildShareUrl(extraParams) {
    const base = window.location.origin && window.location.origin.startsWith('http')
      ? window.location.origin + window.location.pathname
      : CFG.publicUrl;
    const st = currentActiveState();
    const hashParts = [];
    if (extraParams && extraParams.room) {
      return `${base}?room=${encodeURIComponent(extraParams.room)}`;
    }
    hashParts.push('pos=' + encodeURIComponent(st.exportPositionCode()));
    return `${base}#${hashParts.join('&')}`;
  }

  function renderQrInto(container, url) {
    container.textContent = '';
    try {
      if (typeof QrEncode === 'function') {
        const svgStr = QrEncode(url, 'svg', { ecc: 'medium', border: 2 });
        if (svgStr && svgStr.includes('<svg')) {
          const doc = new DOMParser().parseFromString(svgStr, 'image/svg+xml');
          const svgNode = doc.documentElement;
          if (svgNode && svgNode.tagName.toLowerCase() === 'svg') {
            container.appendChild(document.importNode(svgNode, true));
            return true;
          }
        }
      }
    } catch {}
    return false;
  }

  function openQrPopup(url) {
    renderQrInto($('qrBox'), url);
    $('qrDialog').showModal();
  }

  function downloadTextFile(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', filename);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleImport(targetAction) {
    const raw = $('importInput').value.trim();
    const parsed = E.HiveState.parseImport(raw, rules);
    if (!parsed) {
      $('importStatus').textContent = t('errImportInvalid');
      return;
    }
    $('importStatus').textContent = '';
    $('notationDialog').close();

    if (targetAction === 'setup') {
      enterSetupMode(parsed.state);
      return;
    }
    if (targetAction === 'study') {
      loadStudyGame({
        id: 'imported',
        cat: 'endgame',
        rules: parsed.rules,
        title: { en: 'Imported Game', 'zh-TW': '匯入棋譜', 'zh-CN': '导入棋谱' },
        note: { en: '' },
        position: parsed.kind === 'position' ? parsed.state.exportPositionCode() : null,
        moves: parsed.uhpMoves
      });
      return;
    }
    // Play now
    leavePvpIfActive();
    mode = 'solo';
    rules = parsed.rules;
    baseState = parsed.kind === 'position' ? parsed.state.clone() : new E.HiveState(parsed.rules);
    moveHistory = parsed.moves.map((m, idx) => ({ move: m, uhp: parsed.uhpMoves[idx] }));
    viewPly = moveHistory.length;
    rebuildStateAt(viewPly);
    cam.manual = false;
    saveLocalState();
    renderAll();
    maybeTriggerAI();
  }

  // ===== P2P Online & Local 2P =====
  function leavePvpIfActive() {
    if (pvpSession) {
      try { pvpSession.close(); } catch {}
      pvpSession = null;
    }
    pvpConnected = false;
    pvpConnState = 'idle';
    pvpLastError = '';
    pvpRole = null;
    pvpRoomCode = '';
    pvpSpectatorCount = 0;
    pvpPendingProposal = null;
    $('pvpConsentBanner').hidden = true;
    const lobbySt = $('pvpLobbyStatus');
    if (lobbySt) lobbySt.textContent = '';
  }

  function pvpErrorMessage(reason) {
    if (reason === 'invalidCode') return t('pvpErrInvalid');
    if (reason === 'roomTaken') return t('pvpErrTaken');
    if (reason === 'roomNotFound') return t('pvpErrNotFound');
    if (reason === 'unsupported') return t('pvpErrUnsupported');
    return t('pvpErrNetwork');
  }

  function broadcastSpectatorSync() {
    if (!pvpSession || pvpRole !== 'host') return;
    pvpSession.broadcastSpectators({
      type: 'sync',
      pos: baseState.exportPositionCode(),
      uhpMoves: moveHistory.map(m => m.uhp),
      rules: pvpRules
    });
  }

  function openOnlineSession(role, code, hostSide, exp) {
    clearTimeout(aiTimer);
    aiTimer = null;
    aiThinking = false;
    leavePvpIfActive();
    pvpRole = role;
    pvpRoomCode = code;
    pvpConnected = false;
    pvpConnState = 'signaling';
    pvpLastError = '';
    mode = role === 'spectator' ? 'spectate' : 'online';
    if (role === 'host') {
      pvpMySide = hostSide === 'rand' ? (Math.random() < 0.5 ? 'w' : 'b') : hostSide;
      rules = E.defaultRules({ expansion: exp, tournament: true });
      baseState = new E.HiveState(rules);
      moveHistory = [];
      rebuildStateAt(0);
    }

    const setLobbyStatus = txt => {
      const el = $('pvpLobbyStatus');
      if (el) el.textContent = txt;
    };

    const pvpCallbacks = {
      onStatus(status, detail) {
        if (status === 'signaling') {
          pvpConnState = 'signaling';
          setLobbyStatus(t('pvpStatusSignaling'));
          renderStatus();
        } else if (status === 'waiting') {
          pvpConnState = 'waiting';
          setLobbyStatus(t('pvpStatusWaiting', { code }));
          renderStatus();
        } else if (status === 'connecting') {
          pvpConnState = 'connecting';
          setLobbyStatus(t('pvpStatusConnecting'));
          renderStatus();
        } else if (status === 'connected') {
          pvpConnected = true;
          pvpConnState = 'connected';
          pvpLastError = '';
          setLobbyStatus(t('pvpStatusConnected', { code }));
          if ($('pvpDialog').open) $('pvpDialog').close();
          if (role === 'host') {
            pvpSession.send({
              type: 'init',
              hostSide: pvpMySide,
              pos: baseState.exportPositionCode(),
              uhpMoves: moveHistory.map(m => m.uhp),
              pvpRules
            });
          }
          showToast(t('pvpStatusConnected', { code }));
          renderAll();
        } else if (status === 'disconnected' || status === 'closed') {
          pvpConnected = false;
          pvpConnState = 'disconnected';
          setLobbyStatus(t('pvpStatusDisconnected'));
          showToast(t('pvpStatusDisconnected'));
          renderAll();
        } else if (status === 'error') {
          pvpConnected = false;
          pvpConnState = 'error';
          const errMsg = pvpErrorMessage(detail);
          pvpLastError = errMsg;
          setLobbyStatus(errMsg);
          showToast(errMsg);
          renderAll();
        }
      },
      onSpectator(peerId, count) {
        pvpSpectatorCount = count;
        if (peerId && pvpRole === 'host') {
          pvpSession.sendToSpectator(peerId, {
            type: 'sync',
            pos: baseState.exportPositionCode(),
            uhpMoves: moveHistory.map(m => m.uhp),
            rules: pvpRules
          });
        }
        renderControls();
      },
      onMessage(msg) {
        handlePvpMessage(msg);
      }
    };
    pvpSession = role === 'host'
      ? BoardPvP.createRoom(CFG.id, code, pvpCallbacks)
      : BoardPvP.joinRoom(CFG.id, code, pvpCallbacks);
    renderAll();
  }

  function handlePvpMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'init' || msg.type === 'sync') {
      if (msg.type === 'init') {
        pvpMySide = msg.hostSide === 'w' ? 'b' : 'w';
        pvpRules = BoardPvP.normalizeRules(msg.pvpRules);
        if ($('pvpDialog').open) $('pvpDialog').close();
      } else {
        if (pvpRole !== 'host') {
          mode = 'spectate';
          pvpRole = 'spectator';
          pvpConnected = true;
          pvpConnState = 'connected';
          if ($('pvpDialog').open) $('pvpDialog').close();
        }
        if (msg.rules) pvpRules = BoardPvP.normalizeRules(msg.rules);
      }
      const startSt = E.HiveState.fromPositionCode(msg.pos);
      if (startSt) {
        baseState = startSt;
        rules = { ...baseState.rules };
        moveHistory = [];
        const tmp = baseState.clone();
        for (const u of (msg.uhpMoves || [])) {
          const mv = tmp.parseMoveUHP(u);
          if (!mv) break;
          tmp.makeMove(mv, true);
          moveHistory.push({ move: mv, uhp: u });
        }
        rebuildStateAt(moveHistory.length);
        renderAll();
      }
      return;
    }
    if (msg.type === 'move') {
      // Duplicate / out-of-order protection
      if (typeof msg.ply === 'number' && msg.ply !== viewPly + 1) return;
      const mv = state.parseMoveUHP(msg.uhp);
      if (!mv) return; // Strict legality verification
      commitMove(mv, false);
      if (pvpRole === 'host') broadcastSpectatorSync();
      return;
    }
    if (msg.type === 'propose-rules') {
      pvpPendingProposal = { kind: 'rules', rules: BoardPvP.normalizeRules(msg.rules) };
      $('pvpConsentText').textContent = t('pvpProposeRules');
      $('pvpConsentBanner').hidden = false;
      return;
    }
    if (msg.type === 'accept-rules') {
      pvpRules = BoardPvP.normalizeRules(msg.rules);
      if ($('pvpDialog').open) $('pvpDialog').close();
      showToast(t('pvpAccepted'));
      renderAll();
      return;
    }
    if (msg.type === 'decline') {
      const actSt = $('pvpActiveStatus');
      if (actSt) actSt.textContent = '';
      showToast(t('pvpDeclined'));
      return;
    }
    if (msg.type === 'resign') {
      state.outcome = { winner: pvpMySide, reason: 'resign' };
      showToast(t('pvpResignedOpp'));
      if (pvpRole === 'host') broadcastSpectatorSync();
      renderAll();
      return;
    }
    if (msg.type === 'draw-offer') {
      pvpPendingProposal = { kind: 'draw' };
      $('pvpConsentText').textContent = t('pvpReqDrawIncoming');
      $('pvpConsentBanner').hidden = false;
      return;
    }
    if (msg.type === 'draw-accept') {
      state.outcome = { winner: 'draw', reason: 'agreement' };
      showToast(t('pvpDrawAgreed'));
      if (pvpRole === 'host') broadcastSpectatorSync();
      renderAll();
      return;
    }
    if (msg.type === 'rematch-request') {
      pvpPendingProposal = { kind: 'rematch' };
      $('pvpConsentText').textContent = t('pvpReqRematchIncoming');
      $('pvpConsentBanner').hidden = false;
      return;
    }
    if (msg.type === 'rematch-accept') {
      if (pvpRole === 'host') {
        startNewGame({ mode: 'online', rules });
        if (pvpSession) {
          pvpSession.send({ type: 'init', hostSide: pvpMySide, pos: baseState.exportPositionCode(), uhpMoves: [], pvpRules });
          broadcastSpectatorSync();
        }
      }
      if ($('pvpDialog').open) $('pvpDialog').close();
      showToast(t('pvpAccepted'));
      return;
    }
    if (msg.type === 'undo-request') {
      pvpPendingProposal = { kind: 'undo' };
      $('pvpConsentText').textContent = t('pvpReqUndoIncoming', { n: Math.max(0, viewPly - 1) });
      $('pvpConsentBanner').hidden = false;
      return;
    }
    if (msg.type === 'undo-accept') {
      if (viewPly > 0) {
        moveHistory = moveHistory.slice(0, viewPly - 1);
        rebuildStateAt(moveHistory.length);
        if (pvpRole === 'host') broadcastSpectatorSync();
        renderAll();
      }
    }
  }

  // ===== Persistence & URL Hash =====
  function saveLocalState() {
    if (mode === 'online' || mode === 'spectate' || mode === 'study' || mode === 'setup') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        lang,
        level,
        humanSide,
        soundOn,
        evalProfile,
        aiStyle,
        brilliantMode,
        ghostPlies,
        sparringAlert,
        bgTheme,
        bgCustom,
        mode,
        rules,
        basePos: baseState.exportPositionCode(),
        uhpMoves: moveHistory.map(m => m.uhp),
        viewPly
      }));
    } catch {}
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object' || (d.schemaVersion !== undefined && d.schemaVersion !== SCHEMA_VERSION)) {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        return false;
      }
      if (Number.isInteger(d.level) && d.level >= 1 && d.level <= 6) level = d.level;
      if (d.humanSide === 'w' || d.humanSide === 'b') humanSide = d.humanSide;
      if (typeof d.soundOn === 'boolean') soundOn = d.soundOn;
      if (d.evalProfile === 'fast' || d.evalProfile === 'deep' || d.evalProfile === 'ultra') evalProfile = d.evalProfile;
      if (['normal', 'magician', 'sparring'].includes(d.aiStyle)) aiStyle = d.aiStyle;
      if (['off', 'prefer', 'active', 'romantic'].includes(d.brilliantMode)) brilliantMode = d.brilliantMode;
      if ([0, 2, 4].includes(Number(d.ghostPlies))) ghostPlies = Number(d.ghostPlies);
      if (typeof d.sparringAlert === 'boolean') sparringAlert = d.sparringAlert;
      if (d.bgTheme === 'custom' || (typeof d.bgTheme === 'string' && Object.hasOwn(BG_PRESETS, d.bgTheme))) bgTheme = d.bgTheme;
      if (typeof d.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(d.bgCustom)) bgCustom = d.bgCustom;
      if (d.mode === 'local' || d.mode === 'solo') mode = d.mode;
      if (typeof d.basePos === 'string') {
        const st = E.HiveState.fromPositionCode(d.basePos);
        if (st) {
          baseState = st;
          rules = { ...st.rules };
          moveHistory = [];
          const tmp = baseState.clone();
          const savedMoves = Array.isArray(d.uhpMoves) ? d.uhpMoves : [];
          for (const u of savedMoves) {
            if (typeof u !== 'string') break;
            const mv = tmp.parseMoveUHP(u);
            if (!mv) break;
            tmp.makeMove(mv, true);
            moveHistory.push({ move: mv, uhp: u });
          }
          rebuildStateAt(typeof d.viewPly === 'number' && Number.isFinite(d.viewPly) ? d.viewPly : moveHistory.length);
          return true;
        }
      }
    } catch {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
    }
    return false;
  }

  function applyUrlParams() {
    const qs = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const lv = Number(hash.get('level'));
    if (lv >= 1 && lv <= 6) level = lv;
    const side = hash.get('side');
    if (side === 'white' || side === 'w') humanSide = 'w';
    else if (side === 'black' || side === 'b') humanSide = 'b';
    const r = hash.get('rules');
    if (r === 'plm') rules = E.defaultRules({ expansion: 'plm', tournament: true });
    else if (r === 'base') rules = E.defaultRules({ expansion: 'base', tournament: true });

    const pos = hash.get('pos');
    if (pos) {
      const st = E.HiveState.fromPositionCode(pos);
      if (st) {
        baseState = st;
        rules = { ...st.rules };
        moveHistory = [];
        rebuildStateAt(0);
      }
    } else if ((r === 'plm' || r === 'base') && baseState.rules.pillbug !== rules.pillbug) {
      baseState = new E.HiveState(rules);
      moveHistory = [];
      rebuildStateAt(0);
    }

    const room = qs.get('room');
    if (room && /^\d{4,6}$/.test(room)) {
      openOnlineSession('guest', room, 'b', 'base');
    }
  }

  // ===== Language & Static DOM Bindings =====
  function applyLanguage(newLang) {
    lang = newLang;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');

    for (const el of document.querySelectorAll('[data-text]')) {
      el.textContent = t(el.dataset.text);
    }
    for (const el of document.querySelectorAll('[data-html]')) {
      el.innerHTML = t(el.dataset.html);
    }

    const qsb = $('quickShareBtn');
    if (qsb) { qsb.setAttribute('aria-label', t('quickShare')); qsb.title = t('quickShare'); }
    const helpBtn = $('help');
    if (helpBtn) { helpBtn.setAttribute('aria-label', t('help')); helpBtn.title = t('help') + ' (?)'; }
    const centerBtn = $('centerViewBtn');
    if (centerBtn) centerBtn.title = t('centerView');
    const cfc = $('copyFallbackClose');
    if (cfc) cfc.setAttribute('aria-label', t('close'));
    const eec = $('errorEscapeCloseBtn');
    if (eec) eec.setAttribute('aria-label', t('close'));
    for (const btn of document.querySelectorAll('dialog .icon-close')) {
      btn.setAttribute('aria-label', t('close'));
    }

    // Populate level selector
    const lvSel = $('levelSelect');
    lvSel.textContent = '';
    for (let i = 1; i <= 6; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = t('level' + i);
      if (i === level) opt.selected = true;
      lvSel.appendChild(opt);
    }

    populateSetupPresets();
    renderAll();
  }

  function initLanguageMenu() {
    const sel = $('language');
    const qsLang = new URLSearchParams(window.location.search).get('lang');
    let savedPref = 'auto';
    try { savedPref = localStorage.getItem(LANG_KEY) || 'auto'; } catch {}
    const resolved = qsLang && messages[qsLang]
      ? qsLang
      : (savedPref !== 'auto' && messages[savedPref]
        ? savedPref
        : detectLanguage(navigator.languages || [navigator.language], 'en'));

    sel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = (messages[resolved] || messages.en).auto;
    sel.appendChild(autoOpt);
    for (const [code, pack] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = pack.name;
      sel.appendChild(opt);
    }
    sel.value = qsLang ? resolved : savedPref;
    sel.addEventListener('change', () => {
      const val = sel.value;
      try { localStorage.setItem(LANG_KEY, val); } catch {}
      const next = val === 'auto' ? detectLanguage(navigator.languages || [navigator.language], 'en') : val;
      applyLanguage(next);
      autoOpt.textContent = t('auto');
    });
    applyLanguage(resolved);
  }

  function bindEvents() {
    // Board pan & wheel zoom
    const svg = $('boardSvg');
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragState = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: cam.cx, cy: cam.cy, moved: false };
    });
    svg.addEventListener('pointermove', e => {
      if (!dragState || dragState.id !== e.pointerId) return;
      const dx = e.clientX - dragState.x;
      const dy = e.clientY - dragState.y;
      if (!dragState.moved && Math.hypot(dx, dy) < 6) return;
      dragState.moved = true;
      svg.classList.add('dragging');
      const rect = svg.getBoundingClientRect();
      const scale = (440 / cam.zoom) / Math.max(1, rect.width);
      cam.manual = true;
      cam.cx = dragState.cx - dx * scale;
      cam.cy = dragState.cy - dy * scale;
      applyViewBox();
    });
    const endDrag = () => { dragState = null; svg.classList.remove('dragging'); };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      cam.manual = true;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      cam.zoom = Math.max(0.3, Math.min(2.2, cam.zoom * factor));
      applyViewBox();
    }, { passive: false });

    $('centerViewBtn').addEventListener('click', () => {
      cam.manual = false;
      updateCameraAuto();
      applyViewBox();
    });

    // Top controls
    $('levelSelect').addEventListener('change', e => {
      level = Number(e.target.value) || 3;
      saveLocalState();
      if (evalOn) runEval();
    });

    $('help').addEventListener('click', () => $('helpDialog').showModal());
    $('soundToggle').checked = soundOn;
    $('soundToggle').addEventListener('change', e => { soundOn = e.target.checked; saveLocalState(); });

    $('copySettingsUrlBtn').addEventListener('click', () => {
      const base = window.location.origin && window.location.origin.startsWith('http')
        ? window.location.origin + window.location.pathname
        : CFG.publicUrl;
      const exp = rules.pillbug ? 'plm' : 'base';
      const url = `${base}#level=${level}&side=${humanSide === 'w' ? 'white' : 'black'}&rules=${exp}`;
      copyText(url, t('copiedUrl'), $('copySettingsUrlBtn'));
    });

    $('quickShareBtn').addEventListener('click', () => {
      shareCurrentApp($('quickShareBtn'));
    });

    const gameOverShareBtn = $('gameOverShareBtn');
    if (gameOverShareBtn) {
      gameOverShareBtn.addEventListener('click', () => shareCurrentApp(gameOverShareBtn, true));
    }

    // Unified keyboard shortcuts: '?' opens Help, 'Esc' clears fallback/selection
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target && e.target.isContentEditable);
      const anyDialogOpen = Boolean(document.querySelector('dialog[open]'));
      if (e.key === '?' && !typing && !anyDialogOpen) {
        const hd = $('helpDialog');
        if (hd) {
          e.preventDefault();
          hd.showModal();
        }
      } else if (e.key === 'Escape' && !anyDialogOpen) {
        const cfr = $('copyFallbackRow');
        if (cfr && !cfr.hidden) {
          cfr.hidden = true;
          return;
        }
        if (selectedHandId !== -1 || selectedBoardCell !== -1 || setupSelectedId !== -1) {
          selectedHandId = -1;
          selectedBoardCell = -1;
          setupSelectedId = -1;
          renderAll();
        }
      }
    });

    // Global error escape hatch controls
    const reloadBtn = $('errorEscapeReloadBtn');
    if (reloadBtn) reloadBtn.addEventListener('click', () => { window.history.go(0); });
    const resetBtn = $('errorEscapeResetBtn');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      try { localStorage.removeItem(LANG_KEY); } catch {}
      window.history.go(0);
    });
    const errCloseBtn = $('errorEscapeCloseBtn');
    if (errCloseBtn) errCloseBtn.addEventListener('click', () => {
      const bar = $('errorEscapeBar');
      if (bar) bar.hidden = true;
    });

    // Play action bar
    $('undoBtn').addEventListener('click', () => {
      if (mode === 'online' && pvpSession) {
        if (pvpRules.undo === 'consent') {
          pvpSession.send({ type: 'undo-request' });
          showToast(t('undo'), $('undoBtn'));
        }
        return;
      }
      if (viewPly <= 0) return;
      clearTimeout(aiTimer);
      aiThinking = false;
      const step = (mode === 'solo' && viewPly >= 2 && state.turn === humanSide) ? 2 : 1;
      rebuildStateAt(Math.max(0, viewPly - step));
      saveLocalState();
      renderAll();
      if (evalOn) runEval();
    });

    $('redoBtn').addEventListener('click', () => {
      if (viewPly >= moveHistory.length) return;
      rebuildStateAt(viewPly + 1);
      saveLocalState();
      renderAll();
      if (evalOn) runEval();
    });

    $('swapBtn').addEventListener('click', () => {
      humanSide = humanSide === 'w' ? 'b' : 'w';
      saveLocalState();
      renderAll();
      maybeTriggerAI();
    });

    $('resumeAiBtn').addEventListener('click', () => maybeTriggerAI());
    $('backToStudyBtn').addEventListener('click', () => {
      if (!returnToStudy) return;
      const g = returnToStudy;
      returnToStudy = null;
      loadStudyGame(g);
    });

    $('evalBtn').addEventListener('click', () => {
      evalOn = !evalOn;
      renderControls();
      if (evalOn) runEval();
      else { lastEval = null; renderAll(); }
    });

    $('evalProfileSelect').value = evalProfile;
    $('evalProfileSelect').addEventListener('change', e => {
      evalProfile = e.target.value;
      saveLocalState();
      if (evalOn) runEval();
    });

    if ($('evalBrilliantSelect')) {
      $('evalBrilliantSelect').value = brilliantMode;
      $('evalBrilliantSelect').addEventListener('change', e => {
        const v = e.target.value;
        if (['off', 'prefer', 'active', 'romantic'].includes(v)) {
          brilliantMode = v;
          saveLocalState();
          if (evalOn) runEval();
          else renderControls();
        }
      });
    }

    if ($('aiStyleSelect')) {
      $('aiStyleSelect').value = aiStyle;
      $('aiStyleSelect').addEventListener('change', e => {
        const v = e.target.value;
        if (['normal', 'magician', 'sparring'].includes(v)) {
          aiStyle = v;
          sparringLanded = false;
          sparringHintStage = 0;
          saveLocalState();
          renderControls();
        }
      });
    }

    if ($('ghostPliesSelect')) {
      $('ghostPliesSelect').value = String(ghostPlies);
      $('ghostPliesSelect').addEventListener('change', e => {
        const n = Number(e.target.value);
        if ([0, 2, 4].includes(n)) {
          ghostPlies = n;
          saveLocalState();
          if (evalOn) runEval();
        }
      });
    }

    if ($('sparringAlertSelect')) {
      $('sparringAlertSelect').value = sparringAlert ? '1' : '0';
      $('sparringAlertSelect').addEventListener('change', e => {
        sparringAlert = e.target.value === '1';
        saveLocalState();
      });
    }

    if ($('sparringHintBtn')) {
      $('sparringHintBtn').addEventListener('click', () => {
        if (mode !== 'solo' || state.outcome || state.turn !== humanSide) return;
        const ev = AI.evaluatePosition(state, { profile: 'fast', brilliantMode: 'active', ghostPlies });
        const bestBr = ev && ev.suggestions ? ev.suggestions.find(s => s.brilliant && s.brilliant.isBrilliant) : null;
        if (!bestBr) {
          showToast(t('sparringNoBrilliant'), $('sparringHintBtn'));
          return;
        }
        sparringHintStage = Math.min(2, sparringHintStage + 1);
        if (sparringHintStage === 1) {
          showToast(`💡 ${t('sparringHintStage1')}: ${tacticLabel(bestBr.brilliant.tag)}`, $('sparringHintBtn'));
        } else {
          showToast(`!! ${t('sparringHintStage2')}: ${bestBr.uhp}`, $('sparringHintBtn'));
        }
      });
    }

    if ($('setupPresetSelect')) {
      $('setupPresetSelect').addEventListener('change', e => {
        const id = e.target.value;
        if (!id || !B) return;
        const preset = B.BRILLIANT_SETUPS.find(p => p.id === id);
        if (!preset) return;
        const built = B.buildSetupState(E, preset);
        if (!built) return;
        setupState = built;
        setupSelectedId = -1;
        cam.manual = false;
        $('setupStatus').textContent = '';
        renderAll();
      });
    }

    if ($('studyBrilliantJumpBtn')) {
      $('studyBrilliantJumpBtn').addEventListener('click', () => {
        if (mode !== 'study' || !studyGame || !Array.isArray(studyGame.brilliantPlies) || !studyGame.brilliantPlies.length) return;
        stopStudyAutoPlay();
        const nextPly = studyGame.brilliantPlies.find(p => p > viewPly) ?? studyGame.brilliantPlies[0];
        goStudyPly(nextPly);
      });
    }

    // New game dialog
    $('newGameQuickBtn').addEventListener('click', () => {
      $('optSideWhite').setAttribute('aria-pressed', String(humanSide === 'w'));
      $('optSideBlack').setAttribute('aria-pressed', String(humanSide === 'b'));
      $('optExpansion').value = rules.pillbug ? 'plm' : 'base';
      $('optTournament').value = rules.tournament ? '1' : '0';
      if ($('aiStyleSelect')) $('aiStyleSelect').value = aiStyle;
      if ($('ghostPliesSelect')) $('ghostPliesSelect').value = String(ghostPlies);
      if ($('sparringAlertSelect')) $('sparringAlertSelect').value = sparringAlert ? '1' : '0';
      $('newGameDialog').showModal();
    });
    $('optSideWhite').addEventListener('click', () => {
      $('optSideWhite').setAttribute('aria-pressed', 'true');
      $('optSideBlack').setAttribute('aria-pressed', 'false');
    });
    $('optSideBlack').addEventListener('click', () => {
      $('optSideWhite').setAttribute('aria-pressed', 'false');
      $('optSideBlack').setAttribute('aria-pressed', 'true');
    });
    $('newGameBtn').addEventListener('click', () => {
      const side = $('optSideWhite').getAttribute('aria-pressed') === 'true' ? 'w' : 'b';
      const exp = $('optExpansion').value;
      const trn = $('optTournament').value === '1';
      $('newGameDialog').close();
      leavePvpIfActive();
      startNewGame({ mode: 'solo', humanSide: side, rules: { expansion: exp, tournament: trn } });
    });

    // Modes dialog
    $('menuBtn').addEventListener('click', () => $('gameDialog').showModal());
    $('soloAiBtn').addEventListener('click', () => {
      $('gameDialog').close();
      if (mode === 'solo' && moveHistory.length > 0 && !state.outcome) {
        $('newGameQuickBtn').click();
        return;
      }
      leavePvpIfActive();
      startNewGame({ mode: 'solo', rules });
    });
    $('pvpBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openPvpDialog();
    });
    $('studyLibraryBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openStudyDialog();
    });
    $('endgameBtn').addEventListener('click', () => {
      $('gameDialog').close();
      enterSetupMode();
    });
    $('notationBtn').addEventListener('click', () => {
      $('gameDialog').close();
      $('exportRoomBox').hidden = !(mode === 'online' || mode === 'spectate');
      $('notationDialog').showModal();
    });

    // Notation / Share dialog
    $('showQrBtn').addEventListener('click', () => openQrPopup(buildShareUrl()));
    $('copyShareUrlBtn').addEventListener('click', () => copyText(buildShareUrl(), t('copiedUrl'), $('copyShareUrlBtn')));
    $('exportRoomLinkBtn').addEventListener('click', () => copyText(buildShareUrl({ room: pvpRoomCode }), t('copiedUrl'), $('exportRoomLinkBtn')));
    $('exportRoomQrBtn').addEventListener('click', () => openQrPopup(buildShareUrl({ room: pvpRoomCode })));
    $('copyUhpBtn').addEventListener('click', () => {
      const uhp = state.exportUHP(moveHistory.slice(0, viewPly).map(m => m.uhp));
      copyText(uhp, t('copiedUhp'), $('copyUhpBtn'));
    });
    $('downloadUhpBtn').addEventListener('click', () => {
      const uhp = state.exportUHP(moveHistory.slice(0, viewPly).map(m => m.uhp));
      downloadTextFile(`${CFG.downloadPrefix}-${Date.now()}.txt`, uhp + '\n');
      showToast(t('downloadedUhp'), $('downloadUhpBtn'));
    });
    $('copyCodeBtn').addEventListener('click', () => {
      copyText(currentActiveState().exportPositionCode(), t('copiedCode'), $('copyCodeBtn'));
    });
    $('importFile').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      $('importInput').value = await f.text();
    });
    $('applyImportBtn').addEventListener('click', () => handleImport('play'));
    $('importToStudyBtn').addEventListener('click', () => handleImport('study'));
    $('importToSetupBtn').addEventListener('click', () => handleImport('setup'));

    $('copyFallbackClose').addEventListener('click', () => { $('copyFallbackRow').hidden = true; });

    // Setup bar
    $('setupTurnBtn').addEventListener('click', () => {
      setupState.turn = setupState.turn === 'w' ? 'b' : 'w';
      renderAll();
    });
    $('setupRulesBtn').addEventListener('click', () => {
      const nextExp = setupState.rules.pillbug ? 'base' : 'plm';
      const nextSt = new E.HiveState({ expansion: nextExp, tournament: setupState.rules.tournament });
      nextSt.turn = setupState.turn;
      let dropped = 0;
      for (let i = 0; i < setupState.occupied.length; i++) {
        const cellIdx = setupState.occupied[i];
        const stack = setupState.getStack(cellIdx);
        for (let j = 0; j < stack.length; j++) {
          const pid = stack[j];
          if (E.isPieceEnabled(pid, nextSt.rules)) {
            nextSt._pushPieceOnCell(pid, cellIdx);
          } else {
            dropped++;
          }
        }
      }
      setupState = nextSt;
      if (setupSelectedId !== -1 && !E.isPieceEnabled(setupSelectedId, nextSt.rules)) setupSelectedId = -1;
      if (dropped > 0) showToast(t('setupSwitchedBase'));
      renderAll();
    });
    $('setupShareBtn').addEventListener('click', () => openQrPopup(buildShareUrl()));
    $('setupClearBtn').addEventListener('click', () => {
      setupState = new E.HiveState(setupState.rules);
      setupSelectedId = -1;
      renderAll();
    });
    $('setupResetBtn').addEventListener('click', () => {
      setupState = E.HiveState.fromPositionCode('HIVE1|Base|T|w|4,4|-|wQ@0,0;bQ@1,0;wG1@1,-1;bS1@2,0;wS1@1,1;bG1@0,1;wA1@-1,0');
      setupSelectedId = -1;
      renderAll();
    });
    $('setupCancelBtn').addEventListener('click', () => {
      mode = 'solo';
      setupState = null;
      renderAll();
    });
    $('setupStartBtn').addEventListener('click', () => {
      const v = setupState.validateSetup();
      if (!v.ok) {
        $('setupStatus').textContent = t('setupErrDisconnected');
        return;
      }
      const startSt = setupState.clone();
      setupState = null;
      startNewGame({ mode: 'solo', humanSide: startSt.turn, startState: startSt });
    });

    // Study bar
    $('studySearch').addEventListener('input', () => renderStudyDialog());
    $('studyFirstBtn').addEventListener('click', () => { stopStudyAutoPlay(); goStudyPly(0); });
    $('studyPrevBtn').addEventListener('click', () => { stopStudyAutoPlay(); goStudyPly(viewPly - 1); });
    $('studyNextBtn').addEventListener('click', () => { stopStudyAutoPlay(); goStudyPly(viewPly + 1); });
    $('studyPlayBtn').addEventListener('click', () => {
      if (studyPlayTimer) {
        stopStudyAutoPlay();
        return;
      }
      $('studyPlayBtn').setAttribute('aria-pressed', 'true');
      studyPlayTimer = setInterval(() => {
        if (viewPly >= moveHistory.length) { stopStudyAutoPlay(); return; }
        goStudyPly(viewPly + 1);
      }, 900);
    });
    $('studyEvalBtn').addEventListener('click', () => {
      if (mode === 'study' && studyGuess) return;
      evalOn = !evalOn;
      $('studyEvalBtn').setAttribute('aria-pressed', String(evalOn));
      if (evalOn) runEval();
      else { lastEval = null; renderAll(); }
    });
    $('studyGuessBtn').addEventListener('click', () => {
      studyGuess = !studyGuess;
      if (studyGuess) {
        stopStudyAutoPlay();
        if (evalOn) { studyEvalPausedByGuess = true; evalOn = false; lastEval = null; }
      } else if (studyEvalPausedByGuess) {
        evalOn = true;
        studyEvalPausedByGuess = false;
      }
      $('studyGuessBtn').setAttribute('aria-pressed', String(studyGuess));
      renderAll();
      if (evalOn && !studyGuess) runEval();
    });
    $('studyTakeoverBtn').addEventListener('click', () => {
      stopStudyAutoPlay();
      if (studyEvalPausedByGuess) { evalOn = true; studyEvalPausedByGuess = false; }
      studyGuess = false;
      returnToStudy = studyGame;
      const snap = state.clone();
      startNewGame({ mode: 'solo', humanSide: snap.turn, startState: snap });
      returnToStudy = studyGame;
      renderStatus();
    });
    $('studyShareBtn').addEventListener('click', () => copyText(buildShareUrl(), t('copiedUrl'), $('studyShareBtn')));
    $('studyListBtn').addEventListener('click', () => openStudyDialog());
    $('studyExitBtn').addEventListener('click', () => {
      stopStudyAutoPlay();
      returnToStudy = null;
      startNewGame({ mode: 'solo', rules });
    });

    // P2P dialog
    $('pvpRulesBtn').addEventListener('click', () => openPvpDialog());
    const setPvpTab = tab => {
      $('pvpTabCreate').setAttribute('aria-pressed', String(tab === 'create'));
      $('pvpTabJoin').setAttribute('aria-pressed', String(tab === 'join'));
      $('pvpTabLocal').setAttribute('aria-pressed', String(tab === 'local'));
      $('pvpPaneCreate').hidden = tab !== 'create';
      $('pvpPaneJoin').hidden = tab !== 'join';
      $('pvpPaneLocal').hidden = tab !== 'local';
    };
    $('pvpTabCreate').addEventListener('click', () => setPvpTab('create'));
    $('pvpTabJoin').addEventListener('click', () => setPvpTab('join'));
    $('pvpTabLocal').addEventListener('click', () => setPvpTab('local'));

    for (const [id, val] of [['pvpSideW', 'w'], ['pvpSideB', 'b'], ['pvpSideRand', 'rand']]) {
      $(id).addEventListener('click', () => {
        $('pvpSideW').setAttribute('aria-pressed', String(val === 'w'));
        $('pvpSideB').setAttribute('aria-pressed', String(val === 'b'));
        $('pvpSideRand').setAttribute('aria-pressed', String(val === 'rand'));
      });
    }
    $('pvpUndoConsent').addEventListener('click', () => {
      $('pvpUndoConsent').setAttribute('aria-pressed', 'true');
      $('pvpUndoNone').setAttribute('aria-pressed', 'false');
    });
    $('pvpUndoNone').addEventListener('click', () => {
      $('pvpUndoConsent').setAttribute('aria-pressed', 'false');
      $('pvpUndoNone').setAttribute('aria-pressed', 'true');
    });

    $('pvpCreateBtn').addEventListener('click', () => {
      const code = BoardPvP.generateRoomCode();
      const side = $('pvpSideW').getAttribute('aria-pressed') === 'true' ? 'w'
        : ($('pvpSideB').getAttribute('aria-pressed') === 'true' ? 'b' : 'rand');
      const exp = $('pvpExpansion').value;
      pvpRules = BoardPvP.normalizeRules({
        undo: $('pvpUndoNone').getAttribute('aria-pressed') === 'true' ? 'none' : 'consent',
        assist: $('pvpAssistSelect').value
      });
      $('pvpCreatedCode').textContent = code;
      $('pvpCreatedBox').hidden = false;
      renderQrInto($('pvpQrBox'), buildShareUrl({ room: code }));
      openOnlineSession('host', code, side, exp);
    });

    $('pvpCopyInviteBtn').addEventListener('click', () => copyText(buildShareUrl({ room: pvpRoomCode }), t('copiedUrl'), $('pvpCopyInviteBtn')));
    $('pvpActiveCopyBtn').addEventListener('click', () => copyText(buildShareUrl({ room: pvpRoomCode }), t('copiedUrl'), $('pvpActiveCopyBtn')));

    $('pvpJoinBtn').addEventListener('click', () => {
      const code = BoardPvP.sanitizeRoomCode($('pvpJoinInput').value);
      if (code.length < 4) { $('pvpLobbyStatus').textContent = t('pvpErrInvalid'); return; }
      openOnlineSession('guest', code, 'b', 'base');
    });

    $('pvpStartLocalBtn').addEventListener('click', () => {
      leavePvpIfActive();
      const exp = $('pvpLocalExpansion').value;
      pvpRules = BoardPvP.normalizeRules({ undo: 'consent', assist: $('pvpLocalAssist').value });
      $('pvpDialog').close();
      startNewGame({ mode: 'local', rules: { expansion: exp, tournament: true } });
    });

    $('pvpProposeRulesBtn').addEventListener('click', () => {
      const proposed = BoardPvP.normalizeRules({ undo: $('pvpMidUndo').value, assist: $('pvpMidAssist').value });
      if (mode === 'local') {
        pvpRules = proposed;
        $('pvpDialog').close();
        renderAll();
      } else if (pvpSession) {
        pvpSession.send({ type: 'propose-rules', rules: proposed });
        $('pvpActiveStatus').textContent = t('pvpProposeSent');
      }
    });

    $('pvpActiveDrawBtn').addEventListener('click', () => {
      if (pvpSession) {
        pvpSession.send({ type: 'draw-offer' });
        $('pvpActiveStatus').textContent = t('pvpProposeSent');
      }
    });
    $('pvpActiveRematchBtn').addEventListener('click', () => {
      if (mode === 'local') {
        startNewGame({ mode: 'local', rules });
        $('pvpDialog').close();
        return;
      }
      if (pvpSession && pvpConnected) {
        pvpSession.send({ type: 'rematch-request' });
        $('pvpActiveStatus').textContent = t('pvpProposeSent');
        showToast(t('pvpProposeSent'));
      }
    });
    let resignArmed = false;
    let resignArmTimer = null;
    const resetResignArm = () => {
      resignArmed = false;
      if (resignArmTimer) { clearTimeout(resignArmTimer); resignArmTimer = null; }
      $('pvpActiveResignBtn').textContent = t('pvpResign');
    };
    $('pvpActiveResignBtn').addEventListener('click', () => {
      if (pvpConnected && pvpRole !== 'spectator' && !resignArmed) {
        resignArmed = true;
        $('pvpActiveResignBtn').textContent = t('pvpResignConfirm');
        resignArmTimer = setTimeout(resetResignArm, 3000);
        return;
      }
      resetResignArm();
      if (pvpSession) pvpSession.send({ type: 'resign' });
      state.outcome = { winner: pvpMySide === 'w' ? 'b' : 'w', reason: 'resign' };
      if (pvpRole === 'host') broadcastSpectatorSync();
      showToast(t('pvpResignedYou'));
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpLeaveBtn').addEventListener('click', () => {
      leavePvpIfActive();
      $('pvpDialog').close();
      startNewGame({ mode: 'solo', rules });
    });

    $('pvpAcceptBtn').addEventListener('click', () => {
      $('pvpConsentBanner').hidden = true;
      if (!pvpPendingProposal || !pvpSession) return;
      const prop = pvpPendingProposal;
      pvpPendingProposal = null;
      if (prop.kind === 'rules') {
        pvpRules = prop.rules;
        pvpSession.send({ type: 'accept-rules', rules: prop.rules });
        if ($('pvpDialog').open) $('pvpDialog').close();
      } else if (prop.kind === 'draw') {
        state.outcome = { winner: 'draw', reason: 'agreement' };
        pvpSession.send({ type: 'draw-accept' });
        if (pvpRole === 'host') broadcastSpectatorSync();
        showToast(t('pvpDrawAgreed'));
      } else if (prop.kind === 'rematch') {
        if (pvpRole === 'host') {
          startNewGame({ mode: 'online', rules });
          pvpSession.send({ type: 'init', hostSide: pvpMySide, pos: baseState.exportPositionCode(), uhpMoves: [], pvpRules });
          broadcastSpectatorSync();
        } else {
          pvpSession.send({ type: 'rematch-accept' });
        }
        if ($('pvpDialog').open) $('pvpDialog').close();
      } else if (prop.kind === 'undo') {
        if (viewPly > 0) {
          moveHistory = moveHistory.slice(0, viewPly - 1);
          rebuildStateAt(moveHistory.length);
        }
        pvpSession.send({ type: 'undo-accept' });
        if (pvpRole === 'host') broadcastSpectatorSync();
      }
      renderAll();
    });

    $('pvpDeclineBtn').addEventListener('click', () => {
      $('pvpConsentBanner').hidden = true;
      pvpPendingProposal = null;
      if (pvpSession) pvpSession.send({ type: 'decline' });
    });
  }

  function openPvpDialog() {
    const active = mode === 'online' || mode === 'local';
    $('pvpLobbyPanel').hidden = active;
    $('pvpActivePanel').hidden = !active;
    if (active) {
      $('pvpActiveInfo').textContent = mode === 'online' ? `#${pvpRoomCode}` : t('modeLocal');
      $('pvpMidUndo').value = pvpRules.undo;
      $('pvpMidAssist').value = pvpRules.assist;
      $('pvpActiveStatus').textContent = '';
    }
    $('pvpDialog').showModal();
  }

  // Global error escape hatch (non-intrusive unless an uncaught runtime error occurs)
  window.addEventListener('error', () => {
    showErrorEscape();
  });
  window.addEventListener('unhandledrejection', event => {
    if (event && event.reason && event.reason.name === 'AbortError') return;
    showErrorEscape();
  });

  // Guard installed-app auto-reload while a game is in progress
  window.hiveCanApplyUpdate = () => moveHistory.length === 0 || Boolean(state.outcome);

  // Boot
  window.addEventListener('DOMContentLoaded', () => {
    if (typeof RELEASE !== 'undefined') {
      const ver = $('version');
      if (ver) ver.textContent = RELEASE;
      const av = $('activeVersion');
      if (av) av.textContent = RELEASE;
    }
    if (!loadLocalState()) rebuildStateAt(0);
    applyUrlParams();
    applyBgTheme(bgTheme, bgCustom);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.addEventListener('click', () => {
        bgTheme = sw.dataset.bgTheme;
        saveLocalState();
        applyBgTheme(bgTheme, bgCustom);
      });
    }
    const bgPicker = $('bgColorPicker');
    if (bgPicker) {
      bgPicker.addEventListener('input', () => {
        bgTheme = 'custom';
        bgCustom = bgPicker.value;
        saveLocalState();
        applyBgTheme('custom', bgCustom);
      });
    }
    initLanguageMenu();
    bindEvents();
    renderAll();
    maybeTriggerAI();
  });
})();
