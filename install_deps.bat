@echo off
echo ==========================================
echo  Installing AetherView Dependencies
echo ==========================================

echo 1. Installing server dependencies...
cd server
call npm install
if %ERRORLEVEL% neq 0 (
    echo Error installing server dependencies.
    exit /b %ERRORLEVEL%
)
cd ..

echo 2. Installing client dependencies...
cd client
call npm install
if %ERRORLEVEL% neq 0 (
    echo Error installing client dependencies.
    exit /b %ERRORLEVEL%
)
cd ..

echo ==========================================
echo  Dependency installation complete!
echo  Run "run_dev.bat" to start the project.
echo ==========================================
pause
