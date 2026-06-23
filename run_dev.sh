#!/bin/bash
PID_FILE=".dev_pids"

# Check if already running
if [ -f "$PID_FILE" ]; then
  echo "Development servers appear to be running already."
  echo "Please stop them first using './stop_dev.sh'."
  exit 1
fi

echo "=========================================="
echo " Starting AetherView Development Servers"
echo "=========================================="

# Start backend
echo "1. Launching Backend (Port 5000)..."
cd server
npm start > backend.log 2>&1 &
BACKEND_PID=$!
echo "   Backend started with PID $BACKEND_PID (Logs: server/backend.log)"
cd ..

# Start frontend
echo "2. Launching Frontend (Port 5173)..."
cd client
npm run dev > frontend.log 2>&1 &
FRONTEND_PID=$!
echo "   Frontend started with PID $FRONTEND_PID (Logs: client/frontend.log)"
cd ..

# Save PIDs to file
echo "$BACKEND_PID" > "$PID_FILE"
echo "$FRONTEND_PID" >> "$PID_FILE"

echo "=========================================="
echo " Dev servers running in background."
echo " Access dashboard: http://localhost:5173"
echo " To stop the servers, run: ./stop_dev.sh"
echo "=========================================="
