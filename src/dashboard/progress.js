export function calculateProgressPercent(consumed, target) {
  if (!Number.isFinite(consumed) || consumed < 0 || !Number.isFinite(target) || target <= 0) return 0;
  return Math.min((consumed / target) * 100, 100);
}
