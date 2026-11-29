import { useState } from "react";
import { quickUpdateProductVariants } from "../services/inventoryService";
import DateInputDMY from "./DateInputDMY";

export default function QuickEditSheet({ product, onClose, onEditFull }) {
  const [drafts, setDrafts] = useState(() =>
    product.variants.map((v) => ({
      id: v.id,
      label: v.label,
      price: String(v.price ?? ""),
      bulkLabel: v.bulkLabel || "",
      bulkPrice: v.bulkPrice != null ? String(v.bulkPrice) : "",
      expiryDate: v.expiryDate || "",
      outOfStock: Boolean(v.outOfStock),
      stockQuantity: v.stockQuantity != null ? String(v.stockQuantity) : "",
    })),
  );
  const [saving, setSaving] = useState(false);

  function updateDraft(index, field, value) {
    setDrafts((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item,
      ),
    );
  }

  function sanitizeDigits(raw) {
    return raw.replace(/\D/g, "");
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await quickUpdateProductVariants(
        product.id,
        drafts.map((d) => ({
          id: d.id,
          price: d.price === "" ? 0 : Number.parseInt(d.price, 10),
          bulkPrice:
            d.bulkPrice === "" ? null : Number.parseInt(d.bulkPrice, 10),
          expiryDate: product.perishable ? d.expiryDate || null : null,
          outOfStock: d.outOfStock,
          stockQuantity:
            d.stockQuantity === ""
              ? null
              : Number.parseInt(d.stockQuantity, 10),
        })),
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet-panel"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSave}
      >
        <div className="sheet-handle" />

        <div className="sheet-header">
          <h2 className="sheet-title">{product.name}</h2>
          <button
            type="button"
            className="sheet-edit-link"
            onClick={() => onEditFull(product)}
          >
            Edit full item
          </button>
        </div>

        <div className="sheet-body">
          {drafts.map((variant, idx) => {
            const hasBulk =
              Boolean(variant.bulkLabel) || variant.bulkPrice !== "";
            return (
              <div key={variant.id} className="sheet-variant-block">
                <div className="sheet-variant-top">
                  <span className="sheet-variant-name">{variant.label}</span>
                  <button
                    type="button"
                    className={`oos-toggle-pill ${variant.outOfStock ? "active" : ""}`}
                    onClick={() =>
                      updateDraft(idx, "outOfStock", !variant.outOfStock)
                    }
                  >
                    {variant.outOfStock ? "Out of Stock" : "In Stock"}
                  </button>
                </div>

                <div
                  className={`sheet-price-grid ${hasBulk ? "" : "single-only"}`}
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
                          "price",
                          sanitizeDigits(e.target.value),
                        )
                      }
                    />
                  </label>

                  {hasBulk && (
                    <label className="sheet-field">
                      <span className="sheet-field-label">
                        {variant.bulkLabel || "Bulk"} (₦)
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
                            "bulkPrice",
                            sanitizeDigits(e.target.value),
                          )
                        }
                      />
                    </label>
                  )}
                </div>

                <div
                  className={`sheet-secondary-row ${product.perishable ? "" : "qty-only"}`}
                >
                  {product.perishable && (
                    <div className="sheet-field">
                      <span className="sheet-field-label">Expiry Date</span>
                      <DateInputDMY
                        compact
                        value={variant.expiryDate}
                        onChange={(nextDate) =>
                          updateDraft(idx, "expiryDate", nextDate)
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
                          "stockQuantity",
                          sanitizeDigits(e.target.value),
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
            {saving ? "Saving..." : "Save Prices"}
          </button>
        </div>
      </form>
    </div>
  );
}
