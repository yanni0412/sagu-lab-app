package com.honeyappa.photoframe.guide;

/**
 * 표시마다 화살표를 어느 쪽에서 가리킬지, 이름표를 어디에 붙일지 정합니다.
 *
 * <p>화살표 끝은 버튼(반지름 r) 가장자리에서 멈추고, 이름표("음량" 같은 말)는 화살표 꼬리 바로 뒤에
 * 같은 줄로 붙습니다. 16방향을 모두 따져 보고 아래 순서로 가장 나은 방향을 고릅니다.
 * <ol>
 *   <li>화살표와 이름표가 화면 밖으로 나가지 않기(가장 중요)</li>
 *   <li>다른 버튼·화살표·이름표와 겹치지 않기</li>
 *   <li>다른 버튼 바로 옆을 스쳐 지나가지 않기(어느 버튼을 가리키는지 헷갈리지 않게)</li>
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

    /** 이름표 없이 화살표만. */
    public static double[] arrange(double[] x, double[] y, double[] r, double[] img,
                                   double viewW, double viewH, double gap, double length, double half) {
        return arrange(x, y, r, img, viewW, viewH, gap, length, half, null, null, 0, null);
    }

    /** 방향을 직접 고른 표시 없이. */
    public static double[] arrange(double[] x, double[] y, double[] r, double[] img,
                                   double viewW, double viewH, double gap, double length, double half,
                                   double[] labelW, double[] labelH, double pad) {
        return arrange(x, y, r, img, viewW, viewH, gap, length, half, labelW, labelH, pad, null);
    }

    /**
     * @param x      표시(버튼) 가운데 x
     * @param y      표시 가운데 y
     * @param r      버튼 반지름(화살표 끝이 여기서 멈춤)
     * @param img    사진이 그려진 영역 {left, top, right, bottom}
     * @param viewW  그리는 판의 너비(화면 밖 판단)
     * @param viewH  그리는 판의 높이
     * @param gap    버튼 가장자리와 화살표 끝 사이 간격(움직임 폭 포함)
     * @param length 화살표 길이(끝에서 꼬리까지)
     * @param half   화살표 머리 너비의 절반
     * @param labelW 표시마다 이름표 너비(0 이면 이름표 없음). null 이면 모두 없음
     * @param labelH 표시마다 이름표 높이
     * @param pad    화살표 꼬리와 이름표 사이 간격
     * @param fixed  만든 사람이 직접 고른 꼬리 방향(라디안). NaN 이면 자동. null 이면 모두 자동.
     *               직접 고른 화살표는 그대로 두고, 나머지가 그것을 피해 자리를 잡습니다.
     * @return 표시마다 화살표 꼬리 방향(라디안)
     */
    public static double[] arrange(double[] x, double[] y, double[] r, double[] img,
                                   double viewW, double viewH, double gap, double length, double half,
                                   double[] labelW, double[] labelH, double pad, double[] fixed) {
        int n = x.length;
        double[] angle = new double[n];
        if (n == 0) return angle;
        Geo g = new Geo(x, y, r, img, viewW, viewH, gap, length, half, labelW, labelH, pad);
        double icx = (img[0] + img[2]) / 2;
        double icy = (img[1] + img[3]) / 2;
        double[] preferred = new double[n];
        for (int i = 0; i < n; i++) preferred[i] = preferredAngle(i, x, y, r, icx, icy, length * 2);
        boolean[] placed = new boolean[n];
        boolean[] locked = new boolean[n];
        for (int i = 0; i < n; i++) {
            if (fixed != null && i < fixed.length && !Double.isNaN(fixed[i]) && !Double.isInfinite(fixed[i])) {
                angle[i] = normalize(fixed[i]);
                placed[i] = true;
                locked[i] = true;
            }
        }
        for (int pass = 0; pass < 3; pass++) {
            for (int i = 0; i < n; i++) {
                if (locked[i]) continue;
                double best = Double.MAX_VALUE;
                double bestAngle = preferred[i];
                // 선호 방향에서 시작해 좌우로 번갈아 넓혀 가며 따집니다(같은 점수면 선호 방향에 가까운 쪽).
                for (int k = 0; k < DIRECTIONS; k++) {
                    int step = (k + 1) / 2;
                    double a = preferred[i] + (k % 2 == 1 ? step : -step) * (2 * Math.PI / DIRECTIONS);
                    double s = score(g, i, a, angle, placed, preferred[i]);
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
     * 이름표 가운데 위치: 화살표 꼬리에서 같은 방향으로, 상자가 꼬리에 pad 만큼 떨어져 닿는 자리.
     * @return {centerX, centerY}
     */
    public static double[] labelCenter(double x, double y, double r, double angle, double gap, double length,
                                       double w, double h, double pad) {
        double ux = Math.cos(angle);
        double uy = Math.sin(angle);
        double tailX = x + ux * (r + gap + length);
        double tailY = y + uy * (r + gap + length);
        double hw = w / 2;
        double hh = h / 2;
        // 상자 가운데에서 -u 방향으로 나가면 상자 가장자리에 닿는 거리
        double tx = Math.abs(ux) < 1e-9 ? Double.MAX_VALUE : hw / Math.abs(ux);
        double ty = Math.abs(uy) < 1e-9 ? Double.MAX_VALUE : hh / Math.abs(uy);
        double t = Math.min(tx, ty) + pad;
        return new double[]{tailX + ux * t, tailY + uy * t};
    }

    /** 계산에 필요한 값 묶음. */
    private static final class Geo {
        final double[] x, y, r, img, labelW, labelH;
        final double viewW, viewH, gap, length, half, pad;

        Geo(double[] x, double[] y, double[] r, double[] img, double viewW, double viewH, double gap,
            double length, double half, double[] labelW, double[] labelH, double pad) {
            this.x = x;
            this.y = y;
            this.r = r;
            this.img = img;
            this.viewW = viewW;
            this.viewH = viewH;
            this.gap = gap;
            this.length = length;
            this.half = half;
            this.labelW = labelW;
            this.labelH = labelH;
            this.pad = pad;
        }

        boolean hasLabel(int i) {
            return labelW != null && labelH != null && labelW[i] > 0 && labelH[i] > 0;
        }

        /** {ax, ay, bx, by}: 화살표 끝과 꼬리 */
        double[] seg(int i, double a) {
            double ux = Math.cos(a);
            double uy = Math.sin(a);
            double ax = x[i] + ux * (r[i] + gap);
            double ay = y[i] + uy * (r[i] + gap);
            return new double[]{ax, ay, ax + ux * length, ay + uy * length};
        }

        /** {cx, cy, hw, hh} */
        double[] box(int i, double a) {
            double[] c = labelCenter(x[i], y[i], r[i], a, gap, length, labelW[i], labelH[i], pad);
            return new double[]{c[0], c[1], labelW[i] / 2, labelH[i] / 2};
        }
    }

    /**
     * 선호 방향: 사진 가운데 쪽(한가운데면 왼쪽 위)에, 가까운 다른 표시에서 멀어지는 쪽을 더합니다.
     */
    static double preferredAngle(int i, double[] x, double[] y, double[] r, double icx, double icy, double minReach) {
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
        double reach = Math.max(r[i] * 6, minReach);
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

    /** 점수가 낮을수록 좋습니다. */
    private static double score(Geo g, int i, double a, double[] angle, boolean[] placed, double preferred) {
        double[] s0 = g.seg(i, a);
        double ax = s0[0], ay = s0[1], bx = s0[2], by = s0[3];
        double half = g.half;
        double s = 0;

        // 1) 화면 밖: 꼬리와 머리(폭 포함)가 판 안에 있어야 합니다.
        double out = outside(bx, by, half, 0, 0, g.viewW, g.viewH) + outside(ax, ay, half, 0, 0, g.viewW, g.viewH);
        double[] box = g.hasLabel(i) ? g.box(i, a) : null;
        if (box != null) out += boxOutside(box, 2, 0, 0, g.viewW, g.viewH);
        if (out > 0) s += 1000 + out * 50;

        for (int j = 0; j < g.x.length; j++) {
            if (j == i) continue;
            // 2) 다른 버튼과 겹침 / 바로 옆을 스침
            double need = g.r[j] + half;
            double d = distPointSeg(g.x[j], g.y[j], ax, ay, bx, by);
            if (d < need) s += 500 + (need - d) * 20;
            double near = need + g.r[j] * 0.8 + half;
            if (d < near) s += (near - d) * 0.3;
            if (box != null) {
                double db = distRectPoint(box, g.x[j], g.y[j]);
                if (db < g.r[j]) s += 500 + (g.r[j] - db) * 20;
            }
            if (!placed[j]) continue;
            // 3) 이미 정한 다른 화살표·이름표와 겹침
            double[] sj = g.seg(j, angle[j]);
            double needA = half * 2.2;
            double da = distSegSeg(ax, ay, bx, by, sj[0], sj[1], sj[2], sj[3]);
            if (da < needA) s += 500 + (needA - da) * 20;
            double[] boxJ = g.hasLabel(j) ? g.box(j, angle[j]) : null;
            if (boxJ != null) {
                double d1 = distSegRect(ax, ay, bx, by, boxJ);
                if (d1 < half) s += 500 + (half - d1) * 20;
            }
            if (box != null) {
                double d2 = distSegRect(sj[0], sj[1], sj[2], sj[3], box);
                if (d2 < half) s += 500 + (half - d2) * 20;
                if (boxJ != null) {
                    double ov = boxOverlap(box, boxJ, 4);
                    if (ov > 0) s += 500 + ov * 20;
                }
            }
        }

        // 4) 사진 밖(검은 여백)으로 나가는 것은 조금만 싫어합니다.
        s += outside(bx, by, 0, g.img[0], g.img[1], g.img[2], g.img[3]) * 2;
        if (box != null) s += boxOutside(box, 0, g.img[0], g.img[1], g.img[2], g.img[3]) * 0.5;

        // 5) 선호 방향에 가까우면 좋습니다.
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

    /** 상자 {cx,cy,hw,hh} 가 영역 밖으로 얼마나 나갔는지. */
    static double boxOutside(double[] box, double margin, double l, double t, double rr, double b) {
        double o = 0;
        o += Math.max(0, l + margin - (box[0] - box[2]));
        o += Math.max(0, (box[0] + box[2]) - (rr - margin));
        o += Math.max(0, t + margin - (box[1] - box[3]));
        o += Math.max(0, (box[1] + box[3]) - (b - margin));
        return o;
    }

    /** 두 상자가 margin 을 두고 얼마나 겹치는지(겹치지 않으면 0 이하). */
    static double boxOverlap(double[] a, double[] b, double margin) {
        double ox = (a[2] + b[2] + margin) - Math.abs(a[0] - b[0]);
        double oy = (a[3] + b[3] + margin) - Math.abs(a[1] - b[1]);
        return ox > 0 && oy > 0 ? Math.min(ox, oy) : 0;
    }

    static double distRectPoint(double[] box, double px, double py) {
        double dx = Math.max(0, Math.abs(px - box[0]) - box[2]);
        double dy = Math.max(0, Math.abs(py - box[1]) - box[3]);
        return Math.hypot(dx, dy);
    }

    static double distSegRect(double ax, double ay, double bx, double by, double[] box) {
        double l = box[0] - box[2], t = box[1] - box[3], rr = box[0] + box[2], b = box[1] + box[3];
        if (distRectPoint(box, ax, ay) == 0 || distRectPoint(box, bx, by) == 0) return 0;
        double[][] edges = {{l, t, rr, t}, {rr, t, rr, b}, {rr, b, l, b}, {l, b, l, t}};
        double best = Double.MAX_VALUE;
        for (double[] e : edges) best = Math.min(best, distSegSeg(ax, ay, bx, by, e[0], e[1], e[2], e[3]));
        return best;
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
        double d = normalize(a - b);
        return d > Math.PI ? 2 * Math.PI - d : d;
    }

    static double normalize(double a) {
        double t = a % (2 * Math.PI);
        return t < 0 ? t + 2 * Math.PI : t;
    }
}
