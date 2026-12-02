param(
  [string]$AllowRoot = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$Python = Join-Path $RepoRoot "deer-flow-main\backend\.venv\Scripts\python.exe"
$AgentScript = Join-Path $RepoRoot "deer-flow-main\backend\local_agent\monolith_agent.py"

if (-not (Test-Path $Python)) {
  $Python = Join-Path $RepoRoot "backend\.venv\Scripts\python.exe"
  $AgentScript = Join-Path $RepoRoot "backend\local_agent\monolith_agent.py"
}

if ($AllowRoot -ne "") {
  & $Python $AgentScript run --allow-root $AllowRoot
} else {
  & $Python $AgentScript run
}
