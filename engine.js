'use strict';

// Hive (Base + optional PLM expansion) rules engine, UHP notation & board codec.
// Coordinate system: pointy-top axial (q, r) packed into a 128x128 grid (offset +64)
// for zero-GC O(1) neighbor lookup, Tarjan articulation points, and fast AI search.
const HiveEngine = (() => {
  const GRID_SHIFT = 7;
  const GRID_SIZE = 1 << GRID_SHIFT; // 128
  const GRID_OFFSET = 64;
  const GRID_CELLS = GRID_SIZE * GRID_SIZE; // 16384

  // Pointy-top axial directions matching UHP edge notation:
  // 0: E  (1, 0)  -> P-
  // 1: SE (0, 1)  -> P\
  // 2: SW (-1, 1) -> /P
  // 3: W  (-1, 0) -> -P
  // 4: NW (0, -1) -> \P
  // 5: NE (1, -1) -> P/
  const DIRS = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1]
  ];
  const DIR_OFFSETS = DIRS.map(([dq, dr]) => (dq << GRID_SHIFT) + dr);
  const OPP_DIR = [3, 4, 5, 0, 1, 2];

  // Piece types
  const TYPES = ['Q', 'B', 'G', 'S', 'A', 'M', 'L', 'P'];
  const TYPE_INDEX = { Q: 0, B: 1, G: 2, S: 3, A: 4, M: 5, L: 6, P: 7 };
  const BASE_COUNTS = { Q: 1, B: 2, G: 3, S: 2, A: 3, M: 0, L: 0, P: 0 };

  // Canonical 28 piece definitions (0..13 White, 14..27 Black)
  const PIECES = [];
  const PIECE_BY_NAME = Object.create(null);
  const PER_SIDE_SPECS = [
    ['Q', 0], ['B', 1], ['B', 2], ['G', 1], ['G', 2], ['G', 3],
    ['S', 1], ['S', 2], ['A', 1], ['A', 2], ['A', 3],
    ['M', 0], ['L', 0], ['P', 0]
  ];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const color = sideIdx === 0 ? 'w' : 'b';
    for (let i = 0; i < PER_SIDE_SPECS.length; i++) {
      const [type, num] = PER_SIDE_SPECS[i];
      const id = sideIdx * 14 + i;
      const name = color + type + (num ? String(num) : '');
      const def = Object.freeze({ id, color, sideIdx, type, typeIdx: TYPE_INDEX[type], num, name });
      PIECES.push(def);
      PIECE_BY_NAME[name] = def;
    }
  }
  const WHITE_QUEEN = 0;
  const BLACK_QUEEN = 14;

  function pack(q, r) {
    return ((q + GRID_OFFSET) << GRID_SHIFT) | (r + GRID_OFFSET);
  }
  function unpackQ(idx) {
    return (idx >> GRID_SHIFT) - GRID_OFFSET;
  }
  function unpackR(idx) {
    return (idx & (GRID_SIZE - 1)) - GRID_OFFSET;
  }
  function inBounds(q, r) {
    return q >= -60 && q <= 60 && r >= -60 && r <= 60;
  }
  function neighborIdx(idx, dir) {
    return idx + DIR_OFFSETS[dir];
  }
  function hexDist(q1, r1, q2, r2) {
    const dq = q1 - q2, dr = r1 - r2;
    return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) >> 1;
  }

  function defaultRules(overrides) {
    const r = {
      mosquito: false,
      ladybug: false,
      pillbug: false,
      tournament: true
    };
    if (overrides && typeof overrides === 'object') {
      if (overrides.expansion === 'plm' || overrides.plm === true) {
        r.mosquito = r.ladybug = r.pillbug = true;
      } else if (overrides.expansion === 'base') {
        r.mosquito = r.ladybug = r.pillbug = false;
      }
      if (typeof overrides.mosquito === 'boolean') r.mosquito = overrides.mosquito;
      if (typeof overrides.ladybug === 'boolean') r.ladybug = overrides.ladybug;
      if (typeof overrides.pillbug === 'boolean') r.pillbug = overrides.pillbug;
      if (typeof overrides.tournament === 'boolean') r.tournament = overrides.tournament;
    }
    return r;
  }

  function rulesToGameType(rules) {
    const ext = (rules.mosquito ? 'M' : '') + (rules.ladybug ? 'L' : '') + (rules.pillbug ? 'P' : '');
    return ext ? 'Base+' + ext : 'Base';
  }

  function gameTypeToRules(gameType, tournament = true) {
    const s = String(gameType || 'Base').trim();
    const m = /^Base(?:\+([MLP]+))?$/i.exec(s);
    if (!m) return null;
    const ext = (m[1] || '').toUpperCase();
    return defaultRules({
      mosquito: ext.includes('M'),
      ladybug: ext.includes('L'),
      pillbug: ext.includes('P'),
      tournament
    });
  }

  function isPieceEnabled(pieceId, rules) {
    const t = PIECES[pieceId].type;
    if (t === 'M') return !!rules.mosquito;
    if (t === 'L') return !!rules.ladybug;
    if (t === 'P') return !!rules.pillbug;
    return true;
  }

  // Deterministic 32-bit xorshift PRNG for Zobrist keys
  const ZOBRIST_HI = new Uint32Array(28 * 7 * 1024);
  const ZOBRIST_LO = new Uint32Array(28 * 7 * 1024);
  const ZOBRIST_SIDE_HI = 0x9e3779b9;
  const ZOBRIST_SIDE_LO = 0x7f4a7c15;
  const ZOBRIST_STUN_HI = new Uint32Array(29);
  const ZOBRIST_STUN_LO = new Uint32Array(29);
  (() => {
    let x = 0x12345678, y = 0x9abcdef0, z = 0x0fedcba9, w = 0x87654321;
    function next() {
      const t = x ^ (x << 11);
      x = y; y = z; z = w;
      w = (w ^ (w >>> 19)) ^ (t ^ (t >>> 8));
      return w >>> 0;
    }
    for (let i = 0; i < ZOBRIST_HI.length; i++) {
      ZOBRIST_HI[i] = next();
      ZOBRIST_LO[i] = next();
    }
    for (let i = 0; i < 29; i++) {
      ZOBRIST_STUN_HI[i] = next();
      ZOBRIST_STUN_LO[i] = next();
    }
  })();

  function zobristSlot(pieceId, idx, level) {
    const q = unpackQ(idx) & 31;
    const r = unpackR(idx) & 31;
    const posHash = (q << 5) | r; // 0..1023
    const lv = level < 7 ? level : 6;
    return (pieceId * 7 + lv) * 1024 + posHash;
  }

  // Reusable scratch buffers for Tarjan / BFS (single-threaded JS)
  const _disc = new Int32Array(GRID_CELLS);
  const _low = new Int32Array(GRID_CELLS);
  const _parent = new Int32Array(GRID_CELLS);
  const _artMark = new Int32Array(GRID_CELLS);
  const _visitMark = new Int32Array(GRID_CELLS);
  const _bfsQueue = new Int32Array(128);
  const _dfsCell = new Int32Array(64);
  const _dfsDir = new Int32Array(64);
  const _dfsChild = new Int32Array(64);
  let _tarjanStamp = 1;
  let _visitStamp = 1;

  function nextStamp(arr, cur) {
    if (cur >= 0x70000000) {
      arr.fill(0);
      return 1;
    }
    return cur + 1;
  }

  class HiveState {
    constructor(rules) {
      this.rules = defaultRules(rules);
      // Board representation:
      // cellHeight[idx]: stack height (0 = empty)
      // cellTop[idx]: top pieceId (-1 if empty)
      // piecePos[id]: packed idx (-1 if in hand)
      // pieceBelow[id]: pieceId directly underneath (-1 if on ground)
      // pieceLevel[id]: 0 for ground, 1 for 1st stacked, etc. (-1 if in hand)
      this.cellHeight = new Uint8Array(GRID_CELLS);
      this.cellTop = new Int8Array(GRID_CELLS);
      this.cellTop.fill(-1);
      this.piecePos = new Int32Array(28);
      this.piecePos.fill(-1);
      this.pieceBelow = new Int8Array(28);
      this.pieceBelow.fill(-1);
      this.pieceLevel = new Int8Array(28);
      this.pieceLevel.fill(-1);

      // List of currently occupied cell indices for fast iteration
      this.occupied = [];
      this.turn = 'w';
      this.ply = 0; // total plies played
      this.whiteTurns = 0;
      this.blackTurns = 0;
      this.lastMovedPiece = -1; // stunned piece ID for Pillbug rule
      this.hashHi = 0;
      this.hashLo = 0;
      this.undoStack = [];
      this.repCounts = Object.create(null);
      this.outcome = null; // null | { winner: 'w'|'b'|'draw', reason: string }
    }

    clone() {
      const s = new HiveState(this.rules);
      s.cellHeight.set(this.cellHeight);
      s.cellTop.set(this.cellTop);
      s.piecePos.set(this.piecePos);
      s.pieceBelow.set(this.pieceBelow);
      s.pieceLevel.set(this.pieceLevel);
      s.occupied = this.occupied.slice();
      s.turn = this.turn;
      s.ply = this.ply;
      s.whiteTurns = this.whiteTurns;
      s.blackTurns = this.blackTurns;
      s.lastMovedPiece = this.lastMovedPiece;
      s.hashHi = this.hashHi;
      s.hashLo = this.hashLo;
      s.repCounts = Object.assign(Object.create(null), this.repCounts);
      s.outcome = this.outcome ? { ...this.outcome } : null;
      return s;
    }

    _togglePieceHash(pieceId, idx, level) {
      const slot = zobristSlot(pieceId, idx, level);
      this.hashHi = (this.hashHi ^ ZOBRIST_HI[slot]) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_LO[slot]) >>> 0;
    }

    _toggleStunHash(pieceId) {
      const k = pieceId + 1; // 0..28
      this.hashHi = (this.hashHi ^ ZOBRIST_STUN_HI[k]) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_STUN_LO[k]) >>> 0;
    }

    _pushPieceOnCell(pieceId, idx) {
      const h = this.cellHeight[idx];
      const prevTop = this.cellTop[idx];
      this.piecePos[pieceId] = idx;
      this.pieceBelow[pieceId] = prevTop;
      this.pieceLevel[pieceId] = h;
      this.cellTop[idx] = pieceId;
      this.cellHeight[idx] = h + 1;
      if (h === 0) this.occupied.push(idx);
      this._togglePieceHash(pieceId, idx, h);
    }

    _popPieceFromCell(pieceId) {
      const idx = this.piecePos[pieceId];
      const level = this.pieceLevel[pieceId];
      const below = this.pieceBelow[pieceId];
      this._togglePieceHash(pieceId, idx, level);
      this.cellHeight[idx] = level;
      this.cellTop[idx] = below;
      this.piecePos[pieceId] = -1;
      this.pieceBelow[pieceId] = -1;
      this.pieceLevel[pieceId] = -1;
      if (level === 0) {
        const pos = this.occupied.indexOf(idx);
        if (pos >= 0) {
          this.occupied[pos] = this.occupied[this.occupied.length - 1];
          this.occupied.pop();
        }
      }
      return idx;
    }

    getStack(idx) {
      const out = [];
      let p = this.cellTop[idx];
      while (p !== -1) {
        out.push(p);
        p = this.pieceBelow[p];
      }
      out.reverse();
      return out;
    }

    queenOnBoard(color) {
      return this.piecePos[color === 'w' ? WHITE_QUEEN : BLACK_QUEEN] !== -1;
    }

    queenSurroundedCount(color) {
      const qId = color === 'w' ? WHITE_QUEEN : BLACK_QUEEN;
      const idx = this.piecePos[qId];
      if (idx === -1) return 0;
      let n = 0;
      for (let d = 0; d < 6; d++) {
        if (this.cellHeight[idx + DIR_OFFSETS[d]] > 0) n++;
      }
      return n;
    }

    // Translation-invariant canonical position key for repetition detection
    canonicalKey() {
      if (this.occupied.length === 0) return this.turn + '|empty';
      let minQ = 999, minR = 999;
      for (let i = 0; i < this.occupied.length; i++) {
        const idx = this.occupied[i];
        const q = unpackQ(idx), r = unpackR(idx);
        if (q < minQ || (q === minQ && r < minR)) {
          minQ = q; minR = r;
        }
      }
      const parts = [];
      for (let id = 0; id < 28; id++) {
        const idx = this.piecePos[id];
        if (idx !== -1) {
          parts.push(id + ':' + (unpackQ(idx) - minQ) + ',' + (unpackR(idx) - minR) + ',' + this.pieceLevel[id]);
        }
      }
      return this.turn + '|' + this.lastMovedPiece + '|' + parts.join(';');
    }

    // Compute articulation points of occupied cells using iterative Tarjan DFS.
    // Returns stamp value `mark`: a cell `idx` is an articulation point iff `_artMark[idx] === mark`.
    computeArticulationPoints() {
      const n = this.occupied.length;
      _tarjanStamp = nextStamp(_artMark, _tarjanStamp);
      const stamp = _tarjanStamp;
      if (n <= 2) return stamp; // 0, 1, or 2 cells have no articulation points

      _visitStamp = nextStamp(_visitMark, _visitStamp);
      const vStamp = _visitStamp;

      const root = this.occupied[0];
      let timer = 1;
      _visitMark[root] = vStamp;
      _disc[root] = _low[root] = timer++;
      _parent[root] = -1;

      let sp = 0;
      _dfsCell[0] = root;
      _dfsDir[0] = 0;
      _dfsChild[0] = 0;

      while (sp >= 0) {
        const u = _dfsCell[sp];
        const d = _dfsDir[sp];
        if (d < 6) {
          _dfsDir[sp] = d + 1;
          const v = u + DIR_OFFSETS[d];
          if (this.cellHeight[v] === 0) continue;
          if (_visitMark[v] !== vStamp) {
            _visitMark[v] = vStamp;
            _disc[v] = _low[v] = timer++;
            _parent[v] = u;
            _dfsChild[sp]++;
            sp++;
            _dfsCell[sp] = v;
            _dfsDir[sp] = 0;
            _dfsChild[sp] = 0;
          } else if (v !== _parent[u]) {
            if (_disc[v] < _low[u]) _low[u] = _disc[v];
          }
        } else {
          const children = _dfsChild[sp];
          const p = _parent[u];
          sp--;
          if (p === -1) {
            if (children > 1) _artMark[u] = stamp;
          } else {
            if (_low[u] < _low[p]) _low[p] = _low[u];
            if (_low[u] >= _disc[p] && _parent[p] !== -1) {
              _artMark[p] = stamp;
            }
          }
        }
      }
      return stamp;
    }

    isConnected() {
      const n = this.occupied.length;
      if (n <= 1) return true;
      _visitStamp = nextStamp(_visitMark, _visitStamp);
      const vStamp = _visitStamp;
      let head = 0, tail = 0;
      const start = this.occupied[0];
      _visitMark[start] = vStamp;
      _bfsQueue[tail++] = start;
      while (head < tail) {
        const u = _bfsQueue[head++];
        for (let d = 0; d < 6; d++) {
          const v = u + DIR_OFFSETS[d];
          if (this.cellHeight[v] > 0 && _visitMark[v] !== vStamp) {
            _visitMark[v] = vStamp;
            _bfsQueue[tail++] = v;
          }
        }
      }
      return tail === n;
    }

    // Check if ground-level slide from `from` to `to` (in direction `d`) is legal,
    // assuming `ignoreCell` is treated as having height 0 (the moving piece's origin).
    _canGroundSlide(from, d, ignoreCell) {
      const to = from + DIR_OFFSETS[d];
      if (to !== ignoreCell && this.cellHeight[to] > 0) return false;
      const s1 = from + DIR_OFFSETS[(d + 1) % 6];
      const s2 = from + DIR_OFFSETS[(d + 5) % 6];
      const o1 = s1 !== ignoreCell && this.cellHeight[s1] > 0;
      const o2 = s2 !== ignoreCell && this.cellHeight[s2] > 0;
      return o1 !== o2; // Freedom to move + constant contact
    }

    // Beetle/Ladybug/Pillbug height-aware gate check from `from` (at level `zFrom`) to `to` (landing at `zTo`)
    _canStepHeight(from, d, zFrom, zTo, ignoreCell) {
      const hMove = zFrom > zTo ? zFrom : zTo;
      const s1 = from + DIR_OFFSETS[(d + 1) % 6];
      const s2 = from + DIR_OFFSETS[(d + 5) % 6];
      const h1 = s1 === ignoreCell ? 0 : this.cellHeight[s1];
      const h2 = s2 === ignoreCell ? 0 : this.cellHeight[s2];
      if (h1 > hMove && h2 > hMove) return false; // Blocked by tall gate
      if (zFrom === 0 && zTo === 0) {
        return h1 > 0 || h2 > 0; // Ground slide requires contact
      }
      return true;
    }

    _genQueenMoves(pieceId, from, out) {
      for (let d = 0; d < 6; d++) {
        if (this._canGroundSlide(from, d, from)) {
          out.push({ type: 'move', pieceId, from, to: from + DIR_OFFSETS[d] });
        }
      }
    }

    _genBeetleMoves(pieceId, from, out) {
      const zFrom = this.cellHeight[from] - 1;
      for (let d = 0; d < 6; d++) {
        const to = from + DIR_OFFSETS[d];
        const zTo = this.cellHeight[to];
        if (this._canStepHeight(from, d, zFrom, zTo, -1)) {
          out.push({ type: 'move', pieceId, from, to });
        }
      }
    }

    _genGrasshopperMoves(pieceId, from, out) {
      for (let d = 0; d < 6; d++) {
        const step = DIR_OFFSETS[d];
        let cur = from + step;
        if (this.cellHeight[cur] === 0) continue;
        while (this.cellHeight[cur] > 0) cur += step;
        out.push({ type: 'move', pieceId, from, to: cur });
      }
    }

    _genSpiderMoves(pieceId, from, out) {
      const dests = new Set();
      for (let d1 = 0; d1 < 6; d1++) {
        if (!this._canGroundSlide(from, d1, from)) continue;
        const p1 = from + DIR_OFFSETS[d1];
        for (let d2 = 0; d2 < 6; d2++) {
          const p2 = p1 + DIR_OFFSETS[d2];
          if (p2 === from) continue;
          if (!this._canGroundSlide(p1, d2, from)) continue;
          for (let d3 = 0; d3 < 6; d3++) {
            const p3 = p2 + DIR_OFFSETS[d3];
            if (p3 === from || p3 === p1) continue;
            if (!this._canGroundSlide(p2, d3, from)) continue;
            dests.add(p3);
          }
        }
      }
      for (const to of dests) {
        out.push({ type: 'move', pieceId, from, to });
      }
    }

    _genAntMoves(pieceId, from, out) {
      _visitStamp = nextStamp(_visitMark, _visitStamp);
      const vStamp = _visitStamp;
      _visitMark[from] = vStamp;
      let head = 0, tail = 0;
      _bfsQueue[tail++] = from;
      while (head < tail) {
        const u = _bfsQueue[head++];
        for (let d = 0; d < 6; d++) {
          const v = u + DIR_OFFSETS[d];
          if (_visitMark[v] === vStamp) continue;
          if (this._canGroundSlide(u, d, from)) {
            _visitMark[v] = vStamp;
            _bfsQueue[tail++] = v;
            out.push({ type: 'move', pieceId, from, to: v });
          }
        }
      }
    }

    _genLadybugMoves(pieceId, from, out) {
      const dests = new Set();
      for (let d1 = 0; d1 < 6; d1++) {
        const p1 = from + DIR_OFFSETS[d1];
        const h1 = this.cellHeight[p1];
        if (h1 === 0) continue;
        if (!this._canStepHeight(from, d1, 0, h1, from)) continue;
        for (let d2 = 0; d2 < 6; d2++) {
          const p2 = p1 + DIR_OFFSETS[d2];
          if (p2 === from) continue;
          const h2 = this.cellHeight[p2];
          if (h2 === 0) continue;
          if (!this._canStepHeight(p1, d2, h1, h2, from)) continue;
          for (let d3 = 0; d3 < 6; d3++) {
            const p3 = p2 + DIR_OFFSETS[d3];
            if (p3 === from || this.cellHeight[p3] > 0) continue;
            if (!this._canStepHeight(p2, d3, h2, 0, from)) continue;
            dests.add(p3);
          }
        }
      }
      for (const to of dests) {
        out.push({ type: 'move', pieceId, from, to });
      }
    }

    _genPillbugWarps(actorPos, artStamp, seenWarpKeys, out) {
      // Find empty destinations adjacent to actorPos that can be climbed down to
      const emptyDests = [];
      for (let d = 0; d < 6; d++) {
        const dest = actorPos + DIR_OFFSETS[d];
        if (this.cellHeight[dest] !== 0) continue;
        // Gate check climbing down from level 1 on actorPos to level 0 on dest
        if (this._canStepHeight(actorPos, d, 1, 0, -1)) {
          emptyDests.push(dest);
        }
      }
      if (emptyDests.length === 0) return;

      for (let d = 0; d < 6; d++) {
        const fromCell = actorPos + DIR_OFFSETS[d];
        if (this.cellHeight[fromCell] !== 1) continue; // Cannot warp stacked pieces
        const targetId = this.cellTop[fromCell];
        if (targetId === this.lastMovedPiece) continue; // Stunned piece cannot be warped
        if (_artMark[fromCell] === artStamp) continue; // Lifting target would break One Hive
        // Gate check climbing up from fromCell (level 0) onto actorPos (level 1), direction OPP_DIR[d]
        if (!this._canStepHeight(fromCell, OPP_DIR[d], 0, 1, fromCell)) continue;

        for (let j = 0; j < emptyDests.length; j++) {
          const to = emptyDests[j];
          const key = (targetId << 14) | to;
          if (seenWarpKeys.has(key)) continue;
          seenWarpKeys.add(key);
          out.push({ type: 'move', pieceId: targetId, from: fromCell, to, warpBy: this.cellTop[actorPos] });
        }
      }
    }

    _genMosquitoMoves(pieceId, from, out) {
      if (this.pieceLevel[pieceId] > 0) {
        this._genBeetleMoves(pieceId, from, out);
        return;
      }
      let mask = 0;
      for (let d = 0; d < 6; d++) {
        const nb = from + DIR_OFFSETS[d];
        if (this.cellHeight[nb] === 0) continue;
        const topType = PIECES[this.cellTop[nb]].typeIdx;
        mask |= (1 << topType);
      }
      if (mask === 0) return;
      const dests = new Set();
      const tmp = [];
      if (mask & (1 << TYPE_INDEX.Q)) this._genQueenMoves(pieceId, from, tmp);
      if (mask & (1 << TYPE_INDEX.P)) this._genQueenMoves(pieceId, from, tmp);
      if (mask & (1 << TYPE_INDEX.B)) this._genBeetleMoves(pieceId, from, tmp);
      if (mask & (1 << TYPE_INDEX.G)) this._genGrasshopperMoves(pieceId, from, tmp);
      if (mask & (1 << TYPE_INDEX.S)) this._genSpiderMoves(pieceId, from, tmp);
      if (mask & (1 << TYPE_INDEX.A)) this._genAntMoves(pieceId, from, tmp);
      if (mask & (1 << TYPE_INDEX.L)) this._genLadybugMoves(pieceId, from, tmp);
      for (let i = 0; i < tmp.length; i++) {
        const m = tmp[i];
        if (!dests.has(m.to)) {
          dests.add(m.to);
          out.push(m);
        }
      }
    }

    // Generate all legal moves for the current side.
    // options.canonicalPly1: if true, collapses ply-1 rotation symmetry to (1,0) only (for AI).
    generateMoves(options) {
      if (this.outcome) return [];
      const canonicalPly1 = !!(options && options.canonicalPly1);
      const side = this.turn;
      const sideIdx = side === 'w' ? 0 : 1;
      const startId = sideIdx * 14;
      const sideTurns = side === 'w' ? this.whiteTurns : this.blackTurns;
      const queenPlaced = this.queenOnBoard(side);
      const mustPlaceQueen = !queenPlaced && sideTurns >= 3;
      const forbidQueen = this.rules.tournament && sideTurns === 0;

      const moves = [];

      // 1. Collect unplaced piece representatives (lowest number per type)
      const handReps = [];
      const seenType = new Uint8Array(8);
      for (let i = 0; i < 14; i++) {
        const id = startId + i;
        if (!isPieceEnabled(id, this.rules)) continue;
        if (this.piecePos[id] !== -1) continue;
        const tIdx = PIECES[id].typeIdx;
        if (mustPlaceQueen && tIdx !== TYPE_INDEX.Q) continue;
        if (forbidQueen && tIdx === TYPE_INDEX.Q) continue;
        if (seenType[tIdx]) continue;
        seenType[tIdx] = 1;
        handReps.push(id);
      }

      // 2. Placement moves
      if (handReps.length > 0) {
        if (this.occupied.length === 0) {
          const origin = pack(0, 0);
          for (let i = 0; i < handReps.length; i++) {
            moves.push({ type: 'place', pieceId: handReps[i], from: -1, to: origin });
          }
          return moves;
        }
        if (this.occupied.length === 1) {
          const only = this.occupied[0];
          const maxD = canonicalPly1 ? 1 : 6;
          for (let d = 0; d < maxD; d++) {
            const to = only + DIR_OFFSETS[d];
            for (let i = 0; i < handReps.length; i++) {
              moves.push({ type: 'place', pieceId: handReps[i], from: -1, to });
            }
          }
          return moves;
        }

        // General placement: empty hex adjacent to friendly top piece & not adjacent to enemy top piece
        _visitStamp = nextStamp(_visitMark, _visitStamp);
        const vStamp = _visitStamp;
        const placeCells = [];
        for (let i = 0; i < this.occupied.length; i++) {
          const cell = this.occupied[i];
          if (PIECES[this.cellTop[cell]].color !== side) continue;
          for (let d = 0; d < 6; d++) {
            const cand = cell + DIR_OFFSETS[d];
            if (this.cellHeight[cand] > 0 || _visitMark[cand] === vStamp) continue;
            _visitMark[cand] = vStamp;
            let enemyAdj = false;
            for (let d2 = 0; d2 < 6; d2++) {
              const nb = cand + DIR_OFFSETS[d2];
              if (this.cellHeight[nb] > 0 && PIECES[this.cellTop[nb]].color !== side) {
                enemyAdj = true;
                break;
              }
            }
            if (!enemyAdj) placeCells.push(cand);
          }
        }
        for (let c = 0; c < placeCells.length; c++) {
          const to = placeCells[c];
          for (let i = 0; i < handReps.length; i++) {
            moves.push({ type: 'place', pieceId: handReps[i], from: -1, to });
          }
        }
      }

      // 3. Movement moves (only if own Queen is on the board)
      if (queenPlaced && !mustPlaceQueen) {
        const artStamp = this.computeArticulationPoints();
        const seenWarpKeys = new Set();

        for (let i = 0; i < this.occupied.length; i++) {
          const cell = this.occupied[i];
          const topId = this.cellTop[cell];
          if (PIECES[topId].color !== side) continue;
          if (topId === this.lastMovedPiece) continue; // Stunned

          const type = PIECES[topId].type;
          const isStacked = this.cellHeight[cell] > 1;
          const canLift = isStacked || _artMark[cell] !== artStamp;

          // Pillbug / Mosquito-adjacent-to-Pillbug special ability (even if cell is articulation point!)
          if (!isStacked) {
            let canWarp = (type === 'P');
            if (!canWarp && type === 'M') {
              for (let d = 0; d < 6; d++) {
                const nb = cell + DIR_OFFSETS[d];
                if (this.cellHeight[nb] > 0 && PIECES[this.cellTop[nb]].type === 'P') {
                  canWarp = true;
                  break;
                }
              }
            }
            if (canWarp) {
              this._genPillbugWarps(cell, artStamp, seenWarpKeys, moves);
            }
          }

          if (!canLift) continue;

          if (type === 'Q' || type === 'P') this._genQueenMoves(topId, cell, moves);
          else if (type === 'B') this._genBeetleMoves(topId, cell, moves);
          else if (type === 'G') this._genGrasshopperMoves(topId, cell, moves);
          else if (type === 'S') this._genSpiderMoves(topId, cell, moves);
          else if (type === 'A') this._genAntMoves(topId, cell, moves);
          else if (type === 'L') this._genLadybugMoves(topId, cell, moves);
          else if (type === 'M') this._genMosquitoMoves(topId, cell, moves);
        }
      }

      // 4. Auto-pass if no legal placement or movement exists
      if (moves.length === 0) {
        moves.push({ type: 'pass', pieceId: -1, from: -1, to: -1 });
      }
      return moves;
    }

    // Fast apply move with undo record (for AI search and game play)
    makeMove(move, trackRepetition = true) {
      const prevStun = this.lastMovedPiece;
      const prevOutcome = this.outcome;
      const prevTurn = this.turn;
      const prevWhiteTurns = this.whiteTurns;
      const prevBlackTurns = this.blackTurns;
      let repKey = null;

      this._toggleStunHash(prevStun);

      if (move.type === 'place') {
        this._pushPieceOnCell(move.pieceId, move.to);
        this.lastMovedPiece = move.pieceId;
      } else if (move.type === 'move') {
        this._popPieceFromCell(move.pieceId);
        this._pushPieceOnCell(move.pieceId, move.to);
        this.lastMovedPiece = move.pieceId;
      } else {
        // pass
        this.lastMovedPiece = -1;
      }

      this._toggleStunHash(this.lastMovedPiece);
      this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;

      if (prevTurn === 'w') this.whiteTurns++;
      else this.blackTurns++;
      this.ply++;
      this.turn = prevTurn === 'w' ? 'b' : 'w';

      // Check win/draw
      const wSur = this.queenSurroundedCount('w') === 6;
      const bSur = this.queenSurroundedCount('b') === 6;
      if (wSur && bSur) {
        this.outcome = { winner: 'draw', reason: 'both_surrounded' };
      } else if (bSur) {
        this.outcome = { winner: 'w', reason: 'queen_surrounded' };
      } else if (wSur) {
        this.outcome = { winner: 'b', reason: 'queen_surrounded' };
      } else if (trackRepetition) {
        repKey = this.canonicalKey();
        const cnt = (this.repCounts[repKey] || 0) + 1;
        this.repCounts[repKey] = cnt;
        if (cnt >= 3) {
          this.outcome = { winner: 'draw', reason: 'repetition' };
        }
      }

      this.undoStack.push({ move, prevStun, prevOutcome, prevTurn, prevWhiteTurns, prevBlackTurns, repKey });
    }

    undoMove() {
      const rec = this.undoStack.pop();
      if (!rec) return null;
      const { move, prevStun, prevOutcome, prevTurn, prevWhiteTurns, prevBlackTurns, repKey } = rec;

      if (repKey) {
        this.repCounts[repKey]--;
        if (this.repCounts[repKey] <= 0) delete this.repCounts[repKey];
      }

      this._toggleStunHash(this.lastMovedPiece);
      this.hashHi = (this.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
      this.hashLo = (this.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;

      if (move.type === 'place') {
        this._popPieceFromCell(move.pieceId);
      } else if (move.type === 'move') {
        this._popPieceFromCell(move.pieceId);
        this._pushPieceOnCell(move.pieceId, move.from);
      }

      this.lastMovedPiece = prevStun;
      this._toggleStunHash(prevStun);
      this.turn = prevTurn;
      this.whiteTurns = prevWhiteTurns;
      this.blackTurns = prevBlackTurns;
      this.ply--;
      this.outcome = prevOutcome;
      return move;
    }

    // Format a move in official UHP MoveString notation BEFORE applying it on `this` state
    formatMoveUHP(move) {
      if (move.type === 'pass') return 'pass';
      const pName = PIECES[move.pieceId].name;
      if (this.occupied.length === 0) return pName;

      // If destination is occupied (Beetle/Mosquito climbing on top), reference the current top piece at `to`
      if (this.cellHeight[move.to] > 0) {
        return pName + ' ' + PIECES[this.cellTop[move.to]].name;
      }

      // Otherwise find an adjacent occupied cell (ignoring `move.from` if height === 1)
      for (let d = 0; d < 6; d++) {
        const nb = move.to + DIR_OFFSETS[d];
        if (nb === move.from && this.cellHeight[nb] === 1) continue;
        if (this.cellHeight[nb] === 0) continue;
        // Pick the bottom-most or top-most piece? UHP references the top piece (or ground piece if stacked).
        // Using top piece (or below if moving off it) is standard and unambiguous in UHP.
        const refId = (nb === move.from) ? this.pieceBelow[move.pieceId] : this.cellTop[nb];
        const refName = PIECES[refId].name;
        // `to` is in direction `OPP_DIR[d]` from `nb`!
        const relDir = OPP_DIR[d];
        // 0: E (P-), 1: SE (P\), 2: SW (/P), 3: W (-P), 4: NW (\P), 5: NE (P/)
        if (relDir === 0) return pName + ' ' + refName + '-';
        if (relDir === 1) return pName + ' ' + refName + '\\';
        if (relDir === 2) return pName + ' /' + refName;
        if (relDir === 3) return pName + ' -' + refName;
        if (relDir === 4) return pName + ' \\' + refName;
        return pName + ' ' + refName + '/';
      }
      return pName;
    }

    // Parse a UHP MoveString on `this` state and match against legal moves
    parseMoveUHP(str) {
      const s = String(str || '').trim();
      if (!s) return null;
      const legal = this.generateMoves();
      if (s.toLowerCase() === 'pass') {
        return legal.find(m => m.type === 'pass') || null;
      }
      const tokens = s.split(/\s+/);
      const pieceDef = PIECE_BY_NAME[tokens[0]];
      if (!pieceDef) return null;

      if (tokens.length === 1) {
        return legal.find(m => m.type === 'place' && m.pieceId === pieceDef.id) || null;
      }

      const refTok = tokens[1];
      let refName = refTok;
      let relDir = -1; // -1 = on top of refName
      if (refTok.startsWith('-')) { relDir = 3; refName = refTok.slice(1); }
      else if (refTok.startsWith('\\')) { relDir = 4; refName = refTok.slice(1); }
      else if (refTok.startsWith('/')) { relDir = 2; refName = refTok.slice(1); }
      else if (refTok.endsWith('-')) { relDir = 0; refName = refTok.slice(0, -1); }
      else if (refTok.endsWith('\\')) { relDir = 1; refName = refTok.slice(0, -1); }
      else if (refTok.endsWith('/')) { relDir = 5; refName = refTok.slice(0, -1); }

      const refDef = PIECE_BY_NAME[refName];
      if (!refDef) return null;
      const refPos = this.piecePos[refDef.id];
      if (refPos === -1) return null;

      const targetPos = relDir === -1 ? refPos : refPos + DIR_OFFSETS[relDir];
      // Match exact pieceId first, or allow equivalent unplaced piece of same type/color
      let hit = legal.find(m => m.pieceId === pieceDef.id && m.to === targetPos);
      if (!hit && this.piecePos[pieceDef.id] === -1) {
        hit = legal.find(m => m.type === 'place' && PIECES[m.pieceId].color === pieceDef.color && PIECES[m.pieceId].type === pieceDef.type && m.to === targetPos);
      }
      return hit || null;
    }

    // Export full UHP GameString: GameType;GameState;TurnString;Move1;Move2;...
    exportUHP(uhpMoves) {
      const gt = rulesToGameType(this.rules);
      let gs = 'InProgress';
      if (this.ply === 0) gs = 'NotStarted';
      else if (this.outcome) {
        if (this.outcome.winner === 'w') gs = 'WhiteWins';
        else if (this.outcome.winner === 'b') gs = 'BlackWins';
        else gs = 'Draw';
      }
      const turnNum = this.turn === 'w' ? this.whiteTurns + 1 : this.blackTurns + 1;
      const turnStr = (this.turn === 'w' ? 'White' : 'Black') + '[' + turnNum + ']';
      const base = [gt, gs, turnStr];
      if (uhpMoves && uhpMoves.length) base.push(...uhpMoves);
      return base.join(';');
    }

    // Export compact Position Code for URL sharing & Endgame Setup:
    // HIVE1|<GameType>|<T|C>|<turn>|<wT>,<bT>|<stun>|<piece@q,r,lv;...>
    exportPositionCode() {
      const gt = rulesToGameType(this.rules);
      const trn = this.rules.tournament ? 'T' : 'C';
      const stun = this.lastMovedPiece >= 0 ? PIECES[this.lastMovedPiece].name : '-';
      // Normalize coordinates around (0,0) using centroid or first piece so URLs stay short
      const items = [];
      for (let i = 0; i < this.occupied.length; i++) {
        const idx = this.occupied[i];
        const stack = this.getStack(idx);
        const q = unpackQ(idx), r = unpackR(idx);
        items.push(stack.map(id => PIECES[id].name).join('+') + '@' + q + ',' + r);
      }
      items.sort();
      return ['HIVE1', gt, trn, this.turn, this.whiteTurns + ',' + this.blackTurns, stun, items.join(';')].join('|');
    }

    static fromPositionCode(code) {
      const s = String(code || '').trim();
      if (!s.startsWith('HIVE1|')) return null;
      const parts = s.split('|');
      if (parts.length < 7) return null;
      const rules = gameTypeToRules(parts[1], parts[2] !== 'C');
      if (!rules) return null;
      const turn = parts[3] === 'b' ? 'b' : 'w';
      const [wtStr, btStr] = parts[4].split(',');
      const wt = Math.max(0, parseInt(wtStr, 10) || 0);
      const bt = Math.max(0, parseInt(btStr, 10) || 0);
      const stunDef = parts[5] && parts[5] !== '-' ? PIECE_BY_NAME[parts[5]] : null;

      const st = new HiveState(rules);
      st.turn = turn;
      st.whiteTurns = wt;
      st.blackTurns = bt;
      st.ply = wt + bt;

      const body = parts[6];
      if (body) {
        for (const entry of body.split(';')) {
          if (!entry) continue;
          const [namesPart, coordPart] = entry.split('@');
          if (!namesPart || !coordPart) return null;
          const [qStr, rStr] = coordPart.split(',');
          const q = parseInt(qStr, 10), r = parseInt(rStr, 10);
          if (!Number.isInteger(q) || !Number.isInteger(r) || !inBounds(q, r)) return null;
          const idx = pack(q, r);
          for (const nm of namesPart.split('+')) {
            const def = PIECE_BY_NAME[nm];
            if (!def || !isPieceEnabled(def.id, rules) || st.piecePos[def.id] !== -1) return null;
            st._pushPieceOnCell(def.id, idx);
          }
        }
      }
      if (stunDef && st.piecePos[stunDef.id] !== -1) {
        st.lastMovedPiece = stunDef.id;
        st._toggleStunHash(stunDef.id);
      }
      if (turn === 'b') {
        st.hashHi = (st.hashHi ^ ZOBRIST_SIDE_HI) >>> 0;
        st.hashLo = (st.hashLo ^ ZOBRIST_SIDE_LO) >>> 0;
      }
      const wSur = st.queenSurroundedCount('w') === 6;
      const bSur = st.queenSurroundedCount('b') === 6;
      if (wSur && bSur) st.outcome = { winner: 'draw', reason: 'both_surrounded' };
      else if (bSur) st.outcome = { winner: 'w', reason: 'queen_surrounded' };
      else if (wSur) st.outcome = { winner: 'b', reason: 'queen_surrounded' };
      st.repCounts[st.canonicalKey()] = 1;
      return st;
    }

    // Import either a HIVE1 Position Code, a UHP GameString, or raw UHP move list
    static parseImport(rawText, fallbackRules) {
      const text = String(rawText || '').trim();
      if (!text) return null;

      // 1. Direct HIVE1 position code
      if (text.startsWith('HIVE1|')) {
        const st = HiveState.fromPositionCode(text.split(/\r?\n/)[0].trim());
        if (!st) return null;
        return { kind: 'position', state: st, rules: { ...st.rules }, moves: [], uhpMoves: [] };
      }

      // 2. UHP GameString (contains ';' with Base...)
      let rules = defaultRules(fallbackRules);
      let moveTokens = [];
      const singleLine = text.replace(/\r?\n/g, ';').trim();
      if (/^Base(?:\+[MLP]+)?;/i.test(singleLine)) {
        const parts = singleLine.split(';').map(x => x.trim()).filter(Boolean);
        const parsedRules = gameTypeToRules(parts[0], true);
        if (!parsedRules) return null;
        rules = parsedRules;
        // parts[1] = GameState, parts[2] = TurnString, parts[3..] = moves
        moveTokens = parts.slice(3);
      } else {
        // 3. Raw move list (one per line or semicolon-separated, optional "1. " prefixes)
        const lines = text.split(/[;\r\n]+/).map(l => l.replace(/^\d+\.\s*/, '').trim()).filter(Boolean);
        // Check if any token contains PLM pieces to auto-enable rules
        const hasM = lines.some(l => /\b[wb]M\b/.test(l));
        const hasL = lines.some(l => /\b[wb]L\b/.test(l));
        const hasP = lines.some(l => /\b[wb]P\b/.test(l));
        if (hasM || hasL || hasP) {
          rules = defaultRules({ ...rules, mosquito: rules.mosquito || hasM, ladybug: rules.ladybug || hasL, pillbug: rules.pillbug || hasP });
        }
        // If first or second move places Queen, allow non-tournament
        if (lines[0] && /^wQ(\s|$)/.test(lines[0])) rules.tournament = false;
        if (lines[1] && /^bQ(\s|$)/.test(lines[1])) rules.tournament = false;
        moveTokens = lines;
      }

      // Auto-relax tournament rule if move 1 or 2 is a Queen placement in UHP string
      if (moveTokens[0] && /^wQ(\s|$)/.test(moveTokens[0])) rules.tournament = false;
      if (moveTokens[1] && /^bQ(\s|$)/.test(moveTokens[1])) rules.tournament = false;

      const st = new HiveState(rules);
      const moves = [];
      const uhpMoves = [];
      for (const tok of moveTokens) {
        const mv = st.parseMoveUHP(tok);
        if (!mv) return null;
        const formatted = st.formatMoveUHP(mv);
        st.makeMove(mv, true);
        moves.push(mv);
        uhpMoves.push(formatted);
      }
      return { kind: 'game', state: st, rules: { ...rules }, moves, uhpMoves };
    }

    validateSetup() {
      if (this.occupied.length === 0) return { ok: true };
      if (!this.isConnected()) return { ok: false, error: 'disconnected' };
      return { ok: true };
    }
  }

  return {
    GRID_SHIFT,
    GRID_SIZE,
    GRID_OFFSET,
    DIRS,
    DIR_OFFSETS,
    OPP_DIR,
    TYPES,
    TYPE_INDEX,
    PIECES,
    PIECE_BY_NAME,
    WHITE_QUEEN,
    BLACK_QUEEN,
    pack,
    unpackQ,
    unpackR,
    inBounds,
    neighborIdx,
    hexDist,
    defaultRules,
    rulesToGameType,
    gameTypeToRules,
    isPieceEnabled,
    HiveState
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HiveEngine;
}
