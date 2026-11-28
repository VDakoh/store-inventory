-- V2__add_stock_tracking.sql
-- Adds one-tap out-of-stock tracking and an optional stock count per variant.

ALTER TABLE product_variants
    ADD COLUMN out_of_stock   BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN stock_quantity INTEGER;

ALTER TABLE product_variants
    ADD CONSTRAINT chk_variants_stock_quantity
        CHECK (stock_quantity IS NULL OR stock_quantity >= 0);

CREATE INDEX idx_variants_out_of_stock
    ON product_variants (out_of_stock)
    WHERE out_of_stock = TRUE AND deleted_at IS NULL;