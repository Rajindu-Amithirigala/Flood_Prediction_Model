@echo off
rem Run by Windows Task Scheduler every 3 hours (task "FloodModelLive").
cd /d "%~dp0"
"C:\Python\python.exe" live_predict.py >> "..\data\live\runs.log" 2>&1
