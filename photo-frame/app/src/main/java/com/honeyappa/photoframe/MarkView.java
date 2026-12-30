package com.honeyappa.photoframe;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.util.TypedValue;
import android.view.View;
import android.view.animation.LinearInterpolator;

import com.honeyappa.photoframe.guide.ArrowLayout;
import com.honeyappa.photoframe.guide.GuideManifest;

import java.util.ArrayList;
import java.util.List;

/**
 * 사진 위 "여기를 누르세요" 표시. 주변을 살짝 어둡게 하고, 노란 원이 퍼지듯 깜빡이며, 화살표가 가리킵니다.
 * 사진(fitCenter)과 같은 크기로 겹쳐 놓고 원본 사진의 가로·세로를 알려 주면 위치를 맞춥니다.
 */
public class MarkView extends View {

    private static final int YELLOW = Color.rgb(255, 213, 79);
    private static final int OUTLINE = Color.argb(200, 0, 0, 0);

    private final Paint dimPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint outlinePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arrowFill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arrowStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path dimPath = new Path();
    private final Path holes = new Path();
    private final Path arrow = new Path();
    private final RectF imageRect = new RectF();
    private final List<GuideManifest.Mark> marks = new ArrayList<>();

    private int imageW;
    private int imageH;
    private float phase;
    /** 표시마다 화살표 꼬리 방향(라디안). 크기나 표시가 바뀔 때만 다시 계산합니다. */
    private double[] arrowAngles = new double[0];
    private boolean layoutDirty = true;
    private ValueAnimator pulse;

    public MarkView(Context context) {
        this(context, null);
    }

    public MarkView(Context context, AttributeSet attrs) {
        super(context, attrs);
        dimPaint.setColor(Color.argb(115, 0, 0, 0));
        dimPaint.setStyle(Paint.Style.FILL);
        ringPaint.setStyle(Paint.Style.STROKE);
        ringPaint.setColor(YELLOW);
        outlinePaint.setStyle(Paint.Style.STROKE);
        outlinePaint.setColor(OUTLINE);
        arrowFill.setStyle(Paint.Style.FILL);
        arrowFill.setColor(YELLOW);
        arrowStroke.setStyle(Paint.Style.STROKE);
        arrowStroke.setColor(OUTLINE);
        arrowStroke.setStrokeJoin(Paint.Join.ROUND);
        arrowStroke.setStrokeWidth(dp(3));
        // 경로 빼기(구멍 뚫기)가 일부 기기의 하드웨어 가속에서 깨지는 일이 있어 소프트웨어로 그립니다.
        setLayerType(LAYER_TYPE_SOFTWARE, null);
    }

    /** 표시할 점들과 원본 사진 크기. marks 가 비면 아무것도 그리지 않습니다. */
    public void setMarks(List<GuideManifest.Mark> list, int imageWidth, int imageHeight) {
        marks.clear();
        if (list != null) marks.addAll(list);
        imageW = imageWidth;
        imageH = imageHeight;
        layoutDirty = true;
        computeImageRect();
        restartPulse();
        invalidate();
    }

    public void clear() {
        setMarks(null, 0, 0);
    }

    /** 표시가 사진의 아래쪽(세로 55% 아래)에만 있으면 true. 글자 위치를 정할 때 씁니다. */
    public static boolean marksInLowerPart(List<GuideManifest.Mark> list) {
        if (list == null || list.isEmpty()) return false;
        for (GuideManifest.Mark m : list) if (m.y < 0.55f) return false;
        return true;
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        computeImageRect();
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        restartPulse();
    }

    @Override
    protected void onDetachedFromWindow() {
        if (pulse != null) pulse.cancel();
        super.onDetachedFromWindow();
    }

    private void restartPulse() {
        if (pulse != null) pulse.cancel();
        pulse = null;
        if (marks.isEmpty() || !isAttachedToWindow()) return;
        pulse = ValueAnimator.ofFloat(0f, 1f);
        pulse.setDuration(1600);
        pulse.setRepeatCount(ValueAnimator.INFINITE);
        pulse.setInterpolator(new LinearInterpolator());
        pulse.addUpdateListener(new ValueAnimator.AnimatorUpdateListener() {
            @Override
            public void onAnimationUpdate(ValueAnimator a) {
                phase = (Float) a.getAnimatedValue();
                invalidate();
            }
        });
        pulse.start();
    }

