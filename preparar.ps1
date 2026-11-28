$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Instale o Node.js antes de continuar.' }
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { throw 'Instale o uv antes de continuar: https://docs.astral.sh/uv/getting-started/installation/' }
Push-Location (Join-Path $project 'motor')
try {
    uv sync
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar o motor.' }
    node baixar-modelos.cjs
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao baixar modelos. Execute novamente para continuar.' }
    $llama = Join-Path (Get-Location) 'llama'
    if (-not (Test-Path (Join-Path $llama 'llama-completion.exe'))) {
        $archive = Join-Path $env:TEMP 'quadro-llama-b12818.zip'
        Invoke-WebRequest 'https://github.com/ggml-org/llama.cpp/releases/download/b12818/llama-b12818-bin-win-cpu-x64.zip' -OutFile $archive
        Expand-Archive -Path $archive -DestinationPath $llama -Force
    }
    Push-Location llm-model
    try {
        node baixar.cjs
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao baixar o modelo de tradução contextual.' }
    } finally { Pop-Location }
    Push-Location gemma-model
    try {
        node baixar.cjs
        if ($LASTEXITCODE -ne 0) { throw "Falha ao baixar TranslateGemma." }
    } finally { Pop-Location }
} finally { Pop-Location }
Push-Location $project
try {
    npm install
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar o aplicativo.' }
    if (-not (Test-Path 'node_modules/electron/dist/electron.exe')) {
        node node_modules/electron/install.js
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao baixar o Electron.' }
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar o executável.' }
} finally { Pop-Location }
Write-Host 'Pronto. Abra dist/win-unpacked/Quadro.exe.'
