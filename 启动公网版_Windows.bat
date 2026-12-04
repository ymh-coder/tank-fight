@echo off
chcp 65001 >nul
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 run_game.py --cloud
    goto :end
)

where python >nul 2>nul
if %errorlevel%==0 (
    python run_game.py --cloud
    goto :end
)

start msedge --app=https://tank-fight-online.onrender.com --window-size=1480,840 2>nul || start https://tank-fight-online.onrender.com

:end
