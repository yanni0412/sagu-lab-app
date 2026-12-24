// 보상형 광고 하나를 부활·보상 2배에 함께 써요.
import { Ads, SafeAreaInsets } from '@apps-in-toss/web-framework';

const AD_GROUP_ID = __AD_REWARDED_ID__; // 빌드 때 AD_REWARDED_ID 로 바꿔 넣어요

let ready = false;
let loadingSince = 0;
let unload = () => {};
let changed = () => {};

function supported() {
  try {
    return Ads.loadFullScreenAd.isSupported() && Ads.showFullScreenAd.isSupported();
  } catch {
    return false;
  }
}

export function load() {
  if (!supported() || ready || Date.now() - loadingSince < 30000) return;
  loadingSince = Date.now();
  unload();
  unload = Ads.loadFullScreenAd({
    options: { adGroupId: AD_GROUP_ID },
    onEvent: (e) => {
      if (e.type !== 'loaded') return;
      loadingSince = 0;
      ready = true;
      changed();
    },
    onError: (err) => {
      console.warn('ad load failed', err);
      loadingSince = 0;
    },
  });
}

export const isReady = () => ready;
export const onChange = (fn) => (changed = fn);

/** 광고를 끝까지 보면 onReward, 닫히거나 실패하면 onClose 가 한 번 불려요. */
export function show({ onReward, onClose }) {
  if (!ready) return false;
  ready = false;
  let done = false;
  let unshow = () => {};
  const finish = () => {
    if (done) return;
    done = true;
    unshow();
    onClose();
    load();
  };
  unshow = Ads.showFullScreenAd({
    options: { adGroupId: AD_GROUP_ID },
    onEvent: (e) => {
      if (e.type === 'userEarnedReward') onReward();
      if (e.type === 'dismissed' || e.type === 'failedToShow') finish();
    },
    onError: (err) => {
      console.warn('ad show failed', err);
      finish();
    },
  });
  return true;
}

export function setupSafeArea() {
  const apply = ({ top, bottom }) => {
    document.documentElement.style.setProperty('--top', `${top}px`);
    document.documentElement.style.setProperty('--bottom', `${bottom}px`);
  };
  try {
    apply(SafeAreaInsets.get());
    SafeAreaInsets.subscribe({ onEvent: apply });
  } catch {
    /* 토스 앱 밖에서는 0 */
  }
}
