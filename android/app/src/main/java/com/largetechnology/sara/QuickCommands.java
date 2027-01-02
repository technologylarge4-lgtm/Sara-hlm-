package com.largetechnology.sara;

import android.Manifest;
import android.accessibilityservice.AccessibilityService;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import java.util.Locale;
import java.util.regex.Pattern;

/** Everyday commands handled on the phone itself, without waiting for the AI server. */
final class QuickCommands {
    /** reply: what to say. next: a goal the AI should finish afterwards, or null. */
    static final class Result {
        final String reply;
        final String next;
        Result(String reply, String next) { this.reply = reply; this.next = next; }
    }

    private static boolean has(String text, String words) {
        return Pattern.compile(words).matcher(text).find();
    }

    static final String PLAY_FIRST = "play-first";
    private static final String OFF = "\\boff\\b|\\bband\\b|बंद|बन्द|ऑफ|बुझा";
    private static final String MULTI = "upload|अपलोड|send|भेज|message|मैसेज|\\band\\b| और | फिर |करके";

    static Result run(Context c, SaraControlService control, String said) {
        String t = " " + said.toLowerCase(Locale.ROOT).replace("़", "") + " ";

        if (has(t, "torch|flash ?light|\\bflash\\b|टॉर्च|टार्च|फ्लैश")) {
            boolean on = !has(t, OFF);
            try {
                CameraManager camera = c.getSystemService(CameraManager.class);
                for (String id : camera.getCameraIdList()) {
                    if (Boolean.TRUE.equals(camera.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE))) {
                        camera.setTorchMode(id, on);
                        return new Result(on ? "टॉर्च चालू हो गई" : "टॉर्च बंद हो गई", null);
                    }
                }
            } catch (Exception e) {
                return new Result("टॉर्च चालू नहीं हो पाई", null);
            }
        }

        if (has(t, "volume|sound|आवाज|साउंड|वॉल्यूम|वोल्यूम") && !has(t, MULTI)) {
            AudioManager audio = c.getSystemService(AudioManager.class);
            int stream = AudioManager.STREAM_MUSIC;
            int max = audio.getStreamMaxVolume(stream);
            int now = audio.getStreamVolume(stream);
            int step = Math.max(2, max / 5);
            int next;
            if (has(t, "full|\\bmax|फुल|पूरी")) next = max;
            else if (has(t, "mute|silent|म्यूट|साइलेंट|" + OFF)) next = 0;
            else if (has(t, "कम|\\bkam\\b|down|\\blow\\b|धीम|घटा")) next = Math.max(0, now - step);
            else next = Math.min(max, now + step);
            audio.setStreamVolume(stream, next, AudioManager.FLAG_SHOW_UI);
            return new Result("आवाज़ " + (next * 100 / max) + " प्रतिशत", null);
        }

        Result phone = Extras.run(c, control, said, t);
        if (phone != null) return phone;

        if (control == null) return null;

