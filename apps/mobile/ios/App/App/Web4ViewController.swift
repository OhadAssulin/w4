// Registers W4's own native plugins with Capacitor.
import Capacitor
import UIKit

class Web4ViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(WebTabsPlugin())
        bridge?.registerPluginInstance(NotifyPlugin())
    }
}
