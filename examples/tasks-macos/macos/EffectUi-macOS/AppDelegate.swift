import SwiftUI
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
struct EffectUiApp: App {
  @NSApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

  var body: some Scene {
    Window("Tasks", id: "main") {
      ReactNativeView(factory: appDelegate.reactNativeFactory)
        .background(WindowBackdrop())
        .ignoresSafeArea()
        .preferredColorScheme(.dark)
    }
    .windowStyle(.hiddenTitleBar)
    .defaultSize(width: 1000, height: 760)
  }
}

class AppDelegate: NSObject, NSApplicationDelegate {
  private let reactNativeDelegate: ReactNativeDelegate
  let reactNativeFactory: RCTReactNativeFactory

  override init() {
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
    super.init()
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    bundleURL()
  }

  // Clear, so the window's backdrop shows where the app draws nothing.
  override func customize(_ rootView: RCTRootView) {
    rootView.backgroundColor = .clear
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}

struct ReactNativeView: NSViewRepresentable {
  let factory: RCTReactNativeFactory

  func makeNSView(context: Context) -> NSView {
    let host = WindowHost()
    let root = factory.rootViewFactory.view(withModuleName: "EffectUi")
    root.frame = host.bounds
    root.autoresizingMask = [.width, .height]
    host.addSubview(root)
    return host
  }

  func updateNSView(_ nsView: NSView, context: Context) {}
}

// An empty unified toolbar makes the title bar 52 points tall, which puts
// the traffic lights in line with the app's top row.
class WindowHost: NSView {
  private var monitor: Any?

  override func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    guard let window, window.toolbar == nil else { return }
    window.toolbar = NSToolbar(identifier: "main")
    window.toolbarStyle = .unified
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    // Glass shows what's behind the window only where the window is clear.
    window.isOpaque = false
    window.backgroundColor = .clear
    monitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) {
      [weak window] event in
      if let window, event.window === window { Self.endEditing(window, for: event) }
      return event
    }
  }

  // AppKit keeps a text field focused through clicks on views that take no
  // focus. End editing on a click outside any text, or on Escape, as a
  // browser blurs an input.
  private static func endEditing(_ window: NSWindow, for event: NSEvent) {
    guard window.firstResponder is NSText else { return }
    if event.type == .keyDown {
      if event.keyCode == 53 { window.makeFirstResponder(nil) }
      return
    }
    var view = window.contentView?.superview?.hitTest(event.locationInWindow)
    while let current = view {
      if current is NSText || current is NSTextField { return }
      view = current.superview
    }
    window.makeFirstResponder(nil)
  }
}

// The desktop through Liquid Glass from macOS 26, or blurred before it,
// behind the React views, which leave it uncovered where they draw no
// background.
struct WindowBackdrop: NSViewRepresentable {
  func makeNSView(context: Context) -> NSView {
    if #available(macOS 26.0, *) {
      return NSGlassEffectView()
    }
    let view = NSVisualEffectView()
    view.material = .hudWindow
    view.blendingMode = .behindWindow
    view.state = .followsWindowActiveState
    return view
  }

  func updateNSView(_ nsView: NSView, context: Context) {}
}
