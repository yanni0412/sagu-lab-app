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
