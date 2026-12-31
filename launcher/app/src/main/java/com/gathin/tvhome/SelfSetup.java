package com.gathin.tvhome;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.NotificationManager;
import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Resources;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.accessibility.AccessibilityManager;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/**
 * Orbit Home put on the TV from the TV's own app store, without developer mode (phone/SPEC.md, "Without developer
 * mode"). What Orbit Setup does over the debugging connection only the person at the TV can do here, so the TV itself
 * shows the way ({@link SetupActivity}): what the helper is for, the one switch in the TV's Settings, the Home button,
 * and the phone.
 *
 * <p>On most Google TVs the maker's home screen stays Android's Home whatever is chosen. The helper then answers the
 * Home button, and brings Orbit Home when the maker's screen comes up by itself ({@link #redirect}). Where Android lets
 * the person choose, Orbit Home becomes Home for real ({@link #canBeHome}).
 */
final class SelfSetup {
    private static final String TAG = "SelfSetup";
    private static final String PREFS = "orbit_self_setup";
    /** When the person agreed to the helper; 0 or missing: not yet, or taken back. */
    private static final String KEY_AGREED = "agreed";
    /** What the Home button opens: {@link #ORBIT} or {@link #TV}. */
    private static final String KEY_HOME = "home";
    /** Orbit Setup on a phone, or a computer, set this TV up: nothing here applies. */
    private static final String KEY_BY_PHONE = "by_phone";
    /** The guide was seen through to its end, or left on purpose once the helper was on. */
    private static final String KEY_DONE = "done";
    /** Android itself opened Orbit for the Home button when it was last looked at ({@link #noteHome}). */
    private static final String KEY_WAS_HOME = "was_home";
    /** When the person went to the TV's Settings for the helper's switch; the guide goes on once it is on. */
    private static final String KEY_WAITING = "waiting";
    /** A guide that waits longer than this is forgotten: the helper that comes up then was switched on for something else. */
    private static final long WAITS_MS = 24L * 60 * 60 * 1000;
    /** Android starts a helper that is on within seconds of the app, and later than that while the TV itself starts. */
    private static final long STARTS_WITHIN_MS = 10_000L;

    static final String ORBIT = "orbit", TV = "tv";
    /** Android TV's and Google TV's own Settings; many makers' are these, with other colours. */
    private static final String TV_SETTINGS = "com.android.tv.settings";

    private SelfSetup() {}

    // ---- the rules (plain, for the JVM tests) ----

    /** A home screen Android knows: its package and class, whether it came with the TV, and its filter's priority. */
    static final class Candidate {
        final String pkg, cls;
        final boolean system;
        final int priority;

        Candidate(String pkg, String cls, boolean system, int priority) {
            this.pkg = pkg;
            this.cls = cls;
            this.system = system;
            this.priority = priority;
        }

        /** Android's own stand-in while the TV starts, and the makers' first-start screens: no home to go back to. */
        boolean real() {
            String c = cls == null ? "" : cls.toLowerCase(java.util.Locale.ROOT);
            String p = pkg == null ? "" : pkg.toLowerCase(java.util.Locale.ROOT);
            return !c.contains("fallbackhome") && !p.contains("setupwraith") && !p.contains("provision") && !p.equals("android");
        }
    }

    /**
     * The TV's own home screen among {@code all}: the one that is Home now ({@code now}, a package), else the maker's one
     * with the highest priority. Null when there is none but {@code own}.
     */
    static Candidate tvHomeOf(String own, String now, List<Candidate> all) {
        Candidate best = null;
        for (Candidate c : all) {
            if (c.pkg.equals(own) || !c.real()) continue;
            if (c.pkg.equals(now)) return c;
            if (best == null || (c.system && !best.system) || (c.system == best.system && c.priority > best.priority)) best = c;
        }
        return best;
    }

    /** The guide opens: only for somebody who opened Orbit like an app, on a TV where nothing has set it up. */
    static boolean offers(boolean openedLikeAnApp, boolean isHome, boolean helperOn, boolean byPhone, boolean trial) {
        return openedLikeAnApp && !isHome && !helperOn && !byPhone && !trial;
    }

    /** A way through the TV's Settings: the words for {@code names}, null standing for Orbit's own name; null if one is not known. */
    static List<String> trailOf(String own, Function<String, String> words, String... names) {
        List<String> trail = new ArrayList<>();
        for (String name : names) {
            String word = name == null ? own : words.apply(name);
            if (word == null || word.isEmpty()) return null;
            trail.add(word);
        }
        return trail;
    }

