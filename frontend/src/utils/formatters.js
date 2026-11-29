export const CATEGORIES = [
  { value: 'ALL', label: 'All' },
  { value: 'PROVISIONS', label: 'Provisions' },
  { value: 'SOFT_DRINKS', label: 'Soft Drinks' },
  { value: 'ALCOHOL', label: 'Alcohol' },
  { value: 'OTHER', label: 'Other' },
];

export const FORM_CATEGORIES = CATEGORIES.filter((c) => c.value !== 'ALL');

export function getCategoryLabel(category) {
  return CATEGORIES.find((c) => c.value === category)?.label || 'Other';
}

export function formatNaira(amount) {
  if (amount == null || Number.isNaN(Number(amount))) return '₦0';
  return `₦${Number(amount).toLocaleString('en-NG')}`;
}

/**
 * Formats ISO YYYY-MM-DD into dd/mm/yyyy (e.g. 25/11/2026).
 */
export function formatDateDMY(isoDate) {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Returns whole-day delta from local midnight (negative = expired, 0 = today).
 */
export function getDaysLeft(isoDate) {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(y, m - 1, d);
  return Math.round((expiry - today) / (1000 * 60 * 60 * 24));
}

export function formatRelativeExpiry(daysLeft) {
  if (daysLeft == null) return '';
  if (daysLeft < -1) return `Expired ${Math.abs(daysLeft)} days ago`;
  if (daysLeft === -1) return 'Expired yesterday';
  if (daysLeft === 0) return 'Expires today';
  if (daysLeft === 1) return '1 day left';
  return `${daysLeft} days left`;
}

export function formatShortExpiryPill(daysLeft) {
  if (daysLeft == null) return '';
  if (daysLeft < 0) return `Expired ${Math.abs(daysLeft)}d`;
  if (daysLeft === 0) return 'Today';
  return `${daysLeft}d left`;
}

export function formatBytesKB(bytes) {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}