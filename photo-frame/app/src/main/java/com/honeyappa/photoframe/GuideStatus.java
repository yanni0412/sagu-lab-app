package com.honeyappa.photoframe;

import android.content.Context;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/** "마지막 확인: 오후 3:01 · 잘 연결되어 있어요" 같은 상태 문장. */
final class GuideStatus {

    private GuideStatus() {
    }

    static String describe(Context c, Prefs prefs) {
        if (!prefs.guideEnabled()) return c.getString(R.string.guide_status_off);
        if (prefs.guideFolderId() == null) return c.getString(R.string.guide_err_no_folder);
        if (prefs.guideApiKey().isEmpty()) return c.getString(R.string.guide_err_no_key);
        long last = prefs.guideLastCheck();
        if (last <= 0) return c.getString(R.string.guide_status_never);
        String when = formatWhen(last);
        String err = prefs.guideLastError();
        return err == null
                ? c.getString(R.string.guide_status_ok, when)
                : c.getString(R.string.guide_status_error, when, err);
    }

    static String formatWhen(long millis) {
        Calendar then = Calendar.getInstance();
        then.setTimeInMillis(millis);
        Calendar now = Calendar.getInstance();
        boolean sameDay = then.get(Calendar.YEAR) == now.get(Calendar.YEAR)
                && then.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR);
        String pattern = sameDay ? "a h:mm" : "M월 d일 a h:mm";
        return new SimpleDateFormat(pattern, Locale.KOREAN).format(new Date(millis));
    }
}
