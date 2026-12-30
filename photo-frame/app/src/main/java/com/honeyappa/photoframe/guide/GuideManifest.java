package com.honeyappa.photoframe.guide;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

/**
 * 안내 묶음(.guide.zip) 안의 guide.json 내용.
 *
 * <pre>
 * {
 *   "format": "photoframe-guide", "version": 1,
 *   "title": "TV 외부입력 바꾸기",
 *   "steps": [
 *     { "image": "step1.jpg", "text": "빨간 버튼을 누르세요",
 *       "marks": [ { "x": 0.52, "y": 0.31, "r": 0.08, "label": "음량", "color": "#FFD54F" } ],
 *       "audio": "step1.webm", "seconds": 6 }
 *   ]
 * }
 * </pre>
 * x, y 는 사진 가로·세로에 대한 비율(0~1), r 은 버튼 반지름(사진의 짧은 변에 대한 비율)으로
 * 화살표 끝이 그 가장자리에서 멈춥니다. label(선택)은 화살표 꼬리에 붙는 이름표, color(선택)는 "#RRGGBB",
 * from(선택)은 화살표가 오는 쪽(도, 0 = 오른쪽, 90 = 아래). from 이 없으면 액자가 알아서 정합니다.
 */
public final class GuideManifest {

    public static final String FILE_NAME = "guide.json";
    public static final String FORMAT = "photoframe-guide";
    public static final int MAX_STEPS = 50;
    public static final int MAX_MARKS = 10;
    public static final int MAX_TEXT = 400;
    public static final int MAX_LABEL = 20;

    public static final class Mark {
        public final float x;
        public final float y;
        public final float r;
        /** 화살표 꼬리에 붙는 이름표("음량"). 없으면 빈 문자열. */
        public final String label;
        /** 표시 색(불투명 ARGB). 0 이면 순서대로 팔레트 색(MarkColors). */
        public final int color;
        /** 화살표가 오는 쪽(도, 0~360). NaN 이면 자동. */
        public final float fromDeg;

        public Mark(float x, float y, float r) {
            this(x, y, r, "", 0, Float.NaN);
        }

        public Mark(float x, float y, float r, String label, int color) {
            this(x, y, r, label, color, Float.NaN);
        }

        public Mark(float x, float y, float r, String label, int color, float fromDeg) {
            this.x = x;
            this.y = y;
            this.r = r;
            this.label = label == null ? "" : label;
            this.color = color;
            this.fromDeg = fromDeg;
        }
    }

    public static final class Step {
        public final String image;   // 없으면 null(글자만 있는 단계)
        public final String text;
        public final String audio;   // 녹음이 없으면 null
        public final int seconds;    // 0 이면 자동 계산
        public final List<Mark> marks;

        Step(String image, String text, String audio, int seconds, List<Mark> marks) {
            this.image = image;
            this.text = text;
            this.audio = audio;
            this.seconds = seconds;
            this.marks = Collections.unmodifiableList(marks);
        }
    }

    public final String title;
    public final boolean speak;
    public final List<Step> steps;

    GuideManifest(String title, boolean speak, List<Step> steps) {
        this.title = title;
        this.speak = speak;
        this.steps = Collections.unmodifiableList(steps);
    }

    /** 사진 한 장(또는 글자)만 있는 간단한 안내를 만듭니다. 드라이브에 올린 사진용. */
    public static GuideManifest single(String title, String image, String text) {
        List<Step> steps = new ArrayList<>();
        steps.add(new Step(image, text == null ? "" : text, null, 0, new ArrayList<Mark>()));
        return new GuideManifest(title, true, steps);
    }

