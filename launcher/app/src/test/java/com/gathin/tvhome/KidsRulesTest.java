package com.gathin.tvhome;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.gathin.tvhome.KidsRules.Why;

import org.junit.Test;

import java.util.Arrays;

public class KidsRulesTest {
    private static final long MIN = 60_000L;
    private static final int NOON = 12 * 60, EVENING = 20 * 60;

    private static KidsRules today() {
        KidsRules r = new KidsRules();
        r.on("100");
        return r;
    }

    @Test
    public void withNothingChosenNothingEnds() {
        KidsRules r = today();
        r.watched(600 * MIN, NOON);
        assertFalse(r.active());
        assertEquals(Why.NONE, r.over(NOON));
        assertEquals(-1L, r.leftMs(NOON));
    }

    @Test
    public void aStartedTimeRunsOutAndStaysOutUntilAGrownUpOrTomorrow() {
        KidsRules r = today();
        r.start(30);
        r.watched(29 * MIN, NOON);
        assertEquals(MIN, r.leftMs(NOON));
        assertEquals(Why.NONE, r.over(NOON));
        r.watched(2 * MIN, NOON);
        assertEquals(Why.SESSION, r.over(NOON));
        assertEquals(0L, r.leftMs(NOON));
        r.on("101");
        assertEquals("a new day starts afresh", Why.NONE, r.over(NOON));
        assertFalse(r.timed());
    }

    @Test
    public void aTimeStillRunningGoesOnOverTheNight() {
        KidsRules r = today();
        r.start(30);
        r.watched(10 * MIN, NOON);
        r.on("101");
        assertEquals(20 * MIN, r.leftMs(NOON));
    }

    @Test
    public void everyDayHasItsMeasure() {
        KidsRules r = today();
        r.dailyOn = true;
        r.dailyMinutes = 60;
        r.watched(45 * MIN, NOON);
        assertEquals(15 * MIN, r.leftMs(NOON));
        r.watched(15 * MIN, NOON);
        assertEquals(Why.DAILY, r.over(NOON));
        r.on("101");
        assertEquals(60 * MIN, r.leftMs(NOON));
    }

    @Test
    public void theNightIsTheNightWhateverIsLeftOfTheDay() {
        KidsRules r = today();
        r.nightOn = true;
        assertEquals(Why.NONE, r.over(EVENING));
        assertEquals("until nine", 60 * MIN, r.leftMs(EVENING));
        for (int minute : new int[] {21 * 60, 23 * 60 + 59, 0, 6 * 60 + 59}) assertEquals(Why.NIGHT, r.over(minute));
        assertEquals(Why.NONE, r.over(7 * 60));
        r.nightFrom = 60;
        r.nightTo = 300;
        assertTrue(r.inNight(120));
        assertFalse(r.inNight(22 * 60));
        r.nightTo = 60;
        assertFalse("from one to one is no night at all", r.inNight(60));
    }

    @Test
    public void whatIsGivenComesOnTopOfWhateverEnds() {
        KidsRules r = today();
        r.start(30);
        // Given early, it is added at the end.
        r.watched(20 * MIN, NOON);
        r.more(15);
        assertEquals(25 * MIN, r.leftMs(NOON));
        r.watched(10 * MIN, NOON);
        assertEquals(Why.NONE, r.over(NOON));
        r.watched(14 * MIN, NOON);
        assertEquals(MIN, r.leftMs(NOON));
        r.watched(MIN, NOON);
        assertEquals(Why.SESSION, r.over(NOON));
        // Given after the end, it opens the TV again for that long.
        r.more(10);
        assertEquals(Why.NONE, r.over(NOON));
        r.watched(10 * MIN, NOON);
        assertEquals(Why.SESSION, r.over(NOON));
        // And at night.
        KidsRules night = today();
        night.nightOn = true;
        night.more(30);
        assertEquals(Why.NONE, night.over(22 * 60));
        night.watched(30 * MIN, 22 * 60);
        assertEquals(Why.NIGHT, night.over(22 * 60 + 30));
    }

    @Test
    public void noLimitTodayMeansTodayOnly() {
        KidsRules r = today();
        r.dailyOn = true;
        r.dailyMinutes = 60;
        r.watched(60 * MIN, NOON);
        r.free();
        r.watched(100 * MIN, NOON);
        assertEquals(Why.NONE, r.over(NOON));
        assertEquals(-1L, r.leftMs(NOON));
        assertFalse(r.timed());
        r.on("101");
        assertEquals(60 * MIN, r.leftMs(NOON));
    }

