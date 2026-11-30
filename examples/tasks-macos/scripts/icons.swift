// Renders the SF Symbols the app uses to white PNGs
// in src/assets. The app tints them with `tintColor`.
//
//   swift scripts/icons.swift
import AppKit

let symbols = [
  "archivebox", "building.columns", "checklist", "magnifyingglass", "map",
  "mountain.2", "pin", "snowflake", "square.and.pencil", "sun.max", "tag",
  "tram", "tray", "water.waves"
]

let box: CGFloat = 20
let out = URL(fileURLWithPath: CommandLine.arguments[0])
  .deletingLastPathComponent()
  .appendingPathComponent("../src/assets", isDirectory: true)
  .standardizedFileURL

try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

func write(_ name: String, draw: (CGFloat) -> Void) throws {
  for scale in [1, 2] {
    let px = Int(box) * scale
    let rep = NSBitmapImageRep(
      bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
      samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
      colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: box, height: box)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    draw(box)
    NSGraphicsContext.restoreGraphicsState()
    let suffix = scale == 1 ? "" : "@\(scale)x"
    try rep.representation(using: .png, properties: [:])!
      .write(to: out.appendingPathComponent("\(name)\(suffix).png"))
  }
}

for symbol in symbols {
  let config = NSImage.SymbolConfiguration(pointSize: 15, weight: .regular)
  let image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)!
    .withSymbolConfiguration(config)!
  let name = symbol.replacingOccurrences(of: ".", with: "-")
  try write(name) { box in
    let size = image.size
    let rect = NSRect(
      x: (box - size.width) / 2, y: (box - size.height) / 2,
      width: size.width, height: size.height)
    image.draw(in: rect)
    NSColor.white.set()
    rect.fill(using: .sourceAtop)
  }
}
