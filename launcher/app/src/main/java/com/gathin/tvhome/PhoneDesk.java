package com.gathin.tvhome;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Environment;
import android.os.StatFs;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;

/**
 * What a phone may ask beyond the remote itself (phone/SPEC.md, "The TV's door", from Orbit Home 3.6 on): a message for
 * whoever is watching, the sleep timer, the inputs, the TV's care, Home's look. Every one has a path of its own, on the Wi-Fi and from
 * anywhere alike, and is asked with a JSON object: an empty one asks how things stand; with something in it that is done
 * first. The answer is always how things stand now. {@link PhonePortal} has already checked that the phone is paired.
 */
final class PhoneDesk {

    interface OnMain {
        PortalHttp.Response run(Callable<PortalHttp.Response> work);
    }

    /** What the phone may offer for this TV (GET /api/state, "can"): an older Orbit Home sends no such list. */
    private static final String[] CAN = {"message", "timer", "inputs", "care", "look", "kids", "cricket"};

    private static final int TEXT_MAX = 240, FROM_MAX = 40, LONGEST_TIMER_MIN = 12 * 60;

    private final HomeKeyService service;
    private final OnMain main;
    private final PictureParts parts = new PictureParts();

    PhoneDesk(HomeKeyService service, OnMain main) {
        this.service = service;
        this.main = main;
    }

    static boolean knows(String path) {
        switch (path) {
            case "/api/message":
            case "/api/timer":
            case "/api/inputs":
            case "/api/care":
            case "/api/look":
            case "/api/wallpaper":
            case "/api/kids":
            case "/api/cricket":
            case "/api/self":
                return true;
            default:
                return false;
        }
    }

    /** On an answering thread. */
    PortalHttp.Response answer(String path, JSONObject body) {
        switch (path) {
            case "/api/message":
                return message(body);
            case "/api/timer":
                return main.run(() -> timer(body));
            case "/api/inputs":
                return main.run(() -> inputs(body));
            case "/api/care":
                return main.run(() -> care(body));
            case "/api/look":
                return look(body);
            case "/api/wallpaper":
                return wallpaper(body);
            case "/api/kids":
                return kids(body);
            case "/api/cricket":
                return cricket(body);
            case "/api/self":
                return main.run(() -> self(body));
            default:
                return fail(404, "There is nothing here.");
        }
    }

    /** What the TV's state says of all this: what the phone may offer, and a timer that runs. */
    void describe(JSONObject state) throws JSONException {
        JSONArray can = new JSONArray();
        for (String one : CAN) can.put(one);
        if (TvInputs.list(service).isEmpty()) can = without(can, "inputs");
        if (!followsCricket()) can = without(can, "cricket");
        KidsGuard kids = service.deskKids();
        if (kids == null) can = without(can, "kids");
        else kids.describe(state);
        // Only a TV that knows Orbit's cloud project shows a link code: the phone offers use from anywhere to no other.
        if (service.ccOrbit() != null) can.put("link");
        if (SelfSetup.store(service) != null) state.put("store", true);
        if (SelfSetup.on(service)) {
            can.put("self");
            state.put("self", SelfSetup.home(service));
        }
        state.put("can", can);
        state.put("sleepIn", minutesLeft(service.ccSleepLeftMs()));
        // A phone that brings a newer Orbit Home offers the update.
        state.put("build", build());
    }

    private long build() {
        try {
            return service.getPackageManager().getPackageInfo(service.getPackageName(), 0).getLongVersionCode();
        } catch (PackageManager.NameNotFoundException impossible) {
            return 0L;
        }
    }

    private static JSONArray without(JSONArray list, String one) throws JSONException {
        JSONArray out = new JSONArray();
        for (int i = 0; i < list.length(); i++) if (!one.equals(list.getString(i))) out.put(list.getString(i));
        return out;
    }

    // ---- a TV that was set up on the TV itself ----

