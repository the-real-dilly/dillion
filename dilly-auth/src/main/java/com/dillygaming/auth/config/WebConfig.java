package com.dillygaming.auth.config;

import com.dillygaming.auth.security.PasswordHashing;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Value("${dilly.auth.allowed-origins:*}")
    private String allowedOrigins;

    /** Argon2id for new hashes; existing bcrypt hashes still verify and are upgraded on sign-in. */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new PasswordHashing();
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        String[] origins = allowedOrigins.split(",");
        registry.addMapping("/**")
            .allowedOriginPatterns(origins)
            .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
            .allowedHeaders("Authorization", "Content-Type", "X-Device-Name")
            .maxAge(3600);
    }
}
