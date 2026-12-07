// 평 ↔ ㎡ 변환
import { useState } from 'react';
import { COMMON_APT_M2, m2ToPyeong, pyeongToM2 } from '@/lib/area';

const round = (n: number, d = 2) => (Number.isFinite(n) ? String(Math.round(n * 10 ** d) / 10 ** d) : '');

export default function AreaConverter() {
  // 마지막으로 고친 칸을 기준으로 다른 칸을 계산한다
  const [pyeong, setPyeong] = useState('25');
  const [m2, setM2] = useState(round(pyeongToM2(25)));

  const onPyeong = (v: string) => {
    setPyeong(v);
    setM2(v.trim() === '' ? '' : round(pyeongToM2(Number(v))));
  };
  const onM2 = (v: string) => {
    setM2(v);
    setPyeong(v.trim() === '' ? '' : round(m2ToPyeong(Number(v))));
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="row" style={{ alignItems: 'center' }}>
          <label className="field grow">평<input className="input" type="number" min={0} step="any" value={pyeong} onChange={(e) => onPyeong(e.target.value)} /></label>
          <span className="big-result" style={{ fontSize: 22, paddingBottom: 4 }}>⇄</span>
          <label className="field grow">제곱미터 (㎡)<input className="input" type="number" min={0} step="any" value={m2} onChange={(e) => onM2(e.target.value)} /></label>
        </div>
        <p className="muted small" style={{ margin: '10px 0 0' }}>1평 = 400/121㎡ ≈ 3.3058㎡ · 1㎡ ≈ 0.3025평</p>
      </section>
      <section className="card">
        <h2>아파트 전용면적 빠른 보기</h2>
        <div className="stat-grid">
          {COMMON_APT_M2.map((v) => (
            <button key={v} type="button" className="stat" style={{ border: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }} onClick={() => onM2(String(v))}>
              <div className="label">전용 {v}㎡</div>
              <div className="value" style={{ fontSize: 18 }}>{round(m2ToPyeong(v), 1)}평</div>
            </button>
          ))}
        </div>
        <p className="muted small" style={{ margin: '10px 0 0' }}>흔히 말하는 '34평형'은 공용 공간을 더한 공급면적 기준이라 전용면적(84㎡ ≈ 25.4평)보다 커요.</p>
      </section>
    </div>
  );
}
