// Classical strategy catalogue. Moves are SAN, separated by spaces.
// The learner plays side `you` (default: the side to move in `fen`); the other side's moves are scripted.
// mate: any mating move is accepted as the last move.  accept: alternative first moves.
(function (root) {
  'use strict';
  var LESSONS = [];
  function group(cat, list) { list.forEach(function (l) { l.cat = cat; LESSONS.push(l); }); }
  function t(title, fen, line, goal, hint, why, more) {
    var o = { title: title, fen: fen + ' 0 1', line: line, goal: goal, hint: hint, why: why };
    for (var k in more) o[k] = more[k];
    return o;
  }
  var MATE = { mate: true };

  group('전술', [
    t('백랭크 메이트', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -', 'Rd8#', '한 수로 체크메이트!', '흑 왕은 자기 폰에 갇혀 있어요. 룩을 맨 끝줄로!',
      '왕 앞 폰이 그대로면 맨 끝줄 체크를 피할 곳이 없어요. 내 왕에게도 “숨구멍”을 만들어 두세요.', MATE),
    t('포크 (양수겸장)', 'r3k3/pp3ppp/8/3N4/8/8/PP3PPP/6K1 w - -', 'Nc7+ Kd7 Nxa8', '왕과 룩을 동시에 공격하세요', '나이트가 c7에 가면 무엇이 보일까요?',
      '말 하나가 두 개를 동시에 공격합니다. 왕은 꼭 피해야 하니 룩은 공짜!'),
    t('핀 (묶기)', '4k3/8/2n5/8/3P4/8/8/4KB2 w - -', 'Bb5 Kd7 d5', '나이트를 묶고, 묶인 말을 때리세요', '비숍 b5: 왕–나이트를 일직선에!',
      '뒤에 왕이 있으면 앞의 말은 못 움직여요. 묶인 말은 폰으로 한 번 더 때리세요.'),
    t('스큐어 (꿰뚫기)', '4q3/8/8/4k3/8/8/8/R5K1 w - -', 'Re1+ Kd5 Rxe8', '왕을 비키게 하고 퀸을 잡으세요', '왕과 퀸이 같은 세로줄에 있어요.',
      '핀의 반대! 귀한 말이 앞에 있어 먼저 피하면 뒤의 말이 잡힙니다.'),
    t('디스커버드 어택 (열어치기)', '3q2k1/5ppp/8/8/8/3B4/5PPP/3R2K1 w - -', 'Bxh7+ Kxh7 Rxd8', '비숍을 비켜 룩의 길을 여세요', '비숍을 그냥 비키지 말고 h7 체크로!',
      '앞의 말이 비키며 뒤의 말 공격이 열립니다. 비키는 말도 위협을 만들면 둘 다 막을 수 없어요.'),
    t('디스커버드 체크 (열어장군)', '4k3/8/8/1q6/4N3/8/5PPP/4R1K1 w - -', 'Nc3+ Kd7 Nxb5', '장군을 열면서 퀸을 공격하세요', '나이트가 e줄에서 비키면 룩이 장군!',
      '장군은 무조건 먼저 막아야 하므로, 비키는 말은 무엇이든 공격할 수 있습니다.'),
    t('더블 체크 (양장군) — 레티의 콤비네이션', 'rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR w kq -', 'Qd8+ Kxd8 Bg5+ Kc7 Bd8#', '퀸을 바치고 3수 메이트!', '먼저 Qd8+로 왕을 끌어내세요.',
      '비숍과 룩이 동시에 장군이면 막거나 잡을 수 없고 왕이 피해야만 합니다. (1910년 레티–타르타코버)', { depth: 6 }),
    t('디플렉션 (수비 떼어내기)', 'rnbqk1nr/ppp2ppp/8/2b1p3/2B1P3/8/PPP2PPP/RNBQK1NR w KQkq -', 'Bxf7+ Kxf7 Qxd8', '퀸을 지키는 왕을 떼어내세요', 'f7을 비숍으로!',
      '수비를 맡은 말을 강제로 다른 곳에 보내면, 지키던 말이 무방비가 됩니다.'),
    t('디코이 (유인)', '3q2k1/5pp1/8/6N1/8/8/5PP1/6KR w - -', 'Rh8+ Kxh8 Nxf7+ Kg8 Nxd8', '룩을 미끼로 퀸을 얻으세요', '왕을 h8로 끌어오면 나이트 포크가 생겨요.',
      '상대 말을 원하는 칸으로 “유인”한 뒤 전술을 터뜨립니다.'),
    t('수비수 제거', '6k1/1p3ppp/2n5/1B6/3b4/8/5PPP/3R2K1 w - -', 'Bxc6 bxc6 Rxd4', '비숍(d4)을 지키는 말부터 없애세요', 'd4를 지키는 것은 c6 나이트예요.',
      '바로 못 잡는 말은, 지키는 말을 먼저 교환하면 잡을 수 있습니다.'),
    t('배터리 (중포 공격)', 'r5k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - -', 'Qe8+ Rxe8 Rxe8#', '퀸과 룩을 겹쳐 끝줄을 뚫으세요', '퀸이 먼저 들어가도 뒤에 룩이 있어요.',
      '같은 줄에 큰 말을 겹치면 수비 한 개로는 막을 수 없습니다.'),
    t('중간수 (츠비셴추크)', '6k1/5ppp/8/8/8/2n5/1P2RPPP/6K1 w - -', 'Re8#', '상대가 c3에서 방금 잡았어요. 되잡기 전에!', '당연해 보이는 되잡기 말고 더 센 수가 있어요.',
      '“당연한 수”를 두기 전에 체크·메이트 같은 더 급한 수가 있는지 먼저 확인하세요.', MATE),
    t('풍차 (윈드밀) — 토레 vs 라스커', 'r3rnk1/pb3pp1/3pp2p/1q4BQ/1P1P4/4N1R1/P4PPP/4R1K1 w - -', 'Bf6 Qxh5 Rxg7+ Kh8 Rxf7+ Kg8 Rg7+ Kh8 Rxb7+ Kg8 Rg7+ Kh8 Rg5+ Kh7 Rxh5', '퀸을 내주고 “풍차”를 돌리세요', '먼저 Bf6! 그다음 룩이 g7과 7번째 줄을 왕복해요.',
      '룩이 비키면 비숍 장군, 돌아오면 룩 장군. 그동안 말을 쓸어 담고 퀸까지 되찾습니다. (1925년 모스크바)', { depth: 6 }),
    t('그릭 기프트 (Bxh7+)', 'r1bq1rk1/ppp2ppp/2n1p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ -', 'Bxh7+ Kxh7 Ng5+ Kg8 Qh5', '비숍을 바쳐 왕 앞을 부수세요', 'h7 잡기 → 나이트 g5 → 퀸 h5.',
      '고전적인 비숍 희생. 나이트가 g5에, 퀸이 h선에 올 수 있을 때 성립합니다.', { depth: 6, sacrifice: true }),
    t('질식 메이트', '6rk/6pp/8/6N1/8/8/8/6K1 w - -', 'Nf7#', '한 수로 체크메이트!', '흑 왕은 자기 편에 둘러싸였어요.',
      '나이트 장군은 가로막을 수 없어요.', MATE),
    t('스콜라 메이트와 f7', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq -', 'Qxf7#', '한 수로 체크메이트!', 'f7은 왕만 지키는 약한 칸.',
      '상대가 노리면 …g6이나 …Qe7로 미리 막으세요.', MATE),
    t('아라비안 메이트', '7k/1R6/5N2/8/8/8/8/6K1 w - -', 'Rh7#', '룩과 나이트로 메이트', '나이트가 지키는 칸에 룩을!',
      '가장 오래된 메이트 모양 중 하나입니다.', MATE),
    t('아나스타샤 메이트', '5r2/4Nppk/8/8/8/3R4/5PPP/6K1 w - -', 'Rh3#', '룩을 h선으로!', '나이트가 g6, g8을 막고 있어요.',
      '나이트가 도망칸을 막고 룩이 가장자리 줄에서 마무리합니다.', MATE),
    t('보덴 메이트', '2kr4/p2p4/8/8/5B2/8/4BPPP/6K1 w - -', 'Ba6#', '비숍 두 개의 교차 메이트', '한 비숍은 b8·c7을 지키고 있어요.',
      '엇갈린 두 대각선이 퀸사이드로 간 왕을 잡습니다.', MATE)
  ]);

  var START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
  function o(title, you, line, idea) {
    return t(title, START, line, (you === 'w' ? '백' : '흑') + '으로 첫 수순을 두어 보세요', idea, idea + ' 이제 “AI와 실전”으로 이 모양을 이어서 두어 보세요.', { you: you, opening: true });
  }
  group('오프닝', [
    o('이탈리안 게임', 'w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3', '비숍으로 f7을 겨누고 천천히 중앙을 준비합니다.'),
    o('루이 로페즈', 'w', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6', 'e5를 지키는 c6 나이트를 계속 압박합니다.'),
    o('스카치 게임', 'w', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3', '일찍 d4로 중앙을 엽니다.'),
    o('킹스 갬빗', 'w', 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5', 'f폰을 내주고 중앙과 공격을 얻는 19세기 낭만파의 대표작.'),
    o('비엔나 게임', 'w', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3', '나이트를 먼저 내고 f4를 노립니다.'),
    o('퀸스 갬빗 거절', 'w', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3', 'c폰으로 흑의 중앙 d5를 흔듭니다.'),
    o('퀸스 갬빗 수락', 'w', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O', '내준 폰은 곧 되찾고 중앙을 키웁니다.'),
    o('런던 시스템', 'w', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2', '상대와 상관없이 튼튼한 삼각형 폰을 만듭니다.'),
    o('잉글리시 오프닝', 'w', 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2', '옆에서 중앙 d5를 조종합니다.'),
    o('시실리안 디펜스 (나이도르프)', 'b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'c폰과 d폰을 교환해 비대칭 싸움을 만듭니다.'),
    o('프렌치 디펜스', 'b', 'e4 e6 d4 d5 Nc3 Nf6', '단단한 폰 사슬을 만들고 …c5로 반격합니다.'),
    o('카로칸 디펜스', 'b', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', '밝은 칸 비숍을 사슬 밖으로 먼저 내보냅니다.'),
    o('페트로프 디펜스', 'b', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4', '같은 방식으로 맞받아치는 견실한 수비.'),
    o('킹스 인디언 디펜스', 'b', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O', '중앙을 내주고 나중에 무너뜨리는 “초현대” 발상.'),
    o('님조-인디언 디펜스', 'b', 'd4 Nf6 c4 e6 Nc3 Bb4', '비숍 핀으로 e4를 막는 님초비치의 수비.')
  ]);

  group('전략', [
    t('중앙 장악 (타라시)', START, 'e4 e5 Nf3', '중앙 폰, 그리고 나이트', 'e4 다음 Nf3.', '중앙 4칸을 잡으면 말이 어디든 빨리 갑니다.'),
    t('빠른 전개 (모피)', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -', 'Nf3 Nc6 Bc4 Bc5 Nc3', '말 세 개를 차례로 내보내세요', '나이트 → 비숍 → 나이트.',
      '초반에는 같은 말을 두 번 움직이지 말고 새 말을 꺼내세요.'),
    t('왕의 안전 (캐슬링)', 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -', 'O-O', '왕을 안전하게', '왕을 g1로 두 칸.', '중앙 → 전개 → 캐슬링 순서를 기억하세요.', { book: true }),
    t('열린 줄 (님초비치)', '6k1/pp3ppp/2p5/8/8/2P5/PP3PPP/R5K1 w - -', 'Re1', '폰 없는 줄에 룩을!', 'd줄이나 e줄.',
      '룩은 길이 뚫려야 강합니다.', { accept: ['Rd1'] }),
    t('7번째 줄 (님초비치)', '6k1/pp3pp1/7p/8/8/8/PP3PPP/3R2K1 w - -', 'Rd7 b5 Rxa7', '룩을 7번째 줄로', 'd7!', '7번째 줄의 룩은 폰을 먹고 왕을 가둡니다.'),
    t('전초기지 (슈타이니츠)', '4rrk1/pp3ppp/5n2/4p3/4P3/2N2P2/PPP3PP/3R1RK1 w - -', 'Nd5', '폰이 쫓아낼 수 없는 칸에 나이트를', 'd5를 때릴 흑 폰이 있나요?',
      '상대 폰이 닿지 못하는 중앙의 칸이 “전초기지”입니다.'),
    t('블로케이드 (님초비치)', 'r2q1rk1/pp2bppp/2n1bn2/3p4/8/2N2NP1/PP2PPBP/R1BQ1RK1 w - -', 'Nd4 Qd7 Be3', '고립된 d5 폰 앞을 막으세요', '나이트를 d4에.',
      '먼저 억제하고, 다음에 봉쇄하고, 마지막에 파괴합니다. 고립 폰 앞 칸이 봉쇄 자리입니다.'),
    t('예방 (프로필락시스)', '3r2k1/5ppp/8/8/8/8/5PPP/1R4K1 w - -', 'h3', '상대의 끝줄 노림을 미리 없애세요', '왕에게 숨구멍!',
      '상대가 하고 싶은 것을 먼저 막는 것도 훌륭한 수입니다.', { accept: ['g3', 'h4'] }),
    t('과잉 보호 (님초비치)', 'r1bqkbnr/pp1n1ppp/2n1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R w KQkq -', 'Bf4', '핵심 폰 e5를 한 번 더 지키세요', '어두운 칸 비숍을 활용.',
      '중요한 거점은 넉넉히 지킵니다. 지키는 말들도 그 주변에서 활발해져요.'),
    t('폰 사슬의 밑동 공격 (님초비치)', 'rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq -', 'c5 c3 Nc6 Nf3 Qb6', '흑으로 d4를 흔드세요', '…c5부터!',
      '폰 사슬은 뿌리(밑동)를 공격해야 무너집니다.'),
    t('소수파 공격', 'r1bqrnk1/pp2bppp/2p2n2/3p2B1/3P4/2NBPN2/PPQ2PPP/1R3RK1 w - -', 'b4 a6 a4', '퀸사이드 폰 2개로 3개를 공격', 'b4!',
      '적은 폰으로 밀어 상대에게 약한 폰을 남깁니다 (칼스바드 구조).'),
    t('좋은 나이트 vs 나쁜 비숍', '2b3k1/pp3ppp/4p3/3pN3/3P4/4P3/PP3PPP/6K1 w - -', 'f4', '상대 비숍이 갇히도록 폰을 고정', 'e5 나이트를 받쳐 주세요.',
      '자기 폰과 같은 색 칸의 비숍은 “나쁜 비숍”입니다.'),
    t('앞서면 교환하라 (카파블랑카)', '2q3k1/5pp1/7p/8/8/1N6/2Q2PPP/6K1 w - -', 'Qxc8+ Kh7', '나이트 하나 앞서요. 퀸을 교환!', 'c8의 퀸.',
      '기물이 많을 때 교환하면 반격이 사라지고 승리가 쉬워집니다.')
  ]);

  group('엔드게임', [
    t('퀸 메이트', '7k/8/5K2/8/8/8/8/6Q1 w - -', 'Qg7#', '한 수 메이트', '왕이 퀸을 지켜 줍니다.', '퀸은 왕의 도움을 받아야 메이트합니다.', MATE),
    t('룩 메이트', '7k/8/6K1/8/8/8/8/R7 w - -', 'Ra8#', '한 수 메이트', '왕끼리 마주 보고 있어요.', '왕이 마주 선 순간 룩 장군이 메이트입니다.', MATE),
    t('룩 2개 사다리 메이트', '6k1/R7/8/8/8/8/8/1R4K1 w - -', 'Rb8#', '한 수 메이트', '한 룩은 7번째 줄을 지켜요.', '번갈아 올라가며 몰아넣습니다.', MATE),
    t('통과한 폰과 사각형 법칙', '8/8/8/P6k/8/8/8/6K1 w - -', 'a6 Kg6 a7 Kf7 a8=Q', '폰을 끝까지!', '흑 왕은 너무 멀어요.',
      '폰에서 승진칸까지를 한 변으로 한 사각형에 왕이 못 들어오면 혼자 승진합니다.'),
    t('오포지션 (왕의 맞서기)', '4k3/8/8/4K3/4P3/8/8/8 w - -', 'Ke6 Kd8 Kf7 Kd7 e5', '왕이 앞장서서 폰의 길을 여세요', '먼저 왕을 e6에! 폰은 나중.',
      '왕이 마주 설 때 “둘 차례가 아닌 쪽”이 유리합니다. 상대 왕을 비키게 한 뒤 폰을 밉니다.'),
    t('바깥 통과 폰', '8/6pp/8/P3k3/8/4K3/6PP/8 w - -', 'a6 Kd6 Kf4 Kc6 Kf5 Kb6 Ke6 Kxa6 Kf7', '멀리 있는 폰을 미끼로', 'a폰이 흑 왕을 끌어내는 동안 내 왕은 반대편으로.',
      '바깥 통과 폰은 상대 왕을 멀리 끌어내는 미끼입니다.'),
    t('루세나 (다리 놓기)', '1K1k4/1P6/8/8/8/8/r7/2R5 w - -', 'Rd1+ Ke7 Rd4 Ra1 Kc7 Rc1+ Kb6 Rb1+ Kc6 Rc1+ Kb5 Rb1+ Rb4', '“다리”를 놓아 폰을 승진시키세요', '장군 → 룩을 4번째 줄 → 왕이 나오고 → 룩으로 가로막기.',
      '룩+폰 엔드게임의 승리 공식. 4번째 줄의 룩이 장군을 막는 다리가 됩니다.'),
    t('필리도르 (6번째 줄 수비)', '4k3/R7/7r/4P3/3K4/8/8/8 b - -', 'Rb6 Kd5 Rg6 e6 Rg1 Kd6 Rd1+', '흑으로 무승부를 지키세요', '폰이 6번째 줄에 올 때까지 룩은 6번째 줄, 그다음 뒤에서 장군!',
      '폰이 전진하면 왕이 숨을 곳이 사라져, 뒤에서 부르는 장군을 피할 수 없습니다.'),
    t('레티의 기동', '7K/8/k1P5/7p/8/8/8/8 w - -', 'Kg7 h4 Kf6 Kb6 Ke5 h3 Kd6 h2 c7 h1=Q c8=Q', '불가능해 보이는 무승부', '대각선으로 걸으면 두 목표를 동시에 쫓아요.',
      '왕의 대각선 걸음은 상대 폰 추격과 내 폰 지원을 한 번에 합니다. (1921년 레티 연구)')
  ]);

  // Famous games. `you` is the winner, whose moves can be guessed.
  var GAMES = [
    { title: '오페라 게임', who: '모피 – 브라운슈바이크 공작·이주아르 백작 (1858)', idea: '빠른 전개와 열린 줄',
      line: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#' },
    { title: '불멸의 게임', who: '안데르센 – 키제리츠키 (1851)', idea: '기물을 버리고 공격',
      line: 'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#' },
    { title: '상록의 게임', who: '안데르센 – 뒤프렌 (1852)', idea: '에반스 갬빗과 연속 희생',
      line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#' },
    { title: '두 비숍 희생', who: '라스커 – 바우어 (1889)', idea: '두 비숍으로 왕 앞을 무너뜨리기',
      line: 'f4 d5 e3 Nf6 b3 e6 Bb2 Be7 Bd3 b6 Nc3 Bb7 Nf3 Nbd7 O-O O-O Ne2 c5 Ng3 Qc7 Ne5 Nxe5 Bxe5 Qc6 Qe2 a6 Nh5 Nxh5 Bxh7+ Kxh7 Qxh5+ Kg8 Bxg7 Kxg7 Qg4+ Kh7 Rf3 e5 Rh3+ Qh6 Rxh6+ Kxh6 Qd7' },
    { title: '헤이스팅스의 명국', who: '슈타이니츠 – 폰 바르델레벤 (1895)', idea: '고립 폰의 힘과 7번째 줄',
      line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 d5 exd5 Nxd5 O-O Be6 Bg5 Be7 Bxd5 Bxd5 Nxd5 Qxd5 Bxe7 Nxe7 Re1 f6 Qe2 Qd7 Rac1 c6 d5 cxd5 Nd4 Kf7 Ne6 Rhc8 Qg4 g6 Ng5+ Ke8 Rxe7+ Kf8 Rf7+ Kg8 Rg7+ Kh8 Rxh7+' }
  ];
  GAMES.forEach(function (g) { g.you = 'w'; });

  var api = { LESSONS: LESSONS, GAMES: GAMES, START: START + ' 0 1' };
  if (typeof module !== 'undefined') module.exports = api;
  else { root.LESSONS = LESSONS; root.GAMES = GAMES; }
})(this);
