import SwiftUI
import Capacitor

// Same bridge view controller as the Capacitor default, plus: hide the home indicator bar so the
// board gets the whole screen (a swipe up from the edge still shows it), hide the status bar and lock landscape.
final class GameViewController: CAPBridgeViewController {
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GameViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
