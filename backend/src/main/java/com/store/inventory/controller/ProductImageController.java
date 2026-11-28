package com.store.inventory.controller;

import com.store.inventory.dto.ImageUploadResponse;
import com.store.inventory.entity.ProductImage;
import com.store.inventory.service.ProductImageService;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/products/{id}/image")
public class ProductImageController {

    private final ProductImageService productImageService;

    public ProductImageController(ProductImageService productImageService) {
        this.productImageService = productImageService;
    }

    @PutMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ImageUploadResponse uploadImage(
            @PathVariable UUID id,
            @RequestParam("file") MultipartFile file
    ) {
        return productImageService.uploadImage(id, file);
    }

    @GetMapping
    public ResponseEntity<byte[]> getImage(@PathVariable UUID id) {
        ProductImage image = productImageService.getImage(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.getContentType()))
                .cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic().immutable())
                .body(image.getImageData());
    }

    @DeleteMapping
    public ResponseEntity<Void> deleteImage(@PathVariable UUID id) {
        productImageService.deleteImage(id);
        return ResponseEntity.noContent().build();
    }
}