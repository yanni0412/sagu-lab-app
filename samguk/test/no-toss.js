// 토스 밖 체험판용: 광고 없음
const off = () => {
  throw new Error('not in Toss');
};
export const Ads = { loadFullScreenAd: { isSupported: () => false }, showFullScreenAd: { isSupported: () => false } };
export const SafeAreaInsets = { get: off, subscribe: off };
export const Device = { triggerHaptic: async () => {} };
