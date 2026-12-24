// 테스트용 가짜 SDK: 광고가 바로 로드되고, 보여주면 보상 후 닫혀요.
window.__adLog = [];
const fn = (impl) => Object.assign(impl, { isSupported: () => true });
export const Ads = {
  loadFullScreenAd: fn(({ options, onEvent }) => {
    window.__adLog.push(`load:${options.adGroupId}`);
    setTimeout(() => onEvent({ type: 'loaded' }), 10);
    return () => {};
  }),
  showFullScreenAd: fn(({ options, onEvent }) => {
    window.__adLog.push(`show:${options.adGroupId}`);
    setTimeout(() => {
      if (options.adGroupId.includes('rewarded') && !window.__skipReward) onEvent({ type: 'userEarnedReward', data: {} });
      onEvent({ type: 'dismissed' });
    }, 10);
    return () => {};
  }),
};
export const SafeAreaInsets = { get: () => ({ top: 47, bottom: 34, left: 0, right: 0 }), subscribe: () => () => {} };
export const Device = { triggerHaptic: async ({ type }) => window.__adLog.push(`haptic:${type}`) };
