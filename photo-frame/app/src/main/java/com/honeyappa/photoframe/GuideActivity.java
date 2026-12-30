package com.honeyappa.photoframe;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.AudioManager;
import android.media.ExifInterface;
import android.media.MediaPlayer;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.widget.VideoView;

import com.honeyappa.photoframe.guide.GuideException;
import com.honeyappa.photoframe.guide.GuideManifest;
import com.honeyappa.photoframe.guide.GuideNames;
import com.honeyappa.photoframe.guide.GuidePackage;
import com.honeyappa.photoframe.guide.GuideStore;

import java.io.File;
import java.io.IOException;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 원격 안내 재생 화면. 단계마다 사진 + 깜빡이는 표시 + 큰 글자 + 목소리(녹음 또는 기계 음성)를 보여 줍니다.
 * 사진·영상 파일만 올라온 경우에도 같은 화면에서 보여 줍니다.
 */
@SuppressWarnings("deprecation") // 오래된 기기용 창 플래그, android.media.ExifInterface
public class GuideActivity extends Activity {

    static final String EXTRA_IDS = "ids";
    static final String EXTRA_AUTO = "auto";

    private static final long AFTER_AUDIO_MS = 2500;
    private static final long AUTO_REPLAY_DELAY_MS = 45_000;
    private static final int AUTO_REPLAYS = 2;
    private static final long IDLE_FINISH_INTERACTED_MS = 3 * 60_000L;
    private static final long IDLE_FINISH_UNATTENDED_MS = 20 * 60_000L;
    private static final long CHIME_LEAD_MS = 1300;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private ExecutorService io;
    private Prefs prefs;
    private GuideStore store;

    private LinearLayout body;
    private View panel;
    private ImageView imageView;
    private MarkView markView;
    private VideoView videoView;
    private TextView bigText;
    private ProgressBar loading;
    private TextView titleView;
    private TextView counterView;
    private TextView captionView;
    private Button nextButton;
    private Button prevButton;
    private Button repeatButton;
    private View endCard;
    private TextView endTitle;
    private TextView endSub;
    private Button againButton;
    private Button nextGuideButton;
    private Button doneButton;

    private String[] queue = new String[0];
    private int queueIndex;
    private boolean auto;
    private boolean interacted;
    private int autoReplays;

    private GuideStore.Item item;
    private GuideManifest manifest;
    private File dir;
    private int stepIndex = -1;
    private int stepToken;
    private boolean showingEnd;
    private boolean resumed;
    private boolean opened;

    private MediaPlayer player;
    private TextToSpeech tts;
    private boolean ttsReady;
    private boolean audioPlaying;
    private boolean advanceWhenAudioEnds;
    private boolean ttsPendingForStep;
    private int savedVolume = -1;
    private boolean videoPaused;

    private final Runnable advanceRunnable = new Runnable() {
        @Override
        public void run() {
            if (audioPlaying) {
                advanceWhenAudioEnds = true; // 말이 끝나면 넘어갑니다.
                return;
            }
            next();
        }
    };

    private final Runnable autoReplayRunnable = new Runnable() {
        @Override
        public void run() {
            if (interacted || autoReplays >= AUTO_REPLAYS) return;
            autoReplays++;
            restartCurrentGuide();
        }
    };

    private final Runnable finishRunnable = new Runnable() {
        @Override
        public void run() {
            finish();
        }
    };

    static Intent intent(Context c, String[] ids, boolean auto) {
        Intent i = new Intent(c, GuideActivity.class);
        i.putExtra(EXTRA_IDS, ids);
        i.putExtra(EXTRA_AUTO, auto);
        return i;
    }

