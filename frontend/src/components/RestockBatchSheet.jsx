import { useState } from "react";
import { setVariantStockStatus } from "../services/inventoryService";
import DateInputDMY from "./DateInputDMY";

export default function RestockBatchSheet({
  item,
  requireExpiry = true,
  onClose,
}) {
  const [expiryDate, setExpiryDate] = useState(item.expiryDate || "");
  const [stockQuantity, setStockQuantity] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleConfirm(e) {
    if (requireExpiry && !expiryDate) return;
    e.preventDefault();
    setSaving(true);
    try {
      await setVariantStockStatus(item.productId, item.variantId, {
        outOfStock: false,
        expiryDate: expiryDate || null,
        stockQuantity:
          stockQuantity === "" ? null : Number.parseInt(stockQuantity, 10),
      });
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
        onSubmit={handleConfirm}
      >
        <div className="sheet-handle" />

        <div className="sheet-header">
          <h2 className="sheet-title">Restocked Batch</h2>
        </div>

        <div className="sheet-body">
          <p className="sheet-restock-label">
            <strong>{item.productName}</strong>
            {item.variantLabel && item.variantLabel !== "Standard"
              ? ` · ${item.variantLabel}`
              : ""}
          </p>

          <div className="sheet-field">
            <span className="sheet-field-label">
              New Expiry Date {requireExpiry ? "*" : "(optional)"}
            </span>
            <DateInputDMY
              compact
              required={requireExpiry}
              value={expiryDate}
              onChange={setExpiryDate}
            />
          </div>

          <label className="sheet-field">
            <span className="sheet-field-label">
              New Stock Quantity (optional)
            </span>
            <input
              className="sheet-compact-input tabular-nums"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="Leave blank if not counting"
              value={stockQuantity}
              onChange={(e) =>
                setStockQuantity(e.target.value.replace(/\D/g, ""))
              }
            />
          </label>
        </div>

        <div className="sheet-footer">
          <button type="submit" className="sheet-primary-btn" disabled={saving}>
            {saving ? "Updating..." : "Confirm Restocked"}
          </button>
          <button
            type="button"
            className="sheet-secondary-btn"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
