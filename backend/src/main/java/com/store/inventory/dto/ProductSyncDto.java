package com.store.inventory.dto;

import com.store.inventory.entity.ProductCategory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ProductSyncDto(
        @NotNull(message = "Product ID is required")
        UUID id,

        @Size(max = 80, message = "Brand must be at most 80 characters")
        String brand,

        @NotBlank(message = "Product name is required")
        @Size(max = 150, message = "Product name must be at most 150 characters")
        String name,

        @NotNull(message = "Category is required")
        ProductCategory category,

        boolean perishable,

        Integer imageVersion,

        @NotNull(message = "Product updatedAt timestamp is required")
        Instant updatedAt,

        Instant deletedAt,

        @NotNull(message = "Variants list is required")
        @Valid
        List<VariantSyncDto> variants
) {}