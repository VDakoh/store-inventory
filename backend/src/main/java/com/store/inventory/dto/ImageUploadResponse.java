package com.store.inventory.dto;

import java.time.Instant;
import java.util.UUID;

public record ImageUploadResponse(UUID productId, Integer imageVersion, Instant updatedAt) {}