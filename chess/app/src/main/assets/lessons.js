// Lessons. line[0], line[2]... are the learner's moves; odd entries are the scripted replies.
// mate: any move that gives checkmate is accepted as the last move.
(function (root) {
  var LESSONS = [
    { cat: '전술', title: '백랭크 메이트', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', line: ['d1d8'], mate: true,
      goal: '한 수로 체크메이트!', hint: '흑 왕은 자기 폰에 갇혀 있어요. 룩을 맨 끝줄로!',
      why: '왕 앞의 폰 3개가 그대로면 맨 끝줄 체크를 피할 곳이 없어요. 내 왕도 h3 같은 “숨구멍”을 만들어 두면 안전합니다.' },
    { cat: '전술', title: '나이트 포크 (양수겸장)', fen: 'r3k3/pp3ppp/8/3N4/8/8/PP3PPP/6K1 w - - 0 1', line: ['d5c7', 'e8d7', 'c7a8'],
      goal: '왕과 룩을 동시에 공격하세요', hint: '나이트가 c7에 가면 무엇이 보일까요?',
      why: '포크는 말 하나가 두 개를 동시에 공격하는 것. 왕은 반드시 피해야 하니 룩은 공짜가 됩니다.' },
    { cat: '전술', title: '핀 (묶기)', fen: '4k3/8/2n5/8/3P4/8/8/4KB2 w - - 0 1', line: ['f1b5', 'e8d7', 'd4d5'],
      goal: '나이트를 묶고, 묶인 말을 때리세요', hint: '비숍을 b5로 보내 왕–나이트를 일직선에 두세요.',
      why: '뒤에 왕이 있으면 앞의 말은 움직일 수 없어요. 묶인 말은 폰으로 한 번 더 때리는 것이 정석입니다.' },
    { cat: '전술', title: '스큐어 (꿰뚫기)', fen: '4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', line: ['a1e1', 'e5d5', 'e1e8'],
      goal: '왕을 비키게 하고 뒤의 퀸을 잡으세요', hint: '왕과 퀸이 같은 세로줄에 있어요.',
      why: '스큐어는 핀의 반대! 귀한 말이 앞에 있어 먼저 피하면, 뒤에 있는 말이 잡힙니다.' },
    { cat: '전술', title: '디스커버드 어택 (열어치기)', fen: '3q2k1/5ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1', line: ['d3h7', 'g8h7', 'd1d8'],
      goal: '비숍을 비켜 룩의 길을 여세요 (퀸을 얻기)', hint: '비숍을 그냥 비키지 말고, h7 체크로!',
      why: '앞의 말이 비키며 뒤의 말 공격이 열립니다. 비키는 말까지 위협을 만들면 상대는 둘 다 막을 수 없어요.' },
    { cat: '전술', title: '질식 메이트', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', line: ['g5f7'], mate: true,
      goal: '한 수로 체크메이트!', hint: '흑 왕은 자기 편에게 둘러싸여 있어요.',
      why: '나이트는 말을 뛰어넘어 체크하므로 막을 수 없어요. 둘러싸인 왕은 도망칠 칸도 없습니다.' },
    { cat: '전술', title: '스콜라 메이트와 f7', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', line: ['h5f7'], mate: true,
      goal: '한 수로 체크메이트!', hint: 'f7은 시작할 때 왕만 지키는 가장 약한 칸이에요.',
      why: '상대가 이렇게 노리면 …g6이나 …Qe7로 미리 막으세요. f7(백은 f2)은 늘 조심!' },
    { cat: '전략', title: '중앙을 차지하기', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', line: ['e2e4', 'e7e5', 'g1f3'],
      goal: '중앙 폰을 두 칸 전진, 그리고 나이트 전개', hint: 'e폰 두 칸 → 킹쪽 나이트를 f3로.',
      why: '가운데 4칸(d4·e4·d5·e5)을 잡으면 내 말이 어디든 빨리 갑니다. 나이트는 가장자리보다 중앙 쪽이 강해요.' },
    { cat: '전략', title: '캐슬링으로 왕 지키기', fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5', line: ['e1g1'],
      goal: '왕을 안전한 곳으로', hint: '왕을 두 칸 옆(g1)으로 움직이면 룩이 따라옵니다.',
      why: '초반에는 ① 중앙 ② 나이트·비숍 전개 ③ 캐슬링 순서를 기억하세요. 룩도 함께 활발해져요.' },
    { cat: '전략', title: '열린 줄에는 룩', fen: '6k1/pp3ppp/2p5/8/8/2P5/PP3PPP/R5K1 w - - 0 1', line: ['a1e1'],
      goal: '폰이 없는 줄에 룩을 놓으세요', hint: 'd줄과 e줄에 폰이 없어요. e1이 왕의 진입을 막기도 합니다.',
      accept: ['a1e1', 'a1d1'],
      why: '룩은 길이 뚫려야 강합니다. 열린 줄을 먼저 차지하면 상대 진영(7번째 줄)으로 들어갈 수 있어요.' },
    { cat: '전략', title: '통과한 폰은 밀어라', fen: '8/8/8/P6k/8/8/8/6K1 w - - 0 1', line: ['a5a6', 'h5g6', 'a6a7', 'g6f7', 'a7a8q'],
      goal: '폰을 끝까지 보내 퀸으로 승진', hint: '상대 왕은 너무 멀어요. 곧장 전진!',
      why: '“사각형 법칙”: 폰에서 승진칸까지를 한 변으로 한 정사각형에 상대 왕이 못 들어오면 폰은 혼자서 승진합니다.' },
    { cat: '전략', title: '룩 2개 사다리 메이트', fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1', line: ['b1b8'], mate: true,
      goal: '한 수로 체크메이트!', hint: '한 룩은 7번째 줄을 지키고 있어요.',
      why: '룩 하나가 도망 줄을 막고 다른 하나가 체크! 번갈아 올라가면 어떤 왕도 몰아넣을 수 있습니다.' }
  ];
  if (typeof module !== 'undefined') module.exports = LESSONS;
  else root.LESSONS = LESSONS;
})(this);
