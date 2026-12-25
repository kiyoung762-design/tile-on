/* 타일ON (TILE ON) v2.0 — DOM rendering (seats around the table · felt board · adaptive rack · results) */
(function (root) {
  'use strict';
  const E = root.TileOnEngine;
  const I18n = root.TileOnI18n;
  function t(k, v) { return I18n.t(k, v); }

  const JOKER_SVG =
    '<svg class="joker-emblem" viewBox="0 0 60 72" aria-hidden="true">' +
    '<path d="M30 3 L55 30 L30 69 L5 30 Z" fill="#c9963a" stroke="#f3d58a" stroke-width="2.2"/>' +
    '<path d="M30 12 L45.5 30 L30 57 L14.5 30 Z" fill="#16203a"/>' +
    '<path d="M30 17 l4.4 8.6 9.6 1 -6.9 6.4 2 9.4 -9.1 -5.1 -9.1 5.1 2 -9.4 -6.9 -6.4 9.6 -1 z" fill="#ffd86b"/>' +
    '<circle cx="30" cy="30" r="2.6" fill="#8f651e"/>' +
    '</svg>';

  const COL_NAMES = {
    ko: { red: '빨강', blue: '파랑', orange: '주황', black: '검정', joker: '조커' },
    en: { red: 'Red', blue: 'Blue', orange: 'Orange', black: 'Black', joker: 'Joker' },
    ja: { red: '赤', blue: '青', orange: '橙', black: '黒', joker: 'ジョーカー' }
  };
  const NAME_KEYS = ['me', 'ai1', 'ai2', 'ai3'];
  // seat order around the table by (offset from the viewer): 2P → opposite; 3P → top,left; 4P → top,left,right
  const SEAT_ORDER = { 2: ['me', 'top'], 3: ['me', 'top', 'left'], 4: ['me', 'top', 'left', 'right'] };

  function nameOf(id) { return t(NAME_KEYS[id] || 'me'); }
  function nameOfPlayer(G, id) {
    const st = G && G.state;
    if (st && st.players && st.players[id] && st.players[id].nick) return st.players[id].nick;
    if (st && st.players && st.players[id] && st.players[id].key) return t(st.players[id].key);
    if (id === 0 && (G && G.online)) return t('me');
    return nameOf(id);
  }
  function avatarChar(name) { return String(name || '?').trim().charAt(0) || '?'; }
  function colorName(c) {
    const l = I18n.getLang();
    return (COL_NAMES[l] || COL_NAMES.ko)[c] || c;
  }
  function tileLabel(tile) {
    if (tile.joker) return colorName('joker');
    return colorName(tile.color) + ' ' + tile.num;
  }

  function tileEl(tile) {
    const el = document.createElement('div');
    el.className = 'tile ' + (tile.joker ? 'joker' : 'color-' + tile.color);
    el.dataset.id = tile.id;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', tileLabel(tile));
    if (tile.joker) el.innerHTML = JOKER_SVG;
    else el.innerHTML = '<span class="tile-num">' + tile.num + '</span><span class="tile-mark mark-' + E.COLOR_MARK[tile.color] + '"></span>';
    return el;
  }

  function sigOf(set) { return set.map(function (t) { return t.id; }).join(','); }

  const Render = {
    tileEl: tileEl, nameOf: nameOf, nameOfPlayer: nameOfPlayer, avatarChar: avatarChar,
    tileLabel: tileLabel, sigOf: sigOf, colorName: colorName
  };
  Render.nameOf = function (id, G) { return G ? nameOfPlayer(G, id) : nameOf(id); };

  Render.applyStaticTexts = function () {
    I18n.apply(document);
  };

  Render.initExamples = function (scope) {
    const doc = scope || document;
    const g = doc.getElementById('exampleGroup');
    const r = doc.getElementById('exampleRun');
    const j = doc.getElementById('exampleJoker');
    if (!g || g.dataset.built === '1') return;
    [[g, [E.makeTile('red', 7, 0), E.makeTile('blue', 7, 0), E.makeTile('orange', 7, 0)]],
     [r, [E.makeTile('blue', 3, 1), E.makeTile('blue', 4, 1), E.makeTile('blue', 5, 1), E.makeTile('blue', 6, 1)]],
     [j, [E.makeTile('orange', 11, 0), E.makeTile('orange', 12, 0), E.makeJoker(0)]]].forEach(function (pair) {
      pair[0].innerHTML = '';
      pair[1].forEach(function (tile) { pair[0].appendChild(tileEl(tile)); });
      pair[0].dataset.built = '1';
    });
  };

  /* ---------------- Seats around the table ---------------- */
  Render.players = function (G) {
    const st = G.state;
    if (!st) return;
    const n = st.players.length;
    const viewer = (G.viewer === undefined || G.viewer === null) ? 0 : G.viewer;
    document.querySelectorAll('#seats .seat').forEach(function (seatEl) {
      const id = +seatEl.dataset.p;
      if (id >= n) { seatEl.style.display = 'none'; return; }
      seatEl.style.display = '';
      const p = st.players[id];
      const nm = nameOfPlayer(G, id);
      const role = SEAT_ORDER[n][(id - viewer + n) % n];
      seatEl.dataset.seat = role;
      seatEl.style.order = role === 'me' ? '9' : (role === 'top' ? '1' : role === 'left' ? '2' : '3');
      const av = seatEl.querySelector('.avatar');
      if (av.textContent !== avatarChar(nm)) av.textContent = avatarChar(nm);
      seatEl.querySelector('.sname').textContent = nm;
      seatEl.querySelector('.pcount').textContent = p.hand.length;
      const meld = seatEl.querySelector('.pmeld');
      if (p.hasMeld) {
        meld.textContent = t('meldShort'); meld.classList.remove('no');
        meld.style.display = '';
      } else {
        meld.textContent = ''; meld.classList.add('no');
        meld.style.display = 'none';
      }
      let pai = seatEl.querySelector('.pai');
      if (!pai) { pai = document.createElement('span'); pai.className = 'pai'; seatEl.querySelector('.smeta').appendChild(pai); }
      pai.textContent = t('aiBadge');
      pai.hidden = !p.isAI;
      seatEl.classList.toggle('is-ai', !!p.isAI);
      const active = st.phase === 'playing' && st.current === id;
      seatEl.classList.toggle('active', active);
      let thinking = false;
      if (active && st.phase === 'playing') {
        if (!p.isHuman) thinking = !!G.busy;
        else if (G.online && G.online.pid !== id) thinking = true;
      }
      seatEl.classList.toggle('thinking', thinking);
      seatEl.classList.toggle('offline', p.online === false);
      seatEl.classList.toggle('auto', !!p.autoAI);
      seatEl.classList.toggle('me', role === 'me');
    });
  };

  /* ---------------- Felt board ---------------- */
  Render.board = function (G, opts) {
    opts = opts || {};
    const boardEl = document.getElementById('board');
    const st = G.state;
    const keepScroll = boardEl.scrollTop;
    boardEl.innerHTML = '';

    const hint = G.hint;
    for (let si = 0; si < st.board.length; si++) {
      const set = st.board[si];
      const setEl = document.createElement('div');
      setEl.className = 'set';
      setEl.dataset.set = si;
      setEl.setAttribute('data-drop', 'set');

      const ev = E.evalSet(set);
      if (ev.valid) setEl.classList.add('valid');
      else setEl.classList.add('invalid');
      if (set.length >= 8) setEl.classList.add('tight');
      if (set.length >= 11) setEl.classList.add('xtight');

      if (hint && hint.touch && hint.touch.has(si)) {
        setEl.classList.add('hint-touch');
        setEl.dataset.hintLabel = t('hintBadge');
      }

      for (let ti = 0; ti < set.length; ti++) {
        const tile = set[ti];
        const te = tileEl(tile);
        if (G.selected.has(tile.id)) te.classList.add('selected');
        if (hint && hint.placedIds.has(tile.id)) te.classList.add('hint-gold');
        if (opts.popIds && opts.popIds.has(tile.id)) te.classList.add('pop');
        if (opts.incoming && opts.incoming.has(tile.id)) { te.style.opacity = '0'; }
        setEl.appendChild(te);
      }
      if (!ev.valid) {
        const bubble = document.createElement('div');
        bubble.className = 'set-reason';
        bubble.textContent = reasonText(ev.reason, { score: ev.score || 0 });
        setEl.appendChild(bubble);
      }
      boardEl.appendChild(setEl);
    }

    // "New set" slot
    const ns = document.createElement('div');
    ns.className = 'new-set';
    ns.id = 'newSetSlot';
    ns.dataset.drop = 'new';
    ns.setAttribute('role', 'button');
    ns.innerHTML = '<span class="plus" aria-hidden="true">+</span><span>' + t('newSetSlot') + '</span>';
    if (G.selected.size > 0) ns.classList.add('active-for-selection');
    if (hint && hint.addsNew) ns.classList.add('hint-gold');
    boardEl.appendChild(ns);

    document.getElementById('boardEmptyMsg').hidden = st.board.length > 0;
    boardEl.scrollTop = keepScroll;
  };

  function reasonText(reason, vars) {
    if (reason === 'need30') return t('r_need30', { score: vars.score || 0 });
    return t('r_' + reason);
  }
  Render.reasonText = reasonText;

  /* ---------------- Hand rack (adaptive 1–2 tiers) ---------------- */
  Render.hand = function (G, opts) {
    opts = opts || {};
    const st = G.state;
    if (!st) return;
    const viewer = (G.viewer === undefined || G.viewer === null) ? 0 : G.viewer;
    const rack = document.getElementById('rack');
    const row1 = document.getElementById('handRow1'), row2 = document.getElementById('handRow2');
    const tier2 = row2.parentElement;

    const cur = st.players[st.current];
    // pass & play: while an AI seat is thinking, the hands stay face-down
    const backs = (G.mode === 'pass' && cur && !cur.isHuman && st.phase === 'playing');
    const hand = backs ? null : (st.players[viewer] ? st.players[viewer].hand : []);
    const n = backs ? cur.hand.length : hand.length;

    const landscape = window.innerWidth > window.innerHeight;
    const portraitWide = !landscape && window.innerWidth >= 860;
    const base = landscape ? (window.innerHeight >= 520 ? 48 : (window.innerHeight >= 400 ? 42 : 38)) : (portraitWide ? 50 : (window.innerWidth <= 360 ? 39 : 44));
    const ratio = landscape ? (window.innerHeight >= 520 ? 66 / 48 : 58 / 42) : (portraitWide ? 68 / 50 : 60 / 44);
    const gap = landscape ? 3 : 2.5;
    const rackW = Math.max(140, (rack.clientWidth || window.innerWidth - 20) - 18);

    let rows = 2;
    let perRow = Math.max(1, Math.ceil(n / 2));
    let tw = Math.floor((rackW - (perRow - 1) * gap) / perRow);
    if (landscape) {
      const tw1 = Math.floor((rackW - (n - 1) * gap) / Math.max(1, n));
      if (tw1 >= Math.min(base, 30)) { rows = 1; perRow = n; tw = tw1; }
      else { perRow = Math.max(1, Math.ceil(n / 2)); tw = Math.floor((rackW - (perRow - 1) * gap) / perRow); }
    }
    tw = Math.max(18, Math.min(base, tw));
    const th = Math.round(tw * ratio);
    rack.style.setProperty('--hand-tw', tw + 'px');
    rack.style.setProperty('--hand-th', th + 'px');
    rack.dataset.rows = String(rows);
    tier2.hidden = rows < 2;

    row1.innerHTML = ''; row2.innerHTML = '';
    if (backs) {
      const half = rows === 2 ? Math.ceil(n / 2) : n;
      for (let i = 0; i < n; i++) {
        const b = document.createElement('div');
        b.className = 'tile back';
        (i < half ? row1 : row2).appendChild(b);
      }
      return;
    }
    const hint = G.hint;
    function addTo(row, arr) {
      for (const tile of arr) {
        const te = tileEl(tile);
        if (G.selected.has(tile.id)) te.classList.add('selected');
        if (hint && hint.placedIds.has(tile.id)) te.classList.add('hint-gold');
        if (opts.popIds && opts.popIds.has(tile.id)) te.classList.add('pop');
        row.appendChild(te);
      }
    }
    const half = rows === 2 ? Math.ceil(n / 2) : n;
    addTo(row1, hand.slice(0, half));
    addTo(row2, hand.slice(half));
  };

  /* ---------------- Board bar ---------------- */
  Render.bars = function (G) {
    const st = G.state;
    document.getElementById('deckCount').textContent = st.deck.length;
    const turnInfo = document.getElementById('turnInfo');
    const isMine = G.online ? st.current === G.online.pid : (st.players[st.current].isHuman && st.current === (G.viewer || 0));
    turnInfo.textContent = isMine ? t('myTurn') : t('turnLabel', { name: nameOfPlayer(G, st.current) });
    turnInfo.classList.toggle('mine', isMine);
    document.getElementById('btnScore').hidden = false;
    const chip = document.getElementById('netChip');
    if (G.online && G.room) {
      chip.hidden = false;
      chip.textContent = '🌐 ' + G.room.code + (G.online.role === 'host' ? ' · ' + t('youAreHost') : '');
    } else {
      chip.hidden = true;
    }
  };

  Render.timer = function (secs, ratio, unlimited) {
    const chip = document.getElementById('timerChip');
    const secEl = document.getElementById('timerSec');
    const fill = document.getElementById('timerFill');
    const track = document.getElementById('timerTrack');
    if (unlimited) {
      chip.classList.add('off'); chip.classList.remove('low');
      secEl.textContent = '∞';
      fill.style.transform = 'scaleX(1)';
      track.classList.remove('low');
      return;
    }
    chip.classList.remove('off');
    secEl.textContent = secs;
    const r = Math.max(0, Math.min(1, ratio));
    fill.style.transform = 'scaleX(' + r + ')';
    const low = secs <= 10;
    chip.classList.toggle('low', low);
    track.classList.toggle('low', low);
  };

  /* ---------------- Duel banner (opponent play / joker reclaim) ---------------- */
  let duelTimer = null;
  Render.duelBanner = function (text, kind) {
    const el = document.getElementById('duelBanner');
    if (!el) return;
    el.hidden = false;
    el.textContent = text;
    el.className = 'duel-banner show' + (kind ? ' k-' + kind : '');
    if (duelTimer) clearTimeout(duelTimer);
    duelTimer = setTimeout(function () { el.classList.remove('show'); }, 2100);
  };

  /* ---------------- Hint banner ---------------- */
  function hintSetEl(tiles) {
    const wrap = document.createElement('div');
    wrap.className = 'hint-set';
    const ev = E.evalSet(tiles);
    tiles.forEach(function (tile) {
      const te = document.createElement('div');
      te.className = 'tile ' + (tile.joker ? 'joker' : 'color-' + tile.color);
      if (tile.joker) te.innerHTML = JOKER_SVG;
      else te.innerHTML = '<span class="tile-num">' + tile.num + '</span><span class="tile-mark mark-' + E.COLOR_MARK[tile.color] + '"></span>';
      wrap.appendChild(te);
    });
    const tag = document.createElement('span');
    tag.className = 'hs-type';
    tag.textContent = ev.valid ? (ev.type === 'group' ? t('groupWord') : t('runWord')) : '';
    wrap.appendChild(tag);
    return wrap;
  }

  Render.hintBanner = function (G) {
    const banner = document.getElementById('hintBanner');
    const body = document.getElementById('hintBody');
    const note = document.getElementById('hintNote');
    const hint = G.hint;
    if (!hint) { banner.hidden = true; return; }
    banner.hidden = false;
    body.innerHTML = '';
    const preview = hint.previewSets || [];
    for (const set of preview) body.appendChild(hintSetEl(set));
    if (preview.length === 0) {
      const sp = document.createElement('span');
      sp.className = 'hs-type';
      sp.textContent = hint.plan.type === 'draw' ? t('hintNone') : '';
      body.appendChild(sp);
    }
    note.textContent = hint.plan.type === 'meld'
      ? t('hintNoteMeld', { score: hint.plan.score, tiles: hint.plan.tilesUsed })
      : t('hintNotePlay', { tiles: hint.plan.tilesUsed });
  };

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  Render.toast = function (msg, kind, ms) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast show' + (kind ? ' ' + kind : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2000);
  };

  /* ---------------- Scoreboard modal ---------------- */
  Render.score = function (G) {
    const st = G.state;
    const modeWord = G.mode === 'pass' ? t('modePass') : G.mode === 'seed' ? t('modeSeed') : G.mode === 'online' ? t('modeOnline') : t('modeAI');
    let html = '<div class="score-meta">' +
      '<span>' + modeWord + '</span>' +
      '<span>' + t('deckLabel') + ' ' + st.deck.length + '</span>' +
      '<span>' + t('turnWord') + ' ' + st.turnNo + '</span>' +
      '<span>' + t('diffLabel') + ' · ' + t(st.settings.difficulty === 'easy' ? 'diffEasy' : st.settings.difficulty === 'hard' ? 'diffHard' : 'diffNormal') + '</span>' +
      '<span>' + t('timerLabel') + ' · ' + (st.settings.timer ? st.settings.timer + 's' : t('timerInf')) + '</span>' +
      '</div>';
    html += '<table class="score-table"><thead><tr><th>' + t('colPlayer') + '</th><th>' + t('colTiles') + '</th><th>' + t('colPts') + '</th><th>' + t('colStatus') + '</th></tr></thead><tbody>';
    for (let i = 0; i < st.players.length; i++) {
      const p = st.players[i];
      const cur = st.current === i && st.phase === 'playing';
      const hiddenHand = G.mode === 'online' && G.online && G.online.pid !== i;
      const pts = hiddenHand ? '·' : E.handPoints(p.hand);
      html += '<tr class="' + (cur ? 'cur' : '') + '">' +
        '<td><span class="sp"><span class="savatar" style="background:' + avatarBg(i) + '">' + avatarChar(nameOfPlayer(G, i)) + '</span>' + escHtml(nameOfPlayer(G, i)) + (p.isAI ? ' <span class="st no">' + t('aiBadge') + '</span>' : '') + '</span></td>' +
        '<td class="num">' + p.hand.length + '</td>' +
        '<td class="num">' + pts + '</td>' +
        '<td>' + (p.hasMeld ? '<span class="st">' + t('meldDone') + '</span>' : '<span class="st no">' + t('meldPending') + '</span>') + '</td>' +
        '</tr>';
    }
    html += '</tbody></table>';
    document.getElementById('scoreBody').innerHTML = html;
  };
  function avatarBg(id) {
    return ['linear-gradient(160deg,#c4f6d8,#3d9c72)', 'linear-gradient(160deg,#a7dcff,#3b82c4)', 'linear-gradient(160deg,#ffc0b5,#c9584a)', 'linear-gradient(160deg,#d2c5ff,#7c5cd6)'][id % 4];
  }
  Render.avatarBg = avatarBg;
  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  Render.escHtml = escHtml;

  /* ---------------- Result modal ---------------- */
  Render.result = function (G, results) {
    const card = document.getElementById('resultCard');
    const info = G.resultInfo || { mode: G.mode || 'ai', iWon: !!results.winnerIsHuman };
    const humanWon = !!info.iWon;
    card.classList.toggle('lose', !humanWon);
    card.dataset.mode = info.mode || 'ai';
    document.getElementById('resultCrown').textContent = humanWon ? '👑' : '🏆';
    const wn = nameOfPlayer(G, results.winner);
    let title, sub;
    if (info.mode === 'pass') {
      title = t('resWinner', { name: wn });
      sub = results.reason === 'empty' ? t('resPassSubEmpty', { name: wn }) : t('resPassSubPoints', { name: wn });
    } else {
      title = humanWon ? t('winTitle') : t('loseTitle');
      sub = results.reason === 'empty'
        ? (humanWon ? t('winSubEmpty') : t('loseSubEmpty', { name: wn }))
        : (humanWon ? t('winSubPoints') : t('loseSubPoints', { name: wn }));
    }
    document.getElementById('resultTitle').textContent = title;
    document.getElementById('resultSub').textContent = sub;

    const list = document.getElementById('resultList');
    list.innerHTML = '';
    const rankLabel = document.createElement('div');
    rankLabel.className = 'hs-type';
    rankLabel.style.cssText = 'font-size:10.5px;font-weight:800;color:var(--ink-dim);margin-bottom:2px;';
    rankLabel.textContent = t('rankLabel');
    list.appendChild(rankLabel);
    const myId = (G.resultInfo && G.resultInfo.myId !== undefined) ? G.resultInfo.myId : (G.online ? G.online.pid : 0);
    results.list.forEach(function (r) {
      const row = document.createElement('div');
      row.className = 'res-row' + (r.rank === 1 ? ' first' : '') + (r.playerId === myId ? ' me' : '');
      const nm = nameOfPlayer(G, r.playerId);
      row.innerHTML = '<span class="rank">' + r.rank + '</span>' +
        '<span class="savatar" style="width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#1c1208;background:' + avatarBg(r.playerId) + '">' + escHtml(avatarChar(nm)) + '</span>' +
        '<span class="rname">' + escHtml(nm) + '</span>' +
        (r.rank === 1 ? '<span class="rwin">' + t('winnerBadge') + '</span>' : '') +
        '<span class="rpts">' + r.points + '<small>' + t('colPts') + ' · ' + r.tiles + '</small></span>';
      list.appendChild(row);
    });

    const mins = Math.floor((G.stats.elapsedMs || 0) / 60000);
    const secs = Math.floor(((G.stats.elapsedMs || 0) % 60000) / 1000);
    document.getElementById('resultStats').innerHTML =
      '<div><b>' + G.stats.turns + '</b><span>' + t('statTurns') + '</span></div>' +
      '<div><b>' + mins + ':' + String(secs).padStart(2, '0') + '</b><span>' + t('statTime') + '</span></div>' +
      '<div><b>' + G.stats.plays + '</b><span>' + t('statPlays') + '</span></div>';
    const recEl = document.getElementById('resultRecord');
    recEl.textContent = (G.resultInfo && G.resultInfo.recordText) || '';
    recEl.hidden = !recEl.textContent;
  };

  root.TileOnRender = Render;
})(window);
