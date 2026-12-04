[CmdletBinding()]
param(
    [switch]$SmokeTest,
    [switch]$TestShell
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$project = Split-Path $PSScriptRoot -Parent
$obj = Join-Path $PSScriptRoot 'obj'
$dist = Join-Path $project 'dist'
$release = Join-Path $project 'release'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler)) { throw 'The Windows .NET Framework x64 compiler is required.' }
New-Item -ItemType Directory -Path $obj, $release -Force | Out-Null
if ($TestShell) {
    $dist = Join-Path $obj 'test-ui'
    New-Item -ItemType Directory -Path $dist -Force | Out-Null
    '<!doctype html><html><body><div id="root"></div><script type="module" src="./app.js"></script></body></html>' | Set-Content -LiteralPath (Join-Path $dist 'index.html') -Encoding UTF8
    'document.getElementById("root").innerHTML="<main>LUX-Switch test</main>"' | Set-Content -LiteralPath (Join-Path $dist 'app.js') -Encoding UTF8
    $SmokeTest = $true
}
if (!(Test-Path -LiteralPath (Join-Path $dist 'index.html'))) { throw 'Run npm run build in the project root first.' }

$version = '1.0.3967.48'
$hash = 'C66357AC7F324EC9BCAFE5241706A023B4122D8C22300C31DE4B0EB220DB689E'
$package = Join-Path $obj 'webview2.nupkg'
if (!(Test-Path -LiteralPath $package) -or (Get-FileHash -LiteralPath $package).Hash -ne $hash) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    & curl.exe --fail --silent --show-error --location --retry 2 --max-time 90 $url --output $package
    if ($LASTEXITCODE -ne 0) { throw 'Could not download the WebView2 SDK.' }
}
if ((Get-FileHash -LiteralPath $package).Hash -ne $hash) { throw 'Unexpected Microsoft.Web.WebView2 package checksum.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$sdk = [IO.Compression.ZipFile]::OpenRead($package)
try {
    $resources = @(
        'lib/net462/Microsoft.Web.WebView2.Core.dll',
        'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
        'runtimes/win-x64/native/WebView2Loader.dll',
        'LICENSE.txt',
        'NOTICE.txt'
    )
    foreach ($name in $resources) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($sdk.GetEntry($name), (Join-Path $obj (Split-Path $name -Leaf)), $true)
    }
} finally {
    $sdk.Dispose()
}

& cargo build --release --locked --manifest-path (Join-Path $project 'agent-core/Cargo.toml')
if ($LASTEXITCODE) { throw 'Agent config engine build failed.' }
Copy-Item -LiteralPath (Join-Path $project 'agent-core/target/release/lux_agent.dll') -Destination $obj -Force
$payload = Join-Path $obj 'site.zip'
$notices = foreach ($library in @('react', 'react-dom', 'scheduler', 'lucide-react')) {
    $license = Join-Path $project "node_modules\$library\LICENSE"
    if ($TestShell -and !(Test-Path -LiteralPath $license)) { continue }
    $library
    Get-Content -LiteralPath $license -Raw
}
$notices += @('Agent core dependencies', (Get-Content -LiteralPath (Join-Path $project 'agent-core/THIRD-PARTY.txt') -Raw))
$notices += @('CC Switch v4.0.47', (Get-Content -LiteralPath (Join-Path $project 'agent-core/CC-Switch-LICENSE.txt') -Raw))
$notices += @('jose', (Get-Content -LiteralPath (Join-Path $project 'node_modules/jose/LICENSE.md') -Raw))
$notices += @('LobeHub Icons', (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'LobeIcons-LICENSE.txt') -Raw))
[IO.File]::WriteAllText((Join-Path $obj 'Frontend-LICENSES.txt'), ($notices -join [Environment]::NewLine))
if (Test-Path -LiteralPath $payload) { Remove-Item -LiteralPath $payload }
[IO.Compression.ZipFile]::CreateFromDirectory($dist, $payload, [IO.Compression.CompressionLevel]::Optimal, $false)
$exe = Join-Path $obj 'LUX-Switch.exe'
Push-Location $PSScriptRoot
try {
    $arguments = @(
        '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/debug-', '/codepage:65001',
        '/win32manifest:App.manifest', '/win32icon:brand.ico', '/out:obj\LUX-Switch.exe',
        '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
        '/r:System.IO.Compression.dll','/r:System.Net.Http.dll',
        '/r:obj\Microsoft.Web.WebView2.Core.dll', '/r:obj\Microsoft.Web.WebView2.WinForms.dll',
        '/resource:obj\Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.Core.dll',
        '/resource:obj\Microsoft.Web.WebView2.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll',
        '/resource:obj\WebView2Loader.dll,WebView2Loader.dll',
        '/resource:obj\Frontend-LICENSES.txt,Frontend-LICENSES.txt',
        '/resource:obj\LICENSE.txt,WebView2-LICENSE.txt', '/resource:obj\NOTICE.txt,WebView2-NOTICE.txt',
        '/resource:obj\site.zip,site.zip', 'Program.cs', 'MainWindow.cs', 'PanelClient.cs', 'BrowserLogin.cs', 'DeviceLogin.cs', 'AgentConfig.cs', '/resource:obj\lux_agent.dll,lux_agent.dll', '/r:System.Security.dll', '/r:System.Web.dll', '/r:System.Web.Extensions.dll'
    )
    & $compiler @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Windows desktop build failed.' }
} finally { Pop-Location }

# Run in a directory containing no adjacent SDK assemblies or UI assets.
$isolated = Join-Path $obj 'single-file'
New-Item -ItemType Directory -Force -Path $isolated | Out-Null
$standalone = Join-Path $isolated 'LUX-Switch.exe'
Copy-Item -LiteralPath $exe -Destination $standalone -Force
if ($SmokeTest) {
    $run = Start-Process -FilePath $standalone -ArgumentList '--smoke-test' -WorkingDirectory $isolated -WindowStyle Hidden -PassThru
    if (!$run.WaitForExit(35000)) { $run.Kill(); throw 'WebView2 smoke test timed out.' }
    if ($run.ExitCode -ne 0) { throw "WebView2 smoke test failed ($($run.ExitCode))." }
    Write-Host 'WebView2 verified: embedded JavaScript, mounted UI and isolated localStorage.'
}
if (!$TestShell) {
    $target = Join-Path $release 'LUX-Switch.exe'
    Copy-Item -LiteralPath $standalone -Destination $target -Force
    Get-Item -LiteralPath $target | Select-Object FullName,Length
}
