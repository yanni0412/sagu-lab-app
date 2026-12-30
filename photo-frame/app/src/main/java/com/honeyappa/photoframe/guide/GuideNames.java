package com.honeyappa.photoframe.guide;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 파일 이름과 종류를 다루는 작은 규칙들. 안드로이드 없이 테스트합니다. */
public final class GuideNames {

    public static final String KIND_GUIDE = "guide";
    public static final String KIND_IMAGE = "image";
    public static final String KIND_VIDEO = "video";

    public static final String GUIDE_SUFFIX = ".guide.zip";

    private static final Pattern SAFE_ENTRY = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,63}");
    private static final Pattern FOLDER_IN_URL = Pattern.compile("/folders/([A-Za-z0-9_-]{10,})");
    private static final Pattern ID_PARAM = Pattern.compile("[?&]id=([A-Za-z0-9_-]{10,})");
    private static final Pattern BARE_ID = Pattern.compile("[A-Za-z0-9_-]{10,}");
    /** 기기가 자동으로 붙인 이름: "Screenshot_20261230-101500_One UI Home" 처럼 뒤에 글자가 붙어도 해당. */
    private static final Pattern AUTO_PREFIX = Pattern.compile(
            "(?i)^(img|vid|pxl|dsc|mvimg|screenshot|screen ?recording|screenrecorder|kakaotalk|스크린샷|화면 ?녹화)[ _-]*[0-9].*");
    private static final Pattern CAMERA_NAME = Pattern.compile(
            "(?i)^(img|vid|pxl|dsc|dscn|mvimg|screenshot|screen[ _-]?recording|screenrecorder|kakaotalk|"
                    + "photo|video|image|movie|record|rec|capture|스크린샷|화면[ _]?녹화)?[ _-]*[0-9][0-9 _.-]*$");

    private GuideNames() {
    }

    /**
     * 드라이브 파일 종류. 액자가 보여 줄 수 없는 파일이면 null.
     *
     * @param sdkInt 태블릿의 안드로이드 버전(API). HEIC 사진은 28 이상에서만 받습니다.
     */
    public static String kindOf(String name, String mimeType, int sdkInt) {
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        String m = mimeType == null ? "" : mimeType.toLowerCase(Locale.ROOT);
        if (m.startsWith("application/vnd.google-apps")) return null; // 문서·폴더·바로가기
        // 휴대폰이 저장하면서 "안내.guide (1).zip" 처럼 이름을 바꿀 수 있어 .zip 이면 모두 안내 후보로 봅니다.
        // (안에 guide.json 이 없으면 받은 뒤 걸러집니다.)
        if (n.endsWith(".zip") || m.equals("application/zip") || m.equals("application/x-zip-compressed")) {
            return KIND_GUIDE;
        }
        if (m.startsWith("image/")) {
            if (m.contains("svg")) return null;
            if ((m.contains("heic") || m.contains("heif")) && sdkInt < 28) return null;
            return KIND_IMAGE;
        }
        if (m.startsWith("video/")) return KIND_VIDEO;
        return null;
    }

    /** 압축 파일 안의 이름이 폴더 밖으로 빠져나가지 못하는 단순한 이름인지(zip slip 방지). */
    public static boolean isSafeEntryName(String name) {
        return name != null && SAFE_ENTRY.matcher(name).matches() && !name.contains("..");
    }

    /**
     * 드라이브 폴더 주소에서 폴더 ID 를 꺼냅니다. 주소가 아닌 ID 만 넣어도 됩니다.
     * 예) https://drive.google.com/drive/folders/1AbC...xyz?usp=sharing
     */
    public static String folderIdFrom(String linkOrId) {
        if (linkOrId == null) return null;
        String s = linkOrId.trim();
        if (s.isEmpty()) return null;
        Matcher m = FOLDER_IN_URL.matcher(s);
        if (m.find()) return m.group(1);
        m = ID_PARAM.matcher(s);
        if (m.find()) return m.group(1);
        if (BARE_ID.matcher(s).matches()) return s;
        return null;
    }

    /**
     * 사진·영상 파일 이름을 안내 문장으로 씁니다. "빨간_버튼_누르세요.jpg" → "빨간 버튼 누르세요".
     * 카메라가 자동으로 붙인 이름(IMG_1234, 20261230_101500 …)이면 빈 문자열.
     */
    public static String captionFromFileName(String fileName) {
        if (fileName == null) return "";
        String s = fileName.trim();
        int slash = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
        if (slash >= 0) s = s.substring(slash + 1);
        int dot = s.lastIndexOf('.');
        if (dot > 0) s = s.substring(0, dot);
        s = s.replaceAll("\\s*\\(\\d+\\)$", "");                 // "이름 (1)" → "이름"(복사본 번호)
        if (s.toLowerCase(Locale.ROOT).endsWith(".guide")) s = s.substring(0, s.length() - 6);
        s = s.replaceAll("\\s*\\(\\d+\\)$", "");                 // "이름 (1).guide" 처럼 앞에 붙은 경우
        s = s.replace('_', ' ').replaceAll("\\s+", " ").trim();
        if (s.isEmpty() || CAMERA_NAME.matcher(s).matches() || AUTO_PREFIX.matcher(s).matches()) return "";
        return s;
    }

    /** 드라이브에서 받은 사진·영상을 저장할 때 쓸 안전한 파일 이름. 확장자만 살립니다. */
    public static String localMediaName(String kind, String originalName) {
        String ext = "";
        if (originalName != null) {
            int dot = originalName.lastIndexOf('.');
            if (dot >= 0 && dot < originalName.length() - 1) {
                String e = originalName.substring(dot + 1).toLowerCase(Locale.ROOT);
                if (e.matches("[a-z0-9]{1,5}")) ext = "." + e;
            }
        }
        return (KIND_VIDEO.equals(kind) ? "video" : "image") + ext;
    }
}
