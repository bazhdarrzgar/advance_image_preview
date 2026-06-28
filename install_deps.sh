#!/bin/bash
echo "=========================================="
echo " Installing AetherView Dependencies"
echo "=========================================="

# ---- Step 0: Check for Node.js ----
if ! command -v node &> /dev/null; then
    echo ""
    echo "=========================================="
    echo " ERROR: Node.js is not installed!"
    echo " Please install Node.js from:"
    echo " https://nodejs.org"
    echo " Then re-run this script."
    echo "=========================================="
    exit 1
fi
echo "[OK] Node.js found: $(node --version)"

# ---- Step 1: Check for nub, install if missing ----
if ! command -v nub &> /dev/null; then
    echo ""
    echo " nub is not installed. Installing nub..."
    echo ""

    # Try the official shell installer
    echo " Attempting install via curl..."
    curl -fsSL https://nubjs.com/install.sh | bash

    # Reload PATH (installer typically updates shell profile)
    export PATH="$HOME/.nub/bin:$PATH"

    # Check again
    if ! command -v nub &> /dev/null; then
        echo ""
        echo " Shell install did not add nub to PATH."
        echo " Trying fallback: npm install -g @nubjs/nub ..."
        npm install -g --ignore-scripts=false @nubjs/nub
        if [ $? -ne 0 ]; then
            echo ""
            echo "=========================================="
            echo " ERROR: Failed to install nub."
            echo " Please install manually:"
            echo "   curl -fsSL https://nubjs.com/install.sh | bash"
            echo "   Or: npm install -g --ignore-scripts=false @nubjs/nub"
            echo "=========================================="
            exit 1
        fi
    fi
    echo ""
    echo " [OK] nub installed successfully!"
else
    echo "[OK] nub found: $(nub --version 2>/dev/null || echo 'version unknown')"
fi

# ---- Step 2: Determine package manager (nub or npm) ----
PM_CMD="nub"
if ! command -v nub &> /dev/null || ! nub --version &> /dev/null; then
    PM_CMD="npm"
fi
echo ""
echo "[INFO] Using package manager: $PM_CMD"

echo ""
echo "=========================================="
echo " Installing project dependencies"
echo "=========================================="

echo ""
echo "1. Installing server dependencies..."
cd server && $PM_CMD install
if [ $? -ne 0 ]; then
    echo "Error installing server dependencies."
    exit 1
fi
cd ..

echo ""
echo "2. Installing client dependencies..."
cd client && $PM_CMD install
if [ $? -ne 0 ]; then
    echo "Error installing client dependencies."
    exit 1
fi
cd ..

echo ""
echo "=========================================="
echo " Dependency installation complete!"
echo " Run './run_dev.sh' to start the project."
echo "=========================================="
