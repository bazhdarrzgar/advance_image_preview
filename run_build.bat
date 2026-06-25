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
echo  Building and Starting AetherView in Build Mode
echo ==========================================

echo 1. Building client assets for production...
set VITE_API_URL=http://localhost:3000
cd client
call nub run build
if %ERRORLEVEL% neq 0 (
    echo Error building client assets.
    cd ..
    pause
    exit /b %ERRORLEVEL%
)
cd ..

echo 2. Starting Backend Server in new window...
start "AetherView Backend (Port 3000)" cmd /k "cd server && set PORT=3000 && nub run start"

echo 3. Starting Frontend Preview in new window (Port 5173)...
start "AetherView Frontend (Port 5173)" cmd /k "cd client && nub run preview -- --port 5173"

echo ==========================================
echo  Build mode servers launched!
echo  Open browser at http://localhost:5173
echo  To close, run "stop_dev.bat" or close the windows.
echo ==========================================
pause
