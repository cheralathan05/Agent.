# MONOLITH Windows Local Agent

Connects your Windows laptop (alongside VS Code) to the MONOLITH Developer Automation & Project Control Center over an authenticated outbound WebSocket.

## Quick Setup (Windows PowerShell)

1. Open **MONOLITH → Developer Automation → Local Agent** in your browser and click **Generate Pairing Code**.
2. Pair this Windows machine:

```powershell
cd backend
.\.venv\Scripts\python.exe local_agent\monolith_agent.py pair --server http://127.0.0.1:8001 --code MLT-XXXX-XXXX --name "My Windows Laptop"
```

3. Start the Local Agent daemon (or use `scripts\run-local-agent.ps1`):

```powershell
.\.venv\Scripts\python.exe local_agent\monolith_agent.py run
```

Optionally restrict accessible directories with `--allow-root`:

```powershell
.\.venv\Scripts\python.exe local_agent\monolith_agent.py run --allow-root "C:\Users\you\Projects"
```
