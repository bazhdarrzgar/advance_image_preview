#!/bin/bash
PID_FILE=".dev_pids"

echo "=========================================="
echo " Stopping AetherView Servers"
echo "=========================================="

# Kill using PID file if it exists
if [ -f "$PID_FILE" ]; then
  echo "Stopping processes recorded in $PID_FILE..."
  while read -r pid; do
    if ps -p "$pid" > /dev/null; then
      echo "Killing process $pid..."
      kill "$pid" 2>/dev/null
    fi
  done < "$PID_FILE"
  rm "$PID_FILE"
fi

# Fallback / Double check ports 5000 and 5173
echo "Checking ports 5000 and 5173 for remaining processes..."

PORT_5000_PID=$(lsof -t -i:5000 2>/dev/null)
if [ -n "$PORT_5000_PID" ]; then
  echo "Found process $PORT_5000_PID on port 5000. Terminating..."
  kill -9 $PORT_5000_PID 2>/dev/null
fi

PORT_5173_PID=$(lsof -t -i:5173 2>/dev/null)
if [ -n "$PORT_5173_PID" ]; then
  echo "Found process $PORT_5173_PID on port 5173. Terminating..."
  kill -9 $PORT_5173_PID 2>/dev/null
fi

echo "=========================================="
echo " All servers stopped."
echo "=========================================="
