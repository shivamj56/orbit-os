package com.gathin.tvhome;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * How Home looks, as a person chose it from the phone (PhoneDesk, /api/look): its layout, and the picture behind it. The
 * choices are kept beside those of Launcher settings, so a theme pushed from a computer clears all of them alike; each
 * layout is a set of values Config already knows.
 */
final class Look {
    /**
     * The curved gallery; and the ordinary Home three ways: the focused app's own picture large behind its dock, the dock
     * alone low on the screen, or every app at once.
     */
    static final String ORBIT = "orbit", CINEMA = "cinema", DOCK = "dock", GRID = "grid";
    static final String LAYOUT_KEY = "layout", DIM_KEY = "wallpaper_dim_choice";
    /** The picture a phone sent, in the theme's own folder of wallpapers. */
    static final String PICTURE = "orbit-phone.jpg";
    /** How dark a picture is made at first, in percent, so that names and the clock read on it. */
    static final int DIM = 40, DIM_MOST = 80;

    private Look() {}

    static SharedPreferences choices(Context context) {
        return context.getSharedPreferences(Config.SETTINGS_NAME, Context.MODE_PRIVATE);
    }

    /** What this TV can show: the gallery's shaders need Android 13. */
    static List<String> layouts(Context context) {
        List<String> out = new ArrayList<>();
        if (galleryHere(context)) out.add(ORBIT);
        out.add(CINEMA);
        out.add(DOCK);
        out.add(GRID);
        return out;
    }

    private static boolean galleryHere(Context context) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && context.getResources().getBoolean(R.bool.gallery_home);
    }

    static String layout(Context context) {
        String chosen = choices(context).getString(LAYOUT_KEY, "");
        if (!layouts(context).contains(chosen)) chosen = galleryHere(context) ? ORBIT : DOCK;
        // The gallery is one drawn picture, with nothing in it for a screen reader (Spoken).
        return ORBIT.equals(chosen) && Spoken.on(context) ? DOCK : chosen;
    }

    /** True while Home is the curved gallery. */
    static boolean gallery(Context context) {
        return ORBIT.equals(layout(context));
    }

    static File picture(Context context) {
        File dir = Config.dir(context);
        return dir == null ? null : new File(new File(dir, ThemeFiles.WALLPAPERS), PICTURE);
    }

    /** One choice, and Home shows it: at once when it is in front, else when it comes back. */
    static void changed(Context context, SharedPreferences.Editor choice) {
        SharedPreferences choices = choices(context);
        choice.putLong(Config.SETTINGS_REVISION_KEY, choices.getLong(Config.SETTINGS_REVISION_KEY, 0) + 1).commit();
        MainActivity.lookChanged();
    }
}
