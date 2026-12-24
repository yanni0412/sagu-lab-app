import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // 앱인토스 콘솔에 등록한 appName 과 똑같아야 해요.
  appName: 'samguk-merge',
  permissions: [],
  webBundleDir: 'dist',
  webView: { bounces: false, pullToRefreshEnabled: false, overScrollMode: 'never' },
});
