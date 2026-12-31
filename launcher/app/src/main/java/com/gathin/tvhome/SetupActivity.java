package com.gathin.tvhome;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.lang.ref.WeakReference;
import java.util.List;
import java.util.Locale;

/**
 * The guide on the TV for an Orbit Home that came from the TV's app store (SelfSetup): what the helper is for and a yes to
 * it, its switch in the TV's Settings, the Home button, the phone, and what is playing. One thing on each screen, and every
 * one but the yes can be left for later. Nothing here changes the TV: each switch is Android's own, and the person presses it.
 *
 * <p>The screen that asks for the yes is Google Play's "prominent disclosure" for the accessibility API: on its own, before the
 * switch, with what the helper sees and what it is used for, and a No that leaves Orbit usable. If the helper ever does more,
 * that text and the declaration in Play Console change with it (docs/play-tv.md).
 */
public final class SetupActivity extends Activity {

    private static final String TAG = "SetupActivity";
    private static final String STATE_STEP = "step", STATE_ASKED = "asked";
    /** Where a phone gets Orbit: the project's page, with both stores. */
    static final String PHONE_APP = "https://orbit-os-tv.vercel.app/";
    /** The privacy policy, to be typed: few TVs have a browser. Also in the Control Center, under Orbit. */
    static final String PRIVACY = "orbit-os-tv.vercel.app/privacy.html";
    /** An enabled helper that has not come up by then is asleep: the TV lists it, and does not run it. */
    private static final long WAKE_MS = 6_000L;
    private static final long PRAISE_MS = 1_700L;
    /** Getting the app onto a phone takes longer than the TV waits with its screensaver. Not for ever: a picture that stands burns in. */
    private static final long STAYS_ON_MS = 30 * 60_000L;

    enum Step { WELCOME, HELPER, SWITCH, ASLEEP, HOME, HOME_ASK, PHONE, PLAYING, READY }

    /** Room round the words: while they fade in they are one layer, and it would cut the button that grows under the focus. */
    private static final float EDGE = 14f;
    private static WeakReference<SetupActivity> alive = new WeakReference<>(null);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private SetupScene scene;
    private LinearLayout column;
    private Step step = Step.WELCOME;
    private boolean resumed, askedSettings, praising, rtl;
    /** The TV has no accessibility page that an app could open. */
    private boolean noPage;
    private float unit;
    private final Runnable look = this::look;
    private final Runnable screenMaySleep = () -> getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    private final Runnable readAloud = this::readAloud;

    // ---- what the helper tells the guide (all on the main thread) ----

