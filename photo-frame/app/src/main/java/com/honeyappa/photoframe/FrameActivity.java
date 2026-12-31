package com.honeyappa.photoframe;

import android.Manifest;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.ContentObserver;
import android.graphics.Color;
import android.graphics.Point;
import android.graphics.PorterDuff;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.LinearInterpolator;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import com.honeyappa.photoframe.guide.GuideAutoplay;
import com.honeyappa.photoframe.guide.GuideStore;

/**
 * 액자 화면. 사진을 꽉 찬 화면으로 하나씩 넘겨 보여 줍니다.
 *
 * 조작: 화면 한 번 누르기 = 메뉴 보이기/숨기기, 좌우로 밀기 = 이전/다음 사진.
 */
@SuppressWarnings("deprecation") // 오래된 기기(API 21~26)용 창 플래그와 화면 숨김 플래그를 씁니다.
public class FrameActivity extends Activity {

    private static final long TRANSITION_MS = 1200;
    private static final long CONTROLS_VISIBLE_MS = 5000;
    private static final long NIGHT_PEEK_MS = 5 * 60 * 1000L;
    private static final long LIBRARY_MAX_AGE_MS = 60 * 60 * 1000L;
    private static final float KEN_BURNS_ZOOM = 1.12f;
    private static final int REQ_PHOTO_PERMISSION = 1;
    private static final String KEY_ASKED_PERMISSION = "_asked_permission";
    private static final long GUIDE_FIRST_CHECK_MS = 3000;

    private enum State { LOADING, NEED_PERMISSION, EMPTY, FAILED, SHOWING }

    /** 사진 한 장을 담는 층(흐린 배경 + 사진). 두 층을 번갈아 쓰며 겹쳐서 바꿉니다. */
    private static final class Slide {
        final FrameLayout container;
        final ImageView background;
        final ImageView photo;
        long photoId = -1;
        Animator fade;
        Animator motion;

        Slide(FrameLayout container, ImageView background, ImageView photo) {
            this.container = container;
            this.background = background;
            this.photo = photo;
        }
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Random random = new Random();
    private final Playlist playlist = new Playlist(random);
    private final Set<Long> badPhotos = new HashSet<>();
    private final Slide[] slides = new Slide[2];

    private ExecutorService worker;
    private ExecutorService guideWorker;
    private Prefs prefs;

    private View root;
    private FrameLayout stage;
    private View scrimTop;
    private View scrimBottom;
    private LinearLayout clockBox;
    private TextView clockView;
    private TextView dateView;
    private TextView photoDateView;
    private View controls;
    private TextView counterView;
    private ImageButton playButton;
    private View messageBox;
    private TextView messageTitle;
    private TextView messageBody;
    private Button messageButton;
    private TextView guideBadge;
    private ImageButton guideButton;

    private List<PhotoLibrary.Photo> photos = Collections.emptyList();
    private String loadedSignature;
    private long libraryLoadedAt;
    private int cyclesAtLoad;
    private boolean libraryLoading;
    private boolean libraryDirty;

    private int front = 0;
    private State state = State.LOADING;
    private boolean started;
    private boolean destroyed;
    private boolean userPaused;
    private boolean nightActive;
    private boolean nightInitialized;
    private long nightPeekUntil;
    private boolean plugged = true;
    private int consecutiveFailures;
    private int loadToken;
    private int preloadToken;
    private BitmapLoader.Result preloaded;
    private String preloadedKey;
    private String renderKey;
    private int lastW;
    private int lastH;
    private List<GuideStore.Item> unseenGuides = Collections.emptyList();
    private int guideGeneration;

    // 설정값(화면이 다시 보일 때마다 새로 읽음)
    private long intervalMs;
    private String fit;
    private String transition;

    private final Runnable advanceRunnable = new Runnable() {
        @Override
        public void run() {
            advance();
        }
    };

    private final Runnable hideControlsRunnable = new Runnable() {
        @Override
        public void run() {
            setControlsVisible(false);
        }
    };

    private final Runnable guidePollRunnable = new Runnable() {
        @Override
        public void run() {
            pollGuides();
        }
    };

