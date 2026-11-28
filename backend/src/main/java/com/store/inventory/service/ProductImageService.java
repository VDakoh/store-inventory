package com.store.inventory.service;

import com.store.inventory.dto.ImageUploadResponse;
import com.store.inventory.entity.Product;
import com.store.inventory.entity.ProductImage;
import com.store.inventory.exception.InvalidImageException;
import com.store.inventory.exception.ResourceNotFoundException;
import com.store.inventory.repository.ProductImageRepository;
import com.store.inventory.repository.ProductRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

@Service
public class ProductImageService {

    private static final long MAX_IMAGE_BYTES = 150 * 1024; // 150 KB
    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
            "image/webp",
            "image/jpeg",
            "image/png"
    );

    private final ProductRepository productRepository;
    private final ProductImageRepository productImageRepository;

    public ProductImageService(
            ProductRepository productRepository,
            ProductImageRepository productImageRepository
    ) {
        this.productRepository = productRepository;
        this.productImageRepository = productImageRepository;
    }

    @Transactional
    public ImageUploadResponse uploadImage(UUID productId, MultipartFile file) {
        Product product = productRepository.findById(productId)
                .filter(p -> p.getDeletedAt() == null)
                .orElseThrow(() -> new ResourceNotFoundException("Product not found: " + productId));

        if (file == null || file.isEmpty()) {
            throw new InvalidImageException(HttpStatus.BAD_REQUEST, "Image file is required");
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new InvalidImageException(HttpStatusCode.valueOf(413), "Image exceeds maximum allowed size of 150 KB");
        }

        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_MIME_TYPES.contains(contentType.toLowerCase())) {
            throw new InvalidImageException(
                    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                    "Only image/webp, image/jpeg, and image/png are supported"
            );
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new InvalidImageException(HttpStatus.BAD_REQUEST, "Could not read uploaded image");
        }

        ProductImage image = productImageRepository.findById(productId)
                .orElseGet(() -> new ProductImage(productId, contentType.toLowerCase(), bytes));
        image.setContentType(contentType.toLowerCase());
        image.setImageData(bytes);
        productImageRepository.save(image);

        int nextVersion = (product.getImageVersion() == null) ? 1 : product.getImageVersion() + 1;
        Instant now = Instant.now();
        product.setImageVersion(nextVersion);
        product.setUpdatedAt(now);
        productRepository.save(product);

        return new ImageUploadResponse(productId, nextVersion, now);
    }

    @Transactional(readOnly = true)
    public ProductImage getImage(UUID productId) {
        return productImageRepository.findById(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Image not found for product: " + productId));
    }

    @Transactional
    public void deleteImage(UUID productId) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Product not found: " + productId));

        if (productImageRepository.existsById(productId)) {
            productImageRepository.deleteById(productId);
        }
        product.setImageVersion(null);
        product.setUpdatedAt(Instant.now());
        productRepository.save(product);
    }
}