    private void computeImageRect() {
        layoutDirty = true;
        int vw = getWidth();
        int vh = getHeight();
        if (vw == 0 || vh == 0 || imageW <= 0 || imageH <= 0) {
            imageRect.setEmpty();
            return;
        }
        float scale = Math.min((float) vw / imageW, (float) vh / imageH);
        float w = imageW * scale;
        float h = imageH * scale;
        float left = (vw - w) / 2f;
        float top = (vh - h) / 2f;
        imageRect.set(left, top, left + w, top + h);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        if (marks.isEmpty() || imageRect.isEmpty()) return;
        float shortSide = Math.min(imageRect.width(), imageRect.height());
        float minR = dp(26);
        if (layoutDirty || arrowAngles.length != marks.size()) layoutArrows(shortSide, minR);

        // 1) 표시 주변만 밝게: 사진 전체를 살짝 어둡게 하고 표시 자리는 구멍을 뚫습니다.
        dimPath.reset();
        dimPath.addRect(imageRect, Path.Direction.CW);
        holes.reset();
        for (GuideManifest.Mark m : marks) {
            float r = Math.max(minR, m.r * shortSide);
            holes.addCircle(cx(m), cy(m), r * 1.35f, Path.Direction.CW);
        }
        dimPath.op(holes, Path.Op.DIFFERENCE);
        canvas.drawPath(dimPath, dimPaint);

        for (int i = 0; i < marks.size(); i++) {
            GuideManifest.Mark m = marks.get(i);
            float x = cx(m);
            float y = cy(m);
            float r = Math.max(minR, m.r * shortSide);
            // 2) 퍼져 나가는 원 두 개(반 박자 차이)
            for (int k = 0; k < 2; k++) {
                float p = (phase + k * 0.5f) % 1f;
                float rr = r * (1f + 0.75f * p);
                int alpha = (int) (255 * (1f - p));
                ringPaint.setStrokeWidth(dp(5) * (1f - 0.5f * p));
                ringPaint.setAlpha(alpha);
                canvas.drawCircle(x, y, rr, ringPaint);
            }
            // 3) 가운데 굵은 원(검은 테두리로 어떤 사진에서도 잘 보이게)
            outlinePaint.setStrokeWidth(dp(10));
            canvas.drawCircle(x, y, r, outlinePaint);
            ringPaint.setAlpha(255);
            ringPaint.setStrokeWidth(dp(6));
            canvas.drawCircle(x, y, r, ringPaint);
        }
        // 4) 화살표: 원을 모두 그린 뒤 위에(다른 원에 가려지지 않게).
        //    다른 표시·화살표와 겹치지 않는 쪽에서 표시를 향해, 살짝 움직이며
        for (int i = 0; i < marks.size(); i++) {
            GuideManifest.Mark m = marks.get(i);
            drawArrow(canvas, cx(m), cy(m), Math.max(minR, m.r * shortSide), arrowAngles[i]);
        }
    }

    /** 화살표 방향 정하기(ArrowLayout: 웹 제작기와 같은 규칙). */
    private void layoutArrows(float shortSide, float minR) {
        int n = marks.size();
        double[] xs = new double[n];
        double[] ys = new double[n];
        double[] rs = new double[n];
        double longest = 0;
        for (int i = 0; i < n; i++) {
            GuideManifest.Mark m = marks.get(i);
            xs[i] = cx(m);
            ys[i] = cy(m);
            rs[i] = Math.max(minR, m.r * shortSide);
            longest = Math.max(longest, Math.max(dp(70), rs[i] * 1.3f));
        }
        double[] img = {imageRect.left, imageRect.top, imageRect.right, imageRect.bottom};
        arrowAngles = ArrowLayout.arrange(xs, ys, rs, img, getWidth(), getHeight(), dp(17), longest, dp(20));
        layoutDirty = false;
    }

    private void drawArrow(Canvas canvas, float x, float y, float r, double angle) {
        float ux = (float) Math.cos(angle);
        float uy = (float) Math.sin(angle);
        float bob = (float) Math.sin(phase * Math.PI * 2) * dp(7);
        float gap = r + dp(10) + bob;
        float tipX = x + ux * gap;
        float tipY = y + uy * gap;
        float arrowLen = Math.max(dp(70), r * 1.3f);
        float head = dp(26);
        float halfHead = dp(20);
        float shaft = dp(8);
        // 화살표 모양: 끝(tip)에서 바깥쪽(u 방향)으로 뻗음
        float px = -uy; // 수직 방향
        float py = ux;
        float hbX = tipX + ux * head;
        float hbY = tipY + uy * head;
        float tailX = tipX + ux * arrowLen;
        float tailY = tipY + uy * arrowLen;
        arrow.reset();
        arrow.moveTo(tipX, tipY);
        arrow.lineTo(hbX + px * halfHead, hbY + py * halfHead);
        arrow.lineTo(hbX + px * shaft, hbY + py * shaft);
        arrow.lineTo(tailX + px * shaft, tailY + py * shaft);
        arrow.lineTo(tailX - px * shaft, tailY - py * shaft);
        arrow.lineTo(hbX - px * shaft, hbY - py * shaft);
        arrow.lineTo(hbX - px * halfHead, hbY - py * halfHead);
        arrow.close();
        canvas.drawPath(arrow, arrowStroke);
        canvas.drawPath(arrow, arrowFill);
    }

    private float cx(GuideManifest.Mark m) {
        return imageRect.left + m.x * imageRect.width();
    }

    private float cy(GuideManifest.Mark m) {
        return imageRect.top + m.y * imageRect.height();
    }

    private float dp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }
}
