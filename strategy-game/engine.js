/* 솥의 시대 — 게임 규칙 (화면과 분리: 브라우저와 Node 에서 함께 사용) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(this, function () {
  'use strict';

  const FACTIONS = {
    sol:   { name: '솔뫼', color: '#2f6b4f' },
    neoul: { name: '너울', color: '#2c5d8a' },
    noeul: { name: '노을', color: '#a8432c' },
  };
  const NEUTRAL = { name: '무주', color: '#7a746a' };

  // [id, 이름, x, y, 세력]
  const CITY_DATA = [
    ['a', '솔고개', 110, 110, 'sol'], ['b', '달내', 250, 70, null], ['c', '갈밭', 200, 215, null],
    ['d', '큰여울', 390, 130, null], ['e', '너울항', 530, 75, 'neoul'], ['f', '모래재', 505, 225, null],
    ['g', '한들', 345, 270, null], ['h', '바람목', 140, 340, null], ['i', '노을성', 310, 400, 'noeul'],
    ['j', '돌마루', 490, 360, null],
  ];
  const ROADS = ['ab', 'ac', 'bd', 'cg', 'ch', 'de', 'dg', 'df', 'ef', 'fg', 'fj', 'gi', 'ij'];

  // [이름, 무력, 지력, 정치, 매력, 시작 도시(없으면 재야)]
  const OFFICER_DATA = [
    ['백서린', 72, 80, 75, 92, 'a'], ['우강철', 93, 40, 30, 55, 'a'], ['민글샘', 25, 90, 88, 60, 'a'],
    ['해도윤', 68, 85, 82, 78, 'e'], ['곽파랑', 88, 62, 45, 60, 'e'], ['소금아', 35, 82, 93, 72, 'e'],
    ['적하람', 90, 70, 55, 85, 'i'], ['마루한', 85, 55, 40, 50, 'i'], ['연초롱', 30, 94, 80, 70, 'i'],
    ['길바위', 80, 35, 30, 40, null], ['서이슬', 40, 86, 70, 75, null], ['도깨비손', 95, 25, 15, 30, null],
    ['윤셈', 20, 70, 95, 65, null], ['차돌매', 76, 66, 50, 58, null], ['나루지기', 55, 60, 68, 80, null],
  ];

  // 장수가 즐겨 쓰는 전술 (OFFICER_DATA 순서). 지휘관의 버릇은 상대에게 단서가 된다
  const STYLES = ['hold', 'charge', 'fire', 'fire', 'charge', 'hold', 'charge', 'hold', 'fire',
    'charge', 'fire', 'charge', 'hold', 'hold', 'hold'];

  const TACTICS = {
    charge: { name: '돌격', beats: 'fire' },
    fire:   { name: '화계', beats: 'hold' },
    hold:   { name: '견수', beats: 'charge' },
  };

  // 지형별 전술 위력 (공격·수비 모두에 적용)
  const TERRAINS = {
    plain:    { name: '평야', mod: { charge: 1.25 }, hint: '돌격 +25%' },
    mountain: { name: '산지', mod: { charge: 0.8, fire: 1.1, hold: 1.25 }, hint: '견수 +25%, 화계 +10%, 돌격 -20%' },
    river:    { name: '강변', mod: { fire: 0.75, hold: 1.1 }, hint: '견수 +10%, 화계 -25%, 공격군은 첫 합 도하 -20%' },
  };
  const CITY_TERRAIN = { a: 'mountain', b: 'river', c: 'plain', d: 'river', e: 'river',
    f: 'mountain', g: 'plain', h: 'mountain', i: 'plain', j: 'mountain' };

  // 균형 조절값: 한 합의 피해량, 상성 배율, 반복 전술을 적이 읽을 확률, 합동 공격 방향당 보너스, 원군으로 나가는 병력 비율, 수비군 사기가 무너지는 병력 비율, 지휘관이 버릇대로 고를 확률, 지력 높은 적장이 버릇을 속이는 최대 비율
  const RULES = { lethal: 0.13, edge: 1.8, read: 0.4, flank: 0.05, aid: 0.3, collapse: 0.3, habit: 0.5, bluff: 0.4, warn: 1.0, chance: 1.35 };
  const AID_ARRIVES = 2; // 원군은 이 합이 끝난 뒤 도착한다

  /* 전장이 좁아 큰 군대는 한 번에 다 싸우지 못한다: 많은 쪽은 병력비의 제곱근만큼만 유리 */
  const engaged = (own, foe) => Math.sqrt(own * Math.min(own, foe));

  function rand(s) { // 저장 가능한 난수 (mulberry32)
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function newGame(player, seed) {
    const s = { seed: seed | 0, turn: 0, player: player || 'sol', log: [], battle: null, winner: null, queue: [], returning: [] };
    s.cities = CITY_DATA.map(([id, name, x, y, owner]) => ({
      id, name, x, y, owner, terrain: CITY_TERRAIN[id],
      gold: owner ? 500 : 100, food: owner ? 3000 : 800,
      troops: owner ? 2500 : 900, training: owner ? 50 : 30,
      farm: 40, trade: 40, wall: owner ? 40 : 20,
    }));
    s.officers = OFFICER_DATA.map(([name, war, int, pol, cha, at], i) => {
      let city = at;
      if (!city) {
        const neutral = s.cities.filter(c => !c.owner);
        city = neutral[Math.floor(rand(s) * neutral.length)].id;
      }
      const faction = at ? city_(s, at).owner : null;
      return { id: i, name, war, int, pol, cha, style: STYLES[i], city, faction, acted: false };
    });
    say(s, '천하에 세 깃발이 올랐다. 모든 성을 차지하라!');
    return s;
  }

  const city_ = (s, id) => s.cities.find(c => c.id === id);
  const officersIn = (s, cityId, faction) => s.officers.filter(o => o.city === cityId && o.faction === faction);
  const neighbors = (s, id) => ROADS.filter(r => r.includes(id)).map(r => city_(s, r[0] === id ? r[1] : r[0]));
  const factionInfo = f => FACTIONS[f] || NEUTRAL;
  const date = s => `${200 + Math.floor(s.turn / 12)}년 ${(s.turn % 12) + 1}월`;

  function say(s, msg) {
    s.log.unshift(`[${date(s)}] ${msg}`);
    if (s.log.length > 60) s.log.pop();
  }

  const fail = msg => ({ ok: false, msg });
  const done = (s, o, msg) => { o.acted = true; return { ok: true, msg }; };

  /* 내정 명령: farm | trade | wall | recruit | train | search */
  function command(s, officerId, type) {
    const o = s.officers[officerId];
    if (s.winner || s.battle) return fail('지금은 명령할 수 없습니다.');
    if (!o || !o.faction) return fail('장수가 없습니다.');
    if (o.acted) return fail(`${o.name}은(는) 이번 달에 이미 일했습니다.`);
    const c = city_(s, o.city);
    const pay = n => (c.gold >= n ? ((c.gold -= n), true) : false);

    if (type === 'farm' || type === 'trade' || type === 'wall') {
      if (c[type] >= 100) return fail('더 올릴 수 없습니다.');
      if (!pay(50)) return fail('금 50이 필요합니다.');
      const up = Math.min(100 - c[type], 2 + Math.round((type === 'wall' ? o.war : o.pol) / 12));
      c[type] += up;
      const label = { farm: '개간', trade: '상업', wall: '성벽' }[type];
      return done(s, o, `${c.name}의 ${label} +${up}`);
    }
    if (type === 'recruit') {
      if (!pay(100)) return fail('금 100이 필요합니다.');
      const n = 300 + o.cha * 6;
      c.training = Math.round((c.training * c.troops + 20 * n) / (c.troops + n));
      c.troops += n;
      return done(s, o, `${c.name}에서 병사 ${n}명 징병`);
    }
    if (type === 'train') {
      if (c.training >= 100) return fail('이미 최고의 정예병입니다.');
      const up = Math.min(100 - c.training, 5 + Math.round(o.war / 8));
      c.training += up;
      return done(s, o, `${c.name} 병사 훈련 +${up}`);
    }
    if (type === 'search') {
      const found = officersIn(s, c.id, null)[0];
      if (!found) return done(s, o, `${o.name}: 이 고을엔 숨은 인재가 없습니다.`);
      if (rand(s) * 120 < o.cha) {
        found.faction = o.faction;
        found.acted = true;
        say(s, `${factionInfo(o.faction).name}: ${found.name} 등용!`);
        return done(s, o, `${found.name}을(를) 등용했습니다!`);
      }
      return done(s, o, `${found.name}을(를) 만났지만 거절당했습니다.`);
    }
    return fail('알 수 없는 명령입니다.');
  }

  /* 장수 1명이 병사·군량을 데리고 이웃 아군 성으로 이동 */
  function move(s, officerId, toId, troops) {
    const o = s.officers[officerId];
    if (s.winner || s.battle || !o || o.acted) return fail('이동할 수 없습니다.');
    const from = city_(s, o.city);
    const to = neighbors(s, from.id).find(c => c.id === toId);
    if (!to || to.owner !== o.faction) return fail('이웃한 아군 성만 갈 수 있습니다.');
    troops = Math.max(0, Math.min(Math.floor(troops) || 0, from.troops));
    if (troops > 0) {
      to.training = Math.round((to.training * to.troops + from.training * troops) / (to.troops + troops));
      to.troops += troops;
      from.troops -= troops;
      const food = Math.min(from.food, Math.floor(troops / 2));
      from.food -= food;
      to.food += food;
    }
    o.city = toId;
    return done(s, o, `${o.name}이(가) ${to.name}(으)로 이동`);
  }

  /* 합동 공격에 나설 수 있는 내 성들: 목표와 맞닿아 있고 일하지 않은 장수가 있는 성 */
  function allyCities(s, fromId, targetId) {
    const owner = city_(s, fromId).owner;
    return neighbors(s, targetId).filter(c => c.id !== fromId && c.owner === owner &&
      officersIn(s, c.id, owner).some(o => !o.acted));
  }

  /* 출진: 전투를 만든다. 이후 fight() 로 한 합씩 진행.
     allies = [{ officer, troops }] 는 다른 방향에서 함께 치는 부대(성마다 장수 1명) */
  function attack(s, officerIds, targetId, troops, allies = []) {
    if (s.winner || s.battle) return fail('지금은 출진할 수 없습니다.');
    const ids = [...new Set(officerIds)];
    const off = ids.map(i => s.officers[i]);
    if (!off.length || off.length > 3 || off.some(o => !o || !o.faction || o.acted)) return fail('출진할 장수를 1~3명 고르세요.');
    const from = city_(s, off[0].city);
    if (off.some(o => o.city !== from.id || o.faction !== from.owner)) return fail('같은 성의 장수만 함께 갈 수 있습니다.');
    const to = neighbors(s, from.id).find(c => c.id === targetId);
    if (!to || to.owner === from.owner) return fail('이웃한 적 성만 칠 수 있습니다.');
    const parts = [{ city: from.id, officers: ids, troops }];
    for (const { officer, troops: n } of allies) {
      const o = s.officers[officer];
      if (!o || o.acted || o.faction !== from.owner) return fail('합동 공격에 나설 수 없는 장수입니다.');
      if (parts.some(p => p.city === o.city) || !allyCities(s, from.id, to.id).some(c => c.id === o.city))
        return fail('합동 공격은 목표와 맞닿은 다른 아군 성에서 한 부대씩만 보낼 수 있습니다.');
      parts.push({ city: o.city, officers: [o.id], troops: n });
    }
    for (const p of parts) { // 모두 확인한 뒤에 한꺼번에 출발한다
      const c = city_(s, p.city);
      p.troops = Math.min(Math.floor(p.troops) || 0, c.troops);
      if (p.troops < 100) return fail(`${c.name}: 병사가 100명 이상 필요합니다.`);
      if (c.food < p.troops) return fail(`${c.name}: 군량 ${p.troops}이 필요합니다.`); // 원정 군량
    }
    const total = parts.reduce((n, p) => n + p.troops, 0);
    const training = Math.round(parts.reduce((n, p) => n + city_(s, p.city).training * p.troops, 0) / total);
    const all = parts.flatMap(p => p.officers);
    for (const p of parts) {
      const c = city_(s, p.city);
      c.troops -= p.troops;
      c.food -= p.troops;
    }
    all.forEach(i => (s.officers[i].acted = true));
    const defender = to.owner;
    s.battle = {
      from: from.id, to: to.id, attacker: from.owner, defender, officers: all, parts,
      side: from.owner === s.player ? 'atk' : defender === s.player ? 'def' : null, // 사람이 지휘하는 쪽
      atk: total, atkTraining: training, def: to.troops, round: 0, report: [],
      duelUsed: false, challenge: false, hurt: [], plan: null, intel: false, used: [],
      aid: [], defBase: to.troops, defTraining: to.training,
    };
    say(s, `${factionInfo(from.owner).name}군이 ${to.name}(으)로 진격!${parts.length > 1 ? ` (${parts.length}방향 합동)` : ''}`);
    if (s.battle.side !== 'def') aiAid(s); // 사람이 수비하면 직접 부른다
    prepareRound(s);
    return { ok: true, msg: '전투 시작' };
  }

  /* 원군을 보낼 수 있는 성: 공격받은 성과 맞닿은 아군 성 중, 남은 장수와 병력이 있는 곳 */
  function aidCities(s) {
    const b = s.battle;
    if (!b || !b.defender || b.round > 0 || !RULES.aid) return [];
    return neighbors(s, b.to).filter(c => c.owner === b.defender && Math.floor(c.troops * RULES.aid) >= 100 &&
      officersIn(s, c.id, b.defender).some(o => !o.away) && !(b.aid || []).some(a => a.city === c.id));
  }

  const aidOfficer = (s, cityId) =>
    officersIn(s, cityId, s.battle.defender).filter(o => !o.away).sort((a, b) => b.war - a.war)[0];

  function callAid(s, cityId) {
    const c = aidCities(s).find(x => x.id === cityId);
    if (!c) return fail('지금은 그 성에서 원군을 부를 수 없습니다.');
    const b = s.battle, o = aidOfficer(s, c.id), troops = Math.floor(c.troops * RULES.aid);
    c.troops -= troops;
    c.food -= Math.min(c.food, Math.floor(troops / 2));
    o.away = o.acted = true;
    (b.aid = b.aid || []).push({ city: c.id, officer: o.id, troops, training: c.training, arrived: false });
    const msg = `${c.name}의 ${o.name}이(가) 병사 ${troops}명을 이끌고 옵니다. (${AID_ARRIVES}합 뒤 도착)`;
    b.report.unshift(msg);
    return { ok: true, msg };
  }

  /* AI 수비: 병력(성벽 포함)이 공격군보다 적으면 채워질 때까지 부른다 */
  function aiAid(s) {
    const b = s.battle, to = city_(s, b.to);
    let have = b.def * (1 + to.wall / 120);
    for (const c of aidCities(s).sort((x, y) => y.troops - x.troops)) {
      if (have >= b.atk) break;
      if (c.troops < 1000) continue;
      have += Math.floor(c.troops * RULES.aid);
      callAid(s, c.id);
    }
  }

  function arriveAid(s) {
    const b = s.battle;
    for (const a of b.aid || []) {
      if (a.arrived || b.round < AID_ARRIVES) continue;
      a.arrived = true;
      b.defTraining = Math.round((b.defTraining * b.def + a.training * a.troops) / (b.def + a.troops));
      b.def += a.troops;
      city_(s, b.to).troops = b.def;
      b.report.unshift(`🚩 원군 도착: ${s.officers[a.officer].name}, 병사 ${a.troops}명`);
    }
  }

  /* 전투가 끝날 때 원군 몫을 떼어 귀환 길에 올린다 (월말에 도착) */
  function releaseAid(s) {
    const b = s.battle, aid = b.aid || [];
    const came = aid.filter(a => a.arrived).reduce((n, a) => n + a.troops, 0);
    let share = came ? Math.floor(b.def * came / (b.defBase + came)) : 0;
    b.def -= share;
    city_(s, b.to).troops = b.def;
    let left = came;
    for (const a of aid) {
      let n = a.troops;
      if (a.arrived) {
        n = Math.floor(share * a.troops / left);
        share -= n;
        left -= a.troops;
      }
      if (n > 0) (s.returning = s.returning || []).push({ city: a.city, faction: b.defender, troops: n });
    }
    b.aid = [];
  }

  /* 살아남은 공격군을 출발한 성으로, 보낸 비율대로 돌려보낸다 */
  function goHome(s, b) {
    const parts = b.parts || [{ city: b.from, troops: 1 }];
    const sent = parts.reduce((n, p) => n + p.troops, 0);
    let left = b.atk;
    parts.forEach((p, i) => {
      const n = i === parts.length - 1 ? left : Math.floor(b.atk * p.troops / sent);
      city_(s, p.city).troops += n;
      left -= n;
    });
  }

  const other = side => (side === 'atk' ? 'def' : 'atk');
  const counter = t => Object.keys(TACTICS).find(k => TACTICS[k].beats === t);
  const fighters = (s, side) => {
    const b = s.battle;
    const all = side === 'atk' ? b.officers.map(i => s.officers[i])
      : officersIn(s, b.to, b.defender).filter(o => !o.away)
        .concat((b.aid || []).filter(a => a.arrived).map(a => s.officers[a.officer]));
    return all.filter(o => !b.hurt.includes(o.id));
  };
  const stat = (officers, k) => officers.reduce((m, o) => Math.max(m, o[k]), 20);
  const champion = (s, side) => fighters(s, side).sort((a, b) => b.war - a.war)[0] || null;

  /* side 가 상대의 이번 합 전술을 알아챌 확률 (지력 차이와 내 지력) */
  function peekChance(s, side) {
    const mine = stat(fighters(s, side), 'int'), theirs = stat(fighters(s, other(side)), 'int');
    return Math.max(0, Math.min(0.6, 0.1 + (mine - theirs) / 150 + (mine - 60) / 150));
  }

  function tacticSkill(officers, t) {
    const war = stat(officers, 'war'), int = stat(officers, 'int');
    return t === 'fire' ? int : t === 'hold' ? (int + war) / 2 : war;
  }
  const strength = (officers, t, terrain) => (0.6 + tacticSkill(officers, t) / 125) * (TERRAINS[terrain].mod[t] || 1);

  /* 지력 60 이하는 속이지 않고, 90 이상이면 최대 비율로 속인다 */
  const bluffChance = o => RULES.bluff * Math.max(0, Math.min(1, (o.int - 60) / 30));

  /* 지휘관은 버릇대로 고르기 쉽고, 그 밖에는 장수와 지형에 맞는 전술을 더 자주 고른다 */
  function pickTactic(s, side) {
    const terrain = city_(s, s.battle.to).terrain, off = fighters(s, side);
    const lead = champion(s, side);
    if (lead && lead.style && rand(s) < RULES.habit) {
      // 사람을 상대하는 적장은 지력이 높으면 가끔 속인다: 버릇을 받아치러 온 수를 다시 잡는다
      const human = s.battle.side && s.battle.side !== side;
      return human && rand(s) < bluffChance(lead) ? TACTICS[lead.style].beats : lead.style;
    }
    const keys = Object.keys(TACTICS), w = keys.map(k => strength(off, k, terrain) ** 3);
    let r = rand(s) * w.reduce((a, b) => a + b, 0);
    return keys.find((k, i) => (r -= w[i]) <= 0) || keys[0];
  }

  /* 합이 시작될 때 양쪽 계획을 미리 정해 저장한다 (새로고침해도 바뀌지 않음) */
  function prepareRound(s) {
    const b = s.battle;
    b.plan = { atk: pickTactic(s, 'atk'), def: pickTactic(s, 'def') };
    const [last, before] = b.used; // 사람이 같은 전술을 거듭 쓰면 적이 읽는다
    if (b.side && last && last === before && rand(s) < RULES.read) b.plan[other(b.side)] = counter(last);
    b.intel = !!b.side && rand(s) < peekChance(s, b.side);
    if (b.side && !b.duelUsed && !b.challenge) { // 적의 일기토 신청
      const mine = champion(s, b.side), foe = champion(s, other(b.side));
      if (mine && foe && foe.war >= mine.war + 5 && rand(s) < 0.35) b.challenge = true;
    }
  }

  function loseTroops(s, side, ratio) {
    const b = s.battle, n = Math.round(b[side] * ratio);
    b[side] -= n;
    if (side === 'def') city_(s, b.to).troops = b.def;
    return n;
  }

  /* 일기토: 3번 겨뤄 2번 이기면 승. 진 장수는 부상, 그 군대는 병사 20% 이탈 */
  function duel(s, challenger) {
    const b = s.battle, foeSide = other(challenger);
    const me = champion(s, challenger), foe = champion(s, foeSide);
    b.duelUsed = true;
    b.challenge = false;
    let wins = 0, losses = 0;
    while (wins < 2 && losses < 2) {
      if (me.war + rand(s) * 35 >= foe.war + rand(s) * 35) wins++;
      else losses++;
    }
    const [winner, loser, loserSide] = wins > losses ? [me, foe, foeSide] : [foe, me, challenger];
    b.hurt.push(loser.id);
    const n = loseTroops(s, loserSide, 0.2);
    b.report.unshift(`⚔ 일기토 ${me.name} 대 ${foe.name} — ${winner.name} 승! (${wins}:${losses}) ${loser.name} 부상, 병사 ${n}명 이탈`);
  }

  /* 상대가 일기토를 신청받음: 너무 약하면 피하고 병사 5% 이탈 */
  function challengeFoe(s, challenger) {
    const b = s.battle, me = champion(s, challenger), foe = champion(s, other(challenger));
    if (foe.war >= me.war - 8 || rand(s) < 0.15) return duel(s, challenger);
    b.duelUsed = true;
    const n = loseTroops(s, other(challenger), 0.05);
    b.report.unshift(`${foe.name}이(가) 일기토를 피했습니다. 적 병사 ${n}명 이탈`);
  }

  /* 수비군이 이 병력 밑으로 줄면 사기가 무너진다. 도착한 원군은 처음 병력에 더해 센다 */
  const collapseAt = b => ((b.defBase || 0) + (b.aid || []).reduce((n, a) => n + (a.arrived ? a.troops : 0), 0)) * RULES.collapse;

  const settle = s => {
    const b = s.battle;
    if (b.def < 50) return endBattle(s, true, '성 함락');
    if (b.def < collapseAt(b)) return endBattle(s, true, '사기 붕괴');
    if (b.atk < 50) return endBattle(s, false, '전멸');
    if (b.round >= 6) return endBattle(s, false, '6합을 버텨냄');
    return { ok: true, msg: b.report[0] };
  };

  /* 전투 한 걸음.
     action: 전술 key | 'retreat' | 'duel'(신청) | 'accept' | 'refuse' | 없음(양쪽 모두 자동)
     foeTactic 은 검사용으로 상대 전술을 고정할 때만 쓴다. */
  function fight(s, action, foeTactic) {
    const b = s.battle;
    if (!b) return fail('전투가 없습니다.');
    const auto = !action;
    const side = auto ? null : b.side || 'atk';

    if (auto) {
      if (b.challenge) b.challenge = false; // 자동 전투에서는 아래 규칙으로 처리
      const a = champion(s, 'atk'), d = champion(s, 'def');
      if (!b.duelUsed && b.round === 0 && a && d && Math.abs(a.war - d.war) >= 5 && rand(s) < 0.5) {
        challengeFoe(s, a.war > d.war ? 'atk' : 'def');
        if (b.def < Math.max(50, collapseAt(b)) || b.atk < 50) return settle(s);
      }
    } else if (b.challenge) {
      if (action === 'accept') { duel(s, other(side)); }
      else if (action === 'refuse') {
        b.challenge = false;
        b.duelUsed = true;
        const n = loseTroops(s, side, 0.05);
        b.report.unshift(`일기토를 거절했습니다. 아군 병사 ${n}명 이탈`);
      } else if (action !== 'retreat') return fail('먼저 일기토에 답해야 합니다.');
      if (action !== 'retreat') return settle(s);
    }

    if (action === 'duel') {
      if (b.duelUsed) return fail('일기토는 전투당 한 번입니다.');
      if (!champion(s, side) || !champion(s, other(side))) return fail('일기토를 할 장수가 없습니다.');
      challengeFoe(s, side);
      return settle(s);
    }
    if (action === 'retreat') return retreat(s, side);
    if (!auto && !TACTICS[action]) return fail('알 수 없는 전술입니다.');

    const plan = { atk: b.plan.atk, def: b.plan.def };
    if (auto) { // 먼저 알아챌 기회는 번갈아가며
      const order = rand(s) < 0.5 ? ['atk', 'def'] : ['def', 'atk'];
      const seer = order.find(x => rand(s) < peekChance(s, x));
      if (seer) plan[seer] = counter(plan[other(seer)]);
    } else {
      plan[side] = action;
      b.used.unshift(action);
      if (foeTactic) plan[other(side)] = foeTactic;
    }

    const to = city_(s, b.to), terrain = to.terrain;
    const edge = (x, y) => (TACTICS[x].beats === y ? RULES.edge : 1);
    const luck = () => 0.85 + rand(s) * 0.3;
    const flank = RULES.flank * ((b.parts ? b.parts.length : 1) - 1);
    const force = x => engaged(b[x], b[other(x)]) * (0.5 + (x === 'atk' ? b.atkTraining : b.defTraining ?? to.training) / 200) * strength(fighters(s, x), plan[x], terrain);
    const crossing = terrain === 'river' && b.round === 0 ? 0.8 : 1;
    const atkHit = force('atk') * edge(plan.atk, plan.def) * luck() * RULES.lethal * crossing * (1 + flank) / (1 + to.wall / 120);
    const defHit = force('def') * edge(plan.def, plan.atk) * luck() * RULES.lethal * (1 - flank);
    const lossDef = Math.min(b.def, Math.round(atkHit));
    const lossAtk = Math.min(b.atk, Math.round(defHit));
    b.def -= lossDef;
    b.atk -= lossAtk;
    to.troops = b.def;
    b.round++;
    b.report.unshift(`${b.round}합: 공격 ${TACTICS[plan.atk].name} vs 수비 ${TACTICS[plan.def].name} — 공격 -${lossAtk}, 수비 -${lossDef}`);
    const result = settle(s);
    if (s.battle) {
      arriveAid(s);
      prepareRound(s);
    }
    return result;
  }

  /* 「자동 진행」이 대신 고르는 행동: 일기토는 해볼 만할 때만 받고,
     첩보에 성공했으면 받아치고, 아니면 AI 가 그 편을 위해 골라 둔 전술을 쓴다. 후퇴와 원군은 하지 않는다. */
  function autoAction(s) {
    const b = s.battle, side = b.side || 'atk';
    if (b.challenge) return champion(s, side).war >= champion(s, other(side)).war - 5 ? 'accept' : 'refuse';
    return b.intel ? counter(b.plan[other(side)]) : b.plan[side];
  }

  function retreat(s, side) {
    const b = s.battle;
    if (side === 'atk') return endBattle(s, false, '후퇴');
    if (!neighbors(s, b.to).some(c => c.owner === b.defender)) return fail('물러날 아군 성이 없습니다!');
    const refuge = neighbors(s, b.to).find(c => c.owner === b.defender);
    releaseAid(s);
    refuge.training = Math.round((refuge.training * refuge.troops + city_(s, b.to).training * b.def) / (refuge.troops + b.def || 1));
    refuge.troops += b.def;
    b.def = 0;
    return endBattle(s, true, '성을 비움');
  }

  function endBattle(s, won, why) {
    const b = s.battle;
    const routed = why === '사기 붕괴' ? '수비군의 사기가 무너졌습니다! ' : '';
    const to = city_(s, b.to);
    releaseAid(s);
    s.battle = null;
    if (!won) {
      goHome(s, b);
      say(s, `${to.name} 전투: 수비 성공 (${why}).`);
      return { ok: true, msg: b.side === 'def' ? `${to.name}을(를) 지켜냈습니다!` : `공격 실패: ${why}`, over: true, won: false };
    }
    if (b.defender) {
      const refuge = neighbors(s, to.id).find(c => c.owner === b.defender);
      for (const o of officersIn(s, to.id, b.defender)) {
        if (refuge) o.city = refuge.id;
        else o.faction = null; // 갈 곳이 없으면 재야
      }
    }
    to.owner = b.attacker;
    to.troops = b.atk;
    to.training = b.atkTraining;
    to.wall = Math.max(10, to.wall - 10);
    b.officers.forEach(i => (s.officers[i].city = to.id));
    if (s.delegated) delete s.delegated[to.id]; // 주인이 바뀌면 위임은 풀린다
    say(s, `${routed}${factionInfo(b.attacker).name}군이 ${to.name} 점령!`);
    checkWinner(s);
    return { ok: true, msg: routed + (b.side === 'def' ? `${to.name}을(를) 빼앗겼습니다.` : `${to.name} 점령!`), over: true, won: true };
  }

  function checkWinner(s) {
    if (!s.cities.some(c => c.owner === s.player)) s.winner = 'lose';
    else if (s.cities.every(c => c.owner === s.player)) s.winner = 'win';
  }

  /* AI 성 하나의 출진. 전투가 생기면 true */
  function aiAttack(s, f, c) {
    const ready = officersIn(s, c.id, f).filter(o => !o.acted);
    const targets = neighbors(s, c.id).filter(n => n.owner !== f);
    if (!targets.length || !ready.length) return false;
    const t = targets.sort((a, b) => a.troops * (1 + a.wall / 120) - b.troops * (1 + b.wall / 120))[0];
    const send = Math.floor(c.troops * 0.85);
    const need = t.troops * (1 + t.wall / 120) * (c.troops >= 7000 ? 0.75 : 1.35);
    if (c.food < send) return false;
    // 혼자 모자라면 목표와 맞닿은 다른 성의 병력을 부른다
    const allies = [];
    let total = send;
    for (const h of allyCities(s, c.id, t.id)) {
      if (total > need) break;
      const troops = Math.floor(h.troops * 0.7);
      if (troops < 500 || h.food < troops) continue;
      const o = officersIn(s, h.id, f).filter(o => !o.acted).sort((a, b) => b.war - a.war)[0];
      allies.push({ officer: o.id, troops });
      total += troops;
    }
    if (!(total > need * (1 - RULES.flank * allies.length))) return false;
    return attack(s, ready.sort((a, b) => b.war - a.war).slice(0, 2).map(o => o.id), t.id, send, allies).ok;
  }

  /* AI 성 하나의 이동과 내정 */
  function aiDomestic(s, f, c) {
    const ready = () => officersIn(s, c.id, f).filter(o => !o.acted);
    if (!neighbors(s, c.id).some(n => n.owner !== f)) { // 후방 병력과 장수는 전선 쪽으로
      const front = neighbors(s, c.id).find(n => neighbors(s, n.id).some(m => m.owner !== f));
      const o = ready()[0];
      const next = front || neighbors(s, c.id).find(n => n.owner === f && officersIn(s, n.id, f).length === 0);
      if (next && o && (officersIn(s, c.id, f).length > 1 || !officersIn(s, next.id, f).length))
        move(s, o.id, next.id, c.troops - 400);
    }
    const plan = (s.plans || {})[f]; // 실험용: 세력별 {front, rear, warned} 방침
    const where = plan && (plan.warned && threat(s, c.id) ? 'warned' : neighbors(s, c.id).some(n => n.owner !== f) ? 'front' : 'rear');
    domesticWork(s, f, c, (s.delegated || {})[c.id] ? activePolicy(s, c.id) : plan && plan[where]);
  }

  /* 위임한 성이 이번 달에 따를 방침: 침공 경고가 떠 있으면 「방어」, 아니면 골라 둔 방침 (위임 안 했으면 null) */
  function activePolicy(s, cityId) {
    const chosen = (s.delegated || {})[cityId];
    if (!chosen) return null;
    return threat(s, cityId) ? 'defend' : chosen === true ? 'basic' : chosen; // 예전 저장의 true 는 기본
  }

  /* 침공 위험: 이웃한 한 세력이 모을 수 있는 병력(주력 85% + 다른 성 70%)이 성의 방어력(병사×성벽 보정)의
     RULES.warn 배 이상이면 {force, from} 을, 아니면 null 을 돌려준다. 장수가 없는 성은 쳐들어오지 못한다 */
  function threat(s, cityId) {
    const c = city_(s, cityId);
    let worst = null;
    for (const f of Object.keys(FACTIONS).filter(f => f !== c.owner)) {
      const hosts = neighbors(s, cityId).filter(n => n.owner === f && officersIn(s, n.id, f).length)
        .sort((a, b) => b.troops - a.troops);
      if (!hosts.length) continue;
      const force = Math.floor(hosts[0].troops * 0.85) + hosts.slice(1).filter(h => h.troops * 0.7 >= 500).reduce((n, h) => n + Math.floor(h.troops * 0.7), 0);
      if (force >= c.troops * (1 + c.wall / 120) * RULES.warn && (!worst || force > worst.force)) worst = { force, from: hosts[0].name };
    }
    return worst;
  }

  /* 내정 방침: 이번에 할 일 하나를 고른다 */
  const POLICIES = {
    basic: { name: '기본', hint: '징병 → 훈련 → 개간 → 상업', pick: c =>
      (c.gold >= 100 && c.troops < 9000 && c.food > c.troops ? 'recruit'
        : c.training < 80 ? 'train' : c.farm < 100 ? 'farm' : 'trade') },
    // 성벽부터 지으면 징병이 밀려 첫 달에 더 약해지므로, 성벽은 징병하고 남는 돈으로 짓는다
    defend: { name: '방어', hint: '징병 → 훈련 80까지 → 남는 돈으로 성벽', pick: c =>
      (c.gold >= 100 && c.troops < 9000 && c.food > c.troops ? 'recruit'
        : c.training < 80 ? 'train'
        : c.gold >= 50 && c.wall < 100 ? 'wall'
        : c.farm < 100 ? 'farm' : 'trade') },
    grow: { name: '성장', hint: '병사 1500 유지 → 개간·상업 → 훈련 → 징병', pick: c => {
      const can = c.gold >= 100 && c.troops < 9000 && c.food > c.troops;
      if (can && c.troops < 1500) return 'recruit';
      if (c.gold >= 50 && Math.min(c.farm, c.trade) < 100) return c.farm <= c.trade ? 'farm' : 'trade';
      return c.training < 80 ? 'train' : can ? 'recruit' : 'train';
    } },
  };

  /* 성에 남은 장수에게 내정을 맡긴다 (AI 와 「내정 위임」이 함께 쓴다). 한 일의 목록을 돌려준다 */
  function domesticWork(s, f, c, policy) {
    const done = [];
    for (const o of officersIn(s, c.id, f).filter(o => !o.acted)) {
      const free = officersIn(s, c.id, null).length;
      const type = free && rand(s) < 0.5 ? 'search' : (POLICIES[policy] || POLICIES.basic).pick(c);
      let r = command(s, o.id, type);
      if (!r.ok) r = command(s, o.id, 'train');
      if (r.ok) done.push(r.msg);
    }
    return done;
  }

  function endMonth(s) {
    for (const r of s.returning || []) { // 원군 귀환. 돌아갈 성을 잃었으면 다른 아군 성으로
      const home = city_(s, r.city);
      const c = home.owner === r.faction ? home
        : neighbors(s, r.city).find(n => n.owner === r.faction) || s.cities.find(n => n.owner === r.faction);
      if (c) c.troops += r.troops;
    }
    s.returning = [];
    economy(s);
    s.turn++;
    s.officers.forEach(o => (o.acted = o.away = false));
  }

  const cityTasks = (s, f) => s.cities.filter(c => c.owner === f).map(c => ({ f, id: c.id, fought: false }));

  /* 대기열을 처리한다. 플레이어가 공격받으면 멈춘다. */
  function runQueue(s) {
    while (s.queue.length && !s.winner) {
      const task = s.queue[0], c = city_(s, task.id);
      if (c.owner !== task.f) { s.queue.shift(); continue; }
      if (!task.fought) {
        task.fought = true;
        if (aiAttack(s, task.f, c)) {
          if (s.battle.side === 'def') return { ok: true, msg: `적군이 ${city_(s, s.battle.to).name}에 쳐들어왔습니다! 방어를 지휘하세요.` };
          while (s.battle) fight(s);
        }
        continue;
      }
      s.queue.shift();
      aiDomestic(s, task.f, c);
    }
    s.queue = [];
    if (s.winner) return { ok: true, msg: '' };
    endMonth(s);
    checkWinner(s);
    return { ok: true, msg: `${date(s)}이 되었습니다.` };
  }

  /* AI 한 세력의 한 달을 통째로 자동 진행 (검사·자동 대전용) */
  function aiTurn(s, f) {
    for (const c of s.cities.filter(c => c.owner === f)) {
      if (s.winner) return;
      if (c.owner !== f) continue;
      if (aiAttack(s, f, c)) while (s.battle) fight(s);
      aiDomestic(s, f, c);
    }
  }

  function economy(s) {
    const harvest = s.turn % 12 === 8;
    for (const c of s.cities) {
      if (!c.owner) continue;
      c.gold += c.trade * 3;
      c.food += c.farm * 8 + (harvest ? c.farm * 40 : 0);
      const eat = Math.ceil(c.troops / 8);
      if (c.food >= eat) c.food -= eat;
      else {
        c.food = 0;
        c.troops = Math.floor(c.troops * 0.85);
        if (c.owner === s.player) say(s, `${c.name}: 군량이 떨어져 병사가 달아납니다!`);
      }
    }
  }

  /* 내정 위임 켜기·끄기. 위임한 성은 다음 달로 넘길 때 쉬는 장수가 내정을 본다 (출진·이동은 하지 않는다) */
  function delegate(s, cityId, policy) {
    const c = city_(s, cityId);
    if (!c || c.owner !== s.player) return fail('내 성만 위임할 수 있습니다.');
    s.delegated = s.delegated || {};
    if (!policy) { delete s.delegated[cityId]; return { ok: true, msg: `${c.name}: 내정 위임을 풀었습니다.` }; }
    if (!POLICIES[policy]) return fail('알 수 없는 방침입니다.');
    s.delegated[cityId] = policy;
    return { ok: true, msg: `${c.name}: 「${POLICIES[policy].name}」 방침으로 위임했습니다. 다음 달로 넘길 때 쉬는 장수가 일합니다.` };
  }

  function endTurn(s) {
    if (s.winner || s.battle) return fail('지금은 다음 달로 갈 수 없습니다.');
    for (const c of s.cities.filter(c => c.owner === s.player && (s.delegated || {})[c.id])) {
      const policy = activePolicy(s, c.id), switched = policy === 'defend' && s.delegated[c.id] !== 'defend';
      const done = domesticWork(s, s.player, c, policy);
      if (done.length) say(s, `[위임${switched ? ' · 경고로 방어' : ''}] ${done.join(' · ')}`);
    }
    const foes = Object.keys(FACTIONS).filter(f => f !== s.player);
    s.officers.filter(o => foes.includes(o.faction)).forEach(o => (o.acted = !!o.away));
    if (s.turn % 2) foes.reverse(); // 선공이 한 세력에 고정되지 않게
    s.queue = foes.flatMap(f => cityTasks(s, f));
    return runQueue(s);
  }

  /* 공격 기회: 장수가 있는 내 성에서 병력 85%를 보내면 이웃 성 방어력(병사×성벽 보정)의 RULES.chance 배를 넘고
     군량도 되는 경우. [{from, to}] 를 돌려준다 */
  function chances(s) {
    return s.cities.filter(c => c.owner === s.player && officersIn(s, c.id, s.player).length).flatMap(c => {
      const send = Math.floor(c.troops * 0.85);
      return neighbors(s, c.id)
        .filter(t => t.owner !== s.player && c.food >= send && send > t.troops * (1 + t.wall / 120) * RULES.chance)
        .map(t => ({ from: c.id, to: t.id }));
    });
  }

  /* 「바로 출진」: 남은 장수 중 무력이 높은 3명까지가 병력 85%(기회 판정과 같은 값)를 이끌고 친다. 합동 공격은 하지 않는다 */
  function quickForce(s, fromId) {
    const officers = officersIn(s, fromId, s.player).filter(o => !o.acted).sort((a, b) => b.war - a.war).slice(0, 3);
    const troops = Math.floor(city_(s, fromId).troops * 0.85);
    return { officers, troops, left: city_(s, fromId).troops - troops };
  }
  function quickAttack(s, fromId, toId) {
    if (city_(s, fromId).owner !== s.player) return fail('내 성에서만 출진할 수 있습니다.');
    const { officers, troops } = quickForce(s, fromId);
    if (!officers.length) return fail('출진할 장수가 없습니다.');
    return attack(s, officers.map(o => o.id), toId, troops);
  }

  /* 「넘기기」: 내가 지휘할 전투, 새 침공 경고, 새 공격 기회, 승패가 생길 때까지 달을 넘긴다 (최대 max 개월).
     위임하지 않은 성의 장수는 그동안 쉰다 */
  function skip(s, max = 12) {
    const warned = () => s.cities.filter(c => c.owner === s.player && threat(s, c.id)).map(c => c.id);
    const from = s.turn;
    let before = warned(), targets = chances(s).map(x => x.to);
    const stop = (why, offers = []) => ({ ok: true, msg: `${s.turn - from}개월 넘김 — ${why}`, months: s.turn - from, offers });
    for (let i = 0; i < max; i++) {
      const r = endTurn(s);
      if (!r.ok) return r;
      if (s.battle) return stop(r.msg);
      if (s.winner) return stop('승패가 결정되었습니다.');
      const now = warned(), fresh = now.filter(id => !before.includes(id));
      const open = chances(s), offers = open.filter(x => !targets.includes(x.to));
      const why = [];
      if (fresh.length) why.push(`새 침공 경고: ${fresh.map(id => city_(s, id).name).join(', ')}`);
      if (offers.length) why.push(`새 공격 기회: ${offers.map(x => `${city_(s, x.from).name} → ${city_(s, x.to).name}`).join(', ')}`);
      if (why.length) return stop(why.join(' / '), offers);
      before = now;
      targets = open.map(x => x.to);
    }
    return stop('별일이 없었습니다.');
  }

  /* 화면용: 전투 한 걸음 뒤, 방어전이 끝났으면 남은 턴을 이어서 진행 */
  function play(s, action) {
    const r = fight(s, action);
    if (r.over && s.queue.length) {
      const next = runQueue(s);
      return { ...r, msg: `${r.msg} ${next.msg}`.trim() };
    }
    return r;
  }

  return { STYLES, FACTIONS, ROADS, TACTICS, TERRAINS, RULES, newGame, command, move, attack, fight, play, autoAction, bluffChance, threat, activePolicy, delegate, POLICIES, collapseAt, aidCities, aidOfficer, callAid, endTurn, skip, chances, quickForce, quickAttack, aiTurn, peekChance, champion, endMonth,
    neighbors, officersIn, allyCities, factionInfo, date, city: city_ };
});
