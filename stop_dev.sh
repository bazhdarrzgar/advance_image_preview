#!/bin/bash
PID_FILE=".dev_pids"
PORT_FILE=".dev_ports"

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

# Fallback / Double check ports using .dev_ports or defaults
PORTS_TO_CHECK="3000 5000 5173"
if [ -f "$PORT_FILE" ]; then
  PORTS_TO_CHECK=$(cat "$PORT_FILE")
fi

echo "Checking ports $PORTS_TO_CHECK for remaining processes..."
for port in $PORTS_TO_CHECK; do
  PORT_PID=$(lsof -t -i:$port 2>/dev/null)
  if [ -n "$PORT_PID" ]; then
    echo "Found process $PORT_PID on port $port. Terminating..."
    kill -9 $PORT_PID 2>/dev/null
  fi
done

# Clean up PORT_FILE if it exists
if [ -f "$PORT_FILE" ]; then
  rm "$PORT_FILE"
fi

echo "=========================================="
echo " All servers stopped."
echo "=========================================="
