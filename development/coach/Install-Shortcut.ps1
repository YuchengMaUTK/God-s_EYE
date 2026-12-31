# Run in Windows PowerShell or pwsh. Store only local paths in the shortcut.
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$entry=Join-Path $root 'coach\launch.mjs'
if (!(Test-Path -LiteralPath $entry)) {throw 'GodsEye launcher not found'}
$desktop=[Environment]::GetFolderPath('DesktopDirectory')
$name='GodsEye '+[char]0x667A+[char]0x80FD+[char]0x966A+[char]0x7EC3
$path=Join-Path $desktop ($name+'.lnk')
$shell=New-Object -ComObject WScript.Shell
$link=$shell.CreateShortcut($path)
if ((Test-Path -LiteralPath $path) -and $link.Arguments -ne ('"'+$entry+'"')) {throw 'An unrelated shortcut already has this name.'}
$link.TargetPath=$node
$link.WorkingDirectory=$root
$link.Arguments='"'+$entry+'"'
$link.Description=$name
$link.WindowStyle=7
# Fit the project logo in a transparent square and encode a Windows PNG icon.
Add-Type -AssemblyName System.Drawing
$dir=Join-Path $root 'assets\coach'
[void][IO.Directory]::CreateDirectory($dir)
$ico=Join-Path $dir 'GodsEye-Coach.ico'
$logo=[Drawing.Image]::FromFile((Join-Path $root 'src\logo.png'))
$bmp=[Drawing.Bitmap]::new(256,256)
$graphics=[Drawing.Graphics]::FromImage($bmp)
$png=[IO.MemoryStream]::new()
try {
  $w=[int](236*$logo.Width/$logo.Height)
  $graphics.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.DrawImage($logo,[int]((256-$w)/2),10,$w,236)
  $bmp.Save($png,[Drawing.Imaging.ImageFormat]::Png)
  [byte[]]$bytes=@(0,0,1,0,1,0,0,0,0,0,1,0,32,0)+[BitConverter]::GetBytes([int]$png.Length)+@(22,0,0,0)+$png.ToArray()
  [IO.File]::WriteAllBytes($ico,$bytes)
} finally {
  $png.Dispose(); $graphics.Dispose(); $bmp.Dispose(); $logo.Dispose()
}
$link.IconLocation=$ico+',0'
$link.Save()
$check=$shell.CreateShortcut($path)
if ($check.TargetPath -ne $node -or $check.Arguments -ne ('"'+$entry+'"')) {throw 'Shortcut verification failed'}
Write-Output $path
