@echo off
cd "%~dp0..\server"
set NODE_ENV=production
node server.js
