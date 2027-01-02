package com.largetechnology.sara;

import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.util.Log;
import android.view.View;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.StorageService;

/** Runs on an emulator in GitHub Actions. */
@RunWith(AndroidJUnit4.class)
public class WakeTest {
    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private File out(String name) {
        String dir = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir");
        return new File(dir != null ? new File(dir) : app.getExternalFilesDir(null), name);
    }

    @Test
    public void wakeWordModelLoadsAndHears() throws Exception {
        final Model[] model = { null };
        final Exception[] failure = { null };
        CountDownLatch done = new CountDownLatch(1);
        StorageService.unpack(app, "model-hi", "model-test", m -> { model[0] = m; done.countDown(); }, e -> { failure[0] = e; done.countDown(); });
        assertTrue("model did not unpack", done.await(180, TimeUnit.SECONDS));
        assertTrue("model failed: " + failure[0], model[0] != null);
        StringBuilder heard = new StringBuilder();
        try (Recognizer wake = new Recognizer(model[0], 16000, "[\"सारा\", \"[unk]\"]");
             InputStream in = InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("sara.wav")) {
            in.skip(44);
            byte[] chunk = new byte[3200];
            for (int n; (n = in.read(chunk)) > 0; ) {
                if (wake.acceptWaveForm(chunk, n)) heard.append(wake.getResult());
            }
            heard.append(wake.getFinalResult());
        }
        Log.i("WakeTest", "synthetic voice heard as: " + heard);
        try (FileOutputStream f = new FileOutputStream(out("heard.txt"))) { f.write(heard.toString().getBytes("UTF-8")); }
    }

    @Test
    public void spokenNumbersPickVideos() {
        org.junit.Assert.assertEquals(0, Uploader.number("नई वाली", 6));
        org.junit.Assert.assertEquals(1, Uploader.number("दूसरी वाली वीडियो", 6));
        org.junit.Assert.assertEquals(2, Uploader.number("3", 6));
        org.junit.Assert.assertEquals(-1, Uploader.number("कैंसल", 6));
    }

    @Test
    public void alarmAndTimerAreUnderstood() {
        org.junit.Assert.assertArrayEquals(new int[] { 6, 30 }, Extras.clock("सुबह 6:30 बजे का अलार्म लगाओ"));
        org.junit.Assert.assertArrayEquals(new int[] { 19, 0 }, Extras.clock("शाम 7 बजे अलार्म"));
        org.junit.Assert.assertNull(Extras.clock("अलार्म लगाओ"));
        org.junit.Assert.assertEquals(300, Extras.seconds("5 मिनट का टाइमर"));
    }

    @Test
    public void clearSentencesSkipTheServer() {
        org.junit.Assert.assertTrue(SaraWakeService.CLEAR.matcher("यूट्यूब में कोई गाना लगा").matches());
        org.junit.Assert.assertTrue(SaraWakeService.CLEAR.matcher("व्हाट्सएप खोलो").matches());
        org.junit.Assert.assertFalse(SaraWakeService.CLEAR.matcher("यूट्यूब पर अरिजीत का गाना चलाओ").matches());
    }

    @Test
    public void teddyDraws() throws Exception {
        Bitmap picture = Bitmap.createBitmap(700, 500, Bitmap.Config.ARGB_8888);
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            View teddy = new TeddyView(app);
            teddy.layout(0, 0, 700, 500);
            Canvas canvas = new Canvas(picture);
            canvas.drawColor(Color.rgb(12, 16, 40));
            teddy.draw(canvas);
        });
        try (FileOutputStream f = new FileOutputStream(out("teddy.png"))) { picture.compress(Bitmap.CompressFormat.PNG, 100, f); }
    }

    @Test
    public void wakeServiceKeepsListening() throws Exception {
        android.app.Instrumentation run = InstrumentationRegistry.getInstrumentation();
        run.getUiAutomation().grantRuntimePermission(app.getPackageName(), android.Manifest.permission.RECORD_AUDIO);
        run.getUiAutomation().grantRuntimePermission(app.getPackageName(), android.Manifest.permission.POST_NOTIFICATIONS);
        android.app.Activity screen = run.startActivitySync(new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        app.startForegroundService(new Intent(app, SaraWakeService.class));
        Thread.sleep(45000);
        Log.i("WakeTest", "running=" + SaraWakeService.running + " error=" + SaraWakeService.lastError);
        assertTrue("service stopped: " + SaraWakeService.lastError, SaraWakeService.running);
        assertTrue("service error: " + SaraWakeService.lastError, SaraWakeService.lastError.isEmpty());
        app.stopService(new Intent(app, SaraWakeService.class));
        screen.finish();
    }
}
