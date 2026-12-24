import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.OUT_DIR ?? `${root}dist`;
const rewarded = process.env.AD_REWARDED_ID ?? 'ait-ad-test-rewarded-id';
if (process.env.RELEASE === '1' && (!rewarded || rewarded.startsWith('ait-ad-test-'))) {
  throw new Error('RELEASE=1 에는 AD_REWARDED_ID 가 필요해요.');
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: [`${root}src/main.js`],
  outfile: `${out}/game.js`,
  bundle: true,
  format: 'iife',
  target: 'es2019',
  minify: true,
  define: { __AD_REWARDED_ID__: JSON.stringify(rewarded), __TEST__: String(!!process.env.SDK_MOCK) },
  alias: process.env.SDK_MOCK ? { '@apps-in-toss/web-framework': process.env.SDK_MOCK } : {},
});
await copyFile(`${root}src/index.html`, `${out}/index.html`);
console.log(`built ${out}`);
