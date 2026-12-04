package com.dillygaming.adminauth;

import com.dillygaming.adminauth.security.FieldCipher;
import com.dillygaming.adminauth.security.PasswordHashing;
import com.dillygaming.adminauth.security.TotpService;
import com.dillygaming.adminauth.web.AdminAuthController;
import java.io.BufferedReader;
import java.io.Console;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling
public class DillyAdminAuthApplication {

    public static void main(String[] args) {
        for (int i = 0; i < args.length; i++) {
            if ("--init-owner".equals(args[i])) {
                runInitOwnerCli(args);
                return;
            }
            if ("--hash-password".equals(args[i])) {
                runHashPasswordCli();
                return;
            }
            if ("--seal-secret".equals(args[i])) {
                runSealSecretCli();
                return;
            }
        }
        SpringApplication.run(DillyAdminAuthApplication.class, args);
    }

    /**
     * Offline owner credential bootstrapper:
     * Generates an Argon2id password hash, an RFC 6238 Base32 TOTP 2FA secret + otpauth:// URI
     * (sealed with ADMIN_DATA_KEY from the environment, or a newly generated 256-bit key), a 256-bit Admin JWT secret and a 256-bit
     * DX HMAC bridge shared secret.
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

        String passwordHash = new PasswordHashing().encode(password);
        String totpSecret = TotpService.generateBase32Secret();
        // Reuse ADMIN_DATA_KEY when the environment already has one (e.g. from gen-env.sh).
        String envKey = System.getenv("ADMIN_DATA_KEY");
        boolean newDataKey = envKey == null || envKey.isBlank();
        String dataKey = newDataKey ? FieldCipher.generateKeyHex() : envKey.trim();
        String sealedTotp = new FieldCipher(dataKey, null).encrypt(totpSecret, AdminAuthController.TOTP_CONTEXT);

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
        System.out.println("# Save to /etc/dilly-gaming/admin.env (chmod 600, root:dilly).");
        System.out.println("# Keep the single quotes around the hash: they stop compose from expanding the $ signs.");
        System.out.println("SERVER_ADDRESS=127.0.0.1");
        System.out.println("PORT=8089");
        System.out.println("ADMIN_USERNAME=" + username);
        System.out.println("ADMIN_PASSWORD_HASH='" + passwordHash + "'");
        System.out.println("# TOTP secret sealed with AES-256-GCM; ADMIN_DATA_KEY opens it.");
        System.out.println("ADMIN_TOTP_SECRET=" + sealedTotp);
        if (newDataKey) {
            System.out.println("ADMIN_DATA_KEY=" + dataKey);
        } else {
            System.out.println("# (sealed with the ADMIN_DATA_KEY already in your environment; keep it)");
        }
        System.out.println("ADMIN_JWT_SECRET=" + jwtSecret);
        System.out.println("ADMIN_ALLOWED_IPS=127.0.0.1,::1");
        System.out.println("DX_EXCHANGE_URL=http://127.0.0.1:8087");
        System.out.println("DX_ADMIN_SHARED_SECRET=" + bridgeSecret);
        System.out.println("=========================================================================");
        System.out.println("# Also add DX_ADMIN_SHARED_SECRET=" + bridgeSecret + " to dilly-exchange-server!");
        System.out.println("# Remove any old ADMIN_PASSWORD_BCRYPT line (ADMIN_PASSWORD_HASH takes precedence anyway).");
    }

    /**
     * Prints an Argon2id hash for an existing owner password (read from stdin, never from argv,
     * so it does not land in shell history or the process list). Keeps the TOTP enrollment as is.
     */
    private static void runHashPasswordCli() {
        String password = readSecretFromStdin("Owner password: ");
        if (password == null || password.length() < 10) {
            System.err.println("Password must be at least 10 characters.");
            System.exit(2);
        }
        System.out.println("ADMIN_PASSWORD_HASH='" + new PasswordHashing().encode(password) + "'");
    }

    /**
     * Seals an existing Base32 TOTP secret (stdin) with ADMIN_DATA_KEY from the environment, so the
     * authenticator app enrollment does not change. Prints the new ADMIN_TOTP_SECRET line.
     */
    private static void runSealSecretCli() {
        String key = System.getenv("ADMIN_DATA_KEY");
        if (key == null || key.isBlank()) {
            System.err.println("Set ADMIN_DATA_KEY (64 hex chars, e.g. openssl rand -hex 32) in the environment first.");
            System.exit(2);
        }
        String secret = readSecretFromStdin("TOTP Base32 secret: ");
        if (secret == null || secret.trim().length() < 16 || FieldCipher.isEncrypted(secret.trim())) {
            System.err.println("Expected a plain Base32 TOTP secret (at least 16 characters).");
            System.exit(2);
        }
        String sealed = new FieldCipher(key, null).encrypt(secret.trim(), AdminAuthController.TOTP_CONTEXT);
        System.out.println("ADMIN_TOTP_SECRET=" + sealed);
    }

    private static String readSecretFromStdin(String prompt) {
        Console console = System.console();
        if (console != null) {
            char[] chars = console.readPassword(prompt);
            return chars == null ? null : new String(chars);
        }
        try {
            BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
            String line = in.readLine();
            return line == null ? null : line.strip();
        } catch (IOException e) {
            return null;
        }
    }
}
