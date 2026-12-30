package com.honeyappa.photoframe;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.AttributeSet;
import android.util.TypedValue;
import android.view.View;
import android.view.animation.LinearInterpolator;

import com.honeyappa.photoframe.guide.ArrowLayout;
import com.honeyappa.photoframe.guide.GuideManifest;
import com.honeyappa.photoframe.guide.MarkColors;

import java.util.ArrayList;
import java.util.List;

/**
 * 사진 위 "여기를 누르세요" 표시: 색깔 화살표와 그 꼬리에 붙은 이름표("음량")만으로 가리킵니다.
 * 표시가 여러 개면 색으로 구분합니다(노랑, 파랑, 분홍…). 화살표는 살짝 앞뒤로 움직여 눈에 띄게 합니다.
 * 사진(fitCenter)과 같은 크기로 겹쳐 놓고 원본 사진의 가로·세로를 알려 주면 위치를 맞춥니다.
 */
public class MarkView extends View {

    private static final int OUTLINE = Color.argb(220, 0, 0, 0);
    private static final int INK = Color.rgb(0x1C, 0x1A, 0x17);

    private final Paint arrowFill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arrowStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint labelFill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint labelStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint textPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final Path arrow = new Path();
    private final RectF imageRect = new RectF();
    private final RectF box = new RectF();
    private final List<GuideManifest.Mark> marks = new ArrayList<>();

    private int imageW;
    private int imageH;
    private float phase;
    private ValueAnimator pulse;

    // 크기나 표시가 바뀔 때만 다시 계산하는 배치
    private boolean layoutDirty = true;
    private double[] arrowAngles = new double[0];
    private String[] labelText = new String[0];
    private double[] labelW = new double[0];
    private double[] labelH = new double[0];

    public MarkView(Context context) {
        this(context, null);
    }

