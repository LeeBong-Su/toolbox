// 파일 끌어다 놓기 + 클릭 선택 영역
import { useRef, useState, type ReactNode } from 'react';

interface Props {
  /** input accept 형식 (예: 'application/pdf,.pdf' / 'image/*') */
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  title?: string;
  hint?: ReactNode;
}

/** accept 문자열과 파일 형식이 맞는지 (드래그 앤 드롭은 accept가 적용되지 않아 직접 거른다) */
function matchesAccept(file: File, accept: string): boolean {
  const rules = accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (rules.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return rules.some((r) => (r.startsWith('.') ? name.endsWith(r) : r.endsWith('/*') ? type.startsWith(r.slice(0, -1)) : type === r));
}

export default function Dropzone({ accept, multiple = false, onFiles, title, hint }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);

  const handle = (list: FileList | null) => {
    if (!list) return;
    const all = Array.from(list);
    const files = all.filter((f) => matchesAccept(f, accept));
    // 형식이 안 맞는 파일은 조용히 버리지 않고 알려 준다
    setRejected(all.filter((f) => !files.includes(f)).map((f) => f.name));
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <div
      className={`dropzone${over ? ' over' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        handle(e.dataTransfer.files);
      }}
    >
      <span className="title">{title ?? (multiple ? '파일들을 끌어다 놓거나 클릭해서 선택' : '파일을 끌어다 놓거나 클릭해서 선택')}</span>
      {hint && <span className="small">{hint}</span>}
      {rejected.length > 0 && (
        <span className="small" style={{ color: 'var(--danger)' }}>
          이 도구에서 받지 않는 형식이라 뺐어요: {rejected.slice(0, 3).join(', ')}
          {rejected.length > 3 && ` 외 ${rejected.length - 3}개`}
        </span>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = ''; // 같은 파일을 다시 골라도 change가 일어나게
        }}
      />
    </div>
  );
}
