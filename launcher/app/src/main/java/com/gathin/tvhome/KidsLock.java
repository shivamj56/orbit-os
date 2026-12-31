package com.gathin.tvhome;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.SystemClock;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;

import java.util.Random;

/**
 * Kids' time on the TV (phone/SPEC.md, "Kids' time"): the whole screen when the watching is over, or when an app asks
 * for a grown-up. On the left a planet asleep and a few kind words, on the right the PIN: by the arrows and OK, by a
 * remote's own digits, or from the phone. After the PIN a grown-up says how much more there is.
 */
final class KidsLock extends View {

    interface Host {
        KidsPin.Answer check(String pin);

        int waitSeconds();

        /** Minutes given on top; -1: no limit today. */
        void give(int minutes);

        /** The app that asked may open. */
        void open(String pkg);

        /** Away from the app that asked. */
        void leave();

        void off();

        /** Somebody forgot the PIN: it goes a day later. */
        void forget();
    }

    private static final int[] GIVE = {15, 30, 60, -1};
    private static final int BACKSPACE = 10, CORNER = 11;
    /** The words under the keys, for a grown-up who forgot the PIN: here too, for a TV that no phone reaches any more. */
    static final int FORGOT = 12;
    private static final float PAD_X = 958f, PAD_Y = 262f, STEP = 104f, KEY_R = 42f, CHOICE_W = 380f, CHOICE_H = 66f, CHOICE_STEP = 84f, CHOICE_Y = 226f, FORGOT_Y = 660f;
    /** The planet breathes this long; then the picture stands still, and the TV has nothing to draw. */
    private static final long AWAKE_MS = 120_000L;

    private final Host host;
    private final WindowManager windows;
    private final float u;
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint titlePaint = text(R.font.outfit_light, 46f, 0xFFFFFFFF), linePaint = text(R.font.inter_regular, 21f, 0xB8FFFFFF),
            hintPaint = text(R.font.inter_regular, 16f, 0x80FFFFFF), keyPaint = text(R.font.outfit_regular, 34f, 0xFFFFFFFF),
            choicePaint = text(R.font.inter_medium, 21f, 0xFFFFFFFF), askPaint = text(R.font.inter_medium, 20f, 0xE6FFFFFF);
    private final RectF r = new RectF();
    private final float[] stars = new float[3 * 70];
    private Shader sky, sphere, night;
    private StaticLayout title, line, hint;

    private boolean added, up, choosing;
    /** The app that asked for the PIN; "" when it is the time that is over. */
    private String app = "";
    private final StringBuilder typed = new StringBuilder();
    private String say = "";
    /** On the pad 0 to 11, row by row (the last row: backspace, 0, corner), and FORGOT; among the choices 0 to 3. */
    private int focus = 4;
    private float focusX, focusY;
    private long shownAt, shakenAt, drawnAt, keyAt;

    KidsLock(Context service, Host host) {
        super(service);
        this.host = host;
        windows = service.getSystemService(WindowManager.class);
        u = service.getResources().getDisplayMetrics().widthPixels / 1280f;
        stroke.setStyle(Paint.Style.STROKE);
        Random dice = new Random(11);
        for (int i = 0; i < stars.length; i += 3) {
            stars[i] = dice.nextFloat() * 1280f;
            stars[i + 1] = dice.nextFloat() * 720f;
            stars[i + 2] = 0.6f + dice.nextFloat() * 1.3f;
        }
        setVisibility(GONE);
    }

    private TextPaint text(int font, float size, int color) {
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(getContext().getResources().getFont(font));
        p.setTextSize(size);
        p.setColor(color);
        return p;
    }

    boolean isUp() {
        return up;
    }

    /** The time is over (not an app that asked). */
    boolean isTime() {
        return up && app.isEmpty();
    }

    String app() {
        return app;
    }

    /** When somebody pressed something last, or the lock came up (uptimeMillis). */
    long keyAt() {
        return keyAt;
    }