    public MarkView(Context context, AttributeSet attrs) {
        super(context, attrs);
        arrowFill.setStyle(Paint.Style.FILL);
        arrowStroke.setStyle(Paint.Style.STROKE);
        arrowStroke.setColor(OUTLINE);
        arrowStroke.setStrokeJoin(Paint.Join.ROUND);
        arrowStroke.setStrokeWidth(dp(3.5f));
        labelFill.setStyle(Paint.Style.FILL);
        labelStroke.setStyle(Paint.Style.STROKE);
        labelStroke.setColor(OUTLINE);
        labelStroke.setStrokeWidth(dp(3));
        textPaint.setColor(INK);
        textPaint.setTypeface(Typeface.DEFAULT_BOLD);
        textPaint.setTextSize(dp(24));
        textPaint.setTextAlign(Paint.Align.CENTER);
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

    // 화살표·이름표 크기
    private float minR() {
        return dp(12);
    }

    private float gap() {
        return dp(12); // 버튼 가장자리에서 dp(4) + 움직임 dp(0~8)
    }

    private float arrowLen() {
        return dp(70);
    }

    private float half() {
        return dp(20);
    }

    private float pad() {
        return dp(4);
    }

    private float radius(GuideManifest.Mark m, float shortSide) {
        return Math.max(minR(), m.r * shortSide);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        if (marks.isEmpty() || imageRect.isEmpty()) return;
        float shortSide = Math.min(imageRect.width(), imageRect.height());
        if (layoutDirty || arrowAngles.length != marks.size()) layout(shortSide);

        // 화살표를 모두 그린 뒤 이름표(이름표가 다른 화살표에 가려지지 않게)
        for (int i = 0; i < marks.size(); i++) {
            GuideManifest.Mark m = marks.get(i);
            drawArrow(canvas, cx(m), cy(m), radius(m, shortSide), arrowAngles[i], MarkColors.colorFor(m, i));
        }
        Paint.FontMetrics fm = textPaint.getFontMetrics();
        for (int i = 0; i < marks.size(); i++) {
            if (labelText[i].isEmpty()) continue;
            GuideManifest.Mark m = marks.get(i);
            double[] c = ArrowLayout.labelCenter(cx(m), cy(m), radius(m, shortSide), arrowAngles[i],
                    gap(), arrowLen(), labelW[i], labelH[i], pad());
            float hw = (float) labelW[i] / 2f;
            float hh = (float) labelH[i] / 2f;
            // 직접 고른 방향 때문에 화면 밖으로 나가면 안쪽으로 당겨 넣습니다.
            c[0] = clampTo(c[0], hw + dp(2), getWidth() - hw - dp(2));
            c[1] = clampTo(c[1], hh + dp(2), getHeight() - hh - dp(2));
            box.set((float) c[0] - hw, (float) c[1] - hh, (float) c[0] + hw, (float) c[1] + hh);
            labelFill.setColor(MarkColors.colorFor(m, i));
            canvas.drawRoundRect(box, hh, hh, labelStroke);
            canvas.drawRoundRect(box, hh, hh, labelFill);
            float baseline = (float) c[1] - (fm.ascent + fm.descent) / 2f;
            canvas.drawText(labelText[i], (float) c[0], baseline, textPaint);
        }
    }

    /** 이름표 크기를 재고 화살표 방향을 정합니다(ArrowLayout: 웹 제작기와 같은 규칙). */
    private void layout(float shortSide) {
        int n = marks.size();
        double[] xs = new double[n];
        double[] ys = new double[n];
        double[] rs = new double[n];
        labelText = new String[n];
        labelW = new double[n];
        labelH = new double[n];
        Paint.FontMetrics fm = textPaint.getFontMetrics();
        float textH = fm.descent - fm.ascent;
        float maxText = Math.max(dp(80), getWidth() * 0.4f);
        for (int i = 0; i < n; i++) {
            GuideManifest.Mark m = marks.get(i);
            xs[i] = cx(m);
            ys[i] = cy(m);
            rs[i] = radius(m, shortSide);
            String t = m.label == null ? "" : m.label.trim();
            if (!t.isEmpty()) {
                t = TextUtils.ellipsize(t, textPaint, maxText, TextUtils.TruncateAt.END).toString();
                labelW[i] = textPaint.measureText(t) + dp(28);
                labelH[i] = textH + dp(12);
            }
            labelText[i] = t;
        }
        double[] fixed = new double[n];
        for (int i = 0; i < n; i++) {
            float f = marks.get(i).fromDeg;
            fixed[i] = Float.isNaN(f) ? Double.NaN : Math.toRadians(f);
        }
        double[] img = {imageRect.left, imageRect.top, imageRect.right, imageRect.bottom};
        arrowAngles = ArrowLayout.arrange(xs, ys, rs, img, getWidth(), getHeight(),
                gap(), arrowLen(), half(), labelW, labelH, pad(), fixed);
        layoutDirty = false;
    }

    private void drawArrow(Canvas canvas, float x, float y, float r, double angle, int color) {
        float ux = (float) Math.cos(angle);
        float uy = (float) Math.sin(angle);
        // 버튼 가장자리 바로 앞까지 다가갔다 물러나기를 반복(0~8dp)
        float bob = (float) (Math.sin(phase * Math.PI * 2) + 1) / 2f * dp(8);
        float tipDist = r + dp(4) + bob;
        float tipX = x + ux * tipDist;
        float tipY = y + uy * tipDist;
        // 꼬리는 제자리(이름표에 딱 붙어 있게): 끝이 움직이는 만큼 화살표 길이가 줄었다 늘었다 합니다.
        float len = arrowLen() + (gap() - dp(4)) - bob;
        float head = dp(28);
        float halfHead = half();
        float shaft = dp(8);
        float px = -uy; // 수직 방향
        float py = ux;
        float hbX = tipX + ux * head;
        float hbY = tipY + uy * head;
        float tailX = tipX + ux * len;
        float tailY = tipY + uy * len;
        arrow.reset();
        arrow.moveTo(tipX, tipY);
        arrow.lineTo(hbX + px * halfHead, hbY + py * halfHead);
        arrow.lineTo(hbX + px * shaft, hbY + py * shaft);
        arrow.lineTo(tailX + px * shaft, tailY + py * shaft);
        arrow.lineTo(tailX - px * shaft, tailY - py * shaft);
        arrow.lineTo(hbX - px * shaft, hbY - py * shaft);
        arrow.lineTo(hbX - px * halfHead, hbY - py * halfHead);
        arrow.close();
        arrowFill.setColor(color);
        canvas.drawPath(arrow, arrowStroke);
        canvas.drawPath(arrow, arrowFill);
    }

    private static double clampTo(double v, double lo, double hi) {
        return hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v));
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
