package com.store.inventory.service;

import com.store.inventory.config.AppProperties;
import com.store.inventory.dto.UnlockResponse;
import com.store.inventory.exception.InvalidPinException;
import com.store.inventory.security.JwtService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.Arrays;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final String effectivePinHash;

    public AuthService(
            AppProperties appProperties,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            Environment environment
    ) {
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;

        String configuredHash = appProperties.security().storePinHash();
        boolean isDev = Arrays.asList(environment.getActiveProfiles()).contains("dev");

        if (configuredHash != null && configuredHash.startsWith("$2")) {
            this.effectivePinHash = configuredHash;
        } else if (isDev) {
            this.effectivePinHash = passwordEncoder.encode("123456");
            log.warn("DEV MODE: Using default store PIN '123456'. Generated BCrypt hash: {}", this.effectivePinHash);
        } else {
            throw new IllegalStateException("APP_STORE_PIN_HASH must be a valid BCrypt hash in non-dev environments");
        }
    }

    public UnlockResponse unlock(String rawPin) {
        if (!passwordEncoder.matches(rawPin, effectivePinHash)) {
            throw new InvalidPinException("Incorrect store PIN");
        }
        JwtService.IssuedToken issued = jwtService.issueToken();
        return new UnlockResponse(issued.token(), issued.expiresAt());
    }
}