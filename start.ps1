# Inicia o backend Python (DummyOSPF + FastAPI + WebSocket) servindo o frontend compilado
Write-Host "Iniciando DinaMap (DummyOSPF + Mapa Dinamico) em http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Set-Location -Path "$PSScriptRoot\backend"
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000
