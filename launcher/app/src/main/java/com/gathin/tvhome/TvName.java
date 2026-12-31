package com.gathin.tvhome;

import android.content.Context;
import android.provider.Settings;

/** The name this TV has in its own Settings ("Family room"), which phones and headphones see too. */
final class TvName {

    private TvName() {
    }

    /** Null when the TV has none. */
    static String or(Context context, String otherwise) {
        try {
            String name = Settings.Global.getString(context.getContentResolver(), Settings.Global.DEVICE_NAME);
            return name != null && !name.trim().isEmpty() ? name.trim() : otherwise;
        } catch (RuntimeException unreadable) {
            return otherwise;
        }
    }

    /** To be shown on the TV itself. */
    static String of(Context context) {
        return Words.name(or(context, "TV"));
    }
}
