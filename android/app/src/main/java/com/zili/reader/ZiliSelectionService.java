package com.zili.reader;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.net.Uri;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

/**
 * Opt-in Android accessibility service. It watches for a non-empty text
 * selection in other apps and opens Zili's lookup layer with the selected text
 * and its paragraph as context. It never stores or forwards events elsewhere.
 */
public class ZiliSelectionService extends AccessibilityService {
    private static final int MAX_SELECTION = 800;
    private static final long DEDUPE_WINDOW_MS = 2200;
    private String lastText = "";
    private long lastAt = 0;

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_VIEW_TEXT_SELECTION_CHANGED) return;
        if (event.getPackageName() != null && getPackageName().contentEquals(event.getPackageName())) return;

        AccessibilityNodeInfo node = null;
        try {
            node = event.getSource();
            if (node == null) return;
            CharSequence full = node.getText();
            if (full == null) return;
            int start = event.getFromIndex();
            int end = event.getToIndex();
            if (start < 0 || end <= start || end > full.length()) {
                start = node.getTextSelectionStart();
                end = node.getTextSelectionEnd();
            }
            if (start < 0 || end <= start || end > full.length() || end - start > MAX_SELECTION) return;

            String selected = full.subSequence(start, end).toString().trim();
            if (selected.isEmpty()) return;
            long now = System.currentTimeMillis();
            if (selected.equals(lastText) && now - lastAt < DEDUPE_WINDOW_MS) return;
            lastText = selected;
            lastAt = now;

            String uri = "zili://lookup?text=" + Uri.encode(selected)
                    + "&context=" + Uri.encode(full.toString());
            Intent intent = new Intent(this, MainActivity.class);
            intent.setAction(Intent.ACTION_VIEW);
            intent.setData(Uri.parse(uri));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(intent);
        } catch (Exception ignored) {
            // The active app may revoke its node or restrict selection access.
        }
    }

    @Override
    public void onInterrupt() {
        // No-op: the service has no continuous speech or feedback stream.
    }
}
