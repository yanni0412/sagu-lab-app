package com.honeyappa.photoframe.guide;

import java.util.ArrayList;
import java.util.List;

/**
 * 새로 받은 안내 중 무엇을 지금 자동으로 띄울지 정합니다(안드로이드와 무관, 단위 테스트 대상).
 *
 * <p>"드라이브에 올리는 순간이 곧 보여 줄 때"라는 약속을 지키려고, 올린 지 오래된 안내
 * (태블릿이 꺼져 있었거나 액자가 화면에 없었던 동안 쌓인 것)는 뒤늦게 띄우지 않고
 * 받은 안내 목록에만 조용히 넣어 둡니다.
 */
public final class GuideAutoplay {

    /** 올린 지 이만큼 지난 안내는 자동으로 띄우지 않습니다(밤에 올린 것은 아침에 띄울 수 있게 12시간). */
    public static final long MAX_AGE_MS = 12L * 60 * 60 * 1000;

    private GuideAutoplay() {
    }

    public static final class Pick {
        /** 지금 띄울 안내(올린 순서). */
        public final List<String> play = new ArrayList<>();
        /** 너무 늦어서 띄우지 않고 '본 것'으로 돌릴 안내. */
        public final List<String> retire = new ArrayList<>();
    }

    /** @param unseenOldestFirst 아직 확인하지 않은 안내, 오래된 것부터 */
    public static Pick pick(List<GuideStore.Item> unseenOldestFirst, long nowMillis) {
        Pick p = new Pick();
        if (unseenOldestFirst == null) return p;
        for (GuideStore.Item i : unseenOldestFirst) {
            if (i.autoShown) continue; // 이미 한 번 띄운 것은 다시 띄우지 않아요
            if (isStale(i, nowMillis)) p.retire.add(i.id);
            else p.play.add(i.id);
        }
        return p;
    }

    /**
     * 드라이브에 올라간(또는 사본이 만들어진) 시각이 MAX_AGE_MS 보다 오래됐는지.
     * 드라이브 시각을 읽을 수 없으면 태블릿이 받은 시각으로 판단하고, 그것도 없으면 띄웁니다.
     */
    static boolean isStale(GuideStore.Item i, long nowMillis) {
        long t = Math.max(GuideSyncer.parseRfc3339(i.createdTime), GuideSyncer.parseRfc3339(i.modifiedTime));
        if (t <= 0) t = i.receivedAt;
        if (t <= 0) return false;
        // 태블릿 시계가 뒤처져 '미래'에 올린 것처럼 보여도 띄웁니다(now - t 가 음수).
        return nowMillis - t > MAX_AGE_MS;
    }
}
