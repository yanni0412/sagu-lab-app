package com.honeyappa.photoframe;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Calendar;
import java.util.TimeZone;

import org.junit.Test;

public class NightScheduleTest {

    private static int hm(int h, int m) {
        return h * 60 + m;
    }

    @Test
    public void overnightWindowWrapsMidnight() {
        int start = hm(23, 0), end = hm(7, 0);
        assertTrue(NightSchedule.isNight(hm(23, 0), start, end));
        assertTrue(NightSchedule.isNight(hm(0, 0), start, end));
        assertTrue(NightSchedule.isNight(hm(6, 59), start, end));
        assertFalse(NightSchedule.isNight(hm(7, 0), start, end));
        assertFalse(NightSchedule.isNight(hm(12, 0), start, end));
        assertFalse(NightSchedule.isNight(hm(22, 59), start, end));
    }

    @Test
    public void sameDayWindow() {
        int start = hm(13, 0), end = hm(15, 30);
        assertTrue(NightSchedule.isNight(hm(13, 0), start, end));
        assertTrue(NightSchedule.isNight(hm(15, 29), start, end));
        assertFalse(NightSchedule.isNight(hm(15, 30), start, end));
        assertFalse(NightSchedule.isNight(hm(12, 59), start, end));
    }

    @Test
    public void equalStartAndEndMeansNoNight() {
        for (int m = 0; m < NightSchedule.MINUTES_PER_DAY; m += 17) {
            assertFalse(NightSchedule.isNight(m, hm(22, 0), hm(22, 0)));
        }
    }

    @Test
    public void nextOccurrenceIsLaterToday() {
        Calendar now = cal(2026, Calendar.DECEMBER, 19, 23, 10);
        Calendar next = NightSchedule.nextOccurrence(now, hm(23, 30));
        assertEquals(19, next.get(Calendar.DAY_OF_MONTH));
        assertEquals(23, next.get(Calendar.HOUR_OF_DAY));
        assertEquals(30, next.get(Calendar.MINUTE));
        assertEquals(0, next.get(Calendar.SECOND));
    }

    @Test
    public void nextOccurrenceRollsToTomorrow() {
        Calendar now = cal(2026, Calendar.DECEMBER, 31, 23, 10);
        Calendar next = NightSchedule.nextOccurrence(now, hm(7, 0));
        assertEquals(2027, next.get(Calendar.YEAR));
        assertEquals(Calendar.JANUARY, next.get(Calendar.MONTH));
        assertEquals(1, next.get(Calendar.DAY_OF_MONTH));
        assertEquals(7, next.get(Calendar.HOUR_OF_DAY));
    }

    @Test
    public void exactlyNowMeansTomorrow() {
        Calendar now = cal(2026, Calendar.DECEMBER, 19, 7, 0);
        Calendar next = NightSchedule.nextOccurrence(now, hm(7, 0));
        assertEquals(20, next.get(Calendar.DAY_OF_MONTH));
    }

    @Test
    public void koreanLabels() {
        assertEquals("오전 12:00", NightSchedule.label(0));
        assertEquals("오전 7:30", NightSchedule.label(hm(7, 30)));
        assertEquals("오후 12:00", NightSchedule.label(hm(12, 0)));
        assertEquals("오후 11:00", NightSchedule.label(hm(23, 0)));
        assertEquals("오전 1:05", NightSchedule.label(hm(25, 5))); // 24시간을 넘으면 다음 날로
    }

    private static Calendar cal(int y, int mo, int d, int h, int mi) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("Asia/Seoul"));
        c.clear();
        c.set(y, mo, d, h, mi, 0);
        return c;
    }
}
