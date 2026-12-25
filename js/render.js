/* 타일ON (TILE ON) — DOM rendering (players · felt board · ceramic tiles · 2-tier rack) */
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

  function nameOf(id) { return t(NAME_KEYS[id]); }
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

  const Render = { tileEl: tileEl, nameOf: nameOf, tileLabel: tileLabel, sigOf: sigOf, colorName: colorName };

  Render.applyStaticTexts = function () {
    I18n.apply(document);
  };

  Render.initExamples = function () {
    const g = document.getElementById('exampleGroup');
    const r = document.getElementById('exampleRun');
    const j = document.getElementById('exampleJoker');
    if (!g || g.dataset.built === '1') return;
    [[g, [E.makeTile('red', 7, 0), E.makeTile('blue', 7, 0), E.makeTile('orange', 7, 0)]],
     [r, [E.makeTile('blue', 3, 1), E.makeTile('blue', 4, 1), E.makeTile('blue', 5, 1), E.makeTile('blue', 6, 1)]],
     [j, [E.makeTile('orange', 11, 0), E.makeTile('orange', 12, 0), E.makeJoker(0)]]].forEach(function (pair) {
      pair[0].innerHTML = '';
      pair[1].forEach(function (tile) { pair[0].appendChild(tileEl(tile)); });
      pair[0].dataset.built = '1';
    });
  };

  /* ---------------- Players strip ---------------- */
  Render.players = function (G) {
    const st = G.state;
    document.querySelectorAll('#playersStrip .pchip').forEach(function (chip) {
      const id = +chip.dataset.p;
      const p = st.players[id];
      const nm = nameOf(id);
      const av = chip.querySelector('.avatar');
      if (av.textContent !== nm.charAt(0)) av.textContent = nm.charAt(0);
      chip.querySelector('.pname').textContent = nm;
      chip.querySelector('.pcount').textContent = p.hand.length;
      const meld = chip.querySelector('.pmeld');
      if (p.hasMeld) {
        meld.textContent = t('meldShort'); meld.classList.remove('no');
        meld.style.display = '';
      } else {
        meld.textContent = ''; meld.classList.add('no');
        meld.style.display = 'none';
      }
      const active = st.phase === 'playing' && st.current === id;
      chip.classList.toggle('active', active);
      const thinking = active && id !== 0 && !!G.busy;
      chip.classList.toggle('thinking', thinking);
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

  /* ---------------- Hand rack ---------------- */
  Render.hand = function (G, opts) {
    opts = opts || {};
    const hand = G.state.players[0].hand;
    const rack = document.getElementById('rack');
    const row1 = document.getElementById('handRow1'), row2 = document.getElementById('handRow2');

    const n = hand.length;
    const half = Math.ceil(n / 2);
    const perRow = Math.max(half, n - half, 1);

    const wide = window.innerWidth >= 860;
    const base = wide ? 50 : (window.innerWidth <= 360 ? 39 : 44);
    const areaW = Math.min(window.innerWidth, wide ? 960 : 600) - 20 /*rackArea*/ - 16 /*rack pad*/ - 12 /*tier pad*/;
    const gap = 2.5;
    const fit = Math.floor((areaW - (perRow - 1) * gap) / perRow);
    const tw = Math.max(20, Math.min(base, fit));
    const th = Math.round(tw * (wide ? 68 / 50 : 60 / 44));
    rack.style.setProperty('--hand-tw', tw + 'px');
    rack.style.setProperty('--hand-th', th + 'px');

    row1.innerHTML = ''; row2.innerHTML = '';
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
    addTo(row1, hand.slice(0, half));
    addTo(row2, hand.slice(half));
  };

  /* ---------------- Board bar ---------------- */
  Render.bars = function (G) {
    const st = G.state;
    document.getElementById('deckCount').textContent = st.deck.length;
    const turnInfo = document.getElementById('turnInfo');
    const isMine = st.current === 0;
    turnInfo.textContent = isMine ? t('myTurn') : t('turnLabel', { name: nameOf(st.current) });
    turnInfo.classList.toggle('mine', isMine);
    document.getElementById('btnScore').hidden = false;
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
    let html = '<div class="score-meta">' +
      '<span>' + t('deckLabel') + ' ' + st.deck.length + '</span>' +
      '<span>' + t('turnWord') + ' ' + st.turnNo + '</span>' +
      '<span>' + t('diffLabel') + ' · ' + t(st.settings.difficulty === 'easy' ? 'diffEasy' : st.settings.difficulty === 'hard' ? 'diffHard' : 'diffNormal') + '</span>' +
      '<span>' + t('timerLabel') + ' · ' + (st.settings.timer ? st.settings.timer + 's' : t('timerInf')) + '</span>' +
      '</div>';
    html += '<table class="score-table"><thead><tr><th>' + t('colPlayer') + '</th><th>' + t('colTiles') + '</th><th>' + t('colPts') + '</th><th>' + t('colStatus') + '</th></tr></thead><tbody>';
    for (let i = 0; i < st.players.length; i++) {
      const p = st.players[i];
      const cur = st.current === i && st.phase === 'playing';
      html += '<tr class="' + (cur ? 'cur' : '') + '">' +
        '<td><span class="sp"><span class="savatar" style="background:' + avatarBg(i) + '">' + nameOf(i).charAt(0) + '</span>' + nameOf(i) + '</span></td>' +
        '<td class="num">' + p.hand.length + '</td>' +
        '<td class="num">' + E.handPoints(p.hand) + '</td>' +
        '<td>' + (p.hasMeld ? '<span class="st">' + t('meldDone') + '</span>' : '<span class="st no">' + t('meldPending') + '</span>') + '</td>' +
        '</tr>';
    }
    html += '</tbody></table>';
    document.getElementById('scoreBody').innerHTML = html;
  };
  function avatarBg(id) {
    return ['linear-gradient(160deg,#c4f6d8,#3d9c72)', 'linear-gradient(160deg,#a7dcff,#3b82c4)', 'linear-gradient(160deg,#ffc0b5,#c9584a)', 'linear-gradient(160deg,#d2c5ff,#7c5cd6)'][id];
  }

  /* ---------------- Result modal ---------------- */
  Render.result = function (G, results) {
    const card = document.getElementById('resultCard');
    const humanWon = !!results.winnerIsHuman;
    card.classList.toggle('lose', !humanWon);
    document.getElementById('resultCrown').textContent = humanWon ? '👑' : '🏆';
    document.getElementById('resultTitle').textContent = humanWon ? t('winTitle') : t('loseTitle');
    const wn = nameOf(results.winner);
    document.getElementById('resultSub').textContent = results.reason === 'empty'
      ? (humanWon ? t('winSubEmpty') : t('loseSubEmpty', { name: wn }))
      : (humanWon ? t('winSubPoints') : t('loseSubPoints', { name: wn }));

    const list = document.getElementById('resultList');
    list.innerHTML = '';
    const rankLabel = document.createElement('div');
    rankLabel.className = 'hs-type';
    rankLabel.style.cssText = 'font-size:10.5px;font-weight:800;color:var(--ink-dim);margin-bottom:2px;';
    rankLabel.textContent = t('rankLabel');
    list.appendChild(rankLabel);
    results.list.forEach(function (r) {
      const row = document.createElement('div');
      row.className = 'res-row' + (r.rank === 1 ? ' first' : '');
      row.innerHTML = '<span class="rank">' + r.rank + '</span>' +
        '<span class="savatar" style="width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#1c1208;background:' + avatarBg(r.playerId) + '">' + nameOf(r.playerId).charAt(0) + '</span>' +
        '<span class="rname">' + nameOf(r.playerId) + '</span>' +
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
  };

  root.TileOnRender = Render;
})(window);
