package com.gathin.tvhome;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.DateTimeException;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Kids' time in the helper (phone/SPEC.md, "Kids' time"): keeps the clock of {@link KidsRules} while somebody watches,
 * says when little is left, and puts {@link KidsLock} over the screen when the time is over or an app asks for the PIN.
 * While there is anything to guard, the TV's Settings and its app store ask for the PIN too: they are the way to switch
 * the helper off. Everything runs on the main thread, except {@link #check}, which any thread may ask.
 */
final class KidsGuard implements KidsLock.Host {

    interface Host {
        /** The screen is on. */
        boolean awake();

        /** The app in front; "" before the first one. */
        String front();

        void home();

        void off();

        /** Whatever plays stops, or goes on where it stopped. */
        void pause();

        void resume();

        /** Sound still comes from an app. */
        boolean sounding();

        /** The helper itself is walking through Settings (Clear all). */
        boolean busy();

        void say(String title, String detail);
    }

    static final Set<String> WAYS_OUT = new HashSet<>(Arrays.asList("com.android.tv.settings", "com.android.settings", "com.android.vending"));
    private static final long TICK_MS = 5_000L, KEEP_MS = 30_000L, AWAY_MS = 60_000L;
    /** Before this the TV has not heard the time yet: no day and no night then. */
    private static final int YEAR_KNOWN = 2026;
    private static final int[] WARN = {10, 5, 1};

    private final Context context;
    private final Host host;
    private final SharedPreferences store;
    private final KidsRules rules = new KidsRules();
    private final KidsPin pin;
    private final KidsLock lock;
    private final Handler main = new Handler(Looper.getMainLooper());
    /** Apps opened with the PIN, and until when (elapsedRealtime) they may come back without it. */
    private final Map<String, Long> opened = new HashMap<>();
    private final Runnable tick = this::tick;
    private long tickedAt, keptAt;
    private int warned = Integer.MAX_VALUE;
    private boolean paused, ticking;
    /** What was in front when the time ran out: it stays behind the lock, paused. */
    private String frontAtLock = "";
    /** The TV's own home screen; "" when it has none. */
    private final String makersHome;
    /** When the TV was last seen off (uptimeMillis). */
    private long offAt;

    KidsGuard(Context context, Host host) {
        this.context = context;
        this.host = host;
        store = context.getSharedPreferences("kids", Context.MODE_PRIVATE);
        pin = new KidsPin(store.getString("pin", ""), store.getLong("goes_in", -1L), store.getLong("goes_at", 0L), SystemClock.elapsedRealtime());
        rules.dailyOn = store.getBoolean("daily_on", false);
        rules.dailyMinutes = store.getInt("daily_minutes", 120);
        rules.nightOn = store.getBoolean("night_on", false);
        rules.nightFrom = store.getInt("night_from", 21 * 60);
        rules.nightTo = store.getInt("night_to", 7 * 60);
        rules.lock(store.getStringSet("locked", new HashSet<>()));
        rules.day = store.getString("day", "");
        rules.usedMs = store.getLong("used", 0L);
        rules.sessionMs = store.getLong("session", -1L);
        rules.givenMs = store.getLong("given", 0L);
        rules.free = store.getBoolean("free", false);
        SelfSetup.Candidate home = SelfSetup.tvHome(context);
        makersHome = home == null ? "" : home.pkg;
        lock = new KidsLock(context, this);
        begin();
    }

    void release() {
        main.removeCallbacksAndMessages(null);
        keep();
        lock.release();
    }

    // ---- the clock ----

    private void begin() {
        if (ticking || !rules.active() && goesIn() < 0L) return;
        ticking = true;
        tickedAt = SystemClock.elapsedRealtime();
        main.post(tick);
    }

    private void tick() {
        long now = SystemClock.elapsedRealtime(), gone = Math.min(now - tickedAt, 3 * TICK_MS);
        tickedAt = now;
        if (!host.awake()) offAt = SystemClock.uptimeMillis();
        if (goesIn() == 0L) {
            forgotten();
            keep();
        }
        if (!rules.active() && goesIn() < 0L) {
            ticking = false;
            lock.hide();
            return;
        }
        if (clockKnown()) rules.on(today());
        if (host.awake() && !lock.isUp() && watching()) rules.watched(gone, minute());
        judge();
        if (now - keptAt >= KEEP_MS) keep();
        // Nobody opens the TV again: it goes off by itself, not on showing the same picture all night.
        if (lock.isTime() && host.awake() && KidsRules.leftAlone(SystemClock.uptimeMillis(), lock.keyAt(), offAt)) host.off();
        // With the screen off nothing is watched: a look now and then, for a night that ends or a PIN that goes.
        main.postDelayed(tick, host.awake() ? TICK_MS : 60_000L);
    }

    /** Home and what Orbit itself shows is not watching. */
    private boolean watching() {
        return KidsRules.watching(host.front(), context.getPackageName(), makersHome, host.sounding());
    }

    /**
     * The TV knows the time of day. A clock that is behind the last day seen here lost it in a power cut, and is not believed
     * before the network has told the TV the same.
     */
    private boolean clockKnown() {
        if (LocalDateTime.now().getYear() >= YEAR_KNOWN && !rules.behind(today())) return true;
        try {
            return Math.abs(SystemClock.currentNetworkTimeClock().millis() - System.currentTimeMillis()) < 60_000L;
        } catch (DateTimeException notYet) {
            return false;
        }
    }

    /** What a forgotten PIN has left, 0 when it goes now; -1 when nobody forgot it. */
    private synchronized long goesIn() {
        return pin.goesIn(SystemClock.elapsedRealtime(), clockKnown() ? System.currentTimeMillis() : 0L);
    }

    private static int minute() {
        LocalDateTime now = LocalDateTime.now();
        return now.getHour() * 60 + now.getMinute();
    }

    private static String today() {
        return KidsRules.dayOf(LocalDateTime.now().toLocalDate().toEpochDay(), minute());
    }

    private KidsRules.Why over() {
        KidsRules.Why why = rules.over(minute());
        return clockKnown() || why == KidsRules.Why.SESSION ? why : KidsRules.Why.NONE;
    }

    /** What the clock says, on the screen: locked, open, or nearly over. */
    private void judge() {
        KidsRules.Why why = over();
        if (why == KidsRules.Why.NONE) {
            if (lock.isTime()) {
                lock.hide();
                // Nothing begins to play on a TV that is off, when the night ends or a phone gives more time.
                if (paused && host.awake()) host.resume();
                paused = false;
            }
            warn();
            return;
        }
        if (lock.isTime() || !host.awake()) return;
        lock.hide();
        String title, line;
        if (why == KidsRules.Why.NIGHT) {
            title = Words.t("Good night");
            line = Words.t("The TV is asleep too. It is back at {time}.", "time", KidsRules.clockOf(rules.nightTo));
        } else if (why == KidsRules.Why.DAILY) {
            title = Words.t("That's all for today");
            line = Words.t("Tomorrow there is new time to watch.");
        } else {
            title = Words.t("That's it for now");
            line = Words.t("The time is up. What shall we play next?");
        }
        if (!lock.show("", title, line, hint(Words.t("Grown-ups can also give more time in Orbit on their phone.")))) return;
        frontAtLock = host.front();
        host.pause();
        paused = true;
        // An app without a pause that anyone can ask for goes behind Home instead.
        main.postDelayed(() -> {
            if (lock.isTime() && host.sounding()) host.home();
        }, 2500L);
    }

    private void warn() {
        long left = rules.leftMs(minute());
        if (left < 0L || !clockKnown() && rules.sessionMs < 0L) {
            warned = Integer.MAX_VALUE;
            return;
        }
        int minutes = PhoneDesk.minutesLeft(left);
        if (minutes > WARN[0]) warned = Integer.MAX_VALUE;
        for (int at : WARN) {
            if (minutes != at || warned <= at) continue;
            warned = at;
            // Not "5 more minutes", as the lock offers them: in many languages that says that some were given.
            if (watching()) host.say(Words.t("{m} min left", "m", at), Words.mark("Kids' time"));
        }
    }

    // ---- apps that ask for the PIN ----

    void frontChanged(String pkg) {
        long now = SystemClock.elapsedRealtime();
        // An app that was opened may be left for a minute (a sign-in, a picture) without asking again.
        for (Map.Entry<String, Long> one : opened.entrySet()) {
            if (!one.getKey().equals(pkg) && one.getValue() == Long.MAX_VALUE) one.setValue(now + AWAY_MS);
        }
        if (lock.isTime()) {
            // Something new came up behind the lock (from a phone, or by itself): it goes again.
            if (!pkg.equals(frontAtLock) && !pkg.equals(context.getPackageName())) host.home();
            return;
        }
        if (!asks(pkg) || host.busy()) {
            if (lock.isUp()) lock.hide();
            return;
        }
        Long until = opened.get(pkg);
        if (until != null && until > now) {
            opened.put(pkg, Long.MAX_VALUE);
            return;
        }
        opened.remove(pkg);
        if (lock.isUp() && lock.app().equals(pkg)) return;
        String name = label(pkg);
        if (lock.show(pkg, Words.t("{app} needs a grown-up", "app", name), Words.t("It opens with the PIN."),
                hint(Words.t("Grown-ups choose these apps in Orbit on their phone.")))) {
            host.pause();
            paused = true;
        }
    }

    /** What stands small at the foot; that the PIN is going comes before anything else. */
    private String hint(String usual) {
        long left = goesIn();
        if (left < 0L) return usual;
        LocalDateTime at = LocalDateTime.now().plusMinutes(PhoneDesk.minutesLeft(left));
        return Words.t("Somebody forgot the PIN. It goes away by itself at {time}.", "time", KidsRules.clockOf(at.getHour() * 60 + at.getMinute()));
    }

    private boolean asks(String pkg) {
        return pin.set() && rules.active() && (rules.locked().contains(pkg) || WAYS_OUT.contains(pkg));
    }

    /** The TV went off: everything that was opened asks again, and so does the lock where a PIN had opened its choices. */
    void screenOff() {
        offAt = SystemClock.uptimeMillis();
        opened.clear();
        if (lock.isTime()) {
            lock.again();
        } else if (lock.isUp()) {
            lock.hide();
            host.home();
        }
        keep();
    }

    void screenOn() {
        if (!ticking) return;
        main.removeCallbacks(tick);
        tickedAt = SystemClock.elapsedRealtime();
        main.post(tick);
    }

    // ---- keys ----

    boolean isUp() {
        return lock.isUp();
    }

    boolean onKey(KeyEvent event) {
        return lock.onKey(event);
    }

    // ---- what the lock asks ----

    @Override
    public synchronized KidsPin.Answer check(String digits) {
        KidsPin.Answer answer = pin.check(digits, SystemClock.elapsedRealtime());
        // Nobody forgot it then: a restart must not bring that back.
        if (answer == KidsPin.Answer.RIGHT) store.edit().remove("goes_in").apply();
        return answer;
    }

    @Override
    public synchronized int waitSeconds() {
        return pin.waitSeconds(SystemClock.elapsedRealtime());
    }

    @Override
    public void give(int minutes) {
        if (minutes < 0) rules.free();
        else rules.more(minutes);
        changed();
    }

    @Override
    public void open(String pkg) {
        opened.put(pkg, Long.MAX_VALUE);
        lock.hide();
        if (paused) host.resume();
        paused = false;
    }

    @Override
    public void leave() {
        paused = false;
        host.home();
        // It goes when Home is there (frontChanged), so that the app is not seen for a moment.
        main.postDelayed(() -> {
            if (lock.isUp() && !lock.isTime()) lock.hide();
        }, 1200L);
    }

    @Override
    public void off() {
        host.off();
    }

    // ---- the phone ----

    /** What {@code /api/state} says while there is something to say: minutes left, and whether the TV is locked now. */
    void describe(JSONObject state) throws JSONException {
        if (!rules.active()) return;
        long left = clockKnown() || rules.sessionMs >= 0L ? rules.leftMs(minute()) : -1L;
        KidsRules.Why why = over();
        state.put("kids", new JSONObject().put("left", left < 0L ? JSONObject.NULL : PhoneDesk.minutesLeft(left))
                .put("over", why == KidsRules.Why.NONE ? JSONObject.NULL : why.name().toLowerCase(java.util.Locale.ROOT)));
    }

    /** {@code {}} asks how things stand; anything else needs the PIN, once there is one. On an answering thread. */
    static boolean changes(JSONObject body) {
        for (String key : new String[] {"newPin", "start", "more", "stop", "free", "end", "daily", "night", "apps", "off"}) if (body.has(key)) return true;
        return false;
    }

    boolean hasPin() {
        return pin.set();
    }

    /** Main thread, the PIN already checked. */
    void apply(JSONObject body) throws JSONException {
        if (body.has("newPin")) {
            synchronized (this) {
                pin.change(body.getString("newPin"), UUID.randomUUID().toString().substring(0, 8));
            }
        }
        if (clockKnown()) rules.on(today());
        if (body.optBoolean("off", false)) forgotten();
        if (body.has("daily")) {
            JSONObject daily = body.getJSONObject("daily");
            rules.dailyOn = daily.optBoolean("on", rules.dailyOn);
            rules.dailyMinutes = KidsRules.within(daily.optInt("minutes", rules.dailyMinutes), 5, KidsRules.DAY_MOST);
        }
        if (body.has("night")) {
            JSONObject night = body.getJSONObject("night");
            rules.nightOn = night.optBoolean("on", rules.nightOn);
            int from = KidsRules.minuteOf(night.optString("from", "")), to = KidsRules.minuteOf(night.optString("to", ""));
            if (from >= 0) rules.nightFrom = from;
            if (to >= 0) rules.nightTo = to;
        }
        if (body.has("apps")) {
            // Orbit Home itself is never locked. From afar a list with nothing else in it is how the phone says "none": the
            // database in between keeps no empty list (phone/app/lib/cloud/cloud_tv.dart).
            JSONArray apps = body.getJSONArray("apps");
            Set<String> chosen = new HashSet<>();
            for (int i = 0; i < apps.length() && i < 200; i++) if (!context.getPackageName().equals(apps.optString(i))) chosen.add(apps.optString(i));
            rules.lock(chosen);
        }
        if (body.has("start")) {
            rules.start(body.optInt("start", 30));
            int minutes = PhoneDesk.minutesLeft(rules.sessionMs);
            host.say(Words.n(minutes, "{n} minute of TV", "{n} minutes of TV"), Words.mark("Kids' time"));
            warned = Integer.MAX_VALUE;
        }
        if (body.has("more")) rules.more(body.optInt("more", 15));
        if (body.optBoolean("end", false)) rules.sessionMs = -1L;
        if (body.optBoolean("free", false)) rules.free();
        if (body.optBoolean("stop", false)) rules.stop();
        changed();
    }

    /** Somebody forgot the PIN: it goes, with all the limits, a day later. No child waits that long, and the lock says so. */
    @Override
    public void forget() {
        synchronized (this) {
            pin.forget(SystemClock.elapsedRealtime());
        }
        changed();
        if (lock.isUp()) lock.hint(hint(""));
    }

    private void forgotten() {
        synchronized (this) {
            pin.clear();
        }
        rules.dailyOn = false;
        rules.nightOn = false;
        rules.lock(new HashSet<>());
        rules.sessionMs = -1L;
        rules.givenMs = 0L;
        opened.clear();
    }

    private void changed() {
        keep();
        begin();
        judge();
        if (lock.isUp() && !lock.isTime() && !asks(lock.app())) open(lock.app());
        if (!rules.active()) lock.hide();
        else if (!lock.isUp()) frontChanged(host.front());
    }

    JSONObject answer() throws JSONException {
        int minute = minute();
        long left = rules.leftMs(minute), goesIn = goesIn();
        KidsRules.Why why = over();
        JSONArray apps = new JSONArray();
        for (String pkg : rules.locked()) apps.put(pkg);
        return new JSONObject()
                .put("pin", pin.set())
                .put("active", rules.active())
                .put("left", left < 0L ? JSONObject.NULL : PhoneDesk.minutesLeft(left))
                .put("over", why == KidsRules.Why.NONE ? JSONObject.NULL : why.name().toLowerCase(java.util.Locale.ROOT))
                .put("session", rules.sessionMs < 0L ? JSONObject.NULL : PhoneDesk.minutesLeft(rules.sessionMs))
                .put("given", PhoneDesk.minutesLeft(rules.givenMs))
                .put("free", rules.free)
                .put("daily", new JSONObject().put("on", rules.dailyOn).put("minutes", rules.dailyMinutes).put("used", rules.usedMs / 60_000L))
                .put("night", new JSONObject().put("on", rules.nightOn).put("from", KidsRules.clockOf(rules.nightFrom)).put("to", KidsRules.clockOf(rules.nightTo)))
                .put("apps", apps)
                .put("forgetAt", goesIn < 0L ? JSONObject.NULL : System.currentTimeMillis() + goesIn);
    }

    private void keep() {
        keptAt = SystemClock.elapsedRealtime();
        SharedPreferences.Editor e = store.edit();
        e.putString("pin", pin.kept()).putBoolean("daily_on", rules.dailyOn).putInt("daily_minutes", rules.dailyMinutes)
                .putBoolean("night_on", rules.nightOn).putInt("night_from", rules.nightFrom).putInt("night_to", rules.nightTo)
                .putStringSet("locked", new HashSet<>(rules.locked())).putString("day", rules.day).putLong("used", rules.usedMs)
                .putLong("session", rules.sessionMs).putLong("given", rules.givenMs).putBoolean("free", rules.free)
                .putLong("goes_in", goesIn()).putLong("goes_at", pin.goesAt()).apply();
    }

    private String label(String pkg) {
        try {
            PackageManager pm = context.getPackageManager();
            return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (PackageManager.NameNotFoundException gone) {
            return pkg;
        }
    }
}
