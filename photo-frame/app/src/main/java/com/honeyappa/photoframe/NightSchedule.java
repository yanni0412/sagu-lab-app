package com.honeyappa.photoframe;

import java.util.Calendar;

/** 밤 시간 계산. 안드로이드에 의존하지 않아 단위 테스트로 검증합니다. */
final class NightSchedule {

    static final int MINUTES_PER_DAY = 24 * 60;

    private NightSchedule() {
    }

    /**
     * 지금(분 단위)이 밤 구간 [start, end) 안인지.
     * 23:00~07:00 처럼 자정을 넘는 구간도 처리합니다. start == end 이면 밤이 없는 것으로 봅니다.
     */
    static boolean isNight(int nowMinute, int startMinute, int endMinute) {
        int now = normalize(nowMinute);
        int start = normalize(startMinute);
        int end = normalize(endMinute);
        if (start == end) return false;
        if (start < end) return now >= start && now < end;
        return now >= start || now < end;
    }

    static int minuteOfDay(Calendar c) {
        return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
    }

    /** now 이후 처음으로 오는 targetMinute(시:분) 시각. 정확히 지금이면 다음 날로 넘깁니다. */
    static Calendar nextOccurrence(Calendar now, int targetMinute) {
        int t = normalize(targetMinute);
        Calendar next = (Calendar) now.clone();
        next.set(Calendar.HOUR_OF_DAY, t / 60);
        next.set(Calendar.MINUTE, t % 60);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (!next.after(now)) {
            next.add(Calendar.DAY_OF_MONTH, 1);
        }
        return next;
    }

    /** 설정 화면에 보일 "오후 11:30" 같은 글자. */
    static String label(int minute) {
        int m = normalize(minute);
        int h24 = m / 60;
        int mm = m % 60;
        String ampm = h24 < 12 ? "오전" : "오후";
        int h12 = h24 % 12;
        if (h12 == 0) h12 = 12;
        return ampm + " " + h12 + ":" + (mm < 10 ? "0" : "") + mm;
    }

    static int normalize(int minute) {
        int m = minute % MINUTES_PER_DAY;
        return m < 0 ? m + MINUTES_PER_DAY : m;
    }
}
