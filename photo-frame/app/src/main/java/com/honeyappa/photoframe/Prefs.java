package com.honeyappa.photoframe;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.preference.PreferenceManager;

import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.TreeSet;

import com.honeyappa.photoframe.guide.GuideNames;

/**
 * 설정값을 한곳에서 읽는 도우미.
 * 기본값은 res/xml/preferences.xml 의 android:defaultValue 와 반드시 같아야 합니다.
 */
@SuppressWarnings("deprecation") // android.preference 는 API 29부터 deprecated 지만 21~35 모두에서 동작합니다.
final class Prefs {

    static final String KEY_ALBUMS = "albums";
    static final String KEY_ORDER = "order";
    static final String KEY_INTERVAL = "interval";
    static final String KEY_TRANSITION = "transition";
    static final String KEY_FIT = "fit";
    static final String KEY_SHOW_CLOCK = "show_clock";
    static final String KEY_SHOW_DATE = "show_date";
    static final String KEY_SHOW_PHOTO_DATE = "show_photo_date";
    static final String KEY_CLOCK_POSITION = "clock_position";
    static final String KEY_NIGHT_ENABLED = "night_enabled";
    static final String KEY_NIGHT_START = "night_start";
    static final String KEY_NIGHT_END = "night_end";
    static final String KEY_NIGHT_ACTION = "night_action";
    static final String KEY_BRIGHTNESS = "brightness";
    static final String KEY_KEEP_ON = "keep_on";
    static final String KEY_START_ON_BOOT = "start_on_boot";
    static final String KEY_ORIENTATION = "orientation";
    static final String KEY_GUIDE_ENABLED = "guide_enabled";
    static final String KEY_GUIDE_FOLDER = "guide_folder";
    static final String KEY_GUIDE_API_KEY = "guide_api_key";
    static final String KEY_GUIDE_INTERVAL = "guide_interval";
    static final String KEY_GUIDE_AUTOPLAY = "guide_autoplay";
    static final String KEY_GUIDE_VOLUME = "guide_volume";

    // 내부 상태(설정 화면에 보이지 않음)
    static final String KEY_LAST_PHOTO_ID = "_last_photo_id";
    static final String KEY_LAST_CRASH_AT = "_last_crash_at";
    static final String KEY_GUIDE_LAST_CHECK = "_guide_last_check";
    static final String KEY_GUIDE_LAST_ERROR = "_guide_last_error";

    static final String ORDER_SHUFFLE = "shuffle";
    static final String ORDER_NEWEST = "newest";
    static final String ORDER_OLDEST = "oldest";
    static final String ORDER_NAME = "name";

    static final String TRANSITION_FADE = "fade";
    static final String TRANSITION_KEN_BURNS = "kenburns";
    static final String TRANSITION_NONE = "none";

    static final String FIT_BLUR = "blur";
    static final String FIT_FILL = "fill";
    static final String FIT_BLACK = "black";

    static final String NIGHT_DIM = "dim";
    static final String NIGHT_OFF = "off";

    static final String KEEP_ALWAYS = "always";
    static final String KEEP_CHARGING = "charging";

    static final String ORIENTATION_LANDSCAPE = "landscape";
    static final String ORIENTATION_PORTRAIT = "portrait";
    static final String ORIENTATION_AUTO = "auto";

    private final SharedPreferences sp;

    Prefs(Context context) {
        sp = PreferenceManager.getDefaultSharedPreferences(context);
    }

    static void ensureDefaults(Context context) {
        PreferenceManager.setDefaultValues(context, R.xml.preferences, false);
    }

    SharedPreferences raw() {
        return sp;
    }

    Set<String> albums() {
        Set<String> s = sp.getStringSet(KEY_ALBUMS, null);
        // getStringSet 이 돌려준 Set 은 수정하면 안 되므로 복사합니다.
        return s == null ? Collections.<String>emptySet() : new HashSet<>(s);
    }

    String order() {
        return sp.getString(KEY_ORDER, ORDER_SHUFFLE);
    }

    long intervalMillis() {
        int seconds = parseInt(sp.getString(KEY_INTERVAL, "20"), 20);
        return Math.max(3, seconds) * 1000L;
    }

    String transition() {
        return sp.getString(KEY_TRANSITION, TRANSITION_FADE);
    }

