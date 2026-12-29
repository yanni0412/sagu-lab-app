#!/usr/bin/env python3
"""formulas.py 를 압축 해제한 원본 함수와 무작위 입력으로 대조.

사용법: python3 verify.py main_unpacked.bin      (필요: pip install unicorn)
게임 안의 하위 함수(능력치 읽기 등)는 입력값을 돌려주는 대역으로 바꾼다.
"""
import random
import struct
import sys

from unicorn import Uc, UC_ARCH_X86, UC_MODE_16, UC_HOOK_CODE
from unicorn import x86_const as x86

import formulas as F

LOAD, DGROUP, STACK, OBJ = 0x1000, 0x4EA10, 0x8000, 0x7000
DS = LOAD + DGROUP // 16
AX, BX, CX, DX, SP, BP = (getattr(x86, f'UC_X86_REG_{r}') for r in ('AX', 'BX', 'CX', 'DX', 'SP', 'BP'))
SEGMENTS = [0x0000, 0xFFC0, 0x1FCC0, 0x2EDA0, 0x3DBA0]


class Game:
    def __init__(self, image):
        self.uc = Uc(UC_ARCH_X86, UC_MODE_16)
        self.uc.mem_map(0, 0x110000)
        self.uc.mem_write(LOAD * 16, image)
        self.stubs = {}
        self.uc.hook_add(UC_HOOK_CODE, self._hook)

    def _hook(self, uc, address, size, _):
        stub = self.stubs.get(address - LOAD * 16)
        if not stub:
            return
        result = stub(uc.reg_read(AX), uc.reg_read(DX) & 0xFF)
        if result is not None:
            uc.reg_write(AX, result & 0xFFFF)
        # 대역 함수에서 원거리 복귀
        ss, sp = uc.reg_read(x86.UC_X86_REG_SS), uc.reg_read(SP)
        ip, cs = struct.unpack('<2H', uc.mem_read(ss * 16 + sp, 4))
        uc.reg_write(SP, sp + 4)
        uc.reg_write(x86.UC_X86_REG_CS, cs)
        uc.reg_write(x86.UC_X86_REG_IP, ip)

    def word(self, offset, value=None):
        """데이터 영역의 2바이트 읽기/쓰기."""
        at = DS * 16 + offset
        if value is None:
            return struct.unpack('<H', self.uc.mem_read(at, 2))[0]
        self.uc.mem_write(at, struct.pack('<H', value))

    def byte(self, offset, value=None):
        if value is None:
            return self.uc.mem_read(DS * 16 + offset, 1)[0]
        self.uc.mem_write(DS * 16 + offset, bytes([value]))

    def call(self, func, ax=0, dx=0, bx=0, stack=()):
        base = max(s for s in SEGMENTS if s <= func)
        cs = LOAD + base // 16
        for reg, value in ((x86.UC_X86_REG_CS, cs), (x86.UC_X86_REG_DS, DS), (x86.UC_X86_REG_ES, DS),
                           (x86.UC_X86_REG_SS, DS), (SP, 0xFF00), (BP, 0xFF80), (AX, ax), (DX, dx), (BX, bx)):
            self.uc.reg_write(reg, value)
        stop = 0xFFF0                               # 가짜 복귀 주소
        frame = (stop, cs, *stack)
        self.uc.mem_write(DS * 16 + 0xFF00, struct.pack(f'<{len(frame)}H', *frame))
        self.uc.emu_start(cs * 16 + func - base, cs * 16 + stop, count=200_000)
        return self.uc.reg_read(AX)


def check(name, count, run):
    for i in range(count):
        got, want = run()
        assert got == want, f'{name} #{i}: 원본 {got} != 복원 {want}'
    print(f'OK  {name}: {count}건 일치')


