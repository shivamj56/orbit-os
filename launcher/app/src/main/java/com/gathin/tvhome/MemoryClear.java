package com.gathin.tvhome;

import android.accessibilityservice.AccessibilityService;
import android.app.ActivityManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Resources;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Clear all, from the recent apps: the apps left running behind are closed and their memory comes back, as on a phone.
 * Android 14 lets no app close another (killBackgroundProcesses reaches only the caller's own), so this does what a person
 * would: each app's page in Settings, its Force stop, its OK, one after the other, behind the recent apps' own cover. About
 * a second an app. The apps then start from nothing next time, and stay asleep at boot until they are opened again.
 */
final class MemoryClear {

    interface Listener {
        /** Which app it is on, counting from 1, for the cover's line. */
        void onProgress(int done, int total, String label);

        void onDone(int closed, long freeMb);
    }

    private static final long LOOK_MS = 120L, PAGE_MS = 3000L, DIALOG_MS = 2000L;
    /** What the Settings of a TV (com.android.tv.settings) and of plain Android call their Force stop and its OK. */
    private static final String[] SETTINGS = {"com.android.tv.settings", "com.android.settings"};
    private static final String[] FORCE_STOP = {"device_apps_app_management_force_stop", "force_stop"};
    private static final String[] OK = {"settings_ok", "settings_confirm", "dlg_ok", "okay"};

    private final AccessibilityService service;
    /** The buttons as they read on this TV, in the language it is set to. */
    private Set<String> forceStop = Collections.emptySet(), ok = Collections.emptySet();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<String> left = new ArrayList<>();
    private Listener listener;
    private int total, closed;
    private long stepUntil;
    private boolean running;

    MemoryClear(AccessibilityService service) {
        this.service = service;
    }

    boolean running() {
        return running;
    }

    void clear(List<String> packages, Listener listener) {
        if (running) return;
        running = true;
        this.listener = listener;
        left.clear();
        left.addAll(packages);
        // Not the Settings themselves: the way leads through them, and their own Force stop would take the page away.
        left.removeAll(java.util.Arrays.asList(SETTINGS));
        total = left.size();
        closed = 0;
        forceStop = words(FORCE_STOP, "force stop");
        ok = words(OK, "ok");
        ok.add(service.getString(android.R.string.ok).trim().toLowerCase(Locale.ROOT));
        nextApp();
    }

    /** These texts of the TV's own Settings, as it shows them now; and the English one, for a Settings that names them otherwise. */
    private Set<String> words(String[] names, String english) {
        Set<String> out = new HashSet<>();
        out.add(english);
        for (String app : SETTINGS) {
            try {
                Resources texts = service.getPackageManager().getResourcesForApplication(app);
                for (String name : names) {
                    int id = texts.getIdentifier(name, "string", app);
                    if (id != 0) out.add(texts.getString(id).trim().toLowerCase(Locale.ROOT));
                }
            } catch (PackageManager.NameNotFoundException | Resources.NotFoundException notHere) {
                // The other one, or English.
            }
        }
        return out;
    }

    void cancel() {
        main.removeCallbacksAndMessages(null);
        running = false;
    }

    private void nextApp() {
        if (left.isEmpty()) {
            finish();
            return;
        }
        String pkg = left.remove(0);
        listener.onProgress(total - left.size(), total, label(pkg));
        try {
            service.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        } catch (RuntimeException noSettings) {
            nextApp();
            return;
        }
        stepUntil = SystemClock.uptimeMillis() + PAGE_MS;
        main.postDelayed(() -> pressForceStop(pkg), LOOK_MS * 2);
    }

    /** Finds the app's Force stop and presses it; a greyed one means the app is not running at all. */
    private void pressForceStop(String pkg) {
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        // The page of the app before may still stand there, with its Force stop greyed by now: this one names its own app. One
        // that names none is taken as it is after a while.
        boolean here = find(root, namesOf(pkg)) != null || SystemClock.uptimeMillis() > stepUntil - PAGE_MS / 2;
        AccessibilityNodeInfo button = here ? find(root, forceStop) : null;
        if (button == null) {
            if (SystemClock.uptimeMillis() < stepUntil) main.postDelayed(() -> pressForceStop(pkg), LOOK_MS);
            else nextApp();
            return;
        }
        if (!button.isEnabled() || !click(button)) {
            nextApp();
            return;
        }
        stepUntil = SystemClock.uptimeMillis() + DIALOG_MS;
        main.postDelayed(() -> confirm(pkg, button), LOOK_MS * 2);
    }

    /** The "Force stop?" question: its OK. */
    private void confirm(String pkg, AccessibilityNodeInfo first) {
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        AccessibilityNodeInfo yes = find(root, ok);
        // On some firmware the question has no OK of its own but a second Force stop. Only then: on Google's own Settings the
        // question's heading reads the same.
        if (yes == null) yes = find(root, forceStop);
        // Not the button that asked, where the question's own reads the same.
        if (yes != null && !yes.equals(first)) {
            if (click(yes)) closed++;
            main.postDelayed(this::nextApp, LOOK_MS * 2);
            return;
        }
        if (SystemClock.uptimeMillis() < stepUntil) main.postDelayed(() -> confirm(pkg, first), LOOK_MS);
        else nextApp();
    }

    private void finish() {
        running = false;
        ActivityManager am = service.getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        long free = -1L;
        if (am != null) {
            am.getMemoryInfo(info);
            free = info.availMem / (1024L * 1024L);
        }
        listener.onDone(closed, free);
    }

    private Set<String> namesOf(String pkg) {
        return new HashSet<>(java.util.Arrays.asList(pkg.toLowerCase(Locale.ROOT), label(pkg).trim().toLowerCase(Locale.ROOT)));
    }

    private String label(String pkg) {
        try {
            return service.getPackageManager().getApplicationLabel(service.getPackageManager().getApplicationInfo(pkg, 0)).toString();
        } catch (Exception gone) {
            return pkg;
        }
    }

    private static boolean click(AccessibilityNodeInfo node) {
        AccessibilityNodeInfo button = pressable(node);
        return (button != null ? button : node).performAction(AccessibilityNodeInfo.ACTION_CLICK);
    }

    /** The node itself, or what it is written on; null for a heading. */
    private static AccessibilityNodeInfo pressable(AccessibilityNodeInfo node) {
        for (AccessibilityNodeInfo n = node; n != null; n = n.getParent()) {
            if (n.isClickable()) return n;
        }
        return null;
    }

    /**
     * The first node whose own text is one of these, ignoring case, breadth first: one that can be pressed before any other. A
     * greyed Force stop may be neither, and is still the answer.
     */
    private static AccessibilityNodeInfo find(AccessibilityNodeInfo root, Set<String> texts) {
        if (root == null) return null;
        AccessibilityNodeInfo other = null;
        List<AccessibilityNodeInfo> queue = new ArrayList<>();
        queue.add(root);
        for (int i = 0; i < queue.size() && i < 600; i++) {
            AccessibilityNodeInfo n = queue.get(i);
            CharSequence t = n.getText();
            if (t != null) {
                String s = t.toString().trim().toLowerCase(Locale.ROOT);
                if (texts.contains(s)) {
                    if (pressable(n) != null) return n;
                    if (other == null) other = n;
                }
            }
            for (int k = 0; k < n.getChildCount(); k++) {
                AccessibilityNodeInfo child = n.getChild(k);
                if (child != null) queue.add(child);
            }
        }
        return other;
    }

    /** What is free right now, for the recent apps' Clear all button. */
    static long freeMb(AccessibilityService service) {
        ActivityManager am = service.getSystemService(ActivityManager.class);
        if (am == null) return -1L;
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(info);
        return info.availMem / (1024L * 1024L);
    }
}
