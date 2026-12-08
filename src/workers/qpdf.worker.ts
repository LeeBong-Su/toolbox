// qpdf(wasm) 실행 워커. classic 워커라서 importScripts로 public/qpdf/qpdf.js(UMD, 전역 Module)를 불러온다.
// 작업마다 새 인스턴스를 만든다(메모리가 작업 뒤 바로 풀림). 이 빌드는 instantiateWasm·wasmBinary를 받지 않고
// locateFile만 읽어서, wasm 경로를 locateFile로 알려 준다 (파일은 브라우저 HTTP 캐시가 재사용).

interface QpdfFS {
  init(stdin: null, stdout: (c: number | null) => void, stderr: (c: number | null) => void): void;
  writeFile(path: string, data: Uint8Array): void;
  readFile(path: string): Uint8Array;
}
interface QpdfInstance {
  FS: QpdfFS;
  callMain(args: string[]): number;
}
type ModuleFactory = (opts: Record<string, unknown>) => Promise<QpdfInstance>;

interface Job {
  id: number;
  base: string;
  args: string[];
  files: Record<string, Uint8Array>;
  outputs: string[];
}

const scope = self as unknown as { Module?: ModuleFactory; importScripts(...u: string[]): void; postMessage(m: unknown, t?: Transferable[]): void };

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, base, args, files, outputs } = e.data;
  try {
    if (!scope.Module) scope.importScripts(`${base}qpdf.js`);
    const out: number[] = [];
    const err: number[] = [];
    const q = await scope.Module!({
      noInitialRun: true,
      locateFile: (p: string) => base + p,
      preRun: [(m: QpdfInstance) => m.FS.init(null, (c) => c !== null && out.push(c), (c) => c !== null && err.push(c))],
    });
    for (const [name, data] of Object.entries(files)) q.FS.writeFile(name, data);
    let code: number;
    try {
      code = q.callMain(args);
    } catch (x) {
      code = (x as { status?: number }).status ?? 1;
    }
    const res: Record<string, Uint8Array | null> = {};
    const transfer: Transferable[] = [];
    for (const n of outputs) {
      try {
        const b = q.FS.readFile(n);
        res[n] = b;
        transfer.push(b.buffer);
      } catch {
        res[n] = null;
      }
    }
    const dec = new TextDecoder();
    scope.postMessage({ id, code, out: dec.decode(new Uint8Array(out)), err: dec.decode(new Uint8Array(err)), files: res }, transfer);
  } catch (x) {
    scope.postMessage({ id, error: (x as Error)?.message ?? String(x) });
  }
};
