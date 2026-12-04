package com.dillygaming.auth.security;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.stereotype.Component;

/**
 * Stores {@code dilly_users.email} encrypted with AES-256-GCM when DILLY_DATA_KEY is set.
 * Old plaintext rows are still read and get encrypted the next time the row is saved
 * (every sign-in saves the account, so active users migrate on their own).
 */
@Component
@Converter
public class EncryptedEmailConverter implements AttributeConverter<String, String> {

    static final String CONTEXT = "dilly_users.email";

    private final FieldCipher cipher;

    public EncryptedEmailConverter(FieldCipher cipher) {
        this.cipher = cipher;
    }

    @Override
    public String convertToDatabaseColumn(String attribute) {
        return cipher.encrypt(attribute, CONTEXT);
    }

    @Override
    public String convertToEntityAttribute(String dbData) {
        return cipher.decrypt(dbData, CONTEXT);
    }
}
