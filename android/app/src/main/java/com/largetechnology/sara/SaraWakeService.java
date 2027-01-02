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
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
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
import java.util.ArrayDeque;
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
    private final java.util.concurrent.ExecutorService thinker = java.util.concurrent.Executors.newSingleThreadExecutor();
    /** Set while SARA waits for a reply to her own question; returns true once understood. */
    private volatile Predicate<String> answer;
    private volatile long answerUntil;
    private volatile long commandUntil;
    /** Shortly after a command, the next one needs no "Sara". */
    private volatile long followUntil;
    private AudioFocusRequest focus;
    /** Set by the notification button: listen now, without "Sara". */
    private volatile boolean talkNow;
    private static final Pattern COMMAND = Pattern.compile(
            "open|खोल|ओपन|चला|play|प्ले|बंद|चालू|कॉल|call|volume|आवाज|आवाज़|search|सर्च|back|वापस|home|होम|scroll|स्क्रॉल|zoom|ज़ूम|जूम|torch|टॉर्च|फ्लैश|flash|upload|अपलोड|photo|फोटो|फ़ोटो|video|वीडियो|भेज|रुको", Pattern.CASE_INSENSITIVE);

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("sara_wake", MODE_PRIVATE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "stop".equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null && "talk".equals(intent.getAction()) && running) {
            commandUntil = System.currentTimeMillis() + 10000;
            talkNow = true;
            show("SARA: बोलिए...");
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
                .addAction(new Notification.Action.Builder(null, "🎤 बोलें", PendingIntent.getService(this, 2,
                        new Intent(this, SaraWakeService.class).setAction("talk"), PendingIntent.FLAG_IMMUTABLE)).build())
                .addAction(new Notification.Action.Builder(null, "बंद करें", stop).build())
                .build();
    }

    private void status(String text) {
        getSystemService(NotificationManager.class).notify(7, note(text));
    }

    private static void pause(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
    }

    private enum Mode { WAKE, COMMAND, FOLLOW, ANSWER }

    /**
     * Waits for "Sara" with a recogniser that knows only that word (far more sensitive than free
     * dictation), then records until the speaker stops. The end is found by loudness, with a hard
     * limit, so a playing video cannot keep SARA waiting for silence for ever.
     */
    private void listen() {
        Thread me = Thread.currentThread();
        AudioRecord mic = null;
        short[] buffer = new short[RATE / 10];
        ArrayDeque<byte[]> before = new ArrayDeque<>();
        ByteArrayOutputStream sound = new ByteArrayOutputStream();
        Mode mode = null;
        int length = 0, quiet = 0, loud = 0, spoken = 0;
        double peak = 0;
        StringBuilder rough = new StringBuilder();
        double floor = 100;
        double envelope = 400;
        android.media.audiofx.AutomaticGainControl agc = null;
        android.media.audiofx.NoiseSuppressor noise = null;
        try (Recognizer wake = new Recognizer(model, RATE, "[\"सारा\", \"हे सारा\", \"[unk]\"]");
             Recognizer plain = new Recognizer(model, RATE, "[\"सारा\", \"हे सारा\", \"[unk]\"]");
             // Writes the words on the phone while they are being spoken, so a known command needs no waiting.
             Recognizer free = new Recognizer(model, RATE)) {
            while (running && ears == me) {
                if (paused || Voice.playing) {
                    if (mic != null) { mic.release(); mic = null; }
                    wake.reset();
                    plain.reset();
                    before.clear();
                    sound.reset();
                    mode = null;
                    unfocus();
                    pause(150);
                    continue;
                }
                if (mic == null) {
                    int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE * 8);
                    mic = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
                    if (mic.getState() == AudioRecord.STATE_INITIALIZED) {
                        // The phone's own far-voice helpers, where it has them.
                        if (agc != null) agc.release();
                        if (noise != null) noise.release();
                        if (android.media.audiofx.AutomaticGainControl.isAvailable()) {
                            agc = android.media.audiofx.AutomaticGainControl.create(mic.getAudioSessionId());
                            if (agc != null) agc.setEnabled(true);
                        }
                        if (android.media.audiofx.NoiseSuppressor.isAvailable()) {
                            noise = android.media.audiofx.NoiseSuppressor.create(mic.getAudioSessionId());
                            if (noise != null) noise.setEnabled(true);
                        }
                        mic.startRecording();
                    }
                }
                int n = mic.getState() == AudioRecord.STATE_INITIALIZED ? mic.read(buffer, 0, buffer.length) : -1;
                if (n <= 0) {
                    lastError = "Mic नहीं मिल रहा (कोई दूसरा app इस्तेमाल कर रहा हो सकता है)।";
                    mic.release();
                    mic = null;
                    pause(3000);
                    continue;
                }
                short[] original = java.util.Arrays.copyOf(buffer, n);
                double raw = 0;
                for (int i = 0; i < n; i++) raw += (double) original[i] * original[i];
                raw = Math.sqrt(raw / n);
                // Automatic gain: a far, faint voice is raised a lot, a near one only a little.
                envelope = Math.max(raw, envelope * .97);
                double gain = Math.max(2, Math.min(16, 4000 / Math.max(envelope, 1)));
                for (int i = 0; i < n; i++) {
                    buffer[i] = (short) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, Math.round(original[i] * gain)));
                }
                // While a sentence is being recorded, music far quieter than the speaker counts as silence.
                boolean voice = raw > Math.max(Math.max(90, floor * 2.2), mode == null ? 0 : peak * .25);
                double level = raw;
                ByteBuffer bytes = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN);
                bytes.asShortBuffer().put(buffer, 0, n);

                if (mode == null) {
                    floor = level < floor ? level : floor * 1.01 + 1;
                    before.add(bytes.array());
                    if (before.size() > 30) before.removeFirst();
                    loud = voice ? loud + 1 : 0;
                    Mode start = null;
                    long now = System.currentTimeMillis();
                    SaraControlService control = SaraControlService.instance;
                    if (talkNow) {
                        talkNow = false;
                        start = Mode.COMMAND;
                    } else if (loud >= 2) {
                        if (answer != null && now < answerUntil) start = Mode.ANSWER;
                        else if (now < commandUntil) start = Mode.COMMAND;
                        else if (now < followUntil && (control == null || !control.busy())) start = Mode.FOLLOW;
                    }
                    if (start == null) {
                        String heard = wake.acceptWaveForm(buffer, n)
                                ? new JSONObject(wake.getResult()).optString("text")
                                : new JSONObject(wake.getPartialResult()).optString("partial");
                        String second = plain.acceptWaveForm(original, n)
                                ? new JSONObject(plain.getResult()).optString("text")
                                : new JSONObject(plain.getPartialResult()).optString("partial");
                        if (heard.contains("सारा") || second.contains("सारा")) start = Mode.WAKE;
                    }
                    if (start != null) {
                        mode = start;
                        length = 0;
                        quiet = 0;
                        spoken = 0;
                        peak = raw;
                        free.reset();
                        rough.setLength(0);
                        for (byte[] chunk : before) {
                            sound.write(chunk, 0, chunk.length);
                            if (free.acceptWaveForm(chunk, chunk.length)) rough.append(' ').append(new JSONObject(free.getResult()).optString("text"));
                        }
                        before.clear();
                        if (start == Mode.WAKE) {
                            focus();
                            show("सुन रही हूँ...");
                        }
                    }
                    continue;
                }
                sound.write(bytes.array(), 0, n * 2);
                if (free.acceptWaveForm(bytes.array(), n * 2)) rough.append(' ').append(new JSONObject(free.getResult()).optString("text"));
                length += n * 1000 / RATE;
                if (voice) {
                    spoken += n * 1000 / RATE;
                    peak = Math.max(peak, raw);
                }
                quiet = voice ? 0 : quiet + n * 1000 / RATE;
                // Only "Sara" so far: give time for the rest. Otherwise finish soon after the last word.
                int pauseNeeded = mode == Mode.WAKE && spoken < 700 ? 1500 : 600;
                if (length >= 8000 || (length >= 600 && quiet >= pauseNeeded)) {
                    byte[] said = sound.toByteArray();
                    sound.reset();
                    Mode was = mode;
                    mode = null;
                    loud = 0;
                    wake.reset();
                    plain.reset();
                    rough.append(' ').append(new JSONObject(free.getFinalResult()).optString("text"));
                    String guess = rough.toString().trim().replaceAll("\\s+", " ");
                    unfocus();
                    show("समझ रही हूँ...");
                    thinker.execute(() -> {
                        try {
                            process(was, said, guess);
                        } catch (Exception e) {
                            lastError = "Command नहीं चली: " + e.getMessage();
                        }
                    });
                }
            }
        } catch (Exception | UnsatisfiedLinkError e) {
            lastError = "सुनना रुक गया: " + e.getMessage();
            status(lastError);
        } finally {
            if (agc != null) agc.release();
            if (noise != null) noise.release();
            if (mic != null) mic.release();
            unfocus();
        }
    }

    /** Pauses other apps' sound while SARA listens. */
    private void focus() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || focus != null) return;
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).build();
        getSystemService(AudioManager.class).requestAudioFocus(focus);
    }

    private void unfocus() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || focus == null) return;
        getSystemService(AudioManager.class).abandonAudioFocusRequest(focus);
        focus = null;
    }

    private void process(Mode mode, byte[] sound, String rough) {
        SaraControlService control = SaraControlService.instance;
        if (mode == Mode.WAKE || mode == Mode.FOLLOW || mode == Mode.COMMAND) {
            String command = WAKE.matcher(rough).replaceAll(" ").replaceAll("\\s+", " ").trim();
            // After "Sara" alone or a short follow-up, the wake word need not be in the sentence.
            boolean addressed = mode != Mode.WAKE || WAKE.matcher(rough).find();
            if (addressed && (INSTANT.matcher(command).find() || CLEAR.matcher(command).matches())) {
                lastHeard = rough;
                status("सुना: " + rough);
                commandUntil = 0;
                followUntil = System.currentTimeMillis() + 20000;
                main.post(() -> execute(command));
                return;
            }
        }
        normalise(sound);
        String text = write(sound);
        boolean woke = text != null && WAKE.matcher(text).find();
        if (text == null) {
            text = rough;
            woke = mode == Mode.WAKE;
        }
        if (text.isEmpty() || (mode == Mode.WAKE && !woke && !COMMAND.matcher(text).find()) || (mode == Mode.FOLLOW && !woke && !COMMAND.matcher(text).find())) {
            hidePopup();
            return;
        }
        lastHeard = text;
        lastError = "";
        status("सुना: " + text);
        if (control != null && control.busy() && STOP.matcher(text.toLowerCase()).find()) {
            answer = null;
            control.stop();
            say("रोक दिया");
            return;
        }
        if (mode == Mode.ANSWER) {
            Predicate<String> waiting = answer;
            if (waiting != null && waiting.test(text)) answer = null;
            return;
        }
        String command = WAKE.matcher(text).replaceAll(" ").replaceAll("^[\\s,.!?।]+|[\\s,.!?।]+$", "").trim();
        if (command.length() < 2) {
            commandUntil = System.currentTimeMillis() + 10000;
            // No spoken reply here: the microphone must stay open for the command.
            show("SARA: जी, बोलिए...");
            return;
        }
        commandUntil = 0;
        followUntil = System.currentTimeMillis() + 20000;
        main.post(() -> execute(command));
    }

    /** Simple switches that must react at once: no server round trip. */
    private static final Pattern INSTANT = Pattern.compile(
            "(टॉर्च|टार्च|फ्लैश|लाइट).*(चालू|बंद|ऑन|ऑफ|जला|बुझा)|(आवाज़|आवाज|वॉल्यूम).*(कम|बढ़|बढ़ा|तेज|धीम|बंद|फुल)|(अगला|पिछला) (गाना|वीडियो)|स्क्रीनशॉट");

    /** Whole sentences the phone's own recogniser gets right, done without the server. */
    static final Pattern CLEAR = Pattern.compile(
            "(यूट्यूब|यू ट्यूब)( पर| पे| में)?( कोई| एक)?( अच्छा| नया)?( सा| सी)?( गाना| गाने) ?(चला|लगा|बजा|सुना)(ओ| दो| दे| दीजिए)?"
                    + "|(यूट्यूब|यू ट्यूब|व्हाट्सएप|व्हाट्सऐप|इंस्टाग्राम|फेसबुक|कैमरा|गैलरी) (खोलो|खोल दो|खोल|ओपन|ओपन करो|ओपन कर दो)");

    /** Brings a quiet recording up to a clear level before it is written out. */
    private static void normalise(byte[] pcm) {
        java.nio.ShortBuffer samples = ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
        int peak = 1;
        for (int i = 0; i < samples.limit(); i++) peak = Math.max(peak, Math.abs((int) samples.get(i)));
        float gain = Math.min(8f, 28000f / peak);
        if (gain <= 1.2f) return;
        for (int i = 0; i < samples.limit(); i++) samples.put(i, (short) (samples.get(i) * gain));
    }

    /** Accurate words from the server; null if it cannot be reached. */
    private String write(byte[] pcm) {
        try {
            ByteBuffer wav = ByteBuffer.allocate(44 + pcm.length).order(ByteOrder.LITTLE_ENDIAN);
            wav.put("RIFF".getBytes()).putInt(36 + pcm.length).put("WAVEfmt ".getBytes()).putInt(16)
                    .putShort((short) 1).putShort((short) 1).putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16)
                    .put("data".getBytes()).putInt(pcm.length).put(pcm);
            SharedPreferences p = prefs(this);
            String text = Voice.post(p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""),
                    new JSONObject().put("audio", Base64.encodeToString(wav.array(), Base64.NO_WRAP))).getString("text").trim();
            return text;
        } catch (Exception e) {
            return null;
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
        SharedPreferences p = prefs(this);
        Voice.speak(this, text, p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""), null);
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
        if (control != null && !locked && Uploader.handle(this, control, command)) return;
        try {
            // On a locked phone only torch and volume work: anyone nearby could say "Sara".
            QuickCommands.Result quick = QuickCommands.run(this, locked ? null : control, command);
            if (quick != null) {
                say(quick.reply);
                if (control != null && QuickCommands.PLAY_FIRST.equals(quick.next)) {
                    String again = command;
                    control.playFirst(() -> startControl(again, 0));
                    return;
                }
                if (control != null && quick.next == null) control.flash("SARA: " + quick.reply);
                if (quick.next == null) return;
                goal = quick.next;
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

    /** Hands a task to the screen controller after giving the opened app time to appear. */
    void startControl(String goal, long delay) {
        main.postDelayed(() -> {
            SaraControlService control = SaraControlService.instance;
            SharedPreferences p = prefs(this);
            if (control != null) control.start(goal, p.getString("url", ""), p.getString("token", ""), p.getString("apiKey", ""));
        }, delay);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        running = false;
        thinker.shutdownNow();
        instance = null;
        ears = null;
        answer = null;
        if (cpu != null && cpu.isHeld()) cpu.release();
        cpu = null;
        Voice.stop();
        super.onDestroy();
    }
}