        if (has(t, "wifi|wi-fi|वाईफाई|वाई फाई|mobile data|\\bdata\\b|डेटा|डाटा|bluetooth|ब्लूटूथ|hotspot|हॉटस्पॉट")) {
            control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS);
            return new Result("क्विक सेटिंग्स खोल रही हूँ", said + " (Quick Settings is open; tap the right tile, then go home)");
        }

        if (!has(t, MULTI)) {
            if (has(t, "होम|\\bhome\\b")) {
                control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME);
                return new Result("होम", null);
            }
            if (has(t, "वापस|\\bback\\b|पीछे")) {
                control.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK);
                return new Result("वापस", null);
            }
            if (has(t, "zoom|ज़ूम|जूम")) {
                boolean out = has(t, "\\bout\\b|आउट|छोटा");
                control.perform(out ? "zoom_out" : "zoom_in", null, "");
                return new Result(out ? "ज़ूम आउट" : "ज़ूम इन", null);
            }
            if (has(t, "scroll|स्क्रॉल")) {
                boolean up = has(t, "\\bup\\b|ऊपर|अप");
                control.perform(up ? "scroll_up" : "scroll_down", null, "");
                return new Result("स्क्रॉल", null);
            }
        }

        if (has(t, "\\bcall\\b|कॉल|फोन लगा|phone lag") && !has(t, "video|वीडियो|whatsapp|व्हाट्स")) {
            String name = t.replaceAll("\\bcall\\b|कॉल|फोन|phone|लगाओ|लगा|lagao|करो|कर दो|कर|karo|\\bkar\\b|\\bdo\\b| दो | को | ko ", " ").replaceAll("\\s+", " ").trim();
            String number = name.replaceAll("[^0-9+]", "");
            if (number.length() < 5) number = findNumber(c, name);
            if (number != null) {
                boolean direct = c.checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED;
                control.startActivity(new Intent(direct ? Intent.ACTION_CALL : Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number)))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return new Result(name + " को कॉल कर रही हूँ", null);
            }
            return null; // let the AI look in the phone app
        }

        String verbs = "चला|play|प्ले|लगा|बजा|सुना|laga|baja|chala|suna";
        boolean song = has(t, "कोई|\\bkoi\\b") && has(t, "गाना|गाने|\\bsong\\b|\\bgana\\b") && has(t, verbs);
        if ((song || has(t, "youtube|यूट्यूब|यू ट्यूब") && has(t, verbs + "|search|सर्च|ढूंढ|ढूँढ")) && !has(t, "upload|अपलोड")) {
            String q = t.replaceAll("youtube|यूट्यूब|यू ट्यूब|ओपन|open|खोल\\S*|चला\\S*|लगा\\S*|बजा\\S*|सुना\\S*|laga\\S*|baja\\S*|play|प्ले|search|सर्च|ढूंढ\\S*|ढूँढ\\S*|करो|कर दो|करके|कर| पर | पे | में | और | वीडियो |video", " ").replaceAll("\\s+", " ").trim();
            // "Any song" has nothing to search for, so pick new songs.
            if (has(t, "गाना|गाने|\\bsong\\b|\\bgana\\b") && q.replaceAll("कोई|एक|अच्छा|अच्छे|नया|गाना|गाने|\\bkoi\\b|\\bsong\\b|\\bgana\\b| सा | सी |\\bsa\\b", " ").trim().length() < 3) q = "नए हिंदी गाने";
            if (!q.isEmpty()) {
                control.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=" + Uri.encode(q)))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                boolean play = has(t, verbs);
                return new Result(play ? "अभी लगाती हूँ" : q + " खोज रही हूँ", play ? PLAY_FIRST : null);
            }
        }

        if (has(t, "camera|कैमरा|photo|फोटो|selfie|सेल्फी") && has(t, "खोल|open|ओपन|खींच|खिंच|click|क्लिक|ले लो|lo\\b")) {
            control.startActivity(new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            boolean shoot = has(t, "खींच|खिंच|click|क्लिक|ले लो");
            return new Result("कैमरा खोल रही हूँ", shoot ? said + " (the camera app is already open; press the shutter button)" : null);
        }

        if (has(t, "खोल|\\bopen\\b|ओपन|kholo|चालू") && !has(t, MULTI + "|search|सर्च|play|प्ले|चला|video|वीडियो")) {
            String name = t.replaceAll("खोलो|खोल दो|खोल|\\bopen\\b|ओपन|kholo|चालू|करो|कर दो|कर|karo| को | app |ऐप|एप", " ").replaceAll("\\s+", " ").trim();
            if (control.openApp(english(name))) return new Result(name + " खुल गया", null);
        }
        return null;
    }

    private static String english(String name) {
        String[][] known = { { "यूट्यूब", "youtube" }, { "यू ट्यूब", "youtube" }, { "व्हाट्स", "whatsapp" }, { "वाट्स", "whatsapp" },
                { "फेसबुक", "facebook" }, { "इंस्टा", "instagram" }, { "कैमरा", "camera" }, { "गैलरी", "gallery" }, { "क्रोम", "chrome" },
                { "सेटिंग", "settings" }, { "गूगल", "google" }, { "मैप", "maps" }, { "टेलीग्राम", "telegram" }, { "प्ले स्टोर", "play store" },
                { "कैलकुलेटर", "calculator" }, { "घड़ी", "clock" }, { "घडी", "clock" }, { "मैसेज", "messages" } };
        for (String[] pair : known) {
            if (name.contains(pair[0])) return pair[1];
        }
        return name;
    }

    private static String findNumber(Context c, String name) {
        if (name.length() < 2 || c.checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return null;
        String[] tries = { name, name.replace("पापा", "papa").replace("मम्मी", "mummy").replace("भाई", "bhai").replace("मां", "maa") };
        for (String wanted : tries) {
            try (Cursor r = c.getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[] { ContactsContract.CommonDataKinds.Phone.NUMBER },
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ?", new String[] { "%" + wanted + "%" }, null)) {
                if (r != null && r.moveToFirst()) return r.getString(0);
            }
        }
        return null;
    }
}
