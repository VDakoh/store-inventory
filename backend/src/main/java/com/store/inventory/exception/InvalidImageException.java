package com.store.inventory.exception;

import org.springframework.http.HttpStatusCode;

public class InvalidImageException extends RuntimeException {
    private final HttpStatusCode status;

    public InvalidImageException(HttpStatusCode status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatusCode getStatus() {
        return status;
    }
}