package com.dillygaming.auth.config;

import com.dillygaming.auth.security.FieldCipher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Data-at-rest key for AES-256-GCM field encryption (DILLY_DATA_KEY / DILLY_DATA_KEY_PREVIOUS). */
@Configuration
public class DataProtectionConfig {

    private static final Logger log = LoggerFactory.getLogger(DataProtectionConfig.class);

    @Bean
    public FieldCipher fieldCipher(
        @Value("${dilly.auth.data-key:}") String dataKey,
        @Value("${dilly.auth.data-key-previous:}") String previousKey
    ) {
        FieldCipher cipher = new FieldCipher(dataKey, previousKey);
        if (!cipher.enabled()) {
            log.warn("DILLY_DATA_KEY is not set: account e-mail addresses are stored without encryption. "
                + "Generate a key with deploy/scripts/gen-env.sh or `openssl rand -hex 32`.");
        }
        return cipher;
    }
}
