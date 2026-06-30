# AetherView Windows Batch Scripts (.bat)

This document provides information about the Windows batch files used to manage the AetherView project and the core commands inside them. The project provides equivalent `.sh` files for Linux/macOS users.

## 1. `install_deps.bat`
This script is used to install all the necessary dependencies for both the backend (server) and frontend (client). It checks for Node.js and the `nub` package manager (installing `nub` if it's missing) before proceeding. It falls back to `npm` if `nub` cannot be used.

**Key Commands in Script:**
- `where node` / `node --version`: Verifies Node.js is installed.
- `powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://nubjs.com/install.ps1 | iex"`: Installs `nub` if missing.
- `cd server` & `%PM_CMD% install`: Installs server dependencies.
- `cd client` & `%PM_CMD% install`: Installs client dependencies.

**How to Run Manually:**
Open your terminal and run these commands (you can use `npm` or `nub`):
```cmd
:: Install Server Dependencies
cd server
npm install
cd ..

:: Install Client Dependencies
cd client
npm install
cd ..
```

## 2. `run_dev.bat`
This script starts both the backend and frontend development servers in separate windows. It ensures dependencies are installed before launching.

**Key Commands in Script:**
- `start "AetherView Backend (Port 3000)" cmd /k "cd server && %PM_CMD% run start"`
- `start "AetherView Frontend (Port 5173)" cmd /k "cd client && %PM_CMD% run dev"`

**How to Run Manually:**
You will need to open **two separate terminal windows**.

**Terminal 1 (Backend):**
```cmd
cd server
npm run start
```

**Terminal 2 (Frontend):**
```cmd
cd client
npm run dev
```

## 3. `run_build.bat`
This script builds the frontend client for production and then runs both the backend server and the frontend preview server. It is useful for testing the production build locally.

**Key Commands in Script:**
- `cd client` & `call %PM_CMD% run build`: Builds the client assets.
- `start "AetherView Backend (Port 3000)" cmd /k "cd server && set PORT=3000 && %PM_CMD% run start"`
- `start "AetherView Frontend (Port 5173)" cmd /k "cd client && %PM_CMD% run preview -- --port 5173"`

**How to Run Manually:**

1. **Build the Client:**
```cmd
cd client
npm run build
cd ..
```

2. **Start Backend (Terminal 1):**
```cmd
cd server
set PORT=3000
npm run start
```

3. **Start Preview (Terminal 2):**
```cmd
cd client
npm run preview -- --port 5173
```

## 4. `stop_dev.bat`
This script gracefully stops any running AetherView processes by identifying processes utilizing the backend (3000) and frontend (5173) ports and forcefully terminating them.

**Key Commands in Script:**
- `netstat -aon | findstr /r /c:":3000 "` & `taskkill /F /PID %%a`
- `netstat -aon | findstr /r /c:":5173 "` & `taskkill /F /PID %%a`

**How to Run Manually:**
If you started the servers manually in your terminals, you do not need these commands. You can simply stop the processes by pressing:
`Ctrl + C` in each terminal window running a server.
