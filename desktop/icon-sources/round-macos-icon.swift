// Makes a macOS-style app icon: the artwork on a rounded square (Apple's 824 px grid on a 1024 canvas), soft shadow.
import AppKit
let args = CommandLine.arguments
let src = NSImage(contentsOfFile: args[1])!
let size = 1024.0, box = 824.0, inset = (size - box) / 2, radius = 185.4
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size), bitsPerSample: 8,
  samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let rect = NSRect(x: inset, y: inset + 10, width: box, height: box)
let path = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
let shadow = NSShadow(); shadow.shadowColor = NSColor.black.withAlphaComponent(0.3)
shadow.shadowOffset = NSSize(width: 0, height: -10); shadow.shadowBlurRadius = 20; shadow.set()
NSColor.white.setFill(); path.fill()
NSShadow().set()
path.addClip()
src.draw(in: rect, from: .zero, operation: .copy, fraction: 1)
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
