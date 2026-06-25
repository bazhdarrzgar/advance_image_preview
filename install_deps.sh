#!/bin/bash
echo "=========================================="
echo " Installing AetherView Dependencies"
echo "=========================================="

echo "1. Installing server dependencies..."
cd server && nub install
cd ..

echo "2. Installing client dependencies..."
cd client && nub install
cd ..

echo "=========================================="
echo " Dependency installation complete!"
echo " Run './run_dev.sh' to start the project."
echo "=========================================="
