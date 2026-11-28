package com.store.inventory.dto;

import java.time.Instant;
import java.util.List;

public record BulkPriceUpdateResponse(
        Instant serverTime,
        int updatedVariants,
        List<ProductSyncDto> products
) {}