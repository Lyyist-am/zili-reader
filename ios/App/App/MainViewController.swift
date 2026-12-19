import UIKit
import Capacitor

/// Registers Zili's local Capacitor plugin without requiring a separate plugin
/// package. Main.storyboard points its initial controller at this class.
final class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(ZiliOverlayPlugin())
    }
}
