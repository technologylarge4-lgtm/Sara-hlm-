package com.largetechnology.sara;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.view.View;

/** The popup animation: tilted rotating arcs around a glass disc marked L.T. */
public class ArcView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final android.graphics.Camera camera = new android.graphics.Camera();
    private final android.graphics.Matrix matrix = new android.graphics.Matrix();
    private final RectF oval = new RectF();
    private static final int[] COLORS = { 0xFF55D9FF, 0xFF8F5CFF, 0xFFFF4FA3, 0xFF55D9FF };

    public ArcView(Context context) {
        super(context);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float cx = getWidth() / 2f, cy = getHeight() / 2f;
        float r = Math.min(cx, cy) * .9f;
        long t = android.os.SystemClock.uptimeMillis();

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setShader(new SweepGradient(cx, cy, COLORS, null));
        for (int i = 0; i < 3; i++) {
            camera.save();
            camera.rotateX(i == 0 ? 0 : 58);
            camera.rotateY(i == 2 ? 58 : (float) Math.sin(t / 900.0) * 22);
            camera.getMatrix(matrix);
            camera.restore();
            matrix.preTranslate(-cx, -cy);
            matrix.postTranslate(cx, cy);
            canvas.save();
            canvas.concat(matrix);
            float radius = r * (1 - i * .08f);
            oval.set(cx - radius, cy - radius, cx + radius, cy + radius);
            paint.setStrokeWidth(r * .055f);
            float start = (t / (4f + i * 2)) % 360 * (i == 1 ? -1 : 1);
            canvas.drawArc(oval, start, 130, false, paint);
            canvas.drawArc(oval, start + 180, 90, false, paint);
            canvas.restore();
        }

        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(cx - r * .2f, cy - r * .25f, r * .8f,
                new int[] { 0xCCDDE8FF, 0x886B5CFF, 0xDD12153A }, null, Shader.TileMode.CLAMP));
        float disc = r * (.55f + (float) Math.sin(t / 350.0) * .025f);
        canvas.drawCircle(cx, cy, disc, paint);
        paint.setShader(null);
        paint.setColor(0x55FFFFFF);
        oval.set(cx - disc * .65f, cy - disc * .82f, cx + disc * .65f, cy - disc * .2f);
        canvas.drawOval(oval, paint);
        paint.setColor(Color.WHITE);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setFakeBoldText(true);
        paint.setTextSize(disc * .62f);
        paint.setShadowLayer(disc * .15f, 0, disc * .05f, 0xFF3D7BFF);
        canvas.drawText("L.T", cx, cy + disc * .22f, paint);
        paint.clearShadowLayer();
        postInvalidateOnAnimation();
    }
}