    @Test
    public void stoppingNowStopsNow() {
        KidsRules r = today();
        r.more(30);
        r.stop();
        assertEquals(Why.SESSION, r.over(NOON));
        r.start(20);
        assertEquals(Why.NONE, r.over(NOON));
    }

    @Test
    public void sillyNumbersAreKeptWithinADay() {
        KidsRules r = today();
        r.start(100_000);
        assertEquals(KidsRules.DAY_MOST * MIN, r.leftMs(NOON));
        r.start(-5);
        assertEquals(MIN, r.leftMs(NOON));
        for (int i = 0; i < 20; i++) r.more(60);
        assertEquals(MIN + KidsRules.GIVEN_MOST * MIN, r.leftMs(NOON));
    }

    @Test
    public void lockedAppsAloneNeedNoClock() {
        KidsRules r = today();
        r.lock(Arrays.asList("com.example.b", "com.example.a", "com.example.a"));
        assertTrue(r.active());
        assertFalse(r.timed());
        assertEquals("[com.example.a, com.example.b]", r.locked().toString());
    }

    @Test
    public void aClockThatLostTheTimeIsNotBelieved() {
        KidsRules r = new KidsRules();
        assertFalse("nothing was seen yet", r.behind("5"));
        r.on("20818");
        assertTrue("the day the firmware was made", r.behind("20690"));
        assertFalse(r.behind("20818"));
        assertFalse(r.behind("20819"));
    }

    @Test
    public void onlyAnAppInFrontIsWatched() {
        String own = "dev.shiv.orbit.home", home = "com.google.android.apps.tv.launcherx", film = "com.example.film";
        assertTrue("also without a sound", KidsRules.watching(film, own, home, false));
        assertFalse("Orbit itself never", KidsRules.watching(own, own, home, true));
        assertFalse("the maker's Home that nobody uses", KidsRules.watching(home, own, home, false));
        assertTrue("and one that plays something", KidsRules.watching(home, own, home, true));
        // The helper has just started again and has not seen what is in front.
        assertTrue(KidsRules.watching("", own, "", true));
        assertFalse(KidsRules.watching("", own, "", false));
    }

    @Test
    public void aLockLeftAloneSwitchesTheTvOffOnceAndNotAgainWhenItIsSwitchedOn() {
        assertFalse(KidsRules.leftAlone(10 * MIN, 0L, 0L));
        assertTrue(KidsRules.leftAlone(10 * MIN + 1, 0L, 0L));
        assertFalse("somebody pressed a key", KidsRules.leftAlone(12 * MIN, 3 * MIN, 0L));
        // Off until now, with the lock up: whoever switched it on has ten minutes for the PIN.
        assertFalse(KidsRules.leftAlone(90 * MIN + 1, 0L, 90 * MIN));
        assertTrue(KidsRules.leftAlone(101 * MIN, 0L, 90 * MIN));
    }

    @Test
    public void theWordsUnderThePadAreReachedFromEveryKey() {
        for (int key = 0; key < KidsLock.FORGOT; key++) {
            int at = key;
            for (int i = 0; i < 4; i++) at = KidsLock.onPad(at, 3);
            assertEquals(KidsLock.FORGOT, at);
        }
        assertEquals("up from them is the 0", 10, KidsLock.onPad(KidsLock.FORGOT, -3));
        assertEquals("nothing is beside them", KidsLock.FORGOT, KidsLock.onPad(KidsLock.FORGOT, 1));
        assertEquals("nor over the first row", 1, KidsLock.onPad(1, -3));
    }

    @Test
    public void aDayBeginsAtFour() {
        assertEquals("99", KidsRules.dayOf(100, 3 * 60 + 59));
        assertEquals("100", KidsRules.dayOf(100, 4 * 60));
    }

    @Test
    public void timesOfDayAreReadAndWritten() {
        assertEquals(21 * 60, KidsRules.minuteOf("21:00"));
        assertEquals(7 * 60 + 5, KidsRules.minuteOf("7:05"));
        for (String no : new String[] {"24:00", "12:60", "noon", "", null, "1:2"}) assertEquals(-1, KidsRules.minuteOf(no));
        assertEquals("07:05", KidsRules.clockOf(7 * 60 + 5));
    }

