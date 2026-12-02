import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { quickUpdateProductVariants } from '../services/inventoryService';
import ConfirmDialog from './ConfirmDialog';
import DateInputDMY from './DateInputDMY';

function buildDrafts(product) {
  return product.variants.map((v) => ({
    id: v.id,
    label: v.label,
    price: String(v.price ?? ''),
    bulkLabel: v.bulkLabel || '',
    bulkPrice: v.bulkPrice != null ? String(v.bulkPrice) : '',
    expiryDate: v.expiryDate || '',
    outOfStock: Boolean(v.outOfStock),
    stockQuantity: v.stockQuantity != null ? String(v.stockQuantity) : '',
  }));
}

export default function QuickEditSheet({ product, onClose, onEditFull }) {
  const [initialSnapshot] = useState(() => JSON.stringify(buildDrafts(product)));
  const [drafts, setDrafts] = useState(() => buildDrafts(product));
  const [saving, setSaving] = useState(false);

  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // 'close' | 'editFull' | null

  const backdropRef = useRef(null);
  const panelRef = useRef(null);
  const bodyRef = useRef(null);
  const dragRef = useRef(null);
  const closeTimerRef = useRef(null);

  const isMultiVariant = drafts.length > 1;

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(drafts) !== initialSnapshot,
    [drafts, initialSnapshot]
  );

  useEffect(() => {
    return () => {
      clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Lock background page scroll cleanly on iOS Safari, Android, and desktop
  useEffect(() => {
    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverscroll = html.style.overscrollBehaviorY;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehaviorY;

    html.style.overscrollBehaviorY = 'none';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    body.style.overscrollBehaviorY = 'none';

    return () => {
      html.style.overscrollBehaviorY = prevHtmlOverscroll;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehaviorY = prevBodyOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, []);

  // Block native pull-to-refresh and background touch scroll bleed on iOS Safari
  useEffect(() => {
    const backdropEl = backdropRef.current;
    const bodyEl = bodyRef.current;
    if (!backdropEl) return undefined;

    let lastBodyTouchY = 0;

    function handleBackdropTouchMove(e) {
      const target = e.target;
      if (target instanceof Element) {
        if (target.closest('.date-modal-backdrop') || target.closest('.confirm-backdrop')) {
          return;
        }
        if (target.closest('.sheet-body')) {
          return;
        }
        if (target.closest('button, a, input, select, textarea') && !dragRef.current) {
          return;
        }
      }
      if (e.cancelable) {
        e.preventDefault();
      }
    }

    function handleBodyTouchStart(e) {
      lastBodyTouchY = e.touches[0]?.clientY ?? 0;
    }

    function handleBodyTouchMove(e) {
      if (!bodyEl) return;
      const currentY = e.touches[0]?.clientY ?? lastBodyTouchY;
      const deltaY = currentY - lastBodyTouchY;
      lastBodyTouchY = currentY;

      const isScrollable = bodyEl.scrollHeight > bodyEl.clientHeight + 1;
      const atTop = bodyEl.scrollTop <= 0;
      const atBottom = bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 1;

      if (!isScrollable || (atTop && deltaY > 0) || (atBottom && deltaY < 0)) {
        if (e.cancelable) {
          e.preventDefault();
        }
      }
    }

    backdropEl.addEventListener('touchmove', handleBackdropTouchMove, { passive: false });
    if (bodyEl) {
      bodyEl.addEventListener('touchstart', handleBodyTouchStart, { passive: true });
      bodyEl.addEventListener('touchmove', handleBodyTouchMove, { passive: false });
    }

    return () => {
      backdropEl.removeEventListener('touchmove', handleBackdropTouchMove);
      if (bodyEl) {
        bodyEl.removeEventListener('touchstart', handleBodyTouchStart);
        bodyEl.removeEventListener('touchmove', handleBodyTouchMove);
      }
    };
  }, []);

  const animateAndClose = useCallback(() => {
    if (isClosing) return;
    setIsDragging(false);
    setIsClosing(true);
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, 200);
  }, [isClosing, onClose]);

  const requestClose = useCallback(() => {
    if (saving || isClosing) return;
    if (hasUnsavedChanges) {
      setDragY(0);
      setIsDragging(false);
      setPendingAction('close');
      return;
    }
    animateAndClose();
  }, [saving, isClosing, hasUnsavedChanges, animateAndClose]);

  const requestEditFull = useCallback(() => {
    if (saving || isClosing) return;
    if (hasUnsavedChanges) {
      setPendingAction('editFull');
      return;
    }
    onEditFull(product);
  }, [saving, isClosing, hasUnsavedChanges, onEditFull, product]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.date-modal-backdrop')) return;
      if (pendingAction) {
        setPendingAction(null);
        return;
      }
      requestClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingAction, requestClose]);

  function handleConfirmDiscard() {
    const action = pendingAction;
    setPendingAction(null);
    if (action === 'editFull') {
      onEditFull(product);
    } else {
      animateAndClose();
    }
  }

  function handleDragStart(e) {
    if (saving || isClosing || pendingAction) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea')) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      velocity: 0,
    };
    setIsDragging(true);
  }

  function handleDragMove(e) {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const rawDelta = e.clientY - dragRef.current.startY;
    const nextDelta = Math.max(0, rawDelta);

    const now = performance.now();
    const dt = now - dragRef.current.lastTime;
    if (dt > 0) {
      dragRef.current.velocity = (e.clientY - dragRef.current.lastY) / dt;
      dragRef.current.lastY = e.clientY;
      dragRef.current.lastTime = now;
    }

    setDragY(nextDelta);
  }

  function handleDragEnd(e) {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer may already be released
    }

    const finalDelta = Math.max(0, e.clientY - dragRef.current.startY);
    const velocity = dragRef.current.velocity;
    dragRef.current = null;
    setIsDragging(false);

    const panelHeight = panelRef.current?.offsetHeight || 420;
    const threshold = Math.min(110, panelHeight * 0.24);
    const shouldDismiss = finalDelta >= threshold || (velocity > 0.45 && finalDelta > 28);

    if (shouldDismiss) {
      if (hasUnsavedChanges) {
        setDragY(0);
        setPendingAction('close');
      } else {
        animateAndClose();
      }
    } else {
      setDragY(0);
    }
  }

  function handleDragCancel(e) {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    setDragY(0);
  }

  function updateDraft(index, field, value) {
    setDrafts((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  }

  function sanitizeDigits(raw) {
    return raw.replace(/\D/g, '');
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await quickUpdateProductVariants(
        product.id,
        drafts.map((d) => ({
          id: d.id,
          price: d.price === '' ? 0 : Number.parseInt(d.price, 10),
          bulkPrice:
            d.bulkPrice === '' ? null : Number.parseInt(d.bulkPrice, 10),
          expiryDate: product.perishable ? d.expiryDate || null : null,
          outOfStock: d.outOfStock,
          stockQuantity:
            d.stockQuantity === ''
              ? null
              : Number.parseInt(d.stockQuantity, 10),
        }))
      );
      animateAndClose();
    } finally {
      setSaving(false);
    }
  }

  const panelStyle = isClosing
    ? { transform: 'translateY(100%)' }
    : dragY > 0
      ? { transform: `translateY(${dragY}px)` }
      : undefined;

  return (
    <div
      ref={backdropRef}
      className={`sheet-backdrop ${isClosing ? 'closing' : ''}`}
      onClick={requestClose}
    >
      <form
        ref={panelRef}
        className={`sheet-panel ${isMultiVariant ? 'is-multi-variant' : ''} ${
          isDragging ? 'dragging' : ''
        } ${isClosing ? 'closing' : ''}`}
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSave}
      >
        <div
          className="sheet-drag-region"
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragCancel}
        >
          <div className="sheet-handle-wrap" aria-hidden="true">
            <div className="sheet-handle" />
          </div>

          <div className="sheet-header">
            <h2 className="sheet-title">{product.name}</h2>
            <div className="sheet-header-actions">
              <button
                type="button"
                className="sheet-edit-link"
                onClick={requestEditFull}
              >
                Edit full item
              </button>
              <button
                type="button"
                className="sheet-close-btn"
                onClick={requestClose}
                aria-label="Close quick edit"
              >
                <X size={19} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        </div>

        <div ref={bodyRef} className="sheet-body">
          {drafts.map((variant, idx) => {
            const hasBulk =
              Boolean(variant.bulkLabel) || variant.bulkPrice !== '';
            return (
              <div key={variant.id} className="sheet-variant-block">
                <div className="sheet-variant-top">
                  <span className="sheet-variant-name">{variant.label}</span>
                  <button
                    type="button"
                    className={`oos-toggle-pill ${variant.outOfStock ? 'active' : ''}`}
                    onClick={() =>
                      updateDraft(idx, 'outOfStock', !variant.outOfStock)
                    }
                  >
                    {variant.outOfStock ? 'Out of Stock' : 'In Stock'}
                  </button>
                </div>

                <div
                  className={`sheet-price-grid ${hasBulk ? '' : 'single-only'}`}
                >
                  <label className="sheet-field">
                    <span className="sheet-field-label">Single (₦)</span>
                    <input
                      className="sheet-price-input tabular-nums"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={variant.price}
                      onChange={(e) =>
                        updateDraft(
                          idx,
                          'price',
                          sanitizeDigits(e.target.value)
                        )
                      }
                    />
                  </label>

                  {hasBulk && (
                    <label className="sheet-field">
                      <span className="sheet-field-label">
                        {variant.bulkLabel || 'Bulk'} (₦)
                      </span>
                      <input
                        className="sheet-price-input tabular-nums"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={variant.bulkPrice}
                        onChange={(e) =>
                          updateDraft(
                            idx,
                            'bulkPrice',
                            sanitizeDigits(e.target.value)
                          )
                        }
                      />
                    </label>
                  )}
                </div>

                <div
                  className={`sheet-secondary-row ${product.perishable ? '' : 'qty-only'}`}
                >
                  {product.perishable && (
                    <div className="sheet-field">
                      <span className="sheet-field-label">Expiry Date</span>
                      <DateInputDMY
                        compact
                        value={variant.expiryDate}
                        onChange={(nextDate) =>
                          updateDraft(idx, 'expiryDate', nextDate)
                        }
                      />
                    </div>
                  )}

                  <label className="sheet-field">
                    <span className="sheet-field-label">
                      Stock Qty (optional)
                    </span>
                    <input
                      className="sheet-compact-input tabular-nums"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="Optional"
                      value={variant.stockQuantity}
                      onChange={(e) =>
                        updateDraft(
                          idx,
                          'stockQuantity',
                          sanitizeDigits(e.target.value)
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        <div className="sheet-footer">
          <button type="submit" className="sheet-primary-btn" disabled={saving}>
            {saving ? 'Saving...' : 'Save Prices'}
          </button>
        </div>
      </form>

      {pendingAction && (
        <ConfirmDialog
          title={
            pendingAction === 'editFull'
              ? 'Discard quick edits?'
              : 'Discard changes?'
          }
          message={
            pendingAction === 'editFull'
              ? `You have unsaved edits for ${product.name}. Opening the full editor will discard them.`
              : `You have unsaved edits for ${product.name}. Leaving now will revert your changes.`
          }
          confirmLabel={
            pendingAction === 'editFull'
              ? 'Discard & Continue'
              : 'Discard Changes'
          }
          cancelLabel="Keep Editing"
          onConfirm={handleConfirmDiscard}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </div>
  );
}