package com.gathin.tvhome;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Word from the debugging shell. {@code phone_left}: Orbit Setup's Undo has put the TV back, and this Orbit Home stays, because
 * the TV's app store had brought it (SelfSetup). The other is the opt in to leaving the home helper while the screen is off.
 * {@code adb shell am broadcast -a com.gathin.tvhome.GUARD -n dev.shiv.orbit.home/com.gathin.tvhome.GuardConfig --ez guard_off_in_standby true}
 */
public class GuardConfig extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent.getBooleanExtra("phone_left", false)) {
            SelfSetup.phoneLeft(context);
            HomeKeyService.homeChanged();
        }
        if (intent.hasExtra("guard_off_in_standby")) {
            GuardKeep.setOffInStandby(context, intent.getBooleanExtra("guard_off_in_standby", false));
            GuardKeep.ensureHomeKey(context);
        }
        setResultData("guard_off_in_standby=" + GuardKeep.offInStandby(context));
    }
}
