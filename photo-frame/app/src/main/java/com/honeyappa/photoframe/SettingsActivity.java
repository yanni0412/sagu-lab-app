package com.honeyappa.photoframe;

import android.Manifest;
import android.app.ActionBar;
import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.preference.ListPreference;
import android.preference.MultiSelectListPreference;
import android.preference.Preference;
import android.preference.PreferenceFragment;
import android.view.MenuItem;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 액자 설정 화면. 안드로이드 기본 설정 화면 모양을 그대로 써서 가볍고 익숙합니다. */
@SuppressWarnings("deprecation") // android.preference: API 21~35 모두에서 동작
public class SettingsActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ActionBar bar = getActionBar();
        if (bar != null) bar.setDisplayHomeAsUpEnabled(true);
        if (savedInstanceState == null) {
            getFragmentManager().beginTransaction()
                    .replace(android.R.id.content, new SettingsFragment())
                    .commit();
        }
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == android.R.id.home) {
            finish();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    public static class SettingsFragment extends PreferenceFragment
            implements SharedPreferences.OnSharedPreferenceChangeListener {

        private final Handler handler = new Handler(Looper.getMainLooper());
        private final List<PhotoLibrary.Album> albums = new ArrayList<>();
        private boolean albumsLoaded;

        @Override
        public void onCreate(Bundle savedInstanceState) {
            super.onCreate(savedInstanceState);
            addPreferencesFromResource(R.xml.preferences);
            setUpTimeList(Prefs.KEY_NIGHT_START);
            setUpTimeList(Prefs.KEY_NIGHT_END);
            setUpVersion();
            loadAlbums();
        }

        @Override
        public void onResume() {
            super.onResume();
            getPreferenceManager().getSharedPreferences().registerOnSharedPreferenceChangeListener(this);
            updateAllSummaries();
        }

        @Override
        public void onPause() {
            getPreferenceManager().getSharedPreferences().unregisterOnSharedPreferenceChangeListener(this);
            super.onPause();
        }

        @Override
        public void onSharedPreferenceChanged(SharedPreferences sp, String key) {
            if (key == null) return;
            Preference p = findPreference(key);
            if (p != null) updateSummary(p);
        }

        /** 밤 시작/끝 시간: 30분 간격으로 48개 선택지를 만듭니다. */
        private void setUpTimeList(String key) {
            ListPreference p = (ListPreference) findPreference(key);
            if (p == null) return;
            int count = NightSchedule.MINUTES_PER_DAY / 30;
            CharSequence[] labels = new CharSequence[count];
            CharSequence[] values = new CharSequence[count];
            for (int i = 0; i < count; i++) {
                int minute = i * 30;
                labels[i] = NightSchedule.label(minute);
                values[i] = String.valueOf(minute);
            }
            p.setEntries(labels);
            p.setEntryValues(values);
        }

        private void setUpVersion() {
            Preference p = findPreference("version");
            if (p == null) return;
            try {
                PackageInfo info = getActivity().getPackageManager()
                        .getPackageInfo(getActivity().getPackageName(), 0);
                p.setSummary(info.versionName);
            } catch (PackageManager.NameNotFoundException ignored) {
            }
        }

        private void loadAlbums() {
            final MultiSelectListPreference p = (MultiSelectListPreference) findPreference(Prefs.KEY_ALBUMS);
            if (p == null) return;
            if (!hasPhotoPermission()) {
                p.setEnabled(false);
                p.setSummary(R.string.pref_albums_need_permission);
                return;
            }
            p.setEnabled(false);
            p.setSummary(R.string.pref_albums_loading);
            final android.content.ContentResolver cr = getActivity().getContentResolver();
            new Thread(new Runnable() {
                @Override
                public void run() {
                    final List<PhotoLibrary.Album> list = PhotoLibrary.queryAlbums(cr);
                    handler.post(new Runnable() {
                        @Override
                        public void run() {
                            if (getActivity() == null) return;
                            albums.clear();
                            albums.addAll(list);
                            albumsLoaded = true;
                            CharSequence[] labels = new CharSequence[list.size()];
                            CharSequence[] values = new CharSequence[list.size()];
                            for (int i = 0; i < list.size(); i++) {
                                PhotoLibrary.Album a = list.get(i);
                                labels[i] = a.name + "  ·  " + a.count + "장";
                                values[i] = a.id;
                            }
                            p.setEntries(labels);
                            p.setEntryValues(values);
                            p.setEnabled(!list.isEmpty());
                            updateSummary(p);
                        }
                    });
                }
            }, "album-loader").start();
        }

        private boolean hasPhotoPermission() {
            if (Build.VERSION.SDK_INT < 23) return true;
            String perm = Build.VERSION.SDK_INT >= 33
                    ? Manifest.permission.READ_MEDIA_IMAGES
                    : Manifest.permission.READ_EXTERNAL_STORAGE;
            if (getActivity().checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) return true;
            return Build.VERSION.SDK_INT >= 34 && getActivity().checkSelfPermission(
                    Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == PackageManager.PERMISSION_GRANTED;
        }

        private void updateAllSummaries() {
            String[] keys = {
                    Prefs.KEY_ALBUMS, Prefs.KEY_ORDER, Prefs.KEY_INTERVAL, Prefs.KEY_TRANSITION, Prefs.KEY_FIT,
                    Prefs.KEY_CLOCK_POSITION, Prefs.KEY_NIGHT_START, Prefs.KEY_NIGHT_END,
                    Prefs.KEY_NIGHT_ACTION, Prefs.KEY_BRIGHTNESS, Prefs.KEY_KEEP_ON, Prefs.KEY_ORIENTATION,
            };
            for (String k : keys) {
                Preference p = findPreference(k);
                if (p != null) updateSummary(p);
            }
        }

        private void updateSummary(Preference p) {
            if (p instanceof ListPreference) {
                CharSequence entry = ((ListPreference) p).getEntry();
                p.setSummary(entry == null ? "" : entry);
            } else if (p instanceof MultiSelectListPreference && albumsLoaded) {
                p.setSummary(albumSummary(((MultiSelectListPreference) p).getValues()));
            }
        }

        private String albumSummary(Set<String> selected) {
            if (albums.isEmpty()) return getString(R.string.pref_albums_none_found);
            if (selected == null || selected.isEmpty()) {
                int total = 0;
                for (PhotoLibrary.Album a : albums) {
                    if (!PhotoLibrary.isScreenshotAlbum(a.name)) total += a.count;
                }
                return getString(R.string.pref_albums_all, total);
            }
            Set<String> chosen = new HashSet<>(selected);
            List<String> names = new ArrayList<>();
            int total = 0;
            for (PhotoLibrary.Album a : albums) {
                if (chosen.contains(a.id)) {
                    names.add(a.name);
                    total += a.count;
                }
            }
            if (names.isEmpty()) return getString(R.string.pref_albums_missing);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < Math.min(2, names.size()); i++) {
                if (i > 0) sb.append(", ");
                sb.append(names.get(i));
            }
            if (names.size() > 2) {
                sb.append(String.format(Locale.KOREAN, " 외 %d개", names.size() - 2));
            }
            sb.append(String.format(Locale.KOREAN, " · %d장", total));
            return sb.toString();
        }
    }
}
