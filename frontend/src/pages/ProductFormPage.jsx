import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  Copy,
  Image as ImageIcon,
  Plus,
  Trash2,
} from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import DateInputDMY from '../components/DateInputDMY';
import {
  getProductImageBlob,
  prepareProductImage,
  queueProductImageDelete,
  queueProductImageUpload,
  saveProduct,
  softDeleteProduct,
  useBrands,
} from '../services/inventoryService';
import { FORM_CATEGORIES, formatBytesKB } from '../utils/formatters';

function buildInitialVariants(existingProduct) {
  if (!existingProduct || !existingProduct.variants?.length) {
    return [
      {
        id: null,
        label: 'Standard',
        price: '',
        bulkLabel: '',
        bulkPrice: '',
        expiryDate: '',
        outOfStock: false,
        stockQuantity: '',
      },
    ];
  }

  return existingProduct.variants.map((v) => ({
    id: v.id,
    label: v.label || 'Standard',
    price: v.price != null ? String(v.price) : '',
    bulkLabel: v.bulkLabel || '',
    bulkPrice: v.bulkPrice != null ? String(v.bulkPrice) : '',
    expiryDate: v.expiryDate || '',
    outOfStock: Boolean(v.outOfStock),
    stockQuantity: v.stockQuantity != null ? String(v.stockQuantity) : '',
  }));
}

function detectDifferentExpiryDates(existingProduct) {
  if (!existingProduct?.perishable || !existingProduct.variants?.length) return false;
  const dates = new Set(existingProduct.variants.map((v) => v.expiryDate || ''));
  return dates.size > 1;
}

function serializeFormSnapshot(fields) {
  return JSON.stringify({
    name: fields.name,
    brand: fields.brand,
    category: fields.category,
    perishable: Boolean(fields.perishable),
    differentExpiries: Boolean(fields.differentExpiries),
    sharedExpiryDate: fields.sharedExpiryDate,
    variants: fields.variants.map((v) => ({
      id: v.id || null,
      label: v.label,
      price: v.price,
      bulkLabel: v.bulkLabel,
      bulkPrice: v.bulkPrice,
      expiryDate: v.expiryDate,
      outOfStock: Boolean(v.outOfStock),
      stockQuantity: v.stockQuantity,
    })),
  });
}

