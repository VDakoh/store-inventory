-- V1__init_schema.sql
-- Offline-first inventory schema with UUID primary keys, brand grouping,
-- single + bulk variant pricing, per-variant expiry tracking, and isolated BYTEA images.

CREATE TABLE products (
                          id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                          brand         VARCHAR(80),
                          name          VARCHAR(150) NOT NULL,
                          category      VARCHAR(50)  NOT NULL,
                          is_perishable BOOLEAN      NOT NULL DEFAULT FALSE,
                          image_version INTEGER,
                          updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
                          deleted_at    TIMESTAMPTZ,

                          CONSTRAINT chk_products_category
                              CHECK (category IN ('PROVISIONS', 'SOFT_DRINKS', 'ALCOHOL', 'OTHER')),
                          CONSTRAINT chk_products_image_version
                              CHECK (image_version IS NULL OR image_version >= 1)
);

CREATE TABLE product_variants (
                                  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                                  product_id  UUID        NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                                  label       VARCHAR(60) NOT NULL DEFAULT 'Standard',
                                  price       INTEGER     NOT NULL,
                                  bulk_label  VARCHAR(40),
                                  bulk_price  INTEGER,
                                  expiry_date DATE,
                                  sort_order  SMALLINT    NOT NULL DEFAULT 0,
                                  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                                  deleted_at  TIMESTAMPTZ,

                                  CONSTRAINT chk_variants_price
                                      CHECK (price >= 0),
                                  CONSTRAINT chk_variants_bulk_price
                                      CHECK (bulk_price IS NULL OR bulk_price >= 0)
);

CREATE TABLE product_images (
                                product_id   UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
                                content_type VARCHAR(30) NOT NULL,
                                image_data   BYTEA       NOT NULL
);

-- Targeted indexes for delta sync, brand filtering, FK joins, and expiry alerts
CREATE INDEX idx_products_updated_at
    ON products (updated_at);

CREATE INDEX idx_products_brand
    ON products (brand)
    WHERE brand IS NOT NULL;

CREATE INDEX idx_variants_product_id
    ON product_variants (product_id);

CREATE INDEX idx_variants_expiry
    ON product_variants (expiry_date)
    WHERE expiry_date IS NOT NULL AND deleted_at IS NULL;