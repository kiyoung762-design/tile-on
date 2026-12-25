/* 타일ON (TILE ON) — game controller: input (drag + tap-to-move), turn flow, timer, AI animation, hint, records */
(function (root) {
  'use strict';
  const E = root.TileOnEngine;
  const R = root.TileOnRender;
  const A = root.TileOnAudio;
  const I18n = root.TileOnI18n;
  function t(k, v) { return I18n.t(k, v); }
  const $ = function (id) { return document.getElementById(id); };
  const sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };

  const SETTINGS_KEY = 'tileon_settings_v1';
  const RECORDS_KEY = 'tileon_records_v1';

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      const s = raw ? JSON.parse(raw) : {};
      return {
        difficulty: ['easy', 'normal', 'hard'].indexOf(s.difficulty) >= 0 ? s.difficulty : 'normal',
        timer: [0, 30, 60].indexOf(s.timer) >= 0 ? s.timer : 60,
        lang: ['ko', 'en', 'ja'].indexOf(s.lang) >= 0 ? s.lang : 'ko'
      };
    } catch (e) { return { difficulty: 'normal', timer: 60, lang: 'ko' }; }
  }
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
  function loadRecords() {
    try { const r = JSON.parse(localStorage.getItem(RECORDS_KEY) || '{}'); return { games: r.games || 0, wins: r.wins || 0 }; }
    catch (e) { return { games: 0, wins: 0 }; }
  }
  function saveRecords(r) { try { localStorage.setItem(RECORDS_KEY, JSON.stringify(r)); } catch (e) { /* ignore */ } }

  let settings = loadSettings();

  const G = {
    phase: 'title',
    state: null,
    turnStart: null,
    selected: new Set(),
    undoStack: [],
    hint: null,
    busy: false,
    stats: { turns: 0, plays: 0, startAt: 0, elapsedMs: 0 },
    lastTickSec: 99
  };

  function isMyTurn() {
    return !!G.state && G.state.phase === 'playing' && G.state.current === 0 && !G.busy && G.phase === 'playing';
  }

  /* ============================================================
     TIMER
     ============================================================ */
  let timerHandle = null, timerDeadline = 0, timerTotal = 0, timerPausedAt = 0;
  function stopTimer() { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } }
  function startHumanTimer() {
    stopTimer();
    const secs = G.state.settings.timer;
    timerTotal = secs * 1000;
    if (!secs) { R.timer(0, 1, true); return; }
    timerDeadline = performance.now() + timerTotal;
    G.lastTickSec = 99;
    R.timer(Math.ceil(secs), 1, false);
    timerHandle = setInterval(tickTimer, 200);
  }
  function tickTimer() {
    if (!isMyTurn()) return;
    const remain = Math.max(0, timerDeadline - performance.now());
    const s = Math.ceil(remain / 1000);
    R.timer(s, remain / timerTotal, false);
    if (s <= 10 && s >= 1 && s !== G.lastTickSec) { G.lastTickSec = s; A.sfx('tick'); }
    if (remain <= 0) { stopTimer(); onTimeout(); }
  }
  document.addEventListener('visibilitychange', function () {
    if (!G.state || G.phase !== 'playing' || G.state.current !== 0 || G.busy) return;
    if (document.hidden) timerPausedAt = Math.max(0, timerDeadline - performance.now());
    else if (G.state.settings.timer) timerDeadline = performance.now() + timerPausedAt;
  });

  function onTimeout() {
    if (!isMyTurn()) return;
    stopTimer();
    E.restoreSnapshot(G.state, G.turnStart);
    G.selected.clear(); G.undoStack = []; G.hint = null;
    const drew = E.drawTile(G.state);
    A.sfx('error');
    R.toast(t('timeoutToast'), 'error', 2200);
    const res = E.recordPass(G.state);
    renderAll({ popIds: drew ? new Set([drew.id]) : null });
    if (res) { endGame(res); return; }
    G.busy = true;
    setTimeout(function () { G.busy = false; advance(); }, 520);
  }

  /* ============================================================
     SCREEN / SETTINGS
     ============================================================ */
  function refreshTitleUI() {
    const rec = loadRecords();
    $('recGames').textContent = rec.games;
    $('recWins').textContent = rec.wins;
    $('recRate').textContent = rec.games ? Math.round(rec.wins / rec.games * 100) + '%' : '–';
    document.querySelectorAll('#diffSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.diff === settings.difficulty); });
    document.querySelectorAll('#timerSeg button').forEach(function (b) { b.classList.toggle('active', +b.dataset.timer === settings.timer); });
  }
  function updateSoundButtons() {
    const bgm = $('bgmBtn'), sfx = $('sfxBtn');
    bgm.classList.toggle('off', !A.bgmOn()); bgm.setAttribute('aria-pressed', A.bgmOn() ? 'true' : 'false');
    sfx.classList.toggle('off', !A.sfxOn()); sfx.setAttribute('aria-pressed', A.sfxOn() ? 'true' : 'false');
    $('bgmIcon').textContent = A.bgmOn() ? '🎵' : '🔇';
    $('sfxIcon').textContent = A.sfxOn() ? '🔊' : '🔇';
  }

  function startGame() {
    A.unlock(); A.sfx('open');
    $('resultModal').hidden = true; $('scoreModal').hidden = true;
    G.state = E.createGame({ rng: Math.random, difficulty: settings.difficulty, timer: settings.timer });
    G.phase = 'playing';
    G.selected.clear(); G.undoStack = []; G.hint = null; G.busy = false;
    G.stats = { turns: 0, plays: 0, startAt: Date.now(), elapsedMs: 0 };
    G.turnStart = E.snapshotTurn(G.state);
    $('titleScreen').hidden = true;
    $('gameScreen').hidden = false;
    document.body.classList.add('in-game');
    renderAll();
    beginHumanTurn(true);
  }

  function showTitle() {
    stopTimer();
    G.phase = 'title'; G.busy = false; G.hint = null; G.selected.clear();
    $('resultModal').hidden = true; $('scoreModal').hidden = true;
    $('gameScreen').hidden = true;
    $('titleScreen').hidden = false;
    $('btnScore').hidden = true;
    document.body.classList.remove('in-game');
    refreshTitleUI();
  }

  function beginHumanTurn(first) {
    G.turnStart = E.snapshotTurn(G.state);
    G.selected.clear(); G.hint = null; G.undoStack = [];
    G.busy = false;
    renderAll();
    startHumanTimer();
    A.sfx('turn');
    R.toast(t('turnStartToast'), first ? '' : 'good', 1700);
  }

  function endGame(results) {
    stopTimer();
    G.phase = 'over'; G.busy = true; G.hint = null; G.selected.clear();
    G.stats.elapsedMs = Date.now() - G.stats.startAt;
    const rec = loadRecords();
    rec.games++; if (results.winnerIsHuman) rec.wins++;
    saveRecords(rec);
    renderAll();
    A.sfx(results.winnerIsHuman ? 'win' : 'lose');
    R.result(G, results);
    setTimeout(function () { $('resultModal').hidden = false; }, 480);
  }

  /* ============================================================
     RENDER
     ============================================================ */
  function renderAll(opts) {
    opts = opts || {};
    if (!G.state) return;
    R.players(G);
    R.board(G, { popIds: opts.popIds, incoming: opts.incoming });
    R.hand(G, { popIds: opts.popIds });
    R.bars(G);
    R.hintBanner(G);
    updateMeldProgress();
    updateActionButtons();
  }

  function updateActionButtons() {
    const my = isMyTurn();
    $('btnUndo').disabled = !my || G.undoStack.length === 0;
    $('btnReset').disabled = !my;
    $('btnHint').disabled = !my;
    $('btnSortRun').disabled = !my;
    $('btnSortGroup').disabled = !my;
    const btn = $('btnEndTurn'); const lbl = $('endTurnLabel');
    btn.disabled = !my;
    btn.classList.remove('can-draw', 'ready', 'warn');
    if (!my) { lbl.textContent = t('endTurn'); return; }
    const v = E.validatePlay(G.state, G.turnStart);
    if (v.ok) {
      lbl.textContent = t('endTurn');
      btn.classList.add('ready');
    } else if (v.reason === 'noTiles') {
      lbl.textContent = t('drawOne');
      btn.classList.add('can-draw');
    } else {
      lbl.textContent = t('endTurn');
      btn.classList.add('warn');
    }
  }

  function updateMeldProgress() {
    const el = $('meldProgress');
    if (!G.state || G.phase !== 'playing' || G.state.current !== 0 || G.state.players[0].hasMeld) { el.hidden = true; return; }
    el.hidden = false;
    const ts = G.turnStart;
    const startSets = ts.board.filter(function (s) { return s.length > 0; });
    const board = G.state.board.filter(function (s) { return s.length > 0; });
    let prefixOk = board.length >= startSets.length;
    for (let i = 0; prefixOk && i < startSets.length; i++) {
      const a = startSets[i], b = board[i];
      if (a.length !== b.length) { prefixOk = false; break; }
      for (let k = 0; k < a.length; k++) if (a[k].id !== b[k].id) { prefixOk = false; break; }
    }
    let score = 0;
    if (prefixOk) {
      for (let i = startSets.length; i < board.length; i++) {
        const ev = E.evalSet(board[i]);
        if (ev.valid) score += ev.score;
      }
    }
    const done = prefixOk && score >= E.MELD_MIN;
    el.classList.toggle('done', done);
    el.classList.toggle('broken', !prefixOk);
    $('mpFill').style.width = Math.min(100, Math.round(score / E.MELD_MIN * 100)) + '%';
    $('mpText').textContent = prefixOk ? (score + ' / 30') : '— / 30';
  }

  /* ============================================================
     STAGING (hand ↔ board) — undo snapshots
     ============================================================ */
  function findLoc(id) {
    const st = G.state;
    const h = st.players[0].hand;
    for (let i = 0; i < h.length; i++) if (h[i].id === id) return { where: 'hand', index: i };
    for (let si = 0; si < st.board.length; si++) {
      const s = st.board[si];
      for (let ti = 0; ti < s.length; ti++) if (s[ti].id === id) return { where: 'board', si: si, ti: ti };
    }
    return null;
  }
  function findTileById(id) {
    const st = G.state;
    const h = st.players[0].hand;
    for (let i = 0; i < h.length; i++) if (h[i].id === id) return h[i];
    for (const s of st.board) for (const t of s) if (t.id === id) return t;
    if (G.turnStart) for (const s of G.turnStart.board) for (const t of s) if (t.id === id) return t;
    return null;
  }
  function cloneSnapshot() {
    return {
      board: G.state.board.map(function (s) { return s.slice(); }),
      hand: G.state.players[0].hand.slice(),
      retrievedJokers: G.state.retrievedJokers.slice()
    };
  }
  function pushUndo() {
    if (!G.state || G.state.phase !== 'playing' || G.state.current !== 0) return;
    G.undoStack.push(cloneSnapshot());
    if (G.undoStack.length > 80) G.undoStack.shift();
  }
  function popUndo() {
    if (!G.undoStack.length) return false;
    const s = G.undoStack.pop();
    G.state.board = s.board;
    G.state.players[0].hand = s.hand;
    G.state.retrievedJokers = s.retrievedJokers;
    return true;
  }
  function takeTile(id) {
    const loc = findLoc(id);
    if (!loc) return null;
    if (loc.where === 'hand') return G.state.players[0].hand.splice(loc.index, 1)[0];
    const set = G.state.board[loc.si];
    const tile = set.splice(loc.ti, 1)[0];
    if (set.length === 0) G.state.board.splice(loc.si, 1);
    return tile;
  }

  function afterStageChange(opts) {
    G.selected.clear();
    G.hint = null;
    renderAll(opts || {});
  }

  function moveToNewSet(ids) {
    if (!ids || !ids.length) return;
    pushUndo();
    const tiles = [];
    for (const id of ids) { const tl = takeTile(id); if (tl) tiles.push(tl); }
    if (!tiles.length) { popUndo(); return; }
    const sorted = E.tidyTiles(tiles);
    G.state.board.push(sorted);
    A.sfx('place');
    afterStageChange({ popIds: new Set(tiles.filter(function (x) { return G.turnStart.handIds.has(x.id); }).map(function (x) { return x.id; })) });
  }

  function moveToSet(ids, setIndex) {
    const st = G.state;
    if (setIndex < 0 || setIndex >= st.board.length) return;
    const targetSet = st.board[setIndex];
    const inside = ids.filter(function (id) { return targetSet.some(function (x) { return x.id === id; }); });
    if (inside.length === ids.length) { G.selected.clear(); renderAll(); return; }
    pushUndo();
    const moved = [];
    for (const id of ids) { const tl = takeTile(id); if (tl) moved.push(tl); }
    if (st.board.indexOf(targetSet) < 0) st.board.push(targetSet); // was emptied & removed
    let cur = targetSet.slice();
    let swappedOut = false;
    const placedIds = [];
    for (const tile of moved) {
      const r = E.addToSet(cur, tile);
      if (r.ok) {
        cur = r.set;
        placedIds.push(tile.id);
        if (r.jokerOut) {
          st.players[0].hand.push(r.jokerOut);
          if (st.retrievedJokers.indexOf(r.jokerOut.id) < 0) st.retrievedJokers.push(r.jokerOut.id);
          swappedOut = true;
        }
      } else {
        cur.push(tile); // invalid staging — shown red so the player can fix it
      }
    }
    targetSet.length = 0;
    for (const x of cur) targetSet.push(x);
    if (swappedOut) { A.sfx('joker'); R.toast(t('jokerSwapToast'), 'good', 2200); }
    else A.sfx('place');
    afterStageChange({ popIds: new Set(placedIds) });
  }

  function returnToHand(ids) {
    const allowed = ids.filter(function (id) {
      const loc = findLoc(id);
      return loc && loc.where === 'board' && G.turnStart.handIds.has(id);
    });
    if (!allowed.length) { G.selected.clear(); renderAll(); return; }
    pushUndo();
    const tiles = [];
    for (const id of allowed) { const tl = takeTile(id); if (tl) tiles.push(tl); }
    G.state.players[0].hand.push.apply(G.state.players[0].hand, tiles);
    G.selected.clear(); G.hint = null;
    A.sfx('pick');
    renderAll({ popIds: new Set(tiles.map(function (x) { return x.id; })) });
  }

  function reorderHand(ids, beforeId) {
    const hand = G.state.players[0].hand;
    if (!ids.every(function (id) { return hand.some(function (x) { return x.id === id; }); })) return false;
    pushUndo();
    const tiles = [];
    for (const id of ids) {
      const i = hand.findIndex(function (x) { return x.id === id; });
      if (i >= 0) tiles.push(hand.splice(i, 1)[0]);
    }
    let idx = hand.length;
    if (beforeId && ids.indexOf(beforeId) < 0) {
      const j = hand.findIndex(function (x) { return x.id === beforeId; });
      if (j >= 0) idx = j;
    }
    hand.splice.apply(hand, [idx, 0].concat(tiles));
    G.selected.clear(); G.hint = null;
    A.sfx('move');
    renderAll();
    return true;
  }

  function onUndo() {
    if (!isMyTurn() || !G.undoStack.length) return;
    popUndo(); G.selected.clear(); G.hint = null;
    A.sfx('pick');
    renderAll();
  }
  function onReset() {
    if (!isMyTurn()) return;
    const same = E.sameBoard(G.state.board, G.turnStart.board) &&
      G.state.players[0].hand.length === G.turnStart.hand.length &&
      G.state.retrievedJokers.length === 0;
    if (same && !G.undoStack.length) { G.selected.clear(); renderAll(); return; }
    E.restoreSnapshot(G.state, G.turnStart);
    G.undoStack = []; G.selected.clear(); G.hint = null;
    A.sfx('move');
    renderAll();
  }

  function onTileTap(id) {
    if (!isMyTurn()) return;
    if (G.selected.has(id)) {
      G.selected.delete(id);
      A.sfx('select');
      renderAll();
      return;
    }
    const loc = findLoc(id);
    if (loc && loc.where === 'board' && G.selected.size > 0) {
      // tapping a tile in ANOTHER table set drops the selected tiles into that set;
      // tapping a tile of the same set keeps multi-selecting inside it
      const sameSet = Array.from(G.selected).some(function (sid) {
        const l = findLoc(sid);
        return l && l.where === 'board' && l.si === loc.si;
      });
      if (sameSet) {
        G.selected.add(id);
        A.sfx('select');
        renderAll();
        return;
      }
      moveToSet(Array.from(G.selected), loc.si);
      return;
    }
    G.selected.add(id);
    A.sfx('select');
    renderAll();
  }

  function sortHandHand(mode) {
    if (!isMyTurn()) return;
    pushUndo();
    const hand = G.state.players[0].hand;
    if (mode === 'run') hand.sort(function (a, b) { return keyRun(a) - keyRun(b) || (a.copy || 0) - (b.copy || 0); });
    else hand.sort(function (a, b) { return keyGroup(a) - keyGroup(b) || keyRun(a) - keyRun(b); });
    G.selected.clear(); G.hint = null;
    A.sfx('sort');
    renderAll();
  }
  function keyRun(x) { return x.joker ? 99999 : E.COLOR_INDEX[x.color] * 100 + x.num; }
  function keyGroup(x) { return x.joker ? 99999 : x.num * 10 + E.COLOR_INDEX[x.color]; }

  /* ============================================================
     END TURN / DRAW
     ============================================================ */
  function reasonMsg(v) {
    if (v.reason === 'invalidSet' && v.eval) {
      return t('r_invalidSet') + ' · ' + R.reasonText(v.eval.reason, { score: v.eval.score || 0 });
    }
    if (v.reason === 'need30') return R.reasonText('need30', { score: v.score });
    return t('r_' + v.reason);
  }

  function shakeBoard() {
    const el = $('boardWrap');
    el.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }
    ], { duration: 260, easing: 'ease-out' });
  }

  function onEndTurnClick() {
    if (!G.state || G.phase !== 'playing' || G.busy || G.state.current !== 0) return;
    const v = E.validatePlay(G.state, G.turnStart);
    if (v.ok) {
      stopTimer();
      const plan = {
        type: v.type,
        newBoard: G.state.board.map(function (s) { return s.slice(); }).filter(function (s) { return s.length > 0; }),
        newHand: G.state.players[0].hand.slice(),
        tilesUsed: v.tilesPlaced, score: v.score
      };
      const res = E.applyPlan(G.state, plan);
      G.stats.plays += v.tilesPlaced;
      G.stats.turns++;
      G.selected.clear(); G.hint = null; G.undoStack = [];
      if (v.type === 'meld') { A.sfx('chime'); R.toast(t('meldSuccessToast', { score: v.score }), 'good', 1900); }
      else { A.sfx('place'); R.toast(t('playSuccessToast', { n: v.tilesPlaced }), 'good', 1400); }
      renderAll();
      if (res) { endGame(res); return; }
      G.busy = true;
      setTimeout(function () { G.busy = false; advance(); }, 380);
    } else if (v.reason === 'noTiles') {
      const changed = !E.sameBoard(G.state.board, G.turnStart.board) ||
        G.state.retrievedJokers.length > 0 ||
        G.state.players[0].hand.length !== G.turnStart.hand.length;
      if (changed) E.restoreSnapshot(G.state, G.turnStart);
      humanDraw();
    } else {
      A.sfx('error');
      R.toast(reasonMsg(v), 'error', 2600);
      shakeBoard();
    }
  }

  function humanDraw() {
    stopTimer();
    G.selected.clear(); G.undoStack = []; G.hint = null;
    const drew = E.drawTile(G.state);
    if (drew) { A.sfx('draw'); R.toast(t('drewToast'), '', 1500); }
    else { A.sfx('pick'); R.toast(t('deckEmptyToast'), '', 1700); }
    const res = E.recordPass(G.state);
    renderAll({ popIds: drew ? new Set([drew.id]) : null });
    if (res) { endGame(res); return; }
    G.busy = true;
    setTimeout(function () { G.busy = false; advance(); }, drew ? 520 : 420);
  }

  function advance() {
    stopTimer();
    G.selected.clear(); G.hint = null; G.undoStack = [];
    E.nextPlayer(G.state);
    G.turnStart = E.snapshotTurn(G.state);
    renderAll();
    if (G.state.phase !== 'playing') return;
    if (G.state.players[G.state.current].isHuman) { beginHumanTurn(false); return; }
    G.busy = true;
    runAiSequence();
  }

  /* ============================================================
     AI TURNS
     ============================================================ */
  async function runAiSequence() {
    G.busy = true;
    while (G.state.phase === 'playing' && !G.state.players[G.state.current].isHuman) {
      await runOneAiTurn();
      if (G.state.phase !== 'playing') break;
      E.nextPlayer(G.state);
      G.turnStart = E.snapshotTurn(G.state);
      renderAll();
    }
    G.busy = false;
    if (G.state.phase === 'playing' && G.state.players[G.state.current].isHuman) beginHumanTurn(false);
  }

  async function runOneAiTurn() {
    const st = G.state;
    const p = st.players[st.current];
    const lv = st.settings.difficulty;
    G.busy = true;
    R.players(G);
    await sleep(lv === 'easy' ? 520 : lv === 'hard' ? 760 : 640);

    const plan = E.aiPlan(st, lv);
    const chip = document.querySelector('#playersStrip .pchip[data-p="' + p.id + '"]');

    if (plan.type === 'draw') {
      const drew = E.drawTile(st);
      if (drew) { A.sfx('draw'); R.toast(t('aiDrawToast', { name: R.nameOf(p.id) }), '', 1300); }
      else { A.sfx('pick'); R.toast(t('aiPassToast', { name: R.nameOf(p.id) }), '', 1300); }
      const res = E.recordPass(st);
      renderAll();
      await sleep(460);
      if (res) endGame(res);
      return;
    }

    const prevIds = new Set();
    for (const s of st.board) for (const x of s) prevIds.add(x.id);
    const incomingIds = [];
    for (const s of plan.newBoard) for (const x of s) if (!prevIds.has(x.id)) incomingIds.push(x.id);

    const res = E.applyPlan(st, plan);
    G.stats.turns++;
    renderAll({ incoming: new Set(incomingIds) });
    if (plan.type === 'meld') { A.sfx('chime'); R.toast(t('aiMeldToast', { name: R.nameOf(p.id), score: plan.score }), 'good', 1700); }
    else { R.toast(t('aiPlayToast', { name: R.nameOf(p.id), n: plan.tilesUsed }), '', 1200); }

    await animateAiTiles(chip, incomingIds);
    if (res) { endGame(res); return; }
    await sleep(420);
  }

  async function animateAiTiles(chip, ids) {
    if (!chip || !ids.length) { await sleep(ids.length ? 300 : 0); return; }
    const cr = chip.getBoundingClientRect();
    const sx = cr.left + cr.width / 2, sy = cr.top + cr.height / 2;
    const list = ids.slice(0, 12);
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      const el = document.querySelector('#board .tile[data-id="' + CSS.escape(list[i]) + '"]');
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const dx = sx - (r.left + r.width / 2), dy = sy - (r.top + r.height / 2);
      const delay = i * 95;
      total = Math.max(total, delay + 380);
      el.style.opacity = '';
      try {
        const anim = el.animate([
          { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.55) rotate(-10deg)', opacity: 0.85 },
          { transform: 'translate(0px,-7px) scale(1.12)', opacity: 1, offset: 0.7 },
          { transform: 'translate(0px,0px) scale(1)', opacity: 1 }
        ], { duration: 380, delay: delay, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'both' });
        anim.onfinish = function () { try { el.style.transform = ''; el.style.opacity = ''; } catch (e) { /* ignore */ } };
      } catch (e) { el.style.transform = ''; el.style.opacity = ''; }
      setTimeout(function () { A.sfx('place'); }, delay + 250);
    }
    await sleep(total + 80);
    document.querySelectorAll('#board .tile').forEach(function (el) { el.style.opacity = ''; el.style.transform = ''; });
  }

  /* ============================================================
     HINT
     ============================================================ */
  function onHint() {
    if (!isMyTurn()) return;
    if (G.hint) { G.hint = null; renderAll(); return; }
    // hint is always computed from the clean turn-start position
    const changed = !E.sameBoard(G.state.board, G.turnStart.board) ||
      G.state.players[0].hand.length !== G.turnStart.hand.length ||
      G.state.retrievedJokers.length > 0;
    if (changed) {
      E.restoreSnapshot(G.state, G.turnStart);
      G.undoStack = []; G.selected.clear();
    }
    let plan;
    if (!G.turnStart.hasMeld) {
      plan = E.findInitialMeld(G.turnStart.hand, { level: 'hard' });
      if (plan) plan.newBoard = G.turnStart.board.map(function (s) { return s.slice(); }).concat(plan.newBoard);
    } else {
      plan = E.findGeneralPlay(G.turnStart.hand, G.turnStart.board, { level: 'hard' });
    }
    if (!plan) {
      renderAll();
      R.toast(t('hintNone'), '', 2300);
      A.sfx('pick');
      return;
    }
    const placedIds = new Set();
    for (const s of plan.newBoard) for (const x of s) if (G.turnStart.handIds.has(x.id)) placedIds.add(x.id);
    const curSigs = new Set(G.state.board.map(function (s) { return R.sigOf(s); }));
    const planSigs = new Set(plan.newBoard.map(function (s) { return R.sigOf(s); }));
    const touch = new Set();
    G.state.board.forEach(function (s, i) { if (!planSigs.has(R.sigOf(s))) touch.add(i); });
    const addsNew = plan.newBoard.some(function (s) { return !curSigs.has(R.sigOf(s)); });
    const previewSets = plan.newBoard.filter(function (s) { return s.some(function (x) { return placedIds.has(x.id); }); });
    G.hint = { plan: plan, placedIds: placedIds, touch: touch, addsNew: addsNew, previewSets: previewSets };
    A.sfx('chime');
    renderAll();
  }

  function onHintApply() {
    if (!isMyTurn() || !G.hint) return;
    const plan = G.hint.plan;
    pushUndo();
    G.state.board = plan.newBoard.map(function (s) { return s.slice(); }).filter(function (s) { return s.length > 0; });
    G.state.players[0].hand = plan.newHand.slice();
    G.state.retrievedJokers = [];
    G.hint = null; G.selected.clear();
    A.sfx('place');
    renderAll();
    R.toast(t('autoHint'), 'good', 1800);
  }
  function onHintClose() {
    if (!G.hint) return;
    G.hint = null;
    renderAll();
  }

  /* ============================================================
     POINTER: drag & drop + tap-to-move
     ============================================================ */
  let drag = null;

  function onPointerDown(e) {
    if (!G.state || G.phase !== 'playing') return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    const tgt = e.target;
    const tileEl = tgt && tgt.closest ? tgt.closest('.tile') : null;
    if (!tileEl || tileEl.classList.contains('drag-ghost')) return;
    const zone = tileEl.closest('#handRow1, #handRow2') ? 'hand' : (tileEl.closest('#board') ? 'board' : null);
    if (!zone) return;
    if (!isMyTurn()) return;
    drag = { id: tileEl.dataset.id, zone: zone, x: e.clientX, y: e.clientY, active: false, pointerId: e.pointerId, el: tileEl, ids: null, ghost: null, hoverEl: null, hoverKind: null };
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  function cleanupDragListeners() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.sqrt(dx * dx + dy * dy) < 7) return;
      startDrag(e);
    }
    if (e.cancelable) e.preventDefault();
    positionGhost(e.clientX, e.clientY);
    updateHover(e.clientX, e.clientY);
  }

  function startDrag(e) {
    drag.active = true;
    const ids = (G.selected.has(drag.id) ? Array.from(G.selected) : [drag.id]);
    drag.ids = ids;
    document.body.classList.add('is-dragging');
    ids.forEach(function (id) {
      const el = document.querySelector('.tile[data-id="' + CSS.escape(id) + '"]:not(.drag-ghost)');
      if (el) el.classList.add('dragging');
    });
    const layer = $('dragLayer');
    layer.innerHTML = '';
    const src = drag.el.getBoundingClientRect();
    const gw = Math.round(Math.min(src.width, 52));
    const gh = Math.round(gw * (src.height / src.width));
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed; z-index:200; pointer-events:none; display:flex; align-items:center;';
    const maxShow = Math.min(ids.length, 4);
    for (let i = 0; i < maxShow; i++) {
      const tile = findTileById(ids[i]);
      if (!tile) continue;
      const te = R.tileEl(tile);
      te.classList.remove('selected');
      te.classList.add('drag-ghost');
      te.style.position = 'relative';
      te.style.setProperty('--tw', gw + 'px');
      te.style.setProperty('--th', gh + 'px');
      te.style.marginLeft = i === 0 ? '0px' : Math.round(-gw * 0.55) + 'px';
      te.style.transform = 'rotate(' + ((i - (maxShow - 1) / 2) * 5) + 'deg)';
      wrap.appendChild(te);
    }
    layer.appendChild(wrap);
    if (ids.length > 1) {
      const cnt = document.createElement('div');
      cnt.className = 'drag-count';
      cnt.id = 'dragCount';
      cnt.textContent = '×' + ids.length;
      layer.appendChild(cnt);
    }
    drag.ghost = wrap;
    drag.gw = gw; drag.gh = gh;
    drag.offX = drag.x - src.left; drag.offY = drag.y - src.top;
    drag.offX = Math.min(drag.offX, gw); drag.offY = Math.min(drag.offY, gh);
    A.sfx('pick');
    positionGhost(e.clientX, e.clientY);
  }

  function positionGhost(x, y) {
    if (!drag || !drag.ghost) return;
    const left = x - drag.offX;
    const top = y - drag.offY - 10;
    drag.ghost.style.left = left + 'px';
    drag.ghost.style.top = top + 'px';
    const cnt = $('dragCount');
    if (cnt) { cnt.style.left = (left + drag.gw * Math.min(drag.ids.length, 4) * 0.45 + 2) + 'px'; cnt.style.top = (top - 8) + 'px'; }
  }

  function clearHover() {
    if (!drag) return;
    if (drag.hoverEl) drag.hoverEl.classList.remove('drop-hover');
    const ns = $('newSetSlot'); if (ns && drag.hoverKind !== 'new' && ns.classList.contains('drop-hover')) ns.classList.remove('drop-hover');
    if (drag.hoverKind === 'rack') $('rack').classList.remove('drop-hover');
    drag.hoverEl = null; drag.hoverKind = null;
  }

  function updateHover(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) { clearHover(); return; }
    let kind = null, target = null;
    const setEl = el.closest('[data-drop="set"]');
    const ns = el.closest('#newSetSlot');
    if (setEl) { kind = 'set'; target = setEl; }
    else if (ns || el.closest('#board')) { kind = 'new'; target = $('newSetSlot'); }
    else if (el.closest('#rack')) { kind = 'rack'; target = $('rack'); }
    if (drag.hoverKind === kind && drag.hoverEl === target) return;
    clearHover();
    drag.hoverKind = kind; drag.hoverEl = target;
    if (target) target.classList.add('drop-hover');
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    cleanupDragListeners();
    const d = drag; drag = null;
    if (!d.active) {
      if (isMyTurn()) onTileTap(d.id);
      return;
    }
    document.body.classList.remove('is-dragging');
    if (d.hoverEl) d.hoverEl.classList.remove('drop-hover');
    $('rack').classList.remove('drop-hover');
    const layer = $('dragLayer'); layer.innerHTML = '';
    document.querySelectorAll('.tile.dragging').forEach(function (el) { el.classList.remove('dragging'); });
    const ids = d.ids;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el) { renderAll(); return; }
    const underTile = el.closest('#handRow1 .tile, #handRow2 .tile');
    const setEl = el.closest('[data-drop="set"]');
    const ns = el.closest('#newSetSlot');
    const onBoard = el.closest('#board');
    const onRack = el.closest('#rack');
    if (setEl) {
      moveToSet(ids, +setEl.dataset.set);
    } else if (ns || onBoard) {
      // dropping onto the set it already lives in → treat as no-op
      if (setEl) { renderAll(); return; }
      moveToNewSet(ids);
    } else if (onRack) {
      const allHand = ids.every(function (id) { const loc = findLoc(id); return loc && loc.where === 'hand'; });
      if (allHand) reorderHand(ids, underTile ? underTile.dataset.id : null);
      else returnToHand(ids);
    } else {
      renderAll();
    }
  }

  function onPointerCancel() {
    cleanupDragListeners();
    if (!drag) return;
    const d = drag; drag = null;
    document.body.classList.remove('is-dragging');
    $('dragLayer').innerHTML = '';
    $('rack').classList.remove('drop-hover');
    document.querySelectorAll('.tile.dragging').forEach(function (el) { el.classList.remove('dragging'); });
    if (d.hoverEl) d.hoverEl.classList.remove('drop-hover');
    renderAll();
  }

  function onDocumentClick(e) {
    const tgt = e.target;
    if (!tgt || !tgt.closest) return;
    if (tgt.closest('.tile')) return; // tile tap handled by pointerup
    if (!G.state || G.phase !== 'playing') return;
    if (tgt.closest('.modal')) return;
    const setEl = tgt.closest('.set');
    if (setEl) {
      if (!isMyTurn() || G.selected.size === 0) return;
      moveToSet(Array.from(G.selected), +setEl.dataset.set);
      return;
    }
    if (tgt.closest('#newSetSlot') || (tgt.closest('#board') && !tgt.closest('.set'))) {
      if (!isMyTurn() || G.selected.size === 0) return;
      moveToNewSet(Array.from(G.selected));
      return;
    }
    if (tgt.closest('#rack')) {
      if (!isMyTurn() || G.selected.size === 0) return;
      returnToHand(Array.from(G.selected));
      return;
    }
  }

  /* ============================================================
     MODALS / BINDINGS
     ============================================================ */
  function openScore() {
    if (!G.state) return;
    R.score(G);
    $('scoreModal').hidden = false;
  }

  function bind() {
    $('btnStart').addEventListener('click', startGame);
    $('btnAgain').addEventListener('click', function () { $('resultModal').hidden = true; startGame(); });
    $('btnToTitle').addEventListener('click', showTitle);
    $('btnScore').addEventListener('click', openScore);
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { const m = $(b.getAttribute('data-close')); if (m) m.hidden = true; });
    });
    ['scoreModal', 'resultModal'].forEach(function (id) {
      $(id).addEventListener('click', function (e) { if (e.target === $(id)) $(id).hidden = true; });
    });

    document.querySelectorAll('#diffSeg button').forEach(function (b) {
      b.addEventListener('click', function () { settings.difficulty = b.dataset.diff; saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select'); });
    });
    document.querySelectorAll('#timerSeg button').forEach(function (b) {
      b.addEventListener('click', function () { settings.timer = +b.dataset.timer; saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select'); });
    });
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.addEventListener('click', function () { settings.lang = b.dataset.lang; saveSettings(); I18n.setLang(settings.lang); A.sfx('select'); });
    });
    $('bgmBtn').addEventListener('click', function () { A.unlock(); A.setBgm(!A.bgmOn()); updateSoundButtons(); });
    $('sfxBtn').addEventListener('click', function () { A.unlock(); A.setSfx(!A.sfxOn()); updateSoundButtons(); if (A.sfxOn()) A.sfx('select'); });

    $('btnSortRun').addEventListener('click', function () { sortHandHand('run'); });
    $('btnSortGroup').addEventListener('click', function () { sortHandHand('group'); });
    $('btnUndo').addEventListener('click', onUndo);
    $('btnReset').addEventListener('click', onReset);
    $('btnHint').addEventListener('click', onHint);
    $('hintApply').addEventListener('click', onHintApply);
    $('hintClose').addEventListener('click', onHintClose);
    $('btnEndTurn').addEventListener('click', onEndTurnClick);

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('.tile')) e.preventDefault(); });
    document.addEventListener('pointerdown', function once() { A.unlock(); document.removeEventListener('pointerdown', once); }, { once: true });
    window.addEventListener('resize', function () { if (G.state && G.phase === 'playing') renderAll(); });
  }

  function init() {
    I18n.onChange = function () {
      R.applyStaticTexts();
      R.initExamples();
      if (G.state) renderAll();
      refreshTitleUI();
    };
    I18n.setLang(settings.lang);
    R.applyStaticTexts();
    R.initExamples();
    refreshTitleUI();
    updateSoundButtons();
    bind();
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* offline shell optional */ });
      });
    }
    exposeDebug();
  }

  function snapshot() {
    const st = G.state;
    if (!st) return { phase: G.phase };
    return {
      phase: G.phase,
      current: st.current,
      deck: st.deck.length,
      turnNo: st.turnNo,
      hand: st.players[0].hand.map(function (x) { return x.id; }),
      handCounts: st.players.map(function (p) { return p.hand.length; }),
      melded: st.players.map(function (p) { return p.hasMeld; }),
      board: st.board.map(function (s) { return s.map(function (x) { return x.id; }); }),
      boardValid: st.board.every(function (s) { return E.evalSet(s).valid; }),
      selected: Array.from(G.selected),
      busy: G.busy,
      hint: G.hint ? { type: G.hint.plan.type, tilesUsed: G.hint.plan.tilesUsed, score: G.hint.plan.score } : null,
      undo: G.undoStack.length,
      retrievedJokers: st.retrievedJokers.slice(),
      results: st.results ? { winner: st.results.winner, winnerIsHuman: st.results.winnerIsHuman, reason: st.results.reason } : null
    };
  }

  function exposeDebug() {
    root.__tileon = {
      G: G,
      E: E,
      settings: function () { return settings; },
      snapshot: snapshot,
      startGame: startGame,
      showTitle: showTitle,
      onHint: onHint,
      onHintApply: onHintApply,
      onEndTurnClick: onEndTurnClick,
      onUndo: onUndo,
      onReset: onReset,
      // test harness helper: place a known mid-game position on the table
      setStaging: function (boardIdSets, handIds, hasMeld) {
        if (!G.state) return false;
        const map = {};
        E.createDeck().forEach(function (t) { map[t.id] = t; });
        G.state.board = boardIdSets.map(function (s) { return s.map(function (id) { return map[id]; }); });
        G.state.players[0].hand = handIds.map(function (id) { return map[id]; });
        G.state.players[0].hasMeld = hasMeld !== false;
        G.state.retrievedJokers = [];
        G.state.current = 0;
        G.selected.clear(); G.undoStack = []; G.hint = null; G.busy = false;
        G.turnStart = E.snapshotTurn(G.state);
        startHumanTimer();
        renderAll();
        return true;
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
