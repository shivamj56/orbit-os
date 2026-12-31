package com.gathin.tvhome;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.nio.charset.StandardCharsets;

public class PhoneDeskTest {

    @Test
    public void wordsFromAPhoneBecomeOneLineTheTvCanDraw() {
        assertEquals("Dinner is ready", PhoneDesk.line("  Dinner\n\n is \t ready\u0000 ", 240));
        // Hindi's joiners and an emoji's family stay whole; a mark that turns the direction of the text does not.
        assertEquals("क्\u200dष 👨\u200d👩\u200d👧", PhoneDesk.line("क्\u200dष 👨\u200d👩\u200d👧", 240));
        assertEquals("abc", PhoneDesk.line("a\u202eb\u2066c", 240));
        assertEquals("", PhoneDesk.line(" \n\u200b ", 240));
    }

    @Test
    public void aLongMessageIsCutBetweenLettersNotInsideOne() {
        assertEquals("abcd", PhoneDesk.line("abcdefgh", 4));
        assertEquals("ab", PhoneDesk.line("ab cd", 3));
        // The emoji takes two places: it goes whole or not at all.
        assertEquals("abc", PhoneDesk.line("abc🙂", 4));
    }

    @Test
    public void aMessageStaysLongEnoughToReadAndNoLonger() {
        assertEquals(7_000L + 70L * 5, PhoneDesk.readingMs("Hello"));
        assertEquals(20_000L, PhoneDesk.readingMs(new String(new char[240]).replace('\0', 'a')));
    }

    @Test
    public void whatIsLeftOfTheTimerIsSaidAsPeopleSayIt() {
        assertEquals(0, PhoneDesk.minutesLeft(0L));
        assertEquals(0, PhoneDesk.minutesLeft(-5L));
        assertEquals(1, PhoneDesk.minutesLeft(1L));
        assertEquals(30, PhoneDesk.minutesLeft(29L * 60_000L + 40_000L));
        assertEquals(30, PhoneDesk.minutesLeft(30L * 60_000L));
    }

    @Test
    public void onlyItsOwnRoutesAreItsOwn() {
        for (String path : new String[] {"/api/message", "/api/timer", "/api/inputs", "/api/care", "/api/look", "/api/wallpaper"}) assertTrue(path, PhoneDesk.knows(path));
        assertFalse(PhoneDesk.knows("/api/key"));
        assertFalse(PhoneDesk.knows("/api/message/"));
    }

