package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Random;

public class ArrowLayoutTest {

    // 휴대폰 화면 비슷한 크기(가로 400, 세로 520), 사진은 가운데에 세로로
    private static final double W = 400;
    private static final double H = 520;
    private static final double[] IMG = {45, 0, 355, 520};
    private static final double GAP = 17;
    private static final double LEN = 70;
    private static final double HALF = 20;

    private static double[][] segment(double x, double y, double r, double a) {
        double ux = Math.cos(a);
        double uy = Math.sin(a);
        double ax = x + ux * (r + GAP);
        double ay = y + uy * (r + GAP);
        return new double[][]{{ax, ay}, {ax + ux * LEN, ay + uy * LEN}};
    }

    private static void assertNoClash(double[] x, double[] y, double[] r, double[] a) {
        for (int i = 0; i < x.length; i++) {
            double[][] si = segment(x[i], y[i], r[i], a[i]);
            // 화면 안
            for (double[] p : si) {
                assertTrue("arrow " + i + " leaves the screen: " + p[0] + "," + p[1],
                        p[0] >= HALF - 0.01 && p[0] <= W - HALF + 0.01 && p[1] >= HALF - 0.01 && p[1] <= H - HALF + 0.01);
            }
            for (int j = 0; j < x.length; j++) {
                if (i == j) continue;
                double dCircle = ArrowLayout.distPointSeg(x[j], y[j], si[0][0], si[0][1], si[1][0], si[1][1]);
                assertTrue("arrow " + i + " runs over mark " + j + " (" + dCircle + ")", dCircle >= r[j] + HALF - 0.01);
                if (j > i) {
                    double[][] sj = segment(x[j], y[j], r[j], a[j]);
                    double d = ArrowLayout.distSegSeg(si[0][0], si[0][1], si[1][0], si[1][1],
                            sj[0][0], sj[0][1], sj[1][0], sj[1][1]);
                    assertTrue("arrows " + i + " and " + j + " touch (" + d + ")", d >= HALF * 2.2 - 0.01);
                }
            }
        }
    }

    @Test
    public void singleMarkStillComesFromTheMiddleOfThePhoto() {
        // 사진 왼쪽 아래의 표시 → 화살표 꼬리는 오른쪽 위(사진 가운데 쪽)
        double[] a = ArrowLayout.arrange(new double[]{100}, new double[]{400}, new double[]{30}, IMG, W, H, GAP, LEN, HALF);
        double expected = Math.atan2(260 - 400, 200 - 100);
        assertTrue(ArrowLayout.angleDiff(a[0], expected) < 0.01);
    }

