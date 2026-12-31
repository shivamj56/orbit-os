package com.gathin.tvhome;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

/** Handles market://launch?id=<package> (Android TV Remote "launch app" by package name), which the
 *  stock launcher normally serves: opens the app's TV launch intent, then the phone launch intent. */
public class AppLaunchActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            Uri data = getIntent().getData();
            String pkg = data == null ? null : data.getQueryParameter("id");
            if (pkg != null) {
                Intent launch = getPackageManager().getLeanbackLaunchIntentForPackage(pkg);
                if (launch == null) launch = getPackageManager().getLaunchIntentForPackage(pkg);
                if (launch != null) startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            }
        } catch (ActivityNotFoundException | SecurityException ignored) {
        } finally {
            finish();
        }
    }

    /**
     * Orbit answers these links only where nobody else does: where the maker's home screen is switched off, or is gone.
     * Beside it (a TV set up without developer mode) there would be two answers, and Android would ask on the TV which one
     * to use each time a phone or Home Assistant opens an app. Asked again whenever Home starts.
     */
    static void answerWhenAlone(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            boolean other = false;
            Intent link = new Intent(Intent.ACTION_VIEW, Uri.parse("market://launch?id=" + ctx.getPackageName()));
            for (ResolveInfo r : pm.queryIntentActivities(link, PackageManager.MATCH_DEFAULT_ONLY)) {
                other |= !ctx.getPackageName().equals(r.activityInfo.packageName);
            }
            ComponentName own = new ComponentName(ctx, AppLaunchActivity.class);
            int want = other ? PackageManager.COMPONENT_ENABLED_STATE_DISABLED : PackageManager.COMPONENT_ENABLED_STATE_DEFAULT;
            if (pm.getComponentEnabledSetting(own) != want) pm.setComponentEnabledSetting(own, want, PackageManager.DONT_KILL_APP);
        } catch (RuntimeException refused) {
            Log.w("AppLaunch", "app links stay as they are", refused);
        }
    }
}
