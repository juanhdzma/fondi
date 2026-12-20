export function quotaChangePct(next: number, current: number) {
  return current > 0 ? (next - current) / current * 100 : 0;
}
