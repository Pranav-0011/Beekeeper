# Honey Chain - Quick Launch Script for Windows PowerShell
Write-Host "==========================================================" -ForegroundColor DarkYellow
Write-Host "   🐝 HONEY CHAIN: DECENTRALIZED APICULTURE PLATFORM     " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor DarkYellow

Write-Host "`n[1/3] Verifying Database Seeding..." -ForegroundColor Green
$env:PYTHONPATH = "backend"
python backend/app/seed_data.py

Write-Host "`n[2/3] Launching FastAPI Backend (Port 8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:PYTHONPATH='backend'; python run_backend.py"

Write-Host "`n[3/3] Launching Vite React Frontend (Port 5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location frontend; npm run dev"

Write-Host "`n✅ Honey Chain successfully launched!" -ForegroundColor Yellow
Write-Host "   Frontend Application: http://localhost:5173" -ForegroundColor White
Write-Host "   Public Verification:  http://localhost:5173/verify/HNY-2026-0001" -ForegroundColor White
Write-Host "   FastAPI Swagger Docs: http://localhost:8000/docs" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor DarkYellow
