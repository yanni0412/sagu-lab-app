package com.honeyappa.photoframe.guide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Test;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

public class GuideManifestTest {

    private static final Set<String> FILES = new HashSet<>(Arrays.asList("step1.jpg", "step1.webm", "step2.jpg"));

    @Test
    public void parsesStepsMarksAndAudio() throws Exception {
        String json = "{\"format\":\"photoframe-guide\",\"version\":1,\"title\":\"TV 외부입력 바꾸기\","
                + "\"steps\":[{\"image\":\"step1.jpg\",\"text\":\"빨간 버튼을 누르세요\","
                + "\"marks\":[{\"x\":0.52,\"y\":0.31,\"r\":0.08}],\"audio\":\"step1.webm\",\"seconds\":9},"
                + "{\"image\":\"step2.jpg\",\"text\":\"\",\"marks\":[]},"
                + "{\"text\":\"잘하셨어요!\"}]}";
        GuideManifest m = GuideManifest.parse(json, FILES);
        assertEquals("TV 외부입력 바꾸기", m.title);
        assertTrue(m.speak);
        assertEquals(3, m.steps.size());
        GuideManifest.Step s = m.steps.get(0);
        assertEquals("step1.jpg", s.image);
        assertEquals("step1.webm", s.audio);
        assertEquals(9, s.seconds);
        assertEquals(1, s.marks.size());
        assertEquals(0.52f, s.marks.get(0).x, 1e-6);
        assertEquals(0.31f, s.marks.get(0).y, 1e-6);
        assertEquals(0.08f, s.marks.get(0).r, 1e-6);
        assertNull(m.steps.get(2).image);
        assertEquals("잘하셨어요!", m.steps.get(2).text);
    }

    @Test
    public void clampsOutOfRangeValues() throws Exception {
        String json = "{\"steps\":[{\"image\":\"step1.jpg\",\"text\":\"a\",\"seconds\":99999,"
                + "\"marks\":[{\"x\":-3,\"y\":7,\"r\":9},{\"x\":\"oops\"}]}]}";
        GuideManifest.Step s = GuideManifest.parse(json, FILES).steps.get(0);
        assertEquals(600, s.seconds);
        assertEquals(0f, s.marks.get(0).x, 0);
        assertEquals(1f, s.marks.get(0).y, 0);
        assertEquals(0.5f, s.marks.get(0).r, 0);
        assertEquals("숫자가 아니면 가운데", 0.5f, s.marks.get(1).x, 0);
    }

    @Test
    public void readsLabelsAndColors() throws Exception {
        String json = "{\"steps\":[{\"image\":\"step1.jpg\",\"text\":\"a\",\"marks\":["
                + "{\"x\":0.4,\"y\":0.5,\"r\":0.05,\"label\":\" 음량\\n올리기 \",\"color\":\"#64b5f6\"},"
                + "{\"x\":0.6,\"y\":0.5,\"label\":\"아주아주아주아주아주아주아주아주 긴 이름\",\"color\":\"blue\"},"
                + "{\"x\":0.7,\"y\":0.5}]}]}";
        GuideManifest.Step s = GuideManifest.parse(json, FILES).steps.get(0);
        GuideManifest.Mark a = s.marks.get(0);
        assertEquals("줄바꿈은 한 칸 띄우기로", "음량 올리기", a.label);
        assertEquals(0xFF64B5F6, a.color);
        GuideManifest.Mark b = s.marks.get(1);
        assertEquals(GuideManifest.MAX_LABEL, b.label.length());
        assertEquals("형식이 틀린 색은 팔레트 색으로", 0, b.color);
        assertEquals(MarkColors.PALETTE[1], MarkColors.colorFor(b, 1));
        GuideManifest.Mark c = s.marks.get(2);
        assertEquals("", c.label);
        assertEquals(MarkColors.PALETTE[2], MarkColors.colorFor(c, 2));
        assertEquals("#64B5F6", MarkColors.toHex(a.color));
        assertTrue("from 이 없으면 자동", Float.isNaN(a.fromDeg));
    }

    @Test
    public void readsChosenArrowDirection() throws Exception {
        String json = "{\"steps\":[{\"image\":\"step1.jpg\",\"text\":\"a\",\"marks\":["
                + "{\"x\":0.4,\"y\":0.5,\"from\":225},{\"x\":0.5,\"y\":0.5,\"from\":-90},"
                + "{\"x\":0.6,\"y\":0.5,\"from\":\"left\"},{\"x\":0.7,\"y\":0.5,\"from\":null}]}]}";
        GuideManifest.Step s = GuideManifest.parse(json, FILES).steps.get(0);
        assertEquals(225f, s.marks.get(0).fromDeg, 1e-4);
        assertEquals(270f, s.marks.get(1).fromDeg, 1e-4);
        assertTrue(Float.isNaN(s.marks.get(2).fromDeg));
        assertTrue(Float.isNaN(s.marks.get(3).fromDeg));
    }

    @Test
    public void rejectsMissingOrUnsafeFiles() {
        expectFail("{\"steps\":[{\"image\":\"nope.jpg\",\"text\":\"a\"}]}");
        expectFail("{\"steps\":[{\"image\":\"../step1.jpg\",\"text\":\"a\"}]}");
        expectFail("{\"steps\":[{\"image\":\"step1.jpg\",\"audio\":\"missing.webm\",\"text\":\"a\"}]}");
    }

    @Test
    public void rejectsWrongFormatEmptyOrBrokenJson() {
        expectFail("{\"format\":\"something-else\",\"steps\":[{\"text\":\"a\"}]}");
        expectFail("{\"version\":2,\"steps\":[{\"text\":\"a\"}]}");
        expectFail("{\"steps\":[]}");
        expectFail("{\"steps\":[{\"text\":\"   \"}]}");
        expectFail("not json");
    }

    @Test
    public void capsStepCount() throws Exception {
        StringBuilder sb = new StringBuilder("{\"steps\":[");
        for (int i = 0; i < 80; i++) sb.append(i == 0 ? "" : ",").append("{\"text\":\"").append(i).append("\"}");
        sb.append("]}");
        assertEquals(GuideManifest.MAX_STEPS, GuideManifest.parse(sb.toString(), FILES).steps.size());
    }

    @Test
    public void dwellTimeGrowsWithTextButStaysReasonable() throws Exception {
        GuideManifest m = GuideManifest.parse("{\"steps\":[{\"text\":\"짧게\"},{\"text\":\""
                + new String(new char[200]).replace('\0', '가') + "\"},{\"text\":\"a\",\"seconds\":12}]}", FILES);
        assertEquals(6000L, GuideManifest.dwellMillis(m.steps.get(0)));
        assertEquals(30000L, GuideManifest.dwellMillis(m.steps.get(1)));
        assertEquals(12000L, GuideManifest.dwellMillis(m.steps.get(2)));
    }

    @Test
    public void singleImageGuide() {
        GuideManifest m = GuideManifest.single("사진 안내", "image.jpg", null);
        assertEquals(1, m.steps.size());
        assertEquals("image.jpg", m.steps.get(0).image);
        assertEquals("", m.steps.get(0).text);
        assertFalse(m.steps.get(0).marks.size() > 0);
    }

    private static void expectFail(String json) {
        try {
            GuideManifest.parse(json, FILES);
            fail("should reject: " + json);
        } catch (GuideException expected) {
            assertTrue(expected.permanent);
        }
    }
}
