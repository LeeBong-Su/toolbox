// 파일 형식 판별 (가벼운 함수만. 무거운 디코더를 불러오지 않고 쓸 수 있게 따로 둔다)

/** TIFF 파일인지 (MIME 형식이 비어 있는 경우가 있어서 확장자도 본다) */
export const isTiffFile = (f: { name: string; type: string }) => /^image\/tiff?$/i.test(f.type) || /\.tiff?$/i.test(f.name);

/** Dropzone accept용 TIFF 형식 목록 */
export const TIFF_ACCEPT = 'image/tiff,.tif,.tiff';
