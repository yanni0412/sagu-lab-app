package com.honeyappa.photoframe;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;

import java.io.IOException;
import java.io.InputStream;

/**
 * 사진을 화면 크기에 맞춰 "작게" 읽어 옵니다.
 * 4000×3000 사진을 그대로 읽으면 48MB 가 넘어서 오래된 태블릿은 금방 멈춥니다.
 * 화면(1280×800)에 필요한 만큼만 읽어 4~6MB 정도로 유지합니다.
 */
final class BitmapLoader {

    /** 흐린 배경용 작은 그림의 가로 크기. 작을수록 빠르고 더 흐려집니다. */
    static final int BLUR_WIDTH = 96;

    private BitmapLoader() {
    }

    static final class Result {
        final long photoId;
        final Bitmap photo;
        final Bitmap background; // 흐린 배경 모드가 아니면 null
        final int targetW;
        final int targetH;

        Result(long photoId, Bitmap photo, Bitmap background, int targetW, int targetH) {
            this.photoId = photoId;
            this.photo = photo;
            this.background = background;
            this.targetW = targetW;
            this.targetH = targetH;
        }
    }

    /**
     * @param cover    true 면 화면을 꽉 채우는 크기(잘림), false 면 전체가 보이는 크기
     * @param overscan 켄 번즈(천천히 확대) 효과용 여유 배율. 1.0 이면 여유 없음
     * @return 읽지 못하면 null
     */
    static Result load(ContentResolver cr, PhotoLibrary.Photo p, int targetW, int targetH,
                       boolean cover, float overscan, boolean withBackground) {
        if (targetW <= 0 || targetH <= 0) return null;

        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        if (!decode(cr, p, bounds)) return null;
        int srcW = bounds.outWidth;
        int srcH = bounds.outHeight;
        if (srcW <= 0 || srcH <= 0) return null;

        int rotation = normalizeRotation(p.orientation);
        boolean swap = rotation == 90 || rotation == 270;
        int rotW = swap ? srcH : srcW;
        int rotH = swap ? srcW : srcH;

        float scale = requiredScale(rotW, rotH, targetW, targetH, cover, overscan);
        int sample = sampleSizeFor(scale);

        Bitmap decoded = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inSampleSize = sample;
            o.inPreferredConfig = Bitmap.Config.ARGB_8888;
            try {
                decoded = decodeBitmap(cr, p, o);
                break; // 성공했거나, 메모리 말고 다른 이유로 실패(null)
            } catch (OutOfMemoryError oom) {
                sample *= 2; // 메모리가 부족하면 더 작게 다시 시도
            }
        }
        if (decoded == null) return null;

        Bitmap finalBitmap = rotateAndFit(decoded, rotation, rotW, rotH, scale);
        Bitmap bg = null;
        if (withBackground) {
            try {
                bg = makeBlurredBackground(finalBitmap);
            } catch (OutOfMemoryError ignored) {
                bg = null;
            }
        }
        return new Result(p.id, finalBitmap, bg, targetW, targetH);
    }

    /** 화면에 맞추려면 원본을 몇 배로 줄여야 하는지(1 이하). */
    static float requiredScale(int w, int h, int targetW, int targetH, boolean cover, float overscan) {
        float sx = (float) targetW / w;
        float sy = (float) targetH / h;
        float s = (cover ? Math.max(sx, sy) : Math.min(sx, sy)) * Math.max(1f, overscan);
        return Math.min(1f, s); // 작은 사진을 억지로 키워 읽지는 않습니다.
    }

    /** BitmapFactory 가 빠르게 줄일 수 있는 2의 거듭제곱 배율. 필요한 크기보다 작아지지 않게 고릅니다. */
    static int sampleSizeFor(float scale) {
        int sample = 1;
        if (scale <= 0f) return sample;
        while (sample * 2 <= 1f / scale) sample *= 2;
        return sample;
    }

    static int normalizeRotation(int degrees) {
        int r = ((degrees % 360) + 360) % 360;
        if (r == 90 || r == 180 || r == 270) return r;
        return 0;
    }

    private static Bitmap rotateAndFit(Bitmap decoded, int rotation, int rotW, int rotH, float scale) {
        int wantW = Math.max(1, Math.round(rotW * scale));
        int curW = (rotation == 90 || rotation == 270) ? decoded.getHeight() : decoded.getWidth();
        float extra = (float) wantW / curW;
        boolean needScale = extra < 0.95f; // 5% 이상 크면 정확한 크기로 줄여 메모리를 아낍니다.
        if (rotation == 0 && !needScale) return decoded;
        Matrix m = new Matrix();
        if (rotation != 0) m.postRotate(rotation);
        if (needScale) m.postScale(extra, extra);
        try {
            Bitmap out = Bitmap.createBitmap(decoded, 0, 0, decoded.getWidth(), decoded.getHeight(), m, true);
            if (out != decoded) decoded.recycle();
            return out;
        } catch (OutOfMemoryError oom) {
            return decoded; // 회전에 실패해도 사진은 보여 줍니다.
        }
    }

    /** 사진을 아주 작게 줄인 뒤 흐리게 만듭니다. 화면에 늘려 그리면 부드러운 배경이 됩니다. */
    static Bitmap makeBlurredBackground(Bitmap src) {
        int w = BLUR_WIDTH;
        int h = Math.max(1, Math.round((float) src.getHeight() * w / src.getWidth()));
        Bitmap small = Bitmap.createScaledBitmap(src, w, h, true);
        Bitmap mutable = small.isMutable() ? small : small.copy(Bitmap.Config.ARGB_8888, true);
        if (mutable != small) small.recycle();
        int[] px = new int[w * h];
        mutable.getPixels(px, 0, w, 0, 0, w, h);
        Blur.boxBlur(px, w, h, 4, 3);
        mutable.setPixels(px, 0, w, 0, 0, w, h);
        return mutable;
    }

    private static boolean decode(ContentResolver cr, PhotoLibrary.Photo p, BitmapFactory.Options o) {
        InputStream in = null;
        try {
            in = cr.openInputStream(p.uri());
            if (in == null) return false;
            BitmapFactory.decodeStream(in, null, o);
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            closeQuietly(in);
        }
    }

    /** 실제 픽셀 읽기. 실패하면 null. (메모리 부족 OutOfMemoryError 는 호출한 쪽에서 처리) */
    private static Bitmap decodeBitmap(ContentResolver cr, PhotoLibrary.Photo p, BitmapFactory.Options o) {
        InputStream in = null;
        try {
            in = cr.openInputStream(p.uri());
            if (in == null) return null;
            return BitmapFactory.decodeStream(in, null, o);
        } catch (IOException | RuntimeException e) {
            return null;
        } finally {
            closeQuietly(in);
        }
    }

    private static void closeQuietly(InputStream in) {
        if (in == null) return;
        try {
            in.close();
        } catch (IOException ignored) {
        }
    }
}