    /** False when Android gives no window: the TV then stays as it is, rather than locked with nothing to unlock it. */
    boolean show(String app, String title, String line, String hint) {
        if (!ensureWindow()) return false;
        this.app = app;
        this.title = layout(title, titlePaint, 540);
        this.line = layout(line, linePaint, 520);
        hint(hint);
        again();
        up = true;
        shownAt = keyAt = SystemClock.uptimeMillis();
        setVisibility(VISIBLE);
        requestFocus();
        invalidate();
        return true;
    }

    /** What stands small at the foot. */
    void hint(String text) {
        hint = layout(text, hintPaint, 480);
        invalidate();
    }

    /** The pad as it is at first: nothing typed, and no choices left open by a PIN that was right before. */
    void again() {
        choosing = false;
        typed.setLength(0);
        say = "";
        focus = 4;
        aim(true);
        invalidate();
    }

    void hide() {
        if (!up) return;
        up = false;
        app = "";
        setVisibility(GONE);
        release();
    }

    void release() {
        if (!added) return;
        added = false;
        up = false;
        try {
            windows.removeView(this);
        } catch (RuntimeException gone) {
            // gone with the service
        }
    }

    private static StaticLayout layout(String text, TextPaint paint, int width) {
        return StaticLayout.Builder.obtain(text, 0, text.length(), paint, width).setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setLineSpacing(0f, 1.12f).setIncludePad(false).build();
    }

