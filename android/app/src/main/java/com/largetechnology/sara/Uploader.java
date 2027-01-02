package com.largetechnology.sara;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Size;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * "Upload my video to Facebook": asks which video, then hands it straight to the app's own upload
 * screen. Much faster and more reliable than finding the way there tap by tap.
 */
final class Uploader {
    private static final Pattern UPLOAD = Pattern.compile("upload|अपलोड|पोस्ट कर|post kar|डाल द|डाल दो|daal d");
    private static final Pattern VIDEO = Pattern.compile("video|वीडियो|विडियो|reel|रील|shorts|शॉर्ट");
    private static final Pattern NEWEST = Pattern.compile("नई|नया|latest|लेटेस्ट|आखिरी|अभी वाली|last video");
    private static final Pattern NO = Pattern.compile("कैंसल|cancel|रहने|रद्द|नहीं|मत |stop|रुको");
    private static final String[][] NUMBERS = {
            { "पहली", "पहला", "एक", "one", "first", "1", "नई", "नया", "latest", "लेटेस्ट", "आखिरी", "last" },
            { "दूसरी", "दूसरा", "दो", "two", "second", "2" },
            { "तीसरी", "तीसरा", "तीन", "three", "third", "3" },
            { "चौथी", "चौथा", "चार", "four", "fourth", "4" },
            { "पांचवी", "पाँचवी", "पांच", "पाँच", "five", "fifth", "5" },
            { "छठी", "छठा", "छह", "छः", "six", "sixth", "6" } };

    private static final class Video {
        Uri uri;
        String name;
        Bitmap picture;
    }

    static boolean handle(SaraWakeService wake, SaraControlService control, String command) {
        String t = command.toLowerCase(Locale.ROOT);
        if (!UPLOAD.matcher(t).find() || !VIDEO.matcher(t).find()) return false;
        String app = null, label = null;
        if (t.contains("youtube") || t.contains("यूट्यूब") || t.contains("यू ट्यूब")) { app = "com.google.android.youtube"; label = "YouTube"; }
        else if (t.contains("facebook") || t.contains("फेसबुक") || t.contains("फ़ेसबुक")) { app = "com.facebook.katana"; label = "Facebook"; }
        else if (t.contains("instagram") || t.contains("इंस्टा")) { app = "com.instagram.android"; label = "Instagram"; }
        else if (t.contains("whatsapp") || t.contains("व्हाट्स")) { app = "com.whatsapp"; label = "WhatsApp"; }
        if (app == null) return false;

        String permission = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_VIDEO : Manifest.permission.READ_EXTERNAL_STORAGE;
        if (wake.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
            wake.say("वीडियो देखने की अनुमति नहीं है। app खोलकर Wake Mode दोबारा चालू करें और Videos की अनुमति दें।");
            return true;
        }
        final String packageName = app, appName = label;
        new Thread(() -> {
            List<Video> videos = latest(wake);
            new Handler(Looper.getMainLooper()).post(() -> ask(wake, control, command, packageName, appName, videos));
        }).start();
        return true;
    }

    private static List<Video> latest(Context c) {
        List<Video> out = new ArrayList<>();
        String[] columns = { MediaStore.Video.Media._ID, MediaStore.Video.Media.DISPLAY_NAME };
        try (Cursor r = c.getContentResolver().query(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, columns, null, null,
                MediaStore.Video.Media.DATE_ADDED + " DESC")) {
            while (r != null && out.size() < 6 && r.moveToNext()) {
                Video v = new Video();
                v.uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, r.getLong(0));
                v.name = String.valueOf(r.getString(1));
                try {
                    if (Build.VERSION.SDK_INT >= 29) v.picture = c.getContentResolver().loadThumbnail(v.uri, new Size(240, 240), null);
                } catch (Exception ignored) {
                    // shown as a number only
                }
                out.add(v);
            }
        }
        return out;
    }

    private static void ask(SaraWakeService wake, SaraControlService control, String command, String app, String label, List<Video> videos) {
        if (videos.isEmpty()) {
            wake.say("फ़ोन में कोई वीडियो नहीं मिला।");
            return;
        }
        final boolean[] done = { false };
        java.util.function.IntConsumer pick = index -> {
            if (done[0]) return;
            done[0] = true;
            wake.cancelAnswer();
            control.dismiss();
            if (index >= 0) share(wake, control, command, app, label, videos.get(index));
        };
        List<Bitmap> pictures = new ArrayList<>();
        for (Video v : videos) pictures.add(v.picture);
        control.choose("कौन सी वीडियो? नंबर बोलें या दबाएँ", pictures, pick);
        if (NEWEST.matcher(command.toLowerCase(Locale.ROOT)).find()) {
            pick.accept(0);
            return;
        }
        wake.expectAnswer("कौन सी वीडियो डालूँ? नंबर बोलिए, एक सबसे नई है।", said -> {
            int index = number(said.toLowerCase(Locale.ROOT), videos.size());
            boolean cancel = index < 0 && NO.matcher(said.toLowerCase(Locale.ROOT)).find();
            if (index < 0 && !cancel) return false;
            new Handler(Looper.getMainLooper()).post(() -> pick.accept(index));
            return true;
        });
    }

    /** Which video was meant; -1 if no number was said. Later ordinals win over "एक" in "वीडियो एक दो". */
    static int number(String said, int count) {
        String[] words = said.replaceAll("[,.!?।]", " ").trim().split("\\s+");
        for (int i = NUMBERS.length - 1; i >= 0; i--) {
            for (String word : words) {
                for (String name : NUMBERS[i]) {
                    if (word.equals(name) && i < count) return i;
                }
            }
        }
        return -1;
    }

    private static void share(SaraWakeService wake, SaraControlService control, String command, String app, String label, Video video) {
        Intent send = new Intent(Intent.ACTION_SEND).setType("video/*").putExtra(Intent.EXTRA_STREAM, video.uri)
                .setPackage(app).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            control.startActivity(send);
        } catch (Exception e) {
            wake.say(label + " app इस फ़ोन में नहीं मिला या वीडियो नहीं ले रहा।");
            return;
        }
        wake.say(label + " पर वीडियो डाल रही हूँ");
        String goal = "Owner's request: " + command + "\nThe " + label + " upload/share screen is ALREADY OPEN with the chosen video (file name: "
                + video.name + "). Do not open the app again or pick another video. Write a good title, caption and hashtags, type them in, "
                + "use ask to read the title aloud and ask whether it is fine (yes, or what to change), apply the answer, then publish.";
        wake.startControl(goal, 2500);
    }
}
