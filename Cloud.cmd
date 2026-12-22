@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
if not exist "runtime\node.exe" (
 echo Download the Windows ZIP from Releases and extract all files.
 pause
 exit /b 1
)
echo SkillRelay cloud sync uses a separate private GitHub repository.
echo See docs\cloud.md for requirements and data scope.
"runtime\node.exe" --disable-warning=ExperimentalWarning launcher.cjs cloud %*
set "result=%errorlevel%"
pause
exit /b %result%