export default function ProductFormPage({
  existingProduct = null,
  onDone,
  onCancel,
  onDirtyChange,
}) {
  const isEditing = Boolean(existingProduct);
  const existingBrands = useBrands() ?? [];

  const [name, setName] = useState(() => existingProduct?.name || '');
  const [brand, setBrand] = useState(() => existingProduct?.brand || '');
  const [category, setCategory] = useState(() => existingProduct?.category || 'PROVISIONS');
  const [perishable, setPerishable] = useState(() => Boolean(existingProduct?.perishable));
  const [differentExpiries, setDifferentExpiries] = useState(() =>
    detectDifferentExpiryDates(existingProduct)
  );
  const [sharedExpiryDate, setSharedExpiryDate] = useState(
    () => existingProduct?.variants?.find((v) => v.expiryDate)?.expiryDate || ''
  );
  const [variants, setVariants] = useState(() => buildInitialVariants(existingProduct));

  const [initialSnapshot] = useState(() =>
    serializeFormSnapshot({
      name: existingProduct?.name || '',
      brand: existingProduct?.brand || '',
      category: existingProduct?.category || 'PROVISIONS',
      perishable: Boolean(existingProduct?.perishable),
      differentExpiries: detectDifferentExpiryDates(existingProduct),
      sharedExpiryDate: existingProduct?.variants?.find((v) => v.expiryDate)?.expiryDate || '',
      variants: buildInitialVariants(existingProduct),
    })
  );

  const [photoFile, setPhotoFile] = useState(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [photoStatus, setPhotoStatus] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null);
  const [compressing, setCompressing] = useState(false);

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const isDirty = useMemo(() => {
    if (photoFile != null || photoRemoved) return true;
    const currentSnapshot = serializeFormSnapshot({
      name,
      brand,
      category,
      perishable,
      differentExpiries,
      sharedExpiryDate,
      variants,
    });
    return currentSnapshot !== initialSnapshot;
  }, [
    name,
    brand,
    category,
    perishable,
    differentExpiries,
    sharedExpiryDate,
    variants,
    photoFile,
    photoRemoved,
    initialSnapshot,
  ]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  useEffect(() => {
    if (!existingProduct) return;
    let active = true;
    let objectUrl = null;

    getProductImageBlob(existingProduct.id, existingProduct.imageVersion).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setPhotoPreviewUrl(objectUrl);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [existingProduct]);

  const matchingBrands = brand.trim()
    ? existingBrands
        .filter((b) => b.toLowerCase().includes(brand.trim().toLowerCase()) && b !== brand.trim())
        .slice(0, 5)
    : existingBrands.slice(0, 5);

  function sanitizeDigits(raw) {
    return raw.replace(/\D/g, '');
  }

  function handleRequestBack() {
    if (saving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onCancel();
  }

  function handleConfirmDiscard() {
    setShowDiscardConfirm(false);
    onDirtyChange?.(false);
    onCancel();
  }

  function updateVariant(index, field, value) {
    setVariants((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  }

  function handleAddVariant() {
    setVariants((prev) => [
      ...prev,
      {
        id: null,
        label: '',
        price: '',
        bulkLabel: '',
        bulkPrice: '',
        expiryDate: sharedExpiryDate || '',
        outOfStock: false,
        stockQuantity: '',
      },
    ]);
  }

  function handleDuplicateVariant(index) {
    const source = variants[index];
    setVariants((prev) => {
      const copy = {
        ...source,
        id: null,
        label: '',
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  }

  function handleRemoveVariant(index) {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, i) => i !== index));
  }

  async function handlePhotoSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setCompressing(true);
    setPhotoStatus('Optimizing photo...');

    try {
      const prepared = await prepareProductImage(file);
      const previewBlob = new Blob([prepared.bytes], { type: prepared.contentType });
      const nextUrl = URL.createObjectURL(previewBlob);

      setPhotoPreviewUrl((oldUrl) => {
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        return nextUrl;
      });
      setPhotoFile(prepared);
      setPhotoRemoved(false);
      setPhotoStatus(
        prepared.wasCompressed
          ? `Ready: ${formatBytesKB(prepared.originalSize)} → ${formatBytesKB(prepared.size)}`
          : `Ready: ${formatBytesKB(prepared.size)} (already optimized)`
      );
    } catch (err) {
      setPhotoStatus('');
      setError(err.message || 'Could not process that photo. Try another image.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  }

  function handleRemovePhoto() {
    setPhotoPreviewUrl((oldUrl) => {
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      return null;
    });
    setPhotoFile(null);
    setPhotoRemoved(true);
    setPhotoStatus('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please enter a product name.');
      return;
    }

    const cleanedVariants = variants.map((v, idx) => ({
      id: v.id || undefined,
      label: (v.label || '').trim() || (variants.length === 1 ? 'Standard' : `Option ${idx + 1}`),
      price: v.price === '' ? null : Number.parseInt(v.price, 10),
      bulkLabel: v.bulkLabel.trim() || null,
      bulkPrice: v.bulkPrice === '' ? null : Number.parseInt(v.bulkPrice, 10),
      expiryDate: perishable
        ? (differentExpiries ? v.expiryDate : sharedExpiryDate) || null
        : null,
      outOfStock: Boolean(v.outOfStock),
      stockQuantity: v.stockQuantity === '' ? null : Number.parseInt(v.stockQuantity, 10),
      sortOrder: idx + 1,
    }));

    if (cleanedVariants.some((v) => v.price == null)) {
      setError('Please enter a single price (₦) for every option.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveProduct({
        id: existingProduct?.id,
        brand,
        name,
        category,
        perishable,
        variants: cleanedVariants,
      });

      if (photoFile) {
        await queueProductImageUpload(saved.id, photoFile);
      } else if (photoRemoved && isEditing) {
        await queueProductImageDelete(saved.id);
      }

      onDirtyChange?.(false);
      onDone();
    } catch (err) {
      setError(err.message || 'Could not save product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct() {
    if (!existingProduct) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await softDeleteProduct(existingProduct.id);
      onDirtyChange?.(false);
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="form-page">
      <div className="form-topbar">
        <button type="button" className="form-back-btn" onClick={handleRequestBack}>
          <ChevronLeft size={22} />
          <span>Back</span>
        </button>
        <h1 className="form-title">{isEditing ? 'Edit Item' : 'Add New Item'}</h1>
        <span style={{ width: 64 }} />
      </div>

      {error && (
        <div className="form-error-banner" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="form-card">
          <h2 className="form-section-heading">Item Details</h2>

          <div className="field-group">
            <label className="field-label" htmlFor="product-name">
              Product Name *
            </label>
            <input
              id="product-name"
              className="text-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Indomie 70g (Small)"
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="product-brand">
              Brand (optional)
            </label>
            <input
              id="product-brand"
              className="text-input"
              list="existing-brands-list"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Indomie, Hollandia, 5Alive"
            />
            <datalist id="existing-brands-list">
              {existingBrands.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
            {matchingBrands.length > 0 && (
              <div className="brand-suggestions">
                {matchingBrands.map((b) => (
                  <button
                    key={b}
                    type="button"
                    className="brand-suggestion-chip"
                    onClick={() => setBrand(b)}
                  >
                    {b}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="field-group">
            <span className="field-label">Category</span>
            <div className="category-pill-grid">
              {FORM_CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  className={`category-select-pill ${category === cat.value ? 'selected' : ''}`}
                  onClick={() => setCategory(cat.value)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="form-card">
          <h2 className="form-section-heading">Photo (Optional)</h2>
          <div className="photo-picker-row">
            <div className="photo-preview-box">
              {photoPreviewUrl ? (
                <img src={photoPreviewUrl} alt="Product preview" />
              ) : (
                <ImageIcon size={24} />
              )}
            </div>

            <div className="photo-actions">
              <button
                type="button"
                className="photo-btn"
                disabled={compressing}
                onClick={() => cameraInputRef.current?.click()}
              >
                <Camera size={16} />
                <span>Camera</span>
              </button>

              <button
                type="button"
                className="photo-btn"
                disabled={compressing}
                onClick={() => galleryInputRef.current?.click()}
              >
                <ImageIcon size={16} />
                <span>Gallery</span>
              </button>

              {photoPreviewUrl && (
                <button
                  type="button"
                  className="photo-btn photo-btn-remove"
                  onClick={handleRemovePhoto}
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={handlePhotoSelected}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={handlePhotoSelected}
          />

          {photoStatus && <p className="photo-status-text">{photoStatus}</p>}
        </div>

        <div className="form-card">
          <div className="toggle-row">
            <div>
              <span className="field-label" style={{ display: 'block' }}>
                Perishable (tracks expiry date)
              </span>
              <span className="field-hint">Alerts you before stock expires</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={perishable}
              className={`toggle-switch ${perishable ? 'on' : ''}`}
              onClick={() => setPerishable((prev) => !prev)}
            >
              <span className="toggle-knob" />
            </button>
          </div>

          {perishable && (
            <>
              {!differentExpiries && (
                <div className="field-group" style={{ marginTop: 14 }}>
                  <label className="field-label" htmlFor="shared-expiry">
                    Earliest Expiry Date (all options)
                  </label>
                  <DateInputDMY
                    id="shared-expiry"
                    value={sharedExpiryDate}
                    onChange={setSharedExpiryDate}
                  />
                </div>
              )}

              {variants.length > 1 && (
                <div className="toggle-row" style={{ marginTop: 12 }}>
                  <span className="field-hint" style={{ fontWeight: 600, fontSize: 13 }}>
                    Different expiry dates per option?
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={differentExpiries}
                    className={`toggle-switch ${differentExpiries ? 'on' : ''}`}
                    onClick={() => setDifferentExpiries((prev) => !prev)}
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="form-card">
          <h2 className="form-section-heading">Sizes, Flavors &amp; Prices</h2>

          {variants.map((variant, idx) => (
            <div key={idx} className="variant-editor-card">
              <div className="variant-editor-top">
                <span className="variant-editor-badge">Option {idx + 1}</span>
                <div className="variant-editor-tools">
                  <button
                    type="button"
                    className="variant-tool-btn"
                    onClick={() => handleDuplicateVariant(idx)}
                  >
                    <Copy size={13} />
                    <span>Duplicate</span>
                  </button>

                  {variants.length > 1 && (
                    <button
                      type="button"
                      className="variant-tool-btn danger"
                      onClick={() => handleRemoveVariant(idx)}
                      aria-label="Remove option"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Size or Flavor Name</label>
                <input
                  className="text-input"
                  value={variant.label}
                  onChange={(e) => updateVariant(idx, 'label', e.target.value)}
                  placeholder="e.g. Chicken, Onion, 1L, Standard"
                />
              </div>

              <div className="form-two-col" style={{ marginBottom: 14 }}>
                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">Single Price (₦) *</label>
                  <input
                    className="text-input tabular-nums"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={variant.price}
                    onChange={(e) => updateVariant(idx, 'price', sanitizeDigits(e.target.value))}
                    placeholder="350"
                    required
                  />
                </div>

                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">Bulk Price (₦)</label>
                  <input
                    className="text-input tabular-nums"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={variant.bulkPrice}
                    onChange={(e) =>
                      updateVariant(idx, 'bulkPrice', sanitizeDigits(e.target.value))
                    }
                    placeholder="Optional"
                  />
                </div>
              </div>

              <div className="form-two-col" style={{ marginBottom: 12 }}>
                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">Bulk Label</label>
                  <input
                    className="text-input"
                    value={variant.bulkLabel}
                    onChange={(e) => updateVariant(idx, 'bulkLabel', e.target.value)}
                    placeholder="e.g. Carton (40)"
                  />
                </div>

                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">Stock Qty</label>
                  <input
                    className="text-input tabular-nums"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={variant.stockQuantity}
                    onChange={(e) =>
                      updateVariant(idx, 'stockQuantity', sanitizeDigits(e.target.value))
                    }
                    placeholder="Optional"
                  />
                </div>
              </div>

              {perishable && differentExpiries && (
                <div className="field-group" style={{ marginBottom: 12 }}>
                  <span className="field-label">Expiry Date for this Option</span>
                  <DateInputDMY
                    value={variant.expiryDate}
                    onChange={(nextDate) => updateVariant(idx, 'expiryDate', nextDate)}
                  />
                </div>
              )}

              <div className="toggle-row" style={{ minHeight: 36 }}>
                <span className="field-hint" style={{ fontWeight: 600 }}>
                  Currently out of stock?
                </span>
                <button
                  type="button"
                  className={`oos-toggle-pill ${variant.outOfStock ? 'active' : ''}`}
                  onClick={() => updateVariant(idx, 'outOfStock', !variant.outOfStock)}
                >
                  {variant.outOfStock ? 'Out of Stock' : 'In Stock'}
                </button>
              </div>
            </div>
          ))}

          <button type="button" className="add-variant-btn" onClick={handleAddVariant}>
            <Plus size={18} />
            <span>Add Size / Flavor</span>
          </button>
        </div>

        <button type="submit" className="form-submit-btn" disabled={saving || compressing}>
          {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Item'}
        </button>

        {isEditing && (
          <button
            type="button"
            className="form-delete-btn"
            disabled={saving}
            onClick={handleDeleteProduct}
          >
            {confirmDelete ? 'Tap again to confirm delete' : 'Delete Item'}
          </button>
        )}
      </form>

      {showDiscardConfirm && (
        <ConfirmDialog
          title={isEditing ? 'Discard changes?' : 'Discard new item?'}
          message={
            isEditing
              ? `You have unsaved edits to ${existingProduct.name}. Leaving now will revert your changes.`
              : 'You have started filling out this item. Leaving now will clear everything you entered.'
          }
          confirmLabel={isEditing ? 'Discard Changes' : 'Discard Item'}
          cancelLabel="Keep Editing"
          onConfirm={handleConfirmDiscard}
          onCancel={() => setShowDiscardConfirm(false)}
        />
      )}
    </section>
  );
}