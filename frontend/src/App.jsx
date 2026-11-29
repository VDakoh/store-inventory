import { useEffect, useState } from 'react';
import { Bell, ClipboardList, LayoutGrid, Plus } from 'lucide-react';
import PinUnlockScreen from './components/PinUnlockScreen';
import QuickEditSheet from './components/QuickEditSheet';
import SyncStatusPill from './components/SyncStatusPill';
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
  const [activeView, setActiveView] = useState('items'); // 'items' | 'expiring' | 'restock' | 'form'
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);

  const urgentExpiring14d = useExpiringVariants(14) ?? [];
  const outOfStockItems = useOutOfStockVariants() ?? [];

  useEffect(() => {
    startSyncEngine();
    return subscribeAuthChange(setAuthed);
  }, []);

  if (!authed) {
    return <PinUnlockScreen />;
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

        {activeView === 'expiring' && <ExpiryPage />}

        {activeView === 'restock' && <RestockPage />}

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

      {selectedProduct && (
        <QuickEditSheet
          key={selectedProduct.id}
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onEditFull={openEditItemForm}
        />
      )}
    </div>
  );
}