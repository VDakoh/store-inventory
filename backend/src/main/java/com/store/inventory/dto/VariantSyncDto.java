package com.store.inventory.dto;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record VariantSyncDto(
        @NotNull(message = "Variant ID is required")
        UUID id,

        @NotBlank(message = "Variant label is required")
        @Size(max = 60, message = "Variant label must be at most 60 characters")
        String label,

        @NotNull(message = "Price is required")
        @Min(value = 0, message = "Price must be a non-negative whole Naira amount")
        Integer price,

        @Size(max = 40, message = "Bulk label must be at most 40 characters")
        String bulkLabel,

        @Min(value = 0, message = "Bulk price must be a non-negative whole Naira amount")
        Integer bulkPrice,

        LocalDate expiryDate,

        short sortOrder,

        boolean outOfStock,

        @Min(value = 0, message = "Stock quantity must be a non-negative whole number")
        Integer stockQuantity,

        @NotNull(message = "Variant updatedAt timestamp is required")
        Instant updatedAt,

        Instant deletedAt
) {}