    String fit() {
        return sp.getString(KEY_FIT, FIT_BLUR);
    }

    boolean showClock() {
        return sp.getBoolean(KEY_SHOW_CLOCK, true);
    }

    boolean showDate() {
        return sp.getBoolean(KEY_SHOW_DATE, true);
    }

    boolean showPhotoDate() {
        return sp.getBoolean(KEY_SHOW_PHOTO_DATE, false);
    }

    boolean clockOnRight() {
        return "right".equals(sp.getString(KEY_CLOCK_POSITION, "left"));
    }

    boolean nightEnabled() {
        return sp.getBoolean(KEY_NIGHT_ENABLED, false);
    }

    int nightStartMinute() {
        return parseInt(sp.getString(KEY_NIGHT_START, "1380"), 23 * 60);
    }

    int nightEndMinute() {
        return parseInt(sp.getString(KEY_NIGHT_END, "420"), 7 * 60);
    }

    String nightAction() {
        return sp.getString(KEY_NIGHT_ACTION, NIGHT_DIM);
    }

    /** 0~100, 또는 시스템 밝기를 따를 때 -1. */
    int brightnessPercent() {
        return parseInt(sp.getString(KEY_BRIGHTNESS, "-1"), -1);
    }

    String keepOn() {
        return sp.getString(KEY_KEEP_ON, KEEP_ALWAYS);
    }

    boolean startOnBoot() {
        return sp.getBoolean(KEY_START_ON_BOOT, true);
    }

    String orientation() {
        return sp.getString(KEY_ORIENTATION, ORIENTATION_LANDSCAPE);
    }

    /** 액자·안내 화면이 함께 쓰는 화면 방향. */
    int requestedOrientation() {
        String o = orientation();
        if (ORIENTATION_PORTRAIT.equals(o)) return ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT;
        if (ORIENTATION_AUTO.equals(o)) return ActivityInfo.SCREEN_ORIENTATION_FULL_USER;
        return ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
    }

    // ---- 원격 안내(구글 드라이브)

    boolean guideEnabled() {
        return sp.getBoolean(KEY_GUIDE_ENABLED, false);
    }

    /** 설정에 넣은 폴더 링크에서 꺼낸 폴더 ID. 올바르지 않으면 null. */
    String guideFolderId() {
        return GuideNames.folderIdFrom(sp.getString(KEY_GUIDE_FOLDER, ""));
    }

    String guideApiKey() {
        return sp.getString(KEY_GUIDE_API_KEY, "").trim();
    }

    /** 켜져 있고 폴더·키가 모두 들어 있으면 true. */
    boolean guideReady() {
        return guideEnabled() && guideFolderId() != null && !guideApiKey().isEmpty();
    }

    long guideIntervalMillis() {
        int minutes = parseInt(sp.getString(KEY_GUIDE_INTERVAL, "1"), 1);
        return Math.max(1, minutes) * 60_000L;
    }

    boolean guideAutoplay() {
        return sp.getBoolean(KEY_GUIDE_AUTOPLAY, true);
    }

    boolean guideVolumeBoost() {
        return sp.getBoolean(KEY_GUIDE_VOLUME, true);
    }

    long guideLastCheck() {
        return sp.getLong(KEY_GUIDE_LAST_CHECK, 0L);
    }

    String guideLastError() {
        return sp.getString(KEY_GUIDE_LAST_ERROR, null);
    }

    void setGuideCheckResult(long when, String error) {
        SharedPreferences.Editor e = sp.edit().putLong(KEY_GUIDE_LAST_CHECK, when);
        if (error == null) e.remove(KEY_GUIDE_LAST_ERROR);
        else e.putString(KEY_GUIDE_LAST_ERROR, error);
        e.apply();
    }

    long lastPhotoId() {
        return sp.getLong(KEY_LAST_PHOTO_ID, -1L);
    }

    void setLastPhotoId(long id) {
        sp.edit().putLong(KEY_LAST_PHOTO_ID, id).apply();
    }

    /** 사진 목록을 다시 불러와야 하는지 판단할 때 쓰는 "목록 서명". */
    String librarySignature() {
        return new TreeSet<>(albums()).toString() + "|" + order();
    }

    static int parseInt(String s, int fallback) {
        if (s == null) return fallback;
        try {
            return Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }
}