    /** The helper came up: the guide goes on, and comes back first if the person left it for the switch. */
    static void helperUp(Context context) {
        SetupActivity guide = alive.get();
        boolean waited = SelfSetup.waited(context);
        if (guide != null && guide.resumed) {
            guide.look();
            return;
        }
        if (!waited) return;
        try {
            context.startActivity(new Intent(context, SetupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } catch (RuntimeException e) {
            Log.w(TAG, "the guide could not come back by itself", e);
        }
    }

    /** Notification access was given: the guide goes on, and comes back first if the person left it for the switch. */
    static void playingUp(Context context) {
        SetupActivity guide = alive.get();
        if (guide == null || guide.step != Step.PLAYING || guide.isFinishing()) return;
        if (guide.resumed) {
            guide.look();
            return;
        }
        if (!guide.askedSettings) return;
        try {
            context.startActivity(new Intent(context, SetupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } catch (RuntimeException e) {
            Log.w(TAG, "the guide could not come back by itself", e);
        }
    }

    /** The helper was switched on in the TV's Settings before anybody was asked: the guide opens at what it is for. */
    static void askFirst(Context context) {
        SetupActivity guide = alive.get();
        if (guide != null && guide.resumed) return;
        try {
            context.startActivity(new Intent(context, SetupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } catch (RuntimeException e) {
            Log.w(TAG, "the guide could not open by itself", e);
        }
    }

    /** The guide is in front, at "Press Home on your remote". */
    static boolean waitsForHome() {
        // A second press while "It works" stands there, too: it would open Orbit over the rest of the guide.
        SetupActivity guide = alive.get();
        return guide != null && guide.resumed && guide.step == Step.HOME;
    }

    /** The Home button was pressed, or the TV's own home screen came up: true when the guide was waiting for just that. */
    static boolean homePressed(Context context) {
        SetupActivity guide = alive.get();
        if (guide == null || guide.step != Step.HOME || guide.isFinishing()) return false;
        if (!guide.resumed) {
            context.startActivity(new Intent(context, SetupActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        }
        guide.praise(SetupScene.Show.HOME_DONE, Words.t("It works"));
        return true;
    }

    /** The digits for a phone that asks: at the phone's step the guide has the room for them. True when it shows them. */
    static boolean takesCode(String code) {
        SetupActivity guide = alive.get();
        if (guide == null || !guide.resumed || guide.step != Step.PHONE || guide.praising) return false;
        guide.scene.setCode(code);
        guide.scene.show(SetupScene.Show.CODE);
        return true;
    }

    /** The digits are used, or too old. */
    static void codeGone() {
        SetupActivity guide = alive.get();
        if (guide != null && guide.step == Step.PHONE && !guide.praising) guide.scene.show(SetupScene.Show.PHONE);
    }

    /** A phone was paired. */
    static void phonePaired() {
        SetupActivity guide = alive.get();
        if (guide != null && guide.step == Step.PHONE && !guide.isFinishing()) guide.praise(SetupScene.Show.READY, Words.t("Your phone is paired"));
    }

    // ---- the screen ----

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(LauncherLocale.wrap(base));
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Words.init(this);
        SelfSetup.showOnlyTheHelper(this);
        alive = new WeakReference<>(this);
        if (state != null) {
            step = Step.valueOf(state.getString(STATE_STEP, Step.WELCOME.name()));
            askedSettings = state.getBoolean(STATE_ASKED);
        } else if (SelfSetup.needsYes(this)) {
            // Straight to what the helper is for, when it is on already.
            if (HomeKeyService.isUp()) step = Step.HELPER;
        } else if (HomeKeyService.isUp()) {
            step = Step.HOME;
            homeIsOrbits();
        } else if (SelfSetup.agreed(this)) {
            step = SelfSetup.asleep(this) ? Step.ASLEEP : Step.SWITCH;
        }
        rtl = TextUtils.getLayoutDirectionFromLocale(getResources().getConfiguration().getLocales().get(0)) == View.LAYOUT_DIRECTION_RTL;
        unit = getResources().getDisplayMetrics().widthPixels / 1280f;
        root = new FrameLayout(this);
        // A button grows a little under the focus, over the edge of its column.
        root.setClipChildren(false);
        scene = new SetupScene(this, rtl);
        root.addView(scene, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // The whole screen, also where Android would keep a strip of it for itself.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            android.view.WindowManager.LayoutParams window = getWindow().getAttributes();
            window.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            getWindow().setAttributes(window);
            getWindow().setDecorFitsSystemWindows(false);
        }
        setContentView(root);
        draw(false);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString(STATE_STEP, step.name());
        out.putBoolean(STATE_ASKED, askedSettings);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        alive = new WeakReference<>(this);
        look();
    }

    @Override
    protected void onPause() {
        super.onPause();
        resumed = false;
        handler.removeCallbacks(look);
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Home, or another app, over a step that waits for nothing: the guide is over, and Orbit goes on without it. Not a TV
        // that was switched off meanwhile.
        android.os.PowerManager power = getSystemService(android.os.PowerManager.class);
        if (!isChangingConfigurations() && (step == Step.PHONE || step == Step.READY) && (power == null || power.isInteractive())) finish();
    }

    @Override
    protected void onDestroy() {
        if (alive.get() == this) alive = new WeakReference<>(null);
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    /** Back in front: what the person changed in the TV's Settings meanwhile. */
    private void look() {
        handler.removeCallbacks(look);
        if (praising) return;
        switch (step) {
            case SWITCH:
            case ASLEEP:
                if (HomeKeyService.isUp()) {
                    SelfSetup.waited(this);
                    go(SelfSetup.canBeHome(this) ? Step.HOME_ASK : Step.HOME);
                } else if (SelfSetup.helperOn(this)) {
                    // On in the Settings: Android starts it now, or the TV has put it to sleep.
                    if (step == Step.SWITCH) handler.postDelayed(this::asleep, WAKE_MS);
                    handler.postDelayed(look, 500L);
                } else if (askedSettings && step == Step.SWITCH) {
                    draw(false);
                }
                break;
            case HOME_ASK:
                if (TrialMode.isHome(this)) praise(SetupScene.Show.HOME_DONE, Words.t("It works"));
                break;
            case PLAYING:
                if (SelfSetup.seesPlaying(this)) go(Step.READY);
                break;
            default:
                break;
        }
    }

    private void asleep() {
        if (step == Step.SWITCH && !HomeKeyService.isUp() && SelfSetup.helperOn(this)) go(Step.ASLEEP);
    }

    private void go(Step next) {
        if (step == next) return;
        step = next;
        askedSettings = false;
        if (next == Step.HOME || next == Step.HOME_ASK) homeIsOrbits();
        draw(true);
    }

    /** What the next page says: from now on, Home opens Orbit. Also where the TV's own home screen had been chosen again before. */
    private void homeIsOrbits() {
        SelfSetup.chooseHome(this, SelfSetup.ORBIT);
        HomeKeyService.homeChanged();
    }

    /** The step is done: a word about it, then the next one by itself. */
    private void praise(SetupScene.Show show, String word) {
        if (praising) return;
        praising = true;
        scene.show(show);
        TextView title = column.findViewWithTag("title");
        if (title != null) title.setText(word);
        for (int i = 0; i < column.getChildCount(); i++) {
            View v = column.getChildAt(i);
            if (v != title && !"brand".equals(v.getTag())) v.animate().alpha(0f).setDuration(180L).start();
        }
        handler.postDelayed(() -> {
            praising = false;
            next();
        }, PRAISE_MS);
    }

    /** The step after this one; the last is Orbit itself. */
    private void next() {
        switch (step) {
            case WELCOME:
                go(Step.HELPER);
                break;
            case HELPER:
                go(Step.SWITCH);
                break;
            case HOME:
            case HOME_ASK:
                if (!SelfSetup.withPhone()) {
                    go(Step.READY);
                    break;
                }
                if (!PhonePortal.anyPaired(this)) {
                    go(Step.PHONE);
                    break;
                }
                // The phone was quicker: it paired as soon as the helper was on.
                // fall through
            case PHONE:
                go(SelfSetup.seesPlaying(this) || SelfSetup.playingSettings(this) == null ? Step.READY : Step.PLAYING);
                break;
            case PLAYING:
                go(Step.READY);
                break;
            default:
                openOrbit();
                break;
        }
    }

    private void openOrbit() {
        if (HomeKeyService.isUp()) SelfSetup.done(this);
        // Started like an app where the TV's own home screen stays Android's Home (HomeKeyService.openHome).
        startActivity(new Intent(this, MainActivity.class).addCategory(Intent.CATEGORY_HOME)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED));
        finish();
    }

    @Override
    public void onBackPressed() {
        if (praising) return;
        switch (step) {
            case WELCOME:
                super.onBackPressed();
                break;
            case HELPER:
                go(Step.WELCOME);
                break;
            case SWITCH:
            case ASLEEP:
                go(Step.HELPER);
                break;
            default:
                next();
                break;
        }
    }

    // ---- one step's words and buttons ----

    private void draw(boolean moving) {
        LinearLayout old = column;
        int edge = px(EDGE), width = Math.round(560 * unit) + 2 * edge, room = Math.round(610 * unit) + 2 * edge;
        // Everything the helper does is read on one screen, with the buttons under it. In long languages the same words are a little
        // smaller; before they get too small to be read from a sofa they take more of the screen, and the picture stands back.
        boolean fits = fit(1f, 0.8f, width, room);
        if (!fits) {
            width = Math.round(800 * unit) + 2 * edge;
            fit(1f, 0.55f, width, room);
        }
        scene.animate().alpha(fits ? 1f : 0.16f).setDuration(moving ? 320L : 0L).start();
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER_VERTICAL | (rtl ? Gravity.RIGHT : Gravity.LEFT));
        lp.leftMargin = lp.rightMargin = Math.round(76 * unit) - edge;
        root.addView(column, lp);
        if (old != null) root.removeView(old);
        if (moving) {
            column.setAlpha(0f);
            column.setTranslationX((rtl ? -26 : 26) * unit);
            column.animate().alpha(1f).translationX(0f).setDuration(320L).setInterpolator(new android.view.animation.DecelerateInterpolator(2f)).start();
        }
        View first = column.findViewWithTag("first");
        if (first != null) first.requestFocus();
        handler.removeCallbacks(screenMaySleep);
        if (step == Step.PHONE) {
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            handler.postDelayed(screenMaySleep, STAYS_ON_MS);
        } else {
            screenMaySleep.run();
        }
        // After the button that has the focus: a screen reader says that one first.
        handler.removeCallbacks(readAloud);
        handler.postDelayed(readAloud, 900L);
    }

    /** The page's words for a screen reader, which only follows the focus from button to button. */
    private void readAloud() {
        StringBuilder words = new StringBuilder();
        read(column, words);
        Spoken.say(this, words);
    }

    private static void read(View view, StringBuilder words) {
        if (view.isFocusable() || "brand".equals(view.getTag())) return;
        if (view instanceof TextView) {
            CharSequence said = view.getContentDescription() != null ? view.getContentDescription() : ((TextView) view).getText();
            if (words.length() > 0) words.append(' ');
            words.append(said);
        } else if (view instanceof ViewGroup) {
            for (int i = 0; i < ((ViewGroup) view).getChildCount(); i++) read(((ViewGroup) view).getChildAt(i), words);
        }
    }

    /** The largest column between these sizes that is no higher than {@code room}; false when even the smallest is. */
    private boolean fit(float largest, float smallest, int width, int room) {
        for (float size = largest; size > smallest - 0.01f; size -= 0.05f) {
            column = build(size);
            column.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED);
            if (column.getMeasuredHeight() <= room) return true;
        }
        return false;
    }

    private LinearLayout build(float size) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setPadding(px(EDGE), px(EDGE), px(EDGE), px(EDGE));
        c.setClipToPadding(false);
        c.setClipChildren(false);
        brand(c, size);
        switch (step) {
            case WELCOME:
                scene.show(SetupScene.Show.GLOBE);
                title(c, size, Words.t("A calmer home for your TV"));
                body(c, size, SelfSetup.withPhone()
                        ? Words.t("Only your apps, a greeting with your name, and your phone as the remote. Setting it up takes two minutes and one switch in the TV's Settings.")
                        : Words.t("Only your apps, on a quiet screen of their own. Setting it up takes two minutes and one switch in the TV's Settings."));
                buttons(c, size, Words.t("Set it up"), this::next, Words.t("Look around first"), this::openOrbit);
                break;
            case HELPER:
                scene.show(SetupScene.Show.HELPER);
                title(c, size, Words.t("Orbit needs its helper"));
                body(c, size, Words.t("It is an Android accessibility service. With it, Orbit can:"));
                if (!SelfSetup.withPhone()) {
                    // All that it does before Android 13.
                    point(c, size, Words.t("See which buttons you press on the remote, so that Home opens Orbit"));
                    point(c, size, Words.t("See which app is open, to notice when the TV's own home screen comes up"));
                    small(c, size, Words.t("None of this leaves the TV. No ads, and nothing is sold.") + policy());
                    buttons(c, size, Words.t("I agree"), this::agree, Words.t("Not now"), this::notNow);
                    break;
                }
                // Everything it sees and does, and what for: change the code, and this list goes with it (docs/play-tv.md).
                point(c, size, Words.t("See which buttons you press on the remote: Home opens Orbit, and Settings and volume bring up its panels"));
                point(c, size, Words.t("See which app is open: to open Orbit when the TV's own home screen comes up, to go back to an app, and to show it on your phone"));
                point(c, size, Words.t("See the buttons and text boxes on the screen, to press, point and type for the phones you pair"));
                point(c, size, Words.t("Give each app back the volume you last set in it, cover the screen when Kids' time is over, and put the TV to sleep when your timer ends"));
                point(c, size, Words.t("Close apps when you press Clear all, with Force stop in the TV's Settings"));
                point(c, size, Words.t("Take pictures of the screen: for the recent apps, behind Orbit's own panels, and for your phone while Help is open on it"));
                small(c, size, (OrbitCloud.known(this)
                        ? Words.t("None of this leaves the TV except to the phones you pair. If you sign in on your phone to reach the TV from anywhere, it passes through Google's Firebase, under your own account. No ads, and nothing is sold.")
                        : Words.t("None of this leaves the TV except to the phones you pair. No ads, and nothing is sold.")) + policy());
                buttons(c, size, Words.t("I agree"), this::agree, Words.t("Not now"), this::notNow);
                break;
            case SWITCH:
            case ASLEEP:
                scene.show(SetupScene.Show.SWITCH);
                if (step == Step.ASLEEP) {
                    title(c, size, Words.t("The helper is asleep"));
                    body(c, size, Words.t("It is on in the TV's Settings, but the TV does not run it. That can happen after a TV update. Switch it off there, and on again."));
                    trail(c, size, SelfSetup.helperTrail(this));
                } else {
                    title(c, size, Words.t("Switch the helper on"));
                    body(c, size, Words.t("The TV's Settings open next. Find Orbit OS there, under Accessibility, and switch it on. Orbit comes back by itself."));
                    if (noPage) {
                        note(c, size, Words.t("This TV has no page for it in its Settings. Orbit on your phone can set the TV up another way."));
                    } else {
                        trail(c, size, SelfSetup.helperTrail(this));
                        small(c, size, Words.t("The TV asks once more, with a warning it shows for every service like this. Orbit does only what you have just read."));
                        if (askedSettings) note(c, size, Words.t("It is still off. In the TV's Settings, open Accessibility, then Orbit OS, and switch it on."));
                    }
                }
                buttons(c, size, Words.t("Open Settings"), this::openHelperSettings, Words.t("Later"), this::openOrbit);
                break;
            case HOME:
                scene.show(SetupScene.Show.HOME);
                title(c, size, Words.t("Press Home on your remote"));
                body(c, size, Words.t("The helper is on. From now on, Home opens Orbit. Try it: press Home."));
                buttons(c, size, Words.t("Skip"), this::next, null, null);
                break;
            case HOME_ASK:
                scene.show(SetupScene.Show.HOME);
                title(c, size, Words.t("Make Orbit the home screen"));
                body(c, size, Words.t("Android asks which home screen to use. Choose Orbit OS."));
                buttons(c, size, Words.t("Ask me"), this::askToBeHome, Words.t("Later"), this::next);
                break;
            case PHONE:
                scene.setQr(PortalQr.encode(PHONE_APP));
                scene.show(SetupScene.Show.PHONE);
                title(c, size, Words.t("Your phone is the remote"));
                numbered(c, size, 1, Words.t("Scan this with your phone, and get Orbit."));
                numbered(c, size, 2, Words.t("Open it on the same Wi-Fi as this TV. It finds the TV by itself."));
                numbered(c, size, 3, Words.t("Type the six digits that come up here."));
                buttons(c, size, Words.t("Later"), this::next, null, null);
                break;
            case PLAYING:
                scene.show(SetupScene.Show.PLAYING);
                title(c, size, Words.t("What is playing, on your phone"));
                body(c, size, Words.t("Your phone can show the film or song that is on, and the TV your apps' notifications at the top. Android calls this notification access. The notifications stay on the TV."));
                trail(c, size, SelfSetup.playingTrail(this));
                buttons(c, size, Words.t("Open Settings"), this::openPlayingSettings, Words.t("Not now"), this::next);
                break;
            default:
                scene.show(SetupScene.Show.READY);
                title(c, size, Words.t("Your TV is ready"));
                body(c, size, TrialMode.isHome(this)
                        ? Words.t("Home opens Orbit, from any app. To go back, choose another home app in the TV's Settings, and switch Orbit OS off there, under Accessibility.")
                        : Words.t("Home opens Orbit, from any app. To go back, switch Orbit OS off again in the TV's Settings, under Accessibility."));
                if (!SelfSetup.withPhone()) small(c, size, Words.t("Orbit on your phone can be this TV's remote too."));
                buttons(c, size, Words.t("Open Orbit"), this::openOrbit, null, null);
                break;
        }
        return c;
    }

    private static String policy() {
        return " " + Words.t("Privacy policy") + ": " + PRIVACY;
    }

    private void agree() {
        SelfSetup.agree(this);
        next();
        // It was on already, and waited for this.
        look();
    }

    /** Orbit stays what it is without the helper: an app with the TV's apps in it. */
    private void notNow() {
        SelfSetup.notAgreed(this);
        Toast.makeText(this, Words.t("Open Orbit from the TV's apps any time to set it up."), Toast.LENGTH_LONG).show();
        openOrbit();
    }

    private void openHelperSettings() {
        Intent settings = SelfSetup.helperSettings(this);
        if (settings != null) {
            askedSettings = true;
            SelfSetup.waitForHelper(this);
            try {
                startActivity(settings);
                return;
            } catch (RuntimeException refused) {
                Log.w(TAG, "no accessibility page", refused);
            }
        }
        // On the page, not in a toast: Android cuts those after two lines.
        noPage = true;
        askedSettings = false;
        SelfSetup.waited(this);
        draw(false);
    }

    private void openPlayingSettings() {
        Intent settings = SelfSetup.playingSettings(this);
        askedSettings = settings != null;
        try {
            if (settings != null) startActivity(settings);
            else next();
        } catch (RuntimeException refused) {
            next();
        }
    }

    private void askToBeHome() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        try {
            startActivityForResult(SelfSetup.askToBeHome(this), 1);
        } catch (RuntimeException refused) {
            go(Step.HOME);
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        // The person said yes, and Android still opens its own: then the helper answers Home.
        if (request == 1 && result == RESULT_OK && !TrialMode.isHome(this)) handler.postDelayed(() -> {
            if (step == Step.HOME_ASK && !praising && !TrialMode.isHome(this)) go(Step.HOME);
        }, 1_200L);
    }

    // ---- the pieces, in the guide's 1280 x 720 grid ----

    private void brand(LinearLayout c, float size) {
        LinearLayout line = new LinearLayout(this);
        line.setGravity(Gravity.CENTER_VERTICAL);
        line.setTag("brand");
        TextView name = text(R.string.font_medium, 15.5f * size, 0xFF74D1FF);
        name.setText(getString(R.string.app_name).toUpperCase(Locale.ROOT));
        name.setLetterSpacing(0.18f);
        int at = step == Step.HELPER ? 0 : step == Step.SWITCH || step == Step.ASLEEP ? 1 : step == Step.HOME || step == Step.HOME_ASK ? 2
                : step == Step.PHONE || step == Step.PLAYING ? 3 : -1;
        LinearLayout dots = new LinearLayout(this);
        if (at >= 0) {
            for (int i = 0; i < 4; i++) {
                View dot = new View(this);
                GradientDrawable shape = new GradientDrawable();
                shape.setCornerRadius(99f);
                shape.setColor(i == at ? 0xFFADC6FF : i < at ? 0xFF74D1FF : 0x33FFFFFF);
                dot.setBackground(shape);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(px(i == at ? 24 : 8), px(8));
                lp.leftMargin = lp.rightMargin = px(4);
                dots.addView(dot, rtl ? 0 : i, lp);
            }
        }
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        gap.leftMargin = gap.rightMargin = px(18);
        if (rtl) {
            line.setGravity(Gravity.CENTER_VERTICAL | Gravity.RIGHT);
            line.addView(dots, gap);
            line.addView(name);
        } else {
            line.addView(name);
            line.addView(dots, gap);
        }
        c.addView(line, row(0));
    }

    private void title(LinearLayout c, float size, String words) {
        TextView t = text(R.string.font_light, 47f * size, 0xFFFFFFFF);
        t.setText(words);
        t.setLineSpacing(0, 1.02f);
        t.setTag("title");
        c.addView(t, row(18));
    }

    private void body(LinearLayout c, float size, String words) {
        TextView t = text(R.string.font_regular, 22.5f * size, 0xE0F2F5FF);
        t.setText(words);
        t.setLineSpacing(0, 1.24f);
        c.addView(t, row(16));
    }

    private void small(LinearLayout c, float size, String words) {
        TextView t = text(R.string.font_regular, 17.5f * size, 0xB8DCE4FF);
        t.setText(words);
        t.setLineSpacing(0, 1.24f);
        c.addView(t, row(18));
    }

    private void note(LinearLayout c, float size, String words) {
        TextView t = text(R.string.font_medium, 19f * size, 0xFFFFD08A);
        t.setText(words);
        t.setLineSpacing(0, 1.2f);
        c.addView(t, row(18));
    }

    /** The way through the TV's Settings, in the words that stand there; nothing where the guide does not know them. */
    private void trail(LinearLayout c, float size, List<String> way) {
        if (way == null) return;
        SpannableStringBuilder words = new SpannableStringBuilder();
        for (String step : way) {
            if (words.length() > 0) {
                int from = words.length();
                // Turned round by Android itself where the words run from right to left.
                words.append("  \u203A  ");
                words.setSpan(new ForegroundColorSpan(0xFF74D1FF), from, words.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            words.append(step);
        }
        TextView t = text(R.string.font_medium, 19f * size, 0xFFFFFFFF);
        t.setText(words);
        t.setContentDescription(TextUtils.join(", ", way));
        t.setLineSpacing(0, 1.2f);
        t.setPadding(px(18), px(11), px(18), px(11));
        GradientDrawable back = new GradientDrawable();
        back.setCornerRadius(px(14));
        back.setColor(0x1AADC6FF);
        back.setStroke(Math.max(1, px(1)), 0x4DADC6FF);
        t.setBackground(back);
        LinearLayout.LayoutParams lp = row(18);
        lp.width = ViewGroup.LayoutParams.WRAP_CONTENT;
        if (rtl) lp.gravity = Gravity.RIGHT;
        c.addView(t, lp);
    }

    private void point(LinearLayout c, float size, String words) {
        GradientDrawable mark = new GradientDrawable();
        mark.setShape(GradientDrawable.OVAL);
        mark.setColor(0xFF74D1FF);
        View dot = new View(this);
        dot.setBackground(mark);
        listed(c, size, dot, px(8), words, 13);
    }

    private void numbered(LinearLayout c, float size, int n, String words) {
        TextView number = text(R.string.font_medium, 19f * size, 0xFF07101F);
        number.setText(String.format(Locale.getDefault(), "%d", n));
        number.setGravity(Gravity.CENTER);
        GradientDrawable disc = new GradientDrawable();
        disc.setShape(GradientDrawable.OVAL);
        disc.setColor(0xFFADC6FF);
        number.setBackground(disc);
        listed(c, size, number, px(34), words, 18);
    }

    private void listed(LinearLayout c, float size, View mark, int width, String words, int gap) {
        LinearLayout line = new LinearLayout(this);
        TextView t = text(R.string.font_regular, 20.5f * size, 0xF2F2F5FF);
        t.setText(words);
        t.setLineSpacing(0, 1.2f);
        LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(width, width);
        // The mark beside the first line of its words.
        at.topMargin = Math.max(0, Math.round((t.getLineHeight() - width) / 2f));
        if (rtl) at.leftMargin = px(16);
        else at.rightMargin = px(16);
        LinearLayout.LayoutParams words1 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        if (rtl) {
            line.addView(t, words1);
            line.addView(mark, at);
        } else {
            line.addView(mark, at);
            line.addView(t, words1);
        }
        c.addView(line, row(gap));
    }

    private void buttons(LinearLayout c, float size, String first, Runnable onFirst, String second, Runnable onSecond) {
        LinearLayout line = new LinearLayout(this);
        line.setOrientation(LinearLayout.HORIZONTAL);
        line.setClipChildren(false);
        TextView one = button(size, first, onFirst);
        one.setTag("first");
        // Also where Android gives the focus out itself: to the one it finds first, which right to left is the other.
        one.setFocusedByDefault(true);
        TextView two = second == null ? null : button(size, second, onSecond);
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        if (rtl) gap.rightMargin = px(14);
        else gap.leftMargin = px(14);
        if (rtl) {
            line.setGravity(Gravity.RIGHT);
            if (two != null) line.addView(two);
            line.addView(one, two == null ? new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT) : gapped(gap));
        } else {
            line.addView(one);
            if (two != null) line.addView(two, gap);
        }
        c.setClipChildren(false);
        c.addView(line, row(30));
    }

    /** In a right-to-left row the gap belongs to the left of the first button. */
    private static LinearLayout.LayoutParams gapped(LinearLayout.LayoutParams lp) {
        lp.leftMargin = lp.rightMargin;
        lp.rightMargin = 0;
        return lp;
    }

    private TextView button(float size, String words, Runnable onPress) {
        TextView b = text(R.string.font_medium, 20f * size, 0xFFF2F5FF);
        b.setText(words);
        b.setGravity(Gravity.CENTER);
        b.setPadding(px(30), px(13), px(30), px(14));
        b.setMinWidth(px(150));
        b.setMaxWidth(px(330));
        GradientDrawable on = new GradientDrawable(), off = new GradientDrawable();
        on.setCornerRadius(px(28));
        on.setColor(0xFFF2F5FF);
        off.setCornerRadius(px(28));
        off.setColor(0x1FFFFFFF);
        off.setStroke(Math.max(1, px(1)), 0x3DFFFFFF);
        StateListDrawable both = new StateListDrawable();
        both.addState(new int[] {android.R.attr.state_focused}, on);
        both.addState(new int[0], off);
        b.setBackground(both);
        b.setFocusable(true);
        b.setClickable(true);
        b.setDefaultFocusHighlightEnabled(false);
        b.setOnFocusChangeListener((v, focused) -> {
            b.setTextColor(focused ? 0xFF0A1020 : 0xFFF2F5FF);
            b.animate().scaleX(focused ? 1.05f : 1f).scaleY(focused ? 1.05f : 1f).setDuration(140L).start();
        });
        b.setOnClickListener(v -> {
            if (!praising) onPress.run();
        });
        return b;
    }

    private TextView text(int font, float size, int color) {
        TextView t = new TextView(this);
        // Said, not guessed from the first letter: a line that starts with "Orbit" is Arabic all the same.
        t.setTextDirection(rtl ? View.TEXT_DIRECTION_RTL : View.TEXT_DIRECTION_LTR);
        t.setTypeface(UiFont.get(this, font));
        t.setTextSize(TypedValue.COMPLEX_UNIT_PX, size * unit);
        t.setTextColor(color);
        t.setGravity(rtl ? Gravity.RIGHT : Gravity.LEFT);
        return t;
    }

    private int px(float units) {
        return Math.round(units * unit);
    }

    private LinearLayout.LayoutParams row(int top) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = px(top);
        return lp;
    }
}