    /**
     * The helper was switched on before anybody read what it does: somebody found it in the TV's Settings first. An app store's
     * Orbit Home then waits for the yes; where a phone or a computer sets the TV up, that is where it was asked for.
     */
    static boolean waitsForYes(boolean fromStore, boolean agreed, boolean byPhone) {
        return fromStore && !agreed && !byPhone;
    }

    /** What Android itself opens for the Home button, looked at again: "" while there is nothing to learn from it. */
    static String homeSeen(boolean isHome, boolean wasHome) {
        // Chosen in Android's own Settings, once for Orbit and once against it. A TV that never let Orbit be Home tells nothing.
        return isHome ? ORBIT : wasHome ? TV : "";
    }

    /** {@code pkg}'s service {@code cls} is in the list that Android keeps of those switched on, each as package/class or package/.Class. */
    static boolean listed(String enabled, String pkg, String cls) {
        if (enabled == null) return false;
        for (String one : enabled.split(":")) {
            int slash = one.indexOf('/');
            if (slash < 0 || !one.substring(0, slash).equals(pkg)) continue;
            String name = one.substring(slash + 1);
            if (name.equals(cls) || name.startsWith(".") && (pkg + name).equals(cls)) return true;
        }
        return false;
    }

    // ---- this TV ----

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Home was opened with {@code intent}: true when the guide should come up instead. */
    static boolean offer(Context ctx, Intent intent, TrialMode.State trial) {
        if (intent == null) return false;
        boolean likeAnApp = intent.hasCategory(Intent.CATEGORY_LEANBACK_LAUNCHER) || intent.hasCategory(Intent.CATEGORY_LAUNCHER);
        return likeAnApp && offers(true, TrialMode.isHome(ctx), helperOn(ctx) && !needsYes(ctx) && !asleep(ctx),
                prefs(ctx).getBoolean(KEY_BY_PHONE, false), trial != TrialMode.State.NONE);
    }

    /** Orbit Setup's own start of Home (TrialMode.EXTRA_SET_UP): from now on the phone or the computer looks after this TV. */
    static void setUpByPhone(Context ctx) {
        if (!prefs(ctx).getBoolean(KEY_BY_PHONE, false)) prefs(ctx).edit().putBoolean(KEY_BY_PHONE, true).commit();
        HomeKeyService.yesGiven();
    }

    /** Orbit Setup's Undo went over this TV and left Orbit Home on it: what was chosen on the TV counts again. */
    static void phoneLeft(Context ctx) {
        prefs(ctx).edit().remove(KEY_BY_PHONE).commit();
    }

    /** The person read what the helper does, and agreed. */
    static void agree(Context ctx) {
        prefs(ctx).edit().putLong(KEY_AGREED, System.currentTimeMillis()).putString(KEY_HOME, ORBIT).putBoolean(KEY_BY_PHONE, false).commit();
        HomeKeyService.yesGiven();
    }

    /** "Not now", on the page that asks: a yes given a moment before no longer counts. */
    static void notAgreed(Context ctx) {
        prefs(ctx).edit().remove(KEY_AGREED).remove(KEY_WAITING).commit();
    }

    static boolean agreed(Context ctx) {
        return prefs(ctx).getLong(KEY_AGREED, 0L) != 0L;
    }

    /** {@link #waitsForYes} on this TV: until then the helper does nothing at all (HomeKeyService.loadConfig). */
    static boolean needsYes(Context ctx) {
        return waitsForYes(store(ctx) != null, agreed(ctx), prefs(ctx).getBoolean(KEY_BY_PHONE, false));
    }

