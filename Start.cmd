@echo off
setlocal
cd /d "%~dp0"
set "NODE_OPTIONS="
set "NODE_PATH="
if not exist "runtime\node.exe" (
 echo Download the Windows ZIP from Releases and extract all files.
 pause
 exit /b 1
)
"runtime\node.exe" --disable-warning=ExperimentalWarning launcher.cjs
if errorlevel 1 pause
