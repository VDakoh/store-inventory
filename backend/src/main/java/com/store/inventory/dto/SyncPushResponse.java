package com.store.inventory.dto;

import java.time.Instant;
import java.util.List;

public record SyncPushResponse(Instant serverTime, List<ProductSyncDto> products) {}