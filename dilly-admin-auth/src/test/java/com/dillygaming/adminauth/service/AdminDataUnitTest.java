package com.dillygaming.adminauth.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AdminDataUnitTest {

    private static Object resp(String raw) throws Exception {
        return RedisClient.read(new ByteArrayInputStream(raw.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void redisReaderKeepsErrorsApartFromValues() throws Exception {
        assertEquals("ERR looks like an error", resp("$23\r\nERR looks like an error\r\n"));
        assertInstanceOf(RedisClient.RedisError.class, resp("-WRONGTYPE Operation against a key\r\n"));
        assertEquals(42L, resp(":42\r\n"));
        assertNull(resp("$-1\r\n"));
        assertEquals(List.of("a", 1L), resp("*2\r\n$1\r\na\r\n:1\r\n"));
    }

    @Test
    void jdbcUrlAcceptsPostgresUrlsAndDropsCredentials() {
        assertEquals("jdbc:postgresql://postgres:5432/dillygaming",
            AdminDb.normalizeJdbcUrl("postgres://dilly:secret@postgres:5432/dillygaming"));
        assertEquals("jdbc:postgresql://db/x", AdminDb.normalizeJdbcUrl("jdbc:postgresql://db/x"));
        assertEquals("", AdminDb.normalizeJdbcUrl("  "));
    }

    @Test
    void activityPlayerComesFromCommonPayloadFields() {
        assertEquals("Ace", ActivityCollector.player(Map.of("player", "Ace")));
        assertEquals("bob", ActivityCollector.player(Map.of("username", "bob", "ip", "1.2.3.4")));
        assertNull(ActivityCollector.player(Map.of("online", 3)));
    }

    @Test
    void grantSharesArePercentOfAllShares() {
        assertEquals(900_000_000L, ExchangeGrantService.sharesFor(90, 1.0));
        assertEquals(2_250_000_000L, ExchangeGrantService.sharesFor(90, 2.5));
        assertEquals(1L, ExchangeGrantService.sharesFor(0.0000001, 1.0));
    }

    @Test
    void identifiersAreQuoted() {
        assertEquals("\"dilly_accounts\"", DbExplorerService.q("dilly_accounts"));
        assertEquals("\"a\"\"b\"", DbExplorerService.q("a\"b"));
    }
}
