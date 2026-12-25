/* ============================================================
   타일ON (TILE ON) — rules engine, validator, solver & AI
   Pure JS, no DOM. Browser: globalThis.TileOnEngine
   Node: module.exports (unit tests)
   © DAONSOFT · 106 tiles · 4 colors × 1~13 × 2 sets + 2 jokers
   ============================================================ */
(function (root) {
  'use strict';

  const COLORS = ['red', 'blue', 'orange', 'black'];
  const COLOR_PREFIX = { red: 'r', blue: 'b', orange: 'o', black: 'k' };
  const COLOR_INDEX = { red: 0, blue: 1, orange: 2, black: 3 };
  const COLOR_HEX = { red: '#D9383A', blue: '#1E64D8', orange: '#E58A13', black: '#252A34', joker: '#B78A3C' };
  const COLOR_MARK = { red: 'circle', blue: 'square', orange: 'triangle', black: 'diamond', joker: 'star' };
  const JOKER_IDX = 52;
  const JOKER_PENALTY = 30;
  const MELD_MIN = 30;
  const HAND_SIZE = 14;
  const NKEYS = 53;
  const AI_KEYS = ['ai1', 'ai2', 'ai3'];
  const SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I·O·0·1 (hard to misread)

  /* ---------------- Seeds (same seed = same deal everywhere) ---------------- */
  function normalizeSeed(s) {
    const v = String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    return v.length >= 4 ? v : null;
  }
  function seedHash(str) { // FNV-1a 32-bit
    const s = String(str).toUpperCase();
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0) || 1;
  }
  function makeSeedCode(rng) {
    const r = rng || Math.random;
    let out = '';
    for (let i = 0; i < 4; i++) out += SEED_CHARS.charAt(Math.floor(r() * SEED_CHARS.length));
    return out;
  }

  /* ---------------- Player configs ---------------- */
  function defaultPlayers(n) {
    const out = [{ key: 'me', isHuman: true }];
    for (let i = 1; i < n; i++) out.push({ key: 'ai' + i, isHuman: false });
    return out;
  }
  // mode 'ai' · 'pass' (pass & play, optional AI mix) · 'seed' (1:1 seeded challenge)
  function buildPlayers(opts) {
    opts = opts || {};
    const mode = opts.mode || 'ai';
    const count = Math.max(2, Math.min(4, opts.count || 4));
    const aiMix = Math.max(0, Math.min(Math.max(0, count - 2), opts.aiMix || 0));
    if (mode === 'pass') {
      const out = [];
      const humans = count - aiMix;
      for (let i = 0; i < humans; i++) out.push({ key: 'p' + (i + 1), isHuman: true });
      for (let i = 0; i < aiMix; i++) out.push({ key: 'ai' + (i + 1), isHuman: false });
      return out;
    }
    if (mode === 'seed') return [{ key: 'me', isHuman: true }, { key: 'ai1', isHuman: false }];
    return defaultPlayers(count);
  }

  /* ---------------- RNG ---------------- */
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    const r = rng || Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* ---------------- Tiles & deck ---------------- */
  let TILE_UID = 0;
  function makeTile(color, num, copy) {
    return { id: COLOR_PREFIX[color] + num + '-' + (copy || 0), color: color, num: num, joker: false };
  }
  function makeJoker(index) {
    return { id: 'joker-' + (index || 0), color: 'joker', num: 0, joker: true };
  }

  function createDeck() {
    const tiles = [];
    for (let copy = 0; copy < 2; copy++) {
      for (const c of COLORS) {
        for (let n = 1; n <= 13; n++) tiles.push(makeTile(c, n, copy));
      }
    }
    tiles.push(makeJoker(0));
    tiles.push(makeJoker(1));
    return tiles; // 106
  }

  function tileKeyName(t) { return t.joker ? 'J' : COLOR_PREFIX[t.color] + t.num; }
  function tileKeyIndex(t) { return t.joker ? JOKER_IDX : COLOR_INDEX[t.color] * 13 + (t.num - 1); }
  function keyIndexToName(k) { return k === JOKER_IDX ? 'J' : COLOR_PREFIX[COLORS[Math.floor(k / 13)]] + ((k % 13) + 1); }

  function tileValue(t) { return t.joker ? JOKER_PENALTY : t.num; }
  function handPoints(hand) {
    let s = 0;
    for (const t of hand) s += tileValue(t);
    return s;
  }

  /* ---------------- Set evaluation ---------------- */
  // Returns { valid, type?, score?, jokerValues?, jokerTotal?, reason?, size }
  function evalSet(tiles) {
    const n = tiles ? tiles.length : 0;
    if (n < 3) return { valid: false, reason: 'min3', size: n };
    const jokers = [];
    const nat = [];
    for (const t of tiles) (t.joker ? jokers : nat).push(t);
    if (nat.length === 0) return { valid: false, reason: 'allJoker', size: n };

    // ---- Group: same number, distinct colors, 3~4 tiles ----
    let sameNum = true;
    const num0 = nat[0].num;
    for (let i = 1; i < nat.length; i++) if (nat[i].num !== num0) { sameNum = false; break; }
    if (sameNum) {
      const seen = new Set();
      for (const t of nat) {
        if (seen.has(t.color)) return { valid: false, reason: 'dupColor', size: n };
        seen.add(t.color);
      }
      if (n > 4 || nat.length > 4) return { valid: false, reason: 'groupMax4', size: n };
      const jokerValues = jokers.map(function () { return num0; });
      return {
        valid: true, type: 'group', size: n, score: n * num0,
        jokerValues: jokerValues, jokerTotal: jokers.length * num0,
        color: null, num: num0, start: 0, end: 0
      };
    }

    // ---- Run: same color, consecutive numbers, 3~13 tiles ----
    const col0 = nat[0].color;
    for (let i = 1; i < nat.length; i++) if (nat[i].color !== col0) return { valid: false, reason: 'mixed', size: n };
    const seenNum = new Set();
    for (const t of nat) {
      if (seenNum.has(t.num)) return { valid: false, reason: 'dupNumber', size: n };
      seenNum.add(t.num);
    }
    if (n > 13) return { valid: false, reason: 'runMax13', size: n };
    const sorted = nat.map(function (t) { return t.num; }).sort(function (a, b) { return a - b; });
    const lo = sorted[0], hi = sorted[sorted.length - 1];
    if (hi - lo + 1 > n) return { valid: false, reason: 'notConsecutive', size: n };

    let best = null;
    const sLo = Math.max(1, hi - n + 1);
    const sHi = Math.min(lo, 13 - n + 1);
    for (let s = sLo; s <= sHi; s++) {
      const e = s + n - 1;
      if (lo < s || hi > e) continue;
      const missing = [];
      for (let v = s; v <= e; v++) if (!seenNum.has(v)) missing.push(v);
      if (missing.length !== jokers.length) continue;
      let jt = 0;
      for (const v of missing) jt += v;
      if (!best || jt > best.jokerTotal) best = { start: s, end: e, jokerValues: missing, jokerTotal: jt };
    }
    if (!best) return { valid: false, reason: 'notConsecutive', size: n };
    let sum = best.jokerTotal;
    for (const v of sorted) sum += v;
    return {
      valid: true, type: 'run', size: n, score: sum,
      jokerValues: best.jokerValues, jokerTotal: best.jokerTotal,
      color: col0, num: 0, start: best.start, end: best.end
    };
  }

  // Order tiles inside a set for display: group → by color, run → by effective value
  function sortSet(tiles) {
    const ev = evalSet(tiles);
    if (!ev.valid) {
      return tiles.slice().sort(function (a, b) {
        if (a.joker !== b.joker) return a.joker ? 1 : -1;
        if (a.num !== b.num) return a.num - b.num;
        return COLOR_INDEX[a.color] - COLOR_INDEX[b.color];
      });
    }
    if (ev.type === 'group') {
      const arr = tiles.slice().map(function (t, i) {
        return { t: t, i: i, k: t.joker ? 9 : COLOR_INDEX[t.color] };
      });
      arr.sort(function (a, b) { return a.k - b.k || a.i - b.i; });
      return arr.map(function (x) { return x.t; });
    }
    const vals = ev.jokerValues.slice().sort(function (a, b) { return a - b; });
    let k = 0;
    const arr = tiles.map(function (t, i) {
      return { t: t, i: i, v: t.joker ? vals[k++] : t.num };
    });
    arr.sort(function (a, b) { return a.v - b.v || a.i - b.i; });
    return arr.map(function (x) { return x.t; });
  }

  // Loose tidy for invalid/new sets: number then color, jokers last
  function tidyTiles(tiles) {
    const ev = evalSet(tiles);
    if (ev.valid) return sortSet(tiles);
    return tiles.slice().sort(function (a, b) {
      if (a.joker !== b.joker) return a.joker ? 1 : -1;
      if (a.num !== b.num) return a.num - b.num;
      return COLOR_INDEX[a.color] - COLOR_INDEX[b.color];
    });
  }

  function jokerMatchesTile(ev, tile) {
    if (tile.joker) return false;
    if (ev.type === 'run') return ev.color === tile.color && ev.jokerValues.indexOf(tile.num) >= 0;
    if (ev.type === 'group') return ev.num === tile.num;
    return false;
  }

  // Place a tile onto an existing set. Prefers retrieving a joker when the tile
  // exactly matches the number the joker stands for; otherwise appends.
  // -> { ok, mode:'add'|'swap', set, jokerOut, invalid }
  function addToSet(set, tile, opts) {
    opts = opts || {};
    const allowSwap = opts.allowSwap !== false;
    const ev = evalSet(set);
    if (ev.valid && allowSwap) {
      for (let i = 0; i < set.length; i++) {
        const jt = set[i];
        if (!jt.joker) continue;
        if (!jokerMatchesTile(ev, tile)) continue;
        const cand = set.filter(function (_, idx) { return idx !== i; }).concat([tile]);
        const ev2 = evalSet(cand);
        if (ev2.valid) {
          return { ok: true, mode: 'swap', set: sortSet(cand), jokerOut: jt, invalid: null };
        }
      }
    }
    const cand = set.concat([tile]);
    const ev2 = evalSet(cand);
    if (ev2.valid) return { ok: true, mode: 'add', set: sortSet(cand), jokerOut: null, invalid: null };
    let reasonEv = ev2;
    if (!ev.valid) {
      // set was already invalid: report the reason of the whole set
      reasonEv = ev2;
    }
    return { ok: false, mode: null, set: null, jokerOut: null, invalid: reasonEv };
  }

  /* ---------------- Game state ---------------- */
  function createGame(opts) {
    opts = opts || {};
    const seedStr = normalizeSeed(opts.seed);
    const rng = opts.rng || (seedStr ? makeRng(seedHash(seedStr)) : Math.random);
    const cfg = (opts.players && opts.players.length) ? opts.players : defaultPlayers(opts.playerCount || 4);
    const deck = shuffle(createDeck(), rng);
    const players = cfg.map(function (c, i) {
      const isH = !!c.isHuman;
      return {
        id: i, key: c.key || (i === 0 ? 'me' : 'ai' + i),
        isHuman: isH, isAI: !isH, hand: [], hasMeld: false
      };
    });
    for (let r = 0; r < HAND_SIZE; r++) {
      for (const p of players) p.hand.push(deck.pop());
    }
    return {
      players: players,
      board: [],
      deck: deck,
      current: 0,
      retrievedJokers: [],
      passes: 0,
      turnNo: 1,
      phase: 'playing',
      seed: seedStr,
      settings: { difficulty: opts.difficulty || 'normal', timer: opts.timer === undefined ? 60 : opts.timer },
      winner: null,
      results: null
    };
  }

  function snapshotTurn(state) {
    const p = state.players[state.current];
    return {
      player: state.current,
      board: state.board.map(function (s) { return s.slice(); }),
      hand: p.hand.slice(),
      handIds: new Set(p.hand.map(function (t) { return t.id; })),
      retrievedJokers: state.retrievedJokers.slice(),
      hasMeld: p.hasMeld,
      deckCount: state.deck.length
    };
  }

  function restoreSnapshot(state, snap) {
    state.board = snap.board.map(function (s) { return s.slice(); });
    state.players[snap.player].hand = snap.hand.slice();
    state.retrievedJokers = snap.retrievedJokers.slice();
    state.players[snap.player].hasMeld = snap.hasMeld;
  }

  function sameBoard(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].length !== b[i].length) return false;
      for (let k = 0; k < a[i].length; k++) if (a[i][k].id !== b[i][k].id) return false;
    }
    return true;
  }

  // Validate the human's (or anyone's) staged end-of-turn position against the turn-start snapshot.
  // -> { ok, type?, score?, tilesPlaced?, reason?, ... }
  function validatePlay(state, snap) {
    const p = state.players[snap.player];
    const board = state.board.map(function (s) { return s.slice(); }).filter(function (s) { return s.length > 0; });

    // 1) every set on the board must be valid
    for (let i = 0; i < board.length; i++) {
      const ev = evalSet(board[i]);
      if (!ev.valid) return { ok: false, reason: 'invalidSet', setIndex: i, eval: ev };
    }

    const boardIds = new Set();
    for (const s of board) for (const t of s) boardIds.add(t.id);
    const handIds = new Set(p.hand.map(function (t) { return t.id; }));

    // 2) retrieved jokers must be used (placed on the board) in the same turn
    for (const jid of state.retrievedJokers) {
      if (handIds.has(jid)) return { ok: false, reason: 'jokerNotUsed', tileId: jid };
    }
    // 3) table tiles (from before this turn) must never be in hand
    for (const s of snap.board) {
      for (const t of s) if (handIds.has(t.id)) return { ok: false, reason: 'tableTileInHand', tileId: t.id };
    }
    // 4) conservation: nothing vanished
    for (const t of snap.hand) if (!boardIds.has(t.id) && !handIds.has(t.id)) return { ok: false, reason: 'lostTile', tileId: t.id };
    for (const s of snap.board) for (const t of s) if (!boardIds.has(t.id)) return { ok: false, reason: 'lostTile', tileId: t.id };

    // count hand tiles (from turn start) that are now on the board
    let placed = 0;
    for (const t of snap.hand) if (boardIds.has(t.id)) placed++;

    if (!snap.hasMeld) {
      // ---- Initial meld: hand only, table untouched, total >= 30 ----
      const startSets = snap.board.filter(function (s) { return s.length > 0; });
      if (board.length < startSets.length) return { ok: false, reason: 'noTableTouch' };
      for (let i = 0; i < startSets.length; i++) {
        const a = startSets[i], b = board[i];
        if (a.length !== b.length) return { ok: false, reason: 'noTableTouch' };
        for (let k = 0; k < a.length; k++) if (a[k].id !== b[k].id) return { ok: false, reason: 'noTableTouch' };
      }
      const newSets = board.slice(startSets.length);
      if (newSets.length === 0 || placed === 0) return { ok: false, reason: 'noTiles' };
      for (const s of newSets) {
        for (const t of s) if (!snap.handIds.has(t.id)) return { ok: false, reason: 'noTableTouch' };
      }
      let score = 0;
      for (const s of newSets) score += evalSet(s).score;
      if (score < MELD_MIN) return { ok: false, reason: 'need30', score: score, sets: newSets.length };
      return { ok: true, type: 'meld', score: score, tilesPlaced: placed };
    }

    if (placed === 0) return { ok: false, reason: 'noTiles' };
    let score = 0;
    for (const s of board) score += evalSet(s).score;
    return { ok: true, type: 'play', tilesPlaced: placed, score: score };
  }

  function computeResults(state, winnerId, reason) {
    const list = state.players.map(function (p) {
      return { playerId: p.id, points: handPoints(p.hand), tiles: p.hand.length, melded: p.hasMeld };
    });
    list.sort(function (a, b) {
      if (winnerId !== null && winnerId !== undefined) {
        if (a.playerId === winnerId) return -1;
        if (b.playerId === winnerId) return 1;
      }
      return a.points - b.points || a.tiles - b.tiles || a.playerId - b.playerId;
    });
    for (let i = 0; i < list.length; i++) list[i].rank = i + 1;
    const winPlayer = state.players[list[0].playerId];
    state.phase = 'over';
    state.winner = list[0].playerId;
    state.results = {
      winner: list[0].playerId,
      winnerIsHuman: !!winPlayer.isHuman,
      reason: reason || 'empty',
      list: list
    };
    return state.results;
  }

  function applyPlan(state, plan) {
    const p = state.players[state.current];
    if (!plan || plan.type === 'draw') return null;
    state.board = plan.newBoard.map(function (s) { return s.slice(); }).filter(function (s) { return s.length > 0; });
    p.hand = plan.newHand.slice();
    if (plan.type === 'meld') p.hasMeld = true;
    state.retrievedJokers = [];
    state.passes = 0;
    if (p.hand.length === 0) return computeResults(state, p.id, 'empty');
    return null;
  }

  function drawTile(state) {
    const p = state.players[state.current];
    if (state.deck.length === 0) return null;
    const t = state.deck.pop();
    p.hand.push(t);
    return t;
  }

  // A player could not (or did not) play: draws or passes. Returns results if the game ends.
  function recordPass(state) {
    state.passes = (state.passes || 0) + 1;
    if (state.deck.length === 0 && state.passes >= state.players.length) {
      let best = null;
      for (const p of state.players) {
        const pts = handPoints(p.hand);
        if (!best || pts < best.pts || (pts === best.pts && p.hand.length < best.tiles)) {
          best = { id: p.id, pts: pts, tiles: p.hand.length };
        }
      }
      return computeResults(state, best.id, 'points');
    }
    return null;
  }

  function nextPlayer(state) {
    state.current = (state.current + 1) % state.players.length;
    state.retrievedJokers = [];
    state.turnNo = (state.turnNo || 1) + 1;
    return state.current;
  }

  /* ============================================================
     SOLVER — partition pool into valid sets.
     req[i] tiles MUST be covered (table tiles), opt[i] tiles are optional (hand).
     Maximizes number of optional tiles used; tie-break total score.
     ============================================================ */
  function keySetToTiles(keys) {
    const out = [];
    for (const k of keys) {
      if (k === JOKER_IDX) out.push({ joker: true, color: 'joker', num: 0, id: 'J' });
      else out.push({ joker: false, color: COLORS[Math.floor(k / 13)], num: (k % 13) + 1, id: 't' });
    }
    return out;
  }
  function scoreKeySet(keys) {
    const ev = evalSet(keySetToTiles(keys));
    return ev.valid ? ev.score : 0;
  }

  function solvePool(req, opt, budget, opts) {
    opts = opts || {};
    let remOpt = 0;
    for (let i = 0; i < NKEYS; i++) remOpt += opt[i];
    const best = { used: -1, score: -1, sets: null };
    const minScore = opts.minScore || 0;
    let nodes = 0, stop = false, aborted = false;
    const seen = new Map();
    const stack = [];

    function avail(i) { return req[i] + opt[i]; }
    function encode() {
      let s = '';
      for (let i = 0; i < NKEYS; i++) s += String.fromCharCode(48 + req[i] * 3 + opt[i]);
      return s;
    }
    function leaf(used, score) {
      if (used <= 0) return;
      if (score < minScore) return;
      if (used > best.used || (used === best.used && score > best.score)) {
        best.used = used; best.score = score;
        best.sets = stack.map(function (s) { return s.slice(); });
        if (opts.earlyStop) stop = true;
      }
    }

    function genSets(anchor, c, n) {
      const out = [];
      const jAvail = avail(JOKER_IDX);
      // --- runs ---
      const sLo = Math.max(1, n - 12);
      for (let s = sLo; s <= n; s++) {
        const eMin = Math.max(n, s + 2);
        const eMax = Math.min(13, s + 12);
        for (let e = eMin; e <= eMax; e++) {
          const keys = [anchor];
          let missing = 0;
          for (let m = s; m <= e; m++) {
            if (m === n) continue;
            const k = c * 13 + (m - 1);
            if (avail(k) > 0) keys.push(k); else missing++;
          }
          if (missing > jAvail) continue;
          for (let j = 0; j < missing; j++) keys.push(JOKER_IDX);
          out.push(keys);
        }
      }
      // --- groups ---
      const others = [];
      for (let x = 0; x < 4; x++) if (x !== c) others.push(x);
      for (let mask = 0; mask < 8; mask++) {
        let bits = 0;
        for (let b = 0; b < 3; b++) if (mask & (1 << b)) bits++;
        if (bits !== 2 && bits !== 3) continue;
        const keys = [anchor];
        let missing = 0;
        for (let b = 0; b < 3; b++) {
          if (!(mask & (1 << b))) continue;
          const k = others[b] * 13 + (n - 1);
          if (avail(k) > 0) keys.push(k); else missing++;
        }
        if (missing > jAvail) continue;
        for (let j = 0; j < missing; j++) keys.push(JOKER_IDX);
        out.push(keys);
      }
      return out;
    }

    function rec(used, score) {
      if (stop || aborted) return;
      if (++nodes > budget) { aborted = true; return; }
      if (best.used >= 0) {
        const maxUsed = used + remOpt;
        if (maxUsed < best.used) return;
        if (maxUsed === best.used && score <= best.score) return;
      }

      let anchor = -1;
      for (let i = 0; i < NKEYS; i++) { if (req[i] + opt[i] > 0) { anchor = i; break; } }
      if (anchor < 0) { leaf(used, score); return; }
      if (anchor === JOKER_IDX) {
        // only jokers remain — cannot be a set of their own
        if (req[JOKER_IDX] > 0) return;
        leaf(used, score);
        return;
      }
      // memo: the same remaining pool with a lower-or-equal accumulated score is dominated
      const stateKey = encode();
      const prevScore = seen.get(stateKey);
      if (prevScore !== undefined && prevScore >= score) return;
      seen.set(stateKey, score);

      const c = Math.floor(anchor / 13), n = anchor % 13 + 1;
      const cands = genSets(anchor, c, n);
      for (let ci = 0; ci < cands.length; ci++) {
        const keys = cands[ci];
        const flags = [];
        let addUsed = 0, ok = true;
        for (let j = 0; j < keys.length; j++) {
          const k = keys[j];
          if (req[k] > 0) { req[k]--; flags.push(0); }
          else if (opt[k] > 0) { opt[k]--; flags.push(1); addUsed++; remOpt--; }
          else { ok = false; break; }
        }
        if (ok) {
          stack.push(keys);
          rec(used + addUsed, score + scoreKeySet(keys));
          stack.pop();
        }
        for (let j = 0; j < flags.length; j++) {
          const k = keys[j];
          if (flags[j] === 0) req[k]++; else { opt[k]++; remOpt++; }
        }
        if (stop || aborted) return;
      }

      // Option: skip this optional tile
      if (req[anchor] === 0 && opt[anchor] > 0) {
        opt[anchor]--; remOpt--;
        rec(used, score);
        opt[anchor]++; remOpt++;
      }
    }

    rec(0, 0);
    if (best.used <= 0) return null;
    return best;
  }

  function buildFromPartition(keySets, openedSets, hand) {
    const reqPool = new Map(), optPool = new Map();
    function push(map, t) {
      const k = tileKeyName(t);
      let arr = map.get(k);
      if (!arr) { arr = []; map.set(k, arr); }
      arr.push(t);
    }
    for (const s of openedSets) for (const t of s) push(reqPool, t);
    for (const t of hand) push(optPool, t);
    const usedHand = new Set();
    const newSets = [];
    for (const keys of keySets) {
      const tiles = [];
      for (const k of keys) {
        const kname = keyIndexToName(k);
        const rq = reqPool.get(kname);
        if (rq && rq.length) { tiles.push(rq.shift()); }
        else {
          const oq = optPool.get(kname);
          if (!oq || !oq.length) return null;
          const t = oq.shift(); tiles.push(t); usedHand.add(t.id);
        }
      }
      newSets.push(sortSet(tiles));
    }
    return { newSets: newSets, usedHand: usedHand };
  }

  /* ---------------- Initial meld solver (>=30 from hand) ---------------- */
  function findInitialMeld(hand, opts) {
    opts = opts || {};
    const req = new Int8Array(NKEYS), opt = new Int8Array(NKEYS);
    for (const t of hand) opt[tileKeyIndex(t)]++;
    const budget = opts.budget || (opts.level === 'easy' ? 4000 : 20000);
    const res = solvePool(req, opt, budget, {
      minScore: opts.minScore || MELD_MIN,
      earlyStop: opts.level === 'easy'
    });
    if (!res) return null;
    const built = buildFromPartition(res.sets, [], hand);
    if (!built) return null;
    return {
      type: 'meld',
      newBoard: built.newSets,
      newHand: hand.filter(function (t) { return !built.usedHand.has(t.id); }),
      tilesUsed: res.used,
      score: res.score,
      opened: []
    };
  }

  /* ---------------- Greedy (easy AI baseline) ---------------- */
  function greedyPlay(hand, board) {
    const work = board.map(function (s) { return s.slice(); });
    const handLeft = hand.slice();
    let used = 0;
    for (let guard = 0; guard < 40; guard++) {
      let acted = false;
      for (let i = 0; i < handLeft.length && !acted; i++) {
        const t = handLeft[i];
        for (let si = 0; si < work.length; si++) {
          const r = addToSet(work[si], t, { allowSwap: false });
          if (r.ok) {
            work[si] = r.set;
            handLeft.splice(i, 1);
            used++;
            acted = true;
            break;
          }
        }
      }
      if (!acted) break;
    }
    if (used === 0) return null;
    let score = 0;
    for (const s of work) {
      const ev = evalSet(s);
      if (ev.valid) score += ev.score;
    }
    return { type: 'play', newBoard: work, newHand: handLeft, tilesUsed: used, score: score, opened: [] };
  }

  function rankBoardSets(board, hand) {
    const hasJokerInHand = hand.some(function (t) { return t.joker; });
    return board.map(function (s, i) {
      let sc = 0;
      let setHasJoker = false;
      for (const t of s) if (t.joker) setHasJoker = true;
      if (setHasJoker) sc += 3 + (hasJokerInHand ? 1 : 0);
      for (const h of hand) {
        if (h.joker) continue;
        for (const t of s) {
          if (t.joker) continue;
          if (t.num === h.num) sc += 2;
          if (t.color === h.color) {
            const d = Math.abs(t.num - h.num);
            if (d <= 3) sc += 2; else if (d <= 8) sc += 1;
          }
        }
      }
      return { i: i, sc: sc };
    }).sort(function (a, b) { return b.sc - a.sc || a.i - b.i; }).map(function (x) { return x.i; });
  }

  /* ---------------- General turn solver (already melded) ---------------- */
  function findGeneralPlay(hand, board, opts) {
    opts = opts || {};
    const level = opts.level || 'normal';
    board = board.filter(function (s) { return s.length > 0; });
    let best = greedyPlay(hand, board);

    function tryScope(openedIdx, budget) {
      const openedSets = openedIdx.map(function (i) { return board[i]; });
      const req = new Int8Array(NKEYS), opt = new Int8Array(NKEYS);
      for (const s of openedSets) for (const t of s) req[tileKeyIndex(t)]++;
      for (const t of hand) opt[tileKeyIndex(t)]++;
      const res = solvePool(req, opt, budget, { minScore: 0 });
      if (!res) return;
      if (best && res.used < best.tilesUsed) return;
      if (best && res.used === best.tilesUsed) return; // keep earlier/first (less table churn)
      const built = buildFromPartition(res.sets, openedSets, hand);
      if (!built) return;
      const openedSet = new Set(openedIdx);
      const newBoard = board.filter(function (_, i) { return !openedSet.has(i); }).concat(built.newSets);
      best = {
        type: 'play',
        newBoard: newBoard,
        newHand: hand.filter(function (t) { return !built.usedHand.has(t.id); }),
        tilesUsed: res.used,
        score: res.score,
        opened: openedIdx.slice()
      };
    }

    // K=0 — new sets from hand only
    tryScope([], level === 'easy' ? 2500 : 6000);

    if (level !== 'easy' && board.length > 0) {
      const ranked = rankBoardSets(board, hand);
      const nOne = level === 'hard' ? 6 : 5;
      for (let i = 0; i < Math.min(ranked.length, nOne); i++) {
        tryScope([ranked[i]], level === 'hard' ? 5000 : 4500);
      }
      if (level === 'hard' && ranked.length >= 2) {
        const top = Math.min(ranked.length, 4);
        for (let i = 0; i < top; i++) {
          for (let j = i + 1; j < top; j++) tryScope([ranked[i], ranked[j]], 12000);
        }
      }
    }
    return best;
  }

  function findBestPlay(hand, board, opts) {
    opts = opts || {};
    if (!opts.hasMeld) return findInitialMeld(hand, opts);
    return findGeneralPlay(hand, board, opts);
  }

  function aiPlan(state, level) {
    const p = state.players[state.current];
    const lv = level || 'normal';
    let plan = null;
    if (!p.hasMeld) {
      plan = findInitialMeld(p.hand, { level: lv });
      // first meld goes on top of the existing table (table sets stay untouched)
      if (plan) plan.newBoard = state.board.map(function (s) { return s.slice(); }).concat(plan.newBoard);
    } else {
      plan = findGeneralPlay(p.hand, state.board, { level: lv });
    }
    if (!plan || plan.tilesUsed < 1) return { type: 'draw' };
    return plan;
  }

  /* ---------------- Duel helpers (banners · seed challenge) ---------------- */
  // Jokers that used to sit with a set of tiles and no longer share a set with all of them
  // (a real tile swapped in → joker reclaimed / moved to another set).
  function jokerReclaims(prevBoard, newBoard) {
    const out = [];
    const comp = function (board) {
      const m = new Map();
      for (const s of board) for (const t of s) if (t && t.joker) m.set(t.id, new Set(s.filter(function (x) { return x.id !== t.id; }).map(function (x) { return x.id; })));
      return m;
    };
    const before = comp(prevBoard || []), after = comp(newBoard || []);
    for (const pair of before) {
      const id = pair[0], was = pair[1];
      const now = after.get(id);
      if (!now) { out.push(id); continue; }
      for (const c of was) if (!now.has(c)) { out.push(id); break; }
    }
    return out;
  }

  // Seed challenge record: { won:bool, turns:int, hp:int (hand points left when the game ended) }
  // -> 1 when `mine` beats `theirs`, -1 when `theirs` beats `mine`, 0 on an exact tie.
  function compareChallenge(mine, theirs) {
    if (!mine || !theirs) return 0;
    const aw = !!mine.won, bw = !!theirs.won;
    if (aw !== bw) return aw ? 1 : -1;
    const at = mine.turns | 0, bt = theirs.turns | 0;
    if (at !== bt) return at < bt ? 1 : -1;
    const ah = mine.hp | 0, bh = theirs.hp | 0;
    if (ah !== bh) return ah < bh ? 1 : -1;
    return 0;
  }

  /* ---------------- Exports ---------------- */
  const api = {
    COLORS: COLORS, COLOR_PREFIX: COLOR_PREFIX, COLOR_INDEX: COLOR_INDEX, COLOR_HEX: COLOR_HEX, COLOR_MARK: COLOR_MARK,
    JOKER_IDX: JOKER_IDX, JOKER_PENALTY: JOKER_PENALTY, MELD_MIN: MELD_MIN, HAND_SIZE: HAND_SIZE,
    AI_KEYS: AI_KEYS, SEED_CHARS: SEED_CHARS,
    normalizeSeed: normalizeSeed, seedHash: seedHash, makeSeedCode: makeSeedCode,
    defaultPlayers: defaultPlayers, buildPlayers: buildPlayers,
    makeRng: makeRng, shuffle: shuffle,
    makeTile: makeTile, makeJoker: makeJoker, createDeck: createDeck,
    tileKeyName: tileKeyName, tileKeyIndex: tileKeyIndex,
    tileValue: tileValue, handPoints: handPoints,
    evalSet: evalSet, sortSet: sortSet, tidyTiles: tidyTiles,
    addToSet: addToSet,
    createGame: createGame, snapshotTurn: snapshotTurn, restoreSnapshot: restoreSnapshot, sameBoard: sameBoard,
    validatePlay: validatePlay, applyPlan: applyPlan, drawTile: drawTile, recordPass: recordPass, nextPlayer: nextPlayer,
    computeResults: computeResults,
    jokerReclaims: jokerReclaims, compareChallenge: compareChallenge,
    solvePool: solvePool, findInitialMeld: findInitialMeld, findGeneralPlay: findGeneralPlay,
    findBestPlay: findBestPlay, greedyPlay: greedyPlay, aiPlan: aiPlan
  };

  root.TileOnEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