    /** The helper opens the phone's door, and shows what is playing, from Android 13 on. Before it, it answers the Home button. */
    static boolean withPhone() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
    }

    /** This TV was set up here, on the TV itself: the phone then offers what works without developer mode. */
    static boolean on(Context ctx) {
        return agreed(ctx) && !prefs(ctx).getBoolean(KEY_BY_PHONE, false);
    }

    static void done(Context ctx) {
        prefs(ctx).edit().putBoolean(KEY_DONE, true).apply();
    }

    static boolean isDone(Context ctx) {
        return prefs(ctx).getBoolean(KEY_DONE, false);
    }

    /** The person goes to the TV's Settings for the switch. Kept outside this process: a small TV ends it meanwhile. */
    static void waitForHelper(Context ctx) {
        prefs(ctx).edit().putLong(KEY_WAITING, System.currentTimeMillis()).commit();
    }

    /** The helper is up, or the guide goes on without it: true if the guide waited for that. */
    static boolean waited(Context ctx) {
        long since = prefs(ctx).getLong(KEY_WAITING, 0L);
        if (since == 0L) return false;
        prefs(ctx).edit().remove(KEY_WAITING).apply();
        long ago = System.currentTimeMillis() - since;
        return ago > -WAITS_MS && ago < WAITS_MS;
    }

    /**
     * Android's own Settings may have changed the home screen since: chosen there, it counts like a choice made here. True when
     * it did.
     */
    static boolean noteHome(Context ctx) {
        SharedPreferences prefs = prefs(ctx);
        boolean is = TrialMode.isHome(ctx), was = prefs.getBoolean(KEY_WAS_HOME, false);
        if (is == was) return false;
        prefs.edit().putBoolean(KEY_WAS_HOME, is).putString(KEY_HOME, homeSeen(is, was)).commit();
        return true;
    }

    /** What Home opens now. */
    static String home(Context ctx) {
        return TrialMode.isHome(ctx) || ORBIT.equals(prefs(ctx).getString(KEY_HOME, ORBIT)) ? ORBIT : TV;
    }

    /** The person chose the TV's own home screen again: the helper stays on for the phone, and leaves the Home button alone. */
    static boolean leavesHome(Context ctx) {
        return on(ctx) && TV.equals(home(ctx));
    }

    static void chooseHome(Context ctx, String home) {
        prefs(ctx).edit().putString(KEY_HOME, TV.equals(home) ? TV : ORBIT).commit();
    }

    /** The TV's own home screen, or null on a TV that has none (or none that Android shows this app). */
    static Candidate tvHome(Context ctx) {
        PackageManager pm = ctx.getPackageManager();
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        List<Candidate> all = new ArrayList<>();
        for (ResolveInfo r : pm.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY)) {
            boolean system = (r.activityInfo.applicationInfo.flags & android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0;
            all.add(new Candidate(r.activityInfo.packageName, r.activityInfo.name, system, r.priority));
        }
        ResolveInfo now = pm.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY);
        return tvHomeOf(ctx.getPackageName(), now == null ? "" : now.activityInfo.packageName, all);
    }

    /**
     * The package whose home screen the helper answers for (Config.stockHomeRedirect): the TV's own one, on a TV that was
     * set up here and whose Home button opens Orbit. "" where Android itself opens Orbit, or a phone set the TV up.
     */
    static String redirect(Context ctx) {
        if (!on(ctx) || !ORBIT.equals(prefs(ctx).getString(KEY_HOME, ORBIT)) || TrialMode.isHome(ctx)) return "";
        Candidate tv = tvHome(ctx);
        return tv == null ? "" : tv.pkg;
    }

    /**
     * Android lets the person make Orbit the home screen for good. Not where the maker's one ranks above every other app's
     * (Google TV's does): the question would come, and change nothing.
     */
    static boolean canBeHome(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || TrialMode.isHome(ctx)) return false;
        // To try the way of a Google TV on any other: adb shell setprop log.tag.OrbitNoHomeRole VERBOSE
        if (Log.isLoggable("OrbitNoHomeRole", Log.VERBOSE)) return false;
        Candidate tv = tvHome(ctx);
        if (tv != null && tv.priority > 0) return false;
        RoleManager roles = ctx.getSystemService(RoleManager.class);
        return roles != null && roles.isRoleAvailable(RoleManager.ROLE_HOME) && !roles.isRoleHeld(RoleManager.ROLE_HOME);
    }

    /** Android's own question for {@link #canBeHome}. */
    @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
    static Intent askToBeHome(Context ctx) {
        return ctx.getSystemService(RoleManager.class).createRequestRoleIntent(RoleManager.ROLE_HOME);
    }

    /**
     * The helper is switched on in the TV's Settings; it may still be starting, or asleep. Read from the setting itself:
     * AccessibilityManager lists only the helpers that run.
     */
    static boolean helperOn(Context ctx) {
        return listed(Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES),
                ctx.getPackageName(), HomeKeyService.class.getName());
    }

    /** On in the TV's Settings, and Android has had the time to start it: the TV does not run it. */
    static boolean asleep(Context ctx) {
        long now = SystemClock.elapsedRealtime();
        return helperOn(ctx) && !HomeKeyService.isUp() && now > HomeKeyService.BOOT_WINDOW_MS
                && now - Process.getStartElapsedRealtime() > STARTS_WITHIN_MS;
    }

    /**
     * As the guide opens: only the helper stays on the list in the TV's Settings, which takes a moment to notice. The other
     * service, for a remote's Inputs button (InputKeyService), is for TVs that were set up from a computer.
     */
    static void showOnlyTheHelper(Context ctx) {
        AccessibilityManager am = ctx.getSystemService(AccessibilityManager.class);
        ComponentName inputs = new ComponentName(ctx, InputKeyService.class);
        if (am != null) {
            for (AccessibilityServiceInfo info : am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
                if (inputs.equals(ComponentName.unflattenFromString(info.getId()))) return;
            }
        }
        try {
            ctx.getPackageManager().setComponentEnabledSetting(inputs, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        } catch (IllegalArgumentException none) {
            // The app store's build has no such service (src/play/AndroidManifest.xml).
        } catch (RuntimeException refused) {
            Log.w(TAG, "the Inputs helper stays on the list", refused);
        }
    }

    /** The TV's page with the helper's switch; null on a TV that has none to open. */
    static Intent helperSettings(Context ctx) {
        return usable(ctx, SystemSettings.intent(ctx, Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    /** What is playing: Android shows it only to an app with notification access. */
    static boolean seesPlaying(Context ctx) {
        NotificationManager notices = ctx.getSystemService(NotificationManager.class);
        return notices != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1
                && notices.isNotificationListenerAccessGranted(new ComponentName(ctx, GuardRevival.class));
    }

    /** The TV's page for notification access, or the one that leads there; null where the TV has none. */
    static Intent playingSettings(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Intent own = usable(ctx, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(ctx, GuardRevival.class).flattenToString()));
            if (own != null) return own;
        }
        Intent list = usable(ctx, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
        return list != null && playingTrail(ctx) != null ? new Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS) : list;
    }

    /**
     * From the page that {@link #playingSettings} opens to the switch, in the words of the TV's own Settings; null where that
     * page has the switch on it. Google TV's Settings (two panels, Android 12 and later) open the page for notification access
     * with the focus nowhere when an app asks for it, and no key of the remote gets it onto a switch: seen on Google's own image
     * of Android 14. Reached from Settings' own page of the apps, the same page works.
     */
    static List<String> playingTrail(Context ctx) {
        Resources words = settingsWords(ctx, Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        if (words == null || words.getIdentifier("two_panel_settings_fragment", "layout", TV_SETTINGS) == 0
                || !TV_SETTINGS.equals(packageFor(ctx, Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS))) return null;
        return trail(ctx, words, "special_access", "manage_notification_access_title", null);
    }

    /** The same for {@link #helperSettings}: the part of the list that has the helper, the helper, and its switch. */
    static List<String> helperTrail(Context ctx) {
        Resources words = settingsWords(ctx, Settings.ACTION_ACCESSIBILITY_SETTINGS);
        return words == null ? null : trail(ctx, words, "accessibility_services_category_title", null, "system_accessibility_status");
    }

    private static List<String> trail(Context ctx, Resources words, String... names) {
        return trailOf(ctx.getString(R.string.app_name), name -> {
            int id = words.getIdentifier(name, "string", TV_SETTINGS);
            return id == 0 ? null : words.getString(id);
        }, names);
    }

    /** The texts of Android TV's own Settings, in the TV's language, where they answer {@code action}; null on a TV with others. */
    private static Resources settingsWords(Context ctx, String action) {
        if (!TV_SETTINGS.equals(packageFor(ctx, action))) return null;
        try {
            return ctx.getPackageManager().getResourcesForApplication(TV_SETTINGS);
        } catch (PackageManager.NameNotFoundException hidden) {
            return null;
        }
    }

    private static String packageFor(Context ctx, String action) {
        ResolveInfo found = ctx.getPackageManager().resolveActivity(new Intent(action), PackageManager.MATCH_DEFAULT_ONLY);
        return found == null ? null : found.activityInfo.packageName;
    }

    private static Intent usable(Context ctx, Intent intent) {
        if (intent.getComponent() != null) return intent;
        ResolveInfo found = ctx.getPackageManager().resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY);
        return found == null || found.activityInfo.name.contains("CTSDummy") ? null : intent;
    }

    /** The app store this Orbit Home came from, or null: a phone or a computer installed it. */
    static String store(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            String from = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? pm.getInstallSourceInfo(ctx.getPackageName()).getInstallingPackageName() : pm.getInstallerPackageName(ctx.getPackageName());
            return isStore(from) ? from : null;
        } catch (PackageManager.NameNotFoundException | RuntimeException unknown) {
            return null;
        }
    }

    /** Installers that keep an app up to date by themselves. The debugging shell and Android's own installer do not. */
    static boolean isStore(String installer) {
        return installer != null && (installer.equals("com.android.vending") || installer.equals("com.amazon.venezia"));
    }
}
