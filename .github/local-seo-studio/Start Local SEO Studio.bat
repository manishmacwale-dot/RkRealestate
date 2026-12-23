@echo off
setlocal
cd /d "%~dp0..\.."
set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
"%NODE_EXE%" ".github\local-seo-studio\server.mjs"
if errorlevel 1 pause
