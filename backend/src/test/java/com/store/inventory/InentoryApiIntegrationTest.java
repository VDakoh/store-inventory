package com.store.inventory;

import com.store.inventory.service.AuthService;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.time.Instant;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@ActiveProfiles("dev")
@Transactional
class InventoryApiIntegrationTest {

    private static final String SEEDED_INDOMIE_PRODUCT_ID = "10000000-0000-4000-8000-000000000001";
    private static final String SEEDED_INDOMIE_CHICKEN_VARIANT_ID = "20000000-0000-4000-8000-000000000001";
    private static final String SEEDED_INDOMIE_ONION_VARIANT_ID = "20000000-0000-4000-8000-000000000002";

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private Filter springSecurityFilterChain;

    @Autowired
    private AuthService authService;

    private MockMvc mockMvc;
    private String authHeader;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
                .addFilters(springSecurityFilterChain)
                .build();
        String jwt = authService.unlock("123456").token();
        this.authHeader = "Bearer " + jwt;
    }

    @Test
    void syncEndpoint_withoutBearerToken_returns401() throws Exception {
        mockMvc.perform(get("/api/sync"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void deltaSync_returnsOnlyChangedAndSoftDeletedRecordsAfterSince() throws Exception {
        Instant baseline = Instant.now();
        Thread.sleep(20);

        UUID newProductId = UUID.randomUUID();
        UUID newVariantId = UUID.randomUUID();
        String nowIso = Instant.now().toString();

        String createPayload = """
                {
                  "products": [
                    {
                      "id": "%s",
                      "brand": "TestBrand",
                      "name": "Phase 8 Delta Item",
                      "category": "PROVISIONS",
                      "perishable": false,
                      "imageVersion": null,
                      "updatedAt": "%s",
                      "deletedAt": null,
                      "variants": [
                        {
                          "id": "%s",
                          "label": "Standard",
                          "price": 500,
                          "bulkLabel": "Pack (10)",
                          "bulkPrice": 4800,
                          "expiryDate": null,
                          "sortOrder": 1,
                          "outOfStock": false,
                          "stockQuantity": 12,
                          "updatedAt": "%s",
                          "deletedAt": null
                        }
                      ]
                    }
                  ]
                }
                """.formatted(newProductId, nowIso, newVariantId, nowIso);

        mockMvc.perform(post("/api/sync/push")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].id").value(newProductId.toString()));

        // Soft-delete the item so we verify tombstones are returned in delta pull
        String deleteTime = Instant.now().plusSeconds(10).toString();
        String deletePayload = """
                {
                  "products": [
                    {
                      "id": "%s",
                      "brand": "TestBrand",
                      "name": "Phase 8 Delta Item",
                      "category": "PROVISIONS",
                      "perishable": false,
                      "imageVersion": null,
                      "updatedAt": "%s",
                      "deletedAt": "%s",
                      "variants": [
                        {
                          "id": "%s",
                          "label": "Standard",
                          "price": 500,
                          "bulkLabel": "Pack (10)",
                          "bulkPrice": 4800,
                          "expiryDate": null,
                          "sortOrder": 1,
                          "outOfStock": false,
                          "stockQuantity": 12,
                          "updatedAt": "%s",
                          "deletedAt": "%s"
                        }
                      ]
                    }
                  ]
                }
                """.formatted(newProductId, deleteTime, deleteTime, newVariantId, deleteTime, deleteTime);

        mockMvc.perform(post("/api/sync/push")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(deletePayload))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/sync")
                        .param("since", baseline.toString())
                        .header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products", hasSize(1)))
                .andExpect(jsonPath("$.products[0].id").value(newProductId.toString()))
                .andExpect(jsonPath("$.products[0].deletedAt").isNotEmpty());
    }

    @Test
    void syncPushConflict_newerTimestampWinsAndStaleEditIsIgnored() throws Exception {
        UUID productId = UUID.randomUUID();
        UUID variantId = UUID.randomUUID();
        Instant initialTime = Instant.now();

        String initialCreate = """
                {
                  "products": [
                    {
                      "id": "%s",
                      "brand": "Indomie",
                      "name": "Conflict Test Noodles",
                      "category": "PROVISIONS",
                      "perishable": true,
                      "imageVersion": null,
                      "updatedAt": "%s",
                      "deletedAt": null,
                      "variants": [
                        {
                          "id": "%s",
                          "label": "Onion",
                          "price": 400,
                          "bulkLabel": "Carton (40)",
                          "bulkPrice": 15000,
                          "expiryDate": "2027-06-30",
                          "sortOrder": 1,
                          "outOfStock": false,
                          "stockQuantity": 5,
                          "updatedAt": "%s",
                          "deletedAt": null
                        }
                      ]
                    }
                  ]
                }
                """.formatted(productId, initialTime, variantId, initialTime);

        mockMvc.perform(post("/api/sync/push")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(initialCreate))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].variants[0].price").value(400));

        // Simulate offline phone reconnecting with an older timestamp (₦350)
        String staleTime = initialTime.minusSeconds(300).toString();
        String stalePush = """
                {
                  "products": [
                    {
                      "id": "%s",
                      "brand": "Indomie",
                      "name": "Conflict Test Noodles",
                      "category": "PROVISIONS",
                      "perishable": true,
                      "imageVersion": null,
                      "updatedAt": "%s",
                      "deletedAt": null,
                      "variants": [
                        {
                          "id": "%s",
                          "label": "Onion",
                          "price": 350,
                          "bulkLabel": "Carton (40)",
                          "bulkPrice": 13000,
                          "expiryDate": "2027-06-30",
                          "sortOrder": 1,
                          "outOfStock": false,
                          "stockQuantity": 5,
                          "updatedAt": "%s",
                          "deletedAt": null
                        }
                      ]
                    }
                  ]
                }
                """.formatted(productId, staleTime, variantId, staleTime);

        mockMvc.perform(post("/api/sync/push")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(stalePush))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].variants[0].price").value(400))
                .andExpect(jsonPath("$.products[0].variants[0].bulkPrice").value(15000));
    }

    @Test
    void bulkPriceUpdate_atomicallyUpdatesVariantsAndAppearsInDeltaSync() throws Exception {
        Instant beforeUpdate = Instant.now();
        Thread.sleep(20);

        String bulkPayload = """
                {
                  "updates": [
                    {
                      "variantId": "%s",
                      "price": 360,
                      "bulkLabel": "Carton (40)",
                      "bulkPrice": 13900
                    },
                    {
                      "variantId": "%s",
                      "price": 420,
                      "bulkLabel": "Carton (40)",
                      "bulkPrice": 16000
                    }
                  ]
                }
                """.formatted(SEEDED_INDOMIE_CHICKEN_VARIANT_ID, SEEDED_INDOMIE_ONION_VARIANT_ID);

        mockMvc.perform(patch("/api/products/bulk-prices")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bulkPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedVariants").value(2))
                .andExpect(jsonPath("$.products[0].id").value(SEEDED_INDOMIE_PRODUCT_ID));

        mockMvc.perform(get("/api/sync")
                        .param("since", beforeUpdate.toString())
                        .header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[*].id", hasItem(SEEDED_INDOMIE_PRODUCT_ID)));
    }

    @Test
    void imageEndpoints_enforceLimitsServeImmutableCacheAndDeleteCleanly() throws Exception {
        // 1. Oversized (> 150 KB) -> 413
        MockMultipartFile oversized = new MockMultipartFile(
                "file", "huge.jpg", "image/jpeg", new byte[151 * 1024]
        );
        mockMvc.perform(multipart(HttpMethod.PUT, "/api/products/{id}/image", SEEDED_INDOMIE_PRODUCT_ID)
                        .file(oversized)
                        .header("Authorization", authHeader))
                .andExpect(status().isContentTooLarge());

        // 2. Invalid MIME type -> 415
        MockMultipartFile badMime = new MockMultipartFile(
                "file", "doc.pdf", "application/pdf", "fake pdf".getBytes()
        );
        mockMvc.perform(multipart(HttpMethod.PUT, "/api/products/{id}/image", SEEDED_INDOMIE_PRODUCT_ID)
                        .file(badMime)
                        .header("Authorization", authHeader))
                .andExpect(status().isUnsupportedMediaType());

        // 3. Valid WebP image -> 200 with incremented imageVersion
        byte[] validBytes = new byte[]{0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00};
        MockMultipartFile validFile = new MockMultipartFile(
                "file", "indomie.webp", "image/webp", validBytes
        );
        mockMvc.perform(multipart(HttpMethod.PUT, "/api/products/{id}/image", SEEDED_INDOMIE_PRODUCT_ID)
                        .file(validFile)
                        .header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productId").value(SEEDED_INDOMIE_PRODUCT_ID))
                .andExpect(jsonPath("$.imageVersion").value(greaterThanOrEqualTo(1)));

        // 4. Download serves raw bytes with immutable 1-year Cache-Control
        mockMvc.perform(get("/api/products/{id}/image", SEEDED_INDOMIE_PRODUCT_ID)
                        .header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/webp"))
                .andExpect(header().string("Cache-Control", allOf(
                        containsString("max-age=31536000"),
                        containsString("public"),
                        containsString("immutable")
                )))
                .andExpect(content().bytes(validBytes));

        // 5. Delete resets image -> subsequent GET returns 404
        mockMvc.perform(delete("/api/products/{id}/image", SEEDED_INDOMIE_PRODUCT_ID)
                        .header("Authorization", authHeader))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/products/{id}/image", SEEDED_INDOMIE_PRODUCT_ID)
                        .header("Authorization", authHeader))
                .andExpect(status().isNotFound());
    }
}