    /**
     * What a phone does here without developer mode (SelfSetup): {@code {"home":"orbit"|"tv"}} is what the Home button opens;
     * {@code {"leave":true}} brings up Android's own question about taking Orbit off, and {@code {"update":true}} Orbit's page in
     * the TV's app store, both on the TV. The answer says what Home opens now, and {@code "ask"} when the TV asks something.
     */
    private PortalHttp.Response self(JSONObject body) throws JSONException {
        // An Orbit Home from the store is updated by the store, whoever set the TV up.
        boolean update = body.optBoolean("update", false);
        if (!SelfSetup.on(service) && !(update && SelfSetup.store(service) != null)) {
            return fail(409, "This TV was set up from a phone or a computer.");
        }
        boolean leave = body.optBoolean("leave", false);
        KidsGuard kids = service.deskKids();
        // A child's phone may be paired too, and Kids' time would go with Orbit: whoever has the PIN switches that off first.
        if (leave && kids != null && kids.hasPin()) return fail(403, "Switch Kids' time off");
        boolean ask = false;
        String home = body.optString("home", "");
        if (home.equals(SelfSetup.TV) && TrialMode.isHome(service)) {
            // Android itself opens Orbit on this TV: only its own page changes that.
            ask = open(new Intent(Settings.ACTION_HOME_SETTINGS));
            if (!ask) return fail(501, "This TV has no page to change its home screen.");
        } else if (home.equals(SelfSetup.TV) || home.equals(SelfSetup.ORBIT)) {
            SelfSetup.chooseHome(service, home);
            HomeKeyService.homeChanged();
            if (home.equals(SelfSetup.TV)) TrialMode.openTvHome(service);
            else open(new Intent(service, MainActivity.class).addCategory(Intent.CATEGORY_HOME));
        }
        if (leave) {
            ask = open(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + service.getPackageName())));
            if (!ask) return fail(501, "This TV does not let Orbit ask. Remove Orbit OS in the TV's Settings, under Apps.");
        }
        if (update) {
            ask = open(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + service.getPackageName())));
            if (!ask) return fail(501, "This TV has no app store to update Orbit from.");
        }
        return ok(new JSONObject().put("home", SelfSetup.home(service)).put("ask", ask));
    }

    private boolean open(Intent intent) {
        try {
            service.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (RuntimeException none) {
            return false;
        }
    }

    // ---- a message for whoever is watching ----

    /** {@code {"text","from"}} -> {@code "shown"}: "now", "wake" (the TV sleeps: when it wakes) or "quiet" (kept in Notifications). */
    private PortalHttp.Response message(JSONObject body) {
        String text = line(body.optString("text", ""), TEXT_MAX), from = line(body.optString("from", ""), FROM_MAX);
        if (text.isEmpty()) return fail(400, "The message is empty.");
        return main.run(() -> ok(new JSONObject().put("shown", service.deskMessage(from, text))));
    }

    /** Text from outside, as one line the TV can draw: no control characters, no more than {@code most} letters. */
    static String line(String text, int most) {
        StringBuilder out = new StringBuilder();
        boolean gap = false;
        for (int i = 0; i < text.length(); ) {
            int c = text.codePointAt(i);
            i += Character.charCount(c);
            if (Character.isWhitespace(c) || Character.isSpaceChar(c)) {
                gap = out.length() > 0;
                continue;
            }
            // The joiners stay: Hindi's conjuncts and an emoji's families are made with them.
            boolean joiner = c == 0x200D || c == 0x200C;
            if (Character.isISOControl(c) || !joiner && Character.getType(c) == Character.FORMAT) continue;
            if (out.length() + Character.charCount(c) + (gap ? 1 : 0) > most) break;
            if (gap) out.append(' ');
            gap = false;
            out.appendCodePoint(c);
        }
        return out.toString();
    }

    /** Long enough to read twice, whatever the length: 7 s to 20 s. */
    static long readingMs(String text) {
        return Math.min(20_000L, 7_000L + text.length() * 70L);
    }

    // ---- the sleep timer ----

    private PortalHttp.Response timer(JSONObject body) throws JSONException {
        if (body.has("minutes")) {
            int minutes = body.optInt("minutes", -1);
            if (minutes < 0 || minutes > LONGEST_TIMER_MIN) return fail(400, "That is not a time the TV can keep.");
            service.deskSleepIn(minutes);
        }
        return ok(new JSONObject().put("minutes", minutesLeft(service.ccSleepLeftMs())));
    }

    /** What is left of a timer, in minutes as people say them: 29 min 40 s is still 30. */
    static int minutesLeft(long ms) {
        return ms <= 0L ? 0 : (int) ((ms + 59_999L) / 60_000L);
    }

    // ---- inputs ----

    private PortalHttp.Response inputs(JSONObject body) throws JSONException {
        String wanted = body.optString("id", "");
        boolean found = wanted.isEmpty();
        JSONArray list = new JSONArray();
        for (TvInputs.Input input : TvInputs.list(service)) {
            if (input.id.equals(wanted)) found = true;
            list.put(new JSONObject().put("id", input.id).put("label", input.name).put("port", JSONObject.NULL).put("connected", input.connected()));
        }
        if (!found) return fail(404, "The TV has no such input.");
        if (!wanted.isEmpty()) service.ccOpenInput(wanted);
        return ok(new JSONObject().put("inputs", list));
    }

    // ---- the TV's care ----

    /** {@code {"clear":true}} closes the apps left open behind, one after the other; the rest tells how the TV is. */
    private PortalHttp.Response care(JSONObject body) throws JSONException {
        if (body.optBoolean("clear", false)) service.ccClearAll();
        JSONObject out = new JSONObject();
        ActivityManager am = service.getSystemService(ActivityManager.class);
        if (am != null) {
            ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(memory);
            out.put("memory", new JSONObject().put("free", megabytes(memory.availMem)).put("total", megabytes(memory.totalMem)).put("low", memory.lowMemory));
        }
        try {
            StatFs disk = new StatFs(Environment.getDataDirectory().getPath());
            out.put("storage", new JSONObject().put("free", megabytes(disk.getAvailableBytes())).put("total", megabytes(disk.getTotalBytes())));
        } catch (IllegalArgumentException unreadable) {
            // Left out.
        }
        JSONArray open = new JSONArray();
        for (String pkg : service.deskOpenApps()) open.put(new JSONObject().put("pkg", pkg).put("label", label(service, pkg)));
        out.put("open", open);
        out.put("clearing", service.deskClearing());
        out.put("up", SystemClock.elapsedRealtime() / 60_000L);
        return ok(out);
    }

    // ---- Kids' time ----

    /**
     * How Kids' time stands; what {@link KidsGuard#apply} knows is changed first. Every change needs the PIN ({@code "pin"})
     * once there is one: a child's phone may be paired too. {@code {"forget":true}} alone does not: the PIN goes a day later.
     */
    private PortalHttp.Response kids(JSONObject body) {
        KidsGuard guard = service.deskKids();
        if (guard == null) return fail(409, "This TV cannot keep Kids' time.");
        boolean changes = KidsGuard.changes(body);
        if (changes && body.has("newPin") && !KidsPin.valid(body.optString("newPin", ""))) return fail(400, "A PIN is four digits.");
        if (changes && !guard.hasPin() && !body.has("newPin")) return fail(400, "Choose a PIN first.");
        if ((changes || body.has("pin")) && guard.hasPin()) {
            switch (guard.check(body.optString("pin", ""))) {
                case RIGHT:
                    break;
                case WAIT:
                    return fail(429, "Too many wrong tries. Wait a minute and try again.");
                default:
                    return fail(403, "That is not the PIN.");
            }
        }
        return main.run(() -> {
            if (changes) guard.apply(body);
            else if (body.optBoolean("forget", false)) guard.forget();
            return ok(guard.answer());
        });
    }

    // ---- the cricket score ----

    /** The app stores' Orbit Home reads no scores (src/play). */
    private boolean followsCricket() {
        return service.getResources().getBoolean(R.bool.cricket_score);
    }

    /** {@code {"teams":["India"]}} chooses them (none: off). The answer: the teams, and the matches that are on. */
    private PortalHttp.Response cricket(JSONObject body) {
        if (!followsCricket()) return fail(404, "There is nothing here.");
        JSONArray asked = body.optJSONArray("teams");
        if (asked != null) {
            List<String> names = new ArrayList<>();
            for (int i = 0; i < asked.length(); i++) names.add(asked.optString(i, ""));
            main.run(() -> {
                CricketScore.choose(CricketFeed.teams(names));
                return ok(new JSONObject());
            });
        }
        try {
            return ok(CricketScore.answer());
        } catch (JSONException impossible) {
            return fail(500, "Something went wrong on the TV.");
        }
    }

    // ---- Home's look ----

    /**
     * {@code {"layout"}}, {@code {"dim"}}, {@code {"wallpaper":true|false}} and {@code {"name"}} change it; {@code "thumb"}
     * asks for the picture too, small. The answer: how Home looks now, and the layouts this TV can show.
     */
    private PortalHttp.Response look(JSONObject body) {
        String thumb = body.optBoolean("thumb", false) ? thumb(Look.picture(service)) : null;
        return main.run(() -> {
            SharedPreferences choices = Look.choices(service);
            SharedPreferences.Editor choice = choices.edit();
            boolean moved = false;
            if (body.has("layout")) {
                String layout = body.optString("layout", "");
                if (!Look.layouts(service).contains(layout)) return fail(400, "This TV has no such layout.");
                moved = !layout.equals(Look.layout(service));
                choice.putString(Look.LAYOUT_KEY, layout);
            }
            if (body.has("dim")) {
                int dim = Math.max(0, Math.min(Look.DIM_MOST, body.optInt("dim", Look.DIM)));
                moved |= dim != choices.getInt(Look.DIM_KEY, Look.DIM);
                choice.putInt(Look.DIM_KEY, dim);
            }
            if (body.has("wallpaper")) {
                boolean on = body.optBoolean("wallpaper", false);
                if (on && !hasPicture()) return fail(404, "There is no picture from a phone on this TV yet.");
                moved |= on != pictureOn(choices);
                choice.putString(Config.WALLPAPER_CHOICE_KEY, on ? Look.PICTURE : WallpaperRotation.CHOICE_NONE);
            }
            if (body.has("name")) {
                if (!writeName(line(body.optString("name", ""), FROM_MAX))) return fail(500, "The TV could not keep the name.");
                moved = true;
            }
            if (moved) Look.changed(service, choice);
            JSONArray layouts = new JSONArray();
            for (String one : Look.layouts(service)) layouts.put(one);
            JSONObject picture = new JSONObject().put("there", hasPicture()).put("on", pictureOn(choices)).put("dim", choices.getInt(Look.DIM_KEY, Look.DIM));
            if (thumb != null) picture.put("thumb", thumb);
            return ok(new JSONObject().put("layout", Look.layout(service)).put("layouts", layouts).put("wallpaper", picture)
                    .put("name", Config.setupText(service, "name.txt", FROM_MAX)));
        });
    }

    private boolean hasPicture() {
        File picture = Look.picture(service);
        return picture != null && picture.isFile() && picture.length() > 0;
    }

    private boolean pictureOn(SharedPreferences choices) {
        return hasPicture() && Look.PICTURE.equals(choices.getString(Config.WALLPAPER_CHOICE_KEY, null));
    }

    /** The greeting's name, where Orbit Setup left it (Config.setupText); empty for the greeting alone. */
    private boolean writeName(String name) {
        File dir = Config.dir(service);
        return dir != null && write(new File(new File(dir, ThemeFiles.SETUP), "name.txt"), (name + "\n").getBytes(StandardCharsets.UTF_8));
    }

    /** {@code {"id","part","of","data"}}, a part at a time; the last one puts the picture behind Home. */
    private PortalHttp.Response wallpaper(JSONObject body) {
        byte[] data;
        try {
            data = Base64.decode(body.optString("data", ""), Base64.DEFAULT);
        } catch (IllegalArgumentException notBase64) {
            return fail(400, "That is not a picture.");
        }
        int part = body.optInt("part", -1);
        switch (parts.add(body.optString("id", ""), part, body.optInt("of", 0), data, SystemClock.elapsedRealtime())) {
            case MORE:
                return got(part + 1);
            case OUT_OF_ORDER:
                return fail(409, "The picture came in the wrong order. Send it again.");
            case TOO_LARGE:
                return fail(413, "The picture is too large.");
            default:
                break;
        }
        byte[] whole = parts.take();
        BitmapFactory.Options size = new BitmapFactory.Options();
        size.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(whole, 0, whole.length, size);
        if (size.outWidth < 320 || size.outHeight < 180 || size.outWidth > 4096 || size.outHeight > 4096) return fail(400, "That is not a picture.");
        File picture = Look.picture(service);
        if (picture == null || !write(picture, whole)) return fail(507, "The TV has no room for the picture.");
        return main.run(() -> {
            Look.changed(service, Look.choices(service).edit().putString(Config.WALLPAPER_CHOICE_KEY, Look.PICTURE));
            return got(part + 1);
        });
    }

    private static PortalHttp.Response got(int parts) {
        try {
            return ok(new JSONObject().put("got", parts));
        } catch (JSONException impossible) {
            return fail(500, "Something went wrong on the TV.");
        }
    }

    /** Into place in one move: Home never finds half a picture, or half a name. */
    private static boolean write(File file, byte[] bytes) {
        File dir = file.getParentFile();
        if (dir == null || !dir.isDirectory() && !dir.mkdirs()) return false;
        File part = new File(dir, "." + file.getName() + ".part");
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(bytes);
            out.getFD().sync();
        } catch (IOException full) {
            Log.w("PhoneDesk", "could not write " + file.getName() + ": " + full.getMessage());
            part.delete();
            return false;
        }
        return part.renameTo(file);
    }

    /** The picture as the phone shows it on its little TV: 320 wide, as base64; null when there is none. */
    private static String thumb(File picture) {
        if (picture == null || !picture.isFile()) return null;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(picture.getPath(), options);
        if (options.outWidth <= 0) return null;
        options.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, options.outWidth / 320)));
        options.inJustDecodeBounds = false;
        Bitmap small = BitmapFactory.decodeFile(picture.getPath(), options);
        if (small == null) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        small.compress(Bitmap.CompressFormat.JPEG, 78, out);
        small.recycle();
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private static long megabytes(long bytes) {
        return bytes / (1024L * 1024L);
    }

    private static String label(Context context, String pkg) {
        try {
            CharSequence name = context.getPackageManager().getApplicationLabel(context.getPackageManager().getApplicationInfo(pkg, 0));
            return name.toString();
        } catch (Exception gone) {
            return pkg;
        }
    }

    // ----

    private static PortalHttp.Response ok(JSONObject out) throws JSONException {
        return PortalHttp.Response.json(200, out.put("ok", true).toString());
    }

    private static PortalHttp.Response fail(int status, String message) {
        return PortalHttp.Response.error(status, message);
    }
}
