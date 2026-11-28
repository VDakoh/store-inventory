package com.store.inventory.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record BulkPriceUpdateItem(
        @NotNull(message = "variantId is required")
        UUID variantId,

        @Min(value = 0, message = "Price must be a non-negative whole Naira amount")
        Integer price,

        @Size(max = 40, message = "Bulk label must be at most 40 characters")
        String bulkLabel,

        @Min(value = 0, message = "Bulk price must be a non-negative whole Naira amount")
        Integer bulkPrice
) {}