/* 타일ON (TILE ON) v2.0 — game controller
   modes: 🤖 AI 대결 (1:1/3인/4인) · 👥 패스앤플레이 · 🏆 시드 챌린지 · 🌐 온라인 대결
   input: drag + tap-to-move · turn flow · timer · AI animation · hint · records · online host/guest */
(function (root) {
  'use strict';
  const E = root.TileOnEngine;
  const R = root.TileOnRender;
  const A = root.TileOnAudio;
  const I18n = root.TileOnI18n;
  const Net = root.TileOnNet;
  function t(k, v) { return I18n.t(k, v); }
  const $ = function (id) { return document.getElementById(id); };
  const sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
  const esc = R.escHtml;

  const SETTINGS_KEY = 'tileon_settings_v2';
  const RECORDS_KEY = 'tileon_records_v2';
  const NICK_KEY = 'tileon_nick_v1';
  const MODES = ['ai', 'pass', 'seed', 'online'];

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return {
        mode: MODES.indexOf(s.mode) >= 0 ? s.mode : 'ai',
        count: [2, 3, 4].indexOf(+s.count) >= 0 ? +s.count : 4,
        aiMix: [0, 1, 2].indexOf(+s.aiMix) >= 0 ? +s.aiMix : 0,
        difficulty: ['easy', 'normal', 'hard'].indexOf(s.difficulty) >= 0 ? s.difficulty : 'normal',
        timer: [0, 30, 60].indexOf(s.timer) >= 0 ? s.timer : 60,
        lang: ['ko', 'en', 'ja'].indexOf(s.lang) >= 0 ? s.lang : 'ko',
        seed: typeof s.seed === 'string' ? s.seed : ''
      };
    } catch (e) { return { mode: 'ai', count: 4, aiMix: 0, difficulty: 'normal', timer: 60, lang: 'ko', seed: '' }; }
  }
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }

  function emptyRecords() {
    return { games: 0, wins: 0, streak: 0, bestStreak: 0, byMode: { ai: { games: 0, wins: 0 }, pass: { games: 0 }, seed: { games: 0, wins: 0 }, online: { games: 0, wins: 0 } } };
  }
  function loadRecords() {
    try {
      const r = JSON.parse(localStorage.getItem(RECORDS_KEY) || '{}');
      const out = emptyRecords();
      out.games = r.games | 0; out.wins = r.wins | 0; out.streak = r.streak | 0; out.bestStreak = r.bestStreak | 0;
      if (r.byMode) {
        ['ai', 'seed', 'online'].forEach(function (m) { if (r.byMode[m]) { out.byMode[m].games = r.byMode[m].games | 0; out.byMode[m].wins = r.byMode[m].wins | 0; } });
        if (r.byMode.pass) out.byMode.pass.games = r.byMode.pass.games | 0;
      }
      return out;
    } catch (e) { return emptyRecords(); }
  }
  function saveRecords(r) { try { localStorage.setItem(RECORDS_KEY, JSON.stringify(r)); } catch (e) { /* ignore */ } }

  const NICK_A = ['타일', '도자기', '행운', '번개', '별빛', '호랑이', '매화', '달빛', '바람', '구름', '장인', '기사'];
  const NICK_B = ['왕', '달인', '고수', '럭키', '여행자', '고양이', '펭귄', '매', '소나무', '등대'];
  function randomNick() {
    const a = NICK_A[Math.floor(Math.random() * NICK_A.length)];
    const b = NICK_B[Math.floor(Math.random() * NICK_B.length)];
    return a + b + (10 + Math.floor(Math.random() * 90));
  }
  function loadNick() { try { return localStorage.getItem(NICK_KEY) || ''; } catch (e) { return ''; } }
  function saveNick(v) { try { localStorage.setItem(NICK_KEY, v); } catch (e) { /* ignore */ } }
  function nickname() {
    const el = $('nickInput');
    const v = String((el && el.value) || '').trim().slice(0, 12);
    if (v) return v;
    const n = loadNick() || randomNick();
    if (el) el.value = n;
    saveNick(n);
    return n;
  }
  function cleanNick(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || '?'; }

  let settings = loadSettings();

  const G = {
    phase: 'title',            // title | playing | over | waiting(room)
    mode: 'ai',                // ai | pass | seed | online
    online: null,              // { role:'host'|'guest', code, pid }
    room: null,                // online room session (lobby card)
    state: null,
    viewer: 0,
    turnStart: null,
    selected: new Set(),
    undoStack: [],
    hint: null,
    busy: false,
    curtain: false,
    remote: null,              // host: {pid, autoAt}
    deckMap: null,
    guestSeq: -1,
    guestTurnNo: 0,
    lastTl: 0,
    lastHostMsgAt: 0,
    netSeq: 0,
    seed: '',
    challenger: null,          // from URL (?seed=...&turns=..&hp=..&won=..)
    challenge: null,           // my seed-challenge record after the game
    resultInfo: null,
    pendingRoom: null,
    stats: { turns: 0, myTurns: 0, plays: 0, startAt: 0, elapsedMs: 0 },
    lastTickSec: 99
  };

  function curP() { return G.state ? G.state.players[G.state.current] : null; }
  function isGuest() { return !!(G.online && G.online.role === 'guest'); }
  function isHost() { return !!(G.online && G.online.role === 'host'); }
  function isMyTurn() {
    if (!G.state || G.state.phase !== 'playing' || G.phase !== 'playing' || G.busy || G.curtain) return false;
    if (G.online) return G.state.current === G.online.pid;
    return !!G.state.players[G.state.current].isHuman;
  }
  function isHumanTurn() { return !!G.state && G.state.phase === 'playing' && G.state.players[G.state.current].isHuman; }
  function buildDeckMap() {
    const map = {};
    E.createDeck().forEach(function (x) { map[x.id] = x; });
    return map;
  }
  function makePlaceholders(n) {
    const a = new Array(n);
    for (let i = 0; i < n; i++) a[i] = { id: '__p' + i, color: 'red', num: 0, joker: false, hidden: true };
    return a;
  }

  /* ============================================================
     TIMER (one ticker: local my-turn · host remote-turn · guest countdown)
     ============================================================ */
  let tHandle = null, tInfo = null;
  function stopTimer() { if (tHandle) { clearInterval(tHandle); tHandle = null; } tInfo = null; }
  function startLocalTimer() {
    stopTimer();
    const secs = G.state.settings.timer;
    if (!secs) { R.timer(0, 1, true); return; }
    tInfo = { kind: 'local', deadline: performance.now() + secs * 1000, total: secs * 1000, lastSec: 99 };
    R.timer(secs, 1, false);
    tHandle = setInterval(tickTimer, 200);
  }
  function startRemoteTimer() {
    stopTimer();
    const secs = G.state.settings.timer;
    if (!secs) { R.timer(0, 1, true); return; }
    tInfo = { kind: 'remote', deadline: performance.now() + secs * 1000, total: secs * 1000, lastSec: 99 };
    R.timer(secs, 1, false);
    tHandle = setInterval(tickTimer, 200);
  }
  function startGuestTimer(tl) {
    stopTimer();
    if (!G.state.settings.timer) { R.timer(0, 1, true); return; }
    const total = G.state.settings.timer * 1000;
    if (typeof tl !== 'number' || tl < 0) tl = total;
    tInfo = { kind: 'guest', deadline: performance.now() + tl, total: total, lastSec: 99 };
    R.timer(Math.ceil(tl / 1000), Math.min(1, tl / total), false);
    tHandle = setInterval(tickTimer, 200);
  }
  function tickTimer() {
    if (!tInfo || !G.state) return;
    const remain = Math.max(0, tInfo.deadline - performance.now());
    const s = Math.ceil(remain / 1000);
    R.timer(s, remain / tInfo.total, false);
    if (tInfo.kind === 'local' && s <= 10 && s >= 1 && s !== tInfo.lastSec) { tInfo.lastSec = s; A.sfx('tick'); }
    if (remain <= 0) {
      if (tInfo.kind === 'local') { if (isMyTurn()) { stopTimer(); onTimeout(); } }
      else if (tInfo.kind === 'remote') { stopTimer(); hostRemoteTimeout(); }
      else if (tInfo.kind === 'guest') { stopTimer(); }
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (!G.state || G.phase !== 'playing' || !tInfo || tInfo.kind !== 'local') return;
    if (document.hidden) tInfo.paused = Math.max(0, tInfo.deadline - performance.now());
    else if (tInfo.paused !== undefined) tInfo.deadline = performance.now() + tInfo.paused;
  });

  function onTimeout() {
    if (!isMyTurn()) return;
    stopTimer();
    E.restoreSnapshot(G.state, G.turnStart);
    G.selected.clear(); G.undoStack = []; G.hint = null;
    const drew = E.drawTile(G.state);
    G.stats.myTurns++;
    A.sfx('error');
    R.toast(t('timeoutToast'), 'error', 2200);
    const res = E.recordPass(G.state);
    renderAll({ popIds: drew ? new Set([drew.id]) : null });
    if (isHost()) hostBroadcast({ k: 'timeout', pid: 0 });
    if (res) { endGame(res); return; }
    G.busy = true;
    setTimeout(function () { G.busy = false; advance(); }, 520);
  }

  /* ============================================================
     TITLE / SETTINGS UI
     ============================================================ */
  function refreshTitleUI() {
    const rec = loadRecords();
    $('recGames').textContent = rec.games;
    $('recWins').textContent = rec.wins;
    $('recRate').textContent = rec.games ? Math.round(rec.wins / Math.max(1, rec.games) * 100) + '%' : '–';
    $('recStreak').textContent = rec.bestStreak;
    document.querySelectorAll('#modeSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.mode === settings.mode); });
    document.querySelectorAll('#countSeg button').forEach(function (b) { b.classList.toggle('active', +b.dataset.count === settings.count); });
    document.querySelectorAll('#diffSeg button').forEach(function (b) { b.classList.toggle('active', b.dataset.diff === settings.difficulty); });
    document.querySelectorAll('#timerSeg button').forEach(function (b) { b.classList.toggle('active', +b.dataset.timer === settings.timer); });
    const mixMax = Math.max(0, settings.count - 2);
    document.querySelectorAll('#mixSeg button').forEach(function (b) {
      b.hidden = +b.dataset.mix > mixMax;
      b.classList.toggle('active', +b.dataset.mix === Math.min(settings.aiMix, mixMax));
    });
    const mode = settings.mode;
    document.body.dataset.mode = mode;
    $('rowCount').hidden = (mode === 'seed');
    $('rowAiMix').hidden = (mode !== 'pass');
    $('rowDiff').hidden = (mode === 'seed');
    $('rowTimer').hidden = (mode === 'seed');
    $('rowSeed').hidden = (mode !== 'seed');
    $('seedNote').hidden = (mode !== 'seed');
    $('onlinePanel').hidden = (mode !== 'online');
    $('btnStart').hidden = (mode === 'online');
    $('modeNote').textContent = t(mode === 'pass' ? 'modeNotePass' : mode === 'seed' ? 'modeNoteSeed' : mode === 'online' ? 'modeNoteOnline' : 'modeNoteAI');
    const si = $('seedInput');
    if (mode === 'seed') {
      if (!settings.seed) settings.seed = E.makeSeedCode();
      si.value = settings.seed;
    }
    const cb = $('challengeBanner');
    if (mode === 'seed' && G.challenger) {
      cb.hidden = false;
      cb.textContent = t('challengeBanner', {
        seed: settings.seed,
        rec: t('challengeRec', { res: G.challenger.won ? t('challengeWinShort') : t('challengeLoseShort'), turns: G.challenger.turns, hp: G.challenger.hp })
      });
    } else cb.hidden = true;
    const ne = $('nickInput');
    if (ne && !ne.value) ne.value = loadNick() || randomNick();
  }

  function updateSoundButtons() {
    const bgm = $('bgmBtn'), sfx = $('sfxBtn');
    bgm.classList.toggle('off', !A.bgmOn()); bgm.setAttribute('aria-pressed', A.bgmOn() ? 'true' : 'false');
    sfx.classList.toggle('off', !A.sfxOn()); sfx.setAttribute('aria-pressed', A.sfxOn() ? 'true' : 'false');
    $('bgmIcon').textContent = A.bgmOn() ? '🎵' : '🔇';
    $('sfxIcon').textContent = A.sfxOn() ? '🔊' : '🔇';
  }

  function showGameScreen() {
    $('titleScreen').hidden = true;
    $('gameScreen').hidden = false;
    $('roomLobby').hidden = true; $('resultModal').hidden = true; $('scoreModal').hidden = true; $('helpModal').hidden = true;
    $('curtain').hidden = true;
    document.body.classList.add('in-game');
  }
  function showTitle() {
    stopTimer();
    G.phase = 'title'; G.busy = false; G.hint = null; G.selected.clear(); G.curtain = false;
    $('resultModal').hidden = true; $('scoreModal').hidden = true; $('curtain').hidden = true;
    $('gameScreen').hidden = true;
    $('titleScreen').hidden = false;
    $('btnScore').hidden = true;
    document.body.classList.remove('in-game');
    refreshTitleUI();
    renderLobby();
  }

  /* ============================================================
     LOCAL GAME START (ai · pass · seed)
     ============================================================ */
  function startGame() {
    if (settings.mode === 'online') { onQuickMatch(); return; }
    A.unlock(); A.sfx('open');
    $('resultModal').hidden = true; $('scoreModal').hidden = true; $('roomLobby').hidden = true;
    G.online = null; G.room = null; G.challenge = null; G.resultInfo = null; G.remote = null;
    const mode = settings.mode;
    let opts;
    if (mode === 'seed') {
      const seed = E.normalizeSeed($('seedInput').value) || E.normalizeSeed(settings.seed) || E.makeSeedCode();
      settings.seed = seed; saveSettings();
      opts = { seed: seed, players: E.buildPlayers({ mode: 'seed' }), difficulty: 'normal', timer: 0 };
    } else if (mode === 'pass') {
      const count = settings.count;
      const aiMix = Math.max(0, Math.min(count - 2, settings.aiMix));
      opts = { players: E.buildPlayers({ mode: 'pass', count: count, aiMix: aiMix }), difficulty: settings.difficulty, timer: settings.timer };
    } else {
      opts = { players: E.buildPlayers({ mode: 'ai', count: settings.count }), difficulty: settings.difficulty, timer: settings.timer };
    }
    G.mode = mode;
    G.state = E.createGame(opts);
    G.seed = G.state.seed || '';
    G.phase = 'playing'; G.viewer = 0; G.curtain = false; G.busy = false;
    G.selected.clear(); G.undoStack = []; G.hint = null;
    G.stats = { turns: 0, myTurns: 0, plays: 0, startAt: Date.now(), elapsedMs: 0 };
    G.turnStart = E.snapshotTurn(G.state);
    showGameScreen();
    renderAll();
    if (mode === 'pass') showCurtain(G.state.current, true);
    else beginHumanTurn(true);
  }

  function beginHumanTurn(first) {
    G.viewer = G.state.current;
    G.turnStart = E.snapshotTurn(G.state);
    G.selected.clear(); G.hint = null; G.undoStack = []; G.busy = false; G.curtain = false;
    $('curtain').hidden = true;
    renderAll();
    startLocalTimer();
    A.sfx('turn');
    R.toast(t('turnStartToast'), first ? '' : 'good', 1700);
  }

  function showCurtain(pid, first) {
    stopTimer();
    G.curtain = true; G.viewer = pid;
    G.turnStart = E.snapshotTurn(G.state);
    G.selected.clear(); G.hint = null; G.undoStack = []; G.busy = false;
    const p = G.state.players[pid];
    const nm = R.nameOfPlayer(G, pid);
    $('curtainAvatar').textContent = R.avatarChar(nm);
    $('curtainTitle').textContent = t('curtainTitle', { name: nm });
    renderAll();
    $('curtain').hidden = false;
    G.curtainFirst = !!first;
  }
  function hideCurtain() {
    if (!G.curtain) return;
    $('curtain').hidden = true;
    G.curtain = false;
    A.unlock(); A.sfx('select');
    beginHumanTurn(false);
  }

  /* ============================================================
     END GAME
     ============================================================ */
  function endGame(results) {
    stopTimer();
    G.phase = 'over'; G.busy = true; G.hint = null; G.selected.clear();
    G.curtain = false; $('curtain').hidden = true;
    G.stats.elapsedMs = Date.now() - G.stats.startAt;
    const mode = G.mode === 'online' ? 'online' : G.mode;
    const rec = loadRecords();
    let iWon = false, recordText = '';
    if (mode === 'pass') {
      rec.games++; rec.byMode.pass.games++;
      saveRecords(rec);
      G.resultInfo = { mode: 'pass', iWon: true, winnerId: results.winner, myId: results.winner, recordText: t('recordModePass', { n: rec.byMode.pass.games }) };
      iWon = true;
    } else {
      const myId = G.online ? (G.online.pid || 0) : 0;
      iWon = mode === 'online' ? (results.winner === myId) : !!results.winnerIsHuman;
      rec.games++; rec.byMode[mode].games++;
      if (iWon) rec.byMode[mode].wins++;
      if (mode !== 'online') {
        if (iWon) { rec.wins++; rec.streak++; if (rec.streak > rec.bestStreak) rec.bestStreak = rec.streak; }
        else rec.streak = 0;
      } else if (iWon) rec.wins++;
      saveRecords(rec);
      const m = rec.byMode[mode];
      if (mode === 'seed') {
        const myP = results.list.find(function (r) { return r.playerId === 0; });
        G.challenge = { won: iWon, turns: G.stats.myTurns, hp: myP ? myP.points : 0 };
      }
      recordText = (mode === 'seed' ? t('recordModeSeed', { w: m.wins, l: m.games - m.wins }) : t('recordModeAI', { w: m.wins, l: m.games - m.wins })) + ' · ' +
        (iWon ? t('recordStreakOn', { n: rec.streak, best: rec.bestStreak }) : t('recordStreakBroken', { best: rec.bestStreak }));
      G.resultInfo = { mode: mode, iWon: iWon, winnerId: results.winner, myId: myId, recordText: recordText };
    }
    renderAll();
    renderChallengeBox();
    A.sfx(iWon ? 'win' : 'lose');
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
    if (!G.state || G.phase !== 'playing' || !isMyTurn() || curP().hasMeld) { el.hidden = true; return; }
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
     STAGING (hand ↔ board) — undo snapshots (current human player)
     ============================================================ */
  function findLoc(id) {
    const st = G.state;
    const me = curP();
    const h = me.hand;
    for (let i = 0; i < h.length; i++) if (h[i].id === id) return { where: 'hand', index: i };
    for (let si = 0; si < st.board.length; si++) {
      const s = st.board[si];
      for (let ti = 0; ti < s.length; ti++) if (s[ti].id === id) return { where: 'board', si: si, ti: ti };
    }
    return null;
  }
  function findTileById(id) {
    const st = G.state;
    const h = curP().hand;
    for (let i = 0; i < h.length; i++) if (h[i].id === id) return h[i];
    for (const s of st.board) for (const tile of s) if (tile.id === id) return tile;
    if (G.turnStart) for (const s of G.turnStart.board) for (const tile of s) if (tile.id === id) return tile;
    return null;
  }
  function cloneSnapshot() {
    return {
      board: G.state.board.map(function (s) { return s.slice(); }),
      hand: curP().hand.slice(),
      retrievedJokers: G.state.retrievedJokers.slice()
    };
  }
  function pushUndo() {
    if (!G.state || G.state.phase !== 'playing' || !isHumanTurn()) return;
    G.undoStack.push(cloneSnapshot());
    if (G.undoStack.length > 80) G.undoStack.shift();
  }
  function popUndo() {
    if (!G.undoStack.length) return false;
    const s = G.undoStack.pop();
    G.state.board = s.board;
    curP().hand = s.hand;
    G.state.retrievedJokers = s.retrievedJokers;
    return true;
  }
  function takeTile(id) {
    const loc = findLoc(id);
    if (!loc) return null;
    const me = curP();
    if (loc.where === 'hand') return me.hand.splice(loc.index, 1)[0];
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
    const me = curP();
    const targetSet = st.board[setIndex];
    const inside = ids.filter(function (id) { return targetSet.some(function (x) { return x.id === id; }); });
    if (inside.length === ids.length) { G.selected.clear(); renderAll(); return; }
    pushUndo();
    const moved = [];
    for (const id of ids) { const tl = takeTile(id); if (tl) moved.push(tl); }
    if (st.board.indexOf(targetSet) < 0) st.board.push(targetSet);
    let cur = targetSet.slice();
    let swappedOut = false;
    const placedIds = [];
    for (const tile of moved) {
      const r = E.addToSet(cur, tile);
      if (r.ok) {
        cur = r.set;
        placedIds.push(tile.id);
        if (r.jokerOut) {
          me.hand.push(r.jokerOut);
          if (st.retrievedJokers.indexOf(r.jokerOut.id) < 0) st.retrievedJokers.push(r.jokerOut.id);
          swappedOut = true;
        }
      } else {
        cur.push(tile);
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
    curP().hand.push.apply(curP().hand, tiles);
    G.selected.clear(); G.hint = null;
    A.sfx('pick');
    renderAll({ popIds: new Set(tiles.map(function (x) { return x.id; })) });
  }

  function reorderHand(ids, beforeId) {
    const hand = curP().hand;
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
      curP().hand.length === G.turnStart.hand.length &&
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
    const hand = curP().hand;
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
    if (!el.animate) return;
    el.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }
    ], { duration: 260, easing: 'ease-out' });
  }

  function onEndTurnClick() {
    if (!isMyTurn()) return;
    const v = E.validatePlay(G.state, G.turnStart);
    if (v.ok) {
      stopTimer();
      if (isGuest()) { guestSendPlay(v); return; }
      const prevBoard = G.state.board.map(function (s) { return s.slice(); });
      const plan = {
        type: v.type,
        newBoard: G.state.board.map(function (s) { return s.slice(); }).filter(function (s) { return s.length > 0; }),
        newHand: curP().hand.slice(),
        tilesUsed: v.tilesPlaced, score: v.score
      };
      const res = E.applyPlan(G.state, plan);
      G.stats.plays += v.tilesPlaced;
      G.stats.turns++; G.stats.myTurns++;
      G.selected.clear(); G.hint = null; G.undoStack = [];
      const reclaims = E.jokerReclaims(prevBoard, G.state.board);
      const ev = { pid: G.state ? 0 : 0, k: reclaims.length ? 'joker' : (v.type === 'meld' ? 'meld' : 'play'), n: v.tilesPlaced, score: v.score };
      if (v.type === 'meld') { A.sfx('chime'); R.toast(t('meldSuccessToast', { score: v.score }), 'good', 1900); }
      else { A.sfx('place'); R.toast(t('playSuccessToast', { n: v.tilesPlaced }), 'good', 1400); }
      renderAll();
      if (isHost()) hostBroadcast(ev);
      if (res) { endGame(res); return; }
      G.busy = true;
      setTimeout(function () { G.busy = false; advance(); }, 380);
    } else if (v.reason === 'noTiles') {
      const changed = !E.sameBoard(G.state.board, G.turnStart.board) ||
        G.state.retrievedJokers.length > 0 ||
        curP().hand.length !== G.turnStart.hand.length;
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
    if (isGuest()) { guestSendDraw(); return; }
    const drew = E.drawTile(G.state);
    G.stats.myTurns++;
    if (drew) { A.sfx('draw'); R.toast(t('drewToast'), '', 1500); }
    else { A.sfx('pick'); R.toast(t('deckEmptyToast'), '', 1700); }
    const res = E.recordPass(G.state);
    renderAll({ popIds: drew ? new Set([drew.id]) : null });
    if (isHost()) hostBroadcast({ k: drew ? 'draw' : 'pass', pid: 0 });
    if (res) { endGame(res); return; }
    G.busy = true;
    setTimeout(function () { G.busy = false; advance(); }, drew ? 520 : 420);
  }

  function advance() {
    stopTimer();
    G.selected.clear(); G.hint = null; G.undoStack = []; G.remote = null;
    E.nextPlayer(G.state);
    G.turnStart = E.snapshotTurn(G.state);
    renderAll();
    if (G.state.phase !== 'playing') return;
    const cur = G.state.players[G.state.current];
    if (isHost()) hostBroadcast();
    if (cur.isHuman) {
      if (isHost()) {
        if (G.state.current === 0) beginHumanTurn(false);
        else beginRemoteTurn(cur.id);
      } else if (G.mode === 'pass') {
        showCurtain(G.state.current, false);
      } else {
        beginHumanTurn(false);
      }
      return;
    }
    G.busy = true;
    runAiSequence();
  }

  /* ============================================================
     AI TURNS (local + host's AI seats)
     ============================================================ */
  async function runAiSequence() {
    G.busy = true;
    while (G.state.phase === 'playing' && !G.state.players[G.state.current].isHuman) {
      await runOneAiTurn();
      if (G.state.phase !== 'playing') break;
      E.nextPlayer(G.state);
      G.turnStart = E.snapshotTurn(G.state);
      renderAll();
      if (isHost()) hostBroadcast();
    }
    G.busy = false;
    if (G.state.phase !== 'playing') return;
    const cur = G.state.players[G.state.current];
    if (cur.isHuman) {
      if (isHost()) {
        if (G.state.current === 0) beginHumanTurn(false);
        else beginRemoteTurn(cur.id);
      } else if (G.mode === 'pass') {
        showCurtain(G.state.current, false);
      } else {
        beginHumanTurn(false);
      }
    }
  }

  function showEventBanner(ev) {
    if (!ev || !G.state) return;
    const p = G.state.players[ev.pid];
    const nm = p ? R.nameOfPlayer(G, ev.pid) : '';
    let text = '', kind = ev.k || 'play';
    if (ev.k === 'joker') text = t('bannerJoker', { name: nm });
    else if (ev.k === 'meld') text = t('bannerMeld', { name: nm, score: ev.score || 0 });
    else if (ev.k === 'play') text = t('bannerPlay', { name: nm, n: ev.n || 0 });
    else if (ev.k === 'draw') text = t('bannerDraw', { name: nm });
    else if (ev.k === 'pass') text = t('bannerPass', { name: nm });
    else if (ev.k === 'timeout') text = t('bannerTimeout', { name: nm });
    else if (ev.k === 'auto') text = t('netAutoPlay', { name: nm });
    else if (ev.k === 'start') return;
    else text = t('bannerPlay', { name: nm, n: ev.n || 0 });
    R.duelBanner(text, kind);
  }

  async function runOneAiTurn() {
    const st = G.state;
    const p = st.players[st.current];
    const lv = st.settings.difficulty;
    G.busy = true;
    R.players(G);
    await sleep(lv === 'easy' ? 520 : lv === 'hard' ? 760 : 640);

    const plan = E.aiPlan(st, lv);
    const chip = document.querySelector('#seats .seat[data-p="' + p.id + '"]');

    if (plan.type === 'draw') {
      const drew = E.drawTile(st);
      if (drew) { A.sfx('draw'); R.toast(t('aiDrawToast', { name: R.nameOfPlayer(G, p.id) }), '', 1300); }
      else { A.sfx('pick'); R.toast(t('aiPassToast', { name: R.nameOfPlayer(G, p.id) }), '', 1300); }
      const res = E.recordPass(st);
      renderAll();
      showEventBanner({ pid: p.id, k: drew ? 'draw' : 'pass' });
      if (isHost()) hostBroadcast({ pid: p.id, k: drew ? 'draw' : 'pass' });
      await sleep(460);
      if (res) endGame(res);
      return;
    }

    const prevIds = new Set();
    for (const s of st.board) for (const x of s) prevIds.add(x.id);
    const prevBoard = st.board.map(function (s) { return s.slice(); });
    const incomingIds = [];
    for (const s of plan.newBoard) for (const x of s) if (!prevIds.has(x.id)) incomingIds.push(x.id);

    const reclaims = E.jokerReclaims(prevBoard, plan.newBoard);
    const res = E.applyPlan(st, plan);
    G.stats.turns++;
    renderAll({ incoming: new Set(incomingIds) });
    const ev = { pid: p.id, k: reclaims.length ? 'joker' : (plan.type === 'meld' ? 'meld' : 'play'), n: plan.tilesUsed, score: plan.score };
    showEventBanner(ev);
    if (plan.type === 'meld') { A.sfx('chime'); R.toast(t('aiMeldToast', { name: R.nameOfPlayer(G, p.id), score: plan.score }), 'good', 1700); }
    else { R.toast(t('aiPlayToast', { name: R.nameOfPlayer(G, p.id), n: plan.tilesUsed }), '', 1200); }
    if (isHost()) hostBroadcast(ev);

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
    const changed = !E.sameBoard(G.state.board, G.turnStart.board) ||
      curP().hand.length !== G.turnStart.hand.length ||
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
    curP().hand = plan.newHand.slice();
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
    if (tgt.closest('.tile')) return;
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
     SEED CHALLENGE (link duel on the same deal)
     ============================================================ */
  function challengeUrl(rec) {
    const p = new URLSearchParams();
    p.set('seed', G.seed || settings.seed || 'ABCD');
    p.set('mode', 'duel');
    if (rec) { p.set('won', rec.won ? '1' : '0'); p.set('turns', String(rec.turns)); p.set('hp', String(rec.hp)); }
    return location.origin + location.pathname + '?' + p.toString();
  }
  function inviteUrl(code) { return location.origin + location.pathname + '?room=' + code; }
  async function copyText(text) {
    let ok = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) { ok = false; }
    }
    root.__tileon.lastCopied = text;
    return ok;
  }
  function renderChallengeBox() {
    const box = $('challengeBox');
    if (G.mode !== 'seed' || !G.challenge) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const recTxt = function (r) { return t('challengeRec', { res: r.won ? t('challengeWinShort') : t('challengeLoseShort'), turns: r.turns, hp: r.hp }); };
    let html = '<div class="cb-title">' + esc(t('challengeBoxTitle', { seed: G.seed })) + '</div>';
    html += '<div class="cb-line mine">' + esc(t('challengeMine', { rec: recTxt(G.challenge) })) + '</div>';
    if (G.challenger) {
      const v = E.compareChallenge(G.challenge, G.challenger);
      html += '<div class="cb-line friend">' + esc(t('challengeFriend', { rec: recTxt(G.challenger) })) + '</div>';
      html += '<div class="cb-verdict ' + (v > 0 ? 'win' : v < 0 ? 'lose' : 'tie') + '">' + esc(t(v > 0 ? 'verdictWin' : v < 0 ? 'verdictLose' : 'verdictTie')) + '</div>';
    } else {
      html += '<div class="cb-verdict tie">' + esc(t('noChallenger')) + '</div>';
    }
    html += '<button type="button" id="btnCopyDuel" class="btn-ghost2 cb-copy">' + esc(t('btnCopyDuel')) + '</button>';
    box.innerHTML = html;
  }

  /* ============================================================
     🌐 ONLINE — lobby, rooms, host, guest
     ============================================================ */
  const L = { open: false, rooms: new Map(), renderT: null };
  let joinTimer = null, joinTimer2 = null;
  let hostRoomT = null;
  let silentSince = 0, hostSilentWarned = false;

  function onNetStatus(st, info) {
    const dot = document.querySelector('#onlineStatus .dot');
    const txt = $('onlineStatusText');
    $('onlineStatus').dataset.st = st;
    if (dot) dot.className = 'dot ' + st;
    if (txt) txt.textContent = st === 'ready' ? t('netReady') + (info && info.broker ? ' · ' + info.broker : '') : st === 'connecting' ? t('netConnecting') : st === 'unsupported' ? t('netUnsupported') : st === 'closed' ? t('netClosed') : t('netConnecting');
    if (st === 'ready' && L.open) { /* subscription is (re)done in onNetReconnect or by ensure() */ }
  }

  function onNetReconnect() {
    if (G.phase === 'playing' || G.phase === 'over') {
      if (isHost() && G.state) { publishAnn(); hostBroadcast(); for (let i = 1; i < G.state.players.length; i++) if (G.state.players[i].isHuman) hostSendHand(i); }
      else if (isGuest()) { guestSendResync(); R.toast(t('netReconnected'), 'good', 1600); }
    }
  }

  function onNetMsg(kind, code, pid, msg) {
    if (!msg || !msg.t) return;
    if (kind === 'lobby') {
      if (msg.t === 'ann') {
        if (msg.st === 'waiting' && msg.code) L.rooms.set(msg.code, msg); else L.rooms.delete(msg.code);
        scheduleLobbyRender();
      }
      return;
    }
    if (kind === 'hand') {
      if (G.room && code === G.room.code && msg.t === 'hand' && G.online && G.online.role === 'guest' && msg.to === G.online.pid) guestOnHand(msg);
      return;
    }
    G.lastRoomMsgAt = Date.now();
    if (G.room && code === G.room.code) {
      if (G.room.role === 'host') hostOnMsg(msg);
      else guestOnMsg(msg);
    }
  }

  function scheduleLobbyRender() {
    if (L.renderT) return;
    L.renderT = setTimeout(function () { L.renderT = null; renderLobby(); }, 110);
  }

  function lobbyOpen() {
    L.rooms.clear();
    if (L.open) { Net.unsubLobby(); }
    L.open = true;
    Net.ensure().then(function (ok) {
      if (!ok || !L.open) { renderLobby(); return; }
      Net.subLobby();
      renderLobby();
    });
  }
  function lobbyClose() {
    L.open = false;
    try { Net.unsubLobby(); } catch (e) { /* ignore */ }
    L.rooms.clear();
  }
  function renderLobby() {
    const el = $('roomList');
    if (!el) return;
    const now = Date.now();
    const rooms = [];
    L.rooms.forEach(function (r) { if (now - (r.ts || 0) < 12000 && r.n < r.max) rooms.push(r); });
    rooms.sort(function (a, b) { return b.n - a.n || (b.ts || 0) - (a.ts || 0); });
    $('lobbyCount').textContent = rooms.length ? t('lobbyRooms', { n: rooms.length }) : '';
    if (!rooms.length) { el.innerHTML = '<div class="room-empty">' + esc(t('lobbyEmpty')) + '</div>'; return; }
    el.innerHTML = rooms.map(function (r) {
      const diffTxt = t(r.diff === 'easy' ? 'diffEasy' : r.diff === 'hard' ? 'diffHard' : 'diffNormal');
      const timeTxt = r.timer ? r.timer + 's' : t('timerInf');
      return '<button type="button" class="room-row" data-join="' + esc(r.code) + '">' +
        '<span class="rr-code">' + esc(r.code) + '</span>' +
        '<span class="rr-host">' + esc(r.host || '?') + '</span>' +
        '<span class="rr-meta">' + r.n + '/' + r.max + ' · ' + diffTxt + ' · ' + timeTxt + '</span>' +
        '<span class="rr-go">▶</span></button>';
    }).join('');
  }

  function publishAnn() {
    const rm = G.room;
    if (!rm || rm.role !== 'host') return;
    rm.lastAnnAt = Date.now();
    Net.pubRoom(rm.code, { t: 'ann', v: 2, code: rm.code, host: rm.players[0] ? rm.players[0].nick : '', n: rm.players.length, max: rm.max, diff: rm.diff, timer: rm.timer, st: rm.st, ts: Date.now() }, true);
  }
  function roomPlayersPublic() {
    const rm = G.room;
    return rm.players.map(function (p) { return { pid: p.pid, nick: p.nick, ai: false, on: p.online !== false, host: p.pid === 0 }; });
  }
  function hostBroadcastRoom() {
    const rm = G.room;
    if (!rm || rm.role !== 'host') return;
    const map = {};
    rm.players.forEach(function (p) { if (p.cid) map[p.cid] = p.pid; });
    Net.pubRoom(rm.code, { t: 'room', code: rm.code, players: roomPlayersPublic(), max: rm.max, diff: rm.diff, timer: rm.timer, st: rm.st, map: map });
  }

  function createRoom() {
    if (G.online) return;
    if (G.room && G.room.role === 'host' && G.room.pending) return;
    Net.ensure().then(function (ok) {
      if (!ok) { R.toast(t('netClosed'), 'error', 2400); return; }
      A.unlock(); A.sfx('select');
      let code = Net.newCode(4);
      let guard = 0;
      while (L.rooms.has(code) && guard++ < 30) code = Net.newCode(4);
      lobbyClose();
      const nick = nickname(); saveNick(nick);
      G.room = {
        code: code, role: 'host', pending: true, pid: 0, st: 'waiting',
        max: settings.count, diff: settings.difficulty, timer: settings.timer,
        players: [{ pid: 0, nick: nick, cid: Net.clientId, online: true, lastSeen: Date.now(), host: true }],
        lastAnnAt: 0
      };
      Net.subRoom(code);
      publishAnn();
      G.room.pending = false;
      showRoomLobby();
    });
  }

  function quickMatch() {
    if (G.online) return;
    Net.ensure().then(function (ok) {
      if (!ok) { R.toast(t('netClosed'), 'error', 2400); return; }
      // wait a little for retained lobby announcements to arrive
      const started = Date.now();
      (function tryPick() {
        const now = Date.now();
        const cands = [];
        L.rooms.forEach(function (r) { if (now - (r.ts || 0) < 12000 && r.n < r.max && r.st === 'waiting') cands.push(r); });
        cands.sort(function (a, b) { return b.n - a.n || (b.ts || 0) - (a.ts || 0); });
        const code = String($('joinCodeInput').value || '').trim();
        if (cands.length) { joinRoom(cands[0].code); return; }
        if (now - started < 900) { setTimeout(tryPick, 150); return; }
        R.toast(t('lobbySearching'), '', 900);
        createRoom();
      })();
    });
  }

  function joinRoom(rawCode) {
    const code = Net.normCode(rawCode);
    if (code.length !== 4) { R.toast(t('roomNotFound'), 'error', 2200); return; }
    if (G.online) return;
    Net.ensure().then(function (ok) {
      if (!ok) { R.toast(t('netClosed'), 'error', 2400); return; }
      lobbyClose();
      const nick = nickname(); saveNick(nick);
      G.room = { code: code, role: 'guest', pending: true, pid: null, host: '', max: 4, diff: 'normal', timer: 60, st: 'waiting', players: [] };
      Net.subRoom(code);
      Net.pubRoom(code, { t: 'join', code: code, cid: Net.clientId, nick: nick });
      clearTimeout(joinTimer); clearTimeout(joinTimer2);
      joinTimer = setTimeout(function () {
        if (G.room && G.room.pending && G.room.code === code) Net.pubRoom(code, { t: 'join', code: code, cid: Net.clientId, nick: nick });
      }, 1500);
      joinTimer2 = setTimeout(function () {
        if (G.room && G.room.pending && G.room.code === code) {
          R.toast(t('joinTimeout'), 'error', 2600);
          Net.unsubRoom(code); G.room = null;
          if (settings.mode === 'online') lobbyOpen();
        }
      }, 6500);
    });
  }

  /* ---------- host room message handling ---------- */
  function hostOnMsg(msg) {
    const rm = G.room;
    if (!rm || rm.role !== 'host') return;
    switch (msg.t) {
      case 'join': hostOnJoin(msg); break;
      case 'hb': hostOnHeartbeat(msg); break;
      case 'bye': hostOnBye(msg); break;
      case 'act': hostOnAct(msg); break;
      case 'resync': hostOnResync(msg); break;
      default: break;
    }
  }
  function hostOnJoin(msg) {
    const rm = G.room;
    const cid = String(msg.cid || '');
    if (!cid) return;
    if (rm.st === 'playing' || rm.st === 'over') { Net.pubRoom(rm.code, { t: 'deny', to: cid, why: 'playing' }); return; }
    if (rm.st !== 'waiting') return;
    const nick = cleanNick(msg.nick);
    let pl = rm.players.find(function (p) { return p.cid === cid; });
    if (!pl) {
      if (rm.players.length >= rm.max) { Net.pubRoom(rm.code, { t: 'deny', to: cid, why: 'full' }); return; }
      pl = { pid: rm.players.length, nick: nick, cid: cid, online: true, lastSeen: Date.now(), host: false };
      rm.players.push(pl);
    } else {
      pl.online = true; pl.lastSeen = Date.now(); if (nick) pl.nick = nick;
    }
    Net.pubRoom(rm.code, { t: 'welcome', to: cid, code: rm.code, pid: pl.pid, host: rm.players[0] ? rm.players[0].nick : '', players: roomPlayersPublic(), max: rm.max, diff: rm.diff, timer: rm.timer, st: rm.st });
    hostBroadcastRoom();
    publishAnn();
    renderRoomLobby();
    A.sfx('select');
  }
  function hostOnHeartbeat(msg) {
    const rm = G.room;
    const pl = rm.players.find(function (p) { return p.cid === msg.cid; });
    if (pl) pl.lastSeen = Date.now();
    if (G.state && G.state.phase === 'playing' && pl) {
      const p = G.state.players.find(function (x) { return x.cid === msg.cid; });
      if (p && p.online === false) { p.online = true; delete p.autoAI; hostBroadcast(); }
    }
  }
  function hostOnBye(msg) {
    const rm = G.room;
    const idx = rm.players.findIndex(function (p) { return p.cid === msg.cid; });
    if (idx < 0 && !G.state) return;
    if (rm.st === 'waiting') {
      if (idx > 0) {
        rm.players.splice(idx, 1);
        rm.players.forEach(function (p, i) { p.pid = i; });
        hostBroadcastRoom(); publishAnn(); renderRoomLobby();
      }
      return;
    }
    if (G.state) {
      const p = G.state.players.find(function (x) { return x.cid === msg.cid; });
      if (p) { p.online = false; R.toast(t('netOffline', { name: p.nick || R.nameOfPlayer(G, p.id) }), '', 2400); hostBroadcast(); }
    }
  }
  function hostOnResync(msg) {
    const rm = G.room;
    if (!rm || rm.role !== 'host') return;
    const pl = rm.players.find(function (p) { return p.cid === msg.cid; });
    if (pl) pl.lastSeen = Date.now();
    if (!G.state || G.state.phase !== 'playing') return;
    const targetPid = pl ? pl.pid : +msg.pid;
    const p = G.state.players[targetPid];
    if (p) { p.online = true; delete p.autoAI; }
    hostSendHand(targetPid);
    hostBroadcast();
  }

  function hostReject(pid, why) {
    Net.pubRoom(G.room.code, { t: 'reject', to: pid, why: why || 'invalid' });
    hostSendHand(pid);
    hostBroadcast();
  }

  function hostOnAct(msg) {
    if (!isHost() || !G.state || G.state.phase !== 'playing') return;
    const s = G.state;
    const pid = +msg.pid;
    if (pid !== s.current) return;
    const p = s.players[pid];
    if (!p || p.isAI) return;
    if (p.cid && msg.cid && msg.cid !== p.cid) return;
    const pl = G.room.players.find(function (x) { return x.cid === p.cid; });
    if (pl) pl.lastSeen = Date.now();
    p.online = true; delete p.autoAI;
    if (msg.a === 'draw') { hostDoDraw(pid, { pid: pid, k: 'draw' }); return; }
    if (msg.a !== 'play') return;
    let newBoard, newHand;
    try {
      newBoard = (msg.board || []).map(function (set) { return set.map(function (id) { const tl = G.deckMap[id]; if (!tl) throw new Error('tile'); return tl; }); }).filter(function (set) { return set.length > 0; });
      newHand = (msg.hand || []).map(function (id) { const tl = G.deckMap[id]; if (!tl) throw new Error('tile'); return tl; });
    } catch (e) { hostReject(pid, 'badTile'); return; }
    if (!G.turnStart) return;
    const oldBoard = s.board, oldHand = p.hand;
    s.board = newBoard; p.hand = newHand;
    const prevJokers = [];
    for (const set of G.turnStart.board) for (const x of set) if (x.joker) prevJokers.push(x.id);
    const handIds = new Set(p.hand.map(function (x) { return x.id; }));
    s.retrievedJokers = prevJokers.filter(function (id) { return handIds.has(id); });
    const v = E.validatePlay(s, G.turnStart);
    if (!v.ok) {
      s.board = oldBoard; p.hand = oldHand; s.retrievedJokers = [];
      hostReject(pid, v.reason || 'invalid');
      return;
    }
    const reclaims = E.jokerReclaims(G.turnStart.board, s.board);
    const plan = { type: v.type, newBoard: s.board, newHand: p.hand, tilesUsed: v.tilesPlaced, score: v.score };
    const res = E.applyPlan(s, plan);
    G.stats.turns++; G.stats.plays += v.tilesPlaced;
    stopTimer(); G.remote = null;
    const ev = { pid: pid, k: reclaims.length ? 'joker' : (v.type === 'meld' ? 'meld' : 'play'), n: v.tilesPlaced, score: v.score };
    renderAll();
    showEventBanner(ev);
    hostSendHand(pid);
    if (res) { hostBroadcast(ev); endGame(res); return; }
    hostBroadcast(ev);
    G.busy = true;
    setTimeout(function () { G.busy = false; advance(); }, 420);
  }

  function hostDoDraw(pid, ev) {
    const s = G.state;
    if (!s || s.phase !== 'playing') return;
    stopTimer(); G.remote = null;
    const drew = E.drawTile(s);
    if (drew) A.sfx('draw'); else A.sfx('pick');
    const res = E.recordPass(s);
    const evx = ev || { pid: pid, k: drew ? 'draw' : 'pass' };
    renderAll({ popIds: drew ? new Set([drew.id]) : null });
    showEventBanner(evx);
    hostSendHand(pid);
    if (res) { hostBroadcast(evx); endGame(res); return; }
    hostBroadcast(evx);
    G.busy = true;
    setTimeout(function () { G.busy = false; advance(); }, 480);
  }

  function hostRemoteTimeout() {
    if (!isHost() || !G.state || G.state.phase !== 'playing') return;
    const pid = G.state.current;
    if (pid === 0 || !G.remote || G.remote.pid !== pid) return;
    R.toast(t('timeoutToast'), 'error', 2200); A.sfx('error');
    hostDoDraw(pid, { pid: pid, k: 'timeout' });
  }

  function hostTurnLeftMs() {
    if (!tInfo) return null;
    if (tInfo.kind === 'local' || tInfo.kind === 'remote') return Math.max(0, Math.round(tInfo.deadline - performance.now()));
    return null;
  }

  function hostBroadcast(ev) {
    if (!isHost() || !G.state) return;
    G.netSeq = (G.netSeq || 0) + 1;
    const s = G.state;
    const msg = {
      t: 'state', seq: G.netSeq, turnNo: s.turnNo, cur: s.current, phase: s.phase, deck: s.deck.length,
      board: s.board.map(function (set) { return set.map(function (x) { return x.id; }); }),
      players: s.players.map(function (p) {
        return { pid: p.id, nick: p.nick || R.nameOfPlayer(G, p.id), ai: !!p.isAI, hc: p.hand.length, hm: !!p.hasMeld, on: p.isAI ? true : p.online !== false, auto: !!p.autoAI };
      }),
      passes: s.passes, timer: s.settings.timer, diff: s.settings.difficulty, seed: s.seed,
      tl: hostTurnLeftMs(), ev: ev || null,
      res: s.results ? { winner: s.results.winner, winnerIsHuman: s.results.winnerIsHuman, reason: s.results.reason, list: s.results.list } : null
    };
    Net.pubRoom(G.room.code, msg);
  }
  function hostSendHand(pid) {
    if (!isHost() || !G.state) return;
    const p = G.state.players[pid];
    if (!p) return;
    Net.pubHand(G.room.code, pid, { t: 'hand', to: pid, seq: G.netSeq || 0, hand: p.hand.map(function (x) { return x.id; }), hm: !!p.hasMeld, turnNo: G.state.turnNo });
  }

  function beginRemoteTurn(pid) {
    G.viewer = 0;
    G.remote = { pid: pid, autoAt: 0 };
    G.busy = false;
    renderAll();
    startRemoteTimer();
    R.toast(t('turnLabel', { name: R.nameOfPlayer(G, pid) }), '', 1500);
  }

  function hostTick() {
    const rm = G.room;
    if (!rm || rm.role !== 'host') return;
    const now = Date.now();
    if (rm.st === 'waiting' && now - (rm.lastAnnAt || 0) > 4000) publishAnn();
    if (!G.state || G.state.phase !== 'playing') return;
    let changed = false;
    G.state.players.forEach(function (p) {
      if (p.isAI || p.id === 0 || !p.cid) return;
      const pl = rm.players.find(function (x) { return x.cid === p.cid; });
      const seen = pl ? pl.lastSeen : 0;
      if (p.online !== false && now - seen > 12000) {
        p.online = false; changed = true;
        R.toast(t('netOffline', { name: p.nick || R.nameOfPlayer(G, p.id) }), '', 2600);
      }
    });
    if (changed) hostBroadcast();
    const cur = G.state.players[G.state.current];
    if (G.state.phase === 'playing' && cur.isHuman && cur.id !== 0 && G.remote && G.remote.pid === cur.id && cur.online === false) {
      if (!G.remote.autoAt) G.remote.autoAt = now + 4000;
      else if (now > G.remote.autoAt && !G.busy) hostAutoPlayFor(cur.id);
    }
  }

  async function hostAutoPlayFor(pid) {
    const s = G.state;
    if (!s || s.phase !== 'playing' || s.current !== pid) return;
    const p = s.players[pid];
    if (!p) return;
    p.autoAI = true;
    stopTimer(); G.remote = null;
    G.busy = true;
    R.toast(t('netAutoPlay', { name: p.nick || R.nameOfPlayer(G, pid) }), '', 2200);
    hostBroadcast({ pid: pid, k: 'auto' });
    renderAll();
    await sleep(750);
    if (!G.state || G.state.phase !== 'playing' || G.state.current !== pid) { G.busy = false; return; }
    const plan = E.aiPlan(s, 'normal');
    if (plan.type === 'draw') {
      const drew = E.drawTile(s);
      const res = E.recordPass(s);
      hostSendHand(pid);
      if (res) { hostBroadcast({ pid: pid, k: 'draw' }); endGame(res); return; }
      hostBroadcast({ pid: pid, k: 'draw' });
    } else {
      const reclaims = E.jokerReclaims(s.board, plan.newBoard);
      const res = E.applyPlan(s, plan);
      G.stats.turns++;
      hostSendHand(pid);
      const e2 = { pid: pid, k: reclaims.length ? 'joker' : (plan.type === 'meld' ? 'meld' : 'play'), n: plan.tilesUsed, score: plan.score };
      showEventBanner(e2);
      renderAll();
      if (res) { hostBroadcast(e2); endGame(res); return; }
      hostBroadcast(e2);
    }
    G.busy = false;
    await sleep(420);
    if (G.state.phase === 'playing') advance();
  }

  function hostStart() {
    const rm = G.room;
    if (!rm || rm.role !== 'host' || rm.st !== 'waiting') return;
    const humans = rm.players.slice();
    const fill = $('chkFillAI').checked;
    if (humans.length < 2 && !fill) return;
    if (humans.length < 1) return;
    A.unlock(); A.sfx('open');
    const aiKeys = ['ai1', 'ai2', 'ai3'];
    const seats = humans.map(function (h) { return { isHuman: true, nick: h.nick, cid: h.cid }; });
    let ai = 0;
    while (seats.length < rm.max && ai < 3) {
      const k = aiKeys[ai];
      seats.push({ isHuman: false, ai: true, key: k, nick: t(k) });
      ai++;
    }
    const seed = E.makeSeedCode();
    const cfg = seats.map(function (s, i) { return { key: s.isHuman ? ('p' + i) : s.key, isHuman: !!s.isHuman }; });
    G.state = E.createGame({ seed: seed, players: cfg, difficulty: rm.diff, timer: rm.timer });
    G.state.players.forEach(function (p, i) {
      p.nick = seats[i].nick; p.ai = !!seats[i].ai; p.isAI = !!seats[i].ai; p.isHuman = !!seats[i].isHuman;
      if (seats[i].isHuman) { p.cid = seats[i].cid; p.online = true; }
    });
    G.mode = 'online'; G.seed = seed; G.deckMap = buildDeckMap();
    G.online = { role: 'host', code: rm.code, pid: 0 };
    G.phase = 'playing'; G.viewer = 0; G.curtain = false; G.busy = false; G.remote = null;
    G.selected.clear(); G.undoStack = []; G.hint = null; G.netSeq = 0; G.resultInfo = null;
    G.stats = { turns: 0, myTurns: 0, plays: 0, startAt: Date.now(), elapsedMs: 0 };
    G.turnStart = E.snapshotTurn(G.state);
    rm.st = 'playing';
    publishAnn();
    const assign = {};
    seats.forEach(function (s, i) { if (s.isHuman && s.cid) assign[s.cid] = i; });
    Net.pubRoom(rm.code, { t: 'start', code: rm.code, seed: seed, players: seats.map(function (s, i) { return { pid: i, nick: s.nick, ai: !!s.ai }; }), assign: assign, diff: rm.diff, timer: rm.timer, host: 0 });
    showGameScreen();
    G.turnStart = E.snapshotTurn(G.state);
    for (let i = 1; i < seats.length; i++) if (seats[i].isHuman) hostSendHand(i);
    hostBroadcast();
    beginHumanTurn(true);
  }

  /* ---------- guest session ---------- */
  function guestOnMsg(msg) {
    const rm = G.room;
    if (!rm) return;
    if (rm.pending) {
      if (msg.t === 'ann' && rm.code === code) {
        if (msg.st === 'playing') { clearTimeout(joinTimer); clearTimeout(joinTimer2); R.toast(t('roomPlaying'), 'error', 2400); Net.unsubRoom(rm.code); G.room = null; if (settings.mode === 'online') lobbyOpen(); }
        else if (msg.st === 'closed' || !msg.st) { clearTimeout(joinTimer); clearTimeout(joinTimer2); R.toast(t('roomClosed'), 'error', 2400); Net.unsubRoom(rm.code); G.room = null; if (settings.mode === 'online') lobbyOpen(); }
        return;
      }
      if (msg.t === 'welcome' && msg.to === Net.clientId) {
        clearTimeout(joinTimer); clearTimeout(joinTimer2);
        rm.pending = false; rm.pid = msg.pid; rm.host = msg.host || '';
        rm.players = msg.players || []; rm.max = msg.max || rm.max; rm.diff = msg.diff || rm.diff; rm.timer = msg.timer;
        rm.st = msg.st || 'waiting';
        Net.subHand(rm.code, rm.pid);
        $('roomLobby').hidden = true;
        showRoomLobby();
        return;
      }
      if (msg.t === 'deny' && msg.to === Net.clientId) {
        clearTimeout(joinTimer); clearTimeout(joinTimer2);
        R.toast(t(msg.why === 'full' ? 'roomFull' : msg.why === 'playing' ? 'roomPlaying' : 'roomClosed'), 'error', 2400);
        Net.unsubRoom(rm.code); G.room = null;
        if (settings.mode === 'online') lobbyOpen();
        return;
      }
      return;
    }
    switch (msg.t) {
      case 'room': {
        rm.players = msg.players || rm.players; rm.max = msg.max || rm.max; rm.diff = msg.diff || rm.diff; rm.timer = msg.timer; rm.st = msg.st || rm.st;
        if (msg.map && msg.map[Net.clientId] !== undefined && msg.map[Net.clientId] !== rm.pid) {
          Net.unsubHand(rm.code, rm.pid); rm.pid = msg.map[Net.clientId]; Net.subHand(rm.code, rm.pid);
        }
        renderRoomLobby();
        break;
      }
      case 'start': beginOnlineGuest(msg); break;
      case 'state': guestOnState(msg); break;
      case 'reject': if (msg.to === rm.pid) guestOnReject(msg); break;
      case 'rematch': guestOnRematch(); break;
      case 'close': guestOnClose(); break;
      case 'hb': G.lastHostMsgAt = Date.now(); break;
      default: break;
    }
  }

  function guestOnClose() {
    R.toast(t('hostLeft'), '', 2400);
    leaveRoomLocal();
  }

  function beginOnlineGuest(msg) {
    const rm = G.room;
    if (!rm) return;
    if (!msg.assign || msg.assign[Net.clientId] === undefined) return;
    const myPid = msg.assign[Net.clientId];
    A.unlock(); A.sfx('open');
    clearTimeout(joinTimer); clearTimeout(joinTimer2);
    rm.pending = false; rm.pid = myPid; rm.st = 'playing';
    rm.players = (msg.players || []).map(function (p) { return { pid: p.pid, nick: p.nick, ai: !!p.ai, host: p.pid === (msg.host || 0) }; });
    rm.max = rm.players.length; rm.diff = msg.diff; rm.timer = msg.timer;
    const cfg = msg.players.map(function (p, i) { return { key: p.ai ? ('ai' + (i + 1)) : ('p' + i), isHuman: !p.ai }; });
    G.deckMap = buildDeckMap();
    const base = E.createGame({ seed: msg.seed, players: cfg, difficulty: msg.diff, timer: msg.timer });
    base.players.forEach(function (p, i) {
      p.nick = msg.players[i].nick; p.ai = !!msg.players[i].ai; p.isAI = !!msg.players[i].ai; p.isHuman = !msg.players[i].ai;
      if (i !== myPid) p.hand = makePlaceholders(p.hand.length);
    });
    base.deck = new Array(base.deck.length);
    G.state = base;
    G.mode = 'online'; G.seed = msg.seed;
    G.online = { role: 'guest', code: rm.code, pid: myPid };
    G.phase = 'playing'; G.viewer = myPid; G.curtain = false; G.busy = false; G.remote = null;
    G.selected.clear(); G.undoStack = []; G.hint = null; G.resultInfo = null;
    G.guestSeq = -1; G.guestTurnNo = 0; G.lastHostMsgAt = Date.now(); G.lastTl = base.settings.timer * 1000;
    G.stats = { turns: 0, myTurns: 0, plays: 0, startAt: Date.now(), elapsedMs: 0 };
    G.turnStart = E.snapshotTurn(base);
    Net.subHand(rm.code, myPid);
    showGameScreen();
    renderAll();
    R.toast(t('turnLabel', { name: R.nameOfPlayer(G, base.current) }), '', 1700);
    if (base.current === myPid) { G.guestTurnNo = base.turnNo; beginGuestTurn(true); }
    else if (base.settings.timer) startGuestTimer(G.lastTl);
  }

  function beginGuestTurn(first) {
    G.viewer = G.online.pid;
    G.state.retrievedJokers = [];
    G.turnStart = E.snapshotTurn(G.state);
    G.selected.clear(); G.hint = null; G.undoStack = []; G.busy = false; G.curtain = false;
    renderAll();
    if (G.state.settings.timer) startGuestTimer(G.lastTl);
    A.sfx('turn');
    R.toast(t('turnStartToast'), first ? '' : 'good', 1700);
  }

  function guestSendResync() {
    if (!isGuest() || !G.room) return;
    Net.pubRoom(G.room.code, { t: 'resync', code: G.room.code, cid: Net.clientId, pid: G.online.pid });
  }

  function guestSendPlay(v) {
    const s = G.state, p = s.players[G.online.pid];
    G.busy = true; stopTimer();
    updateActionButtons();
    Net.pubRoom(G.room.code, {
      t: 'act', code: G.room.code, pid: G.online.pid, cid: Net.clientId, a: 'play', type: v.type,
      board: s.board.map(function (set) { return set.map(function (x) { return x.id; }); }).filter(function (set) { return set.length > 0; }),
      hand: p.hand.map(function (x) { return x.id; }),
      turnNo: s.turnNo
    });
    const myTurn = s.turnNo;
    setTimeout(function () {
      if (isGuest() && G.busy && G.state && G.state.phase === 'playing' && G.state.current === G.online.pid && G.state.turnNo === myTurn) guestSendResync();
    }, 5000);
  }
  function guestSendDraw() {
    G.busy = true; stopTimer();
    updateActionButtons();
    Net.pubRoom(G.room.code, { t: 'act', code: G.room.code, pid: G.online.pid, cid: Net.clientId, a: 'draw', turnNo: G.state.turnNo });
    const myTurn = G.state.turnNo;
    setTimeout(function () {
      if (isGuest() && G.busy && G.state && G.state.phase === 'playing' && G.state.current === G.online.pid && G.state.turnNo === myTurn) guestSendResync();
    }, 5000);
  }

  function guestOnState(msg) {
    if (!isGuest() || !G.state) return;
    const s = G.state;
    if (typeof msg.seq === 'number') { if (msg.seq < G.guestSeq) return; G.guestSeq = msg.seq; }
    G.lastHostMsgAt = Date.now();
    const me = G.online.pid;
    s.board = (msg.board || []).map(function (set) { return set.map(function (id) { return G.deckMap[id]; }).filter(Boolean); });
    (msg.players || []).forEach(function (q, i) {
      const p = s.players[i]; if (!p) return;
      p.nick = q.nick; p.ai = !!q.ai; p.isAI = !!q.ai; p.hasMeld = !!q.hm; p.online = q.on !== false; p.autoAI = !!q.auto;
      if (i !== me) p.hand = makePlaceholders(q.hc);
    });
    const myQ = (msg.players || [])[me];
    if (myQ && myQ.hc !== s.players[me].hand.length) guestSendResync();
    s.current = msg.cur; s.turnNo = msg.turnNo; s.passes = msg.passes || 0;
    s.settings.timer = msg.timer; s.settings.difficulty = msg.diff;
    s.deck = new Array(msg.deck || 0);
    if (msg.res) { s.results = { winner: msg.res.winner, winnerIsHuman: msg.res.winnerIsHuman, reason: msg.res.reason, list: msg.res.list }; s.winner = msg.res.winner; }
    s.phase = msg.phase;
    G.lastTl = typeof msg.tl === 'number' ? msg.tl : 0;
    if (msg.ev && msg.ev.pid !== me) showEventBanner(msg.ev);
    if (msg.phase === 'over') {
      if (G.phase !== 'over') guestEndGame();
      renderAll();
      return;
    }
    if (msg.cur === me) {
      if (G.guestTurnNo !== msg.turnNo) { G.guestTurnNo = msg.turnNo; beginGuestTurn(false); }
      else { G.busy = false; G.selected.clear(); renderAll(); if (s.settings.timer) startGuestTimer(G.lastTl); }
    } else {
      const wasMine = G.guestTurnNo !== 0;
      G.guestTurnNo = 0; G.busy = false; G.selected.clear(); G.undoStack = []; G.hint = null;
      stopTimer();
      if (s.settings.timer) startGuestTimer(G.lastTl);
      renderAll();
      if (wasMine) A.sfx('pick');
    }
  }

  function guestOnHand(msg) {
    if (!isGuest() || !G.state) return;
    const me = G.online.pid;
    if (msg.to !== me) return;
    const p = G.state.players[me];
    p.hand = (msg.hand || []).map(function (id) { return G.deckMap[id]; }).filter(Boolean);
    p.hasMeld = !!msg.hm;
    renderAll();
  }

  function guestOnReject() {
    G.busy = false; G.selected.clear(); G.hint = null; G.undoStack = [];
    R.toast(t('netReject'), 'error', 2200); A.sfx('error');
    guestSendResync();
  }

  function guestEndGame() {
    stopTimer();
    G.phase = 'over'; G.busy = true; G.hint = null; G.selected.clear();
    $('curtain').hidden = true;
    G.stats.elapsedMs = Date.now() - G.stats.startAt;
    const results = G.state.results;
    const myId = G.online.pid;
    const won = results.winner === myId;
    const rec = loadRecords();
    rec.games++; rec.byMode.online.games++; if (won) { rec.wins++; rec.byMode.online.wins++; }
    saveRecords(rec);
    G.resultInfo = { mode: 'online', iWon: won, winnerId: results.winner, myId: myId, recordText: t('recordModeOnline', { w: rec.byMode.online.wins, l: rec.byMode.online.games - rec.byMode.online.wins }) };
    renderAll();
    A.sfx(won ? 'win' : 'lose');
    R.result(G, results);
    setTimeout(function () { $('resultModal').hidden = false; }, 480);
  }

  function guestOnRematch() {
    stopTimer();
    $('resultModal').hidden = true;
    if (G.room) G.room.st = 'waiting';
    G.state = null; G.online = null; G.remote = null; G.busy = false;
    showTitle();
    showRoomLobby();
  }

  function reopenRoom() {
    const rm = G.room;
    if (!rm || rm.role !== 'host') return;
    stopTimer();
    $('resultModal').hidden = true;
    G.state = null; G.online = null; G.remote = null; G.busy = false;
    rm.st = 'waiting';
    rm.players.forEach(function (p) { p.online = true; p.lastSeen = Date.now(); });
    publishAnn();
    hostBroadcastRoom();
    Net.pubRoom(rm.code, { t: 'rematch', code: rm.code });
    showTitle();
    showRoomLobby();
  }

  function leaveRoomLocal() {
    const rm = G.room;
    stopTimer();
    if (rm && rm.role === 'guest' && rm.pid !== null && rm.pid !== undefined) {
      Net.pubRoom(rm.code, { t: 'bye', code: rm.code, cid: Net.clientId, pid: rm.pid });
      Net.unsubHand(rm.code, rm.pid);
    }
    if (rm) Net.unsubRoom(rm.code);
    G.room = null; G.online = null; G.state = null; G.remote = null; G.busy = false; G.phase = 'title';
    clearTimeout(joinTimer); clearTimeout(joinTimer2);
    $('roomLobby').hidden = true; $('resultModal').hidden = true; $('curtain').hidden = true; $('scoreModal').hidden = true;
    showTitle();
    if (settings.mode === 'online') lobbyOpen();
  }
  function hostCloseRoom() {
    const rm = G.room;
    if (rm && rm.role === 'host') {
      Net.pubRoom(rm.code, { t: 'close', code: rm.code, why: 'host' });
      Net.clearRoomRetained(rm.code);
    }
    leaveRoomLocal();
  }
  function leaveOnlineGame() {
    if (!G.room) { showTitle(); return; }
    if (G.room.role === 'host') hostCloseRoom();
    else leaveRoomLocal();
  }
  function leaveRoomClick() {
    if (!G.room) return;
    if (G.room.role === 'host') hostCloseRoom();
    else leaveRoomLocal();
    R.toast(t('roomLeft'), '', 1500);
  }

  function onRoomLobbyMessage(ev) {
    const rm = G.room;
    if (!rm) return;
    if (ev.target && ev.target.id === 'chkFillAI') { renderRoomLobby(); return; }
  }

  function renderRoomLobby() {
    const rm = G.room;
    if (!rm || !$('roomLobby')) return;
    const isHostRoom = rm.role === 'host';
    $('roomCode').textContent = rm.code;
    const max = rm.max || 4;
    const humans = rm.players || [];
    const fillAI = isHostRoom && $('chkFillAI').checked;
    const aiNames = [t('ai1'), t('ai2'), t('ai3')];
    let html = '';
    const myPid = isHostRoom ? 0 : rm.pid;
    for (let i = 0; i < max; i++) {
      const h = humans[i];
      if (h) {
        const me = (h.pid === myPid);
        html += '<div class="slot filled' + (me ? ' me' : '') + (h.online === false || h.on === false ? ' off' : '') + '">' +
          '<span class="savatar" style="background:' + R.avatarBg(i) + '">' + esc(R.avatarChar(h.nick)) + '</span>' +
          '<b>' + esc(h.nick) + '</b>' + (h.host ? '<i class="tag host">' + esc(t('youAreHost')) + '</i>' : '') +
          (me ? '<i class="tag me">' + esc(t('me')) + '</i>' : '') + '</div>';
      } else if (fillAI) {
        const n = i - humans.length;
        html += '<div class="slot ai"><span class="savatar ai">AI</span><b>' + esc(aiNames[Math.min(n, 2)] || ('AI ' + (n + 1))) + '</b><i class="tag ai">' + esc(t('aiBadge')) + '</i></div>';
      } else {
        html += '<div class="slot empty"><span class="savatar empty">+</span><b>' + esc(t('seatEmpty')) + '</b></div>';
      }
    }
    $('roomPlayers').innerHTML = html;
    const diffTxt = t(rm.diff === 'easy' ? 'diffEasy' : rm.diff === 'hard' ? 'diffHard' : 'diffNormal');
    $('roomSettings').textContent = t('countLabel') + ' ' + max + ' · ' + t('diffLabel') + ' ' + diffTxt + ' · ' + t('timerLabel') + ' ' + (rm.timer ? rm.timer + 's' : t('timerInf'));
    $('fillAIWrap').hidden = !isHostRoom;
    $('btnHostStart').hidden = !isHostRoom;
    $('roomWait').hidden = isHostRoom;
    const canStart = isHostRoom && (humans.length >= 2 || (humans.length >= 1 && $('chkFillAI').checked));
    $('btnHostStart').disabled = !canStart;
  }
  function showRoomLobby() {
    renderRoomLobby();
    $('roomLobby').hidden = false;
  }

  /* ============================================================
     MODALS / BINDINGS
     ============================================================ */
  function openScore() {
    if (!G.state) return;
    R.score(G);
    $('scoreModal').hidden = false;
  }

  async function onRotateClick() {
    A.unlock(); A.sfx('select');
    try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) { await document.documentElement.requestFullscreen(); } } catch (e) { /* ignore */ }
    try { if (screen.orientation && screen.orientation.lock) { await screen.orientation.lock('landscape'); } } catch (e) { /* ignore */ }
    setTimeout(function () {
      const landscape = window.innerWidth > window.innerHeight;
      if (landscape) R.toast(t('rotateOk'), 'good', 1800);
      else R.toast(t('rotateGuide'), '', 3200);
    }, 380);
  }

  function bind() {
    $('btnStart').addEventListener('click', startGame);
    $('btnAgain').addEventListener('click', function () {
      $('resultModal').hidden = true;
      if (G.online) { if (isHost()) reopenRoom(); else { stopTimer(); $('resultModal').hidden = true; G.phase = 'title'; showTitle(); showRoomLobby(); } return; }
      startGame();
    });
    $('btnToTitle').addEventListener('click', function () {
      if (G.online) { leaveOnlineGame(); return; }
      showTitle();
    });
    $('btnScore').addEventListener('click', openScore);
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { const m = $(b.getAttribute('data-close')); if (m) m.hidden = true; });
    });
    ['scoreModal', 'resultModal', 'helpModal', 'roomLobby'].forEach(function (id) {
      $(id).addEventListener('click', function (e) { if (e.target === $(id) && id !== 'roomLobby') $(id).hidden = true; });
    });
    $('btnRoomClose').addEventListener('click', leaveRoomClick);
    $('btnRoomLeave').addEventListener('click', leaveRoomClick);
    $('btnHostStart').addEventListener('click', hostStart);
    $('chkFillAI').addEventListener('change', renderRoomLobby);
    $('btnCopyInvite').addEventListener('click', async function () {
      if (!G.room) return;
      const url = inviteUrl(G.room.code);
      await copyText(url);
      A.sfx('select');
      R.toast(t('inviteCopied') + ' · ' + G.room.code, 'good', 2200);
    });
    $('btnHelp').addEventListener('click', function () { $('helpModal').hidden = false; A.sfx('select'); });
    $('btnRotate').addEventListener('click', onRotateClick);
    $('curtainBtn').addEventListener('click', hideCurtain);
    $('curtain').addEventListener('click', function (e) { if (e.target === $('curtain')) hideCurtain(); });

    document.querySelectorAll('#modeSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        settings.mode = b.dataset.mode; saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select');
        if (settings.mode === 'online') lobbyOpen(); else lobbyClose();
      });
    });
    document.querySelectorAll('#countSeg button').forEach(function (b) {
      b.addEventListener('click', function () { settings.count = +b.dataset.count; settings.aiMix = Math.min(settings.aiMix, Math.max(0, settings.count - 2)); saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select'); });
    });
    document.querySelectorAll('#mixSeg button').forEach(function (b) {
      b.addEventListener('click', function () { settings.aiMix = +b.dataset.mix; saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select'); });
    });
    document.querySelectorAll('#diffSeg button').forEach(function (b) {
      b.addEventListener('click', function () { settings.difficulty = b.dataset.diff; saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select'); });
    });
    document.querySelectorAll('#timerSeg button').forEach(function (b) {
      b.addEventListener('click', function () { settings.timer = +b.dataset.timer; saveSettings(); refreshTitleUI(); A.unlock(); A.sfx('select'); });
    });
    $('btnSeedRoll').addEventListener('click', function () { settings.seed = E.makeSeedCode(); $('seedInput').value = settings.seed; saveSettings(); A.sfx('sort'); refreshTitleUI(); });
    $('seedInput').addEventListener('input', function () {
      const v = String($('seedInput').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      $('seedInput').value = v;
      settings.seed = v; saveSettings();
      refreshTitleUI();
    });
    $('btnSeedCopy').addEventListener('click', async function () {
      const sd = E.normalizeSeed($('seedInput').value) || settings.seed || E.makeSeedCode();
      settings.seed = sd; $('seedInput').value = sd; saveSettings();
      await copyText(location.origin + location.pathname + '?seed=' + encodeURIComponent(sd) + '&mode=duel');
      R.toast(t('seedCopied'), 'good', 2400);
    });
    $('challengeBox').addEventListener('click', async function (e) {
      if (e.target && e.target.closest && e.target.closest('#btnCopyDuel')) {
        await copyText(challengeUrl(G.challenge));
        R.toast(t('copied'), 'good', 1800);
      }
    });

    // online panel
    $('btnNickRoll').addEventListener('click', function () { const n = randomNick(); $('nickInput').value = n; saveNick(n); A.sfx('select'); });
    $('nickInput').addEventListener('change', function () { saveNick(nickname()); });
    $('btnQuickMatch').addEventListener('click', onQuickMatch);
    $('btnCreateRoom').addEventListener('click', function () { saveNick(nickname()); createRoom(); });
    $('btnJoinCode').addEventListener('click', function () { joinRoom($('joinCodeInput').value); });
    $('joinCodeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') joinRoom($('joinCodeInput').value); });
    $('btnLobbyRefresh').addEventListener('click', function () { if (settings.mode === 'online') { L.rooms.clear(); Net.subLobby(); renderLobby(); } });
    $('roomList').addEventListener('click', function (e) {
      const row = e.target && e.target.closest ? e.target.closest('[data-join]') : null;
      if (row) joinRoom(row.dataset.join);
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
    window.addEventListener('resize', function () { if (G.state && (G.phase === 'playing' || G.phase === 'over')) renderAll(); });
  }
  function onQuickMatch() { saveNick(nickname()); quickMatch(); }

  function initHelp() {
    const howto = document.querySelector('.howto');
    const body = $('helpBody');
    if (!howto || !body) return;
    body.innerHTML = howto.innerHTML;
    body.querySelectorAll('[id]').forEach(function (el) { el.removeAttribute('id'); });
    body.querySelectorAll('.mini-example .tiles').forEach(function (el) { el.removeAttribute('data-built'); });
  }

  function initFromUrl() {
    let changed = false;
    try {
      const qp = new URLSearchParams(location.search);
      const m = qp.get('mode');
      if (m === 'duel' || m === 'seed') { settings.mode = 'seed'; changed = true; }
      else if (m === 'pass') { settings.mode = 'pass'; changed = true; }
      else if (m === 'ai') { settings.mode = 'ai'; changed = true; }
      else if (m === 'online') { settings.mode = 'online'; changed = true; }
      const sd = E.normalizeSeed(qp.get('seed'));
      if (sd) {
        settings.seed = sd; settings.mode = 'seed'; changed = true;
        if (qp.has('turns') || qp.has('hp') || qp.has('won')) {
          G.challenger = { won: qp.get('won') === '1', turns: Math.max(0, parseInt(qp.get('turns'), 10) || 0), hp: Math.max(0, parseInt(qp.get('hp'), 10) || 0) };
        }
      }
      const room = Net.normCode(qp.get('room'));
      if (room.length === 4) { settings.mode = 'online'; changed = true; G.pendingRoom = room; }
    } catch (e) { /* ignore */ }
    if (changed) saveSettings();
  }

  let slowTick = null;
  function startIntervals() {
    clearInterval(slowTick);
    slowTick = setInterval(function () {
      // lobby pruning
      if (L.open) {
        const now = Date.now();
        let gone = false;
        L.rooms.forEach(function (r, code) { if (now - (r.ts || 0) > 12000) { L.rooms.delete(code); gone = true; } });
        if (gone) scheduleLobbyRender();
      }
      // host duties
      if (G.room && G.room.role === 'host') hostTick();
      // guest heartbeat + host silence watch
      if (G.room && G.room.role === 'guest' && !G.room.pending) {
        Net.pubRoom(G.room.code, { t: 'hb', code: G.room.code, cid: Net.clientId, pid: G.room.pid });
        if (G.online && G.phase === 'playing') {
          const silent = Date.now() - (G.lastHostMsgAt || 0);
          if (silent > 11000 && !hostSilentWarned) { hostSilentWarned = true; R.toast(t('netReconnecting'), 'error', 2600); }
          else if (silent < 6000 && hostSilentWarned) { hostSilentWarned = false; }
        }
      }
      // host heartbeat while playing
      if (G.online && G.online.role === 'host' && G.state && G.state.phase === 'playing') {
        Net.pubRoom(G.room.code, { t: 'hb', h: 1, tl: hostTurnLeftMs() });
      }
    }, 2000);
  }

  function init() {
    I18n.onChange = function () {
      R.applyStaticTexts();
      if (G.state) renderAll();
      refreshTitleUI();
      renderLobby();
      renderRoomLobby();
    };
    I18n.setLang(settings.lang);
    R.applyStaticTexts();
    R.initExamples();
    initHelp();
    initFromUrl();
    refreshTitleUI();
    updateSoundButtons();
    bind();
    if (Net) { Net.onMsg = onNetMsg; Net.onStatus = onNetStatus; Net.onReconnect = onNetReconnect; }
    startIntervals();
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* offline shell optional */ });
      });
    }
    if (G.pendingRoom) {
      const c = G.pendingRoom; G.pendingRoom = null;
      const tryJoin = function () { if (Net.status() === 'ready') joinRoom(c); else setTimeout(tryJoin, 300); };
      Net.ensure().then(function (ok) { if (ok) joinRoom(c); });
    } else if (settings.mode === 'online') {
      lobbyOpen();
    }
    exposeDebug();
  }

  function snapshot() {
    const st = G.state;
    if (!st) return { phase: G.phase, mode: G.mode, room: G.room ? { code: G.room.code, role: G.room.role, st: G.room.st, pending: !!G.room.pending, pid: G.room.pid, n: (G.room.players || []).length, max: G.room.max } : null };
    const viewer = G.viewer || 0;
    const meP = st.players[viewer] || st.players[0];
    return {
      phase: G.phase, mode: G.mode, statePhase: st.phase,
      current: st.current, viewer: viewer,
      deck: st.deck.length, turnNo: st.turnNo,
      hand: meP ? meP.hand.map(function (x) { return x.id; }) : [],
      handCounts: st.players.map(function (p) { return p.hand.length; }),
      melded: st.players.map(function (p) { return !!p.hasMeld; }),
      board: st.board.map(function (s) { return s.map(function (x) { return x.id; }); }),
      boardValid: st.board.every(function (s) { return E.evalSet(s).valid; }),
      selected: Array.from(G.selected),
      busy: G.busy, curtain: G.curtain,
      hint: G.hint ? { type: G.hint.plan.type, tilesUsed: G.hint.plan.tilesUsed, score: G.hint.plan.score } : null,
      undo: G.undoStack.length,
      retrievedJokers: st.retrievedJokers.slice(),
      results: st.results ? { winner: st.results.winner, winnerIsHuman: st.results.winnerIsHuman, reason: st.results.reason, list: st.results.list } : null,
      seed: G.seed || st.seed || null, myTurns: G.stats.myTurns, turns: G.stats.turns,
      challenger: G.challenger, challenge: G.challenge,
      online: G.online ? { role: G.online.role, code: G.online.code, pid: G.online.pid } : null,
      seats: Array.from(document.querySelectorAll('#seats .seat')).map(function (el) { return { p: +el.dataset.p, seat: el.dataset.seat, active: el.classList.contains('active'), thinking: el.classList.contains('thinking'), hidden: getComputedStyle(el).display === 'none' }; })
    };
  }

  function exposeDebug() {
    root.__tileon = {
      G: G, E: E, Net: Net, L: L,
      settings: function () { return settings; },
      snapshot: snapshot,
      startGame: startGame,
      startLocal: startGame,
      showTitle: showTitle,
      onHint: onHint, onHintApply: onHintApply, onEndTurnClick: onEndTurnClick, onUndo: onUndo, onReset: onReset,
      hideCurtain: hideCurtain,
      rotate: onRotateClick,
      joinRoom: joinRoom, createRoom: createRoom, quickMatch: quickMatch, hostStart: hostStart, leaveRoom: leaveRoomClick, reopenRoom: reopenRoom,
      copyText: copyText, challengeUrl: challengeUrl, inviteUrl: inviteUrl,
      lastCopied: null,
      // test harness helper: place a known mid-game position on the table for the current human player
      setStaging: function (boardIdSets, handIds, hasMeld) {
        if (!G.state) return false;
        const map = {};
        E.createDeck().forEach(function (x) { map[x.id] = x; });
        const p = curP();
        G.state.board = boardIdSets.map(function (s) { return s.map(function (id) { return map[id]; }); });
        p.hand = handIds.map(function (id) { return map[id]; });
        p.hasMeld = hasMeld !== false;
        G.state.retrievedJokers = [];
        G.selected.clear(); G.undoStack = []; G.hint = null; G.busy = false;
        G.turnStart = E.snapshotTurn(G.state);
        if (G.online && G.online.role === 'guest') {
          const mirror = G.state;
          G.state.deck = new Array(Math.max(0, 106 - 28)).fill(0);
        }
        startLocalTimer();
        renderAll();
        return true;
      },
      // start a specific local mode quickly (for automated checks)
      startMode: function (mode, opts) {
        opts = opts || {};
        settings.mode = mode;
        if (opts.count) settings.count = opts.count;
        if (opts.aiMix !== undefined) settings.aiMix = opts.aiMix;
        if (opts.difficulty) settings.difficulty = opts.difficulty;
        if (opts.timer !== undefined) settings.timer = opts.timer;
        if (opts.seed) { settings.seed = opts.seed; $('seedInput').value = opts.seed; }
        refreshTitleUI();
        startGame();
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
