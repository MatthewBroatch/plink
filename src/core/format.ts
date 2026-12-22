const S = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td'];
let sci = false;
export const setNotation = (n: 'suffix' | 'scientific') => { sci = n === 'scientific'; };

export function fmt(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  if (n < 0) return '-' + fmt(-n);
  if (n < 10) return n % 1 < 0.05 || n % 1 > 0.95 ? String(Math.round(n)) : n.toFixed(1);
  if (n < 999.5) return String(Math.round(n));
  let e = Math.floor(Math.log10(n) / 3);
  let m = n / 10 ** (e * 3);
  if (m >= 999.5) { m /= 1000; e++; }
  if ((sci && e > 1) || e >= S.length) return n.toExponential(2).replace('+', '');
  return (m < 9.995 ? m.toFixed(2) : m < 99.95 ? m.toFixed(1) : m.toFixed(0)) + S[e];
}
export const pct = (x: number, d = 0) => (x * 100).toFixed(d) + '%';
export const mult = (x: number) => (x < 100 ? x.toFixed(2).replace(/\.?0+$/, '') : fmt(x)) + 'x';
export function time(s: number): string {
  s = Math.max(0, Math.ceil(s));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60 ? `${s % 60}s` : ''}`.trim();
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h}h ${m ? `${m}m` : ''}`.trim();
}
