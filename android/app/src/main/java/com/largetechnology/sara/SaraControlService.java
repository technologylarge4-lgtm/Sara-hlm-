package com.largetechnology.sara;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.Display;
import android.view.Gravity;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Runs a task the user started, one step at a time. Always shows a Stop button, asks before
 * anything that sends, posts, pays or deletes, and never works inside banking or payment apps.
 */
public class SaraControlService extends AccessibilityService {
    static volatile SaraControlService instance;
    private static final int MAX_STEPS = 60;
    private static final Pattern BLOCKED = Pattern.compile(
            "bank|paytm|phonepe|paisa|bhim|upi|wallet|mobikwik|cred\\.|paypal|packageinstaller|permissioncontroller|authenticator");
    private static final Pattern SENSITIVE = Pattern.compile(
            "send|post|share|publish|upload|pay|buy|order|delete|remove|install|confirm|submit|call|allow|भेज|पोस्ट|हटा|भुगतान|खरीद");

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<AccessibilityNodeInfo> nodes = new ArrayList<>();
    private volatile Thread worker;
    private LinearLayout panel;
    private TextView status;
    private TeddyView arc;
    private LinearLayout choices;
    private Button stopButton;
    private WindowManager.LayoutParams place;

    @Override protected void onServiceConnected() { instance = this; }
    @Override public void onAccessibilityEvent(AccessibilityEvent event) {}
    @Override public void onInterrupt() { stop(); }
    @Override public void onDestroy() { stop(); instance = null; super.onDestroy(); }

    boolean busy() { return worker != null; }

    /** A short popup for a command that is already done. */
    void flash(String text) {
        popup(text);
        main.postDelayed(() -> { if (worker == null) hidePanel(); }, 2500);
    }

    void dismiss() { main.post(this::hidePanel); }

    /** Shows numbered pictures to pick from, by tap (or by voice, handled by the caller). */
    void choose(String question, List<Bitmap> pictures, java.util.function.IntConsumer pick) {
        popup(question);
        main.post(() -> {
            if (choices == null) return;
            arcSize(90);
            android.widget.GridLayout grid = new android.widget.GridLayout(this);
            grid.setColumnCount(3);
            int side = getResources().getDisplayMetrics().widthPixels / 3 - 24;
            for (int i = 0; i < pictures.size(); i++) {
                int index = i;
                android.widget.FrameLayout cell = new android.widget.FrameLayout(this);
                android.widget.ImageView image = new android.widget.ImageView(this);
                image.setScaleType(android.widget.ImageView.ScaleType.CENTER_CROP);
                image.setImageBitmap(pictures.get(i));
                image.setBackgroundColor(0xFF232A4A);
                TextView number = new TextView(this);
                number.setText(" " + (i + 1) + " ");
                number.setTextSize(20);
                number.setTextColor(Color.WHITE);
                number.setBackgroundColor(0xCC7B5CFF);
                cell.addView(image, side, side);
                cell.addView(number, new android.widget.FrameLayout.LayoutParams(-2, -2));
                cell.setPadding(4, 4, 4, 4);
                cell.setOnClickListener(v -> pick.accept(index));
                grid.addView(cell);
            }
            choices.addView(grid);
        });
    }

    void popup(String text) {
        wakeScreen();
        showPanel();
        show(text);
    }

