# Export only product and model regions used by prototype/app.js. Never package raw store screenshots.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assets = Join-Path $PSScriptRoot '../assets'
function Export-Tile($source,$name,$x,$y,$w,$h) {
  $image = [Drawing.Bitmap]::new((Resolve-Path "$PSScriptRoot/../../docs/assets/$source").Path)
  $area = [Drawing.Rectangle]::new($image.Width*$x/100,$image.Height*$y/100,$image.Width*$w/100,$image.Height*$h/100)
  $tile = $image.Clone($area,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $tile.Save("$assets/$name.jpg",[Drawing.Imaging.ImageFormat]::Jpeg)
  $tile.Dispose()
  $image.Dispose()
}
Export-Tile 'poc-02/w01-jeans.jpg' W01 21 24.85 58 41.5
Export-Tile 'poc-02/w02-tee.jpg' W02 12 29 76 32
Export-Tile 'poc-02/w03-cargo.jpg' W03 24 17 52 55
Export-Tile 'poc-02/w04-jacket.jpg' W04 13 28 74 36
Export-Tile 'poc-01/02-denim.png' knit 62.7 1 37 32.7
Export-Tile 'poc-01/02-converse-everyday.png' denimBlack 0 0 62 100
Export-Tile 'poc-01/02-converse-everyday.png' s4 63 77 37 23
Export-Tile 'poc-01/editor-black-trousers.png' tailoredWhite 0 0 31.1 100
Export-Tile 'poc-01/editor-black-trousers.png' tailoredBlack 50 0 31.1 100
$i=0
foreach ($file in '01-cargo','02-denim','03-tailored','05-sport') {
  $src = "poc-01/$file.png"
  $split = if($i -eq 0){65}else{63}
  Export-Tile $src "look$i" 0 0 ($split-1) 100
  Export-Tile $src "p$i" $split 33 (100-$split) 44
  Export-Tile $src "s$i" $split 77 (100-$split) 23
  $i++
}
Export-Tile 'poc-02/henley-comparison.png' jeans 0 0 49.8 100
Export-Tile 'poc-02/henley-comparison.png' camo 50.2 0 49.8 100
foreach($i in 0..3){ Export-Tile 'poc-02/wardrobe-looks.png' "owned$i" ($i*25+0.1) 0 24.8 100 }
Copy-Item "$PSScriptRoot/../../docs/assets/poc-02/wardrobe.json" "$assets/wardrobe.json"
