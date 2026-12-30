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

    @Test
    public void emptyInput() {
        assertEquals(0, ArrowLayout.arrange(new double[0], new double[0], new double[0], IMG, W, H, GAP, LEN, HALF).length);
    }
}
