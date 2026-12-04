package com.dillygaming.adminauth.config;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import com.dillygaming.adminauth.security.FieldCipher;
import com.dillygaming.adminauth.security.PasswordHashing;
import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class AdminWebConfig implements WebMvcConfigurer {

    private final String[] allowedOrigins;

    public AdminWebConfig(
        @Value("${dilly.admin.allowed-origins:http://127.0.0.1:8089,http://localhost:8089}") String originsCsv
    ) {
        this.allowedOrigins = Arrays.stream(originsCsv.split(","))
            .map(String::trim)
            .filter(s -> !s.isEmpty())
            .toArray(String[]::new);
    }

    /** Argon2id (m=19 MiB, t=2, p=1); bcrypt hashes from older --init-owner runs still verify. */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new PasswordHashing();
    }

    /** AES-256-GCM key (ADMIN_DATA_KEY) for sealed secrets such as an {@code enc:v1:} ADMIN_TOTP_SECRET. */
    @Bean
    public FieldCipher adminFieldCipher(
        @Value("${dilly.admin.data-key:}") String dataKey,
        @Value("${dilly.admin.data-key-previous:}") String previousKey
    ) {
        return new FieldCipher(dataKey, previousKey);
    }

    @Bean
    public Filter adminSecurityHeadersFilter() {
        return new Filter() {
            @Override
            public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain)
                throws IOException, ServletException {
                if (res instanceof HttpServletResponse httpRes) {
                    httpRes.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
                    httpRes.setHeader("X-Frame-Options", "DENY");
                    httpRes.setHeader("X-Content-Type-Options", "nosniff");
                    httpRes.setHeader("Referrer-Policy", "no-referrer");
                    httpRes.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
                }
                chain.doFilter(req, res);
            }
        };
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/admin/**")
            .allowedOrigins(allowedOrigins)
            .allowedMethods("GET", "POST", "OPTIONS")
            .allowedHeaders("Authorization", "Content-Type")
            .maxAge(600);
        registry.addMapping("/health*")
            .allowedOrigins(allowedOrigins)
            .allowedMethods("GET", "OPTIONS");
    }
}
