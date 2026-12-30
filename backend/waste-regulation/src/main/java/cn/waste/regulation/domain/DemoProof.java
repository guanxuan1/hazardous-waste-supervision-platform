package cn.waste.regulation.domain;

import java.awt.Color;
import java.awt.Font;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.Map;
import javax.imageio.ImageIO;

import static cn.waste.regulation.domain.Values.*;

/** Intentionally a conspicuous test card, never an imitation of a photograph or official receipt. */
final class DemoProof {
    private DemoProof() {}

    static void attach(Change c, Map<String,Object> b, String purpose) {
        boolean field = "现场影像".equals(purpose);
        String ref = text(b.get(field ? "task" : "receipt"));
        var card = new BufferedImage(820, 320, BufferedImage.TYPE_INT_RGB);
        var g = card.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(new Color(15, 47, 59));
            g.fillRect(0, 0, 820, 320);
            g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 32));
            g.setColor(new Color(255, 201, 109));
            g.drawString("SIMULATION ONLY   /   东莞测试版", 38, 60);
            g.setColor(Color.WHITE);
            g.drawString(purpose + " · 模拟占位图", 38, 118);
            g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 22));
            g.drawString(c.id + "    /    " + c.now, 38, 179);
            g.drawString(ref, 38, 219);
            g.drawString("非现场照片，非有效凭证。仅供本机流程演练。", 38, 281);
        } finally {
            g.dispose();
        }
        try (var out = new ByteArrayOutputStream()) {
            ImageIO.write(card, "png", out);
            c.batchStep(c.id, "upload", map("purpose", purpose, "name", "SIM-" + c.id + "-" + purpose + ".png",
                    "dataURL", "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray()),
                    "note", "东莞测试版模拟占位图 · 非真实凭证"), true);
        } catch (IOException ex) {
            throw new RuleViolation(500, "模拟图片生成失败，请重试或手工上传");
        }
    }
}
