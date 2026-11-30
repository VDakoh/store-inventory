import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudOff,
  LayoutGrid,
  RotateCcw,
  Search,
  Tag,
  X,
} from 'lucide-react';
import {
  submitBulkPriceUpdates,
  useAllActiveVariantRows,
  useBrands,
} from '../services/inventoryService';
import {
  CATEGORIES,
  formatDateDMY,
  getCategoryLabel,
  getDaysLeft,
} from '../utils/formatters';

function toDraftFromRow(row) {
  return {
    price: String(row.price ?? 0),
    bulkLabel: row.bulkLabel || '',
    bulkPrice: row.bulkPrice != null ? String(row.bulkPrice) : '',
    expiryDateText: row.perishable && row.expiryDate ? formatDateDMY(row.expiryDate) : '',
  };
}

/**
 * Strictly validates dd/mm/yyyy text into ISO YYYY-MM-DD (or null when cleared).
 * Rejects impossible calendar dates such as 31/02/2027 or 29/02/2027.
 */
function parseStrictDMYToIso(rawText) {
  const trimmed = (rawText || '').trim();
  if (trimmed === '') {
    return { valid: true, iso: null };
  }

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) {
    return { valid: false, iso: null };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, iso: null };
  }

  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return { valid: false, iso: null };
  }

  return { valid: true, iso: `${match[3]}-${match[2]}-${match[1]}` };
}

function isRowDirty(row, draft) {
  if (!draft) return false;
  const origPrice = String(row.price ?? 0);
  const origBulkLabel = (row.bulkLabel || '').trim();
  const origBulkPrice = row.bulkPrice != null ? String(row.bulkPrice) : '';
  const origExpiryText = row.perishable && row.expiryDate ? formatDateDMY(row.expiryDate) : '';

  return (
    draft.price !== origPrice ||
    draft.bulkLabel.trim() !== origBulkLabel ||
    draft.bulkPrice !== origBulkPrice ||
    (row.perishable && draft.expiryDateText.trim() !== origExpiryText)
  );
}

function sanitizeDigits(raw) {
  return raw.replace(/\D/g, '');
}

function sanitizeDateChars(raw) {
  return raw.replace(/[^\d/]/g, '').slice(0, 10);
}

function getExpiryTone(isoDate) {
  if (!isoDate) return 'none';
  const daysLeft = getDaysLeft(isoDate);
  if (daysLeft != null && daysLeft <= 7) return 'danger';
  if (daysLeft != null && daysLeft <= 30) return 'warning';
  return 'safe';
}

