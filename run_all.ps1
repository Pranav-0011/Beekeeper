# Honey Chain - Quick Launch Script for Windows PowerShell
$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontendPath = Join-Path $projectRoot "frontend"
$backendHealthUrl = "http://127.0.0.1:8000/api/health"
$frontendUrl = "http://127.0.0.1:5173/"

function Test-BackendReady {
    try {
        $health = Invoke-RestMethod -Uri $backendHealthUrl -TimeoutSec 2
        return $health.status -eq "healthy"
    } catch {
        return $false
    }
}

function Test-FrontendReady {
    try {
        $response = Invoke-WebRequest -Uri $frontendUrl -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200
    } catch {
        return $false
    }
}

Set-Location $projectRoot

Write-Host "==========================================================" -ForegroundColor DarkYellow
Write-Host "   🐝 HONEY CHAIN: DECENTRALIZED APICULTURE PLATFORM     " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor DarkYellow

Write-Host "`n[1/3] Verifying Database Seeding..." -ForegroundColor Green
$env:PYTHONPATH = Join-Path $projectRoot "backend"
python backend/app/seed_data.py
if ($LASTEXITCODE -ne 0) {
    throw "Database initialization failed with exit code $LASTEXITCODE."
}

Write-Host "`n[2/3] Checking FastAPI Backend (Port 8000)..." -ForegroundColor Green
if (Test-BackendReady) {
    Write-Host "Backend is already healthy; reusing the existing service." -ForegroundColor Gray
} else {
    Write-Host "Starting FastAPI backend..." -ForegroundColor Green
    $backendCommand = "Set-Location -LiteralPath '$projectRoot'; python run_backend.py"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCommand -WorkingDirectory $projectRoot

    $backendReady = $false
    $backendDeadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $backendDeadline) {
        if (Test-BackendReady) {
            $backendReady = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $backendReady) {
        throw "Backend did not become healthy at $backendHealthUrl. Check the backend PowerShell window for startup errors."
    }
}

Write-Host "`n[3/3] Checking Vite Frontend (Port 5173)..." -ForegroundColor Green
if (Test-FrontendReady) {
    Write-Host "Frontend is already responding; reusing the existing service." -ForegroundColor Gray
} else {
    Write-Host "Starting Vite frontend..." -ForegroundColor Green
    $frontendCommand = "Set-Location -LiteralPath '$frontendPath'; npm run dev"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCommand -WorkingDirectory $projectRoot

    $frontendReady = $false
    $frontendDeadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $frontendDeadline) {
        if (Test-FrontendReady) {
            $frontendReady = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $frontendReady) {
        throw "Frontend did not become ready at $frontendUrl. Check the frontend PowerShell window for startup errors."
    }
}

Write-Host "`n✅ Honey Chain successfully launched!" -ForegroundColor Yellow
Write-Host "   Frontend Application: http://localhost:5173" -ForegroundColor White
Write-Host "   Public Verification:  http://localhost:5173/verify/HNY-2026-0001" -ForegroundColor White
Write-Host "   FastAPI Swagger Docs: http://localhost:8000/docs" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor DarkYellow
