# Pacote de avaliação com lista explícita. Rode na raiz após compilar.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $assets = node --input-type=module -e "import {assets} from './resources.mjs';console.log(JSON.stringify(assets))" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or -not $assets) { throw 'Lista de distribuição ausente.' }
    node portable.mjs --check
    if ($LASTEXITCODE -ne 0) { throw 'Versão portátil divergente.' }
    $files = @('Abrir Redact.exe','LEIA-ME.txt','LICENSE','Redact.html','server.mjs','resources.mjs',
        'local/api.mjs','local/engine.mjs','proximas/cli/antivirus.mjs','public/sw.js','canal/manifest.json','canal/regras.json')
    $files += @($assets | ForEach-Object { 'public/' + $_ })
    foreach ($file in $files) {
        $source = Get-Item -LiteralPath $file
        if ($source.PSIsContainer -or $source.LinkType -or $file.Contains('..') -or $file.Contains('.local')) {
            throw 'Recurso inválido.'
        }
    }
    $dest = Join-Path $root 'Redact-Windows-x64-0.7.0.zip'
    if (Test-Path -LiteralPath $dest) { throw 'Já existe um pacote com esse nome.' }
    $out = [IO.Compression.ZipFile]::Open($dest, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files) {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out,(Join-Path $root $file),('Redact/' + $file)) | Out-Null
        }
    } finally { $out.Dispose() }
    $check = [IO.Compression.ZipFile]::OpenRead($dest)
    try {
        if ($check.Entries.Count -ne $files.Count) {throw 'Pacote incompleto.'}
        foreach ($file in $files) {
            $stream = $check.GetEntry('Redact/' + $file).Open()
            try {
                $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash
                if ($hash -ne (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash) {throw 'Conteúdo divergente.'}
            } finally { $stream.Dispose() }
        }
    } finally { $check.Dispose() }
    Write-Output "Pacote Windows conferido. $($files.Count) arquivos. Sem ClamAV, bases ou dados de trabalho."
} finally { Pop-Location }
