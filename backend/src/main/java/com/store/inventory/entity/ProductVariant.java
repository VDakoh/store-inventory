package com.store.inventory.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "product_variants")
public class ProductVariant {

    @Id
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @Column(name = "label", nullable = false, length = 60)
    private String label;

    @Column(name = "price", nullable = false)
    private Integer price;

    @Column(name = "bulk_label", length = 40)
    private String bulkLabel;

    @Column(name = "bulk_price")
    private Integer bulkPrice;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;

    @Column(name = "sort_order", nullable = false)
    private short sortOrder;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "out_of_stock", nullable = false)
    private boolean outOfStock;

    @Column(name = "stock_quantity")
    private Integer stockQuantity;

    public ProductVariant() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public Product getProduct() { return product; }
    public void setProduct(Product product) { this.product = product; }

    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }

    public Integer getPrice() { return price; }
    public void setPrice(Integer price) { this.price = price; }

    public String getBulkLabel() { return bulkLabel; }
    public void setBulkLabel(String bulkLabel) { this.bulkLabel = bulkLabel; }

    public Integer getBulkPrice() { return bulkPrice; }
    public void setBulkPrice(Integer bulkPrice) { this.bulkPrice = bulkPrice; }

    public LocalDate getExpiryDate() { return expiryDate; }
    public void setExpiryDate(LocalDate expiryDate) { this.expiryDate = expiryDate; }

    public short getSortOrder() { return sortOrder; }
    public void setSortOrder(short sortOrder) { this.sortOrder = sortOrder; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }

    public Instant getDeletedAt() { return deletedAt; }
    public void setDeletedAt(Instant deletedAt) { this.deletedAt = deletedAt; }

    public boolean isOutOfStock() { return outOfStock; }
    public void setOutOfStock(boolean outOfStock) { this.outOfStock = outOfStock; }

    public Integer getStockQuantity() { return stockQuantity; }
    public void setStockQuantity(Integer stockQuantity) { this.stockQuantity = stockQuantity; }
}