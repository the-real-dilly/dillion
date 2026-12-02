package com.dillygaming.adminauth.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Signs every forwarded admin command to dilly-exchange-server (/internal/admin/*)
 * with HMAC-SHA256(sharedSecret, "{epochSec}\n{METHOD}\n{PATH}\n{BODY}").
 */
@Service
public class ExchangeBridgeClient {

    public record BridgeResult(int statusCode, JsonNode body, String error) {}

    private final String exchangeBaseUrl;
    private final String sharedSecret;
    private final ObjectMapper mapper;
    private final HttpClient httpClient;

    public ExchangeBridgeClient(
        @Value("${dilly.admin.exchange-url:http://127.0.0.1:8087}") String exchangeBaseUrl,
        @Value("${dilly.admin.exchange-shared-secret:}") String sharedSecret,
        ObjectMapper mapper
    ) {
        this.exchangeBaseUrl = exchangeBaseUrl.trim().replaceAll("/+$", "");
        this.sharedSecret = sharedSecret == null ? "" : sharedSecret.trim();
        this.mapper = mapper;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .build();
    }

    public boolean isConfigured() {
        return sharedSecret.length() >= 16;
    }

    public String getExchangeBaseUrl() {
        return exchangeBaseUrl;
    }

    public BridgeResult get(String internalPath) {
        return call("GET", internalPath, "");
    }

    public BridgeResult post(String internalPath, Object bodyObj) {
        try {
            String json = mapper.writeValueAsString(bodyObj);
            return call("POST", internalPath, json);
        } catch (Exception e) {
            return new BridgeResult(400, null, "Failed to encode JSON payload: " + e.getMessage());
        }
    }

    private BridgeResult call(String method, String path, String body) {
        if (!isConfigured()) {
            return new BridgeResult(
                503,
                null,
                "DX_ADMIN_SHARED_SECRET is not configured (>= 16 chars required)."
            );
        }
        try {
            String ts = String.valueOf(Instant.now().getEpochSecond());
            String canonical = ts + "\n" + method + "\n" + path + "\n" + body;
            String sigHex = hmacSha256Hex(sharedSecret, canonical);

            HttpRequest.Builder req = HttpRequest.newBuilder()
                .uri(URI.create(exchangeBaseUrl + path))
                .timeout(Duration.ofSeconds(5))
                .header("X-DX-Admin-Timestamp", ts)
                .header("X-DX-Admin-Signature", sigHex);

            if ("POST".equals(method)) {
                req.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
            } else {
                req.GET();
            }

            HttpResponse<String> resp = httpClient.send(req.build(), HttpResponse.BodyHandlers.ofString());
            JsonNode parsed = null;
            try {
                parsed = mapper.readTree(resp.body());
            } catch (Exception ignored) {
                // Non-JSON error fallback
            }
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return new BridgeResult(resp.statusCode(), parsed, null);
            }
            String errMsg = (parsed != null && parsed.has("error"))
                ? parsed.get("error").asText()
                : ("Exchange responded HTTP " + resp.statusCode());
            return new BridgeResult(resp.statusCode(), parsed, errMsg);
        } catch (Exception e) {
            return new BridgeResult(
                502,
                null,
                "Cannot reach Dilly Exchange server at " + exchangeBaseUrl + " (" + e.getMessage() + ")"
            );
        }
    }

    public static String hmacSha256Hex(String secret, String message) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] raw = mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder(raw.length * 2);
        for (byte b : raw) {
            hex.append(String.format("%02x", b));
        }
        return hex.toString();
    }
}
