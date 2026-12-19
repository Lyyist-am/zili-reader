import Foundation
import Capacitor

/// iOS bridge for Zili's lookup layer.
///
/// iOS does not allow one app to observe text selections made in other apps.
/// Zili therefore uses its in-app long-press lookup, plus Apple Shortcuts /
/// `zili://lookup?text=...&context=...` links for bringing in text from outside.
/// The same JS overlay layer consumes the `selection` event on both platforms.
@objc(ZiliOverlayPlugin)
public class ZiliOverlayPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZiliOverlayPlugin"
    public let jsName = "ZiliOverlay"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getPendingLookup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isAccessibilityEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAccessibilitySettings", returnType: CAPPluginReturnPromise)
    ]

    private static let lock = NSLock()
    private static var pending: [String: String] = [:]

    /// Queue a lookup that arrived before the web layer finished loading.
    /// AppDelegate may call this for a cold start; normal `zili://` links also
    /// reach React through Capacitor App's launch URL and `appUrlOpen` events.
    public static func queueLookup(from url: URL) {
        guard url.scheme?.lowercased() == "zili", url.host?.lowercased() == "lookup" else { return }
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        let items = components.queryItems ?? []
        guard let rawText = items.first(where: { $0.name == "text" })?.value else { return }
        let text = String(rawText.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2400))
        guard !text.isEmpty else { return }
        var payload: [String: String] = ["text": text]
        if let rawContext = items.first(where: { $0.name == "context" })?.value {
            let context = String(rawContext.trimmingCharacters(in: .whitespacesAndNewlines).prefix(6000))
            if !context.isEmpty { payload["context"] = context }
        }
        lock.lock()
        pending = payload
        lock.unlock()
    }

    @objc func getPendingLookup(_ call: CAPPluginCall) {
        Self.lock.lock()
        let payload = Self.pending
        Self.pending = [:]
        Self.lock.unlock()
        if payload.isEmpty {
            call.resolve()
        } else {
            call.resolve(payload)
        }
    }

    /// Dismiss the native overlay layer (e.g. after a hardware keyboard shortcut).
    @objc func hide(_ call: CAPPluginCall) {
        notifyListeners("dismiss", data: [:])
        call.resolve()
    }

    /// iOS has no general cross-app selection permission. The JS settings page
    /// only renders the Android accessibility card, so this is a safe fallback.
    @objc func isAccessibilityEnabled(_ call: CAPPluginCall) {
        call.resolve(["enabled": false])
    }

    @objc func openAccessibilitySettings(_ call: CAPPluginCall) {
        call.resolve()
    }

    override public func load() {
        // Keep listeners ready for clipboard / Shortcuts extensions that reuse
        // the `selection` event once the bridge is live.
    }
}
