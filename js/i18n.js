/* 타일ON (TILE ON) — i18n: KO / EN / JA */
(function (root) {
  'use strict';

  const STR = {
    ko: {
      appNameKo: '타일ON',
      kicker: 'DAONSOFT · 6호 보드게임',
      tagline: '106장 도자기 타일을 30점으로 깨우는 두뇌 보드게임',
      tagline2: '스마트 AI 3명과 한 판! 세트를 만들고, 늘리고, 조커를 빼앗아라.',
      diffLabel: 'AI 난이도', diffEasy: '쉬움', diffNormal: '보통', diffHard: '어려움',
      timerLabel: '턴 제한 시간', timer30: '30초', timer60: '60초', timerInf: '무제한',
      startBtn: '게임 시작',
      recGames: '플레이', recWins: '승리', recRate: '승률',
      howtoTitle: '이렇게 플레이!',
      how1: '손패 14장으로 시작. 첫 등록은 내 손패만으로 합계 30점 이상!',
      how2: '그룹 — 같은 숫자, 서로 다른 색 3~4장 (빨7·파7·주7)',
      how3: '런 — 같은 색, 연속된 숫자 3장 이상 (빨3-4-5-6) · 13→1 순환 불가',
      how4: '턴마다 1장 이상 내려놓기. 테이블 세트는 자유롭게 재배열하고, 조커는 진짜 타일과 바꿔 회수!',
      how5: '손패를 다 비우면 승리! 더미가 비고 모두 패스하면 남은 패 점수가 가장 낮은 사람 승리.',
      howGroupTag: '그룹', howRunTag: '런', howJokerTag: '조커',
      footer: '© DAONSOFT · 100% 무료 · 광고 0 · 회원가입 0 · 기록은 이 기기에만 저장됩니다',
      scoreboardBtn: '점수판',
      bgmTip: '배경음악 켜기/끄기', sfxTip: '효과음 켜기/끄기',
      me: '나', ai1: '하루', ai2: '노아', ai3: '세라',
      deckLabel: '더미',
      myTurn: '내 차례!', turnLabel: '{{name}} 차례', thinking: '생각 중…',
      firstMeldLabel: '첫 등록', meldDone: '등록 완료', meldPending: '첫 등록 전', meldShort: '등록',
      newSetSlot: '새 세트',
      boardEmpty: '손패 타일을 여기로 끌어다 놓거나, 타일을 골라 ‘새 세트’를 누르세요',
      endTurn: '턴 완료', drawOne: '1장 뽑기',
      sortRunShort: '런 정렬', sortGroupShort: '그룹 정렬', undo: '되돌리기', reset: '초기화', hint: '힌트',
      hintTitle: '추천 조합', hintBadge: '추천', hintApply: '추천대로 놓기', hintClose: '닫기',
      hintNone: '지금은 낼 수 있는 조합이 없어요 — 1장 뽑으세요',
      hintNoteMeld: '첫 등록 {{score}}점 · {{tiles}}장', hintNotePlay: '{{tiles}}장을 낼 수 있어요',
      scoreboardTitle: '점수판', colPlayer: '플레이어', colTiles: '남은 타일', colPts: '패 점수', colStatus: '상태',
      close: '닫기',
      timeoutToast: '시간 초과! 턴을 되돌리고 1장 뽑았어요',
      drewToast: '더미에서 1장 뽑았어요',
      deckEmptyToast: '더미가 비었어요 — 패스!',
      jokerSwapToast: '조커 회수! 같은 턴에 써야 해요',
      aiMeldToast: '{{name}} 첫 등록! {{score}}점',
      aiPlayToast: '{{name}} {{n}}장 냈어요',
      aiDrawToast: '{{name}}가 1장 뽑았어요',
      aiPassToast: '{{name}} 패스',
      meldSuccessToast: '첫 등록 성공! {{score}}점',
      playSuccessToast: '{{n}}장을 냈어요!',
      turnStartToast: '내 차례!',
      r_min3: '3장 이상 필요', r_allJoker: '조커만으로는 세트 불가', r_dupColor: '색상 중복',
      r_groupMax4: '그룹은 4장까지', r_mixed: '같은 색 연속 또는 같은 숫자 다른 색',
      r_dupNumber: '숫자 중복', r_notConsecutive: '연속 숫자 아님 (13→1 불가)', r_runMax13: '런은 13장까지',
      r_need30: '30점 이상 필요 · 현재 {{score}}점', r_noTableTouch: '첫 등록은 내 손패만으로!',
      r_jokerNotUsed: '회수한 조커를 같은 턴에 쓰세요', r_tableTileInHand: '테이블 타일은 손으로 못 가져와요',
      r_noTiles: '내려놓은 타일이 없어요', r_invalidSet: '규칙에 맞지 않는 세트가 있어요', r_lostTile: '타일 오류',
      winTitle: '승리!', loseTitle: '아쉬워요!',
      winSubEmpty: '손패를 모두 비웠어요!', winSubPoints: '남은 패 점수가 가장 낮아요!',
      loseSubEmpty: '{{name}}가 손패를 다 비웠어요', loseSubPoints: '{{name}}가 남은 패 점수에서 이겼어요',
      rankLabel: '최종 순위', winnerBadge: '승리', againBtn: '한 판 더', titleBtn: '타이틀',
      statTurns: '진행 턴', statTime: '걸린 시간', statPlays: '내가 낸 타일', statTiles: '남은 타일',
      turnWord: '턴', groupWord: '그룹', runWord: '런', jokerWord: '조커',
      privacy: '개인정보 처리방침',
      autoHint: '힌트 적용됨 — [턴 완료]를 누르세요'
    },
    en: {
      appNameKo: 'TILE ON',
      kicker: 'DAONSOFT · BOARD GAME No.6',
      tagline: 'A 106-tile ceramic brain board game — break the ice with 30 points',
      tagline2: 'Take on 3 smart AIs — build sets, extend them, and reclaim their jokers.',
      diffLabel: 'AI difficulty', diffEasy: 'Easy', diffNormal: 'Normal', diffHard: 'Hard',
      timerLabel: 'Turn timer', timer30: '30s', timer60: '60s', timerInf: 'Unlimited',
      startBtn: 'Start Game',
      recGames: 'Played', recWins: 'Wins', recRate: 'Win rate',
      howtoTitle: 'How to play',
      how1: 'Start with 14 tiles. Your first meld must total 30+ using only your hand!',
      how2: 'Group — same number, different colors, 3–4 tiles (R7·B7·O7)',
      how3: 'Run — same color, 3+ consecutive numbers (R3-4-5-6); no 13→1 wrap',
      how4: 'Play 1+ tile each turn. Rearrange table sets freely and swap a real tile in to reclaim a joker!',
      how5: 'Empty your hand to win! If the deck is empty and all pass, lowest hand points wins.',
      howGroupTag: 'Group', howRunTag: 'Run', howJokerTag: 'Joker',
      footer: '© DAONSOFT · 100% free · No ads · No sign-up · Saved on this device only',
      scoreboardBtn: 'Scores',
      bgmTip: 'Music on/off', sfxTip: 'Sound effects on/off',
      me: 'You', ai1: 'Haru', ai2: 'Noa', ai3: 'Sera',
      deckLabel: 'Deck',
      myTurn: 'Your turn!', turnLabel: "{{name}}'s turn", thinking: 'Thinking…',
      firstMeldLabel: 'First meld', meldDone: 'Melded', meldPending: 'Not melded yet', meldShort: 'MELDED',
      newSetSlot: 'New set',
      boardEmpty: "Drag hand tiles here — or select tiles and tap 'New set'",
      endTurn: 'End turn', drawOne: 'Draw 1 tile',
      sortRunShort: 'Run sort', sortGroupShort: 'Group sort', undo: 'Undo', reset: 'Reset', hint: 'Hint',
      hintTitle: 'Suggested play', hintBadge: 'TIP', hintApply: 'Place suggestion', hintClose: 'Close',
      hintNone: 'No playable combination right now — draw a tile',
      hintNoteMeld: 'First meld {{score}} pts · {{tiles}} tiles', hintNotePlay: 'You can play {{tiles}} tiles',
      scoreboardTitle: 'Scoreboard', colPlayer: 'Player', colTiles: 'Tiles left', colPts: 'Hand points', colStatus: 'Status',
      close: 'Close',
      timeoutToast: "Time's up! Turn reset and you drew 1 tile",
      drewToast: 'Drew 1 tile from the deck',
      deckEmptyToast: 'Deck is empty — pass!',
      jokerSwapToast: 'Joker reclaimed! Use it this same turn',
      aiMeldToast: '{{name}} melded! {{score}} pts',
      aiPlayToast: '{{name}} played {{n}} tiles',
      aiDrawToast: '{{name}} drew a tile',
      aiPassToast: '{{name}} passes',
      meldSuccessToast: 'First meld complete! {{score}} pts',
      playSuccessToast: '{{n}} tiles played!',
      turnStartToast: 'Your turn!',
      r_min3: 'Needs 3+ tiles', r_allJoker: "Jokers alone can't form a set", r_dupColor: 'Duplicate color',
      r_groupMax4: 'Group max 4 tiles', r_mixed: 'Same-color run or same-number different colors',
      r_dupNumber: 'Duplicate number', r_notConsecutive: 'Not consecutive (no 13→1 wrap)', r_runMax13: 'Run max 13 tiles',
      r_need30: 'Need 30+ · now {{score}}', r_noTableTouch: 'First meld must use your hand only!',
      r_jokerNotUsed: 'Use the reclaimed joker this turn', r_tableTileInHand: "Table tiles can't go back to hand",
      r_noTiles: 'No tiles played', r_invalidSet: 'A set breaks the rules', r_lostTile: 'Tile error',
      winTitle: 'You Win!', loseTitle: 'So close!',
      winSubEmpty: 'You emptied your hand!', winSubPoints: 'Lowest hand points wins!',
      loseSubEmpty: '{{name}} emptied their hand', loseSubPoints: '{{name}} had the lowest hand points',
      rankLabel: 'Final ranking', winnerBadge: 'WIN', againBtn: 'Play again', titleBtn: 'Title',
      statTurns: 'Turns', statTime: 'Time', statPlays: 'My tiles played', statTiles: 'Tiles left',
      turnWord: '', groupWord: 'Group', runWord: 'Run', jokerWord: 'Joker',
      privacy: 'Privacy Policy',
      autoHint: 'Suggestion placed — press [End turn]'
    },
    ja: {
      appNameKo: 'タイルON',
      kicker: 'DAONSOFT · ボードゲーム第6弾',
      tagline: '106枚の陶器タイルを30点で開く頭脳ボードゲーム',
      tagline2: 'スマートAI3人と勝負！セットを作り、伸ばし、ジョーカーを奪え。',
      diffLabel: 'AIの強さ', diffEasy: 'やさしい', diffNormal: 'ふつう', diffHard: 'むずかしい',
      timerLabel: '1ターンの制限時間', timer30: '30秒', timer60: '60秒', timerInf: '無制限',
      startBtn: 'ゲームスタート',
      recGames: '対局', recWins: '勝利', recRate: '勝率',
      howtoTitle: '遊び方',
      how1: '手牌14枚からスタート。最初の公開は手牌だけで合計30点以上！',
      how2: 'グループ — 同じ数字・違う色で3〜4枚（赤7・青7・橙7）',
      how3: 'ラン — 同じ色・連続する数字3枚以上（赤3-4-5-6）・13→1は不可',
      how4: '毎ターン1枚以上出す。場のセットは自由に並べ替え、本物のタイルと交換してジョーカーを回収！',
      how5: '手牌を全部出し切れば勝利！山が尽きて全員パスなら残り手牌の点数が一番低い人が勝利。',
      howGroupTag: 'グループ', howRunTag: 'ラン', howJokerTag: 'ジョーカー',
      footer: '© DAONSOFT · 100%無料・広告0・登録不要・記録はこの端末のみ',
      scoreboardBtn: 'スコア',
      bgmTip: 'BGM オン/オフ', sfxTip: '効果音 オン/オフ',
      me: 'あなた', ai1: 'ハル', ai2: 'ノア', ai3: 'セラ',
      deckLabel: '山',
      myTurn: 'あなたの番！', turnLabel: '{{name}}の番', thinking: '考え中…',
      firstMeldLabel: '最初の公開', meldDone: '公開済み', meldPending: '未公開', meldShort: '公開',
      newSetSlot: '新しいセット',
      boardEmpty: '手牌をここへドラッグ、または選択して「新しいセット」をタップ',
      endTurn: 'ターン完了', drawOne: '1枚ドロー',
      sortRunShort: 'ラン整列', sortGroupShort: 'グループ整列', undo: '元に戻す', reset: 'リセット', hint: 'ヒント',
      hintTitle: 'おすすめの組み合わせ', hintBadge: 'おすすめ', hintApply: 'おすすめを置く', hintClose: '閉じる',
      hintNone: '今は出せる組み合わせがありません — 1枚ドローしましょう',
      hintNoteMeld: '最初の公開 {{score}}点・{{tiles}}枚', hintNotePlay: '{{tiles}}枚出せます',
      scoreboardTitle: 'スコアボード', colPlayer: 'プレイヤー', colTiles: '残り枚数', colPts: '手牌点', colStatus: '状態',
      close: '閉じる',
      timeoutToast: '時間切れ！ターンを戻して1枚ドローしました',
      drewToast: '山から1枚ドローしました',
      deckEmptyToast: '山が空です — パス！',
      jokerSwapToast: 'ジョーカーを回収！同じターンに使いましょう',
      aiMeldToast: '{{name}}が最初の公開！{{score}}点',
      aiPlayToast: '{{name}}が{{n}}枚出しました',
      aiDrawToast: '{{name}}が1枚ドロー',
      aiPassToast: '{{name}}はパス',
      meldSuccessToast: '最初の公開成功！{{score}}点',
      playSuccessToast: '{{n}}枚出しました！',
      turnStartToast: 'あなたの番！',
      r_min3: '3枚以上必要', r_allJoker: 'ジョーカーだけではセット不可', r_dupColor: '色が重複',
      r_groupMax4: 'グループは4枚まで', r_mixed: '同色の連続、または同数字・異色',
      r_dupNumber: '数字が重複', r_notConsecutive: '連続していない（13→1不可）', r_runMax13: 'ランは13枚まで',
      r_need30: '30点以上必要・現在{{score}}点', r_noTableTouch: '最初の公開は手牌だけ！',
      r_jokerNotUsed: '回収したジョーカーは同じターンに使用', r_tableTileInHand: '場のタイルは手牌に戻せません',
      r_noTiles: '出したタイルがありません', r_invalidSet: 'ルールに合わないセットがあります', r_lostTile: 'タイルエラー',
      winTitle: '勝利！', loseTitle: '惜しい！',
      winSubEmpty: '手牌をすべて出し切りました！', winSubPoints: '残り手牌の点数が一番低い！',
      loseSubEmpty: '{{name}}が手牌を出し切りました', loseSubPoints: '{{name}}が残り点数で勝ちました',
      rankLabel: '最終順位', winnerBadge: '勝者', againBtn: 'もう一局', titleBtn: 'タイトル',
      statTurns: 'ターン数', statTime: '時間', statPlays: '出したタイル', statTiles: '残り枚数',
      turnWord: 'ターン', groupWord: 'グループ', runWord: 'ラン', jokerWord: 'ジョーカー',
      privacy: 'プライバシーポリシー',
      autoHint: 'ヒントを置きました — [ターン完了]を押しましょう'
    }
  };

  let lang = 'ko';

  function t(key, vars) {
    let s = (STR[lang] && STR[lang][key]);
    if (s === undefined) s = STR.ko[key];
    if (s === undefined) s = key;
    if (vars) {
      for (const k in vars) {
        const v = String(vars[k]);
        s = s.split('{{' + k + '}}').join(v).split('{' + k + '}').join(v);
      }
    }
    return s;
  }

  function apply(rootEl) {
    const scope = rootEl || document;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-title')));
    });
    scope.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
  }

  function setLang(l) {
    if (!STR[l]) l = 'ko';
    lang = l;
    document.documentElement.lang = l;
    document.body.setAttribute('data-lang', l);
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang') === l);
      b.setAttribute('aria-pressed', b.getAttribute('data-lang') === l ? 'true' : 'false');
    });
    apply(document);
    if (root.TileOnI18n && root.TileOnI18n.onChange) root.TileOnI18n.onChange(l);
  }

  root.TileOnI18n = { t: t, setLang: setLang, getLang: function () { return lang; }, apply: apply, STR: STR };
})(window);
