package com.store.inventory.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public record AppProperties(Cors cors, Security security) {
    public record Cors(String allowedOrigin) {}
    public record Security(String jwtSecret, String storePinHash) {}
}