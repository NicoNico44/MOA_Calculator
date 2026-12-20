// Renders the app icons with CoreGraphics (no dependencies).
// Usage: swift tools/make-icons.swift   (run from the repo root)
import Foundation
import CoreGraphics
import ImageIO

func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((hex >> 16) & 0xff) / 255,
            green: CGFloat((hex >> 8) & 0xff) / 255,
            blue: CGFloat(hex & 0xff) / 255, alpha: a)
}

/// Clock position (0° = 12 o'clock, clockwise) at radius r, in a y-up frame centred on 0.
func pt(_ deg: CGFloat, _ r: CGFloat) -> CGPoint {
    let a = deg * .pi / 180
    return CGPoint(x: r * sin(a), y: r * cos(a))
}

func render(size: Int, content: CGFloat, path: String) {
    let S = CGFloat(size)
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    guard let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                              space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { fatalError("context") }
    // background: charcoal panel with a soft centre
    let bg = CGGradient(colorsSpace: cs, colors: [rgb(0x262b28), rgb(0x0e100f)] as CFArray, locations: [0, 1])!
    ctx.drawRadialGradient(bg, startCenter: CGPoint(x: S / 2, y: S * 0.55), startRadius: 0,
                           endCenter: CGPoint(x: S / 2, y: S / 2), endRadius: S * 0.78, options: [.drawsAfterEndLocation])

    ctx.translateBy(x: S / 2, y: S / 2)
    let k = S * content // content radius unit
    ctx.setLineCap(.round)

    // tick ring
    for i in 0..<60 {
        let major = i % 5 == 0
        ctx.setStrokeColor(major ? rgb(0xeee7d5, 0.92) : rgb(0xeee7d5, 0.32))
        ctx.setLineWidth(k * (major ? 0.018 : 0.010))
        ctx.move(to: pt(CGFloat(i) * 6, k * (major ? 0.392 : 0.412)))
        ctx.addLine(to: pt(CGFloat(i) * 6, k * 0.445))
        ctx.strokePath()
    }

    // main ring
    ctx.setStrokeColor(rgb(0xeee7d5))
    ctx.setLineWidth(k * 0.032)
    ctx.addEllipse(in: CGRect(x: -k * 0.33, y: -k * 0.33, width: k * 0.66, height: k * 0.66))
    ctx.strokePath()

    // wind signal arc (blue), 2 to 4 o'clock
    ctx.setStrokeColor(rgb(0x3fb8ea))
    ctx.setLineWidth(k * 0.058)
    ctx.addArc(center: .zero, radius: k * 0.33, startAngle: (90 - 55) * .pi / 180, endAngle: (90 - 115) * .pi / 180, clockwise: true)
    ctx.strokePath()

    // crosshair
    ctx.setStrokeColor(rgb(0xeee7d5))
    ctx.setLineWidth(k * 0.02)
    for d: CGFloat in [0, 90, 180, 270] {
        ctx.move(to: pt(d, k * 0.29))
        ctx.addLine(to: pt(d, k * 0.115))
        ctx.strokePath()
    }
    // elevation hash marks below centre
    ctx.setLineWidth(k * 0.014)
    for (i, r) in [0.16, 0.205, 0.25].enumerated() {
        let w = k * (i == 1 ? 0.05 : 0.032)
        ctx.move(to: CGPoint(x: -w, y: -k * CGFloat(r)))
        ctx.addLine(to: CGPoint(x: w, y: -k * CGFloat(r)))
        ctx.strokePath()
    }

    // centre: orange aim point
    ctx.setFillColor(rgb(0xf28a3a))
    ctx.addEllipse(in: CGRect(x: -k * 0.052, y: -k * 0.052, width: k * 0.104, height: k * 0.104))
    ctx.fillPath()

    guard let img = ctx.makeImage(),
          let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, "public.png" as CFString, 1, nil)
    else { fatalError("png") }
    CGImageDestinationAddImage(dest, img, nil)
    if !CGImageDestinationFinalize(dest) { fatalError("write \(path)") }
    print("wrote \(path)")
}

render(size: 180, content: 0.96, path: "icons/apple-touch-icon.png")
render(size: 192, content: 1.0, path: "icons/icon-192.png")
render(size: 512, content: 1.0, path: "icons/icon-512.png")
render(size: 512, content: 0.80, path: "icons/icon-maskable-512.png")
render(size: 32, content: 1.08, path: "icons/favicon-32.png")
