// ../www/index.html 에 앱인토스 코드를 붙여 dist/ 를 만들어요.
import { build } from 'esbuild';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.OUT_DIR ?? `${root}dist`;
const release = process.env.RELEASE === '1';

const ids = {
  __AD_REWARDED_ID__: process.env.AD_REWARDED_ID ?? 'ait-ad-test-rewarded-id',
  __AD_INTERSTITIAL_ID__: process.env.AD_INTERSTITIAL_ID ?? 'ait-ad-test-interstitial-id',
};
if (release && Object.values(ids).some((v) => !v || v.startsWith('ait-ad-test-'))) {
  throw new Error('RELEASE=1 에는 AD_REWARDED_ID, AD_INTERSTITIAL_ID 가 모두 필요해요.');
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: [`${root}src/toss.js`],
  outfile: `${out}/toss.js`,
  bundle: true,
  format: 'iife',
  target: 'es2019',
  minify: true,
  define: Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, JSON.stringify(v)])),
  // 테스트에서만 SDK를 가짜로 바꿔 끼워요.
  alias: process.env.SDK_MOCK ? { '@apps-in-toss/web-framework': process.env.SDK_MOCK } : {},
});

const css = `<style>
  .topbar{padding-top:calc(6px + var(--toss-top, 0px));padding-bottom:6px;row-gap:6px}
  /* 첫 줄 오른쪽은 토스의 더보기·닫기 버튼 자리예요 */
  .topbar .brand{width:100%;padding-right:104px;min-height:34px}
  #specline,#btnShoot span{display:none}
  .tb-actions{width:100%;flex-wrap:nowrap}
  .tb-actions .btn{flex:1;padding-left:4px;padding-right:4px;white-space:nowrap}
  body{padding-bottom:var(--toss-bottom, 0px)}
  #btnRewardAd{align-self:flex-start}
</style>`;

let html = await readFile(`${root}../www/index.html`, 'utf8');
for (const marker of ['</style>', '</script>']) {
  if (!html.includes(marker)) throw new Error(`www/index.html 에 ${marker} 가 없어요.`);
}
// 게임 CSS 뒤, 게임 스크립트 뒤에 붙여요.
const cssAt = html.indexOf('</style>') + '</style>'.length;
html = html.slice(0, cssAt) + '\n' + css + html.slice(cssAt);
const jsAt = html.lastIndexOf('</script>') + '</script>'.length;
html = html.slice(0, jsAt) + '\n<script src="./toss.js"></script>' + html.slice(jsAt);
await writeFile(`${out}/index.html`, html);
console.log(`built ${out}`);