    @Test
    public void twoButtonsSideBySideDoNotCrossArrows() {
        // 사용자가 보낸 화면: 리모컨의 '음량'과 '채널' 버튼, 가운데 조금 아래에 나란히
        double[] x = {165, 235};
        double[] y = {290, 295};
        double[] r = {34, 34};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF);
        assertNoClash(x, y, r, a);
    }

    @Test
    public void overlappingRingsStillGetSeparateArrows() {
        double[] x = {180, 215};
        double[] y = {300, 300};
        double[] r = {34, 34};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF);
        // 원끼리 겹쳐 있어도 화살표 둘은 서로 닿지 않아야 합니다.
        double[][] s0 = segment(x[0], y[0], r[0], a[0]);
        double[][] s1 = segment(x[1], y[1], r[1], a[1]);
        double d = ArrowLayout.distSegSeg(s0[0][0], s0[0][1], s0[1][0], s0[1][1], s1[0][0], s1[0][1], s1[1][0], s1[1][1]);
        assertTrue("arrows touch: " + d, d >= HALF * 2.2 - 0.01);
    }

    @Test
    public void threeInARow() {
        double[] x = {130, 200, 270};
        double[] y = {260, 260, 260};
        double[] r = {28, 28, 28};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF);
        assertNoClash(x, y, r, a);
    }

    @Test
    public void markInTheCornerKeepsItsArrowOnScreen() {
        double[] x = {60};
        double[] y = {25};
        double[] r = {26};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF);
        assertNoClash(x, y, r, a);
    }

    @Test
    public void randomLayoutsMostlyFindRoom() {
        // 표시 4개를 사진 안 아무 데나(서로 조금은 떨어지게) 놓고 200번 해 봅니다.
        Random rnd = new Random(7);
        int clean = 0;
        int runs = 200;
        for (int run = 0; run < runs; run++) {
            double[] x = new double[4];
            double[] y = new double[4];
            double[] r = new double[4];
            for (int i = 0; i < 4; i++) {
                boolean ok;
                do {
                    x[i] = IMG[0] + 30 + rnd.nextDouble() * (IMG[2] - IMG[0] - 60);
                    y[i] = IMG[1] + 30 + rnd.nextDouble() * (IMG[3] - IMG[1] - 60);
                    r[i] = 26;
                    ok = true;
                    for (int j = 0; j < i; j++) if (Math.hypot(x[i] - x[j], y[i] - y[j]) < 60) ok = false;
                } while (!ok);
            }
            double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF);
            try {
                assertNoClash(x, y, r, a);
                clean++;
            } catch (AssertionError e) {
                // 아주 빽빽한 배치는 피할 수 없을 때도 있습니다.
            }
        }
        assertTrue("only " + clean + "/" + runs + " layouts were clean", clean >= runs * 0.9);
    }

    /** 이름표 상자 {cx, cy, hw, hh} */
    private static double[] box(double x, double y, double r, double a, double w, double h) {
        double[] c = ArrowLayout.labelCenter(x, y, r, a, GAP, LEN, w, h, PAD);
        return new double[]{c[0], c[1], w / 2, h / 2};
    }

    private static final double PAD = 4;

    private static void assertLabelsClear(double[] x, double[] y, double[] r, double[] w, double[] h, double[] a) {
        for (int i = 0; i < x.length; i++) {
            double[] bi = box(x[i], y[i], r[i], a[i], w[i], h[i]);
            assertTrue("label " + i + " leaves the screen",
                    ArrowLayout.boxOutside(bi, 0, 0, 0, W, H) == 0);
            for (int j = 0; j < x.length; j++) {
                if (i == j) continue;
                double[][] sj = segment(x[j], y[j], r[j], a[j]);
                assertTrue("label " + i + " covers arrow " + j,
                        ArrowLayout.distSegRect(sj[0][0], sj[0][1], sj[1][0], sj[1][1], bi) > 0);
                assertTrue("label " + i + " covers button " + j, ArrowLayout.distRectPoint(bi, x[j], y[j]) >= r[j]);
                if (j > i) {
                    double[] bj = box(x[j], y[j], r[j], a[j], w[j], h[j]);
                    assertTrue("labels " + i + " and " + j + " overlap", ArrowLayout.boxOverlap(bi, bj, 0) == 0);
                }
            }
        }
    }

    @Test
    public void labelSitsRightBehindTheArrowTail() {
        // 오른쪽(0 rad)에서 오는 화살표: 이름표 왼쪽 가장자리가 꼬리에서 PAD 만큼 떨어져 있어야 합니다.
        double[] c = ArrowLayout.labelCenter(100, 100, 20, 0, GAP, LEN, 80, 30, PAD);
        double tail = 100 + 20 + GAP + LEN;
        assertEquals(tail + PAD + 40, c[0], 1e-9);
        assertEquals(100, c[1], 1e-9);
        // 위(-π/2)에서 오는 화살표: 이름표 아래 가장자리가 꼬리 위 PAD
        c = ArrowLayout.labelCenter(100, 300, 20, -Math.PI / 2, GAP, LEN, 80, 30, PAD);
        assertEquals(300 - (20 + GAP + LEN) - PAD - 15, c[1], 1e-9);
    }

    @Test
    public void twoLabelledButtonsSideBySide() {
        // 음량 · 채널 처럼 나란한 두 버튼에 이름표까지 붙여도 서로 안 겹쳐야 합니다.
        double[] x = {165, 235};
        double[] y = {290, 295};
        double[] r = {22, 22};
        double[] w = {70, 70};
        double[] h = {34, 34};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF, w, h, PAD);
        assertNoClash(x, y, r, a);
        assertLabelsClear(x, y, r, w, h, a);
    }

    @Test
    public void labelNearTheTopEdgeStaysOnScreen() {
        double[] x = {200};
        double[] y = {30};
        double[] r = {18};
        double[] w = {120};
        double[] h = {34};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF, w, h, PAD);
        assertLabelsClear(x, y, r, w, h, a);
    }

    @Test
    public void fourLabelledButtonsAroundTheDpad() {
        // 확인 버튼 주변 위·아래·왼쪽·오른쪽
        double[] x = {200, 200, 140, 260};
        double[] y = {200, 320, 260, 260};
        double[] r = {20, 20, 20, 20};
        double[] w = {60, 60, 60, 60};
        double[] h = {34, 34, 34, 34};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF, w, h, PAD);
        assertNoClash(x, y, r, a);
        assertLabelsClear(x, y, r, w, h, a);
    }

    @Test
    public void chosenDirectionIsKeptAndOthersMakeRoom() {
        // 1번은 만든 사람이 "위에서" 오게 골랐고, 2번은 자동
        double[] x = {165, 235};
        double[] y = {290, 295};
        double[] r = {22, 22};
        double[] w = {70, 70};
        double[] h = {34, 34};
        double[] fixed = {-Math.PI / 2, Double.NaN};
        double[] a = ArrowLayout.arrange(x, y, r, IMG, W, H, GAP, LEN, HALF, w, h, PAD, fixed);
        assertEquals(ArrowLayout.normalize(-Math.PI / 2), a[0], 1e-9);
        assertNoClash(x, y, r, a);
        assertLabelsClear(x, y, r, w, h, a);
    }

    @Test
    public void emptyInput() {
        assertEquals(0, ArrowLayout.arrange(new double[0], new double[0], new double[0], IMG, W, H, GAP, LEN, HALF).length);
    }
}
