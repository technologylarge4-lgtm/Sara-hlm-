package com.largetechnology.sara;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Wake Mode: while switched on, listens for "Sara" and then runs the spoken task. */
public class SaraWakeService extends Service implements RecognitionListener {
    private static final Pattern WAKE = Pattern.compile("\\b(sara|sarah|saara)\\b|सारा|सेरा", Pattern.CASE_INSENSITIVE);
    static volatile boolean running;
    static volatile boolean paused;
    private android.os.PowerManager.WakeLock cpu;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable listen = this::listen;
    private SpeechRecognizer recognizer;
    private boolean awaitingCommand;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("sara_wake", MODE_PRIVATE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "stop".equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(new NotificationChannel("wake", "Wake Mode", NotificationManager.IMPORTANCE_LOW));
            builder = new Notification.Builder(this, "wake");
        } else {
            builder = new Notification.Builder(this);
        }
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, SaraWakeService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
        Notification note = builder.setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("SARA Wake Mode is on")
                .setContentText("Microphone is listening for \"Sara\"")
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "Turn off", stop).build())
                .build();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) startForeground(7, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(7, note);
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        paused = false;
        if (cpu == null) {
            // Keeps listening while the screen is off.
            cpu = getSystemService(android.os.PowerManager.class).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "sara:wake");
            cpu.acquire();
        }
        again(300);
        return START_NOT_STICKY;
    }

    private void again(long delay) {
        main.removeCallbacks(listen);
        if (running) main.postDelayed(listen, delay);
    }

    private void listen() {
        if (!running) return;
        SaraControlService control = SaraControlService.instance;
        if (paused || (control != null && control.busy())) {
            if (recognizer != null) recognizer.destroy();
            recognizer = null;
            again(1000);
            return;
        }
        if (recognizer != null) recognizer.destroy();
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { stopSelf(); return; }
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(this);
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        recognizer.startListening(i);
    }

    private void heard(String text) {
        SaraControlService control = SaraControlService.instance;
        if (control == null) return;
        String command = null;
        if (awaitingCommand) {
            command = text;
        } else {
            Matcher m = WAKE.matcher(text.toLowerCase(Locale.ROOT));
            if (!m.find()) return;
            String rest = text.substring(Math.min(m.end(), text.length())).trim();
            if (rest.length() > 3) command = rest;
            else {
                awaitingCommand = true;
                control.popup("SARA: हाँ, बोलिए...");
                return;
            }
        }
        awaitingCommand = false;
        SharedPreferences p = prefs(this);
        control.start(command, p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""));
    }

    @Override public void onResults(Bundle results) {
        ArrayList<String> words = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (words != null && !words.isEmpty()) heard(words.get(0));
        again(400);
    }

    @Override public void onError(int error) {
        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { stopSelf(); return; }
        if (awaitingCommand) {
            awaitingCommand = false;
            SaraControlService control = SaraControlService.instance;
            if (control != null) control.stop();
        }
        again(error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? 500 : 3000);
    }

    @Override public void onReadyForSpeech(Bundle params) {}
    @Override public void onBeginningOfSpeech() {}
    @Override public void onRmsChanged(float rmsdB) {}
    @Override public void onBufferReceived(byte[] buffer) {}
    @Override public void onEndOfSpeech() {}
    @Override public void onPartialResults(Bundle partialResults) {}
    @Override public void onEvent(int eventType, Bundle params) {}
    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        running = false;
        if (cpu != null && cpu.isHeld()) cpu.release();
        cpu = null;
        main.removeCallbacks(listen);
        if (recognizer != null) recognizer.destroy();
        recognizer = null;
        super.onDestroy();
    }
}
