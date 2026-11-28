package com.store.inventory.service;

import com.store.inventory.dto.*;
import com.store.inventory.entity.Product;
import com.store.inventory.entity.ProductVariant;
import com.store.inventory.exception.ResourceNotFoundException;
import com.store.inventory.repository.ProductRepository;
import com.store.inventory.repository.ProductVariantRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class SyncService {

    private final ProductRepository productRepository;
    private final ProductVariantRepository variantRepository;

    public SyncService(ProductRepository productRepository, ProductVariantRepository variantRepository) {
        this.productRepository = productRepository;
        this.variantRepository = variantRepository;
    }

    @Transactional(readOnly = true)
    public SyncPullResponse pullChanges(Instant since) {
        Instant serverTime = Instant.now();
        List<Product> products = (since == null)
                ? productRepository.findAll()
                : productRepository.findByUpdatedAtGreaterThan(since);

        List<ProductSyncDto> dtos = products.stream()
                .map(this::toDto)
                .toList();
        return new SyncPullResponse(serverTime, dtos);
    }

    @Transactional
    public SyncPushResponse pushChanges(SyncPushRequest request) {
        Instant serverNow = Instant.now();
        List<UUID> incomingIds = request.products().stream()
                .map(ProductSyncDto::id)
                .toList();

        Map<UUID, Product> existingById = productRepository.findAllByIdIn(incomingIds).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));

        List<Product> authoritativeProducts = new ArrayList<>();

        for (ProductSyncDto dto : request.products()) {
            Product existing = existingById.get(dto.id());

            if (existing == null) {
                Product created = createNewProduct(dto, serverNow);
                authoritativeProducts.add(productRepository.save(created));
            } else {
                boolean productChanged = applyProductLww(existing, dto, serverNow);
                boolean variantsChanged = applyVariantsLww(existing, dto.variants(), serverNow);
                if (productChanged || variantsChanged) {
                    existing.setUpdatedAt(serverNow);
                    authoritativeProducts.add(productRepository.save(existing));
                } else {
                    authoritativeProducts.add(existing);
                }
            }
        }

        List<ProductSyncDto> responseDtos = authoritativeProducts.stream()
                .map(this::toDto)
                .toList();
        return new SyncPushResponse(serverNow, responseDtos);
    }

    @Transactional
    public BulkPriceUpdateResponse bulkUpdatePrices(BulkPriceUpdateRequest request) {
        Instant serverNow = Instant.now();
        Set<UUID> variantIds = request.updates().stream()
                .map(BulkPriceUpdateItem::variantId)
                .collect(Collectors.toSet());

        Map<UUID, ProductVariant> variantsById = variantRepository.findAllByIdIn(variantIds).stream()
                .collect(Collectors.toMap(ProductVariant::getId, Function.identity()));

        if (variantsById.size() != variantIds.size()) {
            throw new ResourceNotFoundException("One or more variant IDs were not found");
        }

        Set<UUID> touchedProductIds = new LinkedHashSet<>();

        for (BulkPriceUpdateItem item : request.updates()) {
            ProductVariant variant = variantsById.get(item.variantId());
            if (item.price() != null) {
                variant.setPrice(item.price());
            }
            if (item.bulkLabel() != null) {
                variant.setBulkLabel(blankToNull(item.bulkLabel()));
            }
            if (item.bulkPrice() != null) {
                variant.setBulkPrice(item.bulkPrice());
            }
            variant.setUpdatedAt(serverNow);
            variant.getProduct().setUpdatedAt(serverNow);
            touchedProductIds.add(variant.getProduct().getId());
        }

        variantRepository.saveAll(variantsById.values());
        List<Product> updatedProducts = productRepository.findAllByIdIn(touchedProductIds);

        return new BulkPriceUpdateResponse(
                serverNow,
                request.updates().size(),
                updatedProducts.stream().map(this::toDto).toList()
        );
    }

    private Product createNewProduct(ProductSyncDto dto, Instant serverNow) {
        Product product = new Product();
        product.setId(dto.id());
        product.setBrand(blankToNull(dto.brand()));
        product.setName(dto.name().trim());
        product.setCategory(dto.category());
        product.setPerishable(dto.perishable());
        product.setImageVersion(null);
        product.setUpdatedAt(serverNow);
        product.setDeletedAt(dto.deletedAt());

        for (VariantSyncDto vDto : dto.variants()) {
            product.addVariant(createNewVariant(vDto, serverNow));
        }
        return product;
    }

    private ProductVariant createNewVariant(VariantSyncDto dto, Instant serverNow) {
        ProductVariant variant = new ProductVariant();
        variant.setId(dto.id());
        variant.setLabel(dto.label().trim());
        variant.setPrice(dto.price());
        variant.setBulkLabel(blankToNull(dto.bulkLabel()));
        variant.setBulkPrice(dto.bulkPrice());
        variant.setExpiryDate(dto.expiryDate());
        variant.setSortOrder(dto.sortOrder());
        variant.setUpdatedAt(serverNow);
        variant.setDeletedAt(dto.deletedAt());
        variant.setOutOfStock(dto.outOfStock());
        variant.setStockQuantity(dto.stockQuantity());
        return variant;
    }

    private boolean applyProductLww(Product existing, ProductSyncDto dto, Instant serverNow) {
        if (dto.updatedAt().isBefore(existing.getUpdatedAt())) {
            return false;
        }
        existing.setBrand(blankToNull(dto.brand()));
        existing.setName(dto.name().trim());
        existing.setCategory(dto.category());
        existing.setPerishable(dto.perishable());
        existing.setDeletedAt(dto.deletedAt());
        existing.setUpdatedAt(serverNow);
        return true;
    }

    private boolean applyVariantsLww(Product existing, List<VariantSyncDto> incomingVariants, Instant serverNow) {
        Map<UUID, ProductVariant> existingVariants = existing.getVariants().stream()
                .collect(Collectors.toMap(ProductVariant::getId, Function.identity()));

        boolean anyChanged = false;
        for (VariantSyncDto vDto : incomingVariants) {
            ProductVariant existingVariant = existingVariants.get(vDto.id());
            if (existingVariant == null) {
                existing.addVariant(createNewVariant(vDto, serverNow));
                anyChanged = true;
            } else if (!vDto.updatedAt().isBefore(existingVariant.getUpdatedAt())) {
                existingVariant.setLabel(vDto.label().trim());
                existingVariant.setPrice(vDto.price());
                existingVariant.setBulkLabel(blankToNull(vDto.bulkLabel()));
                existingVariant.setBulkPrice(vDto.bulkPrice());
                existingVariant.setExpiryDate(vDto.expiryDate());
                existingVariant.setSortOrder(vDto.sortOrder());
                existingVariant.setDeletedAt(vDto.deletedAt());
                existingVariant.setUpdatedAt(serverNow);
                existingVariant.setOutOfStock(vDto.outOfStock());
                existingVariant.setStockQuantity(vDto.stockQuantity());
                anyChanged = true;
            }
        }
        return anyChanged;
    }

    private ProductSyncDto toDto(Product product) {
        List<VariantSyncDto> variantDtos = product.getVariants().stream()
                .sorted(Comparator.comparingInt(ProductVariant::getSortOrder))
                .map(v -> new VariantSyncDto(
                        v.getId(),
                        v.getLabel(),
                        v.getPrice(),
                        v.getBulkLabel(),
                        v.getBulkPrice(),
                        v.getExpiryDate(),
                        v.getSortOrder(),
                        v.isOutOfStock(),
                        v.getStockQuantity(),
                        v.getUpdatedAt(),
                        v.getDeletedAt()
                ))
                .toList();

        return new ProductSyncDto(
                product.getId(),
                product.getBrand(),
                product.getName(),
                product.getCategory(),
                product.isPerishable(),
                product.getImageVersion(),
                product.getUpdatedAt(),
                product.getDeletedAt(),
                variantDtos
        );
    }

    private String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}