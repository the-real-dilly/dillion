package com.dillygaming.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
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
    "spring.datasource.url=jdbc:h2:mem:dillyauthtest;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "dilly.auth.jwt-secret=test-suite-jwt-secret-key-at-least-32-chars-long"
})
class DillyAuthIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper mapper;

    @Autowired
    private com.dillygaming.auth.repo.CloudSaveRepository saveRepo;

    @Autowired
    private com.dillygaming.auth.repo.UserAccountRepository userRepo;

    @Test
    void multiDeviceSyncForEmpireTycoonAndDillyExchangePlusComingSoon() throws Exception {
        // 1. Register account on Device A (iPhone)
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"DillyMogul","password":"supersecret99","displayName":"Dilly Mogul","deviceName":"iPhone 15 Pro"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.ok").value(true))
            .andExpect(jsonPath("$.user.username").value("DillyMogul"))
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andReturn();

        JsonNode regJson = mapper.readTree(regRes.getResponse().getContentAsString());
        String phoneToken = regJson.get("token").asText();

        // 2. Push Empire Tycoon cloud save from Phone
        mockMvc.perform(put("/api/saves/empire-tycoon")
                .header("Authorization", "Bearer " + phoneToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"payload":{"cash":"987654","empirePoints":"42"},"summary":{"cash":"$987.6K","ep":"42"},"deviceName":"iPhone 15 Pro"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.updatedByDevice").value("iPhone 15 Pro"));

        // 3. Log in on Device B (Desktop) & pull the exact Empire Tycoon save!
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"dillymogul","password":"supersecret99","deviceName":"Desktop Chrome"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.devices.length()").value(2))
            .andReturn();

        String desktopToken = mapper.readTree(loginRes.getResponse().getContentAsString()).get("token").asText();

        mockMvc.perform(get("/api/saves/empire-tycoon")
                .header("Authorization", "Bearer " + desktopToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.payload.cash").value("987654"))
            .andExpect(jsonPath("$.updatedByDevice").value("iPhone 15 Pro"));

        // 4. Push Dilly Exchange save from Desktop & pull on Phone!
        mockMvc.perform(put("/api/saves/dilly-exchange")
                .header("Authorization", "Bearer " + desktopToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"payload":{"cash":250000,"longs":{"DLAI":{"shares":50,"avgCost":900}}},"summary":{"netWorth":"$295K"},"deviceName":"Desktop Chrome"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(1));

        mockMvc.perform(get("/api/saves/dilly-exchange")
                .header("Authorization", "Bearer " + phoneToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.payload.cash").value(250000))
            .andExpect(jsonPath("$.payload.longs.DLAI.shares").value(50));

        // 4b. An admin edit (dilly-admin-auth) wins over an open game's older copy
        String uid = userRepo.findByUsernameLower("dillymogul").orElseThrow().getId();
        var save = saveRepo.findByUserIdAndGameId(uid, "dilly-exchange").orElseThrow();
        save.setRevision(2L);
        save.setUpdatedByDevice("Dilly Admin");
        saveRepo.save(save);
        mockMvc.perform(put("/api/saves/dilly-exchange")
                .header("Authorization", "Bearer " + desktopToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"payload":{"cash":1},"baseRevision":1,"deviceName":"Desktop Chrome"}
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.conflict").value(true))
            .andExpect(jsonPath("$.revision").value(2));
        // after loading rev 2 the game can save again; players can't pose as the admin
        mockMvc.perform(put("/api/saves/dilly-exchange")
                .header("Authorization", "Bearer " + desktopToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"payload":{"cash":250000,"longs":{"DLAI":{"shares":50,"avgCost":900}}},"baseRevision":2,"deviceName":"Dilly Admin"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(3))
            .andExpect(jsonPath("$.updatedByDevice").value("Device"));

        // 5. Other games return 501 Not Implemented with comingSoon=true
        mockMvc.perform(get("/api/saves/rome-royale")
                .header("Authorization", "Bearer " + phoneToken))
            .andExpect(status().isNotImplemented())
            .andExpect(jsonPath("$.comingSoon").value(true));

        // 6. Logout revokes Desktop token immediately
        mockMvc.perform(post("/api/auth/logout")
                .header("Authorization", "Bearer " + desktopToken))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/auth/me")
                .header("Authorization", "Bearer " + desktopToken))
            .andExpect(status().isUnauthorized());

        // Phone session remains valid!
        mockMvc.perform(get("/api/auth/me")
                .header("Authorization", "Bearer " + phoneToken))
            .andExpect(status().isOk());
    }
}
