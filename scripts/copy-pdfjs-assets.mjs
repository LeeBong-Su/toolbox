// pdf.js가 실행 중에 fetch로 불러오는 리소스를 public/pdfjs/로 복사한다.
// - cmaps: 한글·한자 등 CJK 폰트가 임베드되지 않은 PDF를 그릴 때 필요
// - standard_fonts: 표준 14 폰트가 임베드되지 않은 PDF용
// - wasm: JPEG2000/JBIG2 이미지 디코더
// - iccs: 색상 프로파일
// dev/build 전에 자동 실행된다 (package.json의 predev, prebuild).
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pdfjsDir = dirname(require.resolve('pdfjs-dist/package.json'));
const outDir = join(root, 'public', 'pdfjs');

rmSync(outDir, { recursive: true, force: true });
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const src = join(pdfjsDir, name);
  if (!existsSync(src)) {
    console.warn(`[pdfjs-assets] ${name} 폴더가 없어 건너뜀`);
    continue;
  }
  cpSync(src, join(outDir, name), { recursive: true });
}
console.log(`[pdfjs-assets] ${outDir} 복사 완료`);
