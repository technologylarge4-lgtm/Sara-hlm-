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
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.StorageService;

/**
 * Wake Mode. Listens silently (no system beeps) with an offline model for "Sara"; only the
 * sentence spoken to SARA is sent to the server to be written out accurately.
 */
public class SaraWakeService extends Service {
    private static final Pattern WAKE = Pattern.compile("sara|sarah|सारा|सारह|साराह|सेरा|सहरा", Pattern.CASE_INSENSITIVE);
    private static final Pattern STOP = Pattern.compile("रुको|रुक जाओ|बस करो|स्टॉप|stop|ruko");
    private static final int RATE = 16000;

    static volatile SaraWakeService instance;
    static volatile boolean running;
    static volatile boolean paused;
    /** Shown in the app so a problem can be seen instead of guessed. */
    static volatile String lastHeard = "";
    static volatile String lastError = "";

    private final Handler main = new Handler(Looper.getMainLooper());
    private android.os.PowerManager.WakeLock cpu;
    private Model model;
    private volatile Thread ears;
    private volatile boolean speaking;
    /** Set while SARA waits for a reply to her own question; returns true once understood. */
    private volatile Predicate<String> answer;
    private volatile long answerUntil;
    private volatile long commandUntil;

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
            Notification note = note("\"सारा\" बोलिए");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) startForeground(7, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(7, note);
        } catch (Exception e) {
            lastError = "Wake Mode start नहीं हुआ: " + e.getMessage();
            stopSelf();
            return START_NOT_STICKY;
        }
        instance = this;
        running = true;
        paused = false;
        lastError = "";
        if (cpu == null) {
            cpu = getSystemService(android.os.PowerManager.class).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "sara:wake");
            cpu.acquire();
        }
        if (model == null) {
            lastError = "आवाज़ वाला model तैयार हो रहा है...";
            StorageService.unpack(this, "model-hi", "model", ready -> {
                if (!running || ears != null) return;
                model = ready;
                lastError = "";
                ears = new Thread(this::listen, "sara-ears");
                ears.start();
            }, error -> {
                lastError = "Voice model नहीं खुला: " + error.getMessage();
                status(lastError);
            });
        }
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

    private static void pause(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
    }

    private void listen() {
        Thread me = Thread.currentThread();
        AudioRecord mic = null;
        short[] buffer = new short[3200];
        ByteArrayOutputStream sound = new ByteArrayOutputStream();
        boolean popped = false;
        try (Recognizer recognizer = new Recognizer(model, RATE)) {
            while (running && ears == me) {
                if (paused || speaking) {
                    if (mic != null) { mic.release(); mic = null; recognizer.reset(); sound.reset(); popped = false; }
                    pause(150);
                    continue;
                }
                if (mic == null) {
                    int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE * 2);
                    mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
                    if (mic.getState() == AudioRecord.STATE_INITIALIZED) mic.startRecording();
                }
                int n = mic.getState() == AudioRecord.STATE_INITIALIZED ? mic.read(buffer, 0, buffer.length) : -1;
                if (n <= 0) {
                    lastError = "Mic नहीं मिल रहा (कोई दूसरा app इस्तेमाल कर रहा हो सकता है)।";
                    mic.release();
                    mic = null;
                    pause(3000);
                    continue;
                }
                ByteBuffer bytes = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN);
                bytes.asShortBuffer().put(buffer, 0, n);
                if (sound.size() > RATE * 2 * 15) sound.reset();
                sound.write(bytes.array(), 0, n * 2);
                if (recognizer.acceptWaveForm(buffer, n)) {
                    String text = new JSONObject(recognizer.getResult()).optString("text").trim();
                    if (!text.isEmpty()) {
                        lastHeard = text;
                        lastError = "";
                        sentence(text, sound.toByteArray());
                    } else if (popped) {
                        hidePopup();
                    }
                    sound.reset();
                    popped = false;
                } else if (!popped && woken(new JSONObject(recognizer.getPartialResult()).optString("partial"))) {
                    popped = true;
                    show("सुन रही हूँ...");
                }
            }
        } catch (Exception | UnsatisfiedLinkError e) {
            lastError = "सुनना रुक गया: " + e.getMessage();
            status(lastError);
        } finally {
            if (mic != null) mic.release();
        }
    }

    /** "Sara" as one of the first two words, or the last one. */
    private static boolean woken(String text) {
        String[] words = text.trim().split("\\s+");
        for (int i = 0; i < words.length; i++) {
            if ((i < 2 || i == words.length - 1) && WAKE.matcher(words[i]).matches()) return true;
        }
        return false;
    }

    private void sentence(String rough, byte[] sound) {
        long now = System.currentTimeMillis();
        Predicate<String> waiting = now < answerUntil ? answer : null;
        boolean woke = woken(rough);
        if (waiting == null && !woke && now > commandUntil) return;
        SaraControlService control = SaraControlService.instance;
        if (woke) show("सुन रही हूँ...");
        String text = write(sound, rough);
        lastHeard = text;
        status("सुना: " + text);
        if (control != null && control.busy() && woke && STOP.matcher(text.toLowerCase()).find()) {
            answer = null;
            control.stop();
            say("रोक दिया");
            return;
        }
        if (waiting != null) {
            if (waiting.test(text)) answer = null;
            return;
        }
        String command = WAKE.matcher(text).replaceAll(" ").replaceAll("^[\\s,.!?।]+|[\\s,.!?।]+$", "").trim();
        if (command.length() < 2) {
            commandUntil = System.currentTimeMillis() + 9000;
            show("SARA: जी बॉस, बोलिए...");
            say("जी बॉस");
            return;
        }
        commandUntil = 0;
        main.post(() -> execute(command));
    }

    /** Accurate words from the server; the offline guess if that fails. */
    private String write(byte[] pcm, String rough) {
        try {
            ByteBuffer wav = ByteBuffer.allocate(44 + pcm.length).order(ByteOrder.LITTLE_ENDIAN);
            wav.put("RIFF".getBytes()).putInt(36 + pcm.length).put("WAVEfmt ".getBytes()).putInt(16)
                    .putShort((short) 1).putShort((short) 1).putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16)
                    .put("data".getBytes()).putInt(pcm.length).put(pcm);
            SharedPreferences p = prefs(this);
            String text = Voice.post(p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""),
                    new JSONObject().put("audio", Base64.encodeToString(wav.array(), Base64.NO_WRAP))).optString("text").trim();
            return text.isEmpty() ? rough : text;
        } catch (Exception e) {
            return rough;
        }
    }

    private void show(String text) {
        SaraControlService control = SaraControlService.instance;
        if (control != null && !control.busy()) control.popup(text);
    }

    private void hidePopup() {
        SaraControlService control = SaraControlService.instance;
        if (control != null && !control.busy()) control.dismiss();
    }

    void say(String text) {
        speaking = true;
        SharedPreferences p = prefs(this);
        Voice.speak(this, text, p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""), () -> speaking = false);
    }

    /** Speaks a question and hands the next sentence (no "Sara" needed) to the listener. */
    void expectAnswer(String question, Predicate<String> listener) {
        answer = listener;
        answerUntil = System.currentTimeMillis() + 90000;
        say(question);
    }

    void cancelAnswer() {
        answer = null;
    }

    private void execute(String command) {
        status("Command: " + command);
        SaraControlService control = SaraControlService.instance;
        boolean locked = getSystemService(android.app.KeyguardManager.class).isKeyguardLocked();
        if (control != null && control.busy()) control.stop();
        String goal = command;
        try {
            // On a locked phone only torch and volume work: anyone nearby could say "Sara".
            QuickCommands.Result quick = QuickCommands.run(this, locked ? null : control, command);
            if (quick != null) {
                say(quick.reply);
                if (control != null && quick.next == null) control.flash("SARA: " + quick.reply);
                if (quick.next == null) return;
                goal = quick.next;
            } else {
                say("ठीक है, कर रही हूँ");
            }
        } catch (Exception e) {
            lastError = "Command नहीं चली: " + e.getMessage();
        }
        if (control == null) {
            lastError = "Accessibility बंद है। Settings में SARA HLM को off करके दोबारा on करें।";
            status(lastError);
            say("पहले Accessibility चालू करें");
            return;
        }
        SharedPreferences p = prefs(this);
        control.start(goal, p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""));
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        running = false;
        instance = null;
        ears = null;
        answer = null;
        if (cpu != null && cpu.isHeld()) cpu.release();
        cpu = null;
        Voice.stop();
        super.onDestroy();
    }
}
