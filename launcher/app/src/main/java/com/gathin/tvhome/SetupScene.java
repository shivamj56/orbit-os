package com.gathin.tvhome;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.BlurMaskFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.os.SystemClock;
import android.view.View;

import java.util.Random;

/**
 * What the guide on the TV shows beside its words ({@link SetupActivity}): a dark room, one orbit ring with its moon, and
 * in the middle of it the thing the step is about. Drawn in a 1280 x 720 grid. Everything here says something the words say
 * too, so it is not read out.
 */
final class SetupScene extends View {

    enum Show { GLOBE, HELPER, SWITCH, HOME, HOME_DONE, PHONE, CODE, PLAYING, READY }

    private static final int SKY = 0xFF74D1FF, ICE = 0xFFADC6FF, LILAC = 0xFFE9B3FF, SNOW = 0xFFF2F5FF, MINT = 0xFF4BE3A0;
    private static final float CX = 934f, CY = 352f, RADIUS = 160f;
    private static final float RING_X = 292f, RING_Y = 94f, TILT = -17f;
    private static final long FADE_MS = 320L;

    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), line = new Paint(Paint.ANTI_ALIAS_FLAG), text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG), room = new Paint(), glow = new Paint(Paint.ANTI_ALIAS_FLAG), soft = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF box = new RectF(), oval = new RectF();
    private final Path path = new Path();
    private final float[] stars = new float[72 * 3];
    private final boolean rtl, still;

    private Show show = Show.GLOBE, before;
    private long since = SystemClock.uptimeMillis();
    private boolean[][] qr;
    private String code = "";
    private float scale = 1f;

    SetupScene(Context context, boolean rtl) {
        super(context);
        this.rtl = rtl;
        still = !ValueAnimator.areAnimatorsEnabled();
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeCap(Paint.Cap.ROUND);
        line.setStrokeJoin(Paint.Join.ROUND);
        ring.setStyle(Paint.Style.STROKE);
        ring.setStrokeCap(Paint.Cap.ROUND);
        text.setTypeface(UiFont.get(context, R.string.font_medium));
        soft.setMaskFilter(new BlurMaskFilter(14f, BlurMaskFilter.Blur.NORMAL));
        Random random = new Random(7);
        for (int i = 0; i < stars.length; i += 3) {
            stars[i] = random.nextFloat() * 1280f;
            stars[i + 1] = random.nextFloat() * 720f;
            stars[i + 2] = 0.5f + random.nextFloat();
        }
        room.setShader(new LinearGradient(0, 0, 0, 720, new int[] {0xFF0B1122, 0xFF070A14, 0xFF05060C}, null, Shader.TileMode.CLAMP));
        glow.setShader(new RadialGradient(0, 0, 440f, new int[] {0x3374D1FF, 0x14ADC6FF, 0x00ADC6FF}, new float[] {0f, 0.45f, 1f}, Shader.TileMode.CLAMP));
        ring.setShader(new SweepGradient(0, 0, new int[] {SKY, ICE, LILAC, ICE, SKY}, null));
    }

    void show(Show next) {
        if (next == show) return;
        before = show;
        show = next;
        since = SystemClock.uptimeMillis();
        invalidate();
    }

    void setQr(boolean[][] link) {
        qr = link;
        invalidate();
    }

    void setCode(String digits) {
        code = digits;
        invalidate();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        scale = w / 1280f;
    }

    @Override
    protected void onDraw(Canvas c) {
        long now = SystemClock.uptimeMillis();
        float t = still ? 0.6f : (now - since) / 1000f;
        // One clock for the ring, so that it goes on turning as the step changes.
        float run = still ? 0.12f : (now % 24_000L) / 24_000f;
        c.save();
        c.scale(scale, scale);
        c.drawRect(0, 0, 1280, 720, room);
        fill.setShader(null);
        for (int i = 0; i < stars.length; i += 3) {
            fill.setColor(Color.argb(Math.round(26 + 50 * stars[i + 2]), 210, 224, 255));
            c.drawCircle(stars[i], stars[i + 1], stars[i + 2], fill);
        }
        c.translate(rtl ? 1280f - CX : CX, CY);
        c.drawCircle(0, 0, 440f, glow);
        float in = still ? 1f : Math.min(1f, (now - since) / (float) FADE_MS);
        ringHalf(c, true, run);
        // Nothing crosses what has to be read: the code for the phone, and the row in the Settings.
        boolean behind = show == Show.PHONE || show == Show.CODE || show == Show.SWITCH;
        if (behind) ringHalf(c, false, run);
        if (before != null && in < 1f) thing(c, before, 1f - in, t + 2f, run);
        thing(c, show, before == null ? 1f : in, t, run);
        if (!behind) ringHalf(c, false, run);
        c.restore();
        if (!still && isShown()) postInvalidateOnAnimation();
    }

    // ---- the ring ----

    private void ringHalf(Canvas c, boolean back, float run) {
        c.save();
        c.rotate(rtl ? -TILT : TILT);
        oval.set(-RING_X, -RING_Y, RING_X, RING_Y);
        ring.setStrokeWidth(back ? 1.6f : 2.4f);
        ring.setAlpha(back ? 80 : 210);
        c.drawArc(oval, back ? 180 : 0, 180, false, ring);
        // The moon and the light it leaves behind it.
        float at = run * 360f;
        for (int i = 17; i >= 1; i--) {
            float a = (at - i * 3f + 360f) % 360f;
            if (a >= 180f != back) continue;
            float left = 1f - i / 18f;
            line.setStrokeWidth((back ? 3.4f : 6.4f) * left);
            line.setColor(Color.argb(Math.round((back ? 90 : 190) * left * left), 205, 219, 255));
            c.drawArc(oval, a, 3.2f, false, line);
        }
        if (at >= 180f == back) {
            double r = Math.toRadians(at);
            fill.setShader(null);
            fill.setColor(back ? 0xFFB9C7F0 : SNOW);
            c.drawCircle((float) Math.cos(r) * RING_X, (float) Math.sin(r) * RING_Y, back ? 6f : 8.5f, fill);
        }
        c.restore();
    }

    // ---- what the step is about ----

    private void thing(Canvas c, Show what, float alpha, float t, float run) {
        if (alpha <= 0.01f) return;
        int layer = alpha < 1f ? c.saveLayerAlpha(-420, -360, 420, 370, Math.round(alpha * 255)) : c.save();
        switch (what) {
            case HELPER:
                globe(c, 0.55f, run);
                helper(c, t);
                break;
            case SWITCH:
                settings(c, t);
                break;
            case HOME:
                remote(c, t, false);
                break;
            case HOME_DONE:
                remote(c, t, true);
                break;
            case PHONE:
                phone(c);
                break;
            case CODE:
                digits(c, t);
                break;
            case PLAYING:
                playing(c, t);
                break;
            case READY:
                globe(c, 1f, run);
                tick(c, 0, 0, 46f, Math.min(1f, t / 0.5f));
                break;
            default:
                globe(c, 1f, run);
                break;
        }
        c.restoreToCount(layer);
    }

    private void globe(Canvas c, float light, float run) {
        fill.setShader(null);
        fill.setColor(0xF2080C18);
        c.drawCircle(0, 0, RADIUS, fill);
        line.setStrokeWidth(1.7f);
        float tilt = 0.34f;
        // Parallels: the near half of each brighter than the far one.
        for (int i = -2; i <= 2; i++) {
            double lat = Math.toRadians(i * 28);
            float rx = (float) (RADIUS * Math.cos(lat)), ry = rx * tilt, y = (float) (RADIUS * Math.sin(lat) * Math.cos(0.35));
            oval.set(-rx, y - ry, rx, y + ry);
            line.setColor(shade(ICE, 0.16f * light));
            c.drawArc(oval, 180, 180, false, line);
            line.setColor(shade(i == 0 ? SKY : ICE, (i == 0 ? 0.95f : 0.5f) * light));
            c.drawArc(oval, 0, 180, false, line);
        }
        // Meridians, turning.
        c.save();
        c.rotate(-12f);
        for (int i = 0; i < 6; i++) {
            double lon = Math.PI * i / 6 + run * Math.PI * 2;
            float w = (float) (RADIUS * Math.sin(lon));
            boolean near = Math.cos(lon) * Math.signum(w == 0 ? 1 : w) > 0;
            float half = Math.abs(w);
            oval.set(-half, -RADIUS, half, RADIUS);
            line.setColor(shade(LILAC, (near ? 0.42f : 0.24f) * light));
            c.drawArc(oval, -90, 180, false, line);
            line.setColor(shade(ICE, (near ? 0.24f : 0.42f) * light));
            c.drawArc(oval, 90, 180, false, line);
        }
        c.restore();
        line.setStrokeWidth(2.2f);
        line.setColor(shade(ICE, 0.75f * light));
        c.drawCircle(0, 0, RADIUS, line);
    }

    /** The three things the helper is for, around the globe: the Home button, the phone, the pointer. */
    private void helper(Canvas c, float t) {
        float[] at = {-128f, -118f, 142f, -72f, -22f, 146f};
        for (int i = 0; i < 3; i++) {
            float in = ease(clamp((t - 0.12f * i) / 0.45f));
            float x = at[i * 2], y = at[i * 2 + 1] + (1f - in) * 18f;
            c.save();
            c.translate(x, y);
            fill.setColor(shade(0xFF101A32, in));
            c.drawCircle(0, 0, 44f, fill);
            line.setStrokeWidth(1.8f);
            line.setColor(shade(i == 0 ? SKY : i == 1 ? ICE : LILAC, 0.9f * in));
            c.drawCircle(0, 0, 44f, line);
            line.setStrokeWidth(3.2f);
            line.setColor(shade(SNOW, in));
            if (i == 0) house(c, 1f);
            else if (i == 1) {
                box.set(-10f, -18f, 10f, 18f);
                c.drawRoundRect(box, 5f, 5f, line);
                c.drawLine(-3f, 12f, 3f, 12f, line);
            } else {
                path.reset();
                path.moveTo(-9f, -14f);
                path.lineTo(14f, -2f);
                path.lineTo(3f, 2.5f);
                path.lineTo(-1f, 14f);
                path.close();
                c.drawPath(path, line);
            }
            c.restore();
        }
    }

    private void house(Canvas c, float k) {
        path.reset();
        path.moveTo(-15f * k, -1f * k);
        path.lineTo(0, -15f * k);
        path.lineTo(15f * k, -1f * k);
        path.moveTo(-10.5f * k, -4f * k);
        path.lineTo(-10.5f * k, 13f * k);
        path.lineTo(10.5f * k, 13f * k);
        path.lineTo(10.5f * k, -4f * k);
        c.drawPath(path, line);
    }

    /** The TV's own Settings, in outline: the light goes down to Orbit OS, and its switch turns on. */
    private void settings(Canvas c, float t) {
        float round = still ? 3f : t % 5.2f;
        box.set(-196f, -158f, 196f, 158f);
        fill.setColor(0xF50C1224);
        c.drawRoundRect(box, 26f, 26f, fill);
        line.setStrokeWidth(1.6f);
        line.setColor(0x40ADC6FF);
        c.drawRoundRect(box, 26f, 26f, line);
        float side = rtl ? -1f : 1f;
        bar(c, -160f * side, -120f, 120f * side, 9f, 0x66F2F5FF);
        float move = ease(clamp((round - 0.5f) / 0.9f)) * 2f;
        float focusY = -64f + move * 66f;
        boolean on = round > 1.95f;
        float slide = ease(clamp((round - 1.95f) / 0.3f));
        float press = round > 1.7f && round < 2.05f ? 0.97f : 1f;
        c.save();
        c.scale(press, press, 0, focusY);
        box.set(-176f, focusY - 29f, 176f, focusY + 29f);
        fill.setColor(0xFFF2F5FF);
        c.drawRoundRect(box, 18f, 18f, fill);
        c.restore();
        for (int i = 0; i < 3; i++) {
            float y = -64f + i * 66f;
            float lit = clamp(1f - Math.abs(focusY - y) / 40f);
            int ink = mix(0xB3F2F5FF, 0xFF0B1020, lit);
            if (i < 2) {
                bar(c, -150f * side, y, (i == 0 ? 132f : 98f) * side, 8f, (ink & 0x00FFFFFF) | 0x80000000);
                fill.setColor((ink & 0x00FFFFFF) | 0x59000000);
                box.set(Math.min(112f * side, 150f * side), y - 10f, Math.max(112f * side, 150f * side), y + 10f);
                c.drawRoundRect(box, 10f, 10f, fill);
                continue;
            }
            text.setColor(ink);
            text.setTextSize(22f);
            text.setTextAlign(rtl ? Paint.Align.RIGHT : Paint.Align.LEFT);
            c.drawText("Orbit OS", -150f * side, y + 8f, text);
            float x0 = Math.min(100f * side, 150f * side), x1 = Math.max(100f * side, 150f * side);
            box.set(x0, y - 14f, x1, y + 14f);
            fill.setColor(mix(0xFF5A6785, 0xFF1F9BDB, slide));
            c.drawRoundRect(box, 14f, 14f, fill);
            float knob = rtl ? x1 - 14f - slide * 22f : x0 + 14f + slide * 22f;
            fill.setColor(0xFFFFFFFF);
            c.drawCircle(knob, y, 10.5f, fill);
        }
        if (on) {
            float ring = clamp((round - 1.95f) / 0.8f);
            line.setStrokeWidth(3f);
            line.setColor(shade(SKY, 0.8f * (1f - ring)));
            c.drawCircle(125f * side, 68f, 22f + ring * 46f, line);
        }
    }

    /** The TV's remote, its Home button asking to be pressed; then answered. */
    private void remote(Canvas c, float t, boolean done) {
        box.set(-62f, -168f, 62f, 168f);
        fill.setColor(0xFF0D1428);
        c.drawRoundRect(box, 44f, 44f, fill);
        line.setStrokeWidth(2.2f);
        line.setColor(shade(ICE, 0.7f));
        c.drawRoundRect(box, 44f, 44f, line);
        line.setStrokeWidth(2f);
        line.setColor(shade(ICE, 0.45f));
        c.drawCircle(0, -98f, 42f, line);
        c.drawCircle(0, -98f, 15f, line);
        c.drawCircle(-27f, 24f, 14f, line);
        for (int i = 0; i < 3; i++) {
            c.drawCircle(-27f, 66f + i * 36f, 10f, line);
            c.drawCircle(27f, 66f + i * 36f, 10f, line);
        }
        float hx = 27f, hy = 24f;
        if (!done) {
            for (int i = 0; i < 2; i++) {
                float p = still ? 0.4f : ((t + i * 0.8f) % 1.6f) / 1.6f;
                line.setStrokeWidth(3f);
                line.setColor(shade(SKY, 0.85f * (1f - p)));
                c.drawCircle(hx, hy, 18f + p * 54f, line);
            }
        }
        fill.setColor(done ? MINT : SKY);
        c.drawCircle(hx, hy, 19f, fill);
        c.save();
        c.translate(hx, hy + 1f);
        line.setStrokeWidth(2.6f);
        line.setColor(0xFF07101F);
        house(c, 0.62f);
        c.restore();
        if (done) tick(c, 104f, -86f, 38f, Math.min(1f, t / 0.45f));
    }

    private void phone(Canvas c) {
        float half = 124f;
        box.set(-half, -half, half, half);
        fill.setColor(0xFFF7F9FF);
        c.drawRoundRect(box, 26f, 26f, fill);
        if (qr == null) return;
        int n = qr.length;
        float cell = (half * 2f - 44f) / n, from = -cell * n / 2f;
        fill.setColor(0xFF0A1020);
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) {
                if (!qr[y][x]) continue;
                // A hair over the cell, so no light line shows between two dark ones.
                c.drawRect(from + x * cell, from + y * cell, from + (x + 1) * cell + 0.35f, from + (y + 1) * cell + 0.35f, fill);
            }
        }
    }

    /** The digits the phone asks for, three and three as the phone has their places. From left to right in every language. */
    private void digits(Canvas c, float t) {
        float w = 58f, h = 82f, gap = 9f, middle = 28f, x = -(6f * w + 4f * gap + middle) / 2f;
        text.setTextAlign(Paint.Align.CENTER);
        text.setTextSize(48f);
        for (int i = 0; i < Math.min(6, code.length()); i++) {
            float in = ease(clamp((t - 0.05f * i) / 0.4f)), down = (1f - in) * 14f;
            box.set(x, down - h / 2f, x + w, down + h / 2f);
            fill.setShader(null);
            fill.setColor(shade(0xFF101A32, in));
            c.drawRoundRect(box, 16f, 16f, fill);
            line.setStrokeWidth(1.8f);
            line.setColor(shade(i < 3 ? SKY : LILAC, 0.75f * in));
            c.drawRoundRect(box, 16f, 16f, line);
            text.setColor(shade(SNOW, in));
            c.drawText(code, i, i + 1, x + w / 2f, down + 17f, text);
            x += w + (i == 2 ? middle : gap);
        }
    }

    /** A phone with what is on the TV: a picture, two lines, and the sound going. */
    private void playing(Canvas c, float t) {
        box.set(-92f, -168f, 92f, 168f);
        fill.setColor(0xFF0D1428);
        c.drawRoundRect(box, 34f, 34f, fill);
        line.setStrokeWidth(2.2f);
        line.setColor(shade(ICE, 0.7f));
        c.drawRoundRect(box, 34f, 34f, line);
        box.set(-68f, -138f, 68f, -52f);
        fill.setShader(null);
        fill.setColor(0xFF1C2B52);
        c.drawRoundRect(box, 16f, 16f, fill);
        path.reset();
        path.moveTo(-11f, -112f);
        path.lineTo(15f, -95f);
        path.lineTo(-11f, -78f);
        path.close();
        fill.setColor(SNOW);
        c.drawPath(path, fill);
        bar(c, -68f, -28f, 104f, 8f, 0xD9F2F5FF);
        bar(c, -68f, -6f, 66f, 7f, 0x73F2F5FF);
        for (int i = 0; i < 9; i++) {
            float h = still ? 18f + (i % 3) * 9f : 12f + 20f * (float) Math.abs(Math.sin(t * 2.4f + i * 0.9f));
            line.setStrokeWidth(6f);
            line.setColor(shade(i % 2 == 0 ? SKY : LILAC, 0.9f));
            float x = -60f + i * 15f;
            c.drawLine(x, 62f - h, x, 62f + h, line);
        }
        bar(c, -68f, 124f, 136f, 6f, 0x40F2F5FF);
        bar(c, -68f, 124f, 58f, 6f, SKY);
    }

    private void tick(Canvas c, float x, float y, float r, float in) {
        float k = 0.7f + 0.3f * ease(in);
        soft.setColor(shade(MINT, 0.35f * in));
        c.drawCircle(x, y, r * k, soft);
        fill.setColor(shade(0xFF0E2A22, in));
        c.drawCircle(x, y, r * k, fill);
        line.setStrokeWidth(2.4f);
        line.setColor(shade(MINT, in));
        c.drawCircle(x, y, r * k, line);
        path.reset();
        path.moveTo(x - r * 0.38f, y + r * 0.02f);
        path.lineTo(x - r * 0.1f, y + r * 0.3f);
        path.lineTo(x + r * 0.42f, y - r * 0.28f);
        line.setStrokeWidth(r * 0.13f);
        c.drawPath(path, line);
    }

    // ---- small helpers ----

    /** A rounded line of a sketched text; {@code w} may be negative (from the right). */
    private void bar(Canvas c, float x, float y, float w, float h, int color) {
        box.set(Math.min(x, x + w), y - h / 2f, Math.max(x, x + w), y + h / 2f);
        fill.setShader(null);
        fill.setColor(color);
        c.drawRoundRect(box, h / 2f, h / 2f, fill);
    }

    private static int shade(int color, float alpha) {
        return Color.argb(Math.round(clamp(alpha) * Color.alpha(color)), Color.red(color), Color.green(color), Color.blue(color));
    }

    private static int mix(int a, int b, float k) {
        return Color.argb(Math.round(Color.alpha(a) + (Color.alpha(b) - Color.alpha(a)) * k), Math.round(Color.red(a) + (Color.red(b) - Color.red(a)) * k),
                Math.round(Color.green(a) + (Color.green(b) - Color.green(a)) * k), Math.round(Color.blue(a) + (Color.blue(b) - Color.blue(a)) * k));
    }

    private static float clamp(float v) {
        return Math.max(0f, Math.min(1f, v));
    }

    /** Fast, then settling: the same curve as the rest of Orbit. */
    private static float ease(float t) {
        float u = 1f - clamp(t);
        return 1f - u * u * u;
    }
}