    @Test
    public void thePinIsKeptAsAHashAndKnownAgain() {
        KidsPin pin = new KidsPin("");
        assertFalse(pin.set());
        pin.change("4821", "a1b2");
        assertTrue(pin.set());
        assertFalse(pin.kept().contains("4821"));
        KidsPin later = new KidsPin(pin.kept());
        assertEquals(KidsPin.Answer.WRONG, later.check("4822", 0L));
        assertEquals(KidsPin.Answer.WRONG, later.check("", 0L));
        assertEquals(KidsPin.Answer.RIGHT, later.check("4821", 0L));
        later.clear();
        assertFalse(later.set());
        assertEquals("with no PIN nothing is right", KidsPin.Answer.WRONG, later.check("4821", 0L));
    }

    @Test
    public void guessingIsSlow() {
        KidsPin pin = new KidsPin("");
        pin.change("4821", "s");
        for (int i = 0; i < KidsPin.TRIES - 1; i++) assertEquals(KidsPin.Answer.WRONG, pin.check("0000", 0L));
        assertEquals(KidsPin.Answer.WAIT, pin.check("0000", 0L));
        assertEquals(60, pin.waitSeconds(0L));
        assertEquals("also the right one waits", KidsPin.Answer.WAIT, pin.check("4821", 59_000L));
        assertEquals("then twice as long", KidsPin.Answer.WAIT, pin.check("1111", 60_000L));
        assertEquals(120, pin.waitSeconds(60_000L));
        assertEquals(KidsPin.Answer.RIGHT, pin.check("4821", 180_000L));
        assertEquals(KidsPin.Answer.WRONG, pin.check("0000", 180_000L));
    }

    private static final long HOUR = 60 * MIN, CLOCK = 1_798_000_000_000L;

    private static KidsPin forgotten() {
        KidsPin pin = new KidsPin("");
        pin.change("4821", "s");
        pin.forget(0L);
        return pin;
    }

    @Test
    public void aForgottenPinGoesADayLaterWhateverTheClockDoes() {
        assertEquals("nobody forgot it", -1L, new KidsPin("s:x").goesIn(HOUR, CLOCK));
        KidsPin pin = forgotten();
        assertEquals(23 * HOUR, pin.goesIn(HOUR, 0L));
        // The TV hears the time, and its clock jumps half a year: that brings no hour nearer.
        assertEquals(23 * HOUR, pin.goesIn(HOUR, CLOCK));
        assertEquals(22 * HOUR, pin.goesIn(2 * HOUR, CLOCK + 180 * 24 * HOUR));
        pin.forget(2 * HOUR);
        assertEquals("to ask again changes nothing", 22 * HOUR, pin.goesIn(2 * HOUR, 0L));
        assertEquals(1L, pin.goesIn(24 * HOUR - 1L, 0L));
        assertEquals(0L, pin.goesIn(24 * HOUR, 0L));
    }

    @Test
    public void aForgottenPinCountsTheHoursTheTvWasOffWhenItsClockIsRight() {
        KidsPin pin = forgotten();
        long left = pin.goesIn(0L, CLOCK);
        assertEquals("ten hours without power", 14 * HOUR, new KidsPin(pin.kept(), left, pin.goesAt(), 0L).goesIn(0L, CLOCK + 10 * HOUR));
        // Without the time of day only what it runs counts, until it hears the time.
        KidsPin later = new KidsPin(pin.kept(), left, pin.goesAt(), 0L);
        assertEquals(19 * HOUR, later.goesIn(5 * HOUR, 0L));
        assertEquals(4 * HOUR, later.goesIn(5 * HOUR, CLOCK + 20 * HOUR));
    }

    @Test
    public void whoeverKnowsThePinHasNotForgottenIt() {
        KidsPin pin = forgotten();
        assertEquals(KidsPin.Answer.WRONG, pin.check("0000", 0L));
        assertEquals(24 * HOUR, pin.goesIn(0L, 0L));
        assertEquals(KidsPin.Answer.RIGHT, pin.check("4821", 0L));
        assertEquals(-1L, pin.goesIn(0L, 0L));
    }

    @Test
    public void onlyFourDigitsAreAPin() {
        assertTrue(KidsPin.valid("0000"));
        for (String no : new String[] {"123", "12345", "12a4", "", null, "१२३४"}) assertFalse(KidsPin.valid(no));
    }
}
