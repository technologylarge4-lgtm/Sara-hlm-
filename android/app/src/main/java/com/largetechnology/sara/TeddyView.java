package com.largetechnology.sara;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.view.View;

/** The popup animation: a little teddy that bounces, blinks and waves inside a glass glow. */
public class TeddyView extends View {
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF oval = new RectF();
    private final Path path = new Path();

    public TeddyView(Context context) {
        super(context);
    }

    /** A softly shaded 3D ball. */
    private void ball(Canvas c, float x, float y, float rx, float ry, int light, int dark) {
        p.setStyle(Paint.Style.FILL);
        p.setShader(new RadialGradient(x - rx * .35f, y - ry * .4f, Math.max(rx, ry) * 1.6f, light, dark, Shader.TileMode.CLAMP));
        oval.set(x - rx, y - ry, x + rx, y + ry);
        c.drawOval(oval, p);
        p.setShader(null);
    }

    private void dot(Canvas c, float x, float y, float rx, float ry, int color) {
        p.setStyle(Paint.Style.FILL);
        p.setColor(color);
        oval.set(x - rx, y - ry, x + rx, y + ry);
        c.drawOval(oval, p);
    }

    @Override
    protected void onDraw(Canvas c) {
        long t = android.os.SystemClock.uptimeMillis();
        float u = Math.min(getWidth() / 130f, getHeight() / 120f);
        float cx = getWidth() / 2f, cy = getHeight() / 2f;
        int fur = 0xFFF2C08A, shade = 0xFFA86B3C, cream = 0xFFFFEBD2, pink = 0xFFFF9DB5;

        p.setShader(new RadialGradient(cx, cy, 60 * u, new int[] { 0x66B58CFF, 0x2255D9FF, 0x00000000 }, null, Shader.TileMode.CLAMP));
        c.drawCircle(cx, cy, 60 * u, p);
        p.setShader(null);

        c.save();
        c.translate(cx, cy + (float) Math.sin(t / 320.0) * 2.5f * u);
        c.scale(u, u);
        // body and feet
        ball(c, 0, 33, 25, 22, fur, shade);
        ball(c, 0, 37, 15, 14, Color.WHITE, cream);
        ball(c, -19, 50, 11, 9, fur, shade);
        ball(c, 19, 50, 11, 9, fur, shade);
        dot(c, -19, 51, 5.5f, 4, pink);
        dot(c, 19, 51, 5.5f, 4, pink);
        // resting arm and waving arm
        ball(c, -25, 31, 8, 13, fur, shade);
        c.save();
        c.rotate(-35 + (float) Math.sin(t / 150.0) * 18, 20, 25);
        ball(c, 31, 17, 8, 13, fur, shade);
        dot(c, 31, 10, 4, 4, pink);
        c.restore();

        c.rotate((float) Math.sin(t / 700.0) * 5, 0, 10);
        ball(c, -25, -36, 13, 13, fur, shade);
        ball(c, 25, -36, 13, 13, fur, shade);
        dot(c, -25, -36, 7, 7, pink);
        dot(c, 25, -36, 7, 7, pink);
        ball(c, 0, -13, 33, 29, fur, shade);
        ball(c, 0, -3, 16, 12, Color.WHITE, cream);
        // eyes, blinking now and then
        float open = t % 3200 < 140 ? .15f : 1f;
        for (int side = -1; side <= 1; side += 2) {
            dot(c, side * 13, -17, 5, 6 * open, 0xFF2B1A14);
            if (open == 1f) dot(c, side * 13 - 1.8f, -19.5f, 1.8f, 1.8f, Color.WHITE);
            dot(c, side * 22, -6, 5.5f, 3.2f, 0x88FF6F91);
        }
        dot(c, 0, -8, 5.5f, 4, 0xFF4A2A1E);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(1.6f);
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setColor(0xFF4A2A1E);
        path.reset();
        path.moveTo(-7, -1);
        path.quadTo(-3.5f, 4, 0, -1);
        path.quadTo(3.5f, 4, 7, -1);
        path.moveTo(0, -5);
        path.lineTo(0, -1);
        c.drawPath(path, p);
        // bow tie
        p.setStyle(Paint.Style.FILL);
        p.setColor(0xFF7B5CFF);
        path.reset();
        path.moveTo(0, 16);
        path.lineTo(-13, 10);
        path.lineTo(-13, 23);
        path.close();
        path.moveTo(0, 16);
        path.lineTo(13, 10);
        path.lineTo(13, 23);
        path.close();
        c.drawPath(path, p);
        dot(c, 0, 16.5f, 4, 4, 0xFF55D9FF);
        c.restore();
        postInvalidateOnAnimation();
    }
}
