package com.store.inventory.repository;

import com.store.inventory.entity.Product;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface ProductRepository extends JpaRepository<Product, UUID> {

    @Override
    @EntityGraph(attributePaths = "variants")
    List<Product> findAll();

    @EntityGraph(attributePaths = "variants")
    List<Product> findByUpdatedAtGreaterThan(Instant since);

    @EntityGraph(attributePaths = "variants")
    List<Product> findAllByIdIn(Iterable<UUID> ids);
}