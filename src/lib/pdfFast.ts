// pdf-lib 읽기·쓰기 옵션.
// pdf-lib는 읽기(100개)·쓰기(50개) 객체마다 setTimeout(0)으로 쉬어 간다. 그런데 브라우저는 숨은 탭의
// 연속 타이머를 1초 간격으로 몰아서 깨운다 → 저장 중 다른 탭으로 가면 150쪽 저장이 5초 넘게 걸렸다
// (node에서는 0.05초). 쉬지 않고 한 번에 처리한다. 수백 쪽도 0.1초 안팎이라 화면이 멈추는 시간이 짧다.
export const PDF_LOAD_FAST = { parseSpeed: Infinity } as const;
export const PDF_SAVE_FAST = { objectsPerTick: Infinity } as const;
