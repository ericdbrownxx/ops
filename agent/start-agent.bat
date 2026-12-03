@echo off
rem Runs the Ops upload agent in this window (close the window to stop it).
cd /d "%~dp0"
node agent.mjs
pause
