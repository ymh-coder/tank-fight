#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
坦克大战 (Tank Fight) — Windows / macOS 跨平台一键启动器
- 若本机端口尚未启动联机服务，则自动启动 60Hz 联机服务端并打开桌面游戏窗口
- 若本机服务端已在运行，则直接新开一个独立客户端窗口（方便单机多开测试联机！）
"""

import argparse
import os
import platform
import shutil
import socket
import subprocess
import sys
import threading
import time
import webbrowser

from server import get_lan_ips, run_server
import asyncio


def is_port_in_use(port, host="127.0.0.1"):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.35)
        return s.connect_ex((host, port)) == 0


def open_standalone_window(url):
    """
    优先使用系统已安装的 Edge / Chrome 以原生无边框独立应用窗口 (--app) 打开，
    若未检测到则回退至系统默认浏览器打开。
    """
    sys_name = platform.system()
    candidates = []

    if sys_name == "Darwin":  # macOS
        candidates = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        ]
    elif sys_name == "Windows":  # Windows 10 / 11 (自带 Edge)
        prog_files = [
            os.environ.get("PROGRAMFILES", r"C:\Program Files"),
            os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"),
            os.environ.get("LOCALAPPDATA", ""),
        ]
        for base in prog_files:
            if not base:
                continue
            candidates.extend([
                os.path.join(base, r"Google\Chrome\Application\chrome.exe"),
                os.path.join(base, r"Microsoft\Edge\Application\msedge.exe"),
            ])
    else:  # Linux
        for bin_name in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge"):
            found = shutil.which(bin_name)
            if found:
                candidates.append(found)

    for exe in candidates:
        if os.path.isfile(exe):
            try:
                subprocess.Popen(
                    [exe, f"--app={url}", "--window-size=1480,840"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return
            except Exception:
                pass

    webbrowser.open(url)


DEFAULT_CLOUD_HOST = "tank-fight-online.onrender.com"


def main():
    parser = argparse.ArgumentParser(description="坦克大战跨平台联机启动器")
    parser.add_argument("--port", type=int, default=8765, help="联机服务端口 (默认 8765)")
    parser.add_argument("--cloud", action="store_true", help="直接以独立桌面窗口打开 Render 公网联机版")
    parser.add_argument("--join", type=str, default="", help="直接连接远程房主域名或 IP:端口")
    parser.add_argument("--room", type=str, default="", help="指定加入的 4 位房间号")
    parser.add_argument("--server-only", action="store_true", help="仅启动联机服务器（不弹窗）")
    args = parser.parse_args()

    # 情况0：直接以原生桌面应用窗口打开已部署的公网云端服务器
    if args.cloud:
        room_q = f"?room={args.room}" if args.room else ""
        cloud_url = f"https://{DEFAULT_CLOUD_HOST}/{room_q}"
        print(f"正在打开公网联机桌面窗口: {cloud_url}")
        open_standalone_window(cloud_url)
        return

    # 情况1：直接作为客户端加入好友主机
    if args.join:
        is_domain = any(c.isalpha() for c in args.join) and not args.join.startswith("localhost")
        scheme = "https" if is_domain and ":" not in args.join else "http"
        host_part = args.join if (":" in args.join or is_domain) else f"{args.join}:{args.port}"
        room_q = f"?room={args.room}" if args.room else ""
        target_url = f"{scheme}://{host_part}/{room_q}"
        print(f"正在连接远程房间: {target_url}")
        open_standalone_window(target_url)
        return

    port = args.port
    room_q = f"?room={args.room}" if args.room else ""
    local_url = f"http://localhost:{port}/{room_q}"

    # 情况2：仅运行服务端
    if args.server_only:
        asyncio.run(run_server(host="0.0.0.0", port=port))
        return

    # 情况3：如果本机服务端已经在运行，直接多开一个客户端窗口方便本地联机调试
    if is_port_in_use(port):
        print(f"检测到本机联机服务器已在端口 {port} 运行，正在新开游戏窗口...")
        open_standalone_window(local_url)
        return

    # 情况4：启动本机服务器并自动打开客户端窗口
    def delayed_open():
        for _ in range(30):
            if is_port_in_use(port):
                break
            time.sleep(0.1)
        open_standalone_window(local_url)

    threading.Thread(target=delayed_open, daemon=True).start()

    try:
        asyncio.run(run_server(host="0.0.0.0", port=port))
    except KeyboardInterrupt:
        print("\n游戏服务器已关闭。")


if __name__ == "__main__":
    main()
