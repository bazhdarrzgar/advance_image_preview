@echo off
echo ==========================================
echo  Stopping AetherView Servers
echo ==========================================

echo Stopping processes running on Port 5000 (Backend)...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr /r /c:":5000 "') do (
    echo Killing PID %%a...
    taskkill /F /PID %%a >nul 2>&1
)

echo Stopping processes running on Port 5173 (Frontend)...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr /r /c:":5173 "') do (
    echo Killing PID %%a...
    taskkill /F /PID %%a >nul 2>&1
)

echo ==========================================
echo  Servers stopped.
echo ==========================================
pause
