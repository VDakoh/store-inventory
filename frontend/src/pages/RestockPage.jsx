import { useState } from 'react';
import { Check, CheckCircle2, Copy, MessageCircle } from 'lucide-react';
import RestockBatchSheet from '../components/RestockBatchSheet';
import {
  buildWhatsAppShareUrl,
  formatWhatsAppRestockList,
  setVariantStockStatus,
  useOutOfStockVariants,
} from '../services/inventoryService';
import { formatNaira, getCategoryLabel } from '../utils/formatters';

export default function RestockPage() {
  const [copied, setCopied] = useState(false);
  const [restockingItem, setRestockingItem] = useState(null);

  const items = useOutOfStockVariants() ?? [];
  const formattedList = formatWhatsAppRestockList(items, "Rose's Store");
  const whatsAppUrl = buildWhatsAppShareUrl(formattedList);

  const grouped = items.reduce((acc, item) => {
    const key = item.category || 'OTHER';
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  async function handleCopy() {
    if (!formattedList) return;
    try {
      await navigator.clipboard.writeText(formattedList);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for restricted clipboard contexts
      const area = document.createElement('textarea');
      area.value = formattedList;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleMarkRestocked(item) {
    if (item.expiryDate) {
      setRestockingItem(item);
      return;
    }
    await setVariantStockStatus(item.productId, item.variantId, { outOfStock: false });
  }

  return (
    <section>
      <div className="expiry-header-band">
        <h1 className="expiry-page-title">Market Restock List</h1>
      </div>

      {items.length > 0 && (
        <div className="restock-actions-bar">
          <a
            className="whatsapp-btn"
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={18} />
            <span>Send to WhatsApp</span>
          </a>

          <button type="button" className="copy-list-btn" onClick={handleCopy}>
            {copied ? <Check size={18} color="#16a34a" /> : <Copy size={18} />}
            <span>{copied ? 'Copied!' : 'Copy List'}</span>
          </button>
        </div>
      )}

      <div className="expiry-content">
        {items.length === 0 ? (
          <div className="catalog-empty">
            <CheckCircle2 size={38} color="#16a34a" />
            <h3>Nothing out of stock</h3>
            <p>
              Tap any product card in Items and switch a size or flavor to Out of Stock to build your market list.
            </p>
          </div>
        ) : (
          Object.entries(grouped).map(([category, groupItems]) => (
            <div key={category}>
              <h2 className="expiry-section-title">
                {getCategoryLabel(category)} ({groupItems.length})
              </h2>
              <div className="expiry-card-list">
                {groupItems.map((item) => (
                  <article key={item.variantId} className="restock-card">
                    <div className="restock-card-info">
                      <h3 className="restock-card-title">
                        {item.productName}
                        {item.variantLabel && item.variantLabel !== 'Standard'
                          ? ` · ${item.variantLabel}`
                          : ''}
                      </h3>
                      <p className="restock-card-meta tabular-nums">
                        Last price: {formatNaira(item.price)}
                        {item.bulkPrice != null
                          ? ` · ${item.bulkLabel || 'Bulk'} ${formatNaira(item.bulkPrice)}`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="restocked-outline-btn tone-neutral"
                      onClick={() => handleMarkRestocked(item)}
                    >
                      Restocked
                    </button>
                  </article>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {restockingItem && (
        <RestockBatchSheet
          key={restockingItem.variantId}
          item={restockingItem}
          requireExpiry={false}
          onClose={() => setRestockingItem(null)}
        />
      )}
    </section>
  );
}