import { useState } from 'react';
import { PackageSearch, Search, X } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { useProducts } from '../services/inventoryService';
import { CATEGORIES } from '../utils/formatters';

export default function CatalogPage({ onSelectProduct, onOpenAdd }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');

  const products = useProducts({ search, category });

  return (
    <section>
      <div className="catalog-sticky-bar">
        <div className="search-box">
          <Search size={20} className="search-icon" aria-hidden="true" />
          <input
            className="search-input"
            type="text"
            enterKeyHint="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items, brands, flavors..."
            aria-label="Search store items"
          />
          {search && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="category-strip" role="tablist" aria-label="Product categories">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              type="button"
              role="tab"
              aria-selected={category === cat.value}
              className={`category-chip ${cat.value === 'ALCOHOL' ? 'lilac-tint' : ''} ${
                category === cat.value ? 'active' : ''
              }`}
              onClick={() => setCategory(cat.value)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div className="catalog-list">
        {products && products.length > 0 && (
          <div className="catalog-meta-row">
            <span>
              {products.length} {products.length === 1 ? 'item' : 'items'}
            </span>
            <span>Tap any card to edit prices</span>
          </div>
        )}

        {products && products.length === 0 ? (
          <div className="catalog-empty">
            <PackageSearch size={36} color="#943f4d" />
            <h3>No matching items</h3>
            <p>
              {search
                ? `Nothing found for "${search}".`
                : 'No items in this category yet.'}
            </p>
            <button type="button" className="empty-action-btn" onClick={onOpenAdd}>
              + Add New Item
            </button>
          </div>
        ) : (
          (products || []).map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onSelect={onSelectProduct}
            />
          ))
        )}
      </div>
    </section>
  );
}