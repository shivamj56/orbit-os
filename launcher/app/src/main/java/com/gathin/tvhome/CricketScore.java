package com.gathin.tvhome;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The family's teams in the TV Island: a wicket, fifty more, the other side's turn, the win. The teams are chosen on the
 * phone (phone/SPEC.md, "Cricket score"); until then nothing is asked of anybody. The scores are ESPNcricinfo's open feed,
 * read by the TV itself: every two minutes while a chosen team plays and the screen is on (the feed asks for no more),
 * else twice an hour. While a match is on, the remote's TV+ button opens it in JioHotstar instead of starting Movie Night.
 */
final class CricketScore {

    private static final String FEED = "https://static.cricinfo.com/rss/livescores.xml";
    static final String SOURCE = "ESPNcricinfo";
    private static final long IDLE_MS = 30L * 60_000L, LIVE_MS = 2L * 60_000L, FRESH_MS = 60_000L;
    private static final String HOTSTAR = "in.startv.hotstar";

    private static CricketScore running;

    private final Context context;
    private final SharedPreferences store;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable look = this::look;
    private List<String> teams;
    private boolean screenOn = true, busy;
    /** The feed as it was read last, and when (elapsedRealtime). */
    private List<CricketFeed.Match> seen = Collections.emptyList();
    private long seenAt;
    /** The chosen teams' matches as they were told last. */
    private final Map<String, CricketFeed.Match> told = new HashMap<>();
    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent intent) {
            screenOn = Intent.ACTION_SCREEN_ON.equals(intent.getAction());
            main.removeCallbacks(look);
            if (screenOn) main.postDelayed(look, 15_000L);
        }
    };

    private CricketScore(Context context) {
        this.context = context;
        store = context.getSharedPreferences("cricket", Context.MODE_PRIVATE);
        teams = read(store.getString("teams", ""));
    }

    static void start(Context service) {
        if (running != null) return;
        running = new CricketScore(service);
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_SCREEN_OFF);
        service.registerReceiver(running.screen, f, Context.RECEIVER_EXPORTED);
        if (!running.teams.isEmpty()) running.main.postDelayed(running.look, 30_000L);
    }

    static void stop(Context service) {
        CricketScore s = running;
        if (s == null) return;
        running = null;
        s.main.removeCallbacksAndMessages(null);
        try {
            service.unregisterReceiver(s.screen);
        } catch (RuntimeException notRegistered) {
            // Nothing to undo.
        }
    }

    private static List<String> read(String kept) {
        return kept.isEmpty() ? Collections.emptyList() : Arrays.asList(kept.split("\n"));
    }

    /** A chosen team is playing right now. */
    static boolean live() {
        CricketScore s = running;
        return s != null && s.playing() != null;
    }

    /** The chosen team's match that is on: begun, and not surely over. */
    private CricketFeed.Match playing() {
        for (CricketFeed.Match m : seen) if (m.started() && m.winner() == null && m.has(teams)) return m;
        return null;
    }

    /** The match for the Control Center: {score, the other side's}; null when no chosen team plays. */
    static String[] scoreNow() {
        CricketScore s = running;
        CricketFeed.Match m = s == null ? null : s.playing();
        return m == null ? null : new String[] {m.batting().score(), other(m)};
    }

    private static String other(CricketFeed.Match m) {
        return m.bowling().innings.isEmpty() ? CricketFeed.shortName(m.bowling().name) : m.bowling().score();
    }

    /** The match, in JioHotstar's sport page if it opens, else the app. */
    static void openMatch(Context c) {
        Intent sport = new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.hotstar.com/in/sports/cricket"))
                .setPackage(HOTSTAR).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(sport);
            return;
        } catch (RuntimeException noSportPage) {
            // Then the app as it opens.
        }
        Intent app = AppSwitcher.launchIntent(c, HOTSTAR);
        if (app != null) {
            try {
                c.startActivity(app);
            } catch (RuntimeException gone) {
                // Nothing more to try.
            }
        }
    }

    private void look() {
        main.removeCallbacks(look);
        if (!screenOn || busy || teams.isEmpty()) return;
        busy = true;
        new Thread(() -> {
            List<CricketFeed.Match> now = null;
            try {
                now = CricketFeed.read(get(FEED));
            } catch (IOException | RuntimeException offline) {
                // Again at the usual time.
            }
            final List<CricketFeed.Match> got = now;
            main.post(() -> {
                busy = false;
                if (got != null) heard(got);
                lookLater();
            });
        }, "cricket").start();
    }

    /** The next look at the feed comes at its usual time; none without a team. */
    private void lookLater() {
        main.removeCallbacks(look);
        if (!teams.isEmpty()) main.postDelayed(look, playing() != null ? LIVE_MS : IDLE_MS);
    }

    private void heard(List<CricketFeed.Match> now) {
        seen = now;
        seenAt = SystemClock.elapsedRealtime();
        tell();
    }

    /** What is new for the chosen teams in the feed as it was read last. */
    private void tell() {
        Map<String, CricketFeed.Match> next = new HashMap<>();
        for (CricketFeed.Match m : seen) {
            if (!m.has(teams)) continue;
            next.put(m.id, m);
            CricketFeed.Match before = told.get(m.id);
            // A match that was over when it was first seen is not news.
            if (before == null && m.winner() != null) continue;
            say(m, CricketFeed.since(before, m));
        }
        told.clear();
        told.putAll(next);
    }

    private void say(CricketFeed.Match m, CricketFeed.News news) {
        TvIsland island = HomeKeyService.island();
        if (news == CricketFeed.News.NONE || island == null) return;
        String title = m.batting().score(), detail = other(m);
        int accent = 0xFF4F8BFF;
        if (news == CricketFeed.News.WICKET) {
            title = Words.t("WICKET") + "   ·   " + title;
            accent = 0xFFFF5A6A;
        } else if (news == CricketFeed.News.WON) {
            detail = title + "   ·   " + detail;
            title = Words.t("{team} won", "team", m.winner().name);
            accent = 0xFF4BE3A0;
        }
        island.show(new TvIsland.Event("cricket", title, detail + "   ·   " + SOURCE, accent, TvIsland.ICON_BAT, null, null, 5000L));
    }

    // ---- the phone (PhoneDesk) ----

    /** Teams chosen on the phone; none: the TV asks nobody for scores any more. Main thread. */
    static void choose(List<String> teams) {
        CricketScore s = running;
        if (s == null) return;
        s.teams = teams;
        s.store.edit().putString("teams", String.join("\n", teams)).apply();
        s.told.clear();
        // Scores older than a minute are no news: answer(), which comes next, reads them anew.
        if (SystemClock.elapsedRealtime() - s.seenAt <= FRESH_MS) s.tell();
        s.lookLater();
    }

    /**
     * The teams and every match in the feed, those of the chosen teams first. Asked by a person who is choosing, so the feed
     * is read now when it is older than a minute. Not on the main thread.
     */
    static JSONObject answer() throws JSONException {
        CricketScore s = running;
        if (s == null) return new JSONObject().put("teams", new JSONArray()).put("matches", new JSONArray()).put("source", SOURCE);
        List<CricketFeed.Match> all = s.seen;
        if (all.isEmpty() || SystemClock.elapsedRealtime() - s.seenAt > FRESH_MS) {
            try {
                final List<CricketFeed.Match> now = CricketFeed.read(get(FEED));
                all = now;
                s.main.post(() -> {
                    s.heard(now);
                    s.lookLater();
                });
            } catch (IOException | RuntimeException offline) {
                // What was read before, or none.
            }
        }
        List<String> chosen = s.teams;
        List<CricketFeed.Match> order = new ArrayList<>(all);
        Collections.sort(order, (a, b) -> Integer.compare(rank(a, chosen), rank(b, chosen)));
        JSONArray matches = new JSONArray();
        for (CricketFeed.Match m : order) {
            CricketFeed.Side won = m.winner();
            matches.put(new JSONObject().put("sides", new JSONArray().put(side(m.first)).put(side(m.second)))
                    .put("live", m.started() && won == null).put("won", won == null ? JSONObject.NULL : won.name).put("mine", m.has(chosen)));
        }
        return new JSONObject().put("teams", new JSONArray(chosen)).put("matches", matches).put("source", SOURCE);
    }

    private static int rank(CricketFeed.Match m, List<String> chosen) {
        return (m.has(chosen) ? 0 : 3) + (m.started() && m.winner() == null ? 0 : m.started() ? 1 : 2);
    }

    private static JSONObject side(CricketFeed.Side side) throws JSONException {
        String score = side.score(), name = CricketFeed.shortName(side.name);
        return new JSONObject().put("name", side.name).put("score", score.substring(Math.min(score.length(), name.length())).trim()).put("batting", side.batting);
    }

    private static String get(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        try (InputStream in = c.getInputStream()) {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0 && out.size() < 512 * 1024; ) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } finally {
            c.disconnect();
        }
    }
}
