export function formatValue(value, precision = 2) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: precision, minimumFractionDigits: precision }).format(value);
}
