package com.gathin.tvhome;

import java.util.Collection;
import java.util.Collections;
import java.util.Set;
import java.util.TreeSet;

/**
 * Kids' time, as sums (phone/SPEC.md, "Kids' time"): what a grown-up chose on the phone, how much of today is watched, and
 * whether the TV may go on. Three things can end the watching: a time that was started ("30 minutes, then it stops"), a
 * measure for every day, and the night. Minutes given on top come after all of them. No Android here: KidsGuard keeps the
 * clock, the store and the screen.
 */
final class KidsRules {

    enum Why { NONE, SESSION, DAILY, NIGHT }

    static final int DAY_MOST = 12 * 60, GIVEN_MOST = 6 * 60;
    /** A day of TV begins at four in the morning: a film that ends after midnight is still last night's. */
    static final int DAY_BEGINS = 4 * 60;
    private static final long MINUTE = 60_000L, OFF_AFTER_MS = 10 * MINUTE;

    boolean dailyOn, nightOn;
    int dailyMinutes = 120;
    /** Minutes of the day. */
    int nightFrom = 21 * 60, nightTo = 7 * 60;
    /** Apps that ask for the PIN, whatever the time. */
    private final Set<String> locked = new TreeSet<>();

    /** The day these belong to, and what was watched on it. */
    String day = "";
    long usedMs;
    /** Left of a time that was started; 0 when it is over, -1 when there is none. */
    long sessionMs = -1L;
    /** Minutes given on top: used once everything else is used up. */
    long givenMs;
    /** No limits for the rest of this day. */
    boolean free;

    /** There is something to keep an eye on. */
    boolean active() {
        return dailyOn || nightOn || sessionMs >= 0L || !locked.isEmpty();
    }

    /** There is a clock to keep. */
    boolean timed() {
        return !free && (dailyOn || nightOn || sessionMs >= 0L);
    }

    Set<String> locked() {
        return Collections.unmodifiableSet(locked);
    }

    void lock(Collection<String> packages) {
        locked.clear();
        locked.addAll(packages);
    }

    /** A new day: what was watched, given and opened for the old one is over, and so is a time that had ended. */
    void on(String today) {
        if (today.equals(day)) return;
        day = today;
        usedMs = 0L;
        givenMs = 0L;
        free = false;
        if (sessionMs == 0L) sessionMs = -1L;
    }

    /** This day is over already, so the clock is wrong: after a power cut the TV starts at the day its firmware was made. */
    boolean behind(String today) {
        return !day.isEmpty() && Long.parseLong(today) < Long.parseLong(day);
    }

    /**
     * Somebody watches: an app is in front. Orbit itself never counts; the maker's own Home, and an app that the helper did not
     * see come up because it has just started again, count while they make a sound.
     */
    static boolean watching(String front, String own, String makersHome, boolean sounding) {
        if (front.equals(own)) return false;
        return sounding || !front.isEmpty() && !front.equals(makersHome);
    }

    /**
     * Nobody has touched the lock for so long that the TV goes off by itself: since the last key, and since the TV was off, or it
     * would go off again at once whenever somebody switches it on. All of them on a clock that only goes forward.
     */
    static boolean leftAlone(long now, long keyAt, long offAt) {
        return now - Math.max(keyAt, offAt) > OFF_AFTER_MS;
    }

    /** Somebody watched this long, up to this minute of the day. */
    void watched(long ms, int minute) {
        if (ms <= 0L) return;
        boolean onTop = !free && ending(minute) != Why.NONE;
        usedMs += ms;
        if (onTop) givenMs = Math.max(0L, givenMs - ms);
        else if (sessionMs > 0L) sessionMs = Math.max(0L, sessionMs - ms);
    }

    /** Why the TV stops now; NONE while it may go on. */
    Why over(int minute) {
        return free || givenMs > 0L ? Why.NONE : ending(minute);
    }

    private Why ending(int minute) {
        if (sessionMs == 0L) return Why.SESSION;
        if (nightOn && inNight(minute)) return Why.NIGHT;
        if (dailyOn && usedMs >= dailyMinutes * MINUTE) return Why.DAILY;
        return Why.NONE;
    }

    /** How long the TV still goes on; -1 when nothing ends it. */
    long leftMs(int minute) {
        if (free) return -1L;
        long left = Long.MAX_VALUE;
        if (sessionMs >= 0L) left = Math.min(left, sessionMs);
        if (dailyOn) left = Math.min(left, Math.max(0L, dailyMinutes * MINUTE - usedMs));
        if (nightOn) left = Math.min(left, inNight(minute) ? 0L : Math.floorMod(nightFrom - minute, 24 * 60) * MINUTE);
        return left == Long.MAX_VALUE ? -1L : left + givenMs;
    }

    boolean inNight(int minute) {
        if (nightFrom == nightTo) return false;
        return nightFrom < nightTo ? minute >= nightFrom && minute < nightTo : minute >= nightFrom || minute < nightTo;
    }

    /** "30 minutes, then it stops", from now. */
    void start(int minutes) {
        sessionMs = within(minutes, 1, DAY_MOST) * MINUTE;
        givenMs = 0L;
        free = false;
    }

    void more(int minutes) {
        givenMs = Math.min(GIVEN_MOST * MINUTE, givenMs + within(minutes, 1, GIVEN_MOST) * MINUTE);
    }

    /** The TV stops at once. */
    void stop() {
        sessionMs = 0L;
        givenMs = 0L;
        free = false;
    }

    /** No limit until the day is over. */
    void free() {
        free = true;
        sessionMs = -1L;
        givenMs = 0L;
    }

    static int within(int value, int least, int most) {
        return Math.max(least, Math.min(most, value));
    }

    /** The day this minute belongs to: before four it is still yesterday's ({@code dayNumber} counts calendar days). */
    static String dayOf(long dayNumber, int minute) {
        return String.valueOf(minute < DAY_BEGINS ? dayNumber - 1 : dayNumber);
    }

    /** "21:00" -> 1260; -1 when it is no time of day. */
    static int minuteOf(String clock) {
        if (clock == null || !clock.matches("\\d{1,2}:\\d{2}")) return -1;
        int colon = clock.indexOf(':'), hour = Integer.parseInt(clock.substring(0, colon)), minute = Integer.parseInt(clock.substring(colon + 1));
        return hour < 24 && minute < 60 ? hour * 60 + minute : -1;
    }

    static String clockOf(int minute) {
        return (minute / 60 < 10 ? "0" : "") + minute / 60 + ":" + (minute % 60 < 10 ? "0" : "") + minute % 60;
    }
}
