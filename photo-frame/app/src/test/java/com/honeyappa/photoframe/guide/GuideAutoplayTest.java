package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;

import org.junit.Test;

public class GuideAutoplayTest {

    // 2026-12-31T03:00:00Z
    private static final long NOW = GuideSyncer.parseRfc3339("2026-12-31T03:00:00Z");

    private static GuideStore.Item item(String id, String created, boolean autoShown) {
        GuideStore.Item i = new GuideStore.Item();
        i.id = id;
        i.createdTime = created;
        i.modifiedTime = created;
        i.receivedAt = NOW;
        i.autoShown = autoShown;
        return i;
    }

    @Test
    public void justUploadedGuidesPlayInOrder() {
        GuideAutoplay.Pick p = GuideAutoplay.pick(Arrays.asList(
                item("a", "2026-12-31T02:59:10.000Z", false),
                item("b", "2026-12-31T02:59:40Z", false)), NOW);
        assertEquals(Arrays.asList("a", "b"), p.play);
        assertTrue(p.retire.isEmpty());
    }

    @Test
    public void alreadyShownGuidesAreNotShownAgain() {
        GuideAutoplay.Pick p = GuideAutoplay.pick(Collections.singletonList(
                item("a", "2026-12-31T02:59:10Z", true)), NOW);
        assertTrue(p.play.isEmpty());
        assertTrue(p.retire.isEmpty());
    }

    @Test
    public void sentLastNightStillPlaysInTheMorning() {
        // 밤 11시(한국 시각)에 올리고 아침 7시 넘어 밤 시간이 끝난 경우: 8시간 지남
        GuideAutoplay.Pick p = GuideAutoplay.pick(Collections.singletonList(
                item("night", "2026-12-30T14:00:00Z", false)), GuideSyncer.parseRfc3339("2026-12-30T22:05:00Z"));
        assertEquals(Collections.singletonList("night"), p.play);
    }

    @Test
    public void oldUploadsAreKeptQuietlyInTheList() {
        // 태블릿이 이틀 꺼져 있다 켜진 경우: 그동안 올라온 안내를 뒤늦게 띄우지 않아요
        GuideAutoplay.Pick p = GuideAutoplay.pick(Arrays.asList(
                item("old", "2026-12-29T03:00:00Z", false),
                item("new", "2026-12-31T02:58:00Z", false)), NOW);
        assertEquals(Collections.singletonList("new"), p.play);
        assertEquals(Collections.singletonList("old"), p.retire);
    }

    @Test
    public void unreadableTimesFallBackToWhenTheTabletGotIt() {
        GuideStore.Item i = item("x", "", false);
        i.modifiedTime = "?";
        i.receivedAt = NOW - 60_000;
        assertEquals(Collections.singletonList("x"), GuideAutoplay.pick(Collections.singletonList(i), NOW).play);
        i.receivedAt = NOW - GuideAutoplay.MAX_AGE_MS - 1;
        assertEquals(Collections.singletonList("x"), GuideAutoplay.pick(Collections.singletonList(i), NOW).retire);
    }

    @Test
    public void tabletClockBehindStillPlays() {
        // 태블릿 시계가 늦어 '미래'에 올린 것처럼 보여도 띄워요
        GuideAutoplay.Pick p = GuideAutoplay.pick(Collections.singletonList(
                item("future", "2027-01-05T00:00:00Z", false)), NOW);
        assertEquals(Collections.singletonList("future"), p.play);
    }
}
