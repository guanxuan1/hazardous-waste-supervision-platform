package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Evidence;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;

import static cn.waste.regulation.domain.Values.*;

/** Offline triage only. Never use a screening result as a finding of forgery. */
public final class MaterialScreening {
    private MaterialScreening() {}
    public static final String MODEL="本机规则筛查 v1";
    private static final Pattern AI=Pattern.compile("trainedalgorithmicmedia|generativefill|stable diffusion|comfyui|midjourney|dall-e|aigc|ai.generated|syntheticmedia", Pattern.CASE_INSENSITIVE);
    private static final Pattern EDIT=Pattern.compile("photoshop|pixelmator|gimp|adobe illustration|c2pa.edited|image.edit|/Subtype\\s*/(?:FreeText|Redact|Stamp)", Pattern.CASE_INSENSITIVE);
    private static final Pattern PAGES=Pattern.compile("/Type\\s*/Page\\b");
    private static final Pattern RECT=Pattern.compile("/Rect\\s*\\[([\\d.\\s-]{1,96})]");

    public static Map<String,Object> inspect(Evidence file, String at) {
        var result=map("model", MODEL, "time", at, "page",1, "region","整页", "status","未发现明显痕迹",
                "reason","未发现已知生成、编辑标记，不证明原件真实。外部检测待接入。");
        String raw=new String(file.content(), StandardCharsets.ISO_8859_1);
        if (file.mime().equals("application/pdf")) {
            int pages=0;
            var page=PAGES.matcher(raw);
            while (page.find()) pages++;
            result.put("pages",pages);
            if (pages==0 || !raw.contains("%%EOF") || raw.contains("/Encrypt") || raw.contains("/ObjStm"))
                flag(result,"无法判定","页面结构不完整、加密或压缩，须对照原件逐页核实");
            else if (raw.contains("/FlateDecode") || raw.contains("/DCTDecode"))
                flag(result,"无法判定","包含压缩内容，已检查文档标记。内嵌扫描页须人工核实");
            // Mark each page of a multi-page document explicitly; annotation coordinates are PDF points.
            if (pages>0) {
                var checks=new ArrayList<Map<String,Object>>();
                page.reset();
                for (int n=1;page.find() && n<=512;n++) {
                    int end=raw.indexOf("endobj",page.end());
                    String object=raw.substring(page.start(),end<0?Math.min(raw.length(),page.end()+256):Math.min(end,page.end()+8192));
                    var area=RECT.matcher(object);
                    checks.add(map("page",n,"region",area.find()?"PDF 坐标 "+area.group(1).strip():"整页",
                            "status",AI.matcher(object).find()?"疑似生成":EDIT.matcher(object).find()?"疑似修图":"未发现页面编辑标记"));
                }
                result.put("pageChecks",checks);
                if(pages>512) flag(result,"无法判定","超出本机逐页筛查范围");
            }
        } else {
            try { inspectImage(file.content(),result); }
            catch (IOException | RuntimeException ignored) {flag(result,"检测失败","图片不可解码，请核对原件");}
        }
        if (AI.matcher(raw).find()) flag(result,"疑似生成","原件中有生成工具或合成来源标记，须核实签发信息");
        else if (EDIT.matcher(raw).find()) {
            flag(result,"疑似修图","含编辑工具、覆盖或批注标记，请核实证号、日期及签章");
            var region=RECT.matcher(raw);
            if (region.find()) result.put("region","PDF 坐标 "+region.group(1).strip());
        }
        return result;
    }

    private static void flag(Map<String,Object> result,String status,String reason) {
        result.put("status",status);
        result.put("reason",reason);
    }

    private static void inspectImage(byte[] bytes, Map<String,Object> result) throws IOException {
        try (var stream=new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers=ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw new IOException("format");
            var reader=readers.next();
            try {
                reader.setInput(stream,true,true);
                int w=reader.getWidth(0),h=reader.getHeight(0);
                result.put("size",w+" × "+h);
                if ((long) w*h>10_000_000 || Math.min(w,h)<16) {
                    flag(result,"无法判定","图片尺寸超出本机判读范围");
                    return;
                }
                BufferedImage im=reader.read(0);
                int low=255,high=0;
                for(int y=0;y<h;y+=2) for(int x=0;x<w;x+=2) {
                    int rgb=im.getRGB(x,y);
                    int grey=(((rgb>>16)&255)+((rgb>>8)&255)+(rgb&255))/3;
                    low=Math.min(low,grey);
                    high=Math.max(high,grey);
                }
                if (high-low<16) flag(result,"无法判定","对比度不足，须核实原件清晰度");
            } finally { reader.dispose(); }
        }
    }

    // Compare aligned replacement scans at the same resolution. Never compare unrelated originals.
    public static String changedRegion(byte[] before,byte[] after) {
        try (var a=new MemoryCacheImageInputStream(new ByteArrayInputStream(before));
             var b=new MemoryCacheImageInputStream(new ByteArrayInputStream(after))) {
            var aa=ImageIO.getImageReaders(a);
            var bb=ImageIO.getImageReaders(b);
            if(!aa.hasNext()||!bb.hasNext()) return "";
            var ar=aa.next(); var br=bb.next();
            try {
                ar.setInput(a,true,true); br.setInput(b,true,true);
                int w=ar.getWidth(0),h=ar.getHeight(0);
                if(w!=br.getWidth(0)||h!=br.getHeight(0)||(long)w*h>8_000_000) return "";
                var old=ar.read(0); var replaced=br.read(0);
                int left=w,top=h,right=-1,bottom=-1;
                for(int y=0;y<h;y++) for(int x=0;x<w;x++) {
                    int p=old.getRGB(x,y),q=replaced.getRGB(x,y);
                    if(Math.abs((p&255)-(q&255))+Math.abs(((p>>8)&255)-((q>>8)&255))+Math.abs(((p>>16)&255)-((q>>16)&255))<120) continue;
                    left=Math.min(left,x); top=Math.min(top,y); right=Math.max(right,x); bottom=Math.max(bottom,y);
                }
                return right>=0 && (long)(right-left+1)*(bottom-top+1)<(long)w*h/3
                        ? "左上 ("+left+", "+top+") 至右下 ("+right+", "+bottom+") 像素" : "";
            } finally { ar.dispose();br.dispose(); }
        } catch(IOException | RuntimeException ignored) { return ""; }
    }
}
