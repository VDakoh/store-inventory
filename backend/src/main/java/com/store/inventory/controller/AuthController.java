package com.store.inventory.controller;

import com.store.inventory.dto.UnlockRequest;
import com.store.inventory.dto.UnlockResponse;
import com.store.inventory.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/unlock")
    public UnlockResponse unlock(@Valid @RequestBody UnlockRequest request) {
        return authService.unlock(request.pin());
    }
}