$root = $PSScriptRoot
$url = 'http://localhost:8000/'
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css'; '.wasm'='application/wasm'; '.webp'='image/webp' }
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() } catch { Write-Host 'Port 8000 is busy. Close the other window and try again.'; Read-Host; exit }
try { Start-Process msedge "--app=$url" } catch { Start-Process $url }
Write-Host 'Keep this window open while you work.'
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if (-not $rel) { $rel = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($file.StartsWith($root + [IO.Path]::DirectorySeparatorChar) -and (Test-Path $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $types[[IO.Path]::GetExtension($file)]
      if ($type) { $res.ContentType = $type }
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $res.StatusCode = 404 }
  } catch {}
  try { $res.Close() } catch {}
}
