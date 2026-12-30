package com.honeyappa.photoframe.guide;

/**
 * 표시(원)마다 화살표를 어느 쪽에서 가리킬지 정합니다.
 *
 * <p>예전에는 모든 화살표가 "사진 가운데 쪽"에서 왔기 때문에, 가까이 붙은 두 버튼을 표시하면
 * 화살표가 서로 엇갈렸습니다. 이제 16방향을 모두 따져 보고 아래 순서로 가장 나은 방향을 고릅니다.
 * <ol>
 *   <li>화면 밖으로 나가지 않기(가장 중요)</li>
 *   <li>다른 표시(원)나 다른 화살표와 겹치지 않기</li>
 *   <li>다른 표시 바로 옆을 스쳐 지나가지 않기(어느 원을 가리키는지 헷갈리지 않게)</li>
 *   <li>되도록 사진 안에 있기</li>
 *   <li>되도록 "사진 가운데 쪽 + 가까운 표시의 반대쪽"에서 오기
 *       (나란한 두 버튼이면 V자로 벌어지게)</li>
 * </ol>
 * 한 번씩 정한 뒤 두 번 더 다시 맞춰 봐서, 먼저 정한 화살표가 나중 것을 막는 일을 줄입니다.
 * 웹 제작기(guide-maker/index.html)의 arrangeArrows 와 같은 규칙이라 미리 보기와 액자 모양이 같습니다.
 *
 * <p>좌표는 모두 화면 픽셀, 각도는 라디안(0 = 오른쪽, π/2 = 아래). 각도는 "화살표 꼬리가 있는 쪽"입니다.
 */
public final class ArrowLayout {

    /** 따져 볼 방향 수. */
    public static final int DIRECTIONS = 16;

    private ArrowLayout() {
    }

    /**
     * @param x      표시 가운데 x
     * @param y      표시 가운데 y
     * @param r      표시 반지름
     * @param img    사진이 그려진 영역 {left, top, right, bottom}
     * @param viewW  그리는 판의 너비(화면 밖 판단)
     * @param viewH  그리는 판의 높이
     * @param gap    원과 화살표 끝 사이 간격(움직임 폭 포함)
     * @param length 화살표 길이(끝에서 꼬리까지). 표시마다 다르면 가장 긴 값을 넣어도 됩니다.
     * @param half   화살표 머리 너비의 절반
     * @return 표시마다 화살표 꼬리 방향(라디안)
     */
    public static double[] arrange(double[] x, double[] y, double[] r, double[] img,
                                   double viewW, double viewH, double gap, double length, double half) {
        int n = x.length;
        double[] angle = new double[n];
        if (n == 0) return angle;
        double icx = (img[0] + img[2]) / 2;
        double icy = (img[1] + img[3]) / 2;
        double[] preferred = new double[n];
        for (int i = 0; i < n; i++) preferred[i] = preferredAngle(i, x, y, r, icx, icy);
        boolean[] placed = new boolean[n];
        for (int pass = 0; pass < 3; pass++) {
            for (int i = 0; i < n; i++) {
                double best = Double.MAX_VALUE;
                double bestAngle = preferred[i];
                // 선호 방향에서 시작해 좌우로 번갈아 넓혀 가며 따집니다(같은 점수면 선호 방향에 가까운 쪽).
                for (int k = 0; k < DIRECTIONS; k++) {
                    int step = (k + 1) / 2;
                    double a = preferred[i] + (k % 2 == 1 ? step : -step) * (2 * Math.PI / DIRECTIONS);
                    double s = score(i, a, x, y, r, img, viewW, viewH, gap, length, half, angle, placed, preferred[i]);
                    if (s < best - 1e-9) {
                        best = s;
                        bestAngle = a;
                    }
                }
                angle[i] = normalize(bestAngle);
                placed[i] = true;
            }
        }
        return angle;
    }

    /**
     * 선호 방향: 사진 가운데 쪽(한가운데면 왼쪽 위)에, 가까운 다른 표시에서 멀어지는 쪽을 더합니다.
     */
    static double preferredAngle(int i, double[] x, double[] y, double[] r, double icx, double icy) {
        double cx = icx - x[i];
        double cy = icy - y[i];
        double cl = Math.hypot(cx, cy);
        if (cl < r[i] * 1.5) {
            cx = -Math.sqrt(0.5);
            cy = -Math.sqrt(0.5);
        } else {
            cx /= cl;
            cy /= cl;
        }
        double px = 0;
        double py = 0;
        double reach = r[i] * 6;
        for (int j = 0; j < x.length; j++) {
            if (j == i) continue;
            double dx = x[i] - x[j];
            double dy = y[i] - y[j];
            double d = Math.hypot(dx, dy);
            if (d >= reach) continue;
            if (d < 1e-6) {
                dx = j < i ? 1 : -1; // 같은 자리에 겹쳐 놓았으면 번호로 좌우를 나눕니다.
                dy = 0;
                d = 1;
            }
            double w = 1 - d / reach;
            px += dx / d * w;
            py += dy / d * w;
        }
        double vx = cx + px * 1.5;
        double vy = cy + py * 1.5;
        if (Math.hypot(vx, vy) < 0.2) return Math.atan2(cy, cx);
        return Math.atan2(vy, vx);
    }

