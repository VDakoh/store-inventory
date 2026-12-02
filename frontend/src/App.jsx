import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ClipboardList,
  Download,
  LayoutGrid,
  Plus,
  Tag,
} from 'lucide-react';
import ConfirmDialog from './components/ConfirmDialog';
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
  const [formIsDirty, setFormIsDirty] = useState(false);
  const [pendingNav, setPendingNav] = useState(null);

  const shellRef = useRef(null);
  const workspaceRef = useRef(null);
  const mainRef = useRef(null);

  const urgentExpiring14d = useExpiringVariants(14) ?? [];
  const outOfStockItems = useOutOfStockVariants() ?? [];
  const editingProductId = editingProduct?.id ?? null;

  useEffect(() => {
    startSyncEngine();
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }
    return subscribeAuthChange(setAuthed);
  }, []);

  // Reset window and any inner scroll container to top on page navigation
  useEffect(() => {
    const resetScroll = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      if (shellRef.current) shellRef.current.scrollTop = 0;
      if (workspaceRef.current) workspaceRef.current.scrollTop = 0;
      if (mainRef.current) mainRef.current.scrollTop = 0;
    };

    resetScroll();
    const frameId = window.requestAnimationFrame(resetScroll);
    return () => window.cancelAnimationFrame(frameId);
  }, [activeView, editingProductId]);

  if (!authed) {
    return (
      <>
        <PinUnlockScreen />
        <PwaUpdateBanner />
      </>
    );
  }

  function runWithFormGuard(action) {
    if (activeView === 'form' && formIsDirty) {
      setPendingNav({ run: action });
      return;
    }
    action();
  }

  function navigateToView(nextView) {
    if (nextView === activeView) return;
    runWithFormGuard(() => {
      setEditingProduct(null);
      setActiveView(nextView);
    });
  }

  function openNewItemForm() {
    if (activeView === 'form' && !editingProduct) return;
    runWithFormGuard(() => {
      setSelectedProduct(null);
      setEditingProduct(null);
      setActiveView('form');
    });
  }

  function openEditItemForm(product) {
    setSelectedProduct(null);
    setEditingProduct(product);
    setActiveView('form');
  }

  function closeForm() {
    setFormIsDirty(false);
    setEditingProduct(null);
    setActiveView('items');
  }

  function handleConfirmPendingNav() {
    const action = pendingNav?.run;
    setPendingNav(null);
    setFormIsDirty(false);
    action?.();
  }

  const isEditingForm = Boolean(editingProduct);

  return (
    <div ref={shellRef} className="app-shell">
      <aside className="desktop-sidebar" aria-label="Desktop navigation">
        <div className="sidebar-brand">
          <img
            src="/favicon.svg"
            alt="Rose's Store logo"
            className="sidebar-logo-img"
            width="44"
            height="44"
          />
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
            onClick={() => navigateToView('items')}
          >
            <span className="sidebar-nav-label">
              <LayoutGrid size={18} />
              <span>All Items</span>
            </span>
          </button>

          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'bulk' ? 'active' : ''}`}
            onClick={() => navigateToView('bulk')}
          >
            <span className="sidebar-nav-label">
              <Tag size={18} />
              <span>Bulk Price Editor</span>
            </span>
          </button>

          <button
            type="button"
            className={`sidebar-nav-item ${activeView === 'expiring' ? 'active' : ''}`}
            onClick={() => navigateToView('expiring')}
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
            onClick={() => navigateToView('restock')}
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
            onClick={() => navigateToView('backup')}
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

      <div ref={workspaceRef} className="desktop-workspace">
        {activeView !== 'form' && (
          <header className="app-header">
            <div className="app-brand">
              <img
                src="/favicon.svg"
                alt=""
                className="app-brand-logo"
                width="30"
                height="30"
                aria-hidden="true"
              />
              <h1 className="app-brand-title">Rose&apos;s Store</h1>
            </div>

            <div className="app-header-actions">
              <button
                type="button"
                className={`header-restock-btn ${activeView === 'restock' ? 'active' : ''}`}
                onClick={() => navigateToView(activeView === 'restock' ? 'items' : 'restock')}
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

        <main
          ref={mainRef}
          className={`app-main ${activeView === 'form' ? 'no-bottom-nav' : ''}`}
        >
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
              onDirtyChange={setFormIsDirty}
            />
          )}
        </main>

        {activeView !== 'form' && (
          <nav className="bottom-nav" aria-label="Main navigation">
            <button
              type="button"
              className={`nav-tab ${activeView === 'items' ? 'active' : ''}`}
              onClick={() => navigateToView('items')}
            >
              <span className="nav-icon-wrap">
                <LayoutGrid size={22} />
              </span>
              <span>Items</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeView === 'expiring' ? 'active' : ''}`}
              onClick={() => navigateToView('expiring')}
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

      {pendingNav && (
        <ConfirmDialog
          title={isEditingForm ? 'Discard changes?' : 'Discard new item?'}
          message={
            isEditingForm
              ? `You have unsaved edits to ${editingProduct.name}. Leaving now will revert your changes.`
              : 'You have started filling out this item. Leaving now will clear everything you entered.'
          }
          confirmLabel={isEditingForm ? 'Discard Changes' : 'Discard Item'}
          cancelLabel="Keep Editing"
          onConfirm={handleConfirmPendingNav}
          onCancel={() => setPendingNav(null)}
        />
      )}

      <PwaUpdateBanner />
    </div>
  );
}