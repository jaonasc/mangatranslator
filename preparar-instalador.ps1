$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$stage = Join-Path $project 'installer-engine'
New-Item -ItemType Directory -Force $stage | Out-Null
$runtime = Join-Path $stage '.venv\Scripts'
New-Item -ItemType Directory -Force $runtime | Out-Null
$archive = Join-Path $env:TEMP 'quadro-python-3.13.11-embed.zip'
function Get-Md5($file) { $md5 = [System.Security.Cryptography.MD5]::Create(); $stream = [System.IO.File]::OpenRead($file); try { return ([BitConverter]::ToString($md5.ComputeHash($stream))).Replace('-', '') } finally { $stream.Dispose(); $md5.Dispose() } }
if (-not (Test-Path $archive) -or (Get-Md5 $archive) -ne '31D4552395818632076260D39C5CE6CF') {
    Invoke-WebRequest 'https://www.python.org/ftp/python/3.13.11/python-3.13.11-embed-amd64.zip' -OutFile $archive
}
if ((Get-Md5 $archive) -ne '31D4552395818632076260D39C5CE6CF') { throw 'Falha na verificação do Python portátil.' }
Expand-Archive -Path $archive -DestinationPath $runtime -Force
@('python313.zip', '.', '..\Lib\site-packages', '..\..\src', 'import site') | Set-Content -Encoding ascii (Join-Path $runtime 'python313._pth')
$packages = Join-Path $stage '.venv\Lib\site-packages'
New-Item -ItemType Directory -Force $packages | Out-Null
Get-ChildItem (Join-Path $project 'motor\.venv\Lib\site-packages') -Exclude '*.pth', '__pycache__' | Copy-Item -Destination $packages -Recurse -Force
foreach ($item in @('src','llama','main.py','quadro.yaml','baixar-modelos.cjs','downloads.json')) { Copy-Item (Join-Path $project "motor\$item") -Destination $stage -Recurse -Force }
foreach ($name in @('gemma-model','llm-model')) {
    $target = Join-Path $stage $name
    New-Item -ItemType Directory -Force $target | Out-Null
    Copy-Item (Join-Path $project "motor\$name\baixar.cjs") $target -Force
    Copy-Item (Join-Path $project "motor\$name\downloads.json") $target -Force
}
& (Join-Path $runtime 'python.exe') -c "import numpy, PIL, onnxruntime, manga_translation.worker; print('Motor portátil validado')"
if ($LASTEXITCODE -ne 0) { throw 'O motor portátil não passou na verificação.' }
Push-Location $project
try { & npx.cmd electron-builder --win nsis --config electron-builder-installer.json; if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar o instalador.' } } finally { Pop-Location }