    private boolean ensureWindow() {
        if (added) return true;
        // With the keys of its own as well: a TV whose helper does not filter keys must not send them to the app below.
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT);
        lp.setTitle("OrbitKidsLock");
        lp.setFitInsetsTypes(0);
        lp.windowAnimations = 0;
        setFocusable(true);
        try {
            windows.addView(this, lp);
            added = true;
        } catch (RuntimeException noWindow) {
            added = false;
        }
        return added;
    }

    // ---- keys ----

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        return onKey(event) || super.dispatchKeyEvent(event);
    }

    /** Everything but the volume and the power is the lock's while it is up. */
    boolean onKey(KeyEvent e) {
        if (!up) return false;
        int code = e.getKeyCode();
        switch (code) {
            case KeyEvent.KEYCODE_VOLUME_UP:
            case KeyEvent.KEYCODE_VOLUME_DOWN:
            case KeyEvent.KEYCODE_VOLUME_MUTE:
            case KeyEvent.KEYCODE_POWER:
            case KeyEvent.KEYCODE_SLEEP:
            case KeyEvent.KEYCODE_WAKEUP:
            case KeyEvent.KEYCODE_SOFT_SLEEP:
                return false;
            default:
                break;
        }
        if (e.getAction() == KeyEvent.ACTION_DOWN && (e.getRepeatCount() == 0 || isArrow(code))) press(code);
        return true;
    }

    private static boolean isArrow(int code) {
        return code >= KeyEvent.KEYCODE_DPAD_UP && code <= KeyEvent.KEYCODE_DPAD_RIGHT;
    }

    private void press(int code) {
        keyAt = SystemClock.uptimeMillis();
        if (code >= KeyEvent.KEYCODE_0 && code <= KeyEvent.KEYCODE_9) digit(code - KeyEvent.KEYCODE_0);
        else if (code >= KeyEvent.KEYCODE_NUMPAD_0 && code <= KeyEvent.KEYCODE_NUMPAD_9) digit(code - KeyEvent.KEYCODE_NUMPAD_0);
        else switch (code) {
            case KeyEvent.KEYCODE_DPAD_UP: move(choosing ? -1 : -3); break;
            case KeyEvent.KEYCODE_DPAD_DOWN: move(choosing ? 1 : 3); break;
            case KeyEvent.KEYCODE_DPAD_LEFT: if (!choosing && focus % 3 > 0) move(-1); break;
            case KeyEvent.KEYCODE_DPAD_RIGHT: if (!choosing && focus % 3 < 2) move(1); break;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: take(focus); break;
            case KeyEvent.KEYCODE_DEL: delete(); break;
            case KeyEvent.KEYCODE_BACK:
                // A digit back; from the choices to the pad; from an app that asked, away from it.
                if (choosing) {
                    choosing = false;
                    focus = 4;
                    aim(true);
                } else if (typed.length() > 0) delete();
                else if (!app.isEmpty()) host.leave();
                break;
            case KeyEvent.KEYCODE_HOME:
                if (!app.isEmpty()) host.leave();
                break;
            default: break;
        }
        invalidate();
    }

    private void move(int by) {
        int next = choosing ? focus + by : onPad(focus, by);
        if (next < 0 || choosing && next >= GIVE.length) return;
        focus = next;
        aim(false);
    }

    /** Where an arrow leads from a key, or the same key. The words are under all three of the last row; up from them is the 0. */
    static int onPad(int from, int by) {
        if (from == FORGOT) return by == -3 ? BACKSPACE : from;
        int next = Math.min(from + by, FORGOT);
        return next < 0 ? from : next;
    }

    private void take(int at) {
        if (choosing) {
            host.give(GIVE[at]);
            return;
        }
        if (at < 9) digit(at + 1);
        else if (at == BACKSPACE) digit(0);
        else if (at == 9) delete();
        else if (at == FORGOT) host.forget();
        else if (app.isEmpty()) host.off();
        else host.leave();
    }

    private void delete() {
        if (typed.length() > 0) typed.setLength(typed.length() - 1);
        say = "";
    }

    private void digit(int d) {
        if (choosing || typed.length() >= 4) return;
        say = "";
        typed.append(d);
        if (typed.length() < 4) return;
        String pin = typed.toString();
        invalidate();
        // The fourth dot is seen before the answer comes.
        postDelayed(() -> answer(pin), 140L);
    }

    private void answer(String pin) {
        if (!up) return;
        typed.setLength(0);
        switch (host.check(pin)) {
            case RIGHT:
                if (!app.isEmpty()) {
                    host.open(app);
                    return;
                }
                choosing = true;
                focus = 0;
                aim(true);
                break;
            case WAIT:
                shakenAt = SystemClock.uptimeMillis();
                say = "";
                break;
            default:
                shakenAt = SystemClock.uptimeMillis();
                say = Words.t("That is not the PIN");
                break;
        }
        invalidate();
    }

    @SuppressLint("ClickableViewAccessibility")
    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (!up || e.getAction() != MotionEvent.ACTION_UP) return true;
        keyAt = SystemClock.uptimeMillis();
        float x = e.getX() / u, y = e.getY() / u;
        for (int i = 0; i < (choosing ? GIVE.length : FORGOT + 1); i++) {
            float dx = Math.abs(x - spotX(i)), dy = Math.abs(y - spotY(i));
            if (dx > (choosing ? CHOICE_W / 2f : i == FORGOT ? STEP : STEP / 2f) || dy > (choosing ? CHOICE_STEP / 2f : STEP / 2f)) continue;
            focus = i;
            aim(false);
            take(i);
            invalidate();
            break;
        }
        return true;
    }

    // ---- picture ----

    private float spotX(int i) {
        return choosing || i == FORGOT ? PAD_X : PAD_X + (i % 3 - 1) * STEP;
    }

    private float spotY(int i) {
        return choosing ? CHOICE_Y + i * CHOICE_STEP : i == FORGOT ? FORGOT_Y : PAD_Y + i / 3 * STEP;
    }

    /** The light on the key glides there; {@code now}: it is there at once. */
    private void aim(boolean now) {
        if (!now) return;
        focusX = spotX(focus);
        focusY = spotY(focus);
    }

    @Override
    protected void onDraw(Canvas c) {
        if (!up) return;
        long now = SystemClock.uptimeMillis();
        float dt = Math.min(0.05f, (now - drawnAt) / 1000f);
        drawnAt = now;
        float pull = 1f - (float) Math.exp(-dt * 26f);
        focusX += (spotX(focus) - focusX) * pull;
        focusY += (spotY(focus) - focusY) * pull;
        boolean gliding = Math.abs(spotX(focus) - focusX) + Math.abs(spotY(focus) - focusY) > 0.4f;
        float in = Math.min(1f, (now - shownAt) / 420f);
        in = 1f - (1f - in) * (1f - in) * (1f - in);

        c.save();
        c.scale(u, u);
        if (sky == null) {
            sky = new LinearGradient(0f, 0f, 0f, 720f, new int[] {0xFF070A16, 0xFF0D1226, 0xFF191535}, null, Shader.TileMode.CLAMP);
            sphere = new RadialGradient(-26f, -30f, 150f, new int[] {0xFFE9F6FF, 0xFFADC6FF, 0xFF8E7BE0, 0xFF3C3480}, new float[] {0f, 0.34f, 0.7f, 1f}, Shader.TileMode.CLAMP);
            night = new RadialGradient(0f, 0f, 330f, new int[] {0x3374D1FF, 0x1AE9B3FF, 0x00000000}, new float[] {0f, 0.5f, 1f}, Shader.TileMode.CLAMP);
        }
        fill.setShader(sky);
        fill.setAlpha(255);
        c.drawRect(0f, 0f, 1280f, 721f, fill);
        fill.setShader(null);
        boolean awake = now - keyAt < AWAKE_MS;
        float t = (now - shownAt) / 1000f;
        for (int i = 0; i < stars.length; i += 3) {
            fill.setColor(0xFFFFFFFF);
            fill.setAlpha(Math.round((60f + 70f * (float) Math.sin(t * 0.9f + i)) * in));
            if (fill.getAlpha() > 3) c.drawCircle(stars[i], stars[i + 1], stars[i + 2], fill);
        }
        c.saveLayerAlpha(0f, 0f, 1280f, 720f, Math.round(255f * in));
        c.translate(0f, (1f - in) * 18f);
        drawPlanet(c, t);
        float x = 116f, y = 414f;
        y += drawText(c, title, x, y) + 16f;
        y += drawText(c, line, x, y) + 34f;
        drawText(c, hint, x, Math.max(y, 640f - hint.getHeight()));
        if (choosing) drawChoices(c);
        else drawPad(c, now);
        c.restore();
        c.restore();

        if (gliding || in < 1f || now - shakenAt < 500L) postInvalidateOnAnimation();
        else if (host.waitSeconds() > 0) postInvalidateDelayed(500L);
        // A slow breath needs no more than twenty pictures a second.
        else if (awake) postInvalidateDelayed(50L);
    }

    private static float drawText(Canvas c, StaticLayout text, float x, float y) {
        c.save();
        c.translate(x, y);
        text.draw(c);
        c.restore();
        return text.getHeight();
    }

    /** The planet, asleep: it breathes, its ring lies round it, and a small moon keeps watch. */
    private void drawPlanet(Canvas c, float t) {
        float breath = (float) Math.sin(t * 1.25f), size = 1f + 0.016f * breath;
        c.save();
        c.translate(236f, 232f + 3f * breath);
        fill.setShader(night);
        fill.setAlpha(255);
        c.drawCircle(0f, 0f, 330f, fill);
        c.save();
        c.rotate(-14f);
        ring(c, 190f, 190f);
        c.restore();
        c.save();
        c.scale(size, size);
        fill.setShader(sphere);
        c.drawCircle(0f, 0f, 92f, fill);
        fill.setShader(null);
        // Its face: two closed eyes and a small smile, a blush on either side.
        stroke.setColor(0xFF2A2560);
        stroke.setStrokeWidth(5.5f);
        stroke.setStrokeCap(Paint.Cap.ROUND);
        for (int side = -1; side <= 1; side += 2) {
            r.set(side * 34f - 14f, -14f, side * 34f + 14f, 8f);
            c.drawArc(r, 20f, 140f, false, stroke);
            fill.setColor(0x55FF8AB8);
            c.drawCircle(side * 48f, 22f, 10f, fill);
        }
        r.set(-13f, 8f, 13f, 28f);
        c.drawArc(r, 25f, 130f, false, stroke);
        c.restore();
        c.save();
        c.rotate(-14f);
        ring(c, 10f, 160f);
        float turn = t * 0.32f, mx = 158f * (float) Math.cos(turn), my = 46f * (float) Math.sin(turn);
        fill.setColor(0xFFF2F4F8);
        // Behind the planet it is not seen.
        if (my > 0f || Math.abs(mx) > 100f) c.drawCircle(mx, my, 8f, fill);
        c.restore();
        hintPaint.setTextAlign(Paint.Align.LEFT);
        for (int i = 0; i < 3; i++) {
            float k = (t * 0.22f + i / 3f) % 1f;
            keyPaint.setAlpha(Math.round(190f * (float) Math.sin(Math.PI * k)));
            keyPaint.setTextSize(20f + 14f * k);
            c.drawText("z", 92f + 46f * k + 6f * (float) Math.sin(t + i * 2f), -78f - 70f * k, keyPaint);
        }
        keyPaint.setAlpha(255);
        keyPaint.setTextSize(34f);
        c.restore();
    }

    private void ring(Canvas c, float from, float sweep) {
        r.set(-158f, -46f, 158f, 46f);
        stroke.setStrokeWidth(3.2f);
        stroke.setColor(0xB374D1FF);
        c.drawArc(r, from, sweep, false, stroke);
    }

    private void drawPad(Canvas c, long now) {
        int wait = host.waitSeconds();
        long since = now - shakenAt;
        float shake = since < 480L ? (float) (Math.sin(since / 24.0) * 12.0 * (1.0 - since / 480.0)) : 0f;
        String above = wait > 0 ? Words.n(wait, "Try again in {n} second", "Try again in {n} seconds") : say.isEmpty() ? Words.t("A grown-up's PIN") : say;
        askPaint.setTextAlign(Paint.Align.CENTER);
        askPaint.setColor(say.isEmpty() && wait == 0 ? 0xCCFFFFFF : 0xFFFF9DB0);
        c.drawText(above, PAD_X, 118f, askPaint);
        for (int i = 0; i < 4; i++) {
            float x = PAD_X + (i - 1.5f) * 38f + shake;
            fill.setColor(0xFFFFFFFF);
            stroke.setColor(0x8CFFFFFF);
            stroke.setStrokeWidth(2f);
            if (i < typed.length()) c.drawCircle(x, 164f, 9f, fill);
            else c.drawCircle(x, 164f, 8f, stroke);
        }
        keyPaint.setTextAlign(Paint.Align.CENTER);
        float middle = (keyPaint.descent() + keyPaint.ascent()) / 2f;
        for (int i = 0; i < 12; i++) {
            fill.setColor(0x12FFFFFF);
            c.drawCircle(spotX(i), spotY(i), KEY_R, fill);
            stroke.setColor(0x1FFFFFFF);
            stroke.setStrokeWidth(1.2f);
            c.drawCircle(spotX(i), spotY(i), KEY_R, stroke);
        }
        fill.setColor(wait > 0 ? 0x66FFFFFF : 0xFFFFFFFF);
        if (focus != FORGOT) c.drawCircle(focusX, focusY, KEY_R + 4f, fill);
        for (int i = 0; i < 12; i++) {
            float x = spotX(i), y = spotY(i);
            boolean lit = focus != FORGOT && Math.hypot(x - focusX, y - focusY) < KEY_R * 0.7f;
            int ink = lit ? 0xFF0B0E1A : 0xFFFFFFFF;
            if (i < 9 || i == BACKSPACE) {
                keyPaint.setColor(ink);
                c.drawText(String.valueOf(i == BACKSPACE ? 0 : i + 1), x, y - middle, keyPaint);
            } else if (i == 9) drawDelete(c, x, y, ink);
            else if (app.isEmpty()) drawPower(c, x, y, ink);
            else drawHome(c, x, y, ink);
        }
        keyPaint.setColor(0xFFFFFFFF);
        drawForgot(c);
    }

    /** Small, as the line at the foot is; with the light on it, a pill like the choices. */
    private void drawForgot(Canvas c) {
        String words = Words.t("I forgot it");
        int ink = hintPaint.getColor();
        if (focus == FORGOT) {
            float half = hintPaint.measureText(words) / 2f + 22f;
            fill.setColor(0xFFFFFFFF);
            r.set(PAD_X - half, FORGOT_Y - 20f, PAD_X + half, FORGOT_Y + 20f);
            c.drawRoundRect(r, 20f, 20f, fill);
            hintPaint.setColor(0xFF0B0E1A);
        }
        hintPaint.setTextAlign(Paint.Align.CENTER);
        c.drawText(words, PAD_X, FORGOT_Y - (hintPaint.descent() + hintPaint.ascent()) / 2f, hintPaint);
        hintPaint.setTextAlign(Paint.Align.LEFT);
        hintPaint.setColor(ink);
    }

    private void drawDelete(Canvas c, float x, float y, int ink) {
        line(ink);
        c.drawLine(x - 14f, y, x + 14f, y, stroke);
        c.drawLine(x - 14f, y, x - 5f, y - 9f, stroke);
        c.drawLine(x - 14f, y, x - 5f, y + 9f, stroke);
    }

    private void drawPower(Canvas c, float x, float y, int ink) {
        line(ink);
        r.set(x - 12f, y - 11f, x + 12f, y + 13f);
        c.drawArc(r, -50f, 280f, false, stroke);
        c.drawLine(x, y - 15f, x, y - 2f, stroke);
    }

    private void drawHome(Canvas c, float x, float y, int ink) {
        line(ink);
        c.drawLine(x - 14f, y, x, y - 13f, stroke);
        c.drawLine(x, y - 13f, x + 14f, y, stroke);
        c.drawLine(x - 9f, y - 2f, x - 9f, y + 12f, stroke);
        c.drawLine(x - 9f, y + 12f, x + 9f, y + 12f, stroke);
        c.drawLine(x + 9f, y + 12f, x + 9f, y - 2f, stroke);
    }

    private void line(int ink) {
        stroke.setColor(ink);
        stroke.setStrokeWidth(3f);
        stroke.setStrokeCap(Paint.Cap.ROUND);
    }

    private void drawChoices(Canvas c) {
        askPaint.setTextAlign(Paint.Align.CENTER);
        askPaint.setColor(0xCCFFFFFF);
        c.drawText(Words.t("How much more?"), PAD_X, 156f, askPaint);
        choicePaint.setTextAlign(Paint.Align.CENTER);
        float middle = (choicePaint.descent() + choicePaint.ascent()) / 2f;
        for (int i = 0; i < GIVE.length; i++) {
            r.set(PAD_X - CHOICE_W / 2f, spotY(i) - CHOICE_H / 2f, PAD_X + CHOICE_W / 2f, spotY(i) + CHOICE_H / 2f);
            fill.setColor(0x12FFFFFF);
            c.drawRoundRect(r, CHOICE_H / 2f, CHOICE_H / 2f, fill);
        }
        fill.setColor(0xFFFFFFFF);
        r.set(PAD_X - CHOICE_W / 2f - 3f, focusY - CHOICE_H / 2f - 3f, PAD_X + CHOICE_W / 2f + 3f, focusY + CHOICE_H / 2f + 3f);
        c.drawRoundRect(r, CHOICE_H / 2f, CHOICE_H / 2f, fill);
        for (int i = 0; i < GIVE.length; i++) {
            choicePaint.setColor(Math.abs(spotY(i) - focusY) < CHOICE_H / 2f ? 0xFF0B0E1A : 0xFFFFFFFF);
            String words = GIVE[i] < 0 ? Words.t("No limit today") : Words.n(GIVE[i], "{n} more minute", "{n} more minutes");
            c.drawText(words, PAD_X, spotY(i) - middle, choicePaint);
        }
    }
}
