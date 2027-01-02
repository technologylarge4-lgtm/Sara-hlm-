package com.largetechnology.sara;

import android.content.Context;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONObject;

/** SARA's voice: the server's natural voice when it is set up, otherwise the phone's own. */
final class Voice {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    /** True only while sound is actually coming out, so the microphone can ignore it. */
    static volatile boolean playing;
    private static MediaPlayer player;
    private static TextToSpeech tts;
    private static Runnable pending;
    private static int turn;
    /** After a failure, do not make every sentence wait for the server again. */
    private static volatile long skipServerUntil;

    static JSONObject post(String url, String token, String apiKey, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(8000);
        c.setReadTimeout(25000);
        c.setDoOutput(true);
        if (token.startsWith("dev_")) c.setRequestProperty("x-sara-device", token);
        else c.setRequestProperty("Authorization", "Bearer " + token);
        c.setRequestProperty("apikey", apiKey);
        c.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = c.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        try (InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream()) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            for (int n; (n = in.read(chunk)) > 0; ) bytes.write(chunk, 0, n);
            return new JSONObject(bytes.toString("UTF-8"));
        } finally {
            c.disconnect();
        }
    }

    /** done runs on the main thread when the speech has finished or was stopped. */
    static void speak(Context context, String text, String url, String token, String apiKey, Runnable done) {
        Context c = context.getApplicationContext();
        String words = text.length() > 600 ? text.substring(0, 600) : text;
        MAIN.post(() -> {
            stopNow();
            int mine = ++turn;
            pending = done;
            MAIN.postDelayed(() -> finish(mine), 45000);
            if (url.isEmpty() || token.isEmpty() || System.currentTimeMillis() < skipServerUntil) {
                phone(c, words, mine);
                return;
            }
            new Thread(() -> {
                File file = new File(c.getCacheDir(), "voice_" + Integer.toHexString(words.hashCode()) + "_" + words.length() + ".mp3");
                try {
                    if (!file.exists()) {
                        String audio = post(url, token, apiKey, new JSONObject().put("tts", words)).getString("audio");
                        try (FileOutputStream out = new FileOutputStream(file)) { out.write(Base64.decode(audio, Base64.DEFAULT)); }
                    }
                    MAIN.post(() -> play(c, file, words, mine));
                } catch (Exception e) {
                    skipServerUntil = System.currentTimeMillis() + 3600000;
                    MAIN.post(() -> phone(c, words, mine));
                }
            }).start();
        });
    }

    private static void play(Context c, File file, String words, int mine) {
        if (mine != turn) return;
        try {
            player = new MediaPlayer();
            player.setDataSource(file.getPath());
            player.setOnCompletionListener(p -> finish(mine));
            player.prepare();
            player.start();
            playing = true;
        } catch (Exception e) {
            file.delete();
            phone(c, words, mine);
        }
    }

    private static void phone(Context c, String words, int mine) {
        if (mine != turn) return;
        Runnable speakIt = () -> {
            tts.setLanguage(new Locale("hi", "IN"));
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { MAIN.post(() -> finish(mine)); }
                @Override public void onError(String id) { MAIN.post(() -> finish(mine)); }
            });
            playing = true;
            tts.speak(words, TextToSpeech.QUEUE_FLUSH, null, "sara");
        };
        if (tts != null) {
            speakIt.run();
            return;
        }
        tts = new TextToSpeech(c, status -> MAIN.post(() -> {
            if (status == TextToSpeech.SUCCESS && mine == turn) speakIt.run();
            else finish(mine);
        }));
    }

    private static void finish(int mine) {
        if (mine != turn) return;
        playing = false;
        Runnable done = pending;
        pending = null;
        if (done != null) done.run();
    }

    private static void stopNow() {
        if (player != null) player.release();
        player = null;
        if (tts != null) tts.stop();
        playing = false;
        finish(turn);
        turn++;
    }

    static void stop() {
        MAIN.post(Voice::stopNow);
    }
}
