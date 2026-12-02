package com.dillygaming.adminauth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.dillygaming.adminauth.security.TotpService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
    "dilly.admin.username=dillon",
    "dilly.admin.password-plain=UltraSecretOwnerPass2026!",
    "dilly.admin.totp-secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
    "dilly.admin.jwt-secret=test-admin-jwt-signing-secret-key-at-least-32-bytes",
    "dilly.admin.allowed-ips=127.0.0.1,10.0.0.0/24",
    "dilly.admin.exchange-shared-secret=test-dx-bridge-shared-secret-2026"
})
class DillyAdminAuthSecurityTest {

    private static final String TEST_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper mapper;

    @Test
    void enforcesIpAllowlistTotpReplayIpBindingKillAllAndLockout() throws Exception {
        String validOtp = TotpService.generateCurrentCode(TEST_TOTP_SECRET);

        // 1. Public registration does NOT exist
        mockMvc.perform(post("/api/admin/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"attacker\",\"password\":\"123456\"}"))
            .andExpect(status().isNotFound());

        // 2. Non-allowlisted IP is blocked with 403 even with valid password + valid TOTP!
        mockMvc.perform(post("/api/admin/auth/login")
                .with(r -> { r.setRemoteAddr("203.0.113.42"); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"dillon","password":"UltraSecretOwnerPass2026!","totpCode":"%s"}
                    """.formatted(validOtp)))
            .andExpect(status().isForbidden());

        // 3. Wrong TOTP code fails 401
        mockMvc.perform(post("/api/admin/auth/login")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"dillon","password":"UltraSecretOwnerPass2026!","totpCode":"000000"}
                    """))
            .andExpect(status().isUnauthorized());

        // 4. Valid owner login + valid TOTP succeeds from allowlisted IP
        MvcResult okRes = mockMvc.perform(post("/api/admin/auth/login")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"dillon","password":"UltraSecretOwnerPass2026!","totpCode":"%s"}
                    """.formatted(validOtp)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ok").value(true))
            .andExpect(jsonPath("$.admin.role").value("SUPER_ADMIN"))
            .andExpect(jsonPath("$.admin.boundIp").value("127.0.0.1"))
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andReturn();

        String token = mapper.readTree(okRes.getResponse().getContentAsString()).get("token").asText();

        // 5. Replaying the exact same TOTP code immediately fails (anti-replay!)
        mockMvc.perform(post("/api/admin/auth/login")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"dillon","password":"UltraSecretOwnerPass2026!","totpCode":"%s"}
                    """.formatted(validOtp)))
            .andExpect(status().isUnauthorized());

        // 6. Token works from bound IP (127.0.0.1) and exposes audit log + Live Ops overview
        mockMvc.perform(get("/api/admin/audit")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entries").isArray());

        mockMvc.perform(get("/api/admin/ops/overview")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; }))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/admin/ops/overview")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.summary.servicesTotal").value(9))
            .andExpect(jsonPath("$.services").isArray());

        // 7. Token used from a DIFFERENT allowlisted IP (10.0.0.5) is REJECTED (strict IP binding!)
        mockMvc.perform(get("/api/admin/auth/me")
                .with(r -> { r.setRemoteAddr("10.0.0.5"); return r; })
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isUnauthorized());

        // 8. Panic button kill-all revokes active session immediately
        mockMvc.perform(post("/api/admin/auth/kill-all")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revokedCount").value(1));

        mockMvc.perform(get("/api/admin/auth/me")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isUnauthorized());

        // 9. Brute-force lockout on another allowlisted IP after 5 bad attempts -> 429
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/admin/auth/login")
                    .with(r -> { r.setRemoteAddr("10.0.0.9"); return r; })
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"dillon\",\"password\":\"wrongpass\",\"totpCode\":\"111111\"}"))
                .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(post("/api/admin/auth/login")
                .with(r -> { r.setRemoteAddr("10.0.0.9"); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"dillon\",\"password\":\"wrongpass\",\"totpCode\":\"111111\"}"))
            .andExpect(status().isTooManyRequests());
    }
}
