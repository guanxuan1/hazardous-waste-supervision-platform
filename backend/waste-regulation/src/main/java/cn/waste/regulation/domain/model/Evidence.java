package cn.waste.regulation.domain.model;

import static cn.waste.regulation.domain.Values.*;
import cn.waste.regulation.domain.RuleViolation;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

public record Evidence(String id, String batch, String name, String mime, String hash, byte[] content) {
    private static final int MAX = 1024 * 1024;
    private static final byte[] PNG = {-119, 80, 78, 71, 13, 10, 26, 10};
    private static final byte[] PDF = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] JPEG = {-1, -40, -1};

    public static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static Evidence from(String batch, Map<String,Object> fields) {
        String name = mandatory(fields.get("name"), "文件名");
        require(name.length() <= 150 && !name.matches("(?s).*[\\\\/:*?\"<>|\\x00-\\x1F].*"), "文件名不符合要求");
        String ext = name.toLowerCase(Locale.ROOT);
        Object fieldsUrl = fields.get("dataURL");
        require(fieldsUrl instanceof String, "请选择凭证文件");
        String[] parts = ((String) fieldsUrl).split(",", 2);
        require(parts.length == 2 && parts[1].length() <= 1398104, "请上传不大于 1 MiB 的文件", 413);
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(parts[1]);
        } catch (IllegalArgumentException e) {
            throw new RuleViolation(400, "凭证数据不完整");
        }
        require(bytes.length > 0 && bytes.length <= MAX, "请上传非空且不大于 1 MiB 的文件", 413);
        boolean valid = switch (parts[0]) {
            case "data:application/pdf;base64" -> ext.endsWith(".pdf") && starts(bytes, PDF);
            case "data:image/jpeg;base64" -> (ext.endsWith(".jpg") || ext.endsWith(".jpeg")) && starts(bytes, JPEG);
            case "data:image/png;base64" -> ext.endsWith(".png") && starts(bytes, PNG);
            default -> false;
        };
        require(valid, "请上传扩展名与内容一致的 PNG、JPEG 或 PDF 文件");
        String type = parts[0].substring(5, parts[0].indexOf(';'));
        return new Evidence(UUID.randomUUID().toString().replace("-", ""), batch, name, type, sha256(bytes), bytes);
    }

    private static boolean starts(byte[] value, byte[] magic) {
        return value.length >= magic.length && Arrays.equals(magic, Arrays.copyOf(value, magic.length));
    }

    public void verify() {
        require(hash.equals(sha256(content)), "凭证摘要不一致，无法下载", 409);
    }
}