export default function BulkPriceEditorPage() {
  const [category, setCategory] = useState('ALL');
  const [brand, setBrand] = useState('ALL');
  const [keyword, setKeyword] = useState('');

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [drafts, setDrafts] = useState({});
  const [targetField, setTargetField] = useState('price'); // 'price' | 'bulkPrice'
  const [batchMode, setBatchMode] = useState('addNaira'); // 'addNaira' | 'addPercent' | 'exact'
  const [customValue, setCustomValue] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null); // { tone: 'success'|'warning'|'error', text: string }

  const tableRef = useRef(null);

  const brands = useBrands() ?? [];
  const rawAllRows = useAllActiveVariantRows();
  const allRows = useMemo(() => rawAllRows ?? [], [rawAllRows]);

  const rows = useMemo(() => {
    const terms = keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return allRows.filter((row) => {
      if (category !== 'ALL' && row.category !== category) return false;
      if (brand !== 'ALL') {
        if (brand === '__NONE__' && row.brand) return false;
        if (brand !== '__NONE__' && row.brand !== brand) return false;
      }
      if (terms.length > 0) {
        const haystack = `${row.brand} ${row.productName} ${row.variantLabel} ${row.bulkLabel}`.toLowerCase();
        if (!terms.every((t) => haystack.includes(t))) return false;
      }
      return true;
    });
  }, [allRows, category, brand, keyword]);

  const rowsById = useMemo(() => {
    const map = new Map();
    for (const r of allRows) {
      map.set(r.variantId, r);
    }
    return map;
  }, [allRows]);

  const hasActiveFilters = category !== 'ALL' || brand !== 'ALL' || keyword.trim() !== '';

  const visibleSelectedIds = useMemo(() => {
    const next = [];
    for (const r of rows) {
      if (selectedIds.has(r.variantId)) {
        next.push(r.variantId);
      }
    }
    return next;
  }, [rows, selectedIds]);

  const allVisibleSelected = rows.length > 0 && visibleSelectedIds.length === rows.length;

  const dirtyRows = useMemo(() => {
    const dirty = [];
    for (const row of allRows) {
      const draft = drafts[row.variantId];
      if (isRowDirty(row, draft)) {
        dirty.push({ row, draft });
      }
    }
    return dirty;
  }, [allRows, drafts]);

  const invalidDateIds = useMemo(() => {
    const invalid = new Set();
    for (const { row, draft } of dirtyRows) {
      if (!row.perishable) continue;
      const parsed = parseStrictDMYToIso(draft.expiryDateText);
      if (!parsed.valid) {
        invalid.add(row.variantId);
      }
    }
    return invalid;
  }, [dirtyRows]);

  function handleClearFilters() {
    setCategory('ALL');
    setBrand('ALL');
    setKeyword('');
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const r of rows) next.delete(r.variantId);
      } else {
        for (const r of rows) next.add(r.variantId);
      }
      return next;
    });
  }

  function toggleSelectRow(variantId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(variantId)) {
        next.delete(variantId);
      } else {
        next.add(variantId);
      }
      return next;
    });
  }

  function updateCell(row, field, value) {
    setFeedback(null);
    setDrafts((prev) => {
      const current = prev[row.variantId] || toDraftFromRow(row);
      const updated = { ...current, [field]: value };
      if (!isRowDirty(row, updated)) {
        const clone = { ...prev };
        delete clone[row.variantId];
        return clone;
      }
      return { ...prev, [row.variantId]: updated };
    });
  }

  function applyBatchTransform(mode, amount) {
    if (visibleSelectedIds.length === 0 || !Number.isFinite(amount)) return;
    setFeedback(null);

    setDrafts((prev) => {
      const next = { ...prev };
      for (const variantId of visibleSelectedIds) {
        const row = rowsById.get(variantId);
        if (!row) continue;

        const current = next[variantId] || toDraftFromRow(row);
        const rawCurrent = current[targetField];

        if (targetField === 'bulkPrice' && mode !== 'exact' && rawCurrent === '') {
          continue;
        }

        const baseNumber = rawCurrent === '' ? 0 : Number.parseInt(rawCurrent, 10) || 0;
        let computed = baseNumber;

        if (mode === 'addNaira') {
          computed = Math.max(0, baseNumber + amount);
        } else if (mode === 'addPercent') {
          computed = Math.max(0, Math.round(baseNumber * (1 + amount / 100)));
        } else if (mode === 'exact') {
          computed = Math.max(0, amount);
        }

        const updated = { ...current, [targetField]: String(computed) };
        if (isRowDirty(row, updated)) {
          next[variantId] = updated;
        } else {
          delete next[variantId];
        }
      }
      return next;
    });
  }

  function handleApplyCustomBatch(e) {
    e.preventDefault();
    const numeric = Number.parseFloat(customValue);
    if (!Number.isFinite(numeric) || numeric < 0) return;
    applyBatchTransform(batchMode, batchMode === 'addPercent' ? numeric : Math.round(numeric));
    setCustomValue('');
  }

  function handleDiscardChanges() {
    setDrafts({});
    setFeedback(null);
  }

  async function handleCommitChanges() {
    if (dirtyRows.length === 0 || saving) return;

    if (invalidDateIds.size > 0) {
      setFeedback({
        tone: 'error',
        text: `Fix ${invalidDateIds.size} invalid expiry ${
          invalidDateIds.size === 1 ? 'date' : 'dates'
        } (use valid dd/mm/yyyy format) before applying changes.`,
      });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      const payload = dirtyRows.map(({ row, draft }) => {
        const parsedDate = row.perishable
          ? parseStrictDMYToIso(draft.expiryDateText)
          : { valid: true, iso: null };

        return {
          productId: row.productId,
          variantId: row.variantId,
          price: draft.price === '' ? 0 : Number.parseInt(draft.price, 10),
          bulkLabel: draft.bulkLabel.trim(),
          bulkPrice: draft.bulkPrice === '' ? null : Number.parseInt(draft.bulkPrice, 10),
          expiryDate: row.perishable ? parsedDate.iso : undefined,
        };
      });

      const result = await submitBulkPriceUpdates(payload);
      setDrafts({});
      setSelectedIds(new Set());

      if (result.mode === 'synced') {
        setFeedback({
          tone: 'success',
          text: `Updated ${result.updatedCount} ${
            result.updatedCount === 1 ? 'item' : 'items'
          } and synced immediately to the store database.`,
        });
      } else if (result.mode === 'syncing') {
        setFeedback({
          tone: 'success',
          text: `Updated ${result.updatedCount} ${
            result.updatedCount === 1 ? 'item' : 'items'
          } and queued for immediate background sync.`,
        });
      } else {
        setFeedback({
          tone: 'warning',
          text: `Saved ${result.updatedCount} ${
            result.updatedCount === 1 ? 'item' : 'items'
          } locally — will sync automatically as soon as the server reconnects.`,
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err.message || 'Could not apply bulk price changes.',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleCellKeyDown(e, rowIndex, colName) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const step = e.shiftKey ? -1 : 1;
    let cursor = rowIndex + step;
    while (cursor >= 0 && cursor < rows.length) {
      const selector = `input[data-row-idx="${cursor}"][data-col="${colName}"]`;
      const nextInput = tableRef.current?.querySelector(selector);
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
        return;
      }
      cursor += step;
    }
  }

  const quickButtons =
    targetField === 'price'
      ? [
          { label: '+₦50', amount: 50 },
          { label: '+₦100', amount: 100 },
        ]
      : [
          { label: '+₦500', amount: 500 },
          { label: '+₦1,000', amount: 1000 },
        ];

  return (
    <section className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Bulk Price Editor</h1>
          <p className="admin-page-subtitle">
            Filter by brand or size, edit prices and expiry dates inline, or batch-adjust selected
            rows in seconds.
          </p>
        </div>
      </div>

      <div className="bulk-filters-bar">
        <label className="bulk-filter-control">
          <LayoutGrid size={17} className="bulk-filter-icon" aria-hidden="true" />
          <select
            className="bulk-filter-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                Category: {cat.label}
              </option>
            ))}
          </select>
        </label>

        <label className="bulk-filter-control">
          <Tag size={17} className="bulk-filter-icon" aria-hidden="true" />
          <select
            className="bulk-filter-select"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            aria-label="Filter by brand"
          >
            <option value="ALL">Brand: All</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                Brand: {b}
              </option>
            ))}
            <option value="__NONE__">Brand: Unbranded</option>
          </select>
        </label>

        <div className="bulk-filter-control">
          <Search size={17} className="bulk-filter-icon" aria-hidden="true" />
          <input
            className="bulk-filter-input"
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Filter size/flavor (e.g. 1L, Onion, Carton)"
            aria-label="Filter by size, flavor, or keyword"
          />
          {keyword && (
            <button
              type="button"
              className="bulk-filter-clear"
              onClick={() => setKeyword('')}
              aria-label="Clear search text"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="bulk-clear-filters-btn"
          disabled={!hasActiveFilters}
          onClick={handleClearFilters}
        >
          <RotateCcw size={15} />
          <span>Clear Filters</span>
        </button>
      </div>

      <div className="bulk-toolbar">
        <div className="bulk-toolbar-top">
          <div className="bulk-selection-info tabular-nums">
            <span className="bulk-selected-count">
              {visibleSelectedIds.length} selected
            </span>
            {dirtyRows.length > 0 && (
              <span className="bulk-dirty-badge">
                {dirtyRows.length} unsaved {dirtyRows.length === 1 ? 'change' : 'changes'}
              </span>
            )}
            {invalidDateIds.size > 0 && (
              <span className="bulk-invalid-badge">
                <AlertTriangle size={13} />
                <span>
                  {invalidDateIds.size} invalid {invalidDateIds.size === 1 ? 'date' : 'dates'}
                </span>
              </span>
            )}
          </div>

          <div className="bulk-target-toggle" role="group" aria-label="Batch edit target price">
            <button
              type="button"
              className={`bulk-target-btn ${targetField === 'price' ? 'active' : ''}`}
              onClick={() => setTargetField('price')}
            >
              Single Price
            </button>
            <button
              type="button"
              className={`bulk-target-btn ${targetField === 'bulkPrice' ? 'active' : ''}`}
              onClick={() => setTargetField('bulkPrice')}
            >
              Bulk Price
            </button>
          </div>
        </div>

        <div className="bulk-actions-row">
          <div className="bulk-batch-controls">
            {quickButtons.map((btn) => (
              <button
                key={btn.label}
                type="button"
                className="bulk-quick-btn tabular-nums"
                disabled={visibleSelectedIds.length === 0}
                onClick={() => applyBatchTransform('addNaira', btn.amount)}
              >
                {btn.label}
              </button>
            ))}

            <form className="bulk-custom-group" onSubmit={handleApplyCustomBatch}>
              <select
                className="bulk-mode-select"
                value={batchMode}
                onChange={(e) => setBatchMode(e.target.value)}
                aria-label="Batch adjustment mode"
              >
                <option value="addNaira">Increase +₦</option>
                <option value="addPercent">Increase +%</option>
                <option value="exact">Set Exact ₦</option>
              </select>

              <input
                className="bulk-custom-input tabular-nums"
                type="text"
                inputMode="decimal"
                value={customValue}
                onChange={(e) => setCustomValue(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder={batchMode === 'addPercent' ? 'e.g. 10' : 'Amount'}
                aria-label="Batch adjustment amount"
              />

              <button
                type="submit"
                className="bulk-apply-selection-btn"
                disabled={visibleSelectedIds.length === 0 || customValue === ''}
              >
                Apply to Selected
              </button>
            </form>
          </div>

          <div className="bulk-toolbar-commit">
            {dirtyRows.length > 0 && (
              <button
                type="button"
                className="bulk-discard-btn"
                disabled={saving}
                onClick={handleDiscardChanges}
              >
                Discard
              </button>
            )}

            <button
              type="button"
              className="bulk-save-btn"
              disabled={dirtyRows.length === 0 || invalidDateIds.size > 0 || saving}
              onClick={handleCommitChanges}
            >
              <Check size={16} />
              <span>{saving ? 'Applying...' : 'Apply Changes'}</span>
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div className={`bulk-feedback-banner ${feedback.tone}`} role="status">
          {feedback.tone === 'success' ? (
            <CheckCircle2 size={18} />
          ) : feedback.tone === 'error' ? (
            <AlertTriangle size={18} />
          ) : (
            <CloudOff size={18} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="bulk-table-card">
        <div className="bulk-table-scroll">
          <table className="bulk-table" ref={tableRef}>
            <thead>
              <tr>
                <th className="bulk-col-check">
                  <input
                    type="checkbox"
                    className="bulk-checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all visible rows"
                  />
                </th>
                <th className="bulk-col-item">Product Name</th>
                <th className="bulk-col-price">Single Price (₦)</th>
                <th className="bulk-col-bulk-label">Bulk Label</th>
                <th className="bulk-col-price">Bulk Price (₦)</th>
                <th className="bulk-col-expiry">Expiry (dd/mm/yyyy)</th>
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="bulk-table-empty">
                    No items match the current filters. Click Clear Filters to show all items.
                  </td>
                </tr>
              ) : (
                rows.map((row, rowIndex) => {
                  const draft = drafts[row.variantId];
                  const active = draft || toDraftFromRow(row);
                  const dirty = isRowDirty(row, draft);
                  const selected = selectedIds.has(row.variantId);

                  const priceChanged = draft && draft.price !== String(row.price ?? 0);
                  const bulkLabelChanged =
                    draft && draft.bulkLabel.trim() !== (row.bulkLabel || '').trim();
                  const bulkPriceChanged =
                    draft &&
                    draft.bulkPrice !== (row.bulkPrice != null ? String(row.bulkPrice) : '');

                  const origExpiryText =
                    row.perishable && row.expiryDate ? formatDateDMY(row.expiryDate) : '';
                  const expiryChanged =
                    row.perishable && draft && draft.expiryDateText.trim() !== origExpiryText;
                  const parsedExpiry = row.perishable
                    ? parseStrictDMYToIso(active.expiryDateText)
                    : { valid: true, iso: null };
                  const expiryInvalid = row.perishable && !parsedExpiry.valid;
                  const expiryTone = expiryInvalid
                    ? 'invalid'
                    : getExpiryTone(parsedExpiry.iso);

                  const displayName =
                    row.variantLabel && row.variantLabel !== 'Standard'
                      ? `${row.productName} (${row.variantLabel})`
                      : row.productName;

                  return (
                    <tr
                      key={row.variantId}
                      className={`bulk-row ${selected ? 'selected' : ''} ${dirty ? 'dirty' : ''} ${
                        expiryInvalid ? 'has-error' : ''
                      }`}
                    >
                      <td className="bulk-col-check">
                        <input
                          type="checkbox"
                          className="bulk-checkbox"
                          checked={selected}
                          onChange={() => toggleSelectRow(row.variantId)}
                          aria-label={`Select ${displayName}`}
                        />
                      </td>

                      <td>
                        <div className="bulk-item-cell">
                          <span className="bulk-item-name">{displayName}</span>
                          <span className="bulk-item-meta">
                            {row.brand ? `${row.brand} · ` : ''}
                            {getCategoryLabel(row.category)}
                            {row.outOfStock ? ' · Out of Stock' : ''}
                          </span>
                        </div>
                      </td>

                      <td>
                        <div className="bulk-cell-input-wrap">
                          <span className="bulk-currency-prefix" aria-hidden="true">
                            ₦
                          </span>
                          <input
                            className={`bulk-cell-input has-prefix tabular-nums ${
                              priceChanged ? 'changed' : ''
                            }`}
                            type="text"
                            inputMode="numeric"
                            data-row-idx={rowIndex}
                            data-col="price"
                            value={active.price}
                            onChange={(e) =>
                              updateCell(row, 'price', sanitizeDigits(e.target.value))
                            }
                            onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'price')}
                            aria-label={`Single price for ${displayName}`}
                          />
                        </div>
                      </td>

                      <td>
                        <input
                          className={`bulk-cell-input ${bulkLabelChanged ? 'changed' : ''}`}
                          type="text"
                          data-row-idx={rowIndex}
                          data-col="bulkLabel"
                          value={active.bulkLabel}
                          placeholder="e.g. Pack (12)"
                          onChange={(e) => updateCell(row, 'bulkLabel', e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'bulkLabel')}
                          aria-label={`Bulk label for ${displayName}`}
                        />
                      </td>

                      <td>
                        <div className="bulk-cell-input-wrap">
                          <span className="bulk-currency-prefix" aria-hidden="true">
                            ₦
                          </span>
                          <input
                            className={`bulk-cell-input has-prefix tabular-nums ${
                              bulkPriceChanged ? 'changed' : ''
                            }`}
                            type="text"
                            inputMode="numeric"
                            data-row-idx={rowIndex}
                            data-col="bulkPrice"
                            value={active.bulkPrice}
                            placeholder="—"
                            onChange={(e) =>
                              updateCell(row, 'bulkPrice', sanitizeDigits(e.target.value))
                            }
                            onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'bulkPrice')}
                            aria-label={`Bulk price for ${displayName}`}
                          />
                        </div>
                      </td>

                      <td>
                        {row.perishable ? (
                          <div className="bulk-expiry-cell">
                            <input
                              className={`bulk-expiry-input tabular-nums ${expiryTone} ${
                                expiryChanged ? 'changed' : ''
                              }`}
                              type="text"
                              inputMode="numeric"
                              maxLength={10}
                              data-row-idx={rowIndex}
                              data-col="expiryDateText"
                              value={active.expiryDateText}
                              placeholder="dd/mm/yyyy"
                              onChange={(e) =>
                                updateCell(row, 'expiryDateText', sanitizeDateChars(e.target.value))
                              }
                              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'expiryDateText')}
                              aria-invalid={expiryInvalid}
                              aria-label={`Expiry date (dd/mm/yyyy) for ${displayName}`}
                            />
                            {expiryInvalid && (
                              <span className="bulk-expiry-error-text">Use valid dd/mm/yyyy</span>
                            )}
                          </div>
                        ) : (
                          <span className="bulk-expiry-pill none">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="bulk-keyboard-hint">
        Keyboard tip: Press <strong>Enter</strong> to jump straight to the next row in the same
        column, <strong>Shift + Enter</strong> to move up, or <strong>Tab</strong> to move across
        fields.
      </p>
    </section>
  );
}