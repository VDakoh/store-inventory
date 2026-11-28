package com.store.inventory;

import com.store.inventory.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
public class InventoryApiApplication {
    public static void main(String[] args) {
        SpringApplication.run(InventoryApiApplication.class, args);
    }
}