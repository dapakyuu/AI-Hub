@echo off
title AI Hub
cd /d "%~dp0"
if not exist node_modules call npm install
node cli.js dashboard
if errorlevel 1 pause
