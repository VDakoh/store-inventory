import { useEffect, useState } from 'react';
import {
  Bell,
  ClipboardList,
  Download,
  LayoutGrid,
  Plus,
  Tag,
} from 'lucide-react';
import PinUnlockScreen from './components/PinUnlockScreen';
import PwaUpdateBanner from './components/PwaUpdateBanner';
import QuickEditSheet from './components/QuickEditSheet';
import SyncStatusPill from './components/SyncStatusPill';
import BackupSettingsPage from './pages/BackupSettingsPage';
import BulkPriceEditorPage from './pages/BulkPriceEditorPage';
import CatalogPage from './pages/CatalogPage';
import ExpiryPage from './pages/ExpiryPage';
import ProductFormPage from './pages/ProductFormPage';
import RestockPage from './pages/RestockPage';
import { isAuthenticated, subscribeAuthChange } from './services/apiClient';
import {
  useExpiringVariants,
  useOutOfStockVariants,
} from './services/inventoryService';
import { startSyncEngine } from './services/syncEngine';

export default function App() {
  const [authed, setAuthed] = useState(() => isAuthenticated());
  const [activeView, setActiveView] = useState('items'); // 'items' | 'bulk' | 'expiring' | 'restock' | 'backup' | 'form'
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);

  const urgentExpiring14d = useExpiringVariants(14) ?? [];
  const outOfStockItems = useOutOfStockVariants() ?? [];

  useEffect(() => {
    startSyncEngine();
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }
    return subscribeAuthChange(setAuthed);
  }, []);

  if (!authed) {
    return (
      <>
        <PinUnlockScreen />
        <PwaUpdateBanner />
      </>
    );
  }

  function openNewItemForm() {
    setSelectedProduct(null);
    setEditingProduct(null);
    setActiveView('form');
  }

  function openEditItemForm(product) {
    setSelectedProduct(null);
    setEditingProduct(product);
    setActiveView('form');
  }

  function closeForm() {
    setEditingProduct(null);
    setActiveView('items');
  }

  return (
    <div className="app-shell">
      <aside className="desktop-sidebar" aria-label="Desktop navigation">
        <div className="sidebar-brand">
          <div className="sidebar-monogram" aria-hidden="true">
            R
          </div>
          <div className="sidebar-brand-text">
            <h1 className="sidebar-brand-name">Rose&apos;s Store</h1>
            <p className="sidebar-brand-sub">Admin Cockpit</p>
          </div>
        </div>

        <button type="button" className="sidebar-add-btn" onClick={openNewItemForm}>
          <Plus size={18} strokeWidth={2.5} />
          <span>Add New Item</span>
        </button>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'items' ? 'active' : ''}`}
            onClick={() => setActiveView('items')}
          >
            <span className="sidebar-nav-label">
              <LayoutGrid size={18} />
              <span>All Items</span>
            </span>
          </button>

          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'bulk' ? 'active' : ''}`}
            onClick={() => setActiveView('bulk')}
          >
            <span className="sidebar-nav-label">
              <Tag size={18} />
              <span>Bulk Price Editor</span>
            </span>
          </button>

          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'expiring' ? 'active' : ''}`}
            onClick={() => setActiveView('expiring')}
          >
            <span className="sidebar-nav-label">
              <Bell size={18} />
              <span>Expiring Stock</span>
            </span>
            {urgentExpiring14d.length > 0 && (
              <span className="sidebar-nav-badge danger tabular-nums">
                {urgentExpiring14d.length}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'restock' ? 'active' : ''}`}
            onClick={() => setActiveView('restock')}
          >
            <span className="sidebar-nav-label">
              <ClipboardList size={18} />
              <span>Restock List</span>
            </span>
            {outOfStockItems.length > 0 && (
              <span className="sidebar-nav-badge tabular-nums">{outOfStockItems.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'backup' ? 'active' : ''}`}
            onClick={() => setActiveView('backup')}
          >
            <span className="sidebar-nav-label">
              <Download size={18} />
              <span>Backup &amp; Settings</span>
            </span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <SyncStatusPill />
        </div>
      </aside>

      <div className="desktop-workspace">
        {activeView !== 'form' && (
          <header className="app-header">
            <h1 className="app-brand-title">Rose&apos;s Store</h1>

            <div className="app-header-actions">
              <button
                type="button"
                className={`header-restock-btn ${activeView === 'restock' ? 'active' : ''}`}
                onClick={() => setActiveView(activeView === 'restock' ? 'items' : 'restock')}
                aria-label="Open Market Restock List"
              >
                <ClipboardList size={16} />
                <span>Restock</span>
                {outOfStockItems.length > 0 && (
                  <span className="header-restock-count tabular-nums">
                    {outOfStockItems.length}
                  </span>
                )}
              </button>

              <SyncStatusPill />
            </div>
          </header>
        )}

        <main className={`app-main ${activeView === 'form' ? 'no-bottom-nav' : ''}`}>
          {activeView === 'items' && (
            <CatalogPage
              onSelectProduct={setSelectedProduct}
              onOpenAdd={openNewItemForm}
            />
          )}

          {activeView === 'bulk' && <BulkPriceEditorPage />}

          {activeView === 'expiring' && <ExpiryPage />}

          {activeView === 'restock' && <RestockPage />}

          {activeView === 'backup' && <BackupSettingsPage />}

          {activeView === 'form' && (
            <ProductFormPage
              key={editingProduct?.id || 'new'}
              existingProduct={editingProduct}
              onDone={closeForm}
              onCancel={closeForm}
            />
          )}
        </main>

        {activeView !== 'form' && (
          <nav className="bottom-nav" aria-label="Main navigation">
            <button
              type="button"
              className={`nav-tab ${activeView === 'items' ? 'active' : ''}`}
              onClick={() => setActiveView('items')}
            >
              <span className="nav-icon-wrap">
                <LayoutGrid size={22} />
              </span>
              <span>Items</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeView === 'expiring' ? 'active' : ''}`}
              onClick={() => setActiveView('expiring')}
            >
              <span className="nav-icon-wrap">
                <Bell size={22} />
                {urgentExpiring14d.length > 0 && (
                  <span className="nav-badge tabular-nums">{urgentExpiring14d.length}</span>
                )}
              </span>
              <span>Expiring</span>
            </button>

            <button
              type="button"
              className="nav-add-btn"
              onClick={openNewItemForm}
            >
              <Plus size={20} strokeWidth={2.5} />
              <span>Add</span>
            </button>
          </nav>
        )}
      </div>

      {selectedProduct && (
        <QuickEditSheet
          key={selectedProduct.id}
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onEditFull={openEditItemForm}
        />
      )}

      <PwaUpdateBanner />
    </div>
  );
}