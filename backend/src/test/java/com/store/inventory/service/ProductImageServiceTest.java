package com.store.inventory.service;

import com.store.inventory.dto.ImageUploadResponse;
import com.store.inventory.entity.Product;
import com.store.inventory.entity.ProductCategory;
import com.store.inventory.entity.ProductImage;
import com.store.inventory.exception.InvalidImageException;
import com.store.inventory.repository.ProductImageRepository;
import com.store.inventory.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProductImageServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductImageRepository productImageRepository;

    private ProductImageService productImageService;

    @BeforeEach
    void setUp() {
        productImageService = new ProductImageService(productRepository, productImageRepository);
    }

    @Test
    void uploadImage_rejectsFileOver150KB_withStatus413() {
        UUID productId = UUID.randomUUID();
        Product product = activeProduct(productId, null);
        when(productRepository.findById(productId)).thenReturn(Optional.of(product));

        byte[] oversizedBytes = new byte[150 * 1024 + 1];
        MockMultipartFile oversizedFile = new MockMultipartFile(
                "file", "too-big.jpg", "image/jpeg", oversizedBytes
        );

        assertThatThrownBy(() -> productImageService.uploadImage(productId, oversizedFile))
                .isInstanceOf(InvalidImageException.class)
                .satisfies(ex -> assertThat(((InvalidImageException) ex).getStatus().value()).isEqualTo(413));

        verify(productImageRepository, never()).save(any());
    }

    @Test
    void uploadImage_rejectsUnsupportedMimeType_withStatus415() {
        UUID productId = UUID.randomUUID();
        Product product = activeProduct(productId, null);
        when(productRepository.findById(productId)).thenReturn(Optional.of(product));

        MockMultipartFile invalidMime = new MockMultipartFile(
                "file", "notes.txt", "text/plain", "not an image".getBytes()
        );

        assertThatThrownBy(() -> productImageService.uploadImage(productId, invalidMime))
                .isInstanceOf(InvalidImageException.class)
                .satisfies(ex -> assertThat(((InvalidImageException) ex).getStatus().value()).isEqualTo(415));

        verify(productImageRepository, never()).save(any());
    }

    @Test
    void uploadImage_rejectsEmptyFile_withStatus400() {
        UUID productId = UUID.randomUUID();
        Product product = activeProduct(productId, null);
        when(productRepository.findById(productId)).thenReturn(Optional.of(product));

        MockMultipartFile emptyFile = new MockMultipartFile(
                "file", "empty.webp", "image/webp", new byte[0]
        );

        assertThatThrownBy(() -> productImageService.uploadImage(productId, emptyFile))
                .isInstanceOf(InvalidImageException.class)
                .satisfies(ex -> assertThat(((InvalidImageException) ex).getStatus().value()).isEqualTo(400));

        verify(productImageRepository, never()).save(any());
    }

    @Test
    void uploadImage_acceptsValidImageAndIncrementsImageVersionAndTimestamp() {
        UUID productId = UUID.randomUUID();
        Instant oldTimestamp = Instant.parse("2026-11-01T00:00:00Z");
        Product product = activeProduct(productId, 1);
        product.setUpdatedAt(oldTimestamp);

        when(productRepository.findById(productId)).thenReturn(Optional.of(product));
        when(productImageRepository.findById(productId))
                .thenReturn(Optional.of(new ProductImage(productId, "image/jpeg", new byte[]{1, 2, 3})));
        when(productImageRepository.save(any(ProductImage.class))).thenAnswer(inv -> inv.getArgument(0));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        byte[] validWebp = new byte[12 * 1024];
        MockMultipartFile validFile = new MockMultipartFile(
                "file", "product.webp", "image/webp", validWebp
        );

        ImageUploadResponse response = productImageService.uploadImage(productId, validFile);

        assertThat(response.productId()).isEqualTo(productId);
        assertThat(response.imageVersion()).isEqualTo(2);
        assertThat(response.updatedAt()).isAfter(oldTimestamp);
        assertThat(product.getImageVersion()).isEqualTo(2);
        verify(productImageRepository).save(any(ProductImage.class));
        verify(productRepository).save(product);
    }

    @Test
    void deleteImage_clearsImageVersionAndBumpsUpdatedAt() {
        UUID productId = UUID.randomUUID();
        Instant oldTimestamp = Instant.parse("2026-11-01T00:00:00Z");
        Product product = activeProduct(productId, 3);
        product.setUpdatedAt(oldTimestamp);

        when(productRepository.findById(productId)).thenReturn(Optional.of(product));
        when(productImageRepository.existsById(productId)).thenReturn(true);

        productImageService.deleteImage(productId);

        assertThat(product.getImageVersion()).isNull();
        assertThat(product.getUpdatedAt()).isAfter(oldTimestamp);
        verify(productImageRepository).deleteById(productId);
        verify(productRepository).save(product);
    }

    private Product activeProduct(UUID id, Integer imageVersion) {
        Product p = new Product();
        p.setId(id);
        p.setBrand("Indomie");
        p.setName("Indomie 70g (Small)");
        p.setCategory(ProductCategory.PROVISIONS);
        p.setPerishable(true);
        p.setImageVersion(imageVersion);
        p.setUpdatedAt(Instant.now());
        p.setDeletedAt(null);
        return p;
    }
}