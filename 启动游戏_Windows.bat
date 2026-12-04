@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 坦克大战 - 跨平台多人联机服务
echo ========================================================
echo   正在启动《坦克大战》跨平台联机版 (Windows)...
echo ========================================================

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 run_game.py
    goto :end
)

where python >nul 2>nul
if %errorlevel%==0 (
    python run_game.py
    goto :end
)

where python3 >nul 2>nul
if %errorlevel%==0 (
    python3 run_game.py
    goto :end
)

echo [提示] 未检测到 Python 3 环境，请先安装 Python 3（安装时勾选 Add Python to PATH）。
pause

:end
