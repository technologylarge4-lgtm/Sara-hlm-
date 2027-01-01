package com.largetechnology.sara;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.media.AudioManager;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Phone actions. Calls and messages only open the dialer/app: the user presses the final button. */
@CapacitorPlugin(name = "SaraPhone", permissions = {
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }),
        @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = "call", strings = { Manifest.permission.CALL_PHONE }),
        @Permission(alias = "notify", strings = { "android.permission.POST_NOTIFICATIONS" }) })
public class SaraPhonePlugin extends Plugin {

    @PluginMethod
    public void listen(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
        try {
            startActivityForResult(call, i, "heard");
        } catch (Exception e) {
            call.reject("Voice input is not available on this phone.");
        }
    }

    @ActivityCallback
    private void heard(PluginCall call, ActivityResult result) {
        if (call == null) return;
        String text = "";
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> words = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (words != null && !words.isEmpty()) text = words.get(0);
        }
        call.resolve(new JSObject().put("text", text));
    }

    @PluginMethod
    public void wakeStatus(PluginCall call) {
        call.resolve(new JSObject().put("enabled", SaraWakeService.running).put("accessibility", SaraControlService.instance != null)
                .put("heard", SaraWakeService.lastHeard).put("error", SaraWakeService.lastError));
    }

    @PluginMethod
    public void openAccessibility(PluginCall call) {
        open(new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS));
        call.resolve();
    }

    @PluginMethod
    public void setWake(PluginCall call) {
        if (!Boolean.TRUE.equals(call.getBoolean("enabled", false))) {
            getContext().stopService(new Intent(getContext(), SaraWakeService.class));
            SaraWakeService.running = false;
            SaraWakeService.prefs(getContext()).edit().clear().apply();
            call.resolve();
            return;
        }
        if (getPermissionState("mic") != PermissionState.GRANTED || getPermissionState("call") == PermissionState.PROMPT
                || (android.os.Build.VERSION.SDK_INT >= 33 && getPermissionState("notify") == PermissionState.PROMPT)) {
            requestPermissionForAliases(android.os.Build.VERSION.SDK_INT >= 33 ? new String[] { "mic", "notify", "contacts", "call" } : new String[] { "mic", "contacts", "call" }, call, "wakeAnswered");
            return;
        }
        startWake(call);
    }

    @PermissionCallback
    private void wakeAnswered(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) {
            call.reject("Allow the microphone to use Wake Mode.");
            return;
        }
        startWake(call);
    }

    private void startWake(PluginCall call) {
        SaraWakeService.prefs(getContext()).edit()
                .putString("token", call.getString("token", ""))
                .putString("url", call.getString("url", ""))
                .putString("apiKey", call.getString("apiKey", "")).apply();
        androidx.core.content.ContextCompat.startForegroundService(getContext(), new Intent(getContext(), SaraWakeService.class));
        SaraWakeService.running = true;
        call.resolve();
    }

    private android.speech.tts.TextToSpeech tts;

    @PluginMethod
    public void openBattery(PluginCall call) {
        open(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        call.resolve();
    }

    @PluginMethod
    public void pauseWake(PluginCall call) {
        SaraWakeService.paused = Boolean.TRUE.equals(call.getBoolean("paused", false));
        call.resolve();
    }

    /** Speaks with the phone's own voice and resolves when it has finished. */
    @PluginMethod
    public void say(PluginCall call) {
        if (tts != null) tts.shutdown();
        tts = new android.speech.tts.TextToSpeech(getContext(), status -> {
            if (status != android.speech.tts.TextToSpeech.SUCCESS) {
                call.reject("Voice output is not available on this phone.");
                return;
            }
            tts.setLanguage(new java.util.Locale("hi", "IN"));
            tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { call.resolve(); }
                @Override public void onError(String id) { call.resolve(); }
                @Override public void onStop(String id, boolean interrupted) { call.resolve(); }
            });
            String text = call.getString("text", "");
            tts.speak(text.substring(0, Math.min(text.length(), 3500)), android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "sara");
        });
    }

    @PluginMethod
    public void shutUp(PluginCall call) {
        if (tts != null) tts.stop();
        call.resolve();
    }

    /** Full screen control: needs the user to switch on the SARA accessibility service. */
    @PluginMethod
    public void control(PluginCall call) {
        SaraControlService service = SaraControlService.instance;
        if (service == null) {
            open(new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS));
            call.reject("Turn on 'SARA HLM' in Accessibility settings, then try again.");
            return;
        }
        service.start(call.getString("goal", ""), call.getString("url", ""), call.getString("token", ""), call.getString("apiKey", ""));
        call.resolve();
    }

    @PluginMethod
    public void run(PluginCall call) {
        String action = call.getString("action", "");
        String target = call.getString("target", "").trim();
        boolean needsContact = action.equals("call") || action.equals("send_sms") || action.equals("send_whatsapp");
        if (needsContact && !isNumber(target) && getPermissionState("contacts") != PermissionState.GRANTED) {
            requestPermissionForAlias("contacts", call, "contactsAnswered");
            return;
        }
        perform(call, action, target, call.getString("text", ""));
    }

    @PermissionCallback
    private void contactsAnswered(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("Allow contacts access, or say the phone number.");
            return;
        }
        run(call);
    }

    private static boolean isNumber(String s) {
        return s.matches("\\+?[0-9 ()-]{3,20}");
    }

    private void perform(PluginCall call, String action, String target, String text) {
        try {
            switch (action) {
                case "call":
                    open(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number(target)))));
                    break;
                case "send_sms":
                    open(new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(number(target)))).putExtra("sms_body", text));
                    break;
                case "send_whatsapp": {
                    String digits = number(target).replaceAll("[^0-9]", "");
                    if (digits.length() == 11 && digits.startsWith("0")) digits = digits.substring(1);
                    if (digits.length() == 10) digits = "91" + digits;
                    open(new Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + digits + "?text=" + Uri.encode(text))));
                    break;
                }
                case "open_app":
                    openApp(target);
                    break;
                case "open_camera":
                    open(new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA));
                    break;
                case "set_volume":
                    setVolume(target.toLowerCase(Locale.ROOT));
                    break;
                default:
                    call.reject("This action is not supported yet.");
                    return;
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Could not do that on this phone." : e.getMessage());
        }
    }

    private void open(Intent intent) {
        getActivity().startActivity(intent);
    }

    private String number(String target) throws Exception {
        if (isNumber(target)) return target;
        if (target.isEmpty()) throw new Exception("Say a contact name or number.");
        Map<String, String> found = new LinkedHashMap<>();
        String[] columns = { ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER };
        try (Cursor c = getContext().getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, columns,
                columns[0] + " LIKE ?", new String[] { "%" + target + "%" }, null)) {
            while (c != null && c.moveToNext()) {
                if (target.equalsIgnoreCase(c.getString(0))) return c.getString(1);
                found.put(c.getString(0), c.getString(1));
            }
        }
        if (found.isEmpty()) throw new Exception("No contact named " + target);
        if (found.size() > 1) throw new Exception("Which one? " + String.join(", ", found.keySet()));
        return found.values().iterator().next();
    }

    private void openApp(String name) throws Exception {
        if (name.isEmpty()) throw new Exception("Say which app to open.");
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        String wanted = name.toLowerCase(Locale.ROOT);
        String match = null;
        for (ResolveInfo r : getContext().getPackageManager().queryIntentActivities(launcher, 0)) {
            String label = r.loadLabel(getContext().getPackageManager()).toString().toLowerCase(Locale.ROOT);
            if (label.equals(wanted)) { match = r.activityInfo.packageName; break; }
            if (match == null && label.contains(wanted)) match = r.activityInfo.packageName;
        }
        if (match == null) throw new Exception("App not found: " + name);
        open(getContext().getPackageManager().getLaunchIntentForPackage(match));
    }

    private void setVolume(String value) throws Exception {
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        String digits = value.replaceAll("[^0-9]", "");
        if (!digits.isEmpty()) {
            int percent = Math.min(100, Integer.parseInt(digits));
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(max * percent / 100f), AudioManager.FLAG_SHOW_UI);
        } else {
            boolean down = value.contains("down") || value.contains("low") || value.contains("kam");
            audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, down ? AudioManager.ADJUST_LOWER : AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI);
        }
    }
}
