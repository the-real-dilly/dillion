package com.dillygaming.adminauth;

import com.dillygaming.adminauth.security.TotpService;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootApplication
public class DillyAdminAuthApplication {

    public static void main(String[] args) {
        for (int i = 0; i < args.length; i++) {
            if ("--init-owner".equals(args[i])) {
                runInitOwnerCli(args);
                return;
            }
        }
        SpringApplication.run(DillyAdminAuthApplication.class, args);
    }

    /**
     * Offline owner credential bootstrapper:
     * Generates BCrypt-12 password hash, RFC 6238 Base32 TOTP 2FA secret + otpauth:// URI,
     * 256-bit Admin JWT secret, and 256-bit DX HMAC bridge shared secret.
     */
    private static void runInitOwnerCli(String[] args) {
        String username = "dillon";
        String password = null;
        for (int i = 0; i < args.length; i++) {
            if ("--username".equals(args[i]) && i + 1 < args.length) {
                username = args[++i].trim();
            } else if ("--password".equals(args[i]) && i + 1 < args.length) {
                password = args[++i];
            }
        }
        SecureRandom rng = new SecureRandom();
        boolean generatedPass = false;
        if (password == null || password.length() < 12) {
            byte[] raw = new byte[18];
            rng.nextBytes(raw);
            password = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
            generatedPass = true;
        }

        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
        String bcryptHash = encoder.encode(password);
        String totpSecret = TotpService.generateBase32Secret();

        byte[] jwtBytes = new byte[32];
        rng.nextBytes(jwtBytes);
        String jwtSecret = Base64.getUrlEncoder().withoutPadding().encodeToString(jwtBytes);

        byte[] bridgeBytes = new byte[32];
        rng.nextBytes(bridgeBytes);
        String bridgeSecret = Base64.getUrlEncoder().withoutPadding().encodeToString(bridgeBytes);

        String issuer = URLEncoder.encode("DillyExchangeAdmin", StandardCharsets.UTF_8);
        String acct = URLEncoder.encode(username, StandardCharsets.UTF_8);
        String otpauth = "otpauth://totp/" + issuer + ":" + acct
            + "?secret=" + totpSecret + "&issuer=" + issuer + "&digits=6&period=30";

        System.out.println("=========================================================================");
        System.out.println(" DILLY EXCHANGE LOCKED-DOWN ADMIN — OWNER CREDENTIALS GENERATED");
        System.out.println("=========================================================================");
        if (generatedPass) {
            System.out.println("Owner Password (SAVE IN PASSWORD MANAGER ONCE): " + password);
        }
        System.out.println("TOTP 2FA Base32 Secret (Google Auth / 1Password): " + totpSecret);
        System.out.println("TOTP otpauth:// URI: " + otpauth);
        System.out.println();
        System.out.println("# Save to /etc/dilly-gaming/admin.env (chmod 600, root:dilly):");
        System.out.println("SERVER_ADDRESS=127.0.0.1");
        System.out.println("PORT=8089");
        System.out.println("ADMIN_USERNAME=" + username);
        System.out.println("ADMIN_PASSWORD_BCRYPT='" + bcryptHash + "'");
        System.out.println("ADMIN_TOTP_SECRET=" + totpSecret);
        System.out.println("ADMIN_JWT_SECRET=" + jwtSecret);
        System.out.println("ADMIN_ALLOWED_IPS=127.0.0.1,::1");
        System.out.println("DX_EXCHANGE_URL=http://127.0.0.1:8087");
        System.out.println("DX_ADMIN_SHARED_SECRET=" + bridgeSecret);
        System.out.println("=========================================================================");
        System.out.println("# Also add DX_ADMIN_SHARED_SECRET=" + bridgeSecret + " to dilly-exchange-server!");
    }
}
