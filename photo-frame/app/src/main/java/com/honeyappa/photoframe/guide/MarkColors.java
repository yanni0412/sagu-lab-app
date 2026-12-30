package com.honeyappa.photoframe.guide;

import java.util.Locale;

/**
 * 표시(화살표+이름표) 색. 여러 개를 한 사진에 놓을 때 색으로 구분합니다.
 * 모두 밝은 색이라 그 위에 짙은 글씨를 쓰고, 검은 테두리를 둘러 어떤 사진에서도 보이게 합니다.
 * 웹 제작기(guide-maker/index.html)의 PALETTE 와 같은 순서·같은 값입니다.
 */
public final class MarkColors {

    /** 노랑, 파랑, 분홍, 초록, 주황, 보라, 하양, 청록 */
    public static final int[] PALETTE = {
            0xFFFFD54F, 0xFF64B5F6, 0xFFF48FB1, 0xFF9CCC65,
            0xFFFFB74D, 0xFFCE93D8, 0xFFFFFFFF, 0xFF4DD0C4,
    };

    private MarkColors() {
    }

    /** 표시에 정해진 색이 있으면 그 색, 없으면 순서대로 팔레트 색. */
    public static int colorFor(GuideManifest.Mark m, int index) {
        if (m != null && m.color != 0) return m.color;
        return PALETTE[Math.abs(index) % PALETTE.length];
    }

    /** "#RRGGBB" → 불투명 색. 형식이 다르면 0(= 팔레트 색 사용). */
    public static int parse(String hex) {
        if (hex == null) return 0;
        String h = hex.trim();
        if (!h.matches("#[0-9A-Fa-f]{6}")) return 0;
        return 0xFF000000 | Integer.parseInt(h.substring(1), 16);
    }

    public static String toHex(int color) {
        return String.format(Locale.ROOT, "#%06X", color & 0xFFFFFF);
    }
}
