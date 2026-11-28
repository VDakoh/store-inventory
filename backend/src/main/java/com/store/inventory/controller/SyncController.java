package com.store.inventory.controller;

import com.store.inventory.dto.SyncPullResponse;
import com.store.inventory.dto.SyncPushRequest;
import com.store.inventory.dto.SyncPushResponse;
import com.store.inventory.service.SyncService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;

@RestController
@RequestMapping("/api/sync")
public class SyncController {

    private final SyncService syncService;

    public SyncController(SyncService syncService) {
        this.syncService = syncService;
    }

    @GetMapping
    public SyncPullResponse pull(@RequestParam(name = "since", required = false) Instant since) {
        return syncService.pullChanges(since);
    }

    @PostMapping("/push")
    public SyncPushResponse push(@Valid @RequestBody SyncPushRequest request) {
        return syncService.pushChanges(request);
    }
}