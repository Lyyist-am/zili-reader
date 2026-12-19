package com.zili.reader;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/**
 * Bridges Android text selection with the React lookup layer.
 *
 * Three entry points are supported without any special permission:
 *  - the text selection menu ("字里划词" -> ACTION_PROCESS_TEXT);
 *  - sharing selected text to Zili (ACTION_SEND);
 *  - deep links such as zili://lookup?text=prompt&context=...
 *
 * An optional accessibility service can also launch this activity when text is
 * selected in another app; that service is opt-in from system settings.
 */
@CapacitorPlugin(name = "ZiliOverlay")
public class ZiliOverlayPlugin extends Plugin {
    private static final int MAX_TEXT = 2400;
    private static final int MAX_CONTEXT = 6000;
    private static volatile ZiliOverlayPlugin instance;
    private static Pending pending;

    private static final class Pending {
        final String text;
        final String context;

        Pending(String text, String context) {
            this.text = text;
            this.context = context;
        }

        JSObject toJSObject() {
            JSObject data = new JSObject();
            data.put("text", text);
            if (context != null) data.put("context", context);
            return data;
        }
    }

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
    }

    @PluginMethod
    public void getPendingLookup(PluginCall call) {
        Pending next;
        synchronized (ZiliOverlayPlugin.class) {
            next = pending;
            pending = null;
        }
        if (next == null) {
            // Capacitor treats an omitted value as null on the JavaScript side.
            call.resolve();
            return;
        }
        call.resolve(next.toJSObject());
    }

    @PluginMethod
    public void hide(PluginCall call) {
        notifyListeners("dismiss", new JSObject());
        call.resolve();
    }

    @PluginMethod
    public void isAccessibilityEnabled(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", isAccessibilityServiceEnabled(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开系统无障碍设置", error);
        }
    }

    /** Reads text from a launch/share intent. Called from MainActivity#onNewIntent. */
    static void captureFromIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        String text = null;
        String context = null;
        try {
            if (Intent.ACTION_PROCESS_TEXT.equals(action)) {
                CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
                if (value != null) text = value.toString();
            } else if (Intent.ACTION_SEND.equals(action)) {
                if ("text/plain".equals(intent.getType())) {
                    CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                    if (value != null) text = value.toString();
                }
            } else if (Intent.ACTION_VIEW.equals(action)) {
                Uri data = intent.getData();
                if (data != null && "zili".equalsIgnoreCase(data.getScheme())
                        && "lookup".equalsIgnoreCase(data.getHost())) {
                    text = data.getQueryParameter("text");
                    context = data.getQueryParameter("context");
                }
            } else {
                return;
            }

            if (text == null) return;
            text = limit(text.trim(), MAX_TEXT);
            if (text.isEmpty()) return;
            if (context != null) {
                context = limit(context.trim(), MAX_CONTEXT);
                if (context.isEmpty()) context = null;
            }

            // Do not replay the same selection when Android recreates the activity.
            intent.setAction(Intent.ACTION_MAIN);
            intent.removeExtra(Intent.EXTRA_PROCESS_TEXT);
            intent.removeExtra(Intent.EXTRA_TEXT);
            intent.setData(null);

            emit(text, context);
        } catch (Exception ignored) {
            // A malformed intent must never crash the reader.
        }
    }

    private static void emit(String text, String context) {
        Pending payload = new Pending(text, context);
        ZiliOverlayPlugin plugin = instance;
        if (plugin != null) {
            // retainUntilConsumed=true makes a cold start lossless: the event is
            // delivered as soon as React calls addListener('selection').
            plugin.notifyListeners("selection", payload.toJSObject(), true);
        } else {
            synchronized (ZiliOverlayPlugin.class) {
                pending = payload;
            }
        }
    }

    private static String limit(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static boolean isAccessibilityServiceEnabled(Context context) {
        try {
            String expected = new ComponentName(context, ZiliSelectionService.class).flattenToString();
            String enabled = Settings.Secure.getString(
                    context.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (enabled == null) return false;
            String needle = expected.toLowerCase(Locale.ROOT);
            String shortNeedle = (context.getPackageName() + "/." + ZiliSelectionService.class.getSimpleName())
                    .toLowerCase(Locale.ROOT);
            String fullNeedle = (context.getPackageName() + "/" + ZiliSelectionService.class.getName())
                    .toLowerCase(Locale.ROOT);
            String haystack = enabled.toLowerCase(Locale.ROOT);
            return haystack.contains(needle) || haystack.contains(shortNeedle) || haystack.contains(fullNeedle);
        } catch (Exception ignored) {
            return false;
        }
    }
}
