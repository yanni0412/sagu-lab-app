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
  const ROADS = ['ab', 'ac', 'bd', 'cg', 'ch', 'de', 'dg', 'df', 'ef', 'fg', 'fj', 'gi', 'hi', 'ij'];

  // [이름, 무력, 지력, 정치, 매력, 시작 도시(없으면 재야)]
  const OFFICER_DATA = [
    ['백서린', 72, 80, 75, 92, 'a'], ['우강철', 93, 40, 30, 55, 'a'], ['민글샘', 25, 90, 88, 60, 'a'],
    ['해도윤', 68, 85, 82, 78, 'e'], ['곽파랑', 88, 62, 45, 60, 'e'], ['소금아', 35, 82, 93, 72, 'e'],
    ['적하람', 90, 70, 55, 85, 'i'], ['마루한', 85, 55, 40, 50, 'i'], ['연초롱', 30, 94, 80, 70, 'i'],
    ['길바위', 80, 35, 30, 40, null], ['서이슬', 40, 86, 70, 75, null], ['도깨비손', 95, 25, 15, 30, null],
    ['윤셈', 20, 70, 95, 65, null], ['차돌매', 76, 66, 50, 58, null], ['나루지기', 55, 60, 68, 80, null],
  ];

  const TACTICS = {
    charge: { name: '돌격', beats: 'fire' },
    fire:   { name: '화계', beats: 'hold' },
    hold:   { name: '견수', beats: 'charge' },
  };

  function rand(s) { // 저장 가능한 난수 (mulberry32)
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function newGame(player, seed) {
    const s = { seed: seed | 0, turn: 0, player: player || 'sol', log: [], battle: null, winner: null };
    s.cities = CITY_DATA.map(([id, name, x, y, owner]) => ({
      id, name, x, y, owner,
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
      return { id: i, name, war, int, pol, cha, city, faction, acted: false };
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

  /* 출진: 전투를 만든다. 이후 fight() 로 한 합씩 진행 */
  function attack(s, officerIds, targetId, troops) {
    if (s.winner || s.battle) return fail('지금은 출진할 수 없습니다.');
    const ids = [...new Set(officerIds)];
    const off = ids.map(i => s.officers[i]);
    if (!off.length || off.length > 3 || off.some(o => !o || !o.faction || o.acted)) return fail('출진할 장수를 1~3명 고르세요.');
    const from = city_(s, off[0].city);
    if (off.some(o => o.city !== from.id || o.faction !== from.owner)) return fail('같은 성의 장수만 함께 갈 수 있습니다.');
    const to = neighbors(s, from.id).find(c => c.id === targetId);
    if (!to || to.owner === from.owner) return fail('이웃한 적 성만 칠 수 있습니다.');
    troops = Math.min(Math.floor(troops) || 0, from.troops);
    if (troops < 100) return fail('병사가 100명 이상 필요합니다.');
    const supply = troops; // 원정 군량
    if (from.food < supply) return fail(`군량 ${supply}이 필요합니다.`);
    from.troops -= troops;
    from.food -= supply;
    off.forEach(o => (o.acted = true));
    s.battle = {
      from: from.id, to: to.id, attacker: from.owner, defender: to.owner, officers: ids,
      atk: troops, atkTraining: from.training, def: to.troops, round: 0, report: [],
    };
    say(s, `${factionInfo(from.owner).name}군이 ${to.name}(으)로 진격!`);
    return { ok: true, msg: '전투 시작' };
  }

  function power(officers, troops, training, tactic) {
    const best = k => officers.reduce((m, o) => Math.max(m, o[k]), 20);
    const skill = tactic === 'fire' ? best('int') : tactic === 'hold' ? (best('int') + best('war')) / 2 : best('war');
    return troops * (0.5 + training / 200) * (0.6 + skill / 125);
  }

  /* 한 합. retreat 또는 전술 key. 결과가 나면 s.battle 은 null */
  function fight(s, tactic, defTactic) {
    const b = s.battle;
    if (!b) return fail('전투가 없습니다.');
    if (tactic === 'retreat') return endBattle(s, false, '후퇴');
    if (!TACTICS[tactic]) return fail('알 수 없는 전술입니다.');
    const keys = Object.keys(TACTICS);
    defTactic = defTactic || keys[Math.floor(rand(s) * 3)];
    const to = city_(s, b.to);
    const atkOff = b.officers.map(i => s.officers[i]);
    const defOff = officersIn(s, b.to, b.defender);
    const edge = (x, y) => (TACTICS[x].beats === y ? 1.5 : 1);
    const luck = () => 0.85 + rand(s) * 0.3;
    const atkHit = power(atkOff, b.atk, b.atkTraining, tactic) * edge(tactic, defTactic) * luck() * 0.22 / (1 + to.wall / 120);
    const defHit = power(defOff, b.def, to.training, defTactic) * edge(defTactic, tactic) * luck() * 0.22;
    const lossDef = Math.min(b.def, Math.round(atkHit));
    const lossAtk = Math.min(b.atk, Math.round(defHit));
    b.def -= lossDef;
    b.atk -= lossAtk;
    to.troops = b.def;
    b.round++;
    b.report.unshift(`${b.round}합: 아군 ${TACTICS[tactic].name} vs 수비 ${TACTICS[defTactic].name} — 아군 -${lossAtk}, 수비 -${lossDef}`);
    if (b.def < 50) return endBattle(s, true, '성 함락');
    if (b.atk < 50) return endBattle(s, false, '전멸');
    if (b.round >= 6) return endBattle(s, false, '6합 안에 함락 실패');
    return { ok: true, msg: b.report[0] };
  }

  function endBattle(s, won, why) {
    const b = s.battle;
    const to = city_(s, b.to), from = city_(s, b.from);
    s.battle = null;
    if (!won) {
      from.troops += b.atk;
      say(s, `${to.name} 공격 실패 (${why}).`);
      return { ok: true, msg: `공격 실패: ${why}`, over: true, won: false };
    }
    for (const o of officersIn(s, to.id, b.defender)) {
      if (!b.defender) continue;
      const refuge = neighbors(s, to.id).find(c => c.owner === b.defender);
      if (refuge) o.city = refuge.id;
      else o.faction = null; // 갈 곳이 없으면 재야
    }
    to.owner = b.attacker;
    to.troops = b.atk;
    to.training = b.atkTraining;
    to.wall = Math.max(10, to.wall - 10);
    b.officers.forEach(i => (s.officers[i].city = to.id));
    say(s, `${factionInfo(b.attacker).name}군이 ${to.name} 점령!`);
    checkWinner(s);
    return { ok: true, msg: `${to.name} 점령!`, over: true, won: true };
  }

  function checkWinner(s) {
    if (!s.cities.some(c => c.owner === s.player)) s.winner = 'lose';
    else if (s.cities.every(c => c.owner === s.player)) s.winner = 'win';
  }

  /* AI 한 세력의 한 달 */
  function aiTurn(s, f) {
    const mine = s.cities.filter(c => c.owner === f);
    for (const c of mine) {
      if (s.winner) return;
      const ready = () => officersIn(s, c.id, f).filter(o => !o.acted);
      const targets = neighbors(s, c.id).filter(n => n.owner !== f);
      if (targets.length) {
        const t = targets.sort((a, b) => a.troops * (1 + a.wall / 120) - b.troops * (1 + b.wall / 120))[0];
        const send = Math.floor(c.troops * 0.85);
        if (ready().length && send > t.troops * (1 + t.wall / 120) * (c.troops >= 7000 ? 0.75 : 1.35) && c.food >= send) {
          const r = attack(s, ready().sort((a, b) => b.war - a.war).slice(0, 2).map(o => o.id), t.id, send);
          while (r.ok && s.battle) fight(s, Object.keys(TACTICS)[Math.floor(rand(s) * 3)]);
        }
      } else {
        // 후방 병력과 장수는 전선 쪽으로
        const front = neighbors(s, c.id).find(n => neighbors(s, n.id).some(m => m.owner !== f));
        const o = ready()[0];
        const next = front || neighbors(s, c.id).find(n => n.owner === f && officersIn(s, n.id, f).length === 0);
        if (next && o && (officersIn(s, c.id, f).length > 1 || !officersIn(s, next.id, f).length))
          move(s, o.id, next.id, c.troops - 400);
      }
      for (const o of ready()) {
        const free = officersIn(s, c.id, null).length;
        const type = free && rand(s) < 0.5 ? 'search'
          : c.gold >= 100 && c.troops < 9000 && c.food > c.troops ? 'recruit'
          : c.training < 80 ? 'train'
          : c.farm < 100 ? 'farm' : 'trade';
        if (!command(s, o.id, type).ok) command(s, o.id, 'train');
      }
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

  function endTurn(s) {
    if (s.winner || s.battle) return fail('지금은 다음 달로 갈 수 없습니다.');
    for (const f of Object.keys(FACTIONS)) {
      if (f === s.player) continue;
      s.officers.filter(o => o.faction === f).forEach(o => (o.acted = false));
      aiTurn(s, f);
    }
    economy(s);
    s.turn++;
    s.officers.forEach(o => (o.acted = false));
    checkWinner(s);
    return { ok: true, msg: `${date(s)}이 되었습니다.` };
  }

  return { FACTIONS, ROADS, TACTICS, newGame, command, move, attack, fight, endTurn, aiTurn,
    neighbors, officersIn, factionInfo, date, city: city_ };
});
