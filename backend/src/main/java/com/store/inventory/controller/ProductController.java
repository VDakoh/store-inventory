package com.store.inventory.controller;

import com.store.inventory.dto.BulkPriceUpdateRequest;
import com.store.inventory.dto.BulkPriceUpdateResponse;
import com.store.inventory.service.SyncService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/products")
public class ProductController {

    private final SyncService syncService;

    public ProductController(SyncService syncService) {
        this.syncService = syncService;
    }

    @PatchMapping("/bulk-prices")
    public BulkPriceUpdateResponse bulkUpdatePrices(@Valid @RequestBody BulkPriceUpdateRequest request) {
        return syncService.bulkUpdatePrices(request);
    }
}