    private static byte[] bytes(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    @Test
    public void aPictureComesTogetherFromItsParts() {
        PictureParts parts = new PictureParts();
        assertEquals(PictureParts.Took.MORE, parts.add("a1", 0, 3, bytes("one"), 0L));
        assertEquals(PictureParts.Took.MORE, parts.add("a1", 1, 3, bytes("two"), 100L));
        assertEquals(PictureParts.Took.WHOLE, parts.add("a1", 2, 3, bytes("three"), 200L));
        assertArrayEquals(bytes("onetwothree"), parts.take());
        assertEquals(0, parts.take().length);
        assertEquals(PictureParts.Took.WHOLE, parts.add("b1", 0, 1, bytes("small"), 300L));
    }

    @Test
    public void aPictureOutOfOrderOrGoneQuietStartsOver() {
        PictureParts parts = new PictureParts();
        assertEquals(PictureParts.Took.OUT_OF_ORDER, parts.add("a1", 1, 3, bytes("two"), 0L));
        parts.add("a1", 0, 3, bytes("one"), 0L);
        assertEquals(PictureParts.Took.OUT_OF_ORDER, parts.add("a1", 2, 3, bytes("three"), 0L));
        parts.add("a1", 0, 3, bytes("one"), 0L);
        assertEquals("another picture's part", PictureParts.Took.OUT_OF_ORDER, parts.add("b2", 1, 3, bytes("two"), 0L));
        parts.add("a1", 0, 3, bytes("one"), 0L);
        assertEquals("a minute of silence", PictureParts.Took.OUT_OF_ORDER, parts.add("a1", 1, 3, bytes("two"), 61_000L));
        // A new picture may begin at any time.
        parts.add("a1", 0, 3, bytes("one"), 0L);
        assertEquals(PictureParts.Took.MORE, parts.add("c3", 0, 2, bytes("new"), 10L));
        assertEquals(PictureParts.Took.WHOLE, parts.add("c3", 1, 2, bytes("er"), 20L));
        assertArrayEquals(bytes("newer"), parts.take());
    }

    @Test
    public void aPictureTooLargeIsRefusedBeforeItFillsTheMemory() {
        PictureParts parts = new PictureParts();
        assertEquals(PictureParts.Took.TOO_LARGE, parts.add("a1", 0, PictureParts.PARTS_MOST + 1, bytes("x"), 0L));
        assertEquals(PictureParts.Took.TOO_LARGE, parts.add("a1", 0, 2, new byte[PictureParts.PART_MOST + 1], 0L));
        assertEquals(PictureParts.Took.TOO_LARGE, parts.add("a1", 0, 2, new byte[0], 0L));
        assertEquals(PictureParts.Took.TOO_LARGE, parts.add("a1", 0, 0, bytes("x"), 0L));
    }

    private static final long MIN = 60_000L;
    private static final String PHONE = "192.168.1.20", ANOTHER = "192.168.1.21";

    @Test
    public void codesThatPairNobodyComeUpLessAndLessOften() {
        PhonePortal.Codes codes = new PhonePortal.Codes();
        long at = 0L;
        for (int wait : new int[] {0, 0, 1, 5, 15, 15}) {
            if (wait > 0) assertFalse(wait + " min", codes.next(PHONE, at + wait * MIN - 1));
            at += wait * MIN;
            assertTrue(wait + " min", codes.next(PHONE, at));
        }
        assertTrue("a phone that asks for the first time waits for nobody else's", codes.next(ANOTHER, at));
        assertFalse(codes.next(PHONE, at + MIN));
        codes.paired();
        assertTrue("a pairing, and it begins anew", codes.next(PHONE, at + MIN));
    }

    @Test
    public void aPhoneThatIsSlowWithItsCodeGetsTheNextOneAtOnce() {
        PhonePortal.Codes codes = new PhonePortal.Codes();
        // A code is there for three minutes: these ran out one after the other.
        for (int minute : new int[] {0, 3, 6}) assertTrue(codes.next(PHONE, minute * MIN));
        assertFalse(codes.next(PHONE, 9 * MIN));
        assertTrue("an hour later nobody remembers", codes.next(PHONE, 66 * MIN));
        assertTrue(codes.next(PHONE, 69 * MIN));
    }

    @Test
    public void wrongGuessesCountOnFromOneCodeToTheNext() {
        PhonePortal.Codes codes = new PhonePortal.Codes();
        assertTrue(codes.next(PHONE, 0L));
        assertEquals(4, codes.missed(0L));
        assertEquals(3, codes.missed(0L));
        // Another code, for another phone: it has what the last one left.
        assertTrue(codes.next(ANOTHER, 3 * MIN));
        assertEquals(2, codes.missed(3 * MIN));
        assertEquals(1, codes.missed(3 * MIN));
        assertEquals("that code goes", 0, codes.missed(3 * MIN));
        assertTrue(codes.next("192.168.1.22", 3 * MIN));
        for (int left = PhonePortal.Codes.TRIES - 1; left >= 0; left--) assertEquals(left, codes.missed(3 * MIN));
        // Ten wrong ones: somebody is guessing, and the next code takes a while whoever asks.
        assertFalse(codes.next("192.168.1.23", 4 * MIN - 1));
        assertTrue(codes.next("192.168.1.23", 4 * MIN));
        codes.paired();
        assertEquals(4, codes.missed(5 * MIN));
    }

    @Test
    public void aCodeComesUpAlsoWhileTheTvIsQuiet() {
        for (String key : new String[] {"pair", "orbit-link", "cc-sleep"}) assertTrue(key, TvIsland.waitedFor(key));
        for (String key : new String[] {"msg:1", "net", "kids", "cricket", null}) assertFalse(key, TvIsland.waitedFor(key));
    }
}
