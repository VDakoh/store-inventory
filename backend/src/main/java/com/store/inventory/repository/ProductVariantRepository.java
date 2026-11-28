package com.store.inventory.repository;

import com.store.inventory.entity.ProductVariant;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ProductVariantRepository extends JpaRepository<ProductVariant, UUID> {

    @EntityGraph(attributePaths = "product")
    List<ProductVariant> findAllByIdIn(Iterable<UUID> ids);
}