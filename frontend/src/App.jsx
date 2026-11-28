import { useEffect, useState } from 'react';
import {
  clearAuthSession,
  isAuthenticated,
  subscribeAuthChange,
  unlockStoreWithPin,
} from './services/apiClient';
import {
  quickUpdateProductVariants,
  saveProduct,
  softDeleteProduct,
  useProducts,
} from './services/inventoryService';
import { startSyncEngine, useSyncStatus } from './services/syncEngine';
import './styles/devHarness.css';

export default function App() {
  const [authed, setAuthed] = useState(() => isAuthenticated());
  const [pin, setPin] = useState('123456');
  const [authError, setAuthError] = useState(null);

  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newPrice, setNewPrice] = useState('500');

  const products = useProducts({ search }) ?? [];
  const { status, error, pendingCount, lastSyncedAt, triggerSync } = useSyncStatus();

  useEffect(() => {
    startSyncEngine();
    return subscribeAuthChange(setAuthed);
  }, []);

  async function handleUnlock(e) {
    e.preventDefault();
    setAuthError(null);
    try {
      await unlockStoreWithPin(pin);
    } catch (err) {
      setAuthError(err.message);
    }
  }

  async function handleAddOfflineTestProduct(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    await saveProduct({
      brand: newBrand,
      name: newName,
      category: 'PROVISIONS',
      perishable: false,
      variants: [
        {
          label: 'Standard',
          price: Number.parseInt(newPrice, 10) || 0,
          bulkLabel: 'Pack (12)',
          bulkPrice: (Number.parseInt(newPrice, 10) || 0) * 11,
          sortOrder: 1,
        },
      ],
    });
    setNewName('');
    setNewBrand('');
  }

  async function handleBumpPrice(product, variant) {
    await quickUpdateProductVariants(product.id, [
      { id: variant.id, price: variant.price + 50 },
    ]);
  }

  if (!authed) {
    return (
      <main className="harness-page">
        <section className="harness-card">
          <h2>Phase 4 Test Harness — Unlock Store</h2>
          <form className="harness-row" onSubmit={handleUnlock}>
            <input
              className="harness-input"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter 6-digit PIN (dev: 123456)"
            />
            <button className="harness-btn" type="submit">
              Unlock
            </button>
          </form>
          {authError && <p className="harness-error">{authError}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="harness-page">
      <header className="harness-header">
        <h1 className="harness-title">Phase 4 Offline Engine Harness</h1>
        <div className="harness-badges">
          <span className={`status-pill status-${status}`}>Status: {status}</span>
          <span className="status-pill">Pending Queue: {pendingCount}</span>
          <button className="harness-btn harness-btn-secondary" onClick={triggerSync}>
            Sync Now
          </button>
          <button className="harness-btn harness-btn-secondary" onClick={clearAuthSession}>
            Lock
          </button>
        </div>
      </header>

      <p className="harness-meta">
        Last synced: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString('en-GB') : 'Never'}
      </p>
      {error && <p className="harness-error">Sync error: {error}</p>}

      <section className="harness-card">
        <h2>Add Product (Works Offline &amp; Online)</h2>
        <form className="harness-row" onSubmit={handleAddOfflineTestProduct}>
          <input
            className="harness-input"
            value={newBrand}
            onChange={(e) => setNewBrand(e.target.value)}
            placeholder="Brand (e.g. Golden Morn)"
          />
          <input
            className="harness-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Product name *"
            required
          />
          <input
            className="harness-input"
            type="number"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            placeholder="Price (₦)"
          />
          <button className="harness-btn" type="submit">
            Save Locally
          </button>
        </form>
      </section>

      <section className="harness-card">
        <h2>Instant IndexedDB Search ({products.length} items)</h2>
        <input
          className="harness-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Try typing: indomie onion, hollandia 1l, pure..."
        />
      </section>

      <section className="product-list">
        {products.map((product) => (
          <article key={product.id} className="product-item">
            <div className="product-item-top">
              <strong>
                {product.name} {product.brand ? `(${product.brand})` : ''}
              </strong>
              <button
                className="harness-btn harness-btn-secondary"
                onClick={() => softDeleteProduct(product.id)}
              >
                Soft Delete
              </button>
            </div>
            {product.variants.map((variant) => (
              <div key={variant.id} className="variant-row">
                <span>
                  {variant.label} — <strong>₦{variant.price.toLocaleString()}</strong>
                  {variant.bulkPrice != null && ` (${variant.bulkLabel}: ₦${variant.bulkPrice.toLocaleString()})`}
                </span>
                <button
                  className="harness-btn harness-btn-secondary"
                  onClick={() => handleBumpPrice(product, variant)}
                >
                  +₦50
                </button>
              </div>
            ))}
          </article>
        ))}
      </section>
    </main>
  );
}