    /** Lights the screen so the popup is visible. */
    @SuppressWarnings("deprecation")
    void wakeScreen() {
        android.os.PowerManager power = (android.os.PowerManager) getSystemService(POWER_SERVICE);
        power.newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK | android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP, "sara:popup").acquire(10000);
    }

    private void arcSize(int dp) {
        if (arc == null) return;
        int px = Math.round(dp * getResources().getDisplayMetrics().density);
        arc.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, px));
    }

    /** Recent small talk, so that SARA's replies follow on from each other. */
    private static String talk = "";

    /** Taps the first video of the YouTube results as soon as it appears, without asking the AI. */
    void playFirst(Runnable fallback) {
        Pattern video = Pattern.compile("play video|views|बार देखा|व्यू");
        Pattern advert = Pattern.compile("\\bad\\b|sponsored|प्रायोजित|विज्ञापन");
        new Thread(() -> {
            for (int attempt = 0; attempt < 20; attempt++) {
                try { Thread.sleep(400); } catch (InterruptedException e) { return; }
                AccessibilityNodeInfo root = getRootInActiveWindow();
                if (root == null || !String.valueOf(root.getPackageName()).contains("youtube")) continue;
                java.util.ArrayDeque<AccessibilityNodeInfo> queue = new java.util.ArrayDeque<>();
                queue.add(root);
                for (int seen = 0; !queue.isEmpty() && seen < 400; seen++) {
                    AccessibilityNodeInfo node = queue.poll();
                    String words = String.valueOf(node.getContentDescription()).toLowerCase(Locale.ROOT);
                    if (video.matcher(words).find() && !advert.matcher(words).find()) {
                        for (AccessibilityNodeInfo hit = node; hit != null; hit = hit.getParent()) {
                            if (hit.isClickable() && hit.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return;
                        }
                    }
                    for (int i = 0; i < node.getChildCount(); i++) {
                        AccessibilityNodeInfo child = node.getChild(i);
                        if (child != null) queue.add(child);
                    }
                }
            }
            main.post(fallback);
        }).start();
    }

    synchronized void start(String goal, String url, String token, String apiKey) {
        stop();
        wakeScreen();
        showPanel();
        // Commands never run on a locked phone: anyone nearby could say "Sara".
        if (getSystemService(android.app.KeyguardManager.class).isKeyguardLocked()) {
            show("SARA: पहले फ़ोन unlock करें, फिर दोबारा बोलें।");
            main.postDelayed(this::hidePanel, 6000);
            return;
        }
        compact(true);
        worker = new Thread(() -> loop(goal, url, token, apiKey));
        worker.start();
    }

    synchronized void stop() {
        if (worker != null) worker.interrupt();
        worker = null;
        main.post(this::hidePanel);
    }

    private void loop(String goal, String url, String token, String apiKey) {
        Thread me = Thread.currentThread();
        StringBuilder history = new StringBuilder();
        String screenshot = null;
        try {
            for (int step = 1; step <= MAX_STEPS && worker == me; step++) {
                Thread.sleep(step == 1 ? 200 : 350);
                String app = currentApp();
                if (BLOCKED.matcher(app.toLowerCase(Locale.ROOT)).find()) {
                    finish("SARA does not operate banking, payment or permission screens.");
                    return;
                }
                JSONObject body = new JSONObject().put("goal", goal).put("app", app)
                        .put("screen", readScreen()).put("history", history.toString()).put("talk", talk);
                // Games and video screens have no readable buttons: send the picture straight away.
                if (screenshot == null && nodes.size() < 4) screenshot = takePicture();
                if (screenshot != null) body.put("screenshot", screenshot);
                screenshot = null;
                JSONObject next = post(url, token, apiKey, body);
                if (worker != me) return;
                if (next.has("error")) { finish(next.getString("error")); return; }
                String action = next.optString("action");
                String say = next.optString("say");
                show("Step " + step + ": " + (say.isEmpty() ? action : say));
                if (action.equals("done")) {
                    if (step == 1) {
                        talk = talk + "Owner: " + goal + "\nSARA: " + say + "\n";
                        if (talk.length() > 1500) talk = talk.substring(talk.length() - 1500);
                    }
                    finish(say.isEmpty() ? "हो गया" : say);
                    speak(say.isEmpty() ? "हो गया" : say);
                    return;
                }
                if (action.equals("ask")) {
                    String reply = ask(say);
                    if (reply == null) { finish(say); return; }
                    history.append(step).append(". asked: ").append(say).append(" | owner answered: ").append(reply).append('\n');
                    continue;
                }
                if (action.equals("look")) {
                    screenshot = takePicture();
                    history.append(step).append(". look\n");
                    continue;
                }
                int id = next.optInt("id", -1);
                AccessibilityNodeInfo node = id >= 0 && id < nodes.size() ? nodes.get(id) : null;
                String label = node == null ? "" : label(node);
                // Checked here on the phone, not only by the model.
                boolean risky = next.optBoolean("sensitive")
                        || ((action.equals("tap") || action.equals("long_press")) && SENSITIVE.matcher(label.toLowerCase(Locale.ROOT)).find());
                // A touch by position gets the same check: what is written under the finger, and store screens.
                if (action.equals("tap_at") || action.equals("drag")) {
                    String under = labelAt(next.optInt("x", -1), next.optInt("y", -1));
                    risky = risky || app.equals("com.android.vending") || SENSITIVE.matcher(under.toLowerCase(Locale.ROOT)).find();
                    if (label.isEmpty()) label = under;
                }
                if (risky && !confirm("Allow: " + action + " " + label + "\n" + say, say)) { finish("Stopped: you did not allow it."); return; }
                boolean ok;
                if (action.equals("tap_at") || action.equals("drag")) {
                    ok = point(action.equals("drag"), next.optInt("x", -1), next.optInt("y", -1), next.optInt("x2", -1), next.optInt("y2", -1));
                    Thread.sleep(250);
                    screenshot = takePicture();
                } else {
                    ok = perform(action, node, next.optString("text"));
                }
                history.append(step).append(". ").append(action).append(' ').append(label).append(ok ? "" : " (failed)").append('\n');
            }
            if (worker == me) finish("Stopped after " + MAX_STEPS + " steps.");
        } catch (InterruptedException e) {
            // stopped by the user
        } catch (Exception e) {
            finish("Phone control stopped: " + e.getMessage());
        }
    }

    private String currentApp() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        return root == null || root.getPackageName() == null ? "" : root.getPackageName().toString();
    }

    private static String label(AccessibilityNodeInfo n) {
        CharSequence c = n.getText() != null ? n.getText() : n.getContentDescription();
        if (c == null) c = n.getViewIdResourceName();
        String s = c == null ? "" : c.toString().replace('\n', ' ');
        return s.length() > 80 ? s.substring(0, 80) : s;
    }

    private String readScreen() {
        nodes.clear();
        StringBuilder out = new StringBuilder();
        collect(getRootInActiveWindow(), out, 0);
        return out.toString();
    }

    private void collect(AccessibilityNodeInfo n, StringBuilder out, int depth) {
        if (n == null || depth > 40 || nodes.size() >= 150) return;
        if (n.isPassword()) return; // never read passwords
        String text = label(n);
        if (n.isVisibleToUser() && (n.isClickable() || n.isEditable() || n.isScrollable() || !text.isEmpty())) {
            out.append(nodes.size()).append(' ').append(n.isEditable() ? "input" : n.isClickable() ? "button" : n.isScrollable() ? "list" : "text")
                    .append(" \"").append(text).append("\"\n");
            nodes.add(n);
        }
        for (int i = 0; i < n.getChildCount(); i++) collect(n.getChild(i), out, depth + 1);
    }

    boolean perform(String action, AccessibilityNodeInfo node, String text) {
        int w = getResources().getDisplayMetrics().widthPixels;
        int h = getResources().getDisplayMetrics().heightPixels;
        switch (action) {
            case "open_app": return openApp(text);
            case "tap": return click(node, AccessibilityNodeInfo.ACTION_CLICK, 60);
            case "long_press": return click(node, AccessibilityNodeInfo.ACTION_LONG_CLICK, 700);
            case "type": {
                if (node == null) return false;
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
                return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            }
            case "scroll_down": return swipe(w / 2f, h * .7f, w / 2f, h * .3f);
            case "scroll_up": return swipe(w / 2f, h * .3f, w / 2f, h * .7f);
            case "swipe_left": return swipe(w * .85f, h / 2f, w * .15f, h / 2f);
            case "swipe_right": return swipe(w * .15f, h / 2f, w * .85f, h / 2f);
            case "zoom_in": return pinch(w / 2f, h / 2f, w * .08f, w * .35f);
            case "zoom_out": return pinch(w / 2f, h / 2f, w * .35f, w * .08f);
            case "back": return performGlobalAction(GLOBAL_ACTION_BACK);
            case "home": return performGlobalAction(GLOBAL_ACTION_HOME);
            case "wait": return true;
            default: return false;
        }
    }

    boolean openApp(String name) {
        android.content.Intent launcher = new android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_LAUNCHER);
        String wanted = name.toLowerCase(Locale.ROOT).trim();
        if (wanted.isEmpty()) return false;
        for (android.content.pm.ResolveInfo r : getPackageManager().queryIntentActivities(launcher, 0)) {
            if (r.loadLabel(getPackageManager()).toString().toLowerCase(Locale.ROOT).contains(wanted)) {
                android.content.Intent i = getPackageManager().getLaunchIntentForPackage(r.activityInfo.packageName);
                if (i == null) continue;
                startActivity(i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            }
        }
        return false;
    }

    private boolean click(AccessibilityNodeInfo node, int action, int millis) {
        if (node == null) return false;
        for (AccessibilityNodeInfo n = node; n != null; n = n.getParent()) {
            if ((n.isClickable() || n.isLongClickable()) && n.performAction(action)) return true;
        }
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        Path p = new Path();
        p.moveTo(r.centerX(), r.centerY());
        return dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p, 0, millis)).build(), null, null);
    }

    private static GestureDescription.StrokeDescription line(float x1, float y1, float x2, float y2) {
        Path p = new Path();
        p.moveTo(x1, y1);
        p.lineTo(x2, y2);
        return new GestureDescription.StrokeDescription(p, 0, 350);
    }

    private boolean swipe(float x1, float y1, float x2, float y2) {
        return dispatchGesture(new GestureDescription.Builder().addStroke(line(x1, y1, x2, y2)).build(), null, null);
    }

    private boolean pinch(float x, float y, float from, float to) {
        return dispatchGesture(new GestureDescription.Builder().addStroke(line(x - from, y, x - to, y)).addStroke(line(x + from, y, x + to, y)).build(), null, null);
    }

    private String takePicture() throws InterruptedException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null;
        final String[] result = { null };
        CountDownLatch done = new CountDownLatch(1);
        takeScreenshot(Display.DEFAULT_DISPLAY, getMainExecutor(), new TakeScreenshotCallback() {
            @Override public void onSuccess(ScreenshotResult shot) {
                try (HardwareBuffer buffer = shot.getHardwareBuffer()) {
                    Bitmap full = Bitmap.wrapHardwareBuffer(buffer, shot.getColorSpace());
                    if (full != null) {
                        Bitmap soft = full.copy(Bitmap.Config.ARGB_8888, false);
                        Bitmap small = Bitmap.createScaledBitmap(soft, 540, soft.getHeight() * 540 / soft.getWidth(), true);
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        small.compress(Bitmap.CompressFormat.JPEG, 70, bytes);
                        result[0] = Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
                    }
                }
                done.countDown();
            }
            @Override public void onFailure(int code) { done.countDown(); }
        });
        done.await(5, TimeUnit.SECONDS);
        return result[0];
    }

    private JSONObject post(String url, String token, String apiKey, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(20000);
        c.setReadTimeout(90000);
        c.setDoOutput(true);
        if (token.startsWith("dev_")) c.setRequestProperty("x-sara-device", token);
        else c.setRequestProperty("Authorization", "Bearer " + token);
        c.setRequestProperty("apikey", apiKey);
        c.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = c.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        try (InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream()) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            for (int n; (n = in.read(chunk)) > 0; ) bytes.write(chunk, 0, n);
            return new JSONObject(bytes.toString("UTF-8"));
        } finally {
            c.disconnect();
        }
    }

    private void showPanel() {
        main.post(() -> {
            hidePanel();
            panel = new LinearLayout(this);
            panel.setOrientation(LinearLayout.VERTICAL);
            android.graphics.drawable.GradientDrawable glass = new android.graphics.drawable.GradientDrawable();
            glass.setColor(Color.argb(232, 12, 16, 40));
            glass.setCornerRadius(48);
            glass.setStroke(2, 0x66FFFFFF);
            panel.setBackground(glass);
            arc = new TeddyView(this);
            panel.setPadding(24, 16, 24, 16);
            status = new TextView(this);
            status.setTextColor(Color.WHITE);
            status.setText("SARA is working...");
            choices = new LinearLayout(this);
            Button stop = new Button(this);
            stopButton = stop;
            stop.setText("STOP SARA");
            stop.setOnClickListener(v -> stop());
            panel.addView(arc);
            arcSize(170);
            status.setGravity(Gravity.CENTER);
            panel.addView(status);
            panel.addView(choices);
            panel.addView(stop);
            WindowManager.LayoutParams p = place = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT);
            p.gravity = Gravity.BOTTOM;
            ((WindowManager) getSystemService(WINDOW_SERVICE)).addView(panel, p);
            panel.setAlpha(0f);
            panel.setTranslationY(220f);
            panel.animate().alpha(1f).translationY(0f).setDuration(280).start();
        });
    }

    /**
     * While working, only a small stop button at the left edge is left, so that the app's own
     * buttons (Next, Post, Upload...) are not covered and can be pressed.
     */
    private void compact(boolean small) {
        main.post(() -> {
            if (panel == null || place == null) return;
            arc.setVisibility(small ? android.view.View.GONE : android.view.View.VISIBLE);
            status.setVisibility(small ? android.view.View.GONE : android.view.View.VISIBLE);
            stopButton.setText(small ? "■" : "STOP SARA");
            place.width = small ? Math.round(52 * getResources().getDisplayMetrics().density) : WindowManager.LayoutParams.MATCH_PARENT;
            place.gravity = small ? Gravity.START | Gravity.CENTER_VERTICAL : Gravity.BOTTOM;
            panel.setPadding(small ? 4 : 24, small ? 4 : 16, small ? 4 : 24, small ? 4 : 16);
            ((WindowManager) getSystemService(WINDOW_SERVICE)).updateViewLayout(panel, place);
        });
    }

    private void hidePanel() {
        if (panel != null) ((WindowManager) getSystemService(WINDOW_SERVICE)).removeView(panel);
        panel = null;
    }

    private void show(String text) {
        main.post(() -> { if (status != null) status.setText(text); });
    }

    private static void speak(String text) {
        SaraWakeService wake = SaraWakeService.instance;
        if (wake != null) wake.say(text);
    }

    /** Asks aloud and waits for the spoken answer; null if there is none. */
    private String ask(String question) throws InterruptedException {
        SaraWakeService wake = SaraWakeService.instance;
        if (wake == null) return null;
        final String[] reply = { null };
        CountDownLatch answered = new CountDownLatch(1);
        wake.expectAnswer(question, text -> {
            reply[0] = text;
            answered.countDown();
            return true;
        });
        try {
            answered.await(90, TimeUnit.SECONDS);
        } finally {
            wake.cancelAnswer();
        }
        return reply[0];
    }

    private static final Pattern NO = Pattern.compile("नहीं|नही|मत |रहने|रद्द|कैंसल|रुको|\\bno\\b|nahi|cancel|stop");
    private static final Pattern YES = Pattern.compile("हाँ|हां|^जी|कर दो|करदो|ठीक है|ओके|\\byes\\b|\\bhaan\\b|\\bok\\b");

    /** Text of the controls under a point given on the 0 to 1000 scale. */
    @SuppressWarnings("deprecation")
    private String labelAt(int x, int y) {
        android.util.DisplayMetrics m = new android.util.DisplayMetrics();
        ((WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(m);
        StringBuilder found = new StringBuilder();
        android.graphics.Rect area = new android.graphics.Rect();
        for (AccessibilityNodeInfo node : nodes) {
            node.getBoundsInScreen(area);
            // Large containers are skipped: their text is not what is being touched.
            if (area.contains(x * m.widthPixels / 1000, y * m.heightPixels / 1000) && area.height() < m.heightPixels / 4) {
                found.append(label(node)).append(' ');
            }
        }
        return found.toString().trim();
    }

    /** A touch or drag at a place in the picture; coordinates run from 0 to 1000. */
    @SuppressWarnings("deprecation")
    private boolean point(boolean drag, int x, int y, int x2, int y2) {
        if (x < 0 || y < 0 || x > 1000 || y > 1000 || (drag && (x2 < 0 || y2 < 0 || x2 > 1000 || y2 > 1000))) return false;
        android.util.DisplayMetrics m = new android.util.DisplayMetrics();
        ((WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(m);
        Path path = new Path();
        path.moveTo(x * m.widthPixels / 1000f, y * m.heightPixels / 1000f);
        if (drag) path.lineTo(x2 * m.widthPixels / 1000f, y2 * m.heightPixels / 1000f);
        return dispatchGesture(new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(path, 0, drag ? 300 : 60)).build(), null, null);
    }

    private boolean confirm(String question, String spoken) throws InterruptedException {
        compact(false);
        final boolean[] yes = { false };
        CountDownLatch answered = new CountDownLatch(1);
        main.post(() -> {
            if (panel == null) { answered.countDown(); return; }
            status.setText(question);
            for (String option : new String[] { "Yes, do it", "No" }) {
                Button b = new Button(this);
                b.setText(option);
                b.setOnClickListener(v -> {
                    yes[0] = option.startsWith("Yes");
                    choices.removeAllViews();
                    answered.countDown();
                });
                choices.addView(b);
            }
        });
        SaraWakeService wake = SaraWakeService.instance;
        if (wake != null) {
            wake.expectAnswer((spoken.isEmpty() ? "" : spoken + "। ") + "कर दूँ? हाँ या नहीं बोलिए", text -> {
                String t = text.toLowerCase(Locale.ROOT);
                boolean no = NO.matcher(t).find();
                if (!no && !YES.matcher(t).find()) return false;
                yes[0] = !no;
                main.post(() -> { if (choices != null) choices.removeAllViews(); });
                answered.countDown();
                return true;
            });
        }
        try {
            return answered.await(90, TimeUnit.SECONDS) && yes[0];
        } finally {
            compact(true);
            if (wake != null) wake.cancelAnswer();
        }
    }

    private void finish(String message) {
        compact(false);
        show(message);
        main.postDelayed(this::hidePanel, 6000);
        worker = null;
    }
}
