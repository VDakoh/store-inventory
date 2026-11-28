package com.store.inventory.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

public record BulkPriceUpdateRequest(
        @NotEmpty(message = "At least one price update is required")
        @Valid
        List<BulkPriceUpdateItem> updates
) {}