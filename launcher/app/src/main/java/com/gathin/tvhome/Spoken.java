package com.gathin.tvhome;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityManager;

import java.util.Locale;

/**
 * The TV's screen reader (TalkBack) is on. It finds nothing in what Orbit draws by itself (the gallery, the panel, the strip
 * over a video, the recent apps), so Home is then the ordinary one with its dock, and the Settings button opens the TV's own
 * Settings: both are plain views that it reads.
 */
final class Spoken {

    private Spoken() {}

    static boolean on(Context context) {
        AccessibilityManager manager = context.getSystemService(AccessibilityManager.class);
        if (manager == null || !manager.isEnabled()) return false;
        for (AccessibilityServiceInfo info : manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_SPOKEN)) {
            if (info.getResolveInfo() == null || info.getResolveInfo().serviceInfo == null) continue;
            ApplicationInfo app = info.getResolveInfo().serviceInfo.applicationInfo;
            if (reads(app.packageName, (app.flags & ApplicationInfo.FLAG_SYSTEM) != 0)) return true;
        }
        return false;
    }

    /** Button mappers often say that they speak, too: only a reader that came with the TV counts, or TalkBack by its name. */
    static boolean reads(String pkg, boolean system) {
        return system || pkg.toLowerCase(Locale.ROOT).contains("talkback");
    }

    /** Read aloud, if somebody listens: for what comes up where the focus is not. */
    static void say(Context context, CharSequence words) {
        if (words == null || words.length() == 0 || !on(context)) return;
        AccessibilityEvent event = AccessibilityEvent.obtain(AccessibilityEvent.TYPE_ANNOUNCEMENT);
        // From no view: one that is not important to a reader would have its words dropped.
        event.setSource(null);
        event.setPackageName(context.getPackageName());
        event.setClassName(Spoken.class.getName());
        event.getText().add(words);
        try {
            context.getSystemService(AccessibilityManager.class).sendAccessibilityEvent(event);
        } catch (IllegalStateException justSwitchedOff) {
            // Nobody listens any more.
        }
    }

    /** A code digit by digit, not as a number. */
    static String digits(String code) {
        return code.replaceAll("\\s", "").replaceAll("(.)", "$1 ").trim();
    }
}
