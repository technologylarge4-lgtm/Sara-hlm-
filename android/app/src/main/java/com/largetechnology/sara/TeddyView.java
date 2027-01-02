package com.largetechnology.sara;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.view.View;
import java.util.Random;

/**
 * SARA's own teddy: a fluffy pastel bear with star headphones. Each body part is painted once with
 * thousands of short fur strands and soft shading, then the parts are animated.
 */
public class TeddyView extends View {
    private static final int CREAM = 0xFFFFF1DE, LAVENDER = 0xFFCDB8FF, MINT = 0xFFA9EBD8, PEACH = 0xFFFFC7B0;

    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint image = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final RectF oval = new RectF();
    private final Path path = new Path();
    private Bitmap head, body, ear, arm, foot, muzzle, tummy;

    public TeddyView(Context context) {
        super(context);
    }

    private static int mix(int a, int b, float t) {
        t = Math.max(0, Math.min(1, t));
        return Color.rgb((int) (Color.red(a) + (Color.red(b) - Color.red(a)) * t),
                (int) (Color.green(a) + (Color.green(b) - Color.green(a)) * t),
                (int) (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t));
    }

    /** A furry ball lit from the top left, 4 pixels per drawing unit. */
    private Bitmap fluff(float rx, float ry, int top, int bottom, long seed) {
        float k = 4;
        int w = (int) ((rx + 4) * 2 * k), h = (int) ((ry + 4) * 2 * k);
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        Paint fur = new Paint(Paint.ANTI_ALIAS_FLAG);
        float cx = w / 2f, cy = h / 2f;
        fur.setColor(mix(top, bottom, .5f));
        c.drawOval(new RectF(cx - rx * k * .95f, cy - ry * k * .95f, cx + rx * k * .95f, cy + ry * k * .95f), fur);
        fur.setStrokeCap(Paint.Cap.ROUND);
        fur.setStrokeWidth(k * .55f);
        Random random = new Random(seed);
        int strands = (int) (rx * ry * 5);
        for (int i = 0; i < strands; i++) {
            double angle = random.nextDouble() * Math.PI * 2;
            float reach = (float) Math.sqrt(random.nextDouble());
            float x = (float) Math.cos(angle) * reach, y = (float) Math.sin(angle) * reach;
            float light = .55f - (x * .35f + y * .55f) - reach * reach * .22f + (random.nextFloat() - .5f) * .25f;
            int color = mix(top, bottom, (y + 1) / 2 + (float) Math.sin(x * 4) * .18f);
            color = light > .5f ? mix(color, Color.WHITE, (light - .5f) * 1.3f) : mix(color, 0xFF8E6A86, (.5f - light) * .75f);
            fur.setColor(color);
            fur.setAlpha(225);
            float px = cx + x * rx * k, py = cy + y * ry * k;
            double lean = angle + (random.nextDouble() - .5) * 1.4;
            float length = k * (1.2f + random.nextFloat() * 1.8f);
            c.drawLine(px, py, px + (float) Math.cos(lean) * length, py + (float) Math.sin(lean) * length, fur);
        }
        return out;
    }

    private void paintParts() {
        head = fluff(34, 30, CREAM, 0xFFFFE6D6, 1);
        body = fluff(27, 24, LAVENDER, MINT, 2);
        ear = fluff(13, 13, CREAM, LAVENDER, 3);
        arm = fluff(9, 14, LAVENDER, PEACH, 4);
        foot = fluff(12, 10, MINT, CREAM, 5);
        muzzle = fluff(15, 11, Color.WHITE, CREAM, 6);
        tummy = fluff(15, 14, Color.WHITE, CREAM, 7);
    }

    private void part(Canvas c, Bitmap b, float x, float y) {
        oval.set(x - b.getWidth() / 8f, y - b.getHeight() / 8f, x + b.getWidth() / 8f, y + b.getHeight() / 8f);
        c.drawBitmap(b, null, oval, image);
    }

    private void dot(Canvas c, float x, float y, float rx, float ry, int color) {
        p.setStyle(Paint.Style.FILL);
        p.setColor(color);
        oval.set(x - rx, y - ry, x + rx, y + ry);
        c.drawOval(oval, p);
    }

