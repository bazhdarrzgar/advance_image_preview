@echo off
echo ==========================================
echo  Installing AetherView Dependencies
echo ==========================================

:: ---- Step 0: Check for Node.js ----
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo.
    echo ==========================================
    echo  ERROR: Node.js is not installed!
    echo  Please install Node.js from:
    echo  https://nodejs.org
    echo  Then re-run this script.
    echo ==========================================
    pause
    exit /b 1
)
echo [OK] Node.js found: 
node --version

:: ---- Step 1: Check for nub, install if missing ----
where nub >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo.
    echo  nub is not installed. Installing nub...
    echo.

    :: Try installing via PowerShell installer (preferred)
    echo  Attempting install via PowerShell...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://nubjs.com/install.ps1 | iex"

    :: Refresh PATH so the current session can find nub
    call refreshenv >nul 2>nul

    :: Check again
    where nub >nul 2>nul
    if %ERRORLEVEL% neq 0 (
        echo.
        echo  PowerShell install did not add nub to PATH.
        echo  Trying fallback: npm install -g @nubjs/nub ...
        call npm install -g --ignore-scripts=false @nubjs/nub
        if %ERRORLEVEL% neq 0 (
            echo.
            echo ==========================================
            echo  ERROR: Failed to install nub.
            echo  Please install manually:
            echo    PowerShell:  irm https://nubjs.com/install.ps1 ^| iex
            echo    Or via npm:  npm install -g --ignore-scripts=false @nubjs/nub
            echo ==========================================
            pause
            exit /b 1
        )
    )
    echo.
    echo  [OK] nub installed successfully!
) else (
    echo [OK] nub found:
    nub --version
)

:: ---- Step 2: Determine package manager (nub or npm) ----
set "PM_CMD=npm"
nub --version >nul 2>nul
if %ERRORLEVEL% equ 0 set "PM_CMD=nub"
echo.
echo [INFO] Using package manager: %PM_CMD%

echo.
echo ==========================================
echo  Installing project dependencies
echo ==========================================

echo.
echo 1. Installing server dependencies...
cd server
call %PM_CMD% install
if %ERRORLEVEL% neq 0 (
    echo Error installing server dependencies.
    cd ..
    pause
    exit /b %ERRORLEVEL%
)
cd ..

echo.
echo 2. Installing client dependencies...
cd client
call %PM_CMD% install
if %ERRORLEVEL% neq 0 (
    echo Error installing client dependencies.
    cd ..
    pause
    exit /b %ERRORLEVEL%
)
cd ..

echo.
echo ==========================================
echo  Dependency installation complete!
echo  Run "run_dev.bat" to start the project.
echo ==========================================
pause
