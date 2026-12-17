package kr.happiness.discovery.crypto;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.stereotype.Component;

/** 예약자 이름·연락처를 DB에 암호문으로만 저장한다. Hibernate가 Spring 빈으로 만들어 FieldCipher를 주입받는다. */
@Component
@Converter
public class EncryptedClientField implements AttributeConverter<String, String> {
    static final String AAD = "bookings.client";
    private final FieldCipher cipher;

    public EncryptedClientField(FieldCipher cipher) {
        this.cipher = cipher;
    }

    @Override
    public String convertToDatabaseColumn(String attribute) {
        return cipher.encrypt(attribute, AAD);
    }

    @Override
    public String convertToEntityAttribute(String dbData) {
        return cipher.decrypt(dbData, AAD);
    }
}
