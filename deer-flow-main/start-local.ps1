$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$LogsDir = Join-Path $Root "logs"
$SandboxDir = Join-Path $BackendDir "sandbox"
$LuminaAIHome = Join-Path $BackendDir ".lumina-ai"

New-Item -ItemType Directory -Force -Path $LogsDir, $SandboxDir, $LuminaAIHome | Out-Null

$env:LUMINA_AI_PROJECT_ROOT = $Root
$env:LUMINA_AI_HOME = $LuminaAIHome
$env:PYTHONUNBUFFERED = "1"

$BackendPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
if (-not (Test-Path $BackendPython)) {
    Write-Error "Backend virtual environment not found at $BackendPython. Run 'cd backend && uv sync --locked' first."
}

Write-Host "Starting LuminaAI Gateway (http://127.0.0.1:8001)..." -ForegroundColor Cyan
$gatewayProc = Start-Process -FilePath $BackendPython `
    -ArgumentList "-m", "uvicorn", "app.gateway.app:app", "--host", "127.0.0.1", "--port", "8001" `
    -WorkingDirectory $BackendDir `
    -RedirectStandardOutput (Join-Path $LogsDir "gateway.stdout.log") `
    -RedirectStandardError (Join-Path $LogsDir "gateway.stderr.log") `
    -PassThru -NoNewWindow

Write-Host "Starting LuminaAI Frontend (http://127.0.0.1:3000)..." -ForegroundColor Cyan
$env:PORT = "3000"
$frontendProc = Start-Process -FilePath "node" `
    -ArgumentList "scripts/dev.mjs", "--hostname", "127.0.0.1" `
    -WorkingDirectory $FrontendDir `
    -RedirectStandardOutput (Join-Path $LogsDir "frontend.stdout.log") `
    -RedirectStandardError (Join-Path $LogsDir "frontend.stderr.log") `
    -PassThru -NoNewWindow

Write-Host ""
Write-Host "LuminaAI is starting!" -ForegroundColor Green
Write-Host "  Website:   http://localhost:3000"
Write-Host "  Workspace: http://localhost:3000/workspace"
Write-Host "  API Docs:  http://localhost:8001/docs"
Write-Host "  Logs:      $LogsDir"
Write-Host ""
Write-Host "Press Ctrl+C to stop both services." -ForegroundColor Yellow

try {
    Wait-Process -Id $gatewayProc.Id, $frontendProc.Id
} finally {
    if ($gatewayProc -and -not $gatewayProc.HasExited) { Stop-Process -Id $gatewayProc.Id -Force -ErrorAction SilentlyContinue }
    if ($frontendProc -and -not $frontendProc.HasExited) { Stop-Process -Id $frontendProc.Id -Force -ErrorAction SilentlyContinue }
}
