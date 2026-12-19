package com.honeyappa.photoframe;

import java.util.Random;

/**
 * 사진 "순서표". 사진 목록의 위치(0..n-1)만 다루고, 실제 사진은 모릅니다.
 *
 * - 섞기 모드: 한 바퀴 안에서는 같은 사진이 다시 나오지 않고,
 *   다음 바퀴의 첫 사진이 방금 본 사진과 겹치지 않게 합니다.
 * - 다음 사진을 미리 읽어 두기 위해 peekNext() 로 다음 차례를 엿볼 수 있습니다.
 */
final class Playlist {

    private final Random random;
    private int size;
    private boolean shuffle;
    private int[] order = new int[0];
    private int[] nextOrder; // 다음 바퀴 순서(미리 만든 경우)
    private int pos = -1;
    private int completedCycles;

    Playlist(Random random) {
        this.random = random;
    }

    /**
     * 새 목록으로 초기화합니다.
     *
     * @param startIndex 지금 화면에 있는 사진의 위치(없으면 -1). 그 사진을 "현재"로 두고 이어서 재생합니다.
     */
    void reset(int size, boolean shuffle, int startIndex) {
        this.size = Math.max(0, size);
        this.shuffle = shuffle;
        this.nextOrder = null;
        this.order = makeOrder(-1);
        this.pos = -1;
        if (startIndex >= 0 && startIndex < this.size) {
            if (shuffle) {
                int at = indexOf(order, startIndex);
                swap(order, 0, at);
                pos = 0;
            } else {
                pos = startIndex;
            }
        }
    }

    int size() {
        return size;
    }

    boolean isEmpty() {
        return size == 0;
    }

    /** 0부터 센 현재 차례(화면 표시용). 아직 시작 전이면 -1. */
    int position() {
        return size == 0 ? -1 : pos;
    }

    int current() {
        return (size == 0 || pos < 0) ? -1 : order[pos];
    }

    int peekNext() {
        if (size == 0) return -1;
        if (pos + 1 < size) return order[pos + 1];
        if (nextOrder == null) nextOrder = makeOrder(current());
        return nextOrder[0];
    }

    int next() {
        if (size == 0) return -1;
        if (pos + 1 < size) {
            pos++;
        } else {
            boolean wasStarted = pos >= 0;
            order = nextOrder != null ? nextOrder : makeOrder(current());
            nextOrder = null;
            pos = 0;
            if (wasStarted) completedCycles++;
        }
        return order[pos];
    }

    int previous() {
        if (size == 0) return -1;
        pos = pos > 0 ? pos - 1 : size - 1;
        return order[pos];
    }

    /** 한 바퀴를 다 돈 횟수. 바퀴가 끝날 때 사진 목록을 새로 고치는 데 씁니다. */
    int completedCycles() {
        return completedCycles;
    }

    private int[] makeOrder(int avoidFirst) {
        int[] o = new int[size];
        for (int i = 0; i < size; i++) o[i] = i;
        if (shuffle && size > 1) {
            for (int i = size - 1; i > 0; i--) {
                swap(o, i, random.nextInt(i + 1));
            }
            if (o[0] == avoidFirst) {
                swap(o, 0, 1 + random.nextInt(size - 1));
            }
        }
        return o;
    }

    private static int indexOf(int[] a, int value) {
        for (int i = 0; i < a.length; i++) if (a[i] == value) return i;
        return 0;
    }

    private static void swap(int[] a, int i, int j) {
        int t = a[i];
        a[i] = a[j];
        a[j] = t;
    }
}
