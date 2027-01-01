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
import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Wake Mode: while switched on, listens for "Sara" and then runs the spoken task. */
public class SaraWakeService extends Service implements RecognitionListener {
    private static final Pattern WAKE = Pattern.compile("sara+h?\\b|sarra|\\bsera\\b|सारा|सारह|साराह|सेरा", Pattern.CASE_INSENSITIVE);
    static volatile boolean running;
    static volatile boolean paused;
    /** Shown in the app so a problem can be seen instead of guessed. */
    static volatile String lastHeard = "";
    static volatile String lastError = "";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable listen = this::listen;
    private android.os.PowerManager.WakeLock cpu;
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(new NotificationChannel("wake", "Wake Mode", NotificationManager.IMPORTANCE_LOW));
        }
        try {
            Notification note = note("\"Sara\" बोलिए");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) startForeground(7, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(7, note);
        } catch (Exception e) {
            lastError = "Wake Mode start नहीं हुआ: " + e.getMessage();
            stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        paused = false;
        lastError = "";
        if (cpu == null) {
            cpu = getSystemService(android.os.PowerManager.class).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "sara:wake");
            cpu.acquire();
        }
        if (tts == null) {
            tts = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS) tts.setLanguage(new Locale("hi", "IN"));
            });
        }
        again(300);
        return START_NOT_STICKY;
    }

    private Notification note(String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, "wake") : new Notification.Builder(this);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, SaraWakeService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
        return builder.setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("SARA Wake Mode चालू है")
                .setContentText(text)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(new Notification.Action.Builder(null, "बंद करें", stop).build())
                .build();
    }

    private void status(String text) {
        getSystemService(NotificationManager.class).notify(7, note(text));
    }

    private void again(long delay) {
        main.removeCallbacks(listen);
        if (running) main.postDelayed(listen, delay);
    }

    private void release() {
        if (recognizer != null) recognizer.destroy();
        recognizer = null;
    }

    private void listen() {
        if (!running) return;
        SaraControlService control = SaraControlService.instance;
        if (paused || (control != null && control.busy()) || (tts != null && tts.isSpeaking())) {
            release();
            again(700);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            lastError = "इस फ़ोन में speech service नहीं है। Play Store से Google app install या update करें।";
            status(lastError);
            again(10000);
            return;
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(this);
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        recognizer.startListening(i);
    }

    private void say(String text) {
        if (tts != null) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "wake");
    }

    private void heard(ArrayList<String> options) {
        String command = null;
        if (awaitingCommand) {
            command = options.get(0);
        } else {
            for (String text : options) {
                Matcher m = WAKE.matcher(text);
                if (!m.find()) continue;
                String rest = text.substring(m.end()).trim();
                // "YouTube kholo Sara" works as well as "Sara, YouTube kholo".
                if (rest.length() < 3) rest = text.substring(0, m.start()).trim();
                if (rest.length() >= 3) command = rest;
                else {
                    awaitingCommand = true;
                    SaraControlService control = SaraControlService.instance;
                    if (control != null) control.popup("SARA: हाँ, बोलिए...");
                    say("हाँ");
                    return;
                }
                break;
            }
        }
        if (command == null) return;
        awaitingCommand = false;
        execute(command);
    }

    private void execute(String command) {
        status("Command: " + command);
        SaraControlService control = SaraControlService.instance;
        boolean locked = getSystemService(android.app.KeyguardManager.class).isKeyguardLocked();
        String goal = command;
        try {
            // On a locked phone only torch and volume work: anyone nearby could say "Sara".
            QuickCommands.Result quick = QuickCommands.run(this, locked ? null : control, command);
            if (quick != null) {
                say(quick.reply);
                if (control != null && quick.next == null) control.flash("SARA: " + quick.reply);
                if (quick.next == null) return;
                goal = quick.next;
            }
        } catch (Exception e) {
            lastError = "Command नहीं चली: " + e.getMessage();
        }
        if (control == null) {
            lastError = "Accessibility बंद है। Settings में SARA HLM को on करें।";
            status(lastError);
            say("पहले Accessibility चालू करें");
            return;
        }
        SharedPreferences p = prefs(this);
        control.start(goal, p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""));
    }

    @Override public void onResults(Bundle results) {
        ArrayList<String> words = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (words != null && !words.isEmpty()) {
            lastHeard = words.get(0);
            lastError = "";
            status("सुना: " + lastHeard);
            heard(words);
        }
        again(250);
    }

    @Override public void onError(int error) {
        boolean quiet = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
        if (!quiet) {
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) lastError = "Mic की अनुमति नहीं है। Google app को भी Microphone की अनुमति दें।";
            else if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) lastError = "आवाज़ पहचानने के लिए internet चाहिए।";
            else lastError = "Voice error " + error;
            status(lastError);
            release(); // a fresh recognizer recovers from "busy" and "client" errors
        }
        if (awaitingCommand && !quiet) awaitingCommand = false;
        again(quiet ? 250 : 2500);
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
        release();
        if (tts != null) tts.shutdown();
        tts = null;
        super.onDestroy();
    }
}
