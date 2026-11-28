package com.store.inventory.dto;

import java.time.Instant;

public record UnlockResponse(String token, Instant expiresAt) {}