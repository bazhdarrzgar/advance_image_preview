@echo off
if not exist "server\node_modules" (
    echo ==========================================
    echo  ERROR: Server dependencies are missing!
    echo  Please run "install_deps.bat" first.
    echo ==========================================
    pause
    exit /b 1
)
if not exist "client\node_modules" (
    echo ==========================================
    echo  ERROR: Client dependencies are missing!
    echo  Please run "install_deps.bat" first.
    echo ==========================================
    pause
    exit /b 1
)

echo ==========================================
echo  Starting AetherView Development Servers
echo ==========================================

echo 1. Starting Backend Server in new window...
start "AetherView Backend (Port 3000)" cmd /k "cd server && nub run start"

echo 2. Starting Frontend Client in new window...
start "AetherView Frontend (Port 5173)" cmd /k "cd client && nub run dev"

echo ==========================================
echo  Dev servers launched!
echo  Open browser at http://localhost:5173
echo  To close, run "stop_dev.bat" or close the windows.
echo ==========================================