    private final BroadcastReceiver timeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            updateClock();
            evaluateNight();
        }
    };

    private final BroadcastReceiver powerReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            plugged = Intent.ACTION_POWER_CONNECTED.equals(intent.getAction());
            applyPowerState();
        }
    };

    private final ContentObserver mediaObserver = new ContentObserver(handler) {
        @Override
        public void onChange(boolean selfChange) {
            libraryDirty = true; // 새 사진이 들어오면 다음 넘김 때 목록을 새로 읽습니다.
        }
    };

    // ---------------------------------------------------------------- 실행

    static Intent launchIntent(Context context) {
        Intent i = new Intent(context, FrameActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return i;
    }

    static void launch(Context context) {
        try {
            context.startActivity(launchIntent(context));
        } catch (RuntimeException ignored) {
            // 일부 최신 기기는 백그라운드 실행을 막습니다. SM-T536(6.0.1)에서는 정상 동작합니다.
        }
    }

    // ---------------------------------------------------------------- 수명 주기

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = new Prefs(this);
        worker = Executors.newSingleThreadExecutor();
        guideWorker = Executors.newSingleThreadExecutor();
        applyLockScreenFlags();
        setContentView(R.layout.activity_frame);
        bindViews();
        setUpTouch();
    }

    @Override
    protected void onStart() {
        super.onStart();
        started = true;
        readSettings();
        applyOrientation();
        registerReceivers();
        applyClockStyle();
        updateClock();
        evaluateNight();
        ensureLibrary();
        startGuidePolling();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }

    @Override
    protected void onStop() {
        started = false;
        guideGeneration++;
        handler.removeCallbacks(advanceRunnable);
        handler.removeCallbacks(hideControlsRunnable);
        handler.removeCallbacks(guidePollRunnable);
        unregisterReceivers();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        handler.removeCallbacksAndMessages(null);
        worker.shutdownNow();
        guideWorker.shutdownNow();
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // 화면 크기 변화는 root 의 레이아웃 변경 감지에서 처리합니다.
        hideSystemUi();
    }

    // ---------------------------------------------------------------- 화면 구성

    private void bindViews() {
        root = findViewById(R.id.root);
        stage = (FrameLayout) findViewById(R.id.stage);
        slides[0] = new Slide((FrameLayout) findViewById(R.id.slide_a),
                (ImageView) findViewById(R.id.bg_a), (ImageView) findViewById(R.id.photo_a));
        slides[1] = new Slide((FrameLayout) findViewById(R.id.slide_b),
                (ImageView) findViewById(R.id.bg_b), (ImageView) findViewById(R.id.photo_b));
        for (Slide s : slides) {
            // 흐린 배경은 살짝 어둡게 해서 사진이 돋보이게 합니다.
            s.background.setColorFilter(Color.rgb(150, 150, 150), PorterDuff.Mode.MULTIPLY);
        }
        slides[1].container.setAlpha(0f);
        scrimTop = findViewById(R.id.scrim_top);
        scrimBottom = findViewById(R.id.scrim_bottom);
        clockBox = (LinearLayout) findViewById(R.id.clock_box);
        clockView = (TextView) findViewById(R.id.clock);
        dateView = (TextView) findViewById(R.id.date);
        photoDateView = (TextView) findViewById(R.id.photo_date);
        controls = findViewById(R.id.controls);
        counterView = (TextView) findViewById(R.id.counter);
        playButton = (ImageButton) findViewById(R.id.btn_play);
        messageBox = findViewById(R.id.message);
        messageTitle = (TextView) findViewById(R.id.message_title);
        messageBody = (TextView) findViewById(R.id.message_body);
        messageButton = (Button) findViewById(R.id.message_button);
        guideBadge = (TextView) findViewById(R.id.guide_badge);
        guideButton = (ImageButton) findViewById(R.id.btn_guides);
        guideBadge.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openUnseenGuides();
            }
        });
        guideButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                setControlsVisible(false);
                startActivity(new Intent(FrameActivity.this, GuideListActivity.class));
            }
        });

        findViewById(R.id.btn_prev).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pokeControls();
                step(false);
            }
        });
        findViewById(R.id.btn_next).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pokeControls();
                step(true);
            }
        });
        playButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pokeControls();
                togglePause();
            }
        });
        findViewById(R.id.btn_settings).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openSettings();
            }
        });

        root.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) {
                onStageSizeChanged(r - l, b - t);
            }
        });
    }

    private void setUpTouch() {
        final float swipeMin = dp(90);
        final GestureDetector detector = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent e) {
                return true;
            }

            @Override
            public boolean onSingleTapConfirmed(MotionEvent e) {
                onTap();
                return true;
            }

            @Override
            public boolean onFling(MotionEvent e1, MotionEvent e2, float vx, float vy) {
                if (e1 == null || e2 == null || nightActive) return false;
                float dx = e2.getX() - e1.getX();
                float dy = e2.getY() - e1.getY();
                if (Math.abs(dx) > swipeMin && Math.abs(dx) > Math.abs(dy) * 1.5f) {
                    step(dx < 0); // 왼쪽으로 밀면 다음 사진
                    return true;
                }
                return false;
            }
        });
        root.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                return detector.onTouchEvent(event);
            }
        });
    }

    private void applyLockScreenFlags() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT < 27) {
            // 잠금 화면 위에도 보이고, 아침 알람으로 실행될 때 화면을 켭니다.
            // (API 27 이상은 매니페스트의 showWhenLocked / turnScreenOn 이 처리)
            w.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
    }

    private void hideSystemUi() {
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private void applyOrientation() {
        int wanted = prefs.requestedOrientation();
        if (getRequestedOrientation() != wanted) setRequestedOrientation(wanted);
    }

    private void readSettings() {
        intervalMs = prefs.intervalMillis();
        fit = prefs.fit();
        transition = prefs.transition();
        String newRenderKey = fit + "|" + transition;
        if (renderKey != null && !renderKey.equals(newRenderKey)) {
            // 맞춤/효과가 바뀌면 지금 사진도 새 방식으로 다시 그립니다.
            preloaded = null;
            if (currentSlide().photoId >= 0 && state == State.SHOWING) {
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        redisplayCurrent();
                    }
                });
            }
        }
        renderKey = newRenderKey;
    }

    // ---------------------------------------------------------------- 시계

    private void applyClockStyle() {
        boolean showClock = prefs.showClock();
        boolean right = prefs.clockOnRight();
        clockBox.setVisibility(showClock ? View.VISIBLE : View.GONE);
        dateView.setVisibility(prefs.showDate() ? View.VISIBLE : View.GONE);
        int side = right ? Gravity.END : Gravity.START;
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) clockBox.getLayoutParams();
        lp.gravity = Gravity.BOTTOM | side;
        clockBox.setLayoutParams(lp);
        clockBox.setGravity(side);
        FrameLayout.LayoutParams plp = (FrameLayout.LayoutParams) photoDateView.getLayoutParams();
        plp.gravity = Gravity.BOTTOM | (right ? Gravity.START : Gravity.END);
        photoDateView.setLayoutParams(plp);
        updateScrims();
    }

    private void updateClock() {
        Date now = new Date();
        boolean is24 = android.text.format.DateFormat.is24HourFormat(this);
        if (is24) {
            clockView.setText(new SimpleDateFormat("H:mm", Locale.KOREAN).format(now));
        } else {
            String ampm = new SimpleDateFormat("a", Locale.KOREAN).format(now);
            String time = new SimpleDateFormat("h:mm", Locale.KOREAN).format(now);
            SpannableString s = new SpannableString(ampm + " " + time);
            s.setSpan(new RelativeSizeSpan(0.32f), 0, ampm.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            clockView.setText(s);
        }
        dateView.setText(new SimpleDateFormat("M월 d일 EEEE", Locale.KOREAN).format(now));
    }

    private void updatePhotoDate(PhotoLibrary.Photo p) {
        if (p != null && prefs.showPhotoDate() && p.dateTaken > 0 && !nightActive) {
            photoDateView.setText(new SimpleDateFormat("yyyy년 M월 d일", Locale.KOREAN)
                    .format(new Date(p.dateTaken)));
            photoDateView.setVisibility(View.VISIBLE);
        } else {
            photoDateView.setVisibility(View.GONE);
        }
    }

    private void updateScrims() {
        boolean photosVisible = state == State.SHOWING && !nightActive;
        boolean bottomText = prefs.showClock() || prefs.showPhotoDate();
        scrimBottom.setVisibility(photosVisible && bottomText ? View.VISIBLE : View.GONE);
    }

    // ---------------------------------------------------------------- 사진 목록

    private void ensureLibrary() {
        if (!hasPhotoPermission()) {
            boolean askedBefore = prefs.raw().getBoolean(KEY_ASKED_PERMISSION, false);
            if (!askedBefore) {
                requestPhotoPermission();
            } else {
                showPermissionMessage();
            }
            return;
        }
        boolean changed = !prefs.librarySignature().equals(loadedSignature);
        boolean stale = System.currentTimeMillis() - libraryLoadedAt > LIBRARY_MAX_AGE_MS;
        if (changed || stale || libraryDirty || photos.isEmpty()) {
            reloadLibrary(false, changed);
        } else {
            resumeSlideshow();
        }
    }

    /**
     * @param advanceAfter 다 읽은 뒤 바로 다음 사진으로 넘길지
     * @param fromStart    순서/앨범이 바뀌어 처음부터 다시 보여 줄지
     */
    private void reloadLibrary(final boolean advanceAfter, final boolean fromStart) {
        if (libraryLoading) return;
        libraryLoading = true;
        libraryDirty = false;
        if (currentSlide().photoId < 0) showMessage(State.LOADING);
        final Set<String> albums = prefs.albums();
        final String order = prefs.order();
        final String signature = prefs.librarySignature();
        final ContentResolver cr = getContentResolver();
        worker.execute(new Runnable() {
            @Override
            public void run() {
                final List<PhotoLibrary.Photo> list = PhotoLibrary.queryPhotos(cr, albums, order);
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        onLibraryLoaded(list, signature, advanceAfter, fromStart);
                    }
                });
            }
        });
    }

    private void onLibraryLoaded(List<PhotoLibrary.Photo> list, String signature,
                                 boolean advanceAfter, boolean fromStart) {
        libraryLoading = false;
        if (destroyed) return;
        List<PhotoLibrary.Photo> usable = new ArrayList<>(list.size());
        for (PhotoLibrary.Photo p : list) {
            if (!badPhotos.contains(p.id)) usable.add(p);
        }
        photos = usable;
        loadedSignature = signature;
        libraryLoadedAt = System.currentTimeMillis();
        preloaded = null;
        preloadToken++;

        long shownId = currentSlide().photoId;
        long keepId = fromStart ? -1 : (shownId >= 0 ? shownId : prefs.lastPhotoId());
        int start = indexOfPhoto(keepId);
        boolean shuffle = Prefs.ORDER_SHUFFLE.equals(prefs.order());
        playlist.reset(photos.size(), shuffle, start);
        cyclesAtLoad = playlist.completedCycles();

        if (photos.isEmpty()) {
            clearSlides();
            showMessage(State.EMPTY);
            return;
        }
        if (!started) return; // 화면이 다시 보일 때 resumeSlideshow 가 이어서 보여 줍니다.

        if (shownId >= 0 && start >= 0) {
            if (advanceAfter) {
                showPhotoAt(playlist.next(), true);
            } else {
                state = State.SHOWING;
                hideMessage();
                updateCounter();
                scheduleNext();
                preloadNext();
            }
        } else if (start >= 0) {
            showPhotoAt(playlist.current(), false);
        } else {
            showPhotoAt(playlist.next(), shownId >= 0);
        }
    }

    private int indexOfPhoto(long id) {
        if (id < 0) return -1;
        for (int i = 0; i < photos.size(); i++) {
            if (photos.get(i).id == id) return i;
        }
        return -1;
    }

    // ---------------------------------------------------------------- 넘기기

    private void resumeSlideshow() {
        if (photos.isEmpty()) {
            showMessage(State.EMPTY);
            return;
        }
        if (currentSlide().photoId < 0) {
            int idx = playlist.current() >= 0 ? playlist.current() : playlist.next();
            showPhotoAt(idx, false);
        } else {
            state = State.SHOWING;
            hideMessage();
            scheduleNext();
            if (preloaded == null) preloadNext();
        }
    }

    private void advance() {
        if (!started || nightActive) return;
        boolean cycleDone = playlist.completedCycles() != cyclesAtLoad;
        boolean stale = System.currentTimeMillis() - libraryLoadedAt > LIBRARY_MAX_AGE_MS;
        if (libraryDirty || cycleDone || stale) {
            reloadLibrary(true, false); // 새 사진을 반영한 뒤 넘깁니다.
        } else {
            showPhotoAt(playlist.next(), true);
        }
    }

    private void step(boolean forward) {
        if (photos.isEmpty() || nightActive) return;
        showPhotoAt(forward ? playlist.next() : playlist.previous(), true);
    }

    private void scheduleNext() {
        handler.removeCallbacks(advanceRunnable);
        if (started && !userPaused && !nightActive && state == State.SHOWING && photos.size() > 1) {
            handler.postDelayed(advanceRunnable, intervalMs);
        }
    }

    private void redisplayCurrent() {
        int idx = playlist.current();
        if (idx >= 0) showPhotoAt(idx, false);
    }

    private void showPhotoAt(int index, final boolean animate) {
        if (index < 0 || index >= photos.size()) return;
        final PhotoLibrary.Photo p = photos.get(index);
        handler.removeCallbacks(advanceRunnable);
        final int token = ++loadToken;
        final String key = currentRenderKey();

        if (preloaded != null && preloaded.photoId == p.id && key.equals(preloadedKey)) {
            BitmapLoader.Result r = preloaded;
            preloaded = null;
            present(r, p, animate);
            return;
        }
        preloaded = null;
        preloadToken++;
        final ContentResolver cr = getContentResolver();
        final int tw = targetWidth();
        final int th = targetHeight();
        final boolean cover = Prefs.FIT_FILL.equals(fit);
        final boolean withBg = Prefs.FIT_BLUR.equals(fit);
        final float overscan = Prefs.TRANSITION_KEN_BURNS.equals(transition) ? KEN_BURNS_ZOOM : 1f;
        worker.execute(new Runnable() {
            @Override
            public void run() {
                final BitmapLoader.Result r = BitmapLoader.load(cr, p, tw, th, cover, overscan, withBg);
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (destroyed || token != loadToken) return;
                        if (r == null) {
                            onPhotoFailed(p);
                        } else {
                            present(r, p, animate);
                        }
                    }
                });
            }
        });
    }

    private void preloadNext() {
        if (photos.size() < 2) return;
        int idx = playlist.peekNext();
        if (idx < 0 || idx >= photos.size()) return;
        final PhotoLibrary.Photo p = photos.get(idx);
        final int token = ++preloadToken;
        final String key = currentRenderKey();
        final ContentResolver cr = getContentResolver();
        final int tw = targetWidth();
        final int th = targetHeight();
        final boolean cover = Prefs.FIT_FILL.equals(fit);
        final boolean withBg = Prefs.FIT_BLUR.equals(fit);
        final float overscan = Prefs.TRANSITION_KEN_BURNS.equals(transition) ? KEN_BURNS_ZOOM : 1f;
        worker.execute(new Runnable() {
            @Override
            public void run() {
                final BitmapLoader.Result r = BitmapLoader.load(cr, p, tw, th, cover, overscan, withBg);
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (destroyed || token != preloadToken) return;
                        if (r == null) {
                            badPhotos.add(p.id); // 미리 읽다 실패한 사진은 다음 목록 갱신 때 뺍니다.
                            return;
                        }
                        preloaded = r;
                        preloadedKey = key;
                    }
                });
            }
        });
    }

    private void onPhotoFailed(PhotoLibrary.Photo p) {
        badPhotos.add(p.id);
        consecutiveFailures++;
        if (consecutiveFailures >= Math.min(photos.size(), 30)) {
            consecutiveFailures = 0;
            clearSlides();
            showMessage(State.FAILED);
            return;
        }
        showPhotoAt(playlist.next(), currentSlide().photoId >= 0);
    }

    private void present(BitmapLoader.Result r, PhotoLibrary.Photo p, boolean animate) {
        consecutiveFailures = 0;
        state = State.SHOWING;
        hideMessage();

        final Slide outgoing = slides[front];
        final Slide incoming = slides[1 - front];
        cancel(incoming);

        incoming.photo.setScaleType(Prefs.FIT_FILL.equals(fit)
                ? ImageView.ScaleType.CENTER_CROP : ImageView.ScaleType.FIT_CENTER);
        incoming.photo.setImageBitmap(r.photo);
        if (r.background != null) {
            incoming.background.setImageBitmap(r.background);
            incoming.background.setVisibility(View.VISIBLE);
        } else {
            incoming.background.setImageDrawable(null);
            incoming.background.setVisibility(View.GONE);
        }
        incoming.photoId = p.id;
        resetMotion(incoming.container);
        incoming.container.bringToFront(); // stage 안에서만 순서가 바뀝니다(시계·메뉴는 그대로 위)
        front = 1 - front;

        boolean fade = animate && !Prefs.TRANSITION_NONE.equals(transition) && outgoing.photoId >= 0;
        if (fade) {
            incoming.container.setAlpha(0f);
            incoming.container.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            ObjectAnimator a = ObjectAnimator.ofFloat(incoming.container, View.ALPHA, 0f, 1f);
            a.setDuration(TRANSITION_MS);
            a.setInterpolator(new DecelerateInterpolator());
            a.addListener(new AnimatorListenerAdapter() {
                private boolean cancelled;

                @Override
                public void onAnimationCancel(Animator animation) {
                    cancelled = true;
                }

                @Override
                public void onAnimationEnd(Animator animation) {
                    incoming.container.setLayerType(View.LAYER_TYPE_NONE, null);
                    if (!cancelled) retire(outgoing);
                }
            });
            incoming.fade = a;
            a.start();
        } else {
            incoming.container.setAlpha(1f);
            retire(outgoing);
        }
        if (Prefs.TRANSITION_KEN_BURNS.equals(transition)) startKenBurns(incoming);

        prefs.setLastPhotoId(p.id);
        updateCounter();
        updatePhotoDate(p);
        updateScrims();
        scheduleNext();
        preloadNext();
    }

    /** 사라진 층을 비워 메모리를 돌려줍니다. */
    private void retire(Slide s) {
        if (s == slides[front]) return;
        cancel(s);
        s.container.setAlpha(0f);
        s.photo.setImageDrawable(null);
        s.background.setImageDrawable(null);
        s.photoId = -1;
        resetMotion(s.container);
    }

    private void clearSlides() {
        for (Slide s : slides) {
            cancel(s);
            s.photo.setImageDrawable(null);
            s.background.setImageDrawable(null);
            s.photoId = -1;
            s.container.setAlpha(0f);
        }
        slides[front].container.setAlpha(1f);
        updatePhotoDate(null);
    }

    private void cancel(Slide s) {
        if (s.fade != null) {
            s.fade.cancel();
            s.fade = null;
        }
        if (s.motion != null) {
            s.motion.cancel();
            s.motion = null;
        }
    }

    private static void resetMotion(View v) {
        v.setScaleX(1f);
        v.setScaleY(1f);
        v.setTranslationX(0f);
        v.setTranslationY(0f);
    }

    /** 켄 번즈 효과: 사진이 머무는 동안 아주 천천히 확대·이동합니다. */
    private void startKenBurns(Slide s) {
        View v = s.container;
        int w = Math.max(1, v.getWidth());
        int h = Math.max(1, v.getHeight());
        boolean zoomIn = random.nextBoolean();
        float from = zoomIn ? 1f : KEN_BURNS_ZOOM;
        float to = zoomIn ? KEN_BURNS_ZOOM : 1f;
        float maxX = (KEN_BURNS_ZOOM - 1f) / 2f * w * 0.8f;
        float maxY = (KEN_BURNS_ZOOM - 1f) / 2f * h * 0.8f;
        float dx = (random.nextFloat() * 2f - 1f) * maxX;
        float dy = (random.nextFloat() * 2f - 1f) * maxY;
        float fromX = zoomIn ? 0f : dx;
        float fromY = zoomIn ? 0f : dy;
        float toX = zoomIn ? dx : 0f;
        float toY = zoomIn ? dy : 0f;
        ObjectAnimator a = ObjectAnimator.ofPropertyValuesHolder(v,
                PropertyValuesHolder.ofFloat(View.SCALE_X, from, to),
                PropertyValuesHolder.ofFloat(View.SCALE_Y, from, to),
                PropertyValuesHolder.ofFloat(View.TRANSLATION_X, fromX, toX),
                PropertyValuesHolder.ofFloat(View.TRANSLATION_Y, fromY, toY));
        a.setDuration(intervalMs + TRANSITION_MS * 2);
        a.setInterpolator(new LinearInterpolator());
        s.motion = a;
        a.start();
    }

    private void onStageSizeChanged(int w, int h) {
        if (w <= 0 || h <= 0) return;
        if (w == lastW && h == lastH) return;
        boolean first = lastW == 0;
        lastW = w;
        lastH = h;
        preloaded = null;
        preloadToken++;
        if (!first && state == State.SHOWING && currentSlide().photoId >= 0) {
            handler.post(new Runnable() {
                @Override
                public void run() {
                    redisplayCurrent(); // 화면 방향이 바뀌면 새 크기로 다시 그립니다.
                }
            });
        }
    }

    private String currentRenderKey() {
        return targetWidth() + "x" + targetHeight() + "|" + renderKey;
    }

    private int targetWidth() {
        if (lastW > 0) return lastW;
        Point p = realSize();
        return p.x;
    }

    private int targetHeight() {
        if (lastH > 0) return lastH;
        Point p = realSize();
        return p.y;
    }

    private Point realSize() {
        Point p = new Point();
        getWindowManager().getDefaultDisplay().getRealSize(p);
        return p;
    }

    private Slide currentSlide() {
        return slides[front];
    }

    private void updateCounter() {
        int pos = playlist.position();
        counterView.setText(pos < 0 ? "" : getString(R.string.counter, pos + 1, photos.size()));
    }

    // ---------------------------------------------------------------- 메뉴(컨트롤)

    private void onTap() {
        if (nightActive) {
            nightPeekUntil = System.currentTimeMillis() + NIGHT_PEEK_MS;
            evaluateNight();
            Toast.makeText(this, R.string.night_peek, Toast.LENGTH_SHORT).show();
            return;
        }
        setControlsVisible(controls.getVisibility() != View.VISIBLE);
    }

    private void pokeControls() {
        handler.removeCallbacks(hideControlsRunnable);
        handler.postDelayed(hideControlsRunnable, CONTROLS_VISIBLE_MS);
    }

    private void setControlsVisible(boolean visible) {
        handler.removeCallbacks(hideControlsRunnable);
        controls.animate().cancel();
        scrimTop.animate().cancel();
        if (visible) {
            updatePlayButton();
            guideBadge.setVisibility(View.GONE);
            controls.setVisibility(View.VISIBLE);
            scrimTop.setVisibility(View.VISIBLE);
            controls.animate().alpha(1f).setDuration(180).setListener(null);
            scrimTop.animate().alpha(1f).setDuration(180).setListener(null);
            handler.postDelayed(hideControlsRunnable, CONTROLS_VISIBLE_MS);
        } else if (controls.getVisibility() == View.VISIBLE) {
            scrimTop.animate().alpha(0f).setDuration(250).setListener(null);
            controls.animate().alpha(0f).setDuration(250).setListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    controls.setVisibility(View.GONE);
                    scrimTop.setVisibility(View.GONE);
                    updateGuideBadge();
                }
            });
        }
    }

    private void togglePause() {
        userPaused = !userPaused;
        updatePlayButton();
        if (userPaused) {
            handler.removeCallbacks(advanceRunnable);
            Toast.makeText(this, R.string.paused, Toast.LENGTH_SHORT).show();
        } else {
            scheduleNext();
            Toast.makeText(this, R.string.resumed, Toast.LENGTH_SHORT).show();
        }
    }

    private void updatePlayButton() {
        playButton.setImageResource(userPaused ? R.drawable.ic_play : R.drawable.ic_pause);
        playButton.setContentDescription(getString(userPaused ? R.string.action_play : R.string.action_pause));
    }

    private void openSettings() {
        setControlsVisible(false);
        startActivity(new Intent(this, SettingsActivity.class));
    }

    // ---------------------------------------------------------------- 밤 모드와 전원

    private void evaluateNight() {
        Calendar now = Calendar.getInstance();
        boolean night = prefs.nightEnabled()
                && NightSchedule.isNight(NightSchedule.minuteOfDay(now),
                prefs.nightStartMinute(), prefs.nightEndMinute())
                && System.currentTimeMillis() >= nightPeekUntil;
        if (nightInitialized && night == nightActive) {
            // 밤 도중에 "밤에 할 일"이나 끝 시간을 바꿔도 아침 알람이 맞게 걸리도록 매번 맞춥니다.
            if (nightActive) syncWakeAlarm(now);
            applyPowerState();
            return;
        }
        nightInitialized = true;
        nightActive = night;
        if (night) {
            enterNight(now);
        } else {
            leaveNight();
        }
    }

    private void enterNight(Calendar now) {
        handler.removeCallbacks(advanceRunnable);
        setControlsVisible(false);
        stage.animate().alpha(0f).setDuration(1500).setListener(null);
        clockBox.animate().alpha(0.35f).setDuration(1500).setListener(null);
        updatePhotoDate(null);
        updateScrims();
        updateGuideBadge();
        syncWakeAlarm(now);
        applyPowerState();
    }

    /** "화면 끄기"일 때만 밤 끝 시각에 화면을 켜는 알람을 겁니다. */
    private void syncWakeAlarm(Calendar now) {
        if (Prefs.NIGHT_OFF.equals(prefs.nightAction())) {
            Calendar wake = NightSchedule.nextOccurrence(now, prefs.nightEndMinute());
            WakeReceiver.schedule(this, wake.getTimeInMillis());
        } else {
            WakeReceiver.cancel(this);
        }
    }

    private void leaveNight() {
        WakeReceiver.cancel(this);
        refreshGuides(true); // 밤사이 도착한 안내를 아침에 보여 줍니다.
        stage.animate().alpha(1f).setDuration(800).setListener(null);
        clockBox.animate().alpha(1f).setDuration(800).setListener(null);
        updateScrims();
        applyPowerState();
        if (state == State.SHOWING) {
            int idx = playlist.current();
            if (idx >= 0 && idx < photos.size()) updatePhotoDate(photos.get(idx));
            scheduleNext();
        }
    }

    private void applyPowerState() {
        boolean screenOffAtNight = nightActive && Prefs.NIGHT_OFF.equals(prefs.nightAction());
        boolean keepOn = !screenOffAtNight
                && (Prefs.KEEP_ALWAYS.equals(prefs.keepOn()) || plugged);
        Window w = getWindow();
        if (keepOn) {
            w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
        WindowManager.LayoutParams lp = w.getAttributes();
        float brightness;
        if (nightActive) {
            brightness = 0.01f; // 가장 어둡게(꺼지지는 않음)
        } else {
            int pct = prefs.brightnessPercent();
            brightness = pct < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                    : Math.max(0.02f, Math.min(1f, pct / 100f));
        }
        if (lp.screenBrightness != brightness) {
            lp.screenBrightness = brightness;
            w.setAttributes(lp);
        }
    }

    private void registerReceivers() {
        IntentFilter time = new IntentFilter();
        time.addAction(Intent.ACTION_TIME_TICK);
        time.addAction(Intent.ACTION_TIME_CHANGED);
        time.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        registerReceiver(timeReceiver, time);

        IntentFilter power = new IntentFilter();
        power.addAction(Intent.ACTION_POWER_CONNECTED);
        power.addAction(Intent.ACTION_POWER_DISCONNECTED);
        registerReceiver(powerReceiver, power);

        // 지금 충전 중인지는 "고정된" 배터리 정보로 바로 알 수 있습니다.
        Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery != null) {
            plugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        }

        if (hasPhotoPermission()) {
            try {
                getContentResolver().registerContentObserver(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, mediaObserver);
            } catch (RuntimeException ignored) {
                // 일부 기기에서 권한 문제로 실패할 수 있으며, 그때는 1시간마다 새로 읽습니다.
            }
        }
    }

    private void unregisterReceivers() {
        try {
            unregisterReceiver(timeReceiver);
        } catch (IllegalArgumentException ignored) {
        }
        try {
            unregisterReceiver(powerReceiver);
        } catch (IllegalArgumentException ignored) {
        }
        getContentResolver().unregisterContentObserver(mediaObserver);
    }

    // ---------------------------------------------------------------- 원격 안내

    private void startGuidePolling() {
        handler.removeCallbacks(guidePollRunnable);
        guideButton.setVisibility(prefs.guideEnabled() ? View.VISIBLE : View.GONE);
        refreshGuides(true);
        if (prefs.guideReady()) handler.postDelayed(guidePollRunnable, GUIDE_FIRST_CHECK_MS);
    }

    /** 드라이브를 확인하고(백그라운드), 끝나면 다음 확인을 예약합니다. */
    private void pollGuides() {
        if (!started || !prefs.guideReady()) return;
        final int generation = guideGeneration;
        final Context app = getApplicationContext();
        guideWorker.execute(new Runnable() {
            @Override
            public void run() {
                GuideSync.runBlocking(app);
                final List<GuideStore.Item> unseen = GuideSync.store(app).unseenOldestFirst();
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (destroyed || generation != guideGeneration) return;
                        onGuidesChecked(unseen, true);
                        if (started && prefs.guideReady()) {
                            handler.postDelayed(guidePollRunnable, prefs.guideIntervalMillis());
                        }
                    }
                });
            }
        });
    }

    /** 이미 받아 둔 안내 중 안 본 것을 다시 읽습니다(인터넷 사용 안 함). */
    private void refreshGuides(final boolean allowAutoplay) {
        final Context app = getApplicationContext();
        guideWorker.execute(new Runnable() {
            @Override
            public void run() {
                final List<GuideStore.Item> unseen = GuideSync.store(app).unseenOldestFirst();
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (!destroyed) onGuidesChecked(unseen, allowAutoplay);
                    }
                });
            }
        });
    }

    private void onGuidesChecked(List<GuideStore.Item> unseen, boolean allowAutoplay) {
        unseenGuides = prefs.guideEnabled() ? unseen : Collections.<GuideStore.Item>emptyList();
        boolean canAutoplay = allowAutoplay && started && !nightActive && prefs.guideEnabled() && prefs.guideAutoplay();
        if (!canAutoplay) {
            updateGuideBadge();
            return;
        }
        // 방금 올라온 안내만 한 번씩 띄웁니다. 올린 지 오래된 것(태블릿이 꺼져 있던 동안 쌓인 것)은
        // 뒤늦게 띄우지 않고 받은 안내 목록에만 둡니다. 둘 다 바로 '본 것'으로 적어서
        // 사진 액자에 "새 안내" 표시가 남지 않게 합니다(안내를 여는 중에 닫아도).
        final GuideAutoplay.Pick pick = GuideAutoplay.pick(unseenGuides, System.currentTimeMillis());
        if (!pick.play.isEmpty() || !pick.retire.isEmpty()) {
            final Context app = getApplicationContext();
            guideWorker.execute(new Runnable() {
                @Override
                public void run() {
                    GuideStore store = GuideSync.store(app);
                    for (String id : pick.play) store.markSeen(id);
                    for (String id : pick.retire) store.markSeen(id);
                }
            });
            List<GuideStore.Item> left = new ArrayList<>();
            for (GuideStore.Item i : unseenGuides) {
                if (!pick.play.contains(i.id) && !pick.retire.contains(i.id)) left.add(i);
            }
            unseenGuides = left;
        }
        updateGuideBadge();
        if (pick.play.isEmpty()) return;
        setControlsVisible(false);
        startActivity(GuideActivity.intent(this, pick.play.toArray(new String[0]), true));
    }

    private void updateGuideBadge() {
        int n = unseenGuides.size();
        boolean show = n > 0 && !nightActive && controls.getVisibility() != View.VISIBLE;
        if (show) guideBadge.setText(getString(R.string.guide_badge, n));
        guideBadge.setVisibility(show ? View.VISIBLE : View.GONE);
    }

    private void openUnseenGuides() {
        if (unseenGuides.isEmpty()) {
            startActivity(new Intent(this, GuideListActivity.class));
            return;
        }
        String[] ids = new String[unseenGuides.size()];
        for (int i = 0; i < ids.length; i++) ids[i] = unseenGuides.get(i).id;
        startActivity(GuideActivity.intent(this, ids, false));
    }

    // ---------------------------------------------------------------- 권한과 안내 문구

    private String photoPermission() {
        return Build.VERSION.SDK_INT >= 33
                ? Manifest.permission.READ_MEDIA_IMAGES
                : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    private boolean hasPhotoPermission() {
        if (Build.VERSION.SDK_INT < 23) return true; // 안드로이드 5.x 는 설치할 때 허락됩니다.
        if (checkSelfPermission(photoPermission()) == PackageManager.PERMISSION_GRANTED) return true;
        return Build.VERSION.SDK_INT >= 34
                && checkSelfPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
                == PackageManager.PERMISSION_GRANTED;
    }

    private void requestPhotoPermission() {
        if (Build.VERSION.SDK_INT < 23) return;
        // 안내문을 먼저 띄운 뒤 "물어봤음"을 기록해야 버튼 글자가 올바르게 나옵니다.
        showMessage(State.NEED_PERMISSION);
        prefs.raw().edit().putBoolean(KEY_ASKED_PERMISSION, true).apply();
        if (Build.VERSION.SDK_INT >= 34) {
            requestPermissions(new String[]{photoPermission(),
                    Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED}, REQ_PHOTO_PERMISSION);
        } else {
            requestPermissions(new String[]{photoPermission()}, REQ_PHOTO_PERMISSION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_PHOTO_PERMISSION) return;
        if (hasPhotoPermission()) {
            // 권한을 받은 뒤부터 새 사진 알림을 받을 수 있습니다.
            unregisterReceivers();
            if (started) registerReceivers();
            reloadLibrary(false, true);
        } else {
            showPermissionMessage();
        }
    }

    private void showPermissionMessage() {
        showMessage(State.NEED_PERMISSION);
    }

    private boolean permissionPermanentlyDenied() {
        return Build.VERSION.SDK_INT >= 23
                && prefs.raw().getBoolean(KEY_ASKED_PERMISSION, false)
                && !shouldShowRequestPermissionRationale(photoPermission());
    }

    private void showMessage(State newState) {
        state = newState;
        handler.removeCallbacks(advanceRunnable);
        updateScrims();
        messageBox.setVisibility(View.VISIBLE);
        messageButton.setVisibility(View.VISIBLE);
        switch (newState) {
            case LOADING:
                messageTitle.setText(R.string.msg_loading_title);
                messageBody.setText("");
                messageBody.setVisibility(View.GONE);
                messageButton.setVisibility(View.GONE);
                return;
            case NEED_PERMISSION:
                messageTitle.setText(R.string.msg_permission_title);
                messageBody.setText(R.string.msg_permission_body);
                messageBody.setVisibility(View.VISIBLE);
                final boolean toSettings = permissionPermanentlyDenied();
                messageButton.setText(toSettings ? R.string.msg_permission_settings : R.string.msg_permission_button);
                messageButton.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        if (toSettings) {
                            openAppDetails();
                        } else {
                            requestPhotoPermission();
                        }
                    }
                });
                return;
            case EMPTY:
                messageTitle.setText(R.string.msg_empty_title);
                messageBody.setText(R.string.msg_empty_body);
                messageBody.setVisibility(View.VISIBLE);
                messageButton.setText(R.string.msg_open_settings);
                messageButton.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        openSettings();
                    }
                });
                return;
            case FAILED:
                messageTitle.setText(R.string.msg_failed_title);
                messageBody.setText(R.string.msg_failed_body);
                messageBody.setVisibility(View.VISIBLE);
                messageButton.setText(R.string.msg_retry);
                messageButton.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        badPhotos.clear();
                        reloadLibrary(false, true);
                    }
                });
                return;
            default:
                hideMessage();
        }
    }

    private void hideMessage() {
        messageBox.setVisibility(View.GONE);
    }

    private void openAppDetails() {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null));
            startActivity(i);
        } catch (RuntimeException ignored) {
        }
    }

    private float dp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }
}
