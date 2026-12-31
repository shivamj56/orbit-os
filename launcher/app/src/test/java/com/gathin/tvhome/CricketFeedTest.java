package com.gathin.tvhome;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.gathin.tvhome.CricketFeed.Match;
import com.gathin.tvhome.CricketFeed.News;

import org.junit.Test;

import java.util.Arrays;
import java.util.List;

/** Lines as static.cricinfo.com/rss/livescores.xml gave them on 30 Dec 2026. */
public class CricketFeedTest {
    private static final String FEED = "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n<rss version=\"2.0\">\n<channel>\n<title>Cricinfo Live Scores</title>\n<ttl>2</ttl>\n"
            + "<item>\n<title>Australia 228/10 &amp;  346/10  v New Zealand 27/1 &amp;  374/10 *</title>\n"
            + "<link>http://www.cricinfo.com/ci/engine/match/1528713.html?CMP=OTC-RSS </link>\n"
            + "<guid>http://www.cricinfo.com/ci/engine/match/1528713.html</guid> </item>\n"
            + "<item>\n<title>Colts Cricket Club 470/10 &amp;  25 * v Kurunegala Youth Cricket Club 293/10 &amp;  292/10 </title>\n<guid>x/2</guid></item>\n"
            + "<item>\n<title>Canterbury 189/4 * v Auckland 188/7 </title>\n<guid>x/3</guid></item>\n"
            + "<item>\n<title>South Africa Women v India Women</title>\n<guid>x/4</guid></item>\n"
            + "<item>\n<title>No match today</title>\n<guid>x/5</guid></item>\n</channel>\n</rss>";

    private static Match m(String line) {
        return CricketFeed.match("1", line);
    }

    @Test
    public void theFeedsLinesAreMatches() {
        List<Match> all = CricketFeed.read(FEED);
        assertEquals(4, all.size());
        Match test = all.get(0);
        assertEquals("http://www.cricinfo.com/ci/engine/match/1528713.html", test.id);
        assertEquals("New Zealand", test.batting().name);
        assertEquals("NZ 374 & 27/1", test.batting().score());
        assertEquals("AUS 346 & 228", test.bowling().score());
        assertEquals("a score without wickets is nobody out", "Colts Cricket Club 470 & 25/0", all.get(1).batting().score());
        assertFalse(all.get(3).started());
        assertEquals("India Women", all.get(3).second.name);
        assertTrue(CricketFeed.read("").isEmpty());
        assertTrue(CricketFeed.read("<html>Access denied</html>").isEmpty());
    }

    @Test
    public void onlyTheChosenTeamsMatchesCount() {
        assertTrue(m("India 10/1 * v Australia").has(Arrays.asList("india")));
        assertTrue(m("Australia v India").has(Arrays.asList("England", "India")));
        assertFalse("India's women are another team", m("South Africa Women v India Women").has(Arrays.asList("India")));
        assertFalse(m("India A 10/1 * v Australia A").has(Arrays.asList("India")));
    }

    @Test
    public void aWicketIsTheFirstNews() {
        Match before = m("India 148/3 * v Australia 300/10");
        assertEquals(News.WICKET, CricketFeed.since(before, m("India 151/4 * v Australia 300/10")));
        assertEquals("fifty more", News.RUNS, CricketFeed.since(before, m("India 152/3 * v Australia 300/10")));
        assertEquals(News.NONE, CricketFeed.since(before, m("India 149/3 * v Australia 300/10")));
        assertEquals(News.NONE, CricketFeed.since(before, before));
        // The second innings of a longer match, whichever comes first in the line.
        assertEquals(News.WICKET, CricketFeed.since(m("India 27/1 & 374/10 * v Australia 346/10 & 228/10"), m("India 374/10 & 30/2 * v Australia 346/10 & 228/10")));
        assertEquals(News.RUNS, CricketFeed.since(m("India 45/1 & 374/10 * v Australia 346/10 & 228/10"), m("India 374/10 & 53/1 * v Australia 346/10 & 228/10")));
    }

    @Test
    public void aMatchBeginsTurnsAndEnds() {
        assertEquals(News.NONE, CricketFeed.since(null, m("India v Australia")));
        assertEquals(News.BEGINS, CricketFeed.since(m("India v Australia"), m("India 4 * v Australia")));
        assertEquals("the first look, in the middle of it", News.BEGINS, CricketFeed.since(null, m("India 104/3 * v Australia")));
        assertEquals(News.TURN, CricketFeed.since(m("India 204/8 * v Australia"), m("India 204/8 v Australia 3/0 *")));
        assertEquals(News.WON, CricketFeed.since(m("India 204/8 v Australia 199/6 *"), m("India 204/8 v Australia 205/6 *")));
        assertEquals("said once", News.NONE, CricketFeed.since(m("India 204/8 v Australia 205/6 *"), m("India 204/8 v Australia 205/6 *")));
    }

    @Test
    public void aWinnerOnlyWhenTheLineIsSureOfIt() {
        assertEquals("Canterbury", m("Canterbury 189/4 * v Auckland 188/7").winner().name);
        assertEquals("India", m("India 204/8 v Australia 180/10 *").winner().name);
        assertNull("still chasing", m("India 204/8 v Australia 180/9 *").winner());
        assertNull("level", m("India 204/8 v Australia 204/10 *").winner());
        assertNull("a longer match", m("India 27/1 & 374/10 * v Australia 346/10 & 28/10").winner());
        assertNull("the first innings", m("India 204/8 * v Australia").winner());
    }

    @Test
    public void namesAreShortWherePeopleShortenThem() {
        assertEquals("IND-W", CricketFeed.shortName("India Women"));
        assertEquals("RCB", CricketFeed.shortName("Royal Challengers Bengaluru"));
        assertEquals("Perth Scorchers", CricketFeed.shortName("Perth Scorchers"));
        assertEquals("NSWC", CricketFeed.shortName("Nugegoda Sports Welfare Club"));
    }

    @Test
    public void teamsFromAPhoneAreCleanAndFew() {
        assertEquals("[India, Mumbai Indians]", CricketFeed.teams(Arrays.asList(" India ", "india", "", null, "Mumbai\nIndians")).toString());
        String[] many = new String[40];
        for (int i = 0; i < many.length; i++) many[i] = "Team " + i;
        assertEquals(12, CricketFeed.teams(Arrays.asList(many)).size());
    }
}
