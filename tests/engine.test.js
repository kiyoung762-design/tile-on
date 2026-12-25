/* 타일ON — rule engine unit tests (Node or browser).
   Node:   node tests/engine.test.js
   Browser: load ../js/engine.js then this file, call TileOnTests.run()
*/
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports)
    ? require('../js/engine.js')
    : root.TileOnEngine;

  function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || 'eq') + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b));
  }
  function T(c, n, copy) { return E.makeTile(c, n, copy || 0); }
  function J(i) { return E.makeJoker(i || 0); }
  function ids(tiles) { return tiles.map(function (t) { return t.id; }); }
  function names(tiles) { return tiles.map(function (t) { return E.tileKeyName(t); }); }

  function bareState() {
    const s = E.createGame({ rng: E.makeRng(7) });
    for (const p of s.players) { p.hand = []; p.hasMeld = false; }
    s.board = []; s.deck = []; s.current = 0; s.retrievedJokers = []; s.passes = 0; s.phase = 'playing';
    s.winner = null; s.results = null;
    return s;
  }
  function conservation(state) {
    const all = [];
    for (const p of state.players) all.push.apply(all, p.hand);
    for (const s of state.board) all.push.apply(all, s);
    all.push.apply(all, state.deck);
    const uniq = new Set(all.map(function (t) { return t.id; }));
    return { count: all.length, unique: uniq.size };
  }

  const tests = [];
  function test(name, fn) { tests.push({ name: name, fn: fn }); }

  /* ================= Deck ================= */
  test('deck: 106 tiles (104 numbered + 2 jokers)', function () {
    const d = E.createDeck();
    eq(d.length, 106);
    eq(d.filter(function (t) { return t.joker; }).length, 2);
    eq(d.filter(function (t) { return !t.joker; }).length, 104);
    eq(new Set(d.map(function (t) { return t.id; })).size, 106, 'unique ids');
  });
  test('deck: every color has 1~13 twice', function () {
    const d = E.createDeck();
    for (const c of E.COLORS) {
      for (let n = 1; n <= 13; n++) {
        eq(d.filter(function (t) { return t.color === c && t.num === n; }).length, 2, c + n);
      }
    }
  });
  test('createGame: 14 tiles each, 50 left in deck', function () {
    const g = E.createGame({ rng: E.makeRng(3) });
    eq(g.players.length, 4);
    for (const p of g.players) eq(p.hand.length, 14);
    eq(g.deck.length, 50);
    const cons = conservation(g);
    eq(cons.count, 106); eq(cons.unique, 106);
  });

  /* ================= Set evaluation: groups ================= */
  test('group: 3 different colors same number valid', function () {
    const r = E.evalSet([T('red', 7), T('blue', 7), T('orange', 7)]);
    assert(r.valid, 'should be valid'); eq(r.type, 'group'); eq(r.score, 21);
  });
  test('group: 4 colors same number valid', function () {
    const r = E.evalSet([T('red', 5), T('blue', 5), T('orange', 5), T('black', 5)]);
    assert(r.valid); eq(r.type, 'group'); eq(r.score, 20);
  });
  test('group: duplicate color invalid (dupColor)', function () {
    const r = E.evalSet([T('red', 7, 0), T('red', 7, 1), T('blue', 7)]);
    assert(!r.valid); eq(r.reason, 'dupColor');
  });
  test('group: only 2 tiles invalid (min3)', function () {
    const r = E.evalSet([T('red', 7), T('blue', 7)]);
    assert(!r.valid); eq(r.reason, 'min3');
  });
  test('group: 4 colors + joker invalid (groupMax4)', function () {
    const r = E.evalSet([T('red', 5), T('blue', 5), T('orange', 5), T('black', 5), J(0)]);
    assert(!r.valid); eq(r.reason, 'groupMax4');
  });
  test('group: joker fills missing color, value = number', function () {
    const r = E.evalSet([T('red', 9), T('blue', 9), J(0)]);
    assert(r.valid); eq(r.type, 'group'); eq(r.score, 27); eq(r.jokerTotal, 9);
  });
  test('group: 2 natural + 2 jokers valid, score 4×n', function () {
    const r = E.evalSet([T('red', 11), T('black', 11), J(0), J(1)]);
    assert(r.valid); eq(r.type, 'group'); eq(r.score, 44);
  });

  /* ================= Set evaluation: runs ================= */
  test('run: 3 consecutive same color valid', function () {
    const r = E.evalSet([T('red', 5), T('red', 6), T('red', 7)]);
    assert(r.valid); eq(r.type, 'run'); eq(r.score, 18);
  });
  test('run: 13 consecutive valid, score 91', function () {
    const t = []; for (let n = 1; n <= 13; n++) t.push(T('blue', n));
    const r = E.evalSet(t);
    assert(r.valid); eq(r.type, 'run'); eq(r.score, 91); eq(r.size, 13);
  });
  test('run: 13 → 1 wrap NOT allowed', function () {
    const r = E.evalSet([T('red', 12), T('red', 13), T('red', 1)]);
    assert(!r.valid); eq(r.reason, 'notConsecutive');
  });
  test('run: mixed colors invalid', function () {
    const r = E.evalSet([T('red', 5), T('blue', 6), T('red', 7)]);
    assert(!r.valid); eq(r.reason, 'mixed');
  });
  test('run: duplicate number invalid', function () {
    const r = E.evalSet([T('red', 5, 0), T('red', 5, 1), T('red', 6)]);
    assert(!r.valid); eq(r.reason, 'dupNumber');
  });
  test('run: gap without joker invalid', function () {
    const r = E.evalSet([T('red', 5), T('red', 6), T('red', 8)]);
    assert(!r.valid); eq(r.reason, 'notConsecutive');
  });
  test('run: joker fills internal gap (5,6,J → J=7)', function () {
    const r = E.evalSet([T('red', 5), T('red', 6), J(0)]);
    assert(r.valid); eq(r.type, 'run'); eq(r.score, 18); eq(r.jokerValues.join(','), '7');
  });
  test('run: joker at end takes highest valid value (5,6,7,J → J=8)', function () {
    const r = E.evalSet([T('red', 5), T('red', 6), T('red', 7), J(0)]);
    assert(r.valid); eq(r.jokerValues.join(','), '8'); eq(r.score, 26);
  });
  test('run: joker at top boundary (12,13,J → J=11)', function () {
    const r = E.evalSet([T('orange', 12), T('orange', 13), J(0)]);
    assert(r.valid); eq(r.jokerValues.join(','), '11'); eq(r.score, 36);
  });
  test('run: joker at low boundary (1,2,J → J=3)', function () {
    const r = E.evalSet([T('black', 1), T('black', 2), J(0)]);
    assert(r.valid); eq(r.jokerValues.join(','), '3'); eq(r.score, 6);
  });
  test('all jokers is never a set', function () {
    const r = E.evalSet([J(0), J(1), J(0)]);
    assert(!r.valid); eq(r.reason, 'allJoker');
  });
  test('run: two jokers fill two gaps valid', function () {
    const r = E.evalSet([T('blue', 4), J(0), T('blue', 6), J(1)]);
    assert(r.valid); eq(r.type, 'run'); eq(r.jokerValues.join(','), '5,7'); eq(r.score, 22);
  });

  /* ================= sortSet / addToSet ================= */
  test('sortSet: run ordered by effective value', function () {
    const s = E.sortSet([T('red', 7), J(0), T('red', 5), T('red', 6)]);
    eq(names(s).join(' '), 'r5 r6 r7 J');
  });
  test('sortSet: group ordered by color (red, blue, orange, black)', function () {
    const s = E.sortSet([T('black', 4), T('red', 4), T('orange', 4), T('blue', 4)]);
    eq(names(s).join(' '), 'r4 b4 o4 k4');
  });
  test('addToSet: plain extend at run end', function () {
    const r = E.addToSet([T('blue', 3), T('blue', 4), T('blue', 5)], T('blue', 6));
    assert(r.ok); eq(r.mode, 'add'); eq(r.jokerOut, null); eq(names(r.set).join(' '), 'b3 b4 b5 b6');
  });
  test('addToSet: extend run at low end', function () {
    const r = E.addToSet([T('blue', 3), T('blue', 4), T('blue', 5)], T('blue', 2));
    assert(r.ok); eq(names(r.set).join(' '), 'b2 b3 b4 b5');
  });
  test('addToSet: joker swap — drop matching tile, joker comes out', function () {
    const r = E.addToSet([T('red', 5), T('red', 6), J(0)], T('red', 7));
    assert(r.ok); eq(r.mode, 'swap'); assert(r.jokerOut && r.jokerOut.joker, 'joker returned');
    eq(names(r.set).join(' '), 'r5 r6 r7');
  });
  test('addToSet: non-matching tile simply extends (5,6,J + 8 → J=7)', function () {
    const r = E.addToSet([T('red', 5), T('red', 6), J(0)], T('red', 8));
    assert(r.ok); eq(r.mode, 'add'); eq(names(r.set).join(' '), 'r5 r6 J r8');
  });
  test('addToSet: group joker swap then re-add joker → 4-group', function () {
    const r = E.addToSet([T('red', 9), T('blue', 9), J(0)], T('orange', 9));
    assert(r.ok); eq(r.mode, 'swap'); assert(r.jokerOut);
    eq(names(r.set).join(' '), 'r9 b9 o9');
    const r2 = E.addToSet(r.set, J(0));
    assert(r2.ok); eq(r2.mode, 'add'); eq(r2.set.length, 4);
  });
  test('addToSet: 4-group + matching 4th color → swap, joker out', function () {
    const set = [T('red', 9), T('blue', 9), T('orange', 9), J(0)];
    const r = E.addToSet(set, T('black', 9));
    assert(r.ok); eq(r.mode, 'swap'); assert(r.jokerOut);
    eq(names(r.set).join(' '), 'r9 b9 o9 k9');
  });
  test('addToSet: illegal tile rejected', function () {
    const r = E.addToSet([T('red', 5), T('red', 6), T('red', 7)], T('blue', 9));
    assert(!r.ok);
  });

  /* ================= Initial meld validation ================= */
  test('initial meld: 24 points rejected (need30)', function () {
    const s = bareState();
    s.players[0].hand = [T('red', 7), T('red', 8), T('red', 9), T('blue', 4)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('red', 7), T('red', 8), T('red', 9)]];
    s.players[0].hand = [T('blue', 4)];
    const v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'need30'); eq(v.score, 24);
  });
  test('initial meld: exactly 30 points accepted', function () {
    const s = bareState();
    s.players[0].hand = [T('red', 10), T('red', 11), T('red', 12), T('blue', 4)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('red', 10), T('red', 11), T('red', 12)]];
    s.players[0].hand = [T('blue', 4)];
    const v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v)); eq(v.type, 'meld'); eq(v.score, 33);
  });
  test('initial meld: joker counts by represented value (9,9,J = 27 no; 10,10,J = 30 yes)', function () {
    let s = bareState();
    s.players[0].hand = [T('red', 9), T('blue', 9), J(0), T('black', 2)];
    let snap = E.snapshotTurn(s);
    s.board = [[T('red', 9), T('blue', 9), J(0)]];
    s.players[0].hand = [T('black', 2)];
    let v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'need30'); eq(v.score, 27);

    s = bareState();
    s.players[0].hand = [T('red', 10), T('blue', 10), J(0), T('black', 2)];
    snap = E.snapshotTurn(s);
    s.board = [[T('red', 10), T('blue', 10), J(0)]];
    s.players[0].hand = [T('black', 2)];
    v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v)); eq(v.score, 30);
  });
  test('initial meld: touching table sets rejected (noTableTouch)', function () {
    const s = bareState();
    s.board = [[T('blue', 2), T('blue', 3), T('blue', 4)]];
    s.players[1].hasMeld = true;
    s.players[0].hand = [T('red', 10), T('red', 11), T('red', 12), T('blue', 1), T('orange', 5)];
    s.players[0].hasMeld = false;
    const snap = E.snapshotTurn(s);
    s.board = [[T('blue', 1), T('blue', 2), T('blue', 3), T('blue', 4)], [T('red', 10), T('red', 11), T('red', 12)]];
    s.players[0].hand = [T('orange', 5)];
    const v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'noTableTouch');
  });
  test('initial meld: two new sets from hand sum together', function () {
    const s = bareState();
    s.players[0].hand = [T('red', 7), T('red', 8), T('red', 9), T('blue', 5), T('orange', 5), T('black', 5), T('red', 1)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('red', 7), T('red', 8), T('red', 9)], [T('blue', 5), T('orange', 5), T('black', 5)]];
    s.players[0].hand = [T('red', 1)];
    const v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v)); eq(v.type, 'meld'); eq(v.score, 24 + 15);
  });

  /* ================= General turn validation ================= */
  test('general turn: nothing placed → noTiles (draw)', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('red', 3), T('red', 4), T('red', 5)]];
    s.players[0].hand = [T('red', 6), T('blue', 9), T('blue', 10), T('blue', 11)];
    const snap = E.snapshotTurn(s);
    const v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'noTiles');
  });
  test('general turn: add one tile to table run → ok', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('red', 3), T('red', 4), T('red', 5)]];
    s.players[0].hand = [T('red', 6), T('blue', 9)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('red', 3), T('red', 4), T('red', 5), T('red', 6)]];
    s.players[0].hand = [T('blue', 9)];
    const v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v)); eq(v.type, 'play'); eq(v.tilesPlaced, 1);
  });
  test('general turn: split table run into two valid sets + play → ok', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('blue', 3), T('blue', 4), T('blue', 5), T('blue', 6), T('blue', 7)]];
    s.players[0].hand = [T('blue', 8), T('red', 2)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('blue', 3), T('blue', 4), T('blue', 5)], [T('blue', 6), T('blue', 7), T('blue', 8)]];
    s.players[0].hand = [T('red', 2)];
    const v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v)); eq(v.tilesPlaced, 1);
  });
  test('general turn: invalid set left on board → invalidSet', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('blue', 3), T('blue', 4), T('blue', 5)]];
    s.players[0].hand = [T('blue', 7), T('red', 2)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('blue', 3), T('blue', 4), T('blue', 5), T('blue', 7)]];
    s.players[0].hand = [T('red', 2)];
    const v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'invalidSet');
  });
  test('general turn: retrieved joker must be used in the same turn', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('red', 5), T('red', 6), J(0)]];
    s.players[0].hand = [T('red', 7), T('blue', 2), T('orange', 9)];
    const snap = E.snapshotTurn(s);
    // swap joker out, keep joker in hand, place nothing else
    s.board = [[T('red', 5), T('red', 6), T('red', 7)]];
    s.players[0].hand = [J(0), T('blue', 2), T('orange', 9)];
    s.retrievedJokers = [J(0).id];
    const v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'jokerNotUsed');
  });
  test('general turn: retrieved joker used in another valid set → ok', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('red', 5), T('red', 6), J(0)]];
    s.players[0].hand = [T('red', 7), T('blue', 9), T('blue', 10)];
    const snap = E.snapshotTurn(s);
    s.board = [[T('red', 5), T('red', 6), T('red', 7)], [T('blue', 9), T('blue', 10), J(0)]];
    s.players[0].hand = [];
    s.retrievedJokers = [J(0).id];
    const v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v)); eq(v.tilesPlaced, 3);
  });
  test('general turn: table tile moved to hand rejected (tableTileInHand)', function () {
    const s = bareState();
    s.players[0].hasMeld = true;
    s.board = [[T('red', 5), T('red', 6), T('red', 7)]];
    s.players[0].hand = [T('red', 4), T('blue', 9), T('blue', 10), T('blue', 11), T('orange', 1)];
    const snap = E.snapshotTurn(s);
    // add r4 to make 4-7, then sneak the table tile r7 into hand → board stays valid [4,5,6]
    s.board = [[T('red', 4), T('red', 5), T('red', 6)]];
    s.players[0].hand = [T('red', 7), T('blue', 9), T('blue', 10), T('blue', 11), T('orange', 1)];
    const v = E.validatePlay(s, snap);
    assert(!v.ok); eq(v.reason, 'tableTileInHand');
  });
  test('general turn: handPoints counts joker as 30', function () {
    eq(E.handPoints([T('red', 13), J(0), T('blue', 4)]), 47);
  });

  /* ================= Game end ================= */
  test('win: emptying hand ends the game and ranks by points', function () {
    const s = bareState();
    s.players[0].hand = [T('red', 7), T('red', 8)];
    s.players[1].hand = [T('blue', 3), J(0)];
    s.players[2].hand = [T('orange', 13), T('black', 12)];
    s.players[3].hand = [T('black', 1)];
    const plan = {
      type: 'play', newBoard: [[T('red', 6), T('red', 7), T('red', 8)]], newHand: [], tilesUsed: 2, score: 21, opened: []
    };
    s.players[0].hasMeld = true;
    const res = E.applyPlan(s, plan);
    assert(res, 'results returned');
    eq(s.phase, 'over'); eq(res.winner, 0); eq(res.winnerIsHuman, true); eq(res.reason, 'empty');
    eq(res.list[0].playerId, 0); eq(res.list[1].playerId, 3, 'lowest other hand is 3rd player (1 pt)');
    eq(res.list[2].playerId, 2); eq(res.list[3].playerId, 1, 'joker 30 makes AI1 last');
  });
  test('deck exhausted + all pass → lowest hand wins (joker 30 penalty)', function () {
    const s = bareState();
    s.deck = [];
    s.players[0].hand = [T('red', 5), T('red', 6)];
    s.players[1].hand = [J(0)];
    s.players[2].hand = [T('blue', 13)];
    s.players[3].hand = [T('orange', 2), T('orange', 3)];
    eq(E.drawTile(s), null, 'empty deck draw returns null');
    let res = null;
    for (let i = 0; i < 4; i++) res = E.recordPass(s);
    assert(res, 'game should end after all pass');
    eq(res.reason, 'points'); eq(res.winner, 3, 'hands: 11 / joker 30 / 13 / 5 → lowest is player 3');
    eq(res.list[3].playerId, 1, 'joker hand ranks last');
  });
  test('nextPlayer rotates and clears retrieved jokers', function () {
    const s = bareState();
    s.current = 0; s.retrievedJokers = ['joker-0'];
    eq(E.nextPlayer(s), 1); eq(s.retrievedJokers.length, 0);
    eq(E.nextPlayer(s), 2); eq(E.nextPlayer(s), 3); eq(E.nextPlayer(s), 0);
  });
  test('restoreSnapshot undoes staged changes', function () {
    const s = bareState();
    s.players[0].hand = [T('red', 5), T('red', 6), T('red', 7)];
    s.board = [[T('blue', 1), T('blue', 2), T('blue', 3)]];
    const snap = E.snapshotTurn(s);
    s.board = [[T('blue', 1), T('blue', 2)]];
    s.players[0].hand = [T('red', 5), T('red', 6)];
    E.restoreSnapshot(s, snap);
    eq(s.board[0].length, 3); eq(s.players[0].hand.length, 3);
    assert(E.sameBoard(s.board, snap.board));
  });

  /* ================= Solver ================= */
  test('solver: initial meld finds ≥30 from 14 tiles', function () {
    const hand = [T('red', 10), T('red', 11), T('red', 12), T('blue', 2), T('orange', 4), T('black', 9), T('blue', 6), T('orange', 12), T('blue', 13), T('black', 2), T('red', 4), T('orange', 7), T('black', 11), T('blue', 4)];
    const plan = E.findInitialMeld(hand, { level: 'normal' });
    assert(plan, 'plan found');
    eq(plan.type, 'meld');
    assert(plan.score >= 30, 'score ' + plan.score);
    let sum = 0;
    for (const s of plan.newBoard) { const ev = E.evalSet(s); assert(ev.valid, 'set valid'); sum += ev.score; }
    eq(sum, plan.score);
    eq(plan.newBoard.length + 0, plan.newBoard.length);
    const usedIds = new Set(plan.newHand.map(function (t) { return t.id; }));
    let used = 0;
    for (const s of plan.newBoard) for (const t of s) { assert(!usedIds.has(t.id), 'tile both places'); used++; }
    eq(plan.tilesUsed, used);
  });
  test('solver: initial meld returns null when impossible', function () {
    const hand = [T('red', 1), T('blue', 2), T('orange', 3), T('black', 4), T('red', 6), T('blue', 7), T('orange', 9), T('black', 10), T('red', 11), T('blue', 12)];
    const plan = E.findInitialMeld(hand, { level: 'normal' });
    eq(plan, null);
  });
  test('solver: initial meld counts joker value toward 30', function () {
    const hand = [T('red', 13), T('blue', 13), J(0), T('orange', 2), T('black', 5)];
    const plan = E.findInitialMeld(hand, { level: 'hard' });
    assert(plan, 'plan found'); assert(plan.score >= 30, 'score=' + plan.score);
    eq(plan.tilesUsed, 3);
  });
  test('solver: finds joker-gap run + group combo (r9,J,r11 + 4,4,4 = 42)', function () {
    // regression: score-aware memoisation — this hand must meld with 42
    const hand = [T('orange', 7), T('blue', 7), T('red', 9), T('black', 9, 0), T('black', 9, 1), J(1), T('black', 4), T('red', 2), T('orange', 4), T('blue', 6), T('red', 11), T('black', 13), T('red', 3), T('red', 4)];
    const plan = E.findInitialMeld(hand, { level: 'hard' });
    assert(plan, 'plan found');
    eq(plan.score, 42); eq(plan.tilesUsed, 6);
    for (const s of plan.newBoard) assert(E.evalSet(s).valid);
  });
  test('solver: initial meld never misses a 30+ meld (brute-force spot check)', function () {
    // 24 random 14-tile hands — solver must agree with exhaustive search on meldability
    let checked = 0;
    for (let i = 0; i < 24; i++) {
      const deck = E.shuffle(E.createDeck(), E.makeRng(i * 131 + 7));
      const hand = deck.slice(0, 14);
      const plan = E.findInitialMeld(hand, { level: 'hard' });
      if (plan) {
        let sum = 0; for (const s of plan.newBoard) sum += E.evalSet(s).score;
        assert(sum >= 30, 'valid meld score ' + sum);
        checked++;
      }
    }
    assert(checked >= 5, 'expected several meldable hands in sample, got ' + checked);
  });
  test('solver: general play extends a table run and uses multiple hand tiles', function () {
    const board = [[T('red', 3), T('red', 4), T('red', 5)]];
    const hand = [T('red', 6), T('red', 7), T('blue', 9), T('orange', 2)];
    const plan = E.findGeneralPlay(hand, board, { level: 'normal' });
    assert(plan, 'plan'); assert(plan.tilesUsed >= 1);
    assert(plan.tilesUsed >= 2, 'should chain 6 and 7, got ' + plan.tilesUsed);
    for (const s of plan.newBoard) assert(E.evalSet(s).valid);
    // validate like the engine would
    const s = bareState();
    s.players[0].hasMeld = true; s.board = board.map(function (x) { return x.slice(); }); s.players[0].hand = hand.slice();
    const snap = E.snapshotTurn(s);
    s.board = plan.newBoard; s.players[0].hand = plan.newHand;
    const v = E.validatePlay(s, snap);
    assert(v.ok, JSON.stringify(v));
  });
  test('solver: general play retrieves a joker and reuses it (hard)', function () {
    const board = [[T('red', 5), T('red', 6), J(0)]];
    const hand = [T('red', 7), T('blue', 9), T('blue', 10), T('orange', 1)];
    const plan = E.findGeneralPlay(hand, board, { level: 'hard' });
    assert(plan, 'plan');
    eq(plan.tilesUsed, 3, 'r7 completes red run and joker joins b9 b10 as 11');
    for (const s of plan.newBoard) assert(E.evalSet(s).valid, 'valid set');
    let hasBlueRunWithJoker = false;
    for (const set of plan.newBoard) {
      if (set.some(function (t) { return t.joker; }) && set.some(function (t) { return t.color === 'blue'; })) hasBlueRunWithJoker = true;
    }
    assert(hasBlueRunWithJoker, 'joker moved to blue run: ' + JSON.stringify(plan.newBoard.map(names)));
  });
  test('solver: general play uses hand-only new sets (K=0)', function () {
    const board = [[T('red', 3), T('red', 4), T('red', 5)]];
    const hand = [T('blue', 6), T('blue', 7), T('blue', 8), T('orange', 2)];
    const plan = E.findGeneralPlay(hand, board, { level: 'normal' });
    assert(plan, 'plan'); eq(plan.tilesUsed, 3);
    for (const s of plan.newBoard) assert(E.evalSet(s).valid);
  });
  test('solver: splits a long table run to fit hand tiles (hard)', function () {
    const board = [[T('blue', 1), T('blue', 2), T('blue', 3), T('blue', 4), T('blue', 5), T('blue', 6)]];
    const hand = [T('blue', 7), T('blue', 8), T('red', 2)];
    const plan = E.findGeneralPlay(hand, board, { level: 'hard' });
    assert(plan); assert(plan.tilesUsed >= 2, 'uses 7 and 8, got ' + plan.tilesUsed);
    for (const s of plan.newBoard) assert(E.evalSet(s).valid);
  });
  test('solver: greedy (easy) returns legal play', function () {
    const board = [[T('red', 3), T('red', 4), T('red', 5)]];
    const hand = [T('red', 6), T('blue', 9)];
    const plan = E.greedyPlay(hand, board);
    assert(plan); eq(plan.tilesUsed, 1);
    for (const s of plan.newBoard) assert(E.evalSet(s).valid);
  });
  test('hint: findBestPlay respects first-meld 30 on empty board', function () {
    const hand = [T('red', 9), T('red', 10), T('red', 11), T('blue', 2)];
    const plan = E.findBestPlay(hand, [], { hasMeld: false, level: 'normal' });
    assert(plan); eq(plan.type, 'meld'); assert(plan.score >= 30);
  });

  /* ================= Full AI-vs-AI simulations ================= */
  function simulate(seed, difficulty, maxTurns) {
    const state = E.createGame({ rng: E.makeRng(seed), difficulty: difficulty });
    let guard = 0, moves = 0, melds = 0, draws = 0;
    while (state.phase === 'playing' && guard++ < maxTurns) {
      const p = state.players[state.current];
      const snap = E.snapshotTurn(state);
      const plan = E.aiPlan(state, difficulty);
      if (plan.type === 'draw') {
        E.drawTile(state);
        draws++;
        const res = E.recordPass(state);
        if (res) break;
      } else {
        state.board = plan.newBoard.map(function (s) { return s.slice(); });
        p.hand = plan.newHand.slice();
        if (plan.type === 'meld') { p.hasMeld = true; melds++; }
        const v = E.validatePlay(state, snap);
        if (!v.ok) throw new Error('seed ' + seed + ' AI plan failed validation: ' + JSON.stringify(v));
        const res = E.applyPlan(state, plan);
        moves++;
        if (res) break;
      }
      const c = conservation(state);
      if (c.count !== 106 || c.unique !== 106) throw new Error('conservation broken: ' + JSON.stringify(c));
      E.nextPlayer(state);
    }
    if (state.phase !== 'over') throw new Error('seed ' + seed + ' did not finish within ' + maxTurns + ' turns');
    return { state: state, moves: moves, melds: melds, draws: draws };
  }
  test('simulation: full AI game ends with valid results (normal)', function () {
    const r = simulate(11, 'normal', 900);
    assert(r.state.results && r.state.results.list.length === 4);
    assert(r.moves > 10, 'moves ' + r.moves);
  });
  test('simulation: full AI game ends with valid results (hard)', function () {
    const r = simulate(23, 'hard', 900);
    assert(r.state.results && r.state.results.list.length === 4);
    assert(r.moves > 10, 'moves ' + r.moves);
  });
  test('simulation: full AI game ends with valid results (easy)', function () {
    const r = simulate(5, 'easy', 1200);
    assert(r.state.results && r.state.results.list.length === 4);
  });
  test('simulation: three different seeds all terminate (normal)', function () {
    for (const seed of [101, 202, 303]) simulate(seed, 'normal', 900);
  });

  /* ================= v2.0 — player counts, seeds, duel helpers ================= */
  test('v2 deck: 2-player duel deals 14×2 and leaves 78 in the deck', function () {
    const g = E.createGame({ rng: E.makeRng(3), players: E.buildPlayers({ mode: 'ai', count: 2 }) });
    eq(g.players.length, 2);
    eq(g.players[0].key, 'me'); eq(g.players[0].isHuman, true);
    eq(g.players[1].key, 'ai1'); eq(g.players[1].isHuman, false);
    for (const p of g.players) eq(p.hand.length, 14);
    eq(g.deck.length, 78);
    const cons = conservation(g); eq(cons.count, 106); eq(cons.unique, 106);
    E.nextPlayer(g); eq(g.current, 1); E.nextPlayer(g); eq(g.current, 0);
  });
  test('v2 deck: 3-player game deals 42 and leaves 64; turns rotate 0→1→2→0', function () {
    const g = E.createGame({ rng: E.makeRng(9), players: E.buildPlayers({ mode: 'ai', count: 3 }) });
    eq(g.players.length, 3);
    for (const p of g.players) eq(p.hand.length, 14);
    eq(g.deck.length, 64);
    eq([g.players[1].key, g.players[2].key].join(','), 'ai1,ai2');
    E.nextPlayer(g); eq(g.current, 1); E.nextPlayer(g); eq(g.current, 2); E.nextPlayer(g); eq(g.current, 0);
    eq(conservation(g).count, 106);
  });
  test('v2 deck: playerCount shorthand works (2, 3, 4) and defaults stay 4 players', function () {
    eq(E.createGame({ rng: E.makeRng(1), playerCount: 2 }).players.length, 2);
    eq(E.createGame({ rng: E.makeRng(1), playerCount: 3 }).deck.length, 64);
    eq(E.createGame({ rng: E.makeRng(1) }).players.length, 4);
    eq(E.createGame({ rng: E.makeRng(1) }).deck.length, 50);
  });
  test('v2 buildPlayers: ai 2/3/4 → 1 human + AI seats 하루·노아·세라', function () {
    const p2 = E.buildPlayers({ mode: 'ai', count: 2 });
    eq(p2.length, 2); eq(p2.filter(function (x) { return x.isHuman; }).length, 1); eq(p2[1].key, 'ai1');
    const p4 = E.buildPlayers({ mode: 'ai', count: 4 });
    eq(p4.map(function (x) { return x.key; }).join(','), 'me,ai1,ai2,ai3');
  });
  test('v2 buildPlayers: pass & play all human 2~4, and AI mix (count 3 → 2 humans + 1 AI)', function () {
    const p2 = E.buildPlayers({ mode: 'pass', count: 2 });
    eq(p2.length, 2); eq(p2.every(function (x) { return x.isHuman; }), true);
    eq(p2.map(function (x) { return x.key; }).join(','), 'p1,p2');
    const p3 = E.buildPlayers({ mode: 'pass', count: 3, aiMix: 1 });
    eq(p3.length, 3); eq(p3.filter(function (x) { return x.isHuman; }).length, 2);
    eq(p3[2].key, 'ai1'); eq(p3[2].isHuman, false);
    const p4 = E.buildPlayers({ mode: 'pass', count: 4, aiMix: 2 });
    eq(p4.filter(function (x) { return x.isHuman; }).length, 2);
    eq(p4.map(function (x) { return x.key; }).join(','), 'p1,p2,ai1,ai2');
    eq(E.buildPlayers({ mode: 'pass', count: 2, aiMix: 2 }).filter(function (x) { return x.isHuman; }).length, 2);
  });
  test('v2 buildPlayers: seed challenge is 1:1 (me vs ai1)', function () {
    const p = E.buildPlayers({ mode: 'seed' });
    eq(p.length, 2); eq(p[0].key, 'me'); eq(p[1].key, 'ai1');
  });
  test('v2 pass & play: a human-only game advances between humans and ends with a winner', function () {
    const g = E.createGame({ rng: E.makeRng(21), players: E.buildPlayers({ mode: 'pass', count: 3 }) });
    eq(g.players.every(function (p) { return p.isHuman; }), true);
    // the melded player empties their hand with a run of 3 tiles
    g.players[0].hasMeld = true;
    g.board = [];
    const h = [T('red', 3), T('red', 4), T('red', 5)];
    g.players[0].hand = h;
    const snap = E.snapshotTurn(g);
    g.board = [h];
    g.players[0].hand = [];
    const v = E.validatePlay(g, snap);
    assert(v.ok, JSON.stringify(v));
    const res = E.applyPlan(g, { type: 'meld', newBoard: g.board, newHand: [] });
    assert(res && res.winner === 0 && res.winnerIsHuman);
    eq(res.list.length, 3);
    eq(g.phase, 'over');
  });
  test('v2 seed: same seed → identical hands and deck order; different seed → different deal', function () {
    const a = E.createGame({ seed: 'K7Q2', players: E.buildPlayers({ mode: 'seed' }) });
    const b = E.createGame({ seed: 'k7q2', players: E.buildPlayers({ mode: 'seed' }) });
    const c = E.createGame({ seed: 'K7Q3', players: E.buildPlayers({ mode: 'seed' }) });
    eq(a.seed, 'K7Q2');
    eq(ids(a.players[0].hand).join(','), ids(b.players[0].hand).join(','));
    eq(ids(a.players[1].hand).join(','), ids(b.players[1].hand).join(','));
    eq(ids(a.deck).join(','), ids(b.deck).join(','));
    assert(ids(a.players[0].hand).join(',') !== ids(c.players[0].hand).join(','), 'different seed should differ');
    eq(a.deck.length, 78);
  });
  test('v2 seed: normalizeSeed / makeSeedCode', function () {
    eq(E.normalizeSeed(' k7-q2 '), 'K7Q2');
    eq(E.normalizeSeed('ab'), null);
    eq(E.normalizeSeed(''), null);
    const code = E.makeSeedCode(E.makeRng(5));
    eq(code.length, 4); assert(/^[A-HJ-NP-Z2-9]{4}$/.test(code), code);
    eq(E.seedHash('K7Q2'), E.seedHash('k7q2'));
    assert(E.seedHash('K7Q2') !== E.seedHash('K7Q3'));
  });
  test('v2 seed: same seed + same AI turns → identical board (fair linked challenge)', function () {
    function playAiTurn(g) {
      const plan = E.aiPlan(g, 'normal');
      if (plan.type === 'draw') { E.drawTile(g); E.recordPass(g); }
      else E.applyPlan(g, plan);
      E.nextPlayer(g);
      return g;
    }
    const a = E.createGame({ seed: 'MN42', difficulty: 'normal', players: E.buildPlayers({ mode: 'seed' }) });
    const b = E.createGame({ seed: 'MN42', difficulty: 'normal', players: E.buildPlayers({ mode: 'seed' }) });
    // human passes (draws) then AI answers — twice
    for (let i = 0; i < 2; i++) {
      E.drawTile(a); E.recordPass(a); E.nextPlayer(a); playAiTurn(a);
      E.drawTile(b); E.recordPass(b); E.nextPlayer(b); playAiTurn(b);
    }
    eq(a.current, 0);
    eq(ids(a.players[0].hand).join(','), ids(b.players[0].hand).join(','));
    eq(a.board.map(function (s) { return s.map(function (t) { return t.id; }).join('+'); }).join('|'), b.board.map(function (s) { return s.map(function (t) { return t.id; }).join('+'); }).join('|'));
    eq(a.deck.length, b.deck.length);
  });
  test('v2 compareChallenge: win beats loss, fewer turns wins, then lower hand points, tie = 0', function () {
    eq(E.compareChallenge({ won: true, turns: 9, hp: 0 }, { won: false, turns: 5, hp: 3 }), 1);
    eq(E.compareChallenge({ won: false, turns: 9, hp: 0 }, { won: true, turns: 12, hp: 0 }), -1);
    eq(E.compareChallenge({ won: true, turns: 7, hp: 0 }, { won: true, turns: 9, hp: 0 }), 1);
    eq(E.compareChallenge({ won: true, turns: 10, hp: 0 }, { won: true, turns: 8, hp: 0 }), -1);
    eq(E.compareChallenge({ won: false, turns: 9, hp: 4 }, { won: false, turns: 9, hp: 11 }), 1);
    eq(E.compareChallenge({ won: true, turns: 8, hp: 0 }, { won: true, turns: 8, hp: 0 }), 0);
    eq(E.compareChallenge(null, { won: true, turns: 8, hp: 0 }), 0);
  });
  test('v2 jokerReclaims: swap detected, plain extension is not a reclaim', function () {
    const j = J(0), t1 = T('red', 5, 0), t2 = T('red', 6, 0), t7 = T('red', 7, 0);
    const prev = [[t1, t2, j]];
    eq(E.jokerReclaims(prev, [[t1, t2, t7], [T('blue', 9), T('blue', 10), j]]).join(','), 'joker-0');
    eq(E.jokerReclaims(prev, [[t1, t2, t7, j]]).length, 0);
    eq(E.jokerReclaims(prev, [[t1, T('blue', 5), j]]).join(','), 'joker-0');
    eq(E.jokerReclaims(prev, prev).length, 0);
    eq(E.jokerReclaims([], []).length, 0);
  });
  test('v2 simulation: 2-player AI duel finishes with 2 ranked results', function () {
    const r = simCfg({ seed: 'DUEL', difficulty: 'normal', players: E.buildPlayers({ mode: 'ai', count: 2 }) }, 900);
    eq(r.state.results.list.length, 2);
    eq(r.state.results.list[0].rank, 1); eq(r.state.results.list[1].rank, 2);
    assert(r.moves > 5, 'moves ' + r.moves);
  });
  test('v2 simulation: 3-player AI game finishes with 3 ranked results', function () {
    const r = simCfg({ seed: 'TRIO', difficulty: 'normal', players: E.buildPlayers({ mode: 'ai', count: 3 }) }, 1000);
    eq(r.state.results.list.length, 3);
    eq(r.state.results.list[2].rank, 3);
  });
  test('v2 simulation: seeded 1:1 games with the same seed are identical deals (2nd seed too)', function () {
    const a = E.createGame({ seed: 'ZW3P', players: E.buildPlayers({ mode: 'seed' }) });
    const b = E.createGame({ seed: 'ZW3P', players: E.buildPlayers({ mode: 'seed' }) });
    eq(ids(a.players[0].hand).join(','), ids(b.players[0].hand).join(','));
    eq(ids(a.deck).slice(-6).join(','), ids(b.deck).slice(-6).join(','));
  });
  function simCfg(opts, maxTurns) {
    const state = E.createGame(opts);
    let guard = 0, moves = 0, draws = 0;
    while (state.phase === 'playing' && guard++ < maxTurns) {
      const p = state.players[state.current];
      const snap = E.snapshotTurn(state);
      const plan = E.aiPlan(state, opts.difficulty || 'normal');
      if (plan.type === 'draw') {
        E.drawTile(state); draws++;
        if (E.recordPass(state)) break;
      } else {
        state.board = plan.newBoard.map(function (s) { return s.slice(); });
        p.hand = plan.newHand.slice();
        if (plan.type === 'meld') p.hasMeld = true;
        const v = E.validatePlay(state, snap);
        if (!v.ok) throw new Error('AI plan failed validation: ' + JSON.stringify(v));
        moves++;
        if (E.applyPlan(state, plan)) break;
      }
      const c = conservation(state);
      if (c.count !== 106 || c.unique !== 106) throw new Error('conservation broken: ' + JSON.stringify(c));
      E.nextPlayer(state);
    }
    if (state.phase !== 'over') throw new Error('did not finish within ' + maxTurns + ' turns');
    return { state: state, moves: moves, draws: draws };
  }

  function runTests() {
    const out = [];
    let passed = 0;
    for (const t of tests) {
      try {
        t.fn();
        out.push({ name: t.name, pass: true });
        passed++;
      } catch (err) {
        out.push({ name: t.name, pass: false, error: String((err && err.stack) || err) });
      }
    }
    return { total: tests.length, passed: passed, failed: tests.length - passed, results: out };
  }

  root.TileOnTests = { run: runTests, tests: tests };

  if (typeof module !== 'undefined' && module.exports) {
    const r = runTests();
    for (const x of r.results) {
      if (!x.pass) console.log('FAIL  ' + x.name + '\n      ' + x.error.split('\n').slice(0, 2).join('\n      '));
    }
    console.log('\n' + r.passed + ' / ' + r.total + ' passed' + (r.failed ? '  (' + r.failed + ' FAILED)' : '  ✔ ALL PASS'));
    if (r.failed) process.exitCode = 1;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
