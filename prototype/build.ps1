$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$assets = @{}
foreach($f in '01-cargo','02-denim','03-tailored','04-ecru','05-sport','02-converse','editor-black-trousers','02-converse-everyday','henley-comparison','wardrobe-looks','w01-jeans','w02-tee','w03-cargo','w04-jacket','fitting-studio'){
    $set = if($f -match '^(w|henley)'){ 'poc-02' }else{'poc-01'}
    $ext = if($f -match '^w0'){ 'jpg' }else{'png'}
    $img = [Drawing.Image]::FromFile((Join-Path $root "docs/assets/$set/$f.$ext"))
    $w = [Math]::Min($img.Width, $(if($f -eq 'fitting-studio'){2041}elseif($f -like 'w0*'){810}elseif($f -match '^(editor|wardrobe)'){1750}else{1050}))
    $bmp = [Drawing.Bitmap]::new($w,[int]($img.Height*$w/$img.Width))
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($img,0,0,$bmp.Width,$bmp.Height)
    $buffer = [IO.MemoryStream]::new()
    $bmp.Save($buffer,[Drawing.Imaging.ImageFormat]::Jpeg)
    $assets[$f] = [Convert]::ToBase64String($buffer.ToArray())
    $buffer.Dispose(); $g.Dispose(); $bmp.Dispose(); $img.Dispose()
}
$assets['knit-original'] = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$root/docs/assets/poc-01/knit-original.jpg"))
$js = @(foreach($script in 'app','fitting','taste','deepseek','seedream','flows'){[IO.File]::ReadAllText("$PSScriptRoot/$script.js")}) -join "`n"
$page = [IO.File]::ReadAllText("$PSScriptRoot/index.html").Replace('/*PRODUCT_STYLE*/',[IO.File]::ReadAllText("$PSScriptRoot/style.css")).Replace('/*PRODUCT_JS*/',$js).Replace('/*PRODUCT_ASSETS*/{}',($assets | ConvertTo-Json -Compress))
[IO.File]::WriteAllText("$root/OOTD.html",$page,[Text.UTF8Encoding]::new($false))
Get-Item "$root/OOTD.html" | Select-Object FullName,Length
