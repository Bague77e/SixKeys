import AppKit
let base=URL(fileURLWithPath:"work/SixKeys.iconset")
try FileManager.default.createDirectory(at:base,withIntermediateDirectories:true)
func color(_ rgb:Int)->NSColor{
    NSColor(srgbRed:CGFloat((rgb>>16)&255)/255,green:CGFloat((rgb>>8)&255)/255,blue:CGFloat(rgb&255)/255,alpha:1)
}
func key(_ x:Int,_ y:Int,_ w:Int,_ h:Int,_ r:Int,_ top:Int,_ bottom:Int){
    let curve=NSBezierPath(roundedRect:NSRect(x:x,y:y,width:w,height:h),xRadius:CGFloat(r),yRadius:CGFloat(r))
    NSGradient(starting:color(bottom),ending:color(top))!.draw(in:curve,angle:90)
}
for n in [16,32,128,256,512] {
  for scale in [1,2] {
    let sz=n*scale
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:sz,pixelsHigh:sz,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
    let transform=NSAffineTransform()
    transform.scale(by:CGFloat(sz)/1024)
    transform.concat()
    key(100,95,824,824,188,0x566074,0x0B101A)
    key(106,106,812,808,184,0x30394C,0x10151F)
    for row in 0..<2 {
       for column in 0..<3 {
          let x=210+column*210, y=299+row*224
          let blue=row==1 && column==0
          key(x,y-11,184,191,49,0x080D17,0x060A11)
          key(x,y,184,192,49,blue ? 0x3A9EFF:0xE6EBF6,blue ? 0x1044AB:0x7C889D)
          key(x+4,y+18,176,172,45,blue ? 0x69C6FF:0xFFFFFF,blue ? 0x1D6EFF:0xCED8E9)
       }
    }
    NSGraphicsContext.restoreGraphicsState()
    let suffix=scale==2 ? "@2x":""
    try rep.representation(using:.png,properties:[:])!.write(to:base.appendingPathComponent("icon_\(n)x\(n)\(suffix).png"))
  }
}
