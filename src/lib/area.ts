// 면적 변환. 1평 = 6자 × 6자 = (10/33 m × 6)² = 400/121 ㎡ ≈ 3.305785 ㎡
export const M2_PER_PYEONG = 400 / 121;

export const pyeongToM2 = (p: number) => p * M2_PER_PYEONG;
export const m2ToPyeong = (m2: number) => m2 / M2_PER_PYEONG;

/** 아파트에서 자주 보는 전용면적 (㎡) */
export const COMMON_APT_M2 = [39, 49, 59, 74, 84, 102, 114, 135];