    /** 점수가 낮을수록 좋습니다. 테스트에서도 씁니다. */
    static double score(int i, double a, double[] x, double[] y, double[] r, double[] img,
                        double viewW, double viewH, double gap, double length, double half,
                        double[] angle, boolean[] placed, double preferred) {
        double ux = Math.cos(a);
        double uy = Math.sin(a);
        double ax = x[i] + ux * (r[i] + gap);
        double ay = y[i] + uy * (r[i] + gap);
        double bx = ax + ux * length;
        double by = ay + uy * length;
        double s = 0;

        // 1) 화면 밖: 꼬리와 머리(폭 포함)가 판 안에 있어야 합니다.
        double out = outside(bx, by, half, 0, 0, viewW, viewH) + outside(ax, ay, half, 0, 0, viewW, viewH);
        if (out > 0) s += 1000 + out * 50;

        // 2) 다른 표시와 겹침
        for (int j = 0; j < x.length; j++) {
            if (j == i) continue;
            double need = r[j] + half;
            double d = distPointSeg(x[j], y[j], ax, ay, bx, by);
            if (d < need) s += 500 + (need - d) * 20;
            // 겹치지는 않아도 바로 옆을 스치면 헷갈립니다(조금만 싫어함).
            double near = need + r[j] * 0.8 + half;
            if (d < near) s += (near - d) * 0.3;
        }

        // 3) 이미 정한 다른 화살표와 겹침
        for (int j = 0; j < x.length; j++) {
            if (j == i || !placed[j]) continue;
            double vx = Math.cos(angle[j]);
            double vy = Math.sin(angle[j]);
            double cx0 = x[j] + vx * (r[j] + gap);
            double cy0 = y[j] + vy * (r[j] + gap);
            double cx1 = cx0 + vx * length;
            double cy1 = cy0 + vy * length;
            double need = half * 2.2;
            double d = distSegSeg(ax, ay, bx, by, cx0, cy0, cx1, cy1);
            if (d < need) s += 500 + (need - d) * 20;
        }

        // 4) 사진 밖(검은 여백)으로 나가는 것은 조금만 싫어합니다.
        s += outside(bx, by, 0, img[0], img[1], img[2], img[3]) * 2;

        // 5) 예전처럼 사진 가운데 쪽에서 오면 좋습니다.
        s += angleDiff(a, preferred) * 8;
        return s;
    }

    /** 점이 상자 [l,t,r,b] 안쪽 margin 밖으로 얼마나 나갔는지(가로+세로). */
    static double outside(double px, double py, double margin, double l, double t, double rr, double b) {
        double o = 0;
        if (px < l + margin) o += l + margin - px;
        if (px > rr - margin) o += px - (rr - margin);
        if (py < t + margin) o += t + margin - py;
        if (py > b - margin) o += py - (b - margin);
        return o;
    }

    static double distPointSeg(double px, double py, double ax, double ay, double bx, double by) {
        double dx = bx - ax;
        double dy = by - ay;
        double len2 = dx * dx + dy * dy;
        double t = len2 == 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    }

    static double distSegSeg(double ax, double ay, double bx, double by,
                             double cx, double cy, double dx, double dy) {
        if (segmentsCross(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
        return Math.min(Math.min(distPointSeg(ax, ay, cx, cy, dx, dy), distPointSeg(bx, by, cx, cy, dx, dy)),
                Math.min(distPointSeg(cx, cy, ax, ay, bx, by), distPointSeg(dx, dy, ax, ay, bx, by)));
    }

    private static boolean segmentsCross(double ax, double ay, double bx, double by,
                                         double cx, double cy, double dx, double dy) {
        double d1 = cross(cx, cy, dx, dy, ax, ay);
        double d2 = cross(cx, cy, dx, dy, bx, by);
        double d3 = cross(ax, ay, bx, by, cx, cy);
        double d4 = cross(ax, ay, bx, by, dx, dy);
        return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    }

    private static double cross(double ax, double ay, double bx, double by, double px, double py) {
        return (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    }

    static double angleDiff(double a, double b) {
        double d = Math.abs(normalize(a - b));
        return d > Math.PI ? 2 * Math.PI - d : d;
    }

    static double normalize(double a) {
        double t = a % (2 * Math.PI);
        return t < 0 ? t + 2 * Math.PI : t;
    }
}
