import PhotosUI
import UIKit
import UniformTypeIdentifiers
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

final class DraftLabViewController: UIViewController, UIDocumentPickerDelegate, PHPickerViewControllerDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private var pendingExportURL: URL?
    private var openPanelCompletion: (([URL]?) -> Void)?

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
        webView.uiDelegate = self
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

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        guard presentedViewController == nil, openPanelCompletion == nil else {
            completionHandler(nil)
            return
        }
        openPanelCompletion = completionHandler

        if parameters.acceptTypes.contains(where: { $0.lowercased().hasPrefix("image/") }) {
            var configuration = PHPickerConfiguration()
            configuration.filter = .images
            configuration.selectionLimit = parameters.allowsMultipleSelection ? 0 : 1
            let picker = PHPickerViewController(configuration: configuration)
            picker.delegate = self
            present(picker, animated: true)
            return
        }

        let acceptedTypes = parameters.acceptTypes.compactMap { value -> UTType? in
            let value = value.trimmingCharacters(in: .whitespacesAndNewlines)
            if value.hasPrefix(".") {
                return UTType(filenameExtension: String(value.dropFirst()))
            }
            return UTType(mimeType: value)
        }
        let picker = UIDocumentPickerViewController(
            forOpeningContentTypes: acceptedTypes.isEmpty ? [.item] : acceptedTypes,
            asCopy: true
        )
        picker.allowsMultipleSelection = parameters.allowsMultipleSelection
        picker.delegate = self
        present(picker, animated: true)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true) { [weak self] in
            guard let self else { return }
            guard let provider = results.first?.itemProvider else {
                self.finishOpenPanel(nil)
                return
            }

            provider.loadObject(ofClass: UIImage.self) { [weak self] object, _ in
                guard let self else { return }
                guard let image = object as? UIImage,
                      let payload = self.imageFileData(image) else {
                    DispatchQueue.main.async { self.finishOpenPanel(nil) }
                    return
                }

                let url = FileManager.default.temporaryDirectory
                    .appendingPathComponent("DraftLab-Photo-\(UUID().uuidString).\(payload.fileExtension)")
                do {
                    try payload.data.write(to: url, options: .atomic)
                    DispatchQueue.main.async {
                        self.finishOpenPanel([url])
                        DispatchQueue.main.asyncAfter(deadline: .now() + 300) {
                            try? FileManager.default.removeItem(at: url)
                        }
                    }
                } catch {
                    DispatchQueue.main.async { self.finishOpenPanel(nil) }
                }
            }
        }
    }

    private func imageFileData(_ image: UIImage) -> (data: Data, fileExtension: String)? {
        let alphaInfo = image.cgImage?.alphaInfo
        let hasAlpha = alphaInfo == .first || alphaInfo == .last
            || alphaInfo == .premultipliedFirst || alphaInfo == .premultipliedLast
        if hasAlpha, let data = image.pngData() {
            return (data, "png")
        }
        guard let data = image.jpegData(compressionQuality: 0.92) else { return nil }
        return (data, "jpg")
    }

    private func finishOpenPanel(_ urls: [URL]?) {
        let completion = openPanelCompletion
        openPanelCompletion = nil
        completion?(urls)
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
        if openPanelCompletion != nil {
            finishOpenPanel(urls)
        } else {
            removePendingExport()
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        if openPanelCompletion != nil {
            finishOpenPanel(nil)
        } else {
            removePendingExport()
        }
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
