@echo off
rem The phones of Tasmeer Multi (server/mobile-cli.js), run with the app's own exe as Node. A .cmd because a shell does not wait
rem for a program with windows, and then takes the keys meant for "Does the phone show the same code?" (Dec 27, 2026).
setlocal
set ELECTRON_RUN_AS_NODE=1
set "EXE=%~dp0..\..\..\Tasmeer Multi.exe"
if not exist "%EXE%" set "EXE=node"
"%EXE%" "%~dp0mobile-cli.js" %*
