#!/bin/bash
PID_FILE=".dev_pids"
PORT_FILE=".dev_ports"

# Check if already running
if [ -f "$PID_FILE" ]; then
  echo "Development servers appear to be running already."
  echo "Please stop them first using './stop_dev.sh'."
  exit 1
fi

# Check if node_modules are installed
if [ ! -d "server/node_modules" ] || [ ! -d "client/node_modules" ]; then
  echo "=========================================="
  echo " ERROR: Dependencies are not installed!"
  echo " Please run './install_deps.sh' first."
  echo "=========================================="
  exit 1
fi

# Function to check if a port is busy
is_port_busy() {
  local port=$1
  # Method 1: Using bash built-in /dev/tcp
  if (cat < /dev/null > /dev/tcp/127.0.0.1/$port) 2>/dev/null; then
    return 0
  fi
  # Method 2: Using lsof
  if command -v lsof >/dev/null 2>&1; then
    if lsof -i :$port -sTCP:LISTEN >/dev/null 2>&1; then
      return 0
    fi
  fi
  # Method 3: Using netstat
  if command -v netstat >/dev/null 2>&1; then
    if netstat -tuln | grep -q ":$port "; then
      return 0
    fi
  fi
  # Method 4: Using ss
  if command -v ss >/dev/null 2>&1; then
    if ss -tuln | grep -q ":$port "; then
      return 0
    fi
  fi
  return 1
}

# Function to find the next free port
find_free_port() {
  local port=$1
  while is_port_busy $port; do
    port=$((port + 1))
  done
  echo $port
}

# Determine ports
BACKEND_PORT=$(find_free_port 3000)
FRONTEND_PORT=$(find_free_port 5173)

# Determine package manager (nub or npm)
PM_CMD="nub"
if ! command -v nub &>/dev/null || ! nub --version &>/dev/null; then
  PM_CMD="npm"
fi
echo "[INFO] Using package manager: $PM_CMD"

echo "=========================================="
echo " Starting AetherView Development Servers"
echo "=========================================="

# Start backend
echo "1. Launching Backend (Port $BACKEND_PORT)..."
cd server
PORT=$BACKEND_PORT $PM_CMD run start > backend.log 2>&1 &
BACKEND_PID=$!
echo "   Backend started with PID $BACKEND_PID (Logs: server/backend.log)"
cd ..

# Start frontend
echo "2. Launching Frontend (Port $FRONTEND_PORT)..."
cd client
VITE_API_URL="http://localhost:$BACKEND_PORT" $PM_CMD run dev -- --port $FRONTEND_PORT > frontend.log 2>&1 &
FRONTEND_PID=$!
echo "   Frontend started with PID $FRONTEND_PID (Logs: client/frontend.log)"
cd ..

# Save PIDs to file
echo "$BACKEND_PID" > "$PID_FILE"
echo "$FRONTEND_PID" >> "$PID_FILE"

# Save Ports to file
echo "$BACKEND_PORT" > "$PORT_FILE"
echo "$FRONTEND_PORT" >> "$PORT_FILE"

echo "=========================================="
echo " Dev servers running in background."
echo " Access dashboard: http://localhost:$FRONTEND_PORT"
echo " To stop the servers, run: ./stop_dev.sh"
echo "=========================================="
