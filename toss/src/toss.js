// 앱인토스 전용 코드: 광고 2종 + 안전 영역.
// 게임 본체(www/index.html)와는 window.__saguApp 과 sagu:* 이벤트로만 연결해요.
import { Ads, SafeAreaInsets } from '@apps-in-toss/web-framework';

// 빌드할 때 AD_REWARDED_ID / AD_INTERSTITIAL_ID 환경변수로 실제 ID를 넣어요. 없으면 테스트 ID.
const REWARDED_ID = __AD_REWARDED_ID__;
const INTERSTITIAL_ID = __AD_INTERSTITIAL_ID__;

const REWARD_CHIPS = 20;
const REWARD_DAILY_LIMIT = 5;
const INTERSTITIAL_EVERY = 3; // 스테이지 시작 n번마다
const INTERSTITIAL_GAP_MS = 3 * 60 * 1000;

const app = window.__saguApp;

function adsSupported() {
  try {
    return Ads.loadFullScreenAd.isSupported() && Ads.showFullScreenAd.isSupported();
  } catch {
    return false;
  }
}

/** 전면/보상형 광고 하나를 미리 불러 두고, 보여준 뒤 다시 불러와요. */
function fullScreenSlot(adGroupId, onChange) {
  let ready = false;
  let loadingSince = 0; // 응답 없이 멈추면 30초 뒤 다시 시도해요
  let unload = () => {};

  function load() {
    if (ready || Date.now() - loadingSince < 30000) return;
    loadingSince = Date.now();
    unload();
    unload = Ads.loadFullScreenAd({
      options: { adGroupId },
      onEvent: (e) => {
        if (e.type !== 'loaded') return;
        loadingSince = 0;
        ready = true;
        onChange();
      },
      onError: (err) => {
        console.warn('ad load failed', err);
        loadingSince = 0;
        onChange();
      },
    });
  }

  function show({ onReward, onClose } = {}) {
    if (!ready) return false;
    ready = false;
    onChange();
    app.pauseAudio();
    let done = false;
    let unshow = () => {};
    const finish = () => {
      if (done) return;
      done = true;
      app.resumeAudio();
      unshow();
      onClose?.();
      load();
    };
    unshow = Ads.showFullScreenAd({
      options: { adGroupId },
      onEvent: (e) => {
        if (e.type === 'userEarnedReward') onReward?.();
        if (e.type === 'dismissed' || e.type === 'failedToShow') finish();
      },
      onError: (err) => {
        console.warn('ad show failed', err);
        finish();
      },
    });
    return true;
  }

  return { load, show, isReady: () => ready };
}

function rewardedUsedToday() {
  try {
    const v = JSON.parse(localStorage.getItem('sagu-toss-reward'));
    return v && v.day === new Date().toDateString() ? v.n : 0;
  } catch {
    return 0;
  }
}

function countReward() {
  try {
    const v = { day: new Date().toDateString(), n: rewardedUsedToday() + 1 };
    localStorage.setItem('sagu-toss-reward', JSON.stringify(v));
  } catch {
    /* 저장이 안 되면 제한 없이 지나가요 */
  }
}

function setupAds() {
  const chipBar = document.querySelector('.chipbar');
  if (!chipBar || !adsSupported()) return; // 광고를 못 쓰는 환경이면 버튼 자체를 안 만들어요

  const btn = document.createElement('button');
  btn.id = 'btnRewardAd';
  btn.className = 'btn sm';
  chipBar.after(btn);

  const rewarded = fullScreenSlot(REWARDED_ID, render);
  const interstitial = fullScreenSlot(INTERSTITIAL_ID, () => {});

  function render() {
    const left = REWARD_DAILY_LIMIT - rewardedUsedToday();
    btn.disabled = left <= 0 || !rewarded.isReady();
    btn.textContent =
      left <= 0
        ? '오늘 광고 보상을 모두 받았어요'
        : rewarded.isReady()
          ? `광고 보고 칩 ${REWARD_CHIPS}개 받기 (오늘 ${left}번 남음)`
          : '광고를 준비하고 있어요';
  }

  btn.addEventListener('click', () => {
    if (rewardedUsedToday() >= REWARD_DAILY_LIMIT) return render();
    rewarded.show({
      onReward: () => {
        countReward();
        app.addChips(REWARD_CHIPS);
      },
      onClose: render,
    });
  });
  // 불러오기에 실패했을 수 있어서 미션 탭을 열 때마다 다시 시도해요.
  document.querySelector('[data-tab="mission"]')?.addEventListener('click', () => {
    rewarded.load();
    render();
  });

  let starts = 0;
  let lastShown = 0;
  window.addEventListener('sagu:stagestart', () => {
    interstitial.load();
    starts += 1;
    if (starts < INTERSTITIAL_EVERY || Date.now() - lastShown < INTERSTITIAL_GAP_MS) return;
    if (interstitial.show()) {
      starts = 0;
      lastShown = Date.now();
    }
  });

  render();
  rewarded.load();
  interstitial.load();
}

function setupSafeArea() {
  const apply = ({ top, bottom }) => {
    const root = document.documentElement.style;
    root.setProperty('--toss-top', `${top}px`);
    root.setProperty('--toss-bottom', `${bottom}px`);
  };
  try {
    apply(SafeAreaInsets.get());
    SafeAreaInsets.subscribe({ onEvent: apply });
  } catch {
    /* 토스 앱 밖에서는 0 */
  }
}

setupSafeArea();
setupAds();
