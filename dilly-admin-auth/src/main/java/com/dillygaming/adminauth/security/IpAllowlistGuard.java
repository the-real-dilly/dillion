package com.dillygaming.adminauth.security;

import jakarta.servlet.http.HttpServletRequest;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Strict IP / CIDR allowlist gate.
 * Defaults to loopback-only (127.0.0.1, ::1) so nobody outside your tunnel/VPN/LAN can even reach login!
 */
@Component
public class IpAllowlistGuard {

    private record CidrRule(byte[] networkBytes, int prefixLen, String raw) {}

    private final List<CidrRule> rules = new ArrayList<>();
    private final boolean trustProxy;

    public IpAllowlistGuard(
        @Value("${dilly.admin.allowed-ips:127.0.0.1,::1}") String allowedIpsCsv,
        @Value("${dilly.admin.trust-proxy-headers:false}") boolean trustProxy
    ) {
        this.trustProxy = trustProxy;
        if (allowedIpsCsv != null) {
            for (String token : allowedIpsCsv.split(",")) {
                String clean = token.trim();
                if (clean.isEmpty()) continue;
                try {
                    String addrPart = clean;
                    int prefix = -1;
                    if (clean.contains("/")) {
                        String[] parts = clean.split("/", 2);
                        addrPart = parts[0].trim();
                        prefix = Integer.parseInt(parts[1].trim());
                    }
                    InetAddress addr = InetAddress.getByName(addrPart);
                    byte[] bytes = addr.getAddress();
                    int maxBits = bytes.length * 8;
                    int effPrefix = (prefix < 0) ? maxBits : Math.max(0, Math.min(maxBits, prefix));
                    rules.add(new CidrRule(bytes, effPrefix, clean));
                } catch (Exception ignored) {
                    // Skip malformed entry safely (fail-closed)
                }
            }
        }
    }

    public String extractClientIp(HttpServletRequest req) {
        if (trustProxy) {
            String xff = req.getHeader("X-Forwarded-For");
            if (xff != null && !xff.isBlank()) {
                return xff.split(",")[0].trim();
            }
            String realIp = req.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank()) {
                return realIp.trim();
            }
        }
        return req.getRemoteAddr();
    }

    public boolean isAllowed(String ipStr) {
        if (ipStr == null || ipStr.isBlank() || rules.isEmpty()) {
            return false;
        }
        try {
            InetAddress client = InetAddress.getByName(ipStr.trim());
            byte[] cBytes = client.getAddress();
            for (CidrRule r : rules) {
                if (matches(cBytes, r.networkBytes(), r.prefixLen())) {
                    return true;
                }
            }
            // Handle IPv4-mapped IPv6 loopback (::ffff:127.0.0.1) against 127.0.0.1
            if (client.isLoopbackAddress()) {
                for (CidrRule r : rules) {
                    if (InetAddress.getByAddress(r.networkBytes()).isLoopbackAddress()) {
                        return true;
                    }
                }
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }

    public List<String> configuredRules() {
        return rules.stream().map(CidrRule::raw).toList();
    }

    private static boolean matches(byte[] addr, byte[] net, int prefixLen) {
        if (addr.length != net.length) return false;
        int fullBytes = prefixLen / 8;
        int remBits = prefixLen % 8;
        for (int i = 0; i < fullBytes; i++) {
            if (addr[i] != net[i]) return false;
        }
        if (remBits > 0) {
            int mask = 0xFF << (8 - remBits);
            return (addr[fullBytes] & mask) == (net[fullBytes] & mask);
        }
        return true;
    }
}
