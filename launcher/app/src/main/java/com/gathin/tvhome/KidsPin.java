package com.gathin.tvhome;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * The grown-ups' four digits for Kids' time. Only their salted hash is kept, and guessing is slow: after five wrong ones
 * the TV waits a minute, then twice as long each time, up to a quarter of an hour. One that somebody forgot goes a day later.
 */
final class KidsPin {

    enum Answer { RIGHT, WRONG, WAIT }

    static final int TRIES = 5;
    static final long FORGET_MS = 24 * 60 * 60_000L;
    private static final long WAIT_MS = 60_000L, WAIT_MOST_MS = 15 * 60_000L;

    /** "salt:hash", or "" for no PIN. */
    private String kept;
    private int wrong;
    private long waitUntil;
    /** What a forgotten PIN had left when it was counted last, and when that was; -1: nobody forgot it. */
    private long goesIn = -1L, countedAt;
    /** The time of day it goes at, 0 while the TV does not know the time: after a restart it tells how long the TV was off. */
    private long goesAt;
    private boolean wasOff;

    KidsPin(String kept) {
        this.kept = kept == null ? "" : kept;
    }

    /** After a restart; {@code goesIn} and {@code goesAt} are those of a PIN that somebody forgot, else -1 and 0. */
    KidsPin(String kept, long goesIn, long goesAt, long now) {
        this(kept);
        this.goesIn = goesIn;
        this.goesAt = goesAt;
        countedAt = now;
        wasOff = true;
    }

    boolean set() {
        return !kept.isEmpty();
    }

    String kept() {
        return kept;
    }

    static boolean valid(String pin) {
        return pin != null && pin.matches("[0-9]{4}");
    }

    void change(String pin, String salt) {
        kept = salt + ":" + hash(salt, pin);
        wrong = 0;
        waitUntil = 0L;
        goesIn = -1L;
    }

    void clear() {
        kept = "";
        wrong = 0;
        waitUntil = 0L;
        goesIn = -1L;
    }

    /** Somebody forgot it: it goes a day later. */
    void forget(long now) {
        if (goesIn >= 0L) return;
        goesIn = FORGET_MS;
        countedAt = now;
        goesAt = 0L;
        wasOff = false;
    }

    /**
     * How long a forgotten PIN still stays; 0 when it goes now, -1 when nobody forgot it. The hours the TV runs are counted by
     * {@code now}, a clock that only goes forward: the time of day can be wrong, and then be put right by any number of hours.
     * How long the TV was off only the time of day can tell ({@code clock}, in ms; 0 while the TV does not know it).
     */
    long goesIn(long now, long clock) {
        if (goesIn < 0L) return -1L;
        goesIn = Math.max(0L, goesIn - Math.max(0L, now - countedAt));
        countedAt = now;
        if (clock > 0L) {
            if (wasOff && goesAt > 0L) goesIn = Math.min(goesIn, Math.max(0L, goesAt - clock));
            wasOff = false;
            goesAt = clock + goesIn;
        }
        return goesIn;
    }

    long goesAt() {
        return goesAt;
    }

    /** {@code now}: a clock that only goes forward. */
    Answer check(String pin, long now) {
        if (now < waitUntil) return Answer.WAIT;
        int colon = kept.indexOf(':');
        boolean right = colon > 0 && valid(pin)
                && MessageDigest.isEqual(hash(kept.substring(0, colon), pin).getBytes(StandardCharsets.US_ASCII),
                        kept.substring(colon + 1).getBytes(StandardCharsets.US_ASCII));
        if (right) {
            wrong = 0;
            // Whoever knows it has not forgotten it.
            goesIn = -1L;
            return Answer.RIGHT;
        }
        if (++wrong >= TRIES) {
            waitUntil = now + Math.min(WAIT_MOST_MS, WAIT_MS << Math.min(8, wrong - TRIES));
            return Answer.WAIT;
        }
        return Answer.WRONG;
    }

    int waitSeconds(long now) {
        return now >= waitUntil ? 0 : (int) ((waitUntil - now + 999L) / 1000L);
    }

    private static String hash(String salt, String pin) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            byte[] sum = (salt + ":" + pin).getBytes(StandardCharsets.UTF_8);
            // Four digits are few: many rounds make a stolen file slow to try out.
            for (int i = 0; i < 20_000; i++) sum = sha.digest(sum);
            StringBuilder hex = new StringBuilder();
            for (byte b : sum) hex.append(Character.forDigit(b >> 4 & 15, 16)).append(Character.forDigit(b & 15, 16));
            return hex.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
