// qpdf(wasm)를 public/qpdf/로 복사한다. 웹 워커가 importScripts로 같은 사이트에서 불러온다.
// dev/build 전에 자동 실행된다 (package.json의 predev, prebuild).
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = dirname(require.resolve('@neslinesli93/qpdf-wasm/package.json'));
const out = join(root, 'public', 'qpdf');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['dist/qpdf.js', 'dist/qpdf.wasm', 'LICENSE']) copyFileSync(join(pkg, f), join(out, f.split('/').pop()));
console.log(`[qpdf-assets] ${out} 복사 완료`);