    /**
     * @param files 압축에서 실제로 나온 파일 이름들. 없는 파일을 가리키는 단계는 오류로 봅니다.
     */
    public static GuideManifest parse(String json, Set<String> files) throws GuideException {
        try {
            JSONObject o = new JSONObject(json);
            String format = o.optString("format", FORMAT);
            if (!FORMAT.equals(format)) throw new GuideException("안내 파일 형식이 아니에요: " + format);
            int version = o.optInt("version", 1);
            if (version > 1) throw new GuideException("더 새 버전의 안내예요. 액자 앱을 업데이트해 주세요.");
            String title = clip(o.optString("title", ""), 80);
            boolean speak = o.optBoolean("speak", true);
            JSONArray arr = o.optJSONArray("steps");
            if (arr == null || arr.length() == 0) throw new GuideException("안내에 단계가 없어요.");
            List<Step> steps = new ArrayList<>();
            for (int i = 0; i < arr.length() && i < MAX_STEPS; i++) {
                JSONObject s = arr.getJSONObject(i);
                String image = fileRef(s, "image", files);
                String audio = fileRef(s, "audio", files);
                String text = clip(s.optString("text", ""), MAX_TEXT);
                if (image == null && text.isEmpty()) continue; // 비어 있는 단계는 건너뜀
                int seconds = Math.max(0, Math.min(600, s.optInt("seconds", 0)));
                List<Mark> marks = new ArrayList<>();
                JSONArray ma = s.optJSONArray("marks");
                if (ma != null && image != null) {
                    for (int j = 0; j < ma.length() && j < MAX_MARKS; j++) {
                        JSONObject m = ma.optJSONObject(j);
                        if (m == null) continue;
                        marks.add(new Mark(
                                clamp((float) m.optDouble("x", 0.5), 0f, 1f),
                                clamp((float) m.optDouble("y", 0.5), 0f, 1f),
                                clamp((float) m.optDouble("r", 0.08), 0.01f, 0.5f),
                                clip(oneLine(m.optString("label", "")), MAX_LABEL),
                                MarkColors.parse(m.optString("color", "")),
                                fromDegrees(m)));
                    }
                }
                steps.add(new Step(image, text, audio, seconds, marks));
            }
            if (steps.isEmpty()) throw new GuideException("보여 줄 단계가 없어요.");
            return new GuideManifest(title, speak, steps);
        } catch (JSONException e) {
            throw new GuideException("안내 파일을 읽지 못했어요(guide.json 오류).");
        }
    }

    /** 단계가 머무는 시간(밀리초). 녹음·기계 음성이 끝나는 시간과 별도로, 최소 이만큼은 보여 줍니다. */
    public static long dwellMillis(Step s) {
        if (s.seconds > 0) return s.seconds * 1000L;
        // 글자를 천천히 읽는 속도(초당 약 4글자) + 버튼을 찾아 누를 여유
        long readMs = Math.round(s.text.length() / 4.0 * 1000);
        return Math.max(6000L, Math.min(30000L, readMs + 4000L));
    }

    private static String fileRef(JSONObject s, String key, Set<String> files) throws GuideException {
        String v = s.optString(key, "");
        if (v.isEmpty() || "null".equals(v)) return null;
        if (!GuideNames.isSafeEntryName(v) || !files.contains(v)) {
            throw new GuideException("안내 묶음에 파일이 빠져 있어요: " + v);
        }
        return v;
    }

    /** "from": 숫자(도)면 0~360 으로, 없거나 숫자가 아니면 NaN(자동). */
    private static float fromDegrees(JSONObject m) {
        if (!m.has("from") || m.isNull("from")) return Float.NaN;
        double d = m.optDouble("from", Double.NaN);
        if (Double.isNaN(d) || Double.isInfinite(d)) return Float.NaN;
        double t = d % 360;
        return (float) (t < 0 ? t + 360 : t);
    }

    /** 줄바꿈·탭 같은 공백을 한 칸으로(이름표는 한 줄). */
    private static String oneLine(String s) {
        return s == null ? "" : s.replaceAll("\\s+", " ");
    }

    private static String clip(String s, int max) {
        String t = s == null ? "" : s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static float clamp(float v, float lo, float hi) {
        if (Float.isNaN(v)) return lo;
        return v < lo ? lo : (v > hi ? hi : v);
    }
}
