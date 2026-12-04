package com.dillygaming.adminauth.security;

import java.util.concurrent.Semaphore;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Password hashing for the dilly-admin-auth owner password.
 *
 * <ul>
 *   <li>New hashes: Argon2id (Bouncy Castle via Spring Security), OWASP minimum profile
 *       m=19 MiB, t=2, p=1, 16-byte salt, 32-byte tag. Sized for a Raspberry Pi shared by
 *       many containers. Stored as the standard PHC string {@code $argon2id$v=19$...} (97 chars).</li>
 *   <li>Existing bcrypt hashes ({@code $2a$/$2b$/$2y$}) still verify. {@link #upgradeEncoding}
 *       returns true for them. The owner hash lives in ADMIN_PASSWORD_HASH (env), which the server
 *       cannot rewrite, so a successful sign-in with a bcrypt hash only logs a reminder to run
 *       {@code --hash-password} and replace it. The old hash keeps working meanwhile.</li>
 * </ul>
 *
 * Hashes are one-way: a quantum computer does not "decrypt" them (Shor does not apply, Grover at
 * most halves the work of guessing), so a memory-hard hash is the right tool, not encryption.
 */
public class PasswordHashing implements PasswordEncoder {

    public static final int SALT_BYTES = 16;
    public static final int HASH_BYTES = 32;
    public static final int PARALLELISM = 1;
    public static final int MEMORY_KIB = 19 * 1024;
    public static final int ITERATIONS = 2;

    private final Argon2PasswordEncoder argon2;
    private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder();
    /** Caps concurrent Argon2 runs (19 MiB each) so a burst of sign-ins cannot exhaust the heap. */
    private final Semaphore slots;

    public PasswordHashing() {
        this(MEMORY_KIB, ITERATIONS, 4);
    }

    /** Smaller memory/iteration values are only for tests. */
    public PasswordHashing(int memoryKib, int iterations, int maxConcurrent) {
        this.argon2 = new Argon2PasswordEncoder(SALT_BYTES, HASH_BYTES, PARALLELISM, memoryKib, iterations);
        this.slots = new Semaphore(Math.max(1, maxConcurrent), true);
    }

    public static boolean isArgon2(String hash) {
        return hash != null && hash.startsWith("$argon2");
    }

    public static boolean isBcrypt(String hash) {
        return hash != null && (hash.startsWith("$2a$") || hash.startsWith("$2b$") || hash.startsWith("$2y$"));
    }

    @Override
    public String encode(CharSequence rawPassword) {
        slots.acquireUninterruptibly();
        try {
            return argon2.encode(rawPassword);
        } finally {
            slots.release();
        }
    }

    @Override
    public boolean matches(CharSequence rawPassword, String encodedPassword) {
        if (rawPassword == null || encodedPassword == null || encodedPassword.isEmpty()) {
            return false;
        }
        if (isArgon2(encodedPassword)) {
            slots.acquireUninterruptibly();
            try {
                return argon2.matches(rawPassword, encodedPassword);
            } finally {
                slots.release();
            }
        }
        if (isBcrypt(encodedPassword)) {
            try {
                return bcrypt.matches(rawPassword, encodedPassword);
            } catch (IllegalArgumentException tooLongForBcrypt) {
                // bcrypt rejects passwords over 72 bytes; such a password cannot match a bcrypt hash.
                return false;
            }
        }
        return false;
    }

    /** True for bcrypt hashes and for Argon2 hashes made with weaker settings than today's. */
    @Override
    public boolean upgradeEncoding(String encodedPassword) {
        if (encodedPassword == null || encodedPassword.isEmpty()) {
            return false;
        }
        if (isArgon2(encodedPassword)) {
            try {
                return !encodedPassword.startsWith("$argon2id$") || argon2.upgradeEncoding(encodedPassword);
            } catch (RuntimeException malformed) {
                return false;
            }
        }
        return isBcrypt(encodedPassword);
    }
}
