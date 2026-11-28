package com.store.inventory.dto;

import java.time.Instant;
import java.util.List;

public record SyncPullResponse(Instant serverTime, List<ProductSyncDto> products) {}