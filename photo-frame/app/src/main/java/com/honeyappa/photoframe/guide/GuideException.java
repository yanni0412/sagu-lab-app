package com.honeyappa.photoframe.guide;

/** 안내를 받거나 읽다가 생긴 문제. 메시지는 화면에 그대로 보여 줄 한국어 문장입니다. */
public class GuideException extends Exception {

    /** true 면 파일 자체가 잘못된 것(다시 받아도 같음), false 면 인터넷·설정 문제(나중에 다시 시도). */
    public final boolean permanent;

    public GuideException(String message) {
        this(message, true);
    }

    public GuideException(String message, boolean permanent) {
        super(message);
        this.permanent = permanent;
    }

    public GuideException(String message, Throwable cause) {
        super(message, cause);
        this.permanent = true;
    }

    public GuideException(String message, Throwable cause, boolean permanent) {
        super(message, cause);
        this.permanent = permanent;
    }
}
