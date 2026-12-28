# Só os recursos do pacote estático, sem chave privada, instalador ou perfis.
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $project
try {
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    node static.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao montar a pasta web.' }
    $web = (Resolve-Path -LiteralPath '.local/web').Path
    $zip = Join-Path $project 'Redact-Web-0.7.0.zip'
    $resources = node --input-type=module -e "import {assets} from './resources.mjs';console.log(JSON.stringify([...assets,'sw.js','LICENSE.txt','assets/rules/feed.json']))" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or !$resources -or (Test-Path -LiteralPath $zip)) { throw 'Lista ausente ou pacote já existente.' }
    $out = [IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $resources) {
            $source = Get-Item -LiteralPath (Join-Path $web $file)
            if ($source.LinkType -or $file.Contains('..') -or !$source.FullName.StartsWith($web + [IO.Path]::DirectorySeparatorChar)) { throw 'Origem inválida.' }
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out,$source.FullName,$file) | Out-Null
        }
    } finally { $out.Dispose() }
    $check = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
        if ($check.Entries.Count -ne $resources.Count) { throw 'Total divergente.' }
        foreach ($file in $resources) {
            $stream = $check.GetEntry($file).Open()
            try {
                if ((Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath (Join-Path $web $file) -Algorithm SHA256).Hash) { throw 'Conteúdo divergente.' }
            } finally { $stream.Dispose() }
        }
        Write-Output "Pacote web com $($check.Entries.Count) arquivos conferidos."
    } finally { $check.Dispose() }
} finally { Pop-Location }
