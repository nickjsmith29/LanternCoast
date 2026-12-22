import SwiftUI
import Capacitor

// The standard Capacitor view. Landscape lock and the hidden status bar are set in Info.plist.
public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        CAPBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
