package com.store.inventory.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record UnlockRequest(
        @NotBlank(message = "PIN is required")
        @Pattern(regexp = "^\\d{4,8}$", message = "PIN must be 4 to 8 digits")
        String pin
) {}