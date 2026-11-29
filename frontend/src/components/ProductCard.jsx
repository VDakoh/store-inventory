import { AlertTriangle, Clock } from "lucide-react";
import ProductThumbnail from "./ProductThumbnail";
import {
  formatNaira,
  formatShortExpiryPill,
  getCategoryLabel,
  getDaysLeft,
} from "../utils/formatters";

export default function ProductCard({ product, onSelect }) {
  const showVariantLabels =
    product.variants.length > 1 || product.variants[0]?.label !== "Standard";

  return (
    <button
      type="button"
      className="product-card"
      onClick={() => onSelect(product)}
    >
      <div className="product-card-header">
        <ProductThumbnail
          productId={product.id}
          imageVersion={product.imageVersion}
          category={product.category}
          alt={product.name}
        />
        <div className="product-card-heading">
          <h2 className="product-card-title">{product.name}</h2>
          <div className="product-card-tags">
            {product.brand && (
              <span className="brand-pill">{product.brand}</span>
            )}
            <span
              className={`category-tag-pill ${product.category === "ALCOHOL" ? "tag-alcohol" : ""}`}
            >
              {getCategoryLabel(product.category)}
            </span>
          </div>
        </div>
      </div>

      <div className="variant-rows">
        {product.variants.map((variant) => {
          const daysLeft = product.perishable
            ? getDaysLeft(variant.expiryDate)
            : null;
          const showExpiry = daysLeft !== null && daysLeft <= 30;
          const isUrgent = daysLeft !== null && daysLeft <= 7;
          const hasPills =
            variant.bulkPrice != null ||
            variant.outOfStock ||
            variant.stockQuantity != null ||
            showExpiry;

          return (
            <div
              key={variant.id}
              className={`variant-line ${variant.outOfStock ? "is-out" : ""}`}
            >
              <div className="variant-line-top">
                <span className="variant-label">
                  {showVariantLabels ? variant.label : "Price"}
                </span>
                <span className="variant-single-price tabular-nums">
                  {formatNaira(variant.price)}
                </span>
              </div>

              {hasPills && (
                <div className="variant-line-pills tabular-nums">
                  {variant.bulkPrice != null && (
                    <span className="variant-bulk-pill">
                      {variant.bulkLabel ? `${variant.bulkLabel} ` : "Bulk "}
                      {formatNaira(variant.bulkPrice)}
                    </span>
                  )}
                  {variant.outOfStock && (
                    <span className="variant-oos-pill">Out of Stock</span>
                  )}
                  {!variant.outOfStock && variant.stockQuantity != null && (
                    <span className="variant-stock-qty">
                      {variant.stockQuantity} left
                    </span>
                  )}
                  {showExpiry && (
                    <span
                      className={`variant-expiry-pill ${isUrgent ? "danger" : "warning"}`}
                    >
                      {isUrgent ? (
                        <AlertTriangle size={12} />
                      ) : (
                        <Clock size={12} />
                      )}
                      <span>{formatShortExpiryPill(daysLeft)}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </button>
  );
}
