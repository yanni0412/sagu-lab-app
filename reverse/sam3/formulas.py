"""분석으로 복원한 계산식. verify.py 가 원본 함수와 대조한다. 나눗셈은 모두 버림."""

# 능력치 번호 (원본 함수 STAT(장수, 번호))
STAT_NAMES = ['지력', '무력', '매력', '정치', '육지', '수지']


def isqrt(n):
    if n == 0:
        return 0
    x = 1
    probe = n
    while x < probe:
        x, probe = x * 2, probe // 2
    while True:                      # 뉴턴법
        q = n // x
        if q >= x:
            return x
        x = (x + q) // 2


def isqrt16(n):
    """내정 계산에 쓰는 다른 제곱근. 원본 특성상 32768 이상이면 65535 가 된다."""
    return 65535 if n >= 32768 else isqrt(n)


def next_random(seed):
    """(새 시드, 반환값). random(n) = 반환값 % n, chance(p) = random(100) < p"""
    seed = (seed * 0x41C64E6D + 0x3039) & 0xFFFFFFFF
    return seed, (seed >> 16) & 0x7FFF


def ratio(a, b):
    """a 가 차지하는 비율(%), 1~99. 둘 다 0 이면 50."""
    return 50 if a == b == 0 else max(1, min(99, a * 100 // (a + b)))


def affinity_distance(a, b):
    """상성 거리. 0~149 를 원으로 본다."""
    d = abs(a - b)
    return 150 - d if d > 75 else d


def reward_loyalty(ruler_charm, loyalty, amount=0, roll=0):
    """포상으로 오르는 충성. roll = random(2)"""
    return 0 if loyalty == 100 else ruler_charm * (amount or 100) // 400 + roll


def city_value_gain(charm_a, charm_b, spend, divisor_base, level, current):
    """상한 100인 도시 값(+0x2B)의 증가량. 명령 이름과 인수의 의미는 추정."""
    if current >= 100:
        return 0
    divisor = (isqrt16(divisor_base) * (level + 6)) & 0xFFFF
    if divisor == 0:
        return 0xFFFF
    return (charm_a + charm_b) // 2 * isqrt16(spend) // divisor


def recruit_score(recruiter_charm, helper_charm, affinity_now, affinity_new,
                  loyalty, integrity, level):
    """등용 점수. 0 이면 실패. 점수를 난수와 비교하는 단계는 분석하지 않았다."""
    if loyalty == 100 or (loyalty > 95 and integrity > 80):
        return 0
    score = recruiter_charm + helper_charm // 4
    if affinity_new < affinity_now:
        score += (affinity_now - affinity_new) // 3
    return max(0, score - (5 * level + integrity // 2 + loyalty))


def duel_values(a, b):
    """두 장수의 일기토용 값: 차이는 유지하고 합을 (100 - 큰 값/3) * 2 로 맞춘다."""
    target = (100 - min(99, max(a, b)) // 3) * 2
    if a + b >= target:
        cut = (a + b - target) // 2
        return a - min(a, cut) + 1, b - min(b, cut) + 1
    add = (target - a - b) // 2
    return a + add, b + add


def duel_power(value, hp, nibble_low, nibble_high, rounds):
    """(공격, 방어). hp 는 0~232. 다칠수록 강해진다. nibble 은 장수 레코드 +9 의 상·하위 4비트."""
    hurt = 232 - hp
    attack = value + value * hurt * nibble_low // 10000
    d = 15 - nibble_high
    if rounds < 5 and d >= 10:          # 초반 5합에만 붙는 보너스
        attack += attack * (3 * d - 25) // 100
    defense = min(value, 100) + min(value, 100) * hurt * nibble_high // 10000
    return attack, defense


def duel_damage(attack, enemy_defense):
    return ratio(attack, enemy_defense) * 60 // 100


def develop_base(politics_sum, amount, count, level, event_bonus, population=None):
    """개발 4종의 공통 값(0x29C68). count 는 나누는 수(참여 장수 수로 추정).

    event_bonus 는 +20 / 0 / -20. population 을 주면 상업투자처럼 √인구/2 를 더한다.
    16비트 계산이라 큰 값은 넘쳐서 작아진다.
    """
    base = politics_sum // 2
    if population is not None:
        base += isqrt16(population) // 2 if population < 32768 else 0
    value = ((amount // count) * base + (level - 1) * event_bonus) & 0xFFFF
    return 0 if value >= 0x8000 else value


def conscription_cost(city, count, gold_each, food_each):
    """징병(0x1E131): 도시 값에서 차감. city = dict(loyalty, gold, food, population)"""
    return {'loyalty': max(0, city['loyalty'] - count // 50),
            'gold': (city['gold'] - count * gold_each) & 0xFFFF,
            'food': (city['food'] - count * food_each) & 0xFFFFFFFF,
            'population': (city['population'] - count) & 0xFFFF}


def grant_loyalty(charm, amount, affinity):
    """금품 지급으로 오르는 충성(0x1E2D2, 종류 0). 결과가 0 이면 원본은 -1 을 돌려준다."""
    near = 75 - affinity
    bonus = near // 15 if near >= 0 else -((-near) // 15)
    value = (isqrt((charm * (amount & 0xFF)) & 0xFFFF) // 12 + bonus) & 0xFF
    return value or 0xFFFF


# ---- 내정 작업: 명령 때 '월 진행값'을 정하고, 기간 동안 매달 반영한다 ----
JOB_NAMES = {1: '훈련', 3: '토지개발', 4: '경작', 5: '치수', 6: '상업투자'}


def training_value(powers, soldiers):
    """훈련 명령의 월 진행값(0x1FC88). powers=참여 장수 무력, soldiers=같은 순서의 병사 수."""
    total = sum(w if s else w // 5 for w, s in zip(powers, soldiers)) & 0xFFFF
    size = max(1, isqrt((sum(soldiers) // 100) & 0xFFFF) * 10 // 7)
    return total // size


def train_month(value, month, officer):
    """훈련 한 달(0x1A5E5). officer = dict(soldiers, training, morale). month 는 1부터."""
    o = dict(officer)
    gain = (value + max(month - 1, 0)) & 0xFF
    if o['soldiers']:                          # 훈련도가 100 이어도 사기는 오른다
        if o['morale'] < 70:
            o['morale'] = min(70, o['morale'] + gain // 2)
        o['training'] = min(100, o['training'] + gain)
    return o


def _monthly_gain(value, month, threshold, bonus):
    if month > 1 and value >= threshold:
        value = (value + (bonus & 0xFF)) & 0xFFFF
    return value & 0xFF


def develop_month(job, value, month, city):
    """개발 한 달(0x1A6EA). city = dict(land, farm, water, flood, commerce).

    land=+0x24, farm=+0x25, water=+0x26(이름 미확정), flood=+0x27, commerce=+0x28
    """
    c = dict(city)
    if not value:
        return c
    if job == 3:                                   # 토지개발: 땅이 늘면 경작·+0x26 비율은 묽어진다
        old = c['land']
        new = min(100, old + _monthly_gain(value, month, 1, int((month - 1) / 2) if month else 0))
        c['land'] = new
        if new:
            c['farm'] = (old * c['farm'] // new) & 0xFF
            c['water'] = (old * c['water'] // new) & 0xFF
    elif job == 4:                                 # 경작
        c['farm'] = min(100, c['farm'] + _monthly_gain(value, month, 3, month))
    elif job == 5:                                 # 치수
        c['flood'] = min(100, c['flood'] + _monthly_gain(value, month, 2, month))
        scaled = ((value * 2500) & 0xFFFF) // max(1, 18 * c['land'])
        c['water'] = min(100, c['water'] + min(100, _monthly_gain(scaled, month, 3, month)))
    elif job == 6:                                 # 상업투자: 원본은 기간 보너스를 버린다
        c['commerce'] = min(9999, c['commerce'] + value)
    return c


def develop_order(job, base, land):
    """공통 값(develop_base)에서 작업별 월 진행값을 만든다(0x29DA6~0x29E50). 상업투자 제외."""
    if job == 3:
        return base // 4500
    if job == 4:
        return min(255, base // max(1, 19 * land))
    if job == 5:
        return base // 2500
    raise ValueError(job)


# ---- 헥스 전장 ----
TERRAIN_FACTOR = (1, 10, 8, 4, 5, 8, 2, 7, 10, 2, 4, 4, 1, 5)   # DS:0xC502, 지형 번호 0~13
SHIP_FACTOR = (None, 6, 3, 2)          # DS:0xC510, 수전에서 함선 번호 1~3 (0번은 쓰지 않는 것으로 추정)


def battle_power(war, land_or_water, training, morale, soldiers):
    """부대 전투력(0x4041D). war=+0x25 계열(아이템 포함), land_or_water=육지 또는 수지."""
    base = war + land_or_water + (training + morale) * 3 // 2
    return base * isqrt(soldiers) // 7 + 1


def field_power(power, *, weakened=False, terrain=None, ship=None, doubled=False):
    """지형·함선·상태 보정(0x40483). 육전은 terrain, 수전은 ship 을 준다."""
    if weakened:
        power = power * 75 // 100
    if ship is not None:
        return power * SHIP_FACTOR[ship] // 3 + 1
    power = power * (TERRAIN_FACTOR[terrain] + 2) // 12
    return (power * 2 if doubled else power) + 1


def loss_part(unit, share, total, roll_add, roll_pct):
    """기본 손실(0x404FB). roll_add=random(50), roll_pct=random(41)"""
    return (unit * (roll_pct + 80) // 100) * share // total + roll_add + 1


def attack(att_soldiers, def_soldiers, att_power, def_power, mode, rolls):
    """일반 공격(mode 1)과 반격 없는 특수 공격(3: 3배, 4: 2배). (0x40534)

    att_power, def_power 는 field_power 를 거친 값. rolls 는 난수 결과를 순서대로 준다:
    random(50), random(41), random(10), [mode<=2: random(15), random(50), random(41)]
    반환: (공격측 손실, 방어측 손실)
    """
    roll = iter(rolls).__next__
    r = ratio(def_power, att_power)                   # 방어측 몫 1~99
    mine, theirs = (100 - r) ** 2, r ** 2
    total = mine + theirs
    d_unit = def_soldiers // (32 if mode == 2 else 16) + 1
    a_unit = att_soldiers // 16 + 1
    base = loss_part(d_unit, mine, total, roll(), roll())
    def_loss = base + min(2000, a_unit * (roll() + 5) // d_unit)
    if mode == 3:
        def_loss *= 3
    elif mode == 4:
        def_loss *= 2
    att_loss = 0
    if mode <= 2:
        extra = min(2000, d_unit * (roll() + 5) // a_unit)
        att_loss = loss_part(a_unit, theirs, total, roll(), roll()) + extra
    return att_loss & 0xFFFF, def_loss & 0xFFFF


def joint_attack(att_soldiers, def_soldiers, all_attackers, att_power, def_power, rolls,
                 att_mod=None, def_mod=None):
    """합동 공격 한 부대 몫(0x4084D). 방어측은 이 부대의 병력 비중만큼만 맞선다.

    att_power, def_power 는 battle_power 값, att_mod/def_mod 는 field_power 에 줄 인수.
    rolls: random(10), random(50), random(41), random(15), random(50), random(41)
    """
    roll = iter(rolls).__next__
    share = def_power * att_soldiers // (all_attackers + 1)
    r = ratio(field_power(share, **def_mod), field_power(att_power, **att_mod))
    facing = def_soldiers * att_soldiers // (all_attackers + 1)
    a_unit, d_unit = att_soldiers // 12 + 1, facing // 12 + 1
    extra = min(20000, a_unit * (roll() + 10) // d_unit)
    mine, theirs = (100 - r) ** 2, r ** 2
    total = mine + theirs
    def_loss = loss_part(d_unit, mine, total, roll(), roll()) + extra
    extra = min(20000, d_unit * (roll() + 5) // a_unit)
    att_loss = loss_part(a_unit, theirs, total, roll(), roll()) + extra
    att_loss -= att_loss // 20                        # 합동 공격은 반격 피해 5% 감소
    return att_loss & 0xFFFF, def_loss & 0xFFFF


def wall_damage(power, wall_grade, roll):
    """성벽(성문) 피해(0x40670). wall_grade=DS:0xB76A 표의 값, roll=random(4)"""
    return ratio(power, wall_grade * wall_grade) // 3 + roll + 1
