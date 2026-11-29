import { useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDateDMY } from '../utils/formatters';

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function toIsoDate(year, monthIndex, day) {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function parseIsoParts(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return null;
  const [year, monthOneBased, day] = parts;
  if (monthOneBased < 1 || monthOneBased > 12 || day < 1 || day > 31) return null;
  return { year, month: monthOneBased - 1, day };
}

function parseIsoOrToday(iso) {
  const parsed = parseIsoParts(iso);
  if (parsed) {
    return { year: parsed.year, month: parsed.month };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

/**
 * Adds months to baseIso (or today if empty) without JS setMonth() overflow.
 * Example: 2026-11-29 + 3 months -> 2027-02-28 (never rolls over to March).
 */
function addMonthsSafe(baseIso, monthsToAdd) {
  const parsed = parseIsoParts(baseIso);
  const now = new Date();
  const baseYear = parsed ? parsed.year : now.getFullYear();
  const baseMonth = parsed ? parsed.month : now.getMonth();
  const baseDay = parsed ? parsed.day : now.getDate();

  const totalMonths = baseYear * 12 + baseMonth + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(baseDay, maxDayInTargetMonth);

  return {
    year: targetYear,
    month: targetMonth,
    day: targetDay,
    iso: toIsoDate(targetYear, targetMonth, targetDay),
  };
}

export default function DateInputDMY({
  id,
  value = '',
  onChange,
  placeholder = 'dd/mm/yyyy',
  required = false,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const [initialValue, setInitialValue] = useState(value);
  const [view, setView] = useState(() => parseIsoOrToday(value));

  const today = new Date();
  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
  const currentYear = today.getFullYear();

  const selectedParts = parseIsoParts(value);
  const minYear = Math.min(currentYear - 1, view.year, selectedParts?.year ?? currentYear);
  const maxYear = Math.max(
    currentYear + 10,
    view.year + 2,
    (selectedParts?.year ?? currentYear) + 2
  );
  const yearOptions = Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i);

  function openPicker() {
    setInitialValue(value || '');
    setView(parseIsoOrToday(value));
    setOpen(true);
  }

  function handleCancel() {
    onChange(initialValue);
    setOpen(false);
  }

  function stepMonth(delta) {
    setView((prev) => {
      const nextDate = new Date(prev.year, prev.month + delta, 1);
      return { year: nextDate.getFullYear(), month: nextDate.getMonth() };
    });
  }

  function applyQuickMonths(monthsAhead) {
    const next = addMonthsSafe(value, monthsAhead);
    onChange(next.iso);
    setView({ year: next.year, month: next.month });
  }

  function handleSelectDay(day) {
    onChange(toIsoDate(view.year, view.month, day));
    setOpen(false);
  }

  const firstDayOfMonth = new Date(view.year, view.month, 1);
  // Convert Sun=0..Sat=6 to Mon=0..Sun=6
  const leadingBlanks = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();

  return (
    <div className="date-dmy-wrap">
      <button
        id={id}
        type="button"
        className={`date-dmy-trigger tabular-nums ${compact ? 'compact' : ''}`}
        onClick={openPicker}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className={value ? '' : 'date-dmy-placeholder'}>
          {value ? formatDateDMY(value) : placeholder}
        </span>

        <span className="date-dmy-icons">
          {!required && value && (
            <span
              role="button"
              tabIndex={0}
              className="date-dmy-clear"
              aria-label="Clear date"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  e.preventDefault();
                  onChange('');
                }
              }}
            >
              <X size={13} />
            </span>
          )}
          <Calendar size={17} aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="date-modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="date-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Choose expiry date"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="date-modal-top">
              <h3 className="date-modal-title tabular-nums">
                {value ? formatDateDMY(value) : 'Select Expiry Date'}
              </h3>
              <button
                type="button"
                className="date-modal-close"
                onClick={handleCancel}
                aria-label="Close calendar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="date-quick-row">
              <button
                type="button"
                className="date-quick-pill"
                onClick={() => applyQuickMonths(3)}
              >
                +3 Months
              </button>
              <button
                type="button"
                className="date-quick-pill"
                onClick={() => applyQuickMonths(6)}
              >
                +6 Months
              </button>
              <button
                type="button"
                className="date-quick-pill"
                onClick={() => applyQuickMonths(12)}
              >
                +1 Year
              </button>
            </div>

            <div className="date-nav-row">
              <button
                type="button"
                className="date-nav-btn"
                onClick={() => stepMonth(-1)}
                aria-label="Previous month"
              >
                <ChevronLeft size={18} />
              </button>

              <div className="date-selects">
                <select
                  className="date-select"
                  value={view.month}
                  onChange={(e) => setView((v) => ({ ...v, month: Number(e.target.value) }))}
                  aria-label="Month"
                >
                  {MONTH_NAMES.map((label, idx) => (
                    <option key={label} value={idx}>
                      {label}
                    </option>
                  ))}
                </select>

                <select
                  className="date-select tabular-nums"
                  value={view.year}
                  onChange={(e) => setView((v) => ({ ...v, year: Number(e.target.value) }))}
                  aria-label="Year"
                >
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="date-nav-btn"
                onClick={() => stepMonth(1)}
                aria-label="Next month"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="date-weekdays">
              {WEEKDAYS.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="date-days-grid tabular-nums">
              {Array.from({ length: leadingBlanks }).map((_, idx) => (
                <span key={`blank-${idx}`} />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1;
                const iso = toIsoDate(view.year, view.month, day);
                const isSelected = iso === value;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    className={`date-day-cell ${isSelected ? 'selected' : ''} ${
                      isToday ? 'today' : ''
                    }`}
                    onClick={() => handleSelectDay(day)}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="date-modal-footer">
              {!required && value && (
                <button
                  type="button"
                  className="date-footer-btn"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                >
                  Clear
                </button>
              )}
              <button type="button" className="date-footer-btn" onClick={handleCancel}>
                Cancel
              </button>
              <button
                type="button"
                className="date-footer-btn primary"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}