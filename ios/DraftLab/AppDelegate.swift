import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = DraftLabViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class DraftLabViewController: UIViewController, UIDocumentPickerDelegate {
    private var webView: WKWebView!
    private var pendingExportURL: URL?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 20 / 255, green: 22 / 255, blue: 31 / 255, alpha: 1)
        configureWebView()
        loadEditor()
    }

    private func configureWebView() {
        let content = WKUserContentController()
        let handler = ExportMessageHandler(owner: self)
        content.add(handler, name: "draftlabExport")
        content.addUserScript(WKUserScript(
            source: Self.downloadHook,
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true
        ))

        let configuration = WKWebViewConfiguration()
        configuration.userContentController = content
        configuration.websiteDataStore = .default()

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
    }

    private func loadEditor() {
        guard let html = Bundle.main.url(forResource: "index", withExtension: "html") else {
            showError("Não foi possível abrir a interface do DraftLab.")
            return
        }
        webView.loadFileURL(html, allowingReadAccessTo: Bundle.main.bundleURL)
    }

    fileprivate func saveExport(_ message: Any) {
        guard let payload = message as? [String: Any],
              let encoded = payload["base64"] as? String,
              let data = Data(base64Encoded: encoded),
              !data.isEmpty,
              data.count <= 48 * 1024 * 1024 else {
            showError("Não foi possível preparar o arquivo exportado.")
            return
        }

        let rawName = (payload["name"] as? String ?? "DraftLab-export")
            .components(separatedBy: CharacterSet(charactersIn: "/\\\\:*?\"<>|"))
            .joined(separator: "_")
        let filename = rawName.isEmpty ? "DraftLab-export" : rawName
        let temporaryURL = FileManager.default.temporaryDirectory.appendingPathComponent(filename)

        do {
            try data.write(to: temporaryURL, options: .atomic)
            pendingExportURL = temporaryURL
            let picker = UIDocumentPickerViewController(forExporting: [temporaryURL], asCopy: true)
            picker.delegate = self
            picker.modalPresentationStyle = .formSheet
            present(picker, animated: true)
        } catch {
            showError("Falha ao gravar o arquivo exportado.")
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        removePendingExport()
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        removePendingExport()
    }

    private func removePendingExport() {
        if let pendingExportURL {
            try? FileManager.default.removeItem(at: pendingExportURL)
        }
        pendingExportURL = nil
    }

    private func showError(_ message: String) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.presentedViewController == nil else { return }
            let alert = UIAlertController(title: "DraftLab", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            self.present(alert, animated: true)
        }
    }

    private static let downloadHook = #"""
    (function () {
      if (window.__draftLabIOSExportHook || !window.webkit || !window.webkit.messageHandlers.draftlabExport) return;
      window.__draftLabIOSExportHook = true;
      var originalClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        var link = this;
        if (!link.download || !/^blob:/i.test(link.href)) return originalClick.call(link);
        var name = link.download || "DraftLab-export";
        fetch(link.href).then(function (response) { return response.blob(); }).then(function (blob) {
          var reader = new FileReader();
          reader.onloadend = function () {
            var result = String(reader.result || "");
            var comma = result.indexOf(",");
            if (comma >= 0) {
              window.webkit.messageHandlers.draftlabExport.postMessage({
                name: name,
                mime: blob.type || "application/octet-stream",
                base64: result.slice(comma + 1)
              });
            }
          };
          reader.readAsDataURL(blob);
        });
      };
    })();
    """#
}

private final class ExportMessageHandler: NSObject, WKScriptMessageHandler {
    weak var owner: DraftLabViewController?

    init(owner: DraftLabViewController) {
        self.owner = owner
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        owner?.saveExport(message.body)
    }
}
