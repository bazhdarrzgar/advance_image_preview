@echo off
echo ==========================================
echo  Starting AetherView Development Servers
echo ==========================================

echo 1. Starting Backend Server in new window...
start "AetherView Backend (Port 5000)" cmd /k "cd server && npm start"

echo 2. Starting Frontend Client in new window...
start "AetherView Frontend (Port 5173)" cmd /k "cd client && npm run dev"

echo ==========================================
echo  Dev servers launched!
echo  Open browser at http://localhost:5173
echo  To close, run "stop_dev.bat" or close the windows.
echo ==========================================
