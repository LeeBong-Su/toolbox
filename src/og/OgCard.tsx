// 공유 미리보기(og:image) 카드 1200×630. 빌드 때 satori가 이 JSX를 SVG로 그린다.
// satori 제약: 자식이 둘 이상인 div는 display:flex가 필요하고, 글꼴에 없는 글자(이모지 등)는 안 그려진다.
// 글꼴은 ToolboxKR(한글·라틴·화살표만 있는 Pretendard 축소판)이라 분류 아이콘(이모지)은 넣지 않는다.

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

export interface OgCardProps {
  /** 오른쪽 위 꼬리표 (분류 이름) */
  eyebrow?: string;
  title: string;
  description: string;
  badges: string[];
  /** 오른쪽 아래 주소 (예: toolbox.bun-s.com) */
  host?: string;
  /** 로고 이미지 data URI */
  logo: string;
}

const PAD_X = 72;

const BG = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}">` +
    `<circle cx="1180" cy="690" r="330" fill="#3730a3"/><circle cx="1000" cy="-40" r="170" fill="#36309a"/></svg>`,
).toString('base64')}`;

/** ToolboxKR 글꼴에 없는 글자를 비슷한 글자로 바꾼다 (없으면 satori가 빈 네모로 그린다) */
const GLYPH_FALLBACK: Record<string, string> = { '㎡': 'm²' };
export const ogText = (s: string) => s.replace(/[㎡]/g, (c) => GLYPH_FALLBACK[c] ?? c);

/** 한글·전각은 1em, 그 밖은 약 0.56em으로 보고 제목 글자 크기를 정한다 (넘치면 satori가 줄을 바꾼다) */
export function titleFontSize(title: string): number {
  const em = [...title].reduce((w, ch) => w + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : 0.56), 0);
  const fit = Math.floor((OG_WIDTH - PAD_X * 2) / Math.max(em, 1));
  return Math.max(60, Math.min(96, fit));
}

export function OgCard({ eyebrow, title, description, badges, host, logo }: OgCardProps) {
  return (
    <div
      style={{
        width: OG_WIDTH,
        height: OG_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        // satori 기본값은 content-box라 padding만큼 카드가 커진다 (1344×750으로 잘려 나감)
        boxSizing: 'border-box',
        padding: `60px ${PAD_X}px`,
        // 그라데이션은 PNG 압축이 안 돼서(장당 170KB) 단색 + 장식 원으로 그린다.
        // 원을 absolute div로 두면 satori가 글자 위에 칠해서, 배경 이미지(SVG)로 깐다
        backgroundColor: '#312e81',
        backgroundImage: `url(${BG})`,
        backgroundSize: `${OG_WIDTH}px ${OG_HEIGHT}px`,
        color: '#ffffff',
        fontFamily: 'ToolboxKR',
      }}
    >
      {/* 위: 로고 + 사이트 이름 + 분류 */}
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ display: 'flex', background: '#ffffff', borderRadius: 16, padding: 8 }}>
          <img src={logo} width={48} height={48} />
        </div>
        <div style={{ fontSize: 40, marginLeft: 20, letterSpacing: -0.5 }}>Toolbox</div>
        {eyebrow && (
          <div
            style={{
              marginLeft: 'auto',
              fontSize: 30,
              padding: '8px 26px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.16)',
            }}
          >
            {eyebrow}
          </div>
        )}
      </div>

      {/* 가운데: 도구 이름 + 설명 */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: titleFontSize(title), lineHeight: 1.15, letterSpacing: -1.5, wordBreak: 'keep-all' }}>{ogText(title)}</div>
        <div
          style={{
            fontSize: 34,
            lineHeight: 1.45,
            marginTop: 26,
            color: 'rgba(255,255,255,0.84)',
            // 한글을 단어 중간에서 끊지 않는다 ('바로' → '바 / 로' 방지)
            wordBreak: 'keep-all',
            // 두 줄 넘으면 '…'로 줄인다 (분류 카드는 도구가 늘면 길어진다)
            display: 'block',
            lineClamp: 2,
          }}
        >
          {ogText(description)}
        </div>
      </div>

      {/* 아래: 특징 배지 + 주소 */}
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {badges.map((b, i) => (
          <div
            key={b}
            style={{
              fontSize: 27,
              padding: '8px 22px',
              marginLeft: i === 0 ? 0 : 14,
              borderRadius: 999,
              border: '2px solid rgba(255,255,255,0.4)',
            }}
          >
            {b}
          </div>
        ))}
        {host && <div style={{ marginLeft: 'auto', fontSize: 28, color: 'rgba(255,255,255,0.8)' }}>{host}</div>}
      </div>
    </div>
  );
}
