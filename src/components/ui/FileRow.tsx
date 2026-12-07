// 순서 변경·삭제가 가능한 파일 목록의 한 줄
import type { ReactNode } from 'react';

interface Props {
  index: number;
  total: number;
  name: string;
  info?: ReactNode;
  thumb?: string;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
}

export default function FileRow({ index, total, name, info, thumb, onMove, onRemove }: Props) {
  return (
    <li className="file-item">
      <span className="idx">{index + 1}</span>
      {thumb && <img className="thumb" src={thumb} alt="" />}
      <div className="meta">
        <div className="fname" title={name}>{name}</div>
        {info && <div className="finfo">{info}</div>}
      </div>
      <div className="actions">
        <button type="button" className="btn btn-sm btn-ghost" aria-label="위로" disabled={index === 0} onClick={() => onMove(index, index - 1)}>↑</button>
        <button type="button" className="btn btn-sm btn-ghost" aria-label="아래로" disabled={index === total - 1} onClick={() => onMove(index, index + 1)}>↓</button>
        <button type="button" className="btn btn-sm btn-ghost" aria-label="삭제" onClick={() => onRemove(index)}>✕</button>
      </div>
    </li>
  );
}

/** 배열에서 항목 위치 옮기기 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}