    // ---------------------------------------------------------------- 수명 주기

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = new Prefs(this);
        store = GuideSync.store(this);
        io = Executors.newSingleThreadExecutor();
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT < 27) {
            w.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        setRequestedOrientation(prefs.requestedOrientation());
        setContentView(R.layout.activity_guide);
        bindViews();
        applyLayoutForOrientation();

        String[] ids = getIntent().getStringArrayExtra(EXTRA_IDS);
        if (ids != null) queue = ids;
        auto = getIntent().getBooleanExtra(EXTRA_AUTO, false);
        if (savedInstanceState != null) {
            queueIndex = savedInstanceState.getInt("queueIndex", 0);
            interacted = savedInstanceState.getBoolean("interacted", false);
        }
        if (queue.length == 0) {
            finish();
            return;
        }
        initTts();
        if (auto && savedInstanceState == null) {
            playChime();
            Toast.makeText(this, R.string.guide_arrived, Toast.LENGTH_LONG).show();
            handler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    openGuide(queueIndex);
                }
            }, CHIME_LEAD_MS);
        } else {
            openGuide(queueIndex);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putInt("queueIndex", queueIndex);
        out.putBoolean("interacted", interacted);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        hideSystemUi();
        boostVolume();
        // 화면이 꺼졌다 켜지는 등으로 멈췄다면 지금 단계를 처음부터 다시 보여 줍니다.
        if (opened && !showingEnd) {
            if (isVideo()) {
                if (!videoPaused) videoView.start();
            } else if (manifest != null && stepIndex >= 0) {
                showStep(stepIndex);
            }
        }
    }

    @Override
    protected void onPause() {
        resumed = false;
        handler.removeCallbacks(advanceRunnable);
        stopAudio();
        if (videoView.isPlaying()) videoView.pause();
        restoreVolume();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        io.shutdownNow();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyLayoutForOrientation();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        if (ev.getActionMasked() == MotionEvent.ACTION_DOWN) onInteraction();
        return super.dispatchTouchEvent(ev);
    }

    // ---------------------------------------------------------------- 화면 구성

    private void bindViews() {
        body = (LinearLayout) findViewById(R.id.guide_body);
        panel = findViewById(R.id.guide_panel);
        imageView = (ImageView) findViewById(R.id.guide_image);
        markView = (MarkView) findViewById(R.id.guide_marks);
        videoView = (VideoView) findViewById(R.id.guide_video);
        bigText = (TextView) findViewById(R.id.guide_big_text);
        loading = (ProgressBar) findViewById(R.id.guide_loading);
        titleView = (TextView) findViewById(R.id.guide_title);
        counterView = (TextView) findViewById(R.id.guide_counter);
        captionView = (TextView) findViewById(R.id.guide_caption);
        nextButton = (Button) findViewById(R.id.guide_next);
        prevButton = (Button) findViewById(R.id.guide_prev);
        repeatButton = (Button) findViewById(R.id.guide_repeat);
        endCard = findViewById(R.id.guide_end);
        endTitle = (TextView) findViewById(R.id.guide_end_title);
        endSub = (TextView) findViewById(R.id.guide_end_sub);
        againButton = (Button) findViewById(R.id.guide_again);
        nextGuideButton = (Button) findViewById(R.id.guide_next_guide);
        doneButton = (Button) findViewById(R.id.guide_done);

        nextButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (isVideo()) {
                    restartVideo();
                } else {
                    next();
                }
            }
        });
        prevButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (stepIndex > 0) showStep(stepIndex - 1);
            }
        });
        repeatButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (isVideo()) {
                    toggleVideoPause();
                } else if (stepIndex >= 0) {
                    showStep(stepIndex);
                }
            }
        });
        findViewById(R.id.guide_close).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                finish();
            }
        });
        againButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                restartCurrentGuide();
            }
        });
        nextGuideButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openGuide(queueIndex + 1);
            }
        });
        doneButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                finish();
            }
        });
    }

    /** 가로: 사진 | 글자·버튼, 세로: 사진 위 / 글자·버튼 아래. */
    private void applyLayoutForOrientation() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        boolean landscape = dm.widthPixels >= dm.heightPixels;
        body.setOrientation(landscape ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        View stage = findViewById(R.id.guide_stage);
        LinearLayout.LayoutParams sp = (LinearLayout.LayoutParams) stage.getLayoutParams();
        LinearLayout.LayoutParams pp = (LinearLayout.LayoutParams) panel.getLayoutParams();
        LinearLayout.LayoutParams cp = (LinearLayout.LayoutParams) captionView.getLayoutParams();
        if (landscape) {
            sp.width = 0;
            sp.height = ViewGroup.LayoutParams.MATCH_PARENT;
            pp.width = Math.min((int) dp(380), (int) (dm.widthPixels * 0.36f));
            pp.height = ViewGroup.LayoutParams.MATCH_PARENT;
            cp.height = 0;
            cp.weight = 1;
        } else {
            sp.width = ViewGroup.LayoutParams.MATCH_PARENT;
            sp.height = 0;
            pp.width = ViewGroup.LayoutParams.MATCH_PARENT;
            pp.height = ViewGroup.LayoutParams.WRAP_CONTENT;
            cp.height = ViewGroup.LayoutParams.WRAP_CONTENT;
            cp.weight = 0;
        }
        sp.weight = 1;
        stage.setLayoutParams(sp);
        panel.setLayoutParams(pp);
        captionView.setLayoutParams(cp);
        int endButtonW = (int) Math.min(dp(420), dm.widthPixels - dp(64));
        for (View b : new View[]{againButton, nextGuideButton, doneButton}) {
            ViewGroup.LayoutParams lp = b.getLayoutParams();
            lp.width = endButtonW;
            b.setLayoutParams(lp);
        }
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    // ---------------------------------------------------------------- 안내 열기

    private void onInteraction() {
        handler.removeCallbacks(autoReplayRunnable);
        if (!interacted) {
            interacted = true;
            if (item != null) markSeenAsync(item.id);
        }
        if (showingEnd) scheduleIdleFinish();
    }

    private void markSeenAsync(final String id) {
        io.execute(new Runnable() {
            @Override
            public void run() {
                store.markSeen(id);
            }
        });
    }

    private void openGuide(final int index) {
        handler.removeCallbacks(advanceRunnable);
        handler.removeCallbacks(autoReplayRunnable);
        handler.removeCallbacks(finishRunnable);
        stopAudio();
        stopVideo();
        if (index >= queue.length) {
            finish();
            return;
        }
        queueIndex = index;
        opened = true;
        autoReplays = 0;
        showingEnd = false;
        endCard.setVisibility(View.GONE);
        manifest = null;
        stepIndex = -1;
        loading.setVisibility(View.VISIBLE);
        final String id = queue[index];
        final int token = ++stepToken;
        io.execute(new Runnable() {
            @Override
            public void run() {
                final GuideStore.Item found = store.find(id);
                GuideManifest m = null;
                String error = null;
                if (found == null) {
                    error = getString(R.string.guide_err_missing);
                } else if (GuideNames.KIND_GUIDE.equals(found.kind)) {
                    try {
                        m = GuidePackage.load(store.dirFor(found.id));
                    } catch (GuideException e) {
                        error = e.getMessage();
                    }
                } else if (GuideNames.KIND_IMAGE.equals(found.kind)) {
                    String caption = GuideNames.captionFromFileName(found.name);
                    m = GuideManifest.single(found.title, found.file, caption);
                }
                final GuideManifest manifestFinal = m;
                final String errorFinal = error;
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (token != stepToken || isFinishing()) return;
                        onGuideLoaded(found, manifestFinal, errorFinal);
                    }
                });
            }
        });
    }

    private void onGuideLoaded(GuideStore.Item found, GuideManifest m, String error) {
        loading.setVisibility(View.GONE);
        item = found;
        if (found != null) {
            dir = store.dirFor(found.id);
            if (interacted || !auto) markSeenAsync(found.id);
        }
        if (error != null) {
            showError(error);
            return;
        }
        if (GuideNames.KIND_VIDEO.equals(found.kind)) {
            playVideo();
            return;
        }
        manifest = m;
        showStep(0);
    }

    private void restartCurrentGuide() {
        if (isVideo()) {
            restartVideo();
        } else if (manifest != null) {
            showStep(0);
        } else {
            openGuide(queueIndex);
        }
    }

    private boolean isVideo() {
        return item != null && GuideNames.KIND_VIDEO.equals(item.kind);
    }

    // ---------------------------------------------------------------- 단계 보여 주기

    private void showStep(int index) {
        if (manifest == null) return;
        final int token = ++stepToken;
        handler.removeCallbacks(advanceRunnable);
        handler.removeCallbacks(autoReplayRunnable);
        handler.removeCallbacks(finishRunnable);
        stopAudio();
        showingEnd = false;
        endCard.setVisibility(View.GONE);
        stepIndex = Math.max(0, Math.min(index, manifest.steps.size() - 1));
        final GuideManifest.Step s = manifest.steps.get(stepIndex);
        int total = manifest.steps.size();

        videoView.setVisibility(View.GONE);
        titleView.setText(manifest.title.isEmpty() ? item.title : manifest.title);
        counterView.setText(total > 1 ? getString(R.string.guide_counter, stepIndex + 1, total) : "");
        counterView.setVisibility(total > 1 ? View.VISIBLE : View.GONE);
        prevButton.setVisibility(View.VISIBLE);
        prevButton.setEnabled(stepIndex > 0);
        prevButton.setText(R.string.guide_prev);
        repeatButton.setText(R.string.guide_repeat);
        nextButton.setText(stepIndex < total - 1 ? R.string.guide_next : R.string.guide_finish);

        if (s.image != null) {
            bigText.setVisibility(View.GONE);
            imageView.setVisibility(View.VISIBLE);
            markView.setVisibility(View.VISIBLE);
            setCaption(s.text);
            loadImage(new File(dir, s.image), s, token);
        } else {
            imageView.setImageDrawable(null);
            markView.clear();
            imageView.setVisibility(View.GONE);
            bigText.setVisibility(View.VISIBLE);
            bigText.setText(s.text);
            setCaption("");
        }
        startAudio(s, token);
        handler.postDelayed(advanceRunnable, GuideManifest.dwellMillis(s));
    }

    /** 글자가 길수록 조금 작게(그래도 멀리서 읽히게). */
    private void setCaption(String text) {
        captionView.setText(text);
        int n = text.length();
        float sp = n <= 18 ? 34 : n <= 40 ? 30 : n <= 80 ? 26 : 22;
        captionView.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
    }

    private void next() {
        if (manifest == null) return;
        if (stepIndex < manifest.steps.size() - 1) {
            showStep(stepIndex + 1);
        } else {
            showEnd();
        }
    }

    private void loadImage(final File file, final GuideManifest.Step step, final int token) {
        imageView.setImageDrawable(null);
        markView.clear();
        loading.setVisibility(View.VISIBLE);
        DisplayMetrics dm = getResources().getDisplayMetrics();
        final int maxW = Math.max(dm.widthPixels, dm.heightPixels);
        final int maxH = Math.min(dm.widthPixels, dm.heightPixels);
        io.execute(new Runnable() {
            @Override
            public void run() {
                final Bitmap bmp = decode(file, maxW, maxH);
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (token != stepToken || isFinishing()) return;
                        loading.setVisibility(View.GONE);
                        if (bmp == null) {
                            imageView.setVisibility(View.GONE);
                            bigText.setVisibility(View.VISIBLE);
                            bigText.setText(step.text.isEmpty() ? getString(R.string.guide_err_image) : step.text);
                            return;
                        }
                        imageView.setImageBitmap(bmp);
                        markView.setMarks(step.marks, bmp.getWidth(), bmp.getHeight());
                    }
                });
            }
        });
    }

    /** 화면 크기에 맞게 줄여 읽고, 휴대폰 사진의 회전 정보(EXIF)를 반영합니다. */
    static Bitmap decode(File f, int maxW, int maxH) {
        String path = f.getAbsolutePath();
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(path, o);
        if (o.outWidth <= 0 || o.outHeight <= 0) return null;
        int rotation = exifRotation(path);
        int w = rotation % 180 == 0 ? o.outWidth : o.outHeight;
        int h = rotation % 180 == 0 ? o.outHeight : o.outWidth;
        float scale = Math.min(1f, Math.min((float) maxW / w, (float) maxH / h));
        int sample = 1;
        while (sample * 2 <= 1f / scale) sample *= 2;
        for (int attempt = 0; attempt < 3; attempt++) {
            BitmapFactory.Options d = new BitmapFactory.Options();
            d.inSampleSize = sample;
            try {
                Bitmap b = BitmapFactory.decodeFile(path, d);
                if (b == null) return null;
                if (rotation == 0) return b;
                Matrix m = new Matrix();
                m.postRotate(rotation);
                Bitmap r = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
                if (r != b) b.recycle();
                return r;
            } catch (OutOfMemoryError e) {
                sample *= 2;
            }
        }
        return null;
    }

    private static int exifRotation(String path) {
        try {
            int o = new ExifInterface(path).getAttributeInt(ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL);
            switch (o) {
                case ExifInterface.ORIENTATION_ROTATE_90:
                    return 90;
                case ExifInterface.ORIENTATION_ROTATE_180:
                    return 180;
                case ExifInterface.ORIENTATION_ROTATE_270:
                    return 270;
                default:
                    return 0;
            }
        } catch (IOException | RuntimeException e) {
            return 0;
        }
    }

    // ---------------------------------------------------------------- 소리(녹음 / 기계 음성)

    private void initTts() {
        tts = new TextToSpeech(getApplicationContext(), new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                if (status != TextToSpeech.SUCCESS || tts == null) return;
                int r = tts.setLanguage(Locale.KOREAN);
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) return;
                tts.setSpeechRate(0.9f); // 조금 천천히
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        postAudioDone(utteranceId);
                    }

                    @Override
                    public void onError(String utteranceId) {
                        postAudioDone(utteranceId);
                    }
                });
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        ttsReady = true;
                        // 첫 단계가 기계 음성을 기다리고 있었다면 지금 읽어 줍니다.
                        if (ttsPendingForStep && resumed && !showingEnd && manifest != null && stepIndex >= 0) {
                            ttsPendingForStep = false;
                            speak(manifest.steps.get(stepIndex).text, stepToken);
                        }
                    }
                });
            }
        });
    }

    private void postAudioDone(final String utteranceId) {
        handler.post(new Runnable() {
            @Override
            public void run() {
                if (String.valueOf(stepToken).equals(utteranceId)) onAudioDone(stepToken);
            }
        });
    }

    private void startAudio(GuideManifest.Step s, final int token) {
        ttsPendingForStep = false;
        if (!resumed) return;
        if (s.audio != null) {
            File f = new File(dir, s.audio);
            try {
                releasePlayer();
                player = new MediaPlayer();
                player.setAudioStreamType(AudioManager.STREAM_MUSIC);
                player.setDataSource(f.getAbsolutePath());
                player.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
                    @Override
                    public void onPrepared(MediaPlayer mp) {
                        if (token == stepToken) mp.start();
                    }
                });
                player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                    @Override
                    public void onCompletion(MediaPlayer mp) {
                        onAudioDone(token);
                    }
                });
                final String fallbackText = s.text;
                player.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                    @Override
                    public boolean onError(MediaPlayer mp, int what, int extra) {
                        // 녹음 파일을 이 태블릿이 못 읽으면 글자를 기계 음성으로 읽어 줍니다.
                        releasePlayer();
                        if (token == stepToken) {
                            audioPlaying = false;
                            if (manifest.speak && !speak(fallbackText, token)) onAudioDone(token);
                        }
                        return true;
                    }
                });
                audioPlaying = true;
                player.prepareAsync();
                return;
            } catch (IOException | RuntimeException e) {
                releasePlayer();
                audioPlaying = false;
            }
        }
        if (manifest.speak && !s.text.isEmpty()) {
            if (!speak(s.text, token) && !ttsReady) ttsPendingForStep = true;
        }
    }

    /** @return 읽기 시작했으면 true */
    private boolean speak(String text, int token) {
        if (!ttsReady || tts == null || text == null || text.trim().isEmpty()) return false;
        Bundle params = new Bundle();
        params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
        int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, String.valueOf(token));
        audioPlaying = r == TextToSpeech.SUCCESS;
        return audioPlaying;
    }

    private void onAudioDone(int token) {
        if (token != stepToken) return;
        audioPlaying = false;
        if (advanceWhenAudioEnds) {
            advanceWhenAudioEnds = false;
            handler.removeCallbacks(advanceRunnable);
            handler.postDelayed(advanceRunnable, AFTER_AUDIO_MS);
        }
    }

    private void stopAudio() {
        audioPlaying = false;
        advanceWhenAudioEnds = false;
        ttsPendingForStep = false;
        releasePlayer();
        if (tts != null && ttsReady) tts.stop();
    }

    private void releasePlayer() {
        if (player != null) {
            try {
                player.reset();
                player.release();
            } catch (RuntimeException ignored) {
            }
            player = null;
        }
    }

    /** 부모님 태블릿 소리가 거의 꺼져 있으면 안내하는 동안만 적당히 올렸다가 되돌립니다. */
    private void boostVolume() {
        if (!prefs.guideVolumeBoost() || savedVolume >= 0) return;
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return;
        try {
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int cur = am.getStreamVolume(AudioManager.STREAM_MUSIC);
            if (cur < Math.round(max * 0.4f)) {
                savedVolume = cur;
                am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(max * 0.6f), 0);
            }
        } catch (RuntimeException ignored) {
            // 방해 금지 모드 등에서는 바꿀 수 없습니다.
        }
    }

    private void restoreVolume() {
        if (savedVolume < 0) return;
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        try {
            if (am != null) am.setStreamVolume(AudioManager.STREAM_MUSIC, savedVolume, 0);
        } catch (RuntimeException ignored) {
        }
        savedVolume = -1;
    }

    private void playChime() {
        try {
            final ToneGenerator tg = new ToneGenerator(AudioManager.STREAM_MUSIC, 85);
            tg.startTone(ToneGenerator.TONE_PROP_ACK, 600);
            handler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    tg.release();
                }
            }, 1500);
        } catch (RuntimeException ignored) {
        }
    }

    // ---------------------------------------------------------------- 영상

    private void playVideo() {
        manifest = null;
        stepIndex = -1;
        videoPaused = false;
        imageView.setImageDrawable(null);
        imageView.setVisibility(View.GONE);
        markView.clear();
        bigText.setVisibility(View.GONE);
        titleView.setText(item.title);
        counterView.setVisibility(View.GONE);
        String caption = GuideNames.captionFromFileName(item.name);
        setCaption(caption.isEmpty() ? getString(R.string.guide_video_hint) : caption);
        nextButton.setText(R.string.guide_video_restart);
        prevButton.setVisibility(View.GONE);
        repeatButton.setText(R.string.guide_video_pause);
        videoView.setVisibility(View.VISIBLE);
        loading.setVisibility(View.VISIBLE);
        videoView.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
            @Override
            public void onPrepared(MediaPlayer mp) {
                loading.setVisibility(View.GONE);
                if (resumed && !videoPaused) videoView.start();
            }
        });
        videoView.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
            @Override
            public void onCompletion(MediaPlayer mp) {
                showEnd();
            }
        });
        videoView.setOnErrorListener(new MediaPlayer.OnErrorListener() {
            @Override
            public boolean onError(MediaPlayer mp, int what, int extra) {
                loading.setVisibility(View.GONE);
                showError(getString(R.string.guide_err_video));
                return true;
            }
        });
        videoView.setVideoPath(new File(dir, item.file).getAbsolutePath());
    }

    private void restartVideo() {
        showingEnd = false;
        endCard.setVisibility(View.GONE);
        handler.removeCallbacks(finishRunnable);
        handler.removeCallbacks(autoReplayRunnable);
        videoPaused = false;
        repeatButton.setText(R.string.guide_video_pause);
        videoView.seekTo(0);
        videoView.start();
    }

    private void toggleVideoPause() {
        if (videoView.isPlaying()) {
            videoView.pause();
            videoPaused = true;
            repeatButton.setText(R.string.guide_video_resume);
        } else {
            videoPaused = false;
            videoView.start();
            repeatButton.setText(R.string.guide_video_pause);
        }
    }

    private void stopVideo() {
        try {
            videoView.stopPlayback();
        } catch (RuntimeException ignored) {
        }
        videoView.setVisibility(View.GONE);
    }

    // ---------------------------------------------------------------- 끝 화면

    private void showEnd() {
        handler.removeCallbacks(advanceRunnable);
        stopAudio();
        showingEnd = true;
        endTitle.setText(R.string.guide_end_title);
        int remaining = queue.length - queueIndex - 1;
        if (remaining > 0) {
            endSub.setText(getString(R.string.guide_end_more, remaining));
            endSub.setVisibility(View.VISIBLE);
            nextGuideButton.setText(R.string.guide_next_guide);
            nextGuideButton.setVisibility(View.VISIBLE);
        } else {
            endSub.setVisibility(View.GONE);
            nextGuideButton.setVisibility(View.GONE);
        }
        againButton.setVisibility(View.VISIBLE);
        endCard.setVisibility(View.VISIBLE);
        if (auto && !interacted && autoReplays < AUTO_REPLAYS) {
            handler.postDelayed(autoReplayRunnable, AUTO_REPLAY_DELAY_MS);
        }
        scheduleIdleFinish();
    }

    private void showError(String message) {
        handler.removeCallbacks(advanceRunnable);
        stopAudio();
        stopVideo();
        showingEnd = true;
        endTitle.setText(R.string.guide_err_title);
        endSub.setText(message);
        endSub.setVisibility(View.VISIBLE);
        againButton.setVisibility(View.GONE);
        boolean more = queueIndex < queue.length - 1;
        nextGuideButton.setText(R.string.guide_next_guide);
        nextGuideButton.setVisibility(more ? View.VISIBLE : View.GONE);
        endCard.setVisibility(View.VISIBLE);
        scheduleIdleFinish();
    }

    private void scheduleIdleFinish() {
        handler.removeCallbacks(finishRunnable);
        handler.postDelayed(finishRunnable, interacted ? IDLE_FINISH_INTERACTED_MS : IDLE_FINISH_UNATTENDED_MS);
    }

    private float dp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }
}