def main(path):
    g = Game(open(path, 'rb').read())
    r = random.Random(1)
    n = r.randrange

    def t_sqrt():
        v = n(65536)
        return g.call(0x804C, ax=v), F.isqrt(v)
    check('제곱근', 500, t_sqrt)

    def t_ratio():
        a, b = n(600), n(600)
        return g.call(0x6298, ax=a, dx=b) & 0xFF, F.ratio(a, b)
    check('비율', 500, t_ratio)

    def t_rand():
        seed = n(2 ** 32)
        g.word(0x2052, seed & 0xFFFF)
        g.word(0x2054, seed >> 16)
        got = g.call(0x64A9)
        return got, F.next_random(seed)[1]
    check('난수', 500, t_rand)

    def t_affinity():
        a, b = n(150), n(150)
        return g.call(0xA629, ax=a, dx=b) & 0xFF, F.affinity_distance(a, b)
    check('상성 거리', 500, t_affinity)

    def t_reward():
        charm, loyalty, amount, roll = n(1, 101), r.choice([100, n(100)]), n(0, 500), n(2)
        g.stubs = {0x3330E: lambda a, d: loyalty, 0xA357: lambda a, d: charm, 0x871E: lambda a, d: roll}
        g.word(0x13D4, OBJ)
        return g.call(0x1DD9A, ax=1, dx=amount) & 0xFF, F.reward_loyalty(charm, loyalty, amount, roll) & 0xFF
    check('포상 충성', 500, t_reward)

    def t_city():
        a, b, spend, base, level, cur = n(1, 101), n(1, 101), n(1, 10000), n(100, 60000), n(0, 3), n(0, 101)
        g.stubs = {0xA357: lambda who, d: a if who == 1 else b}
        g.word(0x13D4, OBJ)
        g.word(OBJ + 2, 2)
        g.word(OBJ + 0x12, base)
        g.byte(OBJ + 0x2B, cur)
        g.byte(0x13EF, level)
        return g.call(0x1DD26, ax=1, dx=spend) & 0xFF, F.city_value_gain(a, b, spend, base, level, cur) & 0xFF
    check('도시 값 증가', 500, t_city)

    def t_recruit():
        c1, c2 = n(1, 101), n(1, 101)
        loyalty, integrity, level = r.choice([100, 96, n(101)]), n(101), n(0, 3)
        now, new = n(76), n(76)
        g.stubs = {0x3330E: lambda a, d: loyalty, 0x332A2: lambda a, d: integrity,
                   0x7858: lambda a, d: 0, 0x7934: lambda a, d: 0, 0x333E6: lambda a, d: 0,
                   0xA357: lambda who, d: c1 if who == 1 else c2, 0x76FC: lambda a, d: OBJ,
                   0xA64E: lambda a, d: new if d == 1 else now}
        g.word(0x13D0, 1)
        g.word(OBJ, 9)
        g.byte(0x13EF, level)
        return (g.call(0x1F4FE, ax=3, dx=2, bx=OBJ) & 0xFF,
                F.recruit_score(c1, c2, now, new, loyalty, integrity, level))
    check('등용 점수', 1000, t_recruit)

    def t_values():
        a, b = n(1, 130), n(1, 130)
        seg = 0x2EDA0
        g.stubs = {seg + 0x7DB6: lambda x, d: 0, seg + 0x7FF9: lambda x, d: 100,
                   seg + 0x7EB2: lambda x, d: a if x == 1 else b}
        ua, ub = OBJ, OBJ + 16
        g.word(0xC2DC, ua)
        g.word(0xC2DE, ub)
        g.call(0x3F200, ax=1, dx=2)
        return (g.word(ub + 6), g.word(ua + 6)), F.duel_values(a, b)   # ax 쪽 장수가 0xC2DE
    check('일기토 값 보정', 500, t_values)

    def t_power():
        value, hp, high, low, rounds = n(20, 110), n(1, 233), n(16), n(16), n(0, 10)
        seg = 0x2EDA0
        g.stubs = {seg + 0x486D: lambda x, d: high, seg + 0x48A0: lambda x, d: low}
        g.word(OBJ + 6, value)
        g.word(OBJ + 8, min(value, 100))
        g.byte(OBJ + 0xD, hp)
        g.byte(0xC2E1, rounds)
        g.call(0x3E801, ax=0xFE00, dx=0xFE02, bx=OBJ)
        return (g.word(0xFE00), g.word(0xFE02)), F.duel_power(value, hp, low, high, rounds)
    check('일기토 공격·방어', 1000, t_power)

    def t_develop():
        total, amount, count, level = n(1, 600), n(1, 1000), n(1, 6), n(1, 6)
        code, pop, flag = r.choice([0, 6, 0xFF]), n(1, 32768), n(2)
        bonus = {0: 20, 6: 0, 0xFF: -20}[code]
        g.stubs = {0xA674: lambda x, d: code, 0x1E2A4: lambda x, d: total}
        g.word(0x13D4, OBJ)
        g.word(OBJ + 0x12, pop)
        got = g.call(0x29C68, ax=count, dx=amount, bx=level, stack=(flag,))
        return got, F.develop_base(total, amount, count, level, bonus, pop if flag else None)
    check('개발 공통 값', 1000, t_develop)

    def t_conscript():
        city = {'loyalty': n(101), 'gold': n(65536), 'food': n(3000001), 'population': n(65536)}
        count, gold_each, food_each = n(1, 5000), n(10), n(10)
        g.stubs = {}
        g.word(0x13D4, OBJ)
        g.byte(OBJ + 0x2B, city['loyalty'])
        g.word(OBJ + 0x14, city['gold'])
        g.word(OBJ + 0x16, city['food'] & 0xFFFF)
        g.word(OBJ + 0x18, city['food'] >> 16)
        g.word(OBJ + 0x12, city['population'])
        g.call(0x1E131, ax=count, dx=gold_each, bx=food_each)
        got = {'loyalty': g.byte(OBJ + 0x2B), 'gold': g.word(OBJ + 0x14),
               'food': g.word(OBJ + 0x16) | g.word(OBJ + 0x18) << 16, 'population': g.word(OBJ + 0x12)}
        # 곱셈은 16비트
        want = F.conscription_cost(city, count, gold_each, food_each)
        return got, want
    check('징병 차감', 1000, t_conscript)

    def t_grant():
        charm, amount, dist = n(1, 101), n(0, 256), n(76)
        g.stubs = {0xA357: lambda x, d: charm, 0xA64E: lambda x, d: dist}
        g.word(0x13D4, OBJ)
        g.word(0x13D0, 1)
        return g.call(0x1E2D2, ax=2, dx=0, bx=amount), F.grant_loyalty(charm, amount, dist)
    check('지급 충성', 1000, t_grant)

    LIST, VALUE = 0xC940, 0x7000

    def officer_list(ids):
        for i, v in enumerate([*ids, 0xFFFF]):
            g.word(LIST + 2 * i, v)

    def table_stubs(rows, fields):
        """장수 레코드 읽기(주소 -> 칸)와 쓰기(주소 -> 칸)를 파이썬 표로 바꾼다."""
        stubs = {}
        for getter, setter, key in fields:
            stubs[getter] = lambda x, d, k=key: rows[x][k]
            if setter:
                stubs[setter] = lambda x, d, k=key: rows[x].__setitem__(k, d)
        return stubs

    def t_training_value():
        rows = {i: {'soldiers': r.choice([0, n(1, 20001)]), 'power': n(1, 101)} for i in range(n(1, 6))}
        officer_list(rows)
        g.stubs = table_stubs(rows, [(0x3340F, None, 'soldiers')])
        g.stubs[0xA357] = lambda x, d: rows[x]['power']
        g.byte(VALUE, 2)
        got = g.call(0x1FC88, bx=VALUE)
        return got, F.training_value([o['power'] for o in rows.values()], [o['soldiers'] for o in rows.values()])
    check('훈련 진행값', 1000, t_training_value)

    def t_training_month():
        rows = {i: {'soldiers': r.choice([0, n(1, 20001)]), 'training': n(101), 'morale': n(101)}
                for i in range(n(1, 6))}
        value, month = n(0, 60), n(1, 7)
        want = {i: F.train_month(value, month, o) for i, o in rows.items()}
        officer_list(rows)
        g.stubs = table_stubs(rows, [(0x3340F, None, 'soldiers'), (0x33433, 0x33440, 'training'),
                                     (0x33729, 0x33736, 'morale')])
        g.word(0x13D4, OBJ)
        g.word(VALUE, value)
        g.call(0x1A5E5, ax=month, bx=VALUE)
        return rows, want
    check('훈련 월 반영', 1000, t_training_month)

    def t_develop_month():
        job, value, month = r.choice([3, 4, 5, 6]), r.choice([0, n(1, 30), n(1, 300)]), n(1, 7)
        city = {'land': n(101), 'farm': n(101), 'water': n(101), 'flood': n(101), 'commerce': n(10000)}
        g.stubs = {}
        g.word(0x13D4, OBJ)
        g.byte(OBJ + 0x21, 0)
        for off, key in enumerate(('land', 'farm', 'water', 'flood'), 0x24):
            g.byte(OBJ + off, city[key])
        g.word(OBJ + 0x28, city['commerce'])
        g.call(0x1A6EA, ax=value, dx=month, bx=1 << job)
        got = {key: g.byte(OBJ + off) for off, key in enumerate(('land', 'farm', 'water', 'flood'), 0x24)}
        got['commerce'] = g.word(OBJ + 0x28)
        return got, F.develop_month(job, value, month, city)
    check('개발 월 반영', 3000, t_develop_month)

    def t_develop_order():
        job = r.choice([3, 4, 5])
        total, amount, months, level = n(1, 600), n(1, 1000), n(1, 7), n(1, 6)
        land = n(101)
        sent = {}
        g.stubs = {0xA674: lambda x, d: 6, 0x1E2A4: lambda x, d: total,
                   0x29D13: lambda x, d: sent.update(value=g.uc.reg_read(BX))}
        g.word(0x13D4, OBJ)
        g.byte(OBJ + 0x24, land)
        g.call({3: 0x29DA6, 4: 0x29DD2, 5: 0x29E24}[job], ax=months, dx=amount, bx=level)
        base = F.develop_base(total, amount, months, level, 0)
        return sent['value'], F.develop_order(job, base, land)
    check('개발 진행값', 1500, t_develop_order)

    ATT, DEF = 1, 2

    def battle(units, rolls, ship_battle):
        """전장 함수가 읽는 부대 정보를 파이썬 표로 바꾼다. 난수는 rolls 를 순서대로 준다."""
        feed = iter(rolls)
        g.stubs = {0x64DB: lambda x, d: next(feed)}
        for addr, key in ((0x3340F, 'soldiers'), (0x36C52, 'war'), (0x36C9A, 'field'), (0x33433, 'training'),
                          (0x33729, 'morale'), (0x36D80, 'weakened'), (0x36E6A, 'terrain'), (0x33874, 'ship'),
                          (0x36DBB, 'doubled')):
            g.stubs[addr] = lambda x, d, k=key: units[x][k]
        g.stubs[0x3341C] = lambda x, d: units[x].__setitem__('soldiers', g.uc.reg_read(DX))
        for addr in (0x33440, 0x33736, 0x33842, 0x33887, 0x39E96, 0x36D48):
            g.stubs[addr] = lambda x, d: None
        g.word(0xBEF4, int(ship_battle))

    def unit():
        return {'soldiers': n(1, 20001), 'war': n(1, 116), 'field': n(1, 101), 'training': n(101),
                'morale': n(101), 'weakened': n(2), 'terrain': n(14), 'ship': n(1, 4), 'doubled': n(2)}

    def power(u):
        return F.battle_power(u['war'], u['field'], u['training'], u['morale'], u['soldiers'])

    def mods(u, ship_battle):
        if ship_battle:
            return {'weakened': u['weakened'], 'ship': u['ship']}
        return {'weakened': u['weakened'], 'terrain': u['terrain'], 'doubled': u['doubled']}

    def t_power():
        u = unit()
        battle({ATT: u}, [], False)
        return g.call(0x4041D, ax=ATT), power(u)
    check('부대 전투력', 2000, t_power)

    def t_field():
        u, ship, p = unit(), bool(n(2)), n(1, 8000)
        battle({ATT: u}, [], ship)
        return g.call(0x40483, ax=ATT, dx=p, bx=1), F.field_power(p, **mods(u, ship))
    check('지형·함선 보정', 2000, t_field)

    def t_attack():
        mode, ship = r.choice([1, 3, 4]), bool(n(2))
        units = {ATT: unit(), DEF: unit()}
        a, d = units[ATT], units[DEF]
        rolls = [n(50), n(41), n(10), n(15), n(50), n(41)]
        sa, sd = a['soldiers'], d['soldiers']
        al, dl = F.attack(sa, sd, F.field_power(power(a), **mods(a, ship)),
                          F.field_power(power(d), **mods(d, ship)), mode, rolls)
        battle(units, rolls, ship)
        g.call(0x40534, ax=ATT, dx=DEF, bx=mode)
        return (a['soldiers'], d['soldiers']), (max(0, sa - al), max(0, sd - dl))
    check('일반·특수 공격 손실', 3000, t_attack)

    def t_joint():
        ship = bool(n(2))
        units = {ATT: unit(), DEF: unit()}
        a, d = units[ATT], units[DEF]
        sa, sd = a['soldiers'], d['soldiers']
        total = sa + n(0, 60001)
        rolls = [n(10), n(50), n(41), n(15), n(50), n(41)]
        al, dl = F.joint_attack(sa, sd, total, power(a), power(d), rolls, mods(a, ship), mods(d, ship))
        battle(units, rolls, ship)
        g.call(0x4084D, ax=ATT, dx=DEF, bx=2, stack=(total & 0xFFFF, total >> 16))
        return (a['soldiers'], d['soldiers']), (max(0, sa - al), max(0, sd - dl))
    check('합동 공격 손실', 3000, t_joint)

    def t_wall():
        u, city, gate, roll, hp = unit(), n(12), n(4), n(4), n(101)
        battle({ATT: u}, [], False)
        g.stubs[0x871E] = lambda x, d: roll
        g.byte(0xB7B2, city)
        g.byte(0xC98F + gate, hp)
        g.call(0x40670, ax=ATT, dx=gate)
        return g.byte(0xC98F + gate), max(0, hp - F.wall_damage(power(u), g.byte(0xB76A + city), roll))
    check('성벽 피해', 1000, t_wall)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
