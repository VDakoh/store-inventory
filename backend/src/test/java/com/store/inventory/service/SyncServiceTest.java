package com.store.inventory.service;

import com.store.inventory.dto.*;
import com.store.inventory.entity.Product;
import com.store.inventory.entity.ProductCategory;
import com.store.inventory.entity.ProductVariant;
import com.store.inventory.exception.ResourceNotFoundException;
import com.store.inventory.repository.ProductRepository;
import com.store.inventory.repository.ProductVariantRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SyncServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductVariantRepository variantRepository;

    private SyncService syncService;

    @BeforeEach
    void setUp() {
        syncService = new SyncService(productRepository, variantRepository);
    }

    @Test
    void pullChanges_withSince_returnsOnlyChangedAndSoftDeletedProducts() {
        Instant since = Instant.parse("2026-11-30T10:00:00Z");

        Product updatedProduct = buildProduct(
                UUID.randomUUID(),
                "Indomie",
                "Indomie 70g (Small)",
                ProductCategory.PROVISIONS,
                true,
                since.plusSeconds(30),
                null
        );
        updatedProduct.addVariant(buildVariant(
                UUID.randomUUID(), "Onion", 400, "Carton (40)", 15000,
                LocalDate.of(2027, 5, 1), (short) 1, false, null, since.plusSeconds(30), null
        ));

        Product softDeletedProduct = buildProduct(
                UUID.randomUUID(),
                "Eva",
                "Eva Water 75cl",
                ProductCategory.SOFT_DRINKS,
                true,
                since.plusSeconds(45),
                since.plusSeconds(45)
        );
        softDeletedProduct.addVariant(buildVariant(
                UUID.randomUUID(), "75cl", 250, null, null,
                null, (short) 1, false, null, since.plusSeconds(45), since.plusSeconds(45)
        ));

        when(productRepository.findByUpdatedAtGreaterThan(since))
                .thenReturn(List.of(updatedProduct, softDeletedProduct));

        SyncPullResponse response = syncService.pullChanges(since);

        assertThat(response.serverTime()).isNotNull();
        assertThat(response.products()).hasSize(2);
        assertThat(response.products())
                .extracting(ProductSyncDto::name, p -> p.deletedAt() != null)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("Indomie 70g (Small)", false),
                        org.assertj.core.groups.Tuple.tuple("Eva Water 75cl", true)
                );
        verify(productRepository).findByUpdatedAtGreaterThan(since);
        verify(productRepository, never()).findAll();
    }

    @Test
    void pullChanges_withoutSince_returnsFullCatalog() {
        Product product = buildProduct(
                UUID.randomUUID(), "Peak", "Peak Milk", ProductCategory.PROVISIONS,
                true, Instant.parse("2026-11-28T08:00:00Z"), null
        );
        when(productRepository.findAll()).thenReturn(List.of(product));

        SyncPullResponse response = syncService.pullChanges(null);

        assertThat(response.products()).hasSize(1);
        assertThat(response.products().getFirst().name()).isEqualTo("Peak Milk");
        verify(productRepository).findAll();
        verify(productRepository, never()).findByUpdatedAtGreaterThan(any());
    }

    @Test
    void pushChanges_lwwAcceptsNewerVariantAndRejectsStaleVariantDeterministically() {
        UUID productId = UUID.randomUUID();
        UUID onionVariantId = UUID.randomUUID();
        UUID chickenVariantId = UUID.randomUUID();

        Instant serverTimestamp = Instant.parse("2026-11-30T12:00:00Z");
        Instant staleClientTimestamp = Instant.parse("2026-11-30T11:55:00Z");
        Instant newerClientTimestamp = Instant.parse("2026-11-30T12:05:00Z");

        Product existing = buildProduct(
                productId, "Indomie", "Indomie 70g (Small)", ProductCategory.PROVISIONS,
                true, serverTimestamp, null
        );
        existing.addVariant(buildVariant(
                onionVariantId, "Onion", 400, "Carton (40)", 15000,
                LocalDate.of(2027, 4, 1), (short) 1, false, 10, serverTimestamp, null
        ));
        existing.addVariant(buildVariant(
                chickenVariantId, "Chicken", 300, "Carton (40)", 11200,
                LocalDate.of(2027, 4, 1), (short) 2, false, 20, serverTimestamp, null
        ));

        // Client sends stale edit for Onion (350 < server's 400) AND newer edit for Chicken (320, outOfStock=true)
        ProductSyncDto incomingDto = new ProductSyncDto(
                productId,
                "Indomie",
                "Stale Product Title",
                ProductCategory.PROVISIONS,
                true,
                99, // Must never overwrite imageVersion via text sync
                staleClientTimestamp,
                null,
                List.of(
                        new VariantSyncDto(
                                onionVariantId, "Onion", 350, "Carton (40)", 13000,
                                LocalDate.of(2027, 4, 1), (short) 1, true, 0,
                                staleClientTimestamp, null
                        ),
                        new VariantSyncDto(
                                chickenVariantId, "Chicken", 320, "Carton (40)", 12000,
                                LocalDate.of(2027, 6, 1), (short) 2, true, 0,
                                newerClientTimestamp, null
                        )
                )
        );

        when(productRepository.findAllByIdIn(List.of(productId))).thenReturn(List.of(existing));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        SyncPushResponse response = syncService.pushChanges(new SyncPushRequest(List.of(incomingDto)));

        assertThat(response.products()).hasSize(1);
        ProductSyncDto authoritative = response.products().getFirst();

        // Product title was stale -> kept server title; imageVersion never overwritten
        assertThat(authoritative.name()).isEqualTo("Indomie 70g (Small)");
        assertThat(authoritative.imageVersion()).isNull();

        // Onion was stale -> server's ₦400 and in-stock status won
        VariantSyncDto onion = authoritative.variants().stream()
                .filter(v -> v.id().equals(onionVariantId))
                .findFirst()
                .orElseThrow();
        assertThat(onion.price()).isEqualTo(400);
        assertThat(onion.bulkPrice()).isEqualTo(15000);
        assertThat(onion.outOfStock()).isFalse();
        assertThat(onion.stockQuantity()).isEqualTo(10);

        // Chicken was newer -> client's ₦320 and outOfStock=true won
        VariantSyncDto chicken = authoritative.variants().stream()
                .filter(v -> v.id().equals(chickenVariantId))
                .findFirst()
                .orElseThrow();
        assertThat(chicken.price()).isEqualTo(320);
        assertThat(chicken.bulkPrice()).isEqualTo(12000);
        assertThat(chicken.outOfStock()).isTrue();
        assertThat(chicken.stockQuantity()).isEqualTo(0);
    }

    @Test
    void pushChanges_createsBrandNewOfflineProductWithClientUuid() {
        UUID newProductId = UUID.randomUUID();
        UUID newVariantId = UUID.randomUUID();
        Instant clientTime = Instant.parse("2026-11-30T09:00:00Z");

        ProductSyncDto newDto = new ProductSyncDto(
                newProductId,
                "Golden Morn",
                "Golden Morn Maize 450g",
                ProductCategory.PROVISIONS,
                true,
                null,
                clientTime,
                null,
                List.of(new VariantSyncDto(
                        newVariantId, "450g Pack", 1800, "Carton (12)", 21000,
                        LocalDate.of(2027, 8, 15), (short) 1, false, 6, clientTime, null
                ))
        );

        when(productRepository.findAllByIdIn(List.of(newProductId))).thenReturn(List.of());
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        SyncPushResponse response = syncService.pushChanges(new SyncPushRequest(List.of(newDto)));

        assertThat(response.products()).hasSize(1);
        ProductSyncDto created = response.products().getFirst();
        assertThat(created.id()).isEqualTo(newProductId);
        assertThat(created.variants()).hasSize(1);
        assertThat(created.variants().getFirst().id()).isEqualTo(newVariantId);
        assertThat(created.variants().getFirst().stockQuantity()).isEqualTo(6);
        assertThat(created.updatedAt()).isAfterOrEqualTo(response.serverTime());
    }

    @Test
    void bulkUpdatePrices_atomicallyUpdatesTargetVariantsAndBumpsParentUpdatedAt() {
        Instant oldTimestamp = Instant.parse("2026-11-01T00:00:00Z");

        UUID productId = UUID.randomUUID();
        Product hollandia = buildProduct(
                productId, "Hollandia", "Hollandia Yoghurt - Plain",
                ProductCategory.SOFT_DRINKS, true, oldTimestamp, null
        );

        UUID v1Id = UUID.randomUUID();
        UUID v2Id = UUID.randomUUID();
        ProductVariant v1 = buildVariant(
                v1Id, "500ml", 1400, "Pack (10)", 13500,
                LocalDate.of(2027, 3, 1), (short) 1, false, null, oldTimestamp, null
        );
        ProductVariant v2 = buildVariant(
                v2Id, "1L", 2300, "Pack (10)", 22000,
                LocalDate.of(2027, 3, 1), (short) 2, false, null, oldTimestamp, null
        );
        hollandia.addVariant(v1);
        hollandia.addVariant(v2);

        when(variantRepository.findAllByIdIn(anyIterable())).thenReturn(List.of(v1, v2));
        when(productRepository.findAllByIdIn(anyIterable())).thenReturn(List.of(hollandia));

        BulkPriceUpdateRequest request = new BulkPriceUpdateRequest(List.of(
                new BulkPriceUpdateItem(v1Id, 1500, "Pack (10)", 14500),
                new BulkPriceUpdateItem(v2Id, 2500, "Pack (10)", 24000)
        ));

        BulkPriceUpdateResponse response = syncService.bulkUpdatePrices(request);

        assertThat(response.updatedVariants()).isEqualTo(2);
        assertThat(v1.getPrice()).isEqualTo(1500);
        assertThat(v1.getBulkPrice()).isEqualTo(14500);
        assertThat(v2.getPrice()).isEqualTo(2500);
        assertThat(v2.getBulkPrice()).isEqualTo(24000);
        assertThat(hollandia.getUpdatedAt()).isAfter(oldTimestamp);
        assertThat(v1.getUpdatedAt()).isEqualTo(hollandia.getUpdatedAt());
        verify(variantRepository).saveAll(anyIterable());
    }

    @Test
    void bulkUpdatePrices_throwsResourceNotFoundWhenAnyVariantIdIsMissing() {
        UUID existingId = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();

        Product parent = buildProduct(
                UUID.randomUUID(), "Milo", "Milo", ProductCategory.PROVISIONS,
                true, Instant.now(), null
        );
        ProductVariant existingVariant = buildVariant(
                existingId, "400g", 2500, null, null, null, (short) 1, false, null, Instant.now(), null
        );
        parent.addVariant(existingVariant);

        when(variantRepository.findAllByIdIn(anyIterable())).thenReturn(List.of(existingVariant));

        BulkPriceUpdateRequest request = new BulkPriceUpdateRequest(List.of(
                new BulkPriceUpdateItem(existingId, 2600, null, null),
                new BulkPriceUpdateItem(missingId, 3000, null, null)
        ));

        assertThatThrownBy(() -> syncService.bulkUpdatePrices(request))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(existingVariant.getPrice()).isEqualTo(2500);
        verify(variantRepository, never()).saveAll(anyIterable());
    }

    private Product buildProduct(
            UUID id, String brand, String name, ProductCategory category,
            boolean perishable, Instant updatedAt, Instant deletedAt
    ) {
        Product p = new Product();
        p.setId(id);
        p.setBrand(brand);
        p.setName(name);
        p.setCategory(category);
        p.setPerishable(perishable);
        p.setUpdatedAt(updatedAt);
        p.setDeletedAt(deletedAt);
        return p;
    }

    private ProductVariant buildVariant(
            UUID id, String label, int price, String bulkLabel, Integer bulkPrice,
            LocalDate expiryDate, short sortOrder, boolean outOfStock, Integer stockQuantity,
            Instant updatedAt, Instant deletedAt
    ) {
        ProductVariant v = new ProductVariant();
        v.setId(id);
        v.setLabel(label);
        v.setPrice(price);
        v.setBulkLabel(bulkLabel);
        v.setBulkPrice(bulkPrice);
        v.setExpiryDate(expiryDate);
        v.setSortOrder(sortOrder);
        v.setOutOfStock(outOfStock);
        v.setStockQuantity(stockQuantity);
        v.setUpdatedAt(updatedAt);
        v.setDeletedAt(deletedAt);
        return v;
    }
}