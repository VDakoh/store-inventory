import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import RestockBatchSheet from '../components/RestockBatchSheet';
import { useExpiringVariants } from '../services/inventoryService';
import { formatDateDMY, formatRelativeExpiry } from '../utils/formatters';

function ExpiryCard({ item, tone, badgeText, onRestock }) {
  return (
    <article className={`expiry-card tone-${tone}`}>
      <div className={`expiry-card-icon tone-${tone}`} aria-hidden="true">
        {tone === 'danger' ? <AlertTriangle size={24} /> : <Clock size={24} />}
      </div>

      <div className="expiry-card-body">
        <div className="expiry-card-top">
          <h3 className="expiry-item-name">
            {item.productName}
            {item.variantLabel && item.variantLabel !== 'Standard' ? ` · ${item.variantLabel}` : ''}
          </h3>
          <span className={`expiry-status-badge tone-${tone}`}>{badgeText}</span>
        </div>

        <p className="expiry-date-subtext tabular-nums">
          {formatRelativeExpiry(item.daysLeft)} ({formatDateDMY(item.expiryDate)})
        </p>

        <div className="expiry-card-actions">
          <button
            type="button"
            className={`restocked-outline-btn tone-${tone}`}
            onClick={() => onRestock(item)}
          >
            Restocked
          </button>
        </div>
      </div>
    </article>
  );
}

export default function ExpiryPage() {
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'EXPIRED' | 'URGENT' | 'MONTH'
  const [restockingItem, setRestockingItem] = useState(null);

  const items = useExpiringVariants(60) ?? [];

  const expiredItems = items.filter((i) => i.daysLeft < 0);
  const urgentItems = items.filter((i) => i.daysLeft >= 0 && i.daysLeft <= 7);
  const redSection = [...expiredItems, ...urgentItems];
  const amberSection = items.filter((i) => i.daysLeft >= 8 && i.daysLeft <= 30);
  const neutralSection = items.filter((i) => i.daysLeft >= 31 && i.daysLeft <= 60);

  function toggleFilter(target) {
    setFilter((prev) => (prev === target ? 'ALL' : target));
  }

  const showRed = filter === 'ALL' || filter === 'EXPIRED' || filter === 'URGENT';
  const visibleRed =
    filter === 'EXPIRED' ? expiredItems : filter === 'URGENT' ? urgentItems : redSection;
  const showAmber = filter === 'ALL' || filter === 'MONTH';
  const showNeutral = filter === 'ALL';

  return (
    <section>
      <div className="expiry-header-band">
        <h1 className="expiry-page-title">Expiring Soon</h1>

        <div className="expiry-summary-tabs">
          <button
            type="button"
            className={`expiry-summary-tab ${filter === 'EXPIRED' ? 'active' : ''}`}
            onClick={() => toggleFilter('EXPIRED')}
          >
            <AlertTriangle size={15} color="#c81e1e" />
            <span>{expiredItems.length} Expired</span>
          </button>

          <button
            type="button"
            className={`expiry-summary-tab ${filter === 'URGENT' ? 'active' : ''}`}
            onClick={() => toggleFilter('URGENT')}
          >
            <AlertTriangle size={15} color="#943f4d" />
            <span>{urgentItems.length} Urgent</span>
          </button>

          <button
            type="button"
            className={`expiry-summary-tab ${filter === 'MONTH' ? 'active' : ''}`}
            onClick={() => toggleFilter('MONTH')}
          >
            <Clock size={15} color="#943f4d" />
            <span>{amberSection.length} This Month</span>
          </button>
        </div>
      </div>

      <div className="expiry-content">
        {items.length === 0 ? (
          <div className="catalog-empty">
            <CheckCircle2 size={38} color="#16a34a" />
            <h3>All stock is fresh</h3>
            <p>No perishable items expire within the next 60 days.</p>
          </div>
        ) : (
          <>
            {showRed && visibleRed.length > 0 && (
              <div>
                <h2 className="expiry-section-title">EXPIRED &amp; URGENT (≤ 7 DAYS)</h2>
                <div className="expiry-card-list">
                  {visibleRed.map((item) => (
                    <ExpiryCard
                      key={item.variantId}
                      item={item}
                      tone="danger"
                      badgeText={item.daysLeft < 0 ? 'Expired' : 'Urgent'}
                      onRestock={setRestockingItem}
                    />
                  ))}
                </div>
              </div>
            )}

            {showAmber && amberSection.length > 0 && (
              <div>
                <h2 className="expiry-section-title">EXPIRING IN 8–30 DAYS</h2>
                <div className="expiry-card-list">
                  {amberSection.map((item) => (
                    <ExpiryCard
                      key={item.variantId}
                      item={item}
                      tone="warning"
                      badgeText="Expiring Soon"
                      onRestock={setRestockingItem}
                    />
                  ))}
                </div>
              </div>
            )}

            {showNeutral && neutralSection.length > 0 && (
              <div>
                <h2 className="expiry-section-title">EXPIRING IN 31–60 DAYS</h2>
                <div className="expiry-card-list">
                  {neutralSection.map((item) => (
                    <ExpiryCard
                      key={item.variantId}
                      item={item}
                      tone="neutral"
                      badgeText="Upcoming"
                      onRestock={setRestockingItem}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {restockingItem && (
        <RestockBatchSheet
          key={restockingItem.variantId}
          item={restockingItem}
          requireExpiry={true}
          onClose={() => setRestockingItem(null)}
        />
      )}
    </section>
  );
}