    private void soft(Canvas c, float x, float y, float r, int color) {
        p.setStyle(Paint.Style.FILL);
        p.setShader(new RadialGradient(x, y, r, color, color & 0x00FFFFFF, Shader.TileMode.CLAMP));
        c.drawCircle(x, y, r, p);
        p.setShader(null);
    }

    private void star(Canvas c, float x, float y, float r, int color) {
        path.reset();
        for (int i = 0; i < 10; i++) {
            double a = -Math.PI / 2 + i * Math.PI / 5;
            float d = i % 2 == 0 ? r : r * .48f;
            float px = x + (float) Math.cos(a) * d, py = y + (float) Math.sin(a) * d;
            if (i == 0) path.moveTo(px, py);
            else path.lineTo(px, py);
        }
        path.close();
        p.setStyle(Paint.Style.FILL);
        p.setColor(color);
        c.drawPath(path, p);
    }

    @Override
    protected void onDraw(Canvas c) {
        if (head == null) paintParts();
        long t = android.os.SystemClock.uptimeMillis();
        float u = Math.min(getWidth() / 130f, getHeight() / 128f);
        float cx = getWidth() / 2f, cy = getHeight() / 2f;
        float breath = (float) Math.sin(t / 420.0);

        soft(c, cx, cy, 64 * u, 0x77B79CFF);
        c.save();
        c.translate(cx, cy + breath * 1.2f * u);
        c.scale(u, u);
        soft(c, 0, 58, 40, 0x66000010);
        part(c, body, 0, 30);
        part(c, tummy, 0, 34);
        part(c, foot, -20, 50);
        part(c, foot, 20, 50);
        dot(c, -20, 52, 5, 4, 0xFFFF9FBC);
        dot(c, 20, 52, 5, 4, 0xFFFF9FBC);
        part(c, arm, -26, 29);
        c.save();
        c.rotate(-42 + (float) Math.sin(t / 170.0) * 16, 21, 22);
        part(c, arm, 31, 14);
        c.restore();

        c.rotate((float) Math.sin(t / 900.0) * 6, 0, 12);
        part(c, ear, -26, -38);
        part(c, ear, 26, -38);
        dot(c, -26, -38, 6, 6, 0xFFFFB3C8);
        dot(c, 26, -38, 6, 6, 0xFFFFB3C8);
        part(c, head, 0, -14);
        part(c, muzzle, 0, -3);
        // headphones with stars
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setStrokeWidth(4);
        p.setColor(0xFF7B5CFF);
        oval.set(-34, -49, 34, 10);
        c.drawArc(oval, 205, 130, false, p);
        for (int side = -1; side <= 1; side += 2) {
            dot(c, side * 33, -17, 7, 10, 0xFF7B5CFF);
            star(c, side * 33, -17, 5.5f, 0xFFFFE27A);
        }
        // glossy eyes that blink
        float open = t % 3600 < 150 ? .12f : 1f;
        for (int side = -1; side <= 1; side += 2) {
            dot(c, side * 13, -16, 5.6f, 6.6f * open, 0xFF241520);
            if (open == 1f) {
                soft(c, side * 13, -13, 4.5f, 0x887B9CFF);
                dot(c, side * 13 - 2, -19, 2.1f, 2.1f, Color.WHITE);
                dot(c, side * 13 + 2, -13.5f, 1, 1, Color.WHITE);
            }
            soft(c, side * 22, -5, 8, 0xAAFF7FA5);
        }
        dot(c, 0, -8, 4.8f, 3.5f, 0xFF6B3F4B);
        dot(c, -1.4f, -9.2f, 1.6f, 1, 0x99FFFFFF);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(1.4f);
        p.setColor(0xFF6B3F4B);
        path.reset();
        path.moveTo(-6, -1);
        path.quadTo(-3, 3.5f, 0, -1.5f);
        path.quadTo(3, 3.5f, 6, -1);
        path.moveTo(0, -5);
        path.lineTo(0, -1.5f);
        c.drawPath(path, p);
        c.restore();

        // little sparkles around
        for (int i = 0; i < 5; i++) {
            float phase = (t / 1400f + i * .2f) % 1;
            double a = i * 1.35 + .4;
            star(c, cx + (float) Math.cos(a) * 55 * u, cy + (float) Math.sin(a) * 45 * u - phase * 10 * u,
                    (float) Math.sin(phase * Math.PI) * 3.5f * u, 0xCCFFE27A);
        }
        postInvalidateOnAnimation();
    }
}
