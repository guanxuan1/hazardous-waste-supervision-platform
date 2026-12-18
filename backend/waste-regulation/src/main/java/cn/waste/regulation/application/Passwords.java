package cn.waste.regulation.application;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

final class Passwords {
    private static final int ROUNDS = 600_000;
    private static final SecureRandom RANDOM = new SecureRandom();

    private Passwords() {}

    static String encode(String password) {
        var salt = new byte[16];
        RANDOM.nextBytes(salt);
        var encoder = Base64.getEncoder();
        return "pbkdf2-sha256$" + ROUNDS + "$" + encoder.encodeToString(salt)
                + "$" + encoder.encodeToString(derive(password, salt, ROUNDS));
    }

    static boolean verify(String password, String stored) {
        String[] parts = stored.split("\\$", -1);
        if (parts.length != 4 || !"pbkdf2-sha256".equals(parts[0])) return false;
        try {
            var decoder = Base64.getDecoder();
            int rounds = Integer.parseInt(parts[1]);
            if (rounds < 1 || rounds > 2_000_000) return false;
            var candidate = derive(password, decoder.decode(parts[2]), rounds);
            return MessageDigest.isEqual(candidate, decoder.decode(parts[3]));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    static boolean same(String value, String expected) {
        return expected != null && !expected.isBlank() &&
                MessageDigest.isEqual(value.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] derive(String password, byte[] salt, int rounds) {
        var spec = new PBEKeySpec(password.toCharArray(), salt, rounds, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("本机密码校验不可用", e);
        } finally {
            spec.clearPassword();
        }
    }
}
