@echo off
title AI Hub
cd /d "%~dp0"
node cli.js dashboard
if errorlevel 1 pause
