package com.largetechnology.sara;

import android.accessibilityservice.AccessibilityService;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.AlarmClock;
import android.provider.MediaStore;
import android.view.KeyEvent;
import java.util.Calendar;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** More things done at once on the phone: time, battery, music, screenshot, alarm, timer, search, maps. */
final class Extras {
    private static boolean has(String text, String words) {
        return Pattern.compile(words).matcher(text).find();
    }

    /** {hour, minute} for the alarm, or null if no time was said. */
    static int[] clock(String said) {
        Matcher m = Pattern.compile("(\\d{1,2})(?:[:.](\\d{2}))?").matcher(said);
        if (!m.find()) return null;
        int hour = Integer.parseInt(m.group(1));
        int minute = m.group(2) == null ? 0 : Integer.parseInt(m.group(2));
        if (hour > 23 || minute > 59) return null;
        String t = said.toLowerCase(Locale.ROOT);
        if (hour < 12 && has(t, "शाम|रात|दोपहर|\\bpm\\b")) hour += 12;
        return new int[] { hour, minute };
    }

    /** Length of a timer in seconds, or 0. */
    static int seconds(String said) {
        Matcher m = Pattern.compile("(\\d{1,4})\\s*(घंट|hour|मिनट|min|सेकंड|सेकेंड|sec)").matcher(said.toLowerCase(Locale.ROOT));
        int total = 0;
        while (m.find()) {
            int n = Integer.parseInt(m.group(1));
            String unit = m.group(2);
            total += unit.startsWith("घ") || unit.startsWith("h") ? n * 3600 : unit.startsWith("म") || unit.startsWith("min") ? n * 60 : n;
        }
        return total;
    }

    private static QuickCommands.Result say(String reply) {
        return new QuickCommands.Result(reply, null);
    }

    private static QuickCommands.Result open(SaraControlService control, Intent intent, String reply) {
        control.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return say(reply);
    }

    private static String rest(String t, String words) {
        return t.replaceAll(words, " ").replaceAll("\\s+", " ").trim();
    }

    /** control is null on a locked phone; only harmless things work then. */
    static QuickCommands.Result run(Context c, SaraControlService control, String said, String t) {
        if (has(t, "कितने बजे|कितना बजा|टाइम क्या|क्या टाइम|समय क्या|क्या समय|what time|time kya")) {
            Calendar now = Calendar.getInstance();
            return say("अभी " + ((now.get(Calendar.HOUR) + 11) % 12 + 1) + " बजकर " + now.get(Calendar.MINUTE) + " मिनट हुए हैं");
        }
        if (has(t, "बैटरी|battery") && !has(t, "setting|सेटिंग|saver|सेवर")) {
            return say("बैटरी " + c.getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) + " प्रतिशत है");
        }
        if (has(t, "गाना|गाने|\\bsong\\b|music|म्यूजिक|म्यूज़िक") && !has(t, "कोई|youtube|यूट्यूब|search|सर्च|volume|आवाज|वॉल्यूम") && t.trim().split("\\s+").length <= 5) {
            int key = has(t, "अगला|next") ? KeyEvent.KEYCODE_MEDIA_NEXT
                    : has(t, "पिछला|previous") ? KeyEvent.KEYCODE_MEDIA_PREVIOUS
                    : has(t, "रोक|pause|पॉज|बंद|stop") ? KeyEvent.KEYCODE_MEDIA_PAUSE
                    : KeyEvent.KEYCODE_MEDIA_PLAY;
            AudioManager audio = c.getSystemService(AudioManager.class);
            // A moment later, after SARA has given the sound back to the player.
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, key));
                audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, key));
            }, 900);
            return say("ठीक है");
        }
        if (control == null) return null;

        if (has(t, "screenshot|स्क्रीनशॉट|स्क्रीन शॉट") && Build.VERSION.SDK_INT >= 28) {
            control.dismiss();
            new Handler(Looper.getMainLooper()).postDelayed(() -> control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_TAKE_SCREENSHOT), 600);
            return say("स्क्रीनशॉट ले रही हूँ");
        }
        if (has(t, "लॉक कर|lock कर|\\block\\b") && has(t, "फोन|phone|screen|स्क्रीन") && Build.VERSION.SDK_INT >= 28) {
            control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN);
            return say("फ़ोन लॉक कर दिया");
        }
        if (has(t, "recent|रीसेंट")) {
            control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS);
            return say("ये रहे recent apps");
        }
        if (has(t, "notification|नोटिफिकेशन") && has(t, "दिखा|खोल|open|show")) {
            control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS);
            return say("ये रहे notifications");
        }
        if (has(t, "अलार्म|alarm")) {
            int[] at = clock(said);
            if (at == null) return null;
            return open(control, new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, at[0])
                    .putExtra(AlarmClock.EXTRA_MINUTES, at[1]).putExtra(AlarmClock.EXTRA_SKIP_UI, true), "अलार्म लग गया");
        }
        if (has(t, "टाइमर|timer")) {
            int length = seconds(said);
            if (length == 0) return null;
            return open(control, new Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, length)
                    .putExtra(AlarmClock.EXTRA_SKIP_UI, true), "टाइमर चालू हो गया");
        }
        if (has(t, "google|गूगल") && has(t, "search|सर्च|ढूंढ|ढूँढ")) {
            String query = rest(t, "google|गूगल|search|सर्च|ढूंढ\\S*|ढूँढ\\S*|करो|कर दो|कर| पर | पे | में ");
            if (!query.isEmpty()) {
                return open(control, new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=" + Uri.encode(query))), "ये रहा " + query);
            }
        }
        if (has(t, "का रास्ता|तक का रास्ता|navigate|नेविगेट")) {
            String place = rest(t, "का रास्ता|तक का रास्ता|रास्ता|navigate|नेविगेट|दिखाओ|दिखा|बताओ|तक| to |करो|कर दो");
            if (!place.isEmpty()) {
                return open(control, new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=" + Uri.encode(place))), place + " का रास्ता");
            }
        }
        if (has(t, "वीडियो|video") && has(t, "बनाना शुरू|रिकॉर्ड|record")) {
            return open(control, new Intent(MediaStore.INTENT_ACTION_VIDEO_CAMERA), "वीडियो कैमरा खुल गया");
        }
        return null;
    }
}
