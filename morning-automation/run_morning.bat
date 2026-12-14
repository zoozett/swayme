@echo off
chcp 65001 > nul
cd /d "%~dp0"
REM Morning check. Chrome must be open with the Claude in Chrome extension signed in.
claude --chrome "/morning-check"
pause
