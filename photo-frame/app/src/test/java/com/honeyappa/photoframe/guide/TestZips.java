package com.honeyappa.photoframe.guide;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.Charset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 테스트용 zip 만들기. */
final class TestZips {

    static final Charset UTF8 = Charset.forName("UTF-8");

    static final String SIMPLE_MANIFEST = "{\"format\":\"photoframe-guide\",\"version\":1,\"title\":\"TV 켜기\","
            + "\"steps\":[{\"image\":\"step1.jpg\",\"text\":\"빨간 버튼\",\"marks\":[{\"x\":0.5,\"y\":0.5,\"r\":0.1}]}]}";

    private TestZips() {
    }

    static Map<String, byte[]> entries(Object... nameAndContent) {
        Map<String, byte[]> m = new LinkedHashMap<>();
        for (int i = 0; i < nameAndContent.length; i += 2) {
            Object c = nameAndContent[i + 1];
            m.put((String) nameAndContent[i], c instanceof String ? ((String) c).getBytes(UTF8) : (byte[]) c);
        }
        return m;
    }

    static byte[] zip(Map<String, byte[]> entries) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        ZipOutputStream z = new ZipOutputStream(bos);
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            z.putNextEntry(new ZipEntry(e.getKey()));
            z.write(e.getValue());
            z.closeEntry();
        }
        z.close();
        return bos.toByteArray();
    }

    static byte[] simpleGuide() throws IOException {
        return zip(entries("guide.json", SIMPLE_MANIFEST, "step1.jpg", new byte[]{1, 2, 3}));
    }
}
