package com.store.inventory.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record SyncPushRequest(
        @NotNull(message = "Products list is required")
        @Valid
        List<ProductSyncDto> products
) {}