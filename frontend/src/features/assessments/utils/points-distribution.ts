export function sumQuestionPoints(questions: ReadonlyArray<{ points: number }>): number {
  const sum = questions.reduce((acc, q) => acc + (Number.isFinite(q.points) ? q.points : 0), 0);
  return Math.round(sum * 100) / 100;
}

export function distributePointsQuarter(totalPoints: number, count: number): number[] {
  if (!Number.isFinite(totalPoints) || count < 1 || !Number.isInteger(count)) {
    throw new Error('Tổng điểm hoặc số câu không hợp lệ');
  }
  const totalQuarters = Math.round(totalPoints * 4);
  if (Math.abs(totalPoints * 4 - totalQuarters) > 1e-9 || totalQuarters < count) {
    throw new Error(`Tổng điểm tối thiểu ${count * 0.25} và phải là bội số 0.25`);
  }
  if (totalQuarters > count * 4000) {
    throw new Error(`Tổng điểm tối đa ${count * 1000}`);
  }
  const base = Math.floor(totalQuarters / count);
  const remainder = totalQuarters % count;
  return Array.from({ length: count }, (_, idx) => {
    const units = idx >= count - remainder ? base + 1 : base;
    return units / 4;
  });
}
