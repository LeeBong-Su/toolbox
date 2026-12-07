// OCR(tesseract.js)이 실행 중에 불러오는 파일을 public/ocr/로 복사한다. CDN 없이 같은 사이트에서 받게 하려고.
// - worker.min.js: 웹 워커
// - core/*.wasm.js: 인식 엔진 (브라우저 SIMD 지원에 따라 하나만 받는다, LSTM 전용 빌드)
// - lang/{kor,eng}.traineddata.gz: 학습 데이터 (4.0.0_best_int)
// dev/build 전에 자동 실행된다 (package.json의 predev, prebuild).
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const out = join(root, 'public', 'ocr');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

copyFileSync(join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), join(out, 'worker.min.js'));
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  copyFileSync(join(pkgDir('tesseract.js-core'), f), join(out, 'core', f));
}
for (const lang of ['kor', 'eng']) {
  copyFileSync(join(pkgDir(`@tesseract.js-data/${lang}`), '4.0.0_best_int', `${lang}.traineddata.gz`), join(out, 'lang', `${lang}.traineddata.gz`));
}
console.log(`[ocr-assets] ${out} 복사 완료`);
