import { useState } from 'react';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { clearAuthSession } from '../services/apiClient';
import {
  exportCatalogAsCsv,
  exportCatalogAsJson,
  useExpiringVariants,
  useOutOfStockVariants,
  useProducts,
} from '../services/inventoryService';
import { useSyncStatus } from '../services/syncEngine';

export default function BackupSettingsPage() {
  const [exportMessage, setExportMessage] = useState('');
  const [exporting, setExporting] = useState(false);

  const products = useProducts() ?? [];
  const expiring30d = useExpiringVariants(30) ?? [];
  const outOfStock = useOutOfStockVariants() ?? [];
  const { status, pendingCount, lastSyncedAt, triggerSync } = useSyncStatus();

  const totalVariants = products.reduce((sum, p) => sum + (p.variants?.length || 0), 0);

  async function handleExportCsv() {
    setExporting(true);
    setExportMessage('');
    try {
      const result = await exportCatalogAsCsv();
      setExportMessage(
        `Downloaded ${result.filename} (${result.totalProducts} products, ${result.totalVariants} variants).`
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleExportJson() {
    setExporting(true);
    setExportMessage('');
    try {
      const result = await exportCatalogAsJson();
      setExportMessage(
        `Downloaded ${result.filename} (${result.totalProducts} products, ${result.totalVariants} variants).`
      );
    } finally {
      setExporting(false);
    }
  }

  const formattedLastSync = lastSyncedAt
    ? new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastSyncedAt))
    : 'Never synced';

  return (
    <section className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Backup &amp; Settings</h1>
          <p className="admin-page-subtitle">
            Download full offline backups from IndexedDB directly to your MacBook or manage store
            sync.
          </p>
        </div>
      </div>

      <div className="backup-stats-grid tabular-nums">
        <div className="backup-stat-card">
          <span className="backup-stat-label">Active Products</span>
          <span className="backup-stat-value">{products.length}</span>
        </div>

        <div className="backup-stat-card">
          <span className="backup-stat-label">Price Variants</span>
          <span className="backup-stat-value">{totalVariants}</span>
        </div>

        <div className="backup-stat-card">
          <span className="backup-stat-label">Expiring (≤ 30 Days)</span>
          <span className="backup-stat-value">{expiring30d.length}</span>
        </div>

        <div className="backup-stat-card">
          <span className="backup-stat-label">Out of Stock</span>
          <span className="backup-stat-value">{outOfStock.length}</span>
        </div>
      </div>

      <div className="backup-cards-grid">
        <article className="backup-card">
          <div className="backup-card-head">
            <div className="backup-card-icon">
              <Download size={22} />
            </div>
            <h2 className="backup-card-title">One-Click Catalog Backup</h2>
          </div>

          <p className="backup-card-desc">
            Exports your complete price list, bulk rates, expiry dates, and stock flags directly
            from local IndexedDB storage—works even without an internet connection.
          </p>

          {exportMessage && (
            <p className="backup-feedback" role="status">
              {exportMessage}
            </p>
          )}

          <div className="backup-btn-row">
            <button
              type="button"
              className="backup-primary-btn"
              disabled={exporting}
              onClick={handleExportCsv}
            >
              <FileSpreadsheet size={17} />
              <span>Export CSV (Spreadsheet)</span>
            </button>

            <button
              type="button"
              className="backup-secondary-btn"
              disabled={exporting}
              onClick={handleExportJson}
            >
              <FileJson size={17} />
              <span>Export JSON (Full Backup)</span>
            </button>
          </div>
        </article>

        <article className="backup-card">
          <div className="backup-card-head">
            <div className="backup-card-icon">
              <ShieldCheck size={22} />
            </div>
            <h2 className="backup-card-title">Sync &amp; Device Security</h2>
          </div>

          <div className="backup-meta-list tabular-nums">
            <div className="backup-meta-row">
              <span>Connection Status</span>
              <strong>{status}</strong>
            </div>
            <div className="backup-meta-row">
              <span>Pending Offline Changes</span>
              <strong>{pendingCount}</strong>
            </div>
            <div className="backup-meta-row">
              <span>Last Synced</span>
              <strong>{formattedLastSync}</strong>
            </div>
          </div>

          <div className="backup-btn-row">
            <button type="button" className="backup-secondary-btn" onClick={triggerSync}>
              <RefreshCw size={16} />
              <span>Sync Now</span>
            </button>

            <button type="button" className="backup-danger-btn" onClick={clearAuthSession}>
              <Lock size={16} />
              <span>Lock Store</span>
            </button>
          </div>
        </article>
      </div>
    </section>
  );
}