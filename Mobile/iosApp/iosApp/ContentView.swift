import UIKit
import SwiftUI
import Shared

struct ComposeView: UIViewControllerRepresentable {
    func makeUIViewController(context: Self.Context) -> UIViewController {
        // Simulator memakai server BE di Mac yang sama. Ganti ke alamat server untuk perangkat asli.
        MainViewControllerKt.MainViewController(apiBaseUrl: "http://localhost:8787")
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Self.Context) {}
}

struct ContentView: View {
    var body: some View {
        ComposeView()
            .ignoresSafeArea(.keyboard)
    }
}
