#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
坦克大战 (Tank Fight) — 跨平台实时联机权威服务端
支持 Windows / macOS，零第三方依赖（基于 Python 3 标准库 asyncio 实现 HTTP + RFC6455 WebSocket）
支持最多 5 人同房实时对战（组队对抗 1v1/2v1/2v2/3v2 & 混战模式 FFA & 智能 AI 陪练）
"""

import asyncio
import base64
import hashlib
import json
import math
import mimetypes
import os
import random
import socket
import struct
import sys
import time
from collections import deque
from urllib.parse import parse_qs, urlparse

from mqtt_bridge import (
    PUBLIC_CLUSTERS,
    PublicCloudBridge,
    client_direct_topic,
    room_req_topic,
    room_state_topic,
)

# ==================== 游戏核心常量 ====================
GRID_SIZE = 10          # 10x10 迷宫网格（与参考图拓扑完全一致）
CELL_SIZE = 72.0        # 单格像素尺寸
ARENA_SIZE = GRID_SIZE * CELL_SIZE  # 720x720 正方形竞技场

MAX_PLAYERS = 5         # 单房间最多支持 5 名玩家（含 AI）
TICK_RATE = 60          # 服务端物理帧率 60Hz
BROADCAST_RATE = 30     # 状态同步广播频率 30Hz（客户端插值渲染 60~144Hz）

TANK_RADIUS = 15.5      # 坦克碰撞圆半径
WALL_THICKNESS = 2.5    # 墙体碰撞半厚度
TANK_SPEED = 175.0      # 坦克移动速度 (px/s)
TANK_TURN_SPEED = 11.0  # 车体平滑转向角速度 (rad/s)

BULLET_RADIUS = 4.2     # 炮弹半径
BULLET_SPEED = 315.0    # 炮弹速度 (px/s)
BULLET_MAX_AGE = 6.5    # 炮弹最大存活秒数
BULLET_MAX_BOUNCES = 6  # 炮弹最大墙壁反弹次数
MAX_BULLETS_PER_TANK = 5
FIRE_COOLDOWN = 0.24    # 射击冷却秒数

ROUND_END_DELAY = 1.6   # 小局分出胜负后的残局等待秒数（支持同归于尽判定）

FFA_COLORS = ["green", "gray", "blue", "orange", "purple"]
WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


# ==================== 迷宫生成与参考图经典地图 ====================
def get_classic_reference_walls():
    """
    1:1 复刻用户参考图中的 10x10 迷宫墙体布局（归一化网格坐标 0..10）
    返回合并后的线段列表 [(x1, y1, x2, y2), ...]（像素坐标）
    """
    grid_segments = [
        # 外框四边
        (0, 0, 10, 0), (10, 0, 10, 10), (0, 10, 10, 10), (0, 0, 0, 10),
        # 顶部中央隔断
        (5, 0, 5, 2),
        # 左上区域
        (1, 1, 3, 1), (3, 1, 3, 2),
        (1, 2, 1, 4),
        (2, 3, 4, 3), (4, 2, 4, 3),
        # 中上与右上区域
        (4, 2, 7, 2), (7, 2, 7, 4), (6, 4, 7, 4), (6, 4, 6, 5),
        (6, 1, 8, 1), (8, 1, 8, 3), (8, 3, 9, 3),
        (9, 2, 10, 2),
        # 中部左右结构
        (0, 5, 2, 5), (2, 4, 2, 5), (2, 4, 4, 4),
        (5, 3, 5, 5), (4, 5, 5, 5),
        (5, 6, 7, 6), (7, 5, 7, 6), (7, 5, 10, 5),
        # 左下区域
        (1, 6, 3, 6), (1, 6, 1, 7),
        (3, 5, 3, 9),
        # 中下 H 形掩体
        (4, 6, 4, 9), (4, 7, 6, 7), (6, 7, 6, 9),
        # 右下出生区掩体
        (7, 7, 7, 10), (7, 7, 9, 7), (9, 6, 9, 7),
    ]
    return [
        (x1 * CELL_SIZE, y1 * CELL_SIZE, x2 * CELL_SIZE, y2 * CELL_SIZE)
        for (x1, y1, x2, y2) in grid_segments
    ]


def generate_random_maze():
    """
    生成连通、开阔、带战术环路的 10x10 迷宫，并将共线墙体合并为平滑长线段
    """
    n = GRID_SIZE
    # h_walls[r][c]: 水平墙 (c, r) -> (c+1, r), r in 0..n, c in 0..n-1
    # v_walls[r][c]: 垂直墙 (c, r) -> (c, r+1), r in 0..n-1, c in 0..n
    h_walls = [[True] * n for _ in range(n + 1)]
    v_walls = [[True] * (n + 1) for _ in range(n)]

    visited = [[False] * n for _ in range(n)]

    def neighbors(r, c):
        res = []
        if r > 0:
            res.append((r - 1, c, "U"))
        if r < n - 1:
            res.append((r + 1, c, "D"))
        if c > 0:
            res.append((r, c - 1, "L"))
        if c < n - 1:
            res.append((r, c + 1, "R"))
        return res

    def remove_wall(r, c, d):
        if d == "U":
            h_walls[r][c] = False
        elif d == "D":
            h_walls[r + 1][c] = False
        elif d == "L":
            v_walls[r][c] = False
        elif d == "R":
            v_walls[r][c + 1] = False

    # 1. 随机 DFS 生成连通生成树
    stack = [(random.randrange(n), random.randrange(n))]
    visited[stack[0][0]][stack[0][1]] = True
    while stack:
        cr, cc = stack[-1]
        unvisited = [(nr, nc, d) for (nr, nc, d) in neighbors(cr, cc) if not visited[nr][nc]]
        if unvisited:
            nr, nc, d = random.choice(unvisited)
            remove_wall(cr, cc, d)
            visited[nr][nc] = True
            stack.append((nr, nc))
        else:
            stack.pop()

    # 2. 消除大部分死胡同并随机打通约 48% 内部墙体，形成参考图同款开阔几何走廊
    for r in range(n):
        for c in range(n):
            closed_dirs = []
            if r > 0 and h_walls[r][c]:
                closed_dirs.append("U")
            if r < n - 1 and h_walls[r + 1][c]:
                closed_dirs.append("D")
            if c > 0 and v_walls[r][c]:
                closed_dirs.append("L")
            if c < n - 1 and v_walls[r][c + 1]:
                closed_dirs.append("R")
            if len(closed_dirs) >= 3 and random.random() < 0.85:
                remove_wall(r, c, random.choice(closed_dirs))

    for r in range(1, n):
        for c in range(n):
            if h_walls[r][c] and random.random() < 0.42:
                h_walls[r][c] = False
    for r in range(n):
        for c in range(1, n):
            if v_walls[r][c] and random.random() < 0.42:
                v_walls[r][c] = False

    # 避免出现内部孤立十字完全无墙的空旷区域：确保留有适度掩体
    segments = []
    # 合并水平共线墙体
    for r in range(n + 1):
        c = 0
        while c < n:
            if h_walls[r][c]:
                start_c = c
                while c < n and h_walls[r][c]:
                    c += 1
                segments.append((
                    start_c * CELL_SIZE, r * CELL_SIZE,
                    c * CELL_SIZE, r * CELL_SIZE
                ))
            else:
                c += 1

    # 合并垂直共线墙体
    for c in range(n + 1):
        r = 0
        while r < n:
            if v_walls[r][c]:
                start_r = r
                while r < n and v_walls[r][c]:
                    r += 1
                segments.append((
                    c * CELL_SIZE, start_r * CELL_SIZE,
                    c * CELL_SIZE, r * CELL_SIZE
                ))
            else:
                r += 1

    return segments


# ==================== 几何与碰撞辅助函数 ====================
def closest_point_on_segment(px, py, x1, y1, x2, y2):
    dx = x2 - x1
    dy = y2 - y1
    len_sq = dx * dx + dy * dy
    if len_sq <= 1e-9:
        return x1, y1
    t = ((px - x1) * dx + (py - y1) * dy) / len_sq
    t = max(0.0, min(1.0, t))
    return x1 + t * dx, y1 + t * dy


def shortest_angle_diff(a, b):
    diff = (b - a + math.pi) % (2.0 * math.pi) - math.pi
    return diff


def segment_intersects_segment(ax, ay, bx, by, cx, cy, dx, dy):
    """用于检测炮管穿墙与 AI 视线遮挡"""
    def ccw(p1x, p1y, p2x, p2y, p3x, p3y):
        return (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x)

    return (
        ccw(ax, ay, cx, cy, dx, dy) != ccw(bx, by, cx, cy, dx, dy)
        and ccw(ax, ay, bx, by, cx, cy) != ccw(ax, ay, bx, by, dx, dy)
    )


def has_line_of_sight(x1, y1, x2, y2, walls):
    for wx1, wy1, wx2, wy2 in walls:
        if segment_intersects_segment(x1, y1, x2, y2, wx1, wy1, wx2, wy2):
            return False
    return True


# ==================== 实体与房间数据结构 ====================
class PlayerTank:
    def __init__(self, pid, name, is_bot=False, writer=None):
        self.id = pid
        self.name = name
        self.is_bot = is_bot
        self.writer = writer  # WebSocket StreamWriter (AI 为 None)
        self.team = "green"   # "green" | "gray"（组队模式下使用）
        self.color = "green"  # 实际渲染颜色
        self.score = 0        # 混战模式个人得分 / 个人击杀统计
        self.kills = 0

        # 物理状态
        self.x = 100.0
        self.y = 100.0
        self.vx = 0.0
        self.vy = 0.0
        self.body_angle = 0.0
        self.turret_angle = 0.0
        self.alive = True
        self.last_fire_time = -999.0

        # 客户端输入与预测对齐序列号
        self.move_x = 0.0
        self.move_y = 0.0
        self.last_seq = 0
        self.pending_fid = 0
        self.fire_requested = False
        self.fire_held = False

        # 公网远程中继玩家标记
        self.is_remote_cloud = False
        self.last_remote_seen = time.monotonic()

        # AI 思考状态
        self.ai_waypoint = None
        self.ai_repath_at = 0.0
        self.ai_strafe_dir = 1.0
        self.ai_next_fire_delay = 0.0


class Bullet:
    _next_id = 1

    def __init__(self, owner_id, owner_team, x, y, angle, fid=0):
        self.id = Bullet._next_id
        Bullet._next_id += 1
        self.owner_id = owner_id
        self.owner_team = owner_team
        self.fid = fid
        self.x = x
        self.y = y
        self.vx = math.cos(angle) * BULLET_SPEED
        self.vy = math.sin(angle) * BULLET_SPEED
        self.created_at = time.monotonic()
        self.bounces = 0
        self.alive = True


class GameRoom:
    def __init__(self, code):
        self.code = code
        self.mode = "team"  # "team" (绿灰对抗，如参考图 2v2/3v2) | "ffa" (最多5人混战)
        self.self_damage = True  # 炮弹经墙壁反弹后是否可误伤自己
        self.players = {}   # pid -> PlayerTank (保持插入顺序，最多 5 个)
        self.bullets = []
        self.events = []    # 瞬时特效事件（开火、反弹火花、爆炸）随下一广播包下发

        self.team_scores = {"green": 0, "gray": 0}
        self.round_num = 1
        self.walls = get_classic_reference_walls()
        self.wall_boxes = self._build_wall_boxes()
        self.cell_graph = self._build_cell_graph()

        self.round_ending_at = None
        self.last_activity = time.monotonic()
        self.bot_seq = 1

    def _build_wall_boxes(self):
        """预计算墙体 AABB 包围盒，减少 90% 碰撞检测 CPU 开销（避免免费云 0.1 CPU 限流抖动）"""
        return [
            (x1, y1, x2, y2, min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
            for (x1, y1, x2, y2) in self.walls
        ]

    def _build_cell_graph(self):
        """根据当前像素墙体构建 10x10 寻路邻接表（供 AI 导航使用）"""
        graph = {(r, c): [] for r in range(GRID_SIZE) for c in range(GRID_SIZE)}
        for r in range(GRID_SIZE):
            for c in range(GRID_SIZE):
                cx = (c + 0.5) * CELL_SIZE
                cy = (r + 0.5) * CELL_SIZE
                for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < GRID_SIZE and 0 <= nc < GRID_SIZE:
                        nx = (nc + 0.5) * CELL_SIZE
                        ny = (nr + 0.5) * CELL_SIZE
                        if has_line_of_sight(cx, cy, nx, ny, self.walls):
                            graph[(r, c)].append((nr, nc))
        return graph

    def human_count(self):
        return sum(1 for p in self.players.values() if not p.is_bot)

    def assign_colors_and_teams(self):
        if self.mode == "team":
            for p in self.players.values():
                if p.team not in ("green", "gray"):
                    p.team = "green"
                p.color = p.team
        else:
            used = set()
            for p in self.players.values():
                if p.color not in FFA_COLORS or p.color in used:
                    for c in FFA_COLORS:
                        if c not in used:
                            p.color = c
                            break
                used.add(p.color)
                p.team = p.id  # FFA 模式下每人独立阵营

    def pick_balanced_team(self):
        greens = sum(1 for p in self.players.values() if p.team == "green")
        grays = sum(1 for p in self.players.values() if p.team == "gray")
        return "green" if greens <= grays else "gray"

    def add_player(self, pid, name, writer):
        # 如果房间满 5 人但里面有 AI 陪练，自动移除一个 AI 给真人让位
        if len(self.players) >= MAX_PLAYERS:
            bot_ids = [b.id for b in self.players.values() if b.is_bot]
            if bot_ids:
                self.remove_player(bot_ids[-1])
            else:
                return None, "房间已满（最多支持 5 人同时对战）"

        p = PlayerTank(pid, name, is_bot=False, writer=writer)
        p.team = self.pick_balanced_team()
        self.players[pid] = p
        self.assign_colors_and_teams()
        self.spawn_single_player(p)
        self.last_activity = time.monotonic()
        return p, None

    def add_bot(self, preferred_team=None):
        if len(self.players) >= MAX_PLAYERS:
            return None
        bid = f"bot_{self.bot_seq}_{random.randint(100, 999)}"
        self.bot_seq += 1
        bot = PlayerTank(bid, f"AI-{self.bot_seq - 1}", is_bot=True)
        bot.team = preferred_team if preferred_team in ("green", "gray") else self.pick_balanced_team()
        self.players[bid] = bot
        self.assign_colors_and_teams()
        self.spawn_single_player(bot)
        return bot

    def fill_preset_bots(self, preset):
        """一键配置 AI 陪练（如 1v1 或参考图同款 2v2 或 5人混战）"""
        # 先清理现有 AI
        for bid in [p.id for p in self.players.values() if p.is_bot]:
            del self.players[bid]

        if preset == "clear":
            self.assign_colors_and_teams()
            return

        if preset == "2v2":
            self.mode = "team"
            # 确保绿队 2 人、灰队 2 人（受限于最多 5 人上限）
            self.assign_colors_and_teams()
            while len(self.players) < 4:
                greens = sum(1 for p in self.players.values() if p.team == "green")
                grays = sum(1 for p in self.players.values() if p.team == "gray")
                target_team = "green" if greens < 2 else ("gray" if grays < 2 else self.pick_balanced_team())
                self.add_bot(preferred_team=target_team)
        elif preset == "1v1":
            self.mode = "team"
            self.assign_colors_and_teams()
            if len(self.players) < 2:
                my_teams = [p.team for p in self.players.values()]
                opp = "gray" if my_teams and my_teams[0] == "green" else "green"
                self.add_bot(preferred_team=opp)
        elif preset == "3v2":
            self.mode = "team"
            self.assign_colors_and_teams()
            while len(self.players) < 5:
                self.add_bot()
        elif preset == "ffa5":
            self.mode = "ffa"
            self.assign_colors_and_teams()
            while len(self.players) < 5:
                self.add_bot()

        self.start_new_round(keep_first_map=(self.round_num == 1 and len(self.bullets) == 0))

    def remove_player(self, pid):
        if pid in self.players:
            del self.players[pid]
            self.assign_colors_and_teams()
            self.last_activity = time.monotonic()

    def spawn_single_player(self, player):
        """为新加入玩家寻找远离敌人和子弹的安全格子中心出生"""
        candidates = [(r, c) for r in range(GRID_SIZE) for c in range(GRID_SIZE)]
        random.shuffle(candidates)
        best_cell = candidates[0]
        best_min_dist = -1.0

        others = [p for p in self.players.values() if p.id != player.id and p.alive]
        for r, c in candidates:
            px = (c + 0.5) * CELL_SIZE
            py = (r + 0.5) * CELL_SIZE
            if not others:
                best_cell = (r, c)
                break
            min_d = min(math.hypot(px - o.x, py - o.y) for o in others)
            if min_d > best_min_dist:
                best_min_dist = min_d
                best_cell = (r, c)

        player.x = (best_cell[1] + 0.5) * CELL_SIZE
        player.y = (best_cell[0] + 0.5) * CELL_SIZE
        angle = random.choice([0.0, math.pi / 2, math.pi, -math.pi / 2])
        player.body_angle = angle
        player.turret_angle = angle
        player.alive = True

    def start_new_round(self, keep_first_map=False):
        self.bullets.clear()
        self.round_ending_at = None
        if not keep_first_map:
            self.round_num += 1
            self.walls = generate_random_maze()
            self.wall_boxes = self._build_wall_boxes()
            self.cell_graph = self._build_cell_graph()

        self.assign_colors_and_teams()
        players_list = list(self.players.values())
        if not players_list:
            return

        # 如果是第一局经典地图且为 2v2，优先使用参考图四角经典站位，视觉体验拉满
        if keep_first_map and self.mode == "team":
            greens = [p for p in players_list if p.team == "green"]
            grays = [p for p in players_list if p.team == "gray"]
            green_spots = [
                (8.5 * CELL_SIZE, 9.1 * CELL_SIZE, -2.45),  # 右下（对应参考图“你”）
                (1.8 * CELL_SIZE, 2.4 * CELL_SIZE, 0.0),    # 左上绿坦克
                (1.5 * CELL_SIZE, 4.5 * CELL_SIZE, 0.0),
            ]
            gray_spots = [
                (1.2 * CELL_SIZE, 8.6 * CELL_SIZE, 0.0),    # 左下灰坦克
                (9.0 * CELL_SIZE, 1.2 * CELL_SIZE, math.pi / 2),  # 右上灰坦克
                (8.5 * CELL_SIZE, 4.5 * CELL_SIZE, math.pi),
            ]
            # 让真人优先出生在右下角经典位置
            greens.sort(key=lambda p: 1 if p.is_bot else 0)
            for idx, p in enumerate(greens):
                sx, sy, sa = green_spots[idx % len(green_spots)]
                p.x, p.y, p.body_angle, p.turret_angle, p.alive = sx, sy, sa, sa, True
            for idx, p in enumerate(grays):
                sx, sy, sa = gray_spots[idx % len(gray_spots)]
                p.x, p.y, p.body_angle, p.turret_angle, p.alive = sx, sy, sa, sa, True
            return

        # 通用安全分散出生算法（最大化敌对玩家间的最小距离）
        all_cells = [(r, c) for r in range(GRID_SIZE) for c in range(GRID_SIZE)]
        random.shuffle(all_cells)
        chosen = []
        for p in players_list:
            best_c = all_cells[0]
            best_score = -1.0
            for rc in all_cells:
                if rc in chosen:
                    continue
                px = (rc[1] + 0.5) * CELL_SIZE
                py = (rc[0] + 0.5) * CELL_SIZE
                enemies = [
                    other for other in players_list
                    if other.id != p.id and (self.mode == "ffa" or other.team != p.team)
                    and any(
                        abs(other.x - (c2[1] + 0.5) * CELL_SIZE) < 1 and abs(other.y - (c2[0] + 0.5) * CELL_SIZE) < 1
                        for c2 in chosen
                    )
                ]
                if enemies:
                    d = min(math.hypot(px - e.x, py - e.y) for e in enemies)
                elif chosen:
                    d = min(
                        math.hypot(px - (c2[1] + 0.5) * CELL_SIZE, py - (c2[0] + 0.5) * CELL_SIZE)
                        for c2 in chosen
                    )
                else:
                    d = 9999.0
                if d > best_score:
                    best_score = d
                    best_c = rc
            chosen.append(best_c)
            p.x = (best_c[1] + 0.5) * CELL_SIZE
            p.y = (best_c[0] + 0.5) * CELL_SIZE
            ang = random.uniform(-math.pi, math.pi)
            p.body_angle = ang
            p.turret_angle = ang
            p.alive = True
            p.move_x = 0.0
            p.move_y = 0.0
            p.fire_requested = False

    # ==================== AI 决策逻辑 ====================
    def _bfs_next_cell(self, start_rc, goal_rc):
        if start_rc == goal_rc:
            return goal_rc
        q = deque([start_rc])
        prev = {start_rc: None}
        while q:
            cur = q.popleft()
            if cur == goal_rc:
                break
            for nxt in self.cell_graph.get(cur, []):
                if nxt not in prev:
                    prev[nxt] = cur
                    q.append(nxt)
        if goal_rc not in prev:
            return start_rc
        step = goal_rc
        while prev[step] is not None and prev[step] != start_rc:
            step = prev[step]
        return step

    def update_ai(self, bot, now, dt):
        enemies = [
            p for p in self.players.values()
            if p.alive and p.id != bot.id and (self.mode == "ffa" or p.team != bot.team)
        ]
        if not enemies:
            bot.move_x = 0.0
            bot.move_y = 0.0
            return

        # 选择最近敌方目标
        target = min(enemies, key=lambda e: math.hypot(e.x - bot.x, e.y - bot.y))
        dist_to_target = math.hypot(target.x - bot.x, target.y - bot.y)

        # 1. 紧急躲避飞向自己的炮弹
        dodge_x, dodge_y = 0.0, 0.0
        for b in self.bullets:
            dx = bot.x - b.x
            dy = bot.y - b.y
            d = math.hypot(dx, dy)
            if d < 150.0:
                # 判断炮弹是否朝向自己飞行
                dot = dx * b.vx + dy * b.vy
                if dot > 0:
                    # 垂直于弹道方向横移闪避
                    perp_x, perp_y = -b.vy, b.vx
                    if perp_x * dx + perp_y * dy < 0:
                        perp_x, perp_y = -perp_x, -perp_y
                    norm = math.hypot(perp_x, perp_y) or 1.0
                    dodge_x += (perp_x / norm) * (160.0 - d)
                    dodge_y += (perp_y / norm) * (160.0 - d)

        if math.hypot(dodge_x, dodge_y) > 25.0:
            dn = math.hypot(dodge_x, dodge_y)
            bot.move_x = dodge_x / dn
            bot.move_y = dodge_y / dn
        else:
            # 2. 迷宫网格寻路靠近或战术走位
            my_rc = (
                max(0, min(GRID_SIZE - 1, int(bot.y // CELL_SIZE))),
                max(0, min(GRID_SIZE - 1, int(bot.x // CELL_SIZE))),
            )
            tg_rc = (
                max(0, min(GRID_SIZE - 1, int(target.y // CELL_SIZE))),
                max(0, min(GRID_SIZE - 1, int(target.x // CELL_SIZE))),
            )
            can_see = has_line_of_sight(bot.x, bot.y, target.x, target.y, self.walls)

            if can_see and dist_to_target < 210.0:
                # 保持安全距离横向走位
                if now > bot.ai_repath_at:
                    bot.ai_strafe_dir = random.choice([-1.0, 1.0])
                    bot.ai_repath_at = now + random.uniform(0.6, 1.4)
                ang = math.atan2(target.y - bot.y, target.x - bot.x) + bot.ai_strafe_dir * (math.pi / 2.2)
                bot.move_x = math.cos(ang)
                bot.move_y = math.sin(ang)
            else:
                if bot.ai_waypoint is None or now > bot.ai_repath_at:
                    nxt_rc = self._bfs_next_cell(my_rc, tg_rc)
                    bot.ai_waypoint = ((nxt_rc[1] + 0.5) * CELL_SIZE, (nxt_rc[0] + 0.5) * CELL_SIZE)
                    bot.ai_repath_at = now + 0.35
                wx, wy = bot.ai_waypoint
                wdx, wdy = wx - bot.x, wy - bot.y
                wd = math.hypot(wdx, wdy)
                if wd > 8.0:
                    bot.move_x = wdx / wd
                    bot.move_y = wdy / wd
                else:
                    bot.ai_repath_at = 0.0

        # 3. 瞄准与射击（直瞄或单次反弹盲射）
        desired_aim = math.atan2(target.y - bot.y, target.x - bot.x)
        can_shoot = has_line_of_sight(bot.x, bot.y, target.x, target.y, self.walls)

        diff = shortest_angle_diff(bot.turret_angle, desired_aim)
        bot.turret_angle += max(-6.5 * dt, min(6.5 * dt, diff))

        if can_shoot and abs(diff) < 0.22 and now >= bot.ai_next_fire_delay:
            # 避免对着过近墙壁直接自杀
            muzzle_d = has_line_of_sight(
                bot.x, bot.y,
                bot.x + math.cos(bot.turret_angle) * 48.0,
                bot.y + math.sin(bot.turret_angle) * 48.0,
                self.walls
            )
            if muzzle_d:
                bot.fire_requested = True
                bot.ai_next_fire_delay = now + random.uniform(0.45, 0.95)

    # ==================== 物理帧步进 ====================
    def step(self, dt):
        now = time.monotonic()

        # 更新所有坦克移动与旋转
        alive_tanks = [p for p in self.players.values() if p.alive]

        for p in alive_tanks:
            if p.is_bot:
                self.update_ai(p, now, dt)

            prev_x, prev_y = p.x, p.y
            mx, my = p.move_x, p.move_y
            mag = math.hypot(mx, my)
            if mag > 1e-4:
                nx, ny = mx / mag, my / mag
                speed_scale = min(1.0, mag)
                for _ in range(2):
                    p.x += nx * TANK_SPEED * speed_scale * (dt * 0.5)
                    p.y += ny * TANK_SPEED * speed_scale * (dt * 0.5)
                    self._resolve_tank_walls(p)

                target_body = math.atan2(ny, nx)
                adiff = shortest_angle_diff(p.body_angle, target_body)
                max_step = TANK_TURN_SPEED * dt
                if abs(adiff) <= max_step:
                    p.body_angle = target_body
                else:
                    p.body_angle += math.copysign(max_step, adiff)
            if dt > 1e-5:
                p.vx = (p.x - prev_x) / dt
                p.vy = (p.y - prev_y) / dt
            else:
                p.vx = 0.0
                p.vy = 0.0

        # 坦克与坦克之间的圆体弹性分离
        n_alive = len(alive_tanks)
        for i in range(n_alive):
            for j in range(i + 1, n_alive):
                a, b = alive_tanks[i], alive_tanks[j]
                dx = b.x - a.x
                dy = b.y - a.y
                dist = math.hypot(dx, dy)
                min_dist = TANK_RADIUS * 2.0
                if dist < min_dist:
                    if dist < 1e-5:
                        dx, dy, dist = 1.0, 0.0, 1.0
                    overlap = (min_dist - dist) * 0.5
                    ux, uy = dx / dist, dy / dist
                    a.x -= ux * overlap
                    a.y -= uy * overlap
                    b.x += ux * overlap
                    b.y += uy * overlap
                    self._resolve_tank_walls(a)
                    self._resolve_tank_walls(b)

        # 处理开火请求
        for p in alive_tanks:
            if p.fire_requested or p.fire_held:
                p.fire_requested = False
                self._try_fire(p, now)

        # 更新炮弹运动、墙壁反弹与击中判定
        sub_steps = 3
        sub_dt = dt / sub_steps
        for b in self.bullets:
            if not b.alive:
                continue
            age = now - b.created_at
            if age > BULLET_MAX_AGE:
                b.alive = False
                continue

            for _ in range(sub_steps):
                if not b.alive:
                    break
                b.x += b.vx * sub_dt
                b.y += b.vy * sub_dt

                # 墙壁镜面反弹检测 (带包围盒快速剪枝)
                bounced_this_sub = False
                min_r = BULLET_RADIUS + WALL_THICKNESS
                bx_cur, by_cur = b.x, b.y
                for wx1, wy1, wx2, wy2, minx, miny, maxx, maxy in self.wall_boxes:
                    if bx_cur < minx - min_r or bx_cur > maxx + min_r or by_cur < miny - min_r or by_cur > maxy + min_r:
                        continue
                    cx, cy = closest_point_on_segment(b.x, b.y, wx1, wy1, wx2, wy2)
                    dx = b.x - cx
                    dy = b.y - cy
                    dist = math.hypot(dx, dy)
                    if dist < min_r:
                        if dist < 1e-6:
                            # 正中墙线中心时根据墙体方向取法线
                            wdx, wdy = wx2 - wx1, wy2 - wy1
                            wlen = math.hypot(wdx, wdy) or 1.0
                            nx, ny = -wdy / wlen, wdx / wlen
                            if nx * b.vx + ny * b.vy > 0:
                                nx, ny = -nx, -ny
                        else:
                            nx, ny = dx / dist, dy / dist

                        # 推离墙体表面
                        b.x = cx + nx * (min_r + 0.4)
                        b.y = cy + ny * (min_r + 0.4)

                        # 仅当速度朝向墙面时反射速度分量
                        vn = b.vx * nx + b.vy * ny
                        if vn < 0 and not bounced_this_sub:
                            b.vx -= 2.0 * vn * nx
                            b.vy -= 2.0 * vn * ny
                            b.bounces += 1
                            bounced_this_sub = True
                            self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})
                            if b.bounces > BULLET_MAX_BOUNCES:
                                b.alive = False
                                break

                if not b.alive:
                    break

                # 坦克命中检测
                for target in self.players.values():
                    if not target.alive:
                        continue
                    # 刚发射前 0.35s 或尚未反弹时不判定打中发射者自己，防止贴墙开火秒自爆
                    if target.id == b.owner_id:
                        if b.bounces == 0 or not self.self_damage or (now - b.created_at) < 0.35:
                            continue
                    elif self.mode == "team" and target.team == b.owner_team:
                        # 组队模式下关闭队友误伤，体验更友好
                        continue

                    if math.hypot(target.x - b.x, target.y - b.y) <= (TANK_RADIUS + BULLET_RADIUS - 1.0):
                        target.alive = False
                        b.alive = False
                        if b.owner_id in self.players and b.owner_id != target.id:
                            self.players[b.owner_id].kills += 1
                        self.events.append({
                            "type": "explode",
                            "x": round(target.x, 1),
                            "y": round(target.y, 1),
                            "color": target.color,
                        })
                        break

        self.bullets = [b for b in self.bullets if b.alive]

        # 检查回合胜负与计分（需至少有 2 个参战阵营）
        self._check_round_end(now)

    def _resolve_tank_walls(self, tank):
        min_r = TANK_RADIUS + WALL_THICKNESS
        tx, ty = tank.x, tank.y
        for wx1, wy1, wx2, wy2, minx, miny, maxx, maxy in self.wall_boxes:
            if tx < minx - min_r or tx > maxx + min_r or ty < miny - min_r or ty > maxy + min_r:
                continue
            cx, cy = closest_point_on_segment(tank.x, tank.y, wx1, wy1, wx2, wy2)
            dx = tank.x - cx
            dy = tank.y - cy
            dist = math.hypot(dx, dy)
            if dist < min_r:
                if dist < 1e-6:
                    tank.x += min_r
                else:
                    push = min_r - dist
                    tank.x += (dx / dist) * push
                    tank.y += (dy / dist) * push
                tx, ty = tank.x, tank.y

    def _try_fire(self, tank, now):
        if now - tank.last_fire_time < FIRE_COOLDOWN:
            return
        active_count = sum(1 for b in self.bullets if b.owner_id == tank.id and b.alive)
        if active_count >= MAX_BULLETS_PER_TANK:
            return

        tank.last_fire_time = now
        fid = tank.pending_fid
        tank.pending_fid = 0
        ang = tank.turret_angle
        muzzle_dist = TANK_RADIUS + 8.5
        bx = tank.x + math.cos(ang) * muzzle_dist
        by = tank.y + math.sin(ang) * muzzle_dist

        if not has_line_of_sight(tank.x, tank.y, bx, by, self.walls):
            bx = tank.x + math.cos(ang) * 4.0
            by = tank.y + math.sin(ang) * 4.0
            bullet = Bullet(tank.id, tank.team, bx, by, ang, fid=fid)
            bullet.bounces = 1
        else:
            bullet = Bullet(tank.id, tank.team, bx, by, ang, fid=fid)

        self.bullets.append(bullet)
        self.events.append({
            "type": "fire",
            "x": round(bx, 1),
            "y": round(by, 1),
            "angle": round(ang, 3),
            "owner": tank.id,
            "fid": fid,
        })

    def _check_round_end(self, now):
        if len(self.players) < 2:
            self.round_ending_at = None
            return

        if self.mode == "team":
            has_green = any(p.team == "green" for p in self.players.values())
            has_gray = any(p.team == "gray" for p in self.players.values())
            if not (has_green and has_gray):
                self.round_ending_at = None
                return

            alive_green = any(p.alive and p.team == "green" for p in self.players.values())
            alive_gray = any(p.alive and p.team == "gray" for p in self.players.values())

            if not alive_green or not alive_gray:
                if self.round_ending_at is None:
                    self.round_ending_at = now + ROUND_END_DELAY
                elif now >= self.round_ending_at:
                    if alive_green and not alive_gray:
                        self.team_scores["green"] += 1
                        self.events.append({"type": "round_win", "winner": "绿队得分！"})
                    elif alive_gray and not alive_green:
                        self.team_scores["gray"] += 1
                        self.events.append({"type": "round_win", "winner": "灰队得分！"})
                    else:
                        self.events.append({"type": "round_win", "winner": "平局！同归于尽"})
                    self.start_new_round(keep_first_map=False)
        else:
            alive_players = [p for p in self.players.values() if p.alive]
            if len(alive_players) <= 1:
                if self.round_ending_at is None:
                    self.round_ending_at = now + ROUND_END_DELAY
                elif now >= self.round_ending_at:
                    if len(alive_players) == 1:
                        winner = alive_players[0]
                        winner.score += 1
                        self.events.append({"type": "round_win", "winner": f"{winner.name} 获胜！"})
                    else:
                        self.events.append({"type": "round_win", "winner": "平局！同归于尽"})
                    self.start_new_round(keep_first_map=False)

    def serialize_state(self, include_walls=False):
        greens = sum(1 for p in self.players.values() if p.team == "green")
        grays = sum(1 for p in self.players.values() if p.team == "gray")
        mode_label = f"{greens}v{grays}" if self.mode == "team" else f"{len(self.players)}人混战"

        payload = {
            "type": "state",
            "room": self.code,
            "mode": self.mode,
            "modeLabel": mode_label,
            "selfDamage": self.self_damage,
            "round": self.round_num,
            "teamScores": self.team_scores,
            "tanks": [
                {
                    "id": p.id,
                    "name": p.name,
                    "isBot": p.is_bot,
                    "team": p.team,
                    "color": p.color,
                    "score": p.score,
                    "kills": p.kills,
                    "x": round(p.x, 2),
                    "y": round(p.y, 2),
                    "vx": round(p.vx, 1),
                    "vy": round(p.vy, 1),
                    "ba": round(p.body_angle, 3),
                    "ta": round(p.turret_angle, 3),
                    "ack": p.last_seq,
                    "alive": p.alive,
                }
                for p in self.players.values()
            ],
            "bullets": [
                {
                    "id": b.id,
                    "owner": b.owner_id,
                    "fid": b.fid,
                    "x": round(b.x, 2),
                    "y": round(b.y, 2),
                    "vx": round(b.vx, 1),
                    "vy": round(b.vy, 1),
                }
                for b in self.bullets
            ],
            "events": self.events,
        }
        if include_walls:
            payload["walls"] = self.walls
        return payload


# ==================== 全局房间与免费公网云服务器桥接 ====================
ROOMS = {}  # room_code -> GameRoom
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").strip().rstrip("/")
CLOUD_BRIDGE = None  # PublicCloudBridge 实例


def get_cloud_status_dict():
    if CLOUD_BRIDGE is None:
        return {"cloudConnected": False, "cloudCluster": "global", "cloudLabel": "未启用"}
    return {
        "cloudConnected": CLOUD_BRIDGE.connected,
        "cloudCluster": CLOUD_BRIDGE.cluster_key,
        "cloudLabel": CLOUD_BRIDGE.cluster_info["label"],
    }


def set_public_url(url):
    """设置公网访问地址并实时广播给所有在线客户端，方便房主直接复制公网邀请链接"""
    global PUBLIC_URL
    PUBLIC_URL = (url or "").strip().rstrip("/")
    if not PUBLIC_URL:
        return
    encoded = encode_ws_text(json.dumps({
        "type": "public_url",
        "publicUrl": PUBLIC_URL,
    }, ensure_ascii=False))
    for room in list(ROOMS.values()):
        for p in list(room.players.values()):
            if not p.is_bot and p.writer and not p.writer.is_closing():
                try:
                    p.writer.write(encoded)
                except Exception:
                    pass


async def apply_player_command(room, player, msg):
    """统一处理本机玩家与公网中继远程玩家的操作指令"""
    mtype = msg.get("type")
    if mtype == "input":
        if "seq" in msg:
            player.last_seq = int(msg["seq"])
        player.move_x = max(-1.0, min(1.0, float(msg.get("mx", 0.0))))
        player.move_y = max(-1.0, min(1.0, float(msg.get("my", 0.0))))
        if "ta" in msg:
            player.turret_angle = float(msg["ta"])
        if msg.get("fire"):
            player.fire_requested = True
            if "fid" in msg:
                player.pending_fid = int(msg["fid"])
        player.fire_held = bool(msg.get("fireHeld", False))
        room.last_activity = time.monotonic()
    elif mtype == "rename":
        new_name = str(msg.get("name", "")).strip()[:12]
        if new_name:
            player.name = new_name
    elif mtype == "switch_team":
        if room.mode == "team":
            player.team = "gray" if player.team == "green" else "green"
            room.assign_colors_and_teams()
    elif mtype == "set_mode":
        new_mode = msg.get("mode")
        if new_mode in ("team", "ffa") and new_mode != room.mode:
            room.mode = new_mode
            if new_mode == "team":
                for idx, p in enumerate(room.players.values()):
                    p.team = "green" if idx % 2 == 0 else "gray"
            room.team_scores = {"green": 0, "gray": 0}
            for p in room.players.values():
                p.score = 0
            room.start_new_round(keep_first_map=False)
            await broadcast_room_walls(room)
    elif mtype == "toggle_self_damage":
        room.self_damage = not room.self_damage
    elif mtype == "bot_action":
        action = msg.get("action")
        if action == "add":
            room.add_bot(preferred_team=msg.get("team"))
        elif action == "remove":
            bot_ids = [b.id for b in room.players.values() if b.is_bot]
            if bot_ids:
                room.remove_player(bot_ids[-1])
        elif action in ("1v1", "2v2", "3v2", "ffa5", "clear"):
            room.fill_preset_bots(action)
            await broadcast_room_walls(room)
    elif mtype == "new_map":
        room.start_new_round(keep_first_map=False)
        await broadcast_room_walls(room)
    elif mtype == "reset_score":
        room.team_scores = {"green": 0, "gray": 0}
        for p in room.players.values():
            p.score = 0
            p.kills = 0
        room.start_new_round(keep_first_map=False)
        await broadcast_room_walls(room)


async def ensure_room_cloud_hosted(room):
    """将本机创建的房间注册到免费公网云服务器，允许异地玩家凭 4 位房间号直连加入"""
    if CLOUD_BRIDGE is None or getattr(room, "_cloud_cb", None) is not None:
        return

    async def on_cloud_req(_topic, payload):
        if room.code not in ROOMS:
            return
        op = payload.get("op")
        cid = str(payload.get("cid", "")).strip()
        if not cid:
            return

        if op == "join":
            clean_name = str(payload.get("name", "")).strip()[:12] or f"玩家{len(room.players) + 1}"
            if cid in room.players:
                p = room.players[cid]
                err = None
            else:
                p, err = room.add_player(cid, clean_name, writer=None)
            if err:
                await CLOUD_BRIDGE.publish(client_direct_topic(cid), {"type": "error", "message": err})
                return
            p.is_remote_cloud = True
            p.last_remote_seen = time.monotonic()
            room.last_activity = time.monotonic()
            await CLOUD_BRIDGE.publish(client_direct_topic(cid), {
                "type": "joined",
                "playerId": cid,
                "room": room.code,
                "lanIps": [],
                "publicUrl": PUBLIC_URL,
                **get_cloud_status_dict(),
                "port": 8765,
                "walls": room.walls,
                "state": room.serialize_state(include_walls=True),
            })
            await broadcast_room_walls(room)

        elif op == "msg":
            p = room.players.get(cid)
            if not p:
                return
            p.last_remote_seen = time.monotonic()
            data = payload.get("data") or {}
            if data.get("type") == "ping":
                await CLOUD_BRIDGE.publish(client_direct_topic(cid), {"type": "pong", "t": data.get("t")})
            else:
                await apply_player_command(room, p, data)

        elif op == "leave":
            room.remove_player(cid)

    room._cloud_cb = on_cloud_req
    await CLOUD_BRIDGE.subscribe(room_req_topic(room.code), on_cloud_req)


async def unhost_room_cloud(room):
    cb = getattr(room, "_cloud_cb", None)
    if CLOUD_BRIDGE is not None and cb is not None:
        room._cloud_cb = None
        await CLOUD_BRIDGE.unsubscribe(room_req_topic(room.code), cb)


def pop_room(code):
    room = ROOMS.pop(code, None)
    if room is not None:
        asyncio.create_task(unhost_room_cloud(room))


def get_or_create_room(code=None):
    if code and len(code) == 4 and code.isdigit():
        if code not in ROOMS:
            ROOMS[code] = GameRoom(code)
            asyncio.create_task(ensure_room_cloud_hosted(ROOMS[code]))
        return ROOMS[code]

    for _ in range(200):
        cand = str(random.randint(1000, 9999))
        if cand not in ROOMS:
            ROOMS[cand] = GameRoom(cand)
            asyncio.create_task(ensure_room_cloud_hosted(ROOMS[cand]))
            return ROOMS[cand]
    fallback = "4826"
    if fallback not in ROOMS:
        ROOMS[fallback] = GameRoom(fallback)
        asyncio.create_task(ensure_room_cloud_hosted(ROOMS[fallback]))
    return ROOMS[fallback]


_CACHED_LAN_IPS = None


def get_lan_ips():
    global _CACHED_LAN_IPS
    if _CACHED_LAN_IPS is not None:
        return _CACHED_LAN_IPS
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            ips.append(ip)
    except Exception:
        pass

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            addr = info[4][0]
            if addr and not addr.startswith("127.") and addr not in ips:
                ips.append(addr)
    except Exception:
        pass
    _CACHED_LAN_IPS = ips or ["127.0.0.1"]
    return _CACHED_LAN_IPS


# ==================== RFC 6455 WebSocket 编解码 ====================
def encode_ws_text(text):
    data = text.encode("utf-8")
    n = len(data)
    if n < 126:
        header = struct.pack(">BB", 0x81, n)
    elif n < 65536:
        header = struct.pack(">BBH", 0x81, 126, n)
    else:
        header = struct.pack(">BBQ", 0x81, 127, n)
    return header + data


def encode_ws_pong(payload=b""):
    n = min(len(payload), 125)
    return struct.pack(">BB", 0x8A, n) + payload[:n]


async def read_ws_frame(reader):
    """读取完整 WebSocket 帧，返回 (opcode, bytes_payload)，断开返回 (None, None)"""
    try:
        head = await reader.readexactly(2)
    except (asyncio.IncompleteReadError, ConnectionError):
        return None, None

    b0, b1 = head[0], head[1]
    opcode = b0 & 0x0F
    masked = (b1 >> 7) & 1
    length = b1 & 0x7F

    try:
        if length == 126:
            ext = await reader.readexactly(2)
            length = struct.unpack(">H", ext)[0]
        elif length == 127:
            ext = await reader.readexactly(8)
            length = struct.unpack(">Q", ext)[0]

        if length > 262144:  # 防护超大异常包
            return 0x08, b""

        mask_key = await reader.readexactly(4) if masked else None
        payload = await reader.readexactly(length) if length > 0 else b""
    except (asyncio.IncompleteReadError, ConnectionError):
        return None, None

    if masked and payload:
        unmasked = bytearray(length)
        for i in range(length):
            unmasked[i] = payload[i] ^ mask_key[i & 3]
        payload = bytes(unmasked)

    return opcode, payload


async def ws_send_json(writer, obj):
    if writer is None or writer.is_closing():
        return
    try:
        writer.write(encode_ws_text(json.dumps(obj, ensure_ascii=False)))
        await writer.drain()
    except Exception:
        pass


# ==================== HTTP 与 WebSocket 统一连接处理 ====================
async def handle_http_request(method, path, writer, server_port):
    parsed = urlparse(path)
    req_path = parsed.path
    head_only = method.upper() == "HEAD"

    if req_path == "/healthz":
        body = b"OK"
        headers = (
            "HTTP/1.1 200 OK\r\n"
            "Content-Type: text/plain; charset=utf-8\r\n"
            f"Content-Length: {len(body)}\r\n"
            "Connection: close\r\n\r\n"
        ).encode("utf-8")
        writer.write(headers if head_only else headers + body)
        await writer.drain()
        return

    if req_path == "/api/info":
        body = json.dumps({
            "port": server_port,
            "lanIps": get_lan_ips(),
            "publicUrl": PUBLIC_URL,
            **get_cloud_status_dict(),
            "activeRooms": [
                {"code": r.code, "count": len(r.players), "max": MAX_PLAYERS, "mode": r.mode}
                for r in ROOMS.values()
                if len(r.players) > 0
            ],
        }, ensure_ascii=False).encode("utf-8")
        headers = (
            "HTTP/1.1 200 OK\r\n"
            "Content-Type: application/json; charset=utf-8\r\n"
            f"Content-Length: {len(body)}\r\n"
            "Access-Control-Allow-Origin: *\r\n"
            "Cache-Control: no-cache\r\n"
            "Connection: close\r\n\r\n"
        ).encode("utf-8")
        writer.write(headers if head_only else headers + body)
        await writer.drain()
        return

    if req_path == "/" or req_path == "":
        req_path = "/index.html"

    # 防止目录穿越
    safe_rel = os.path.normpath(req_path.lstrip("/"))
    if safe_rel.startswith(".."):
        writer.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        await writer.drain()
        return

    full_path = os.path.join(STATIC_DIR, safe_rel)
    if not os.path.isfile(full_path):
        writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found")
        await writer.drain()
        return

    with open(full_path, "rb") as f:
        content = f.read()

    ctype, _ = mimetypes.guess_type(full_path)
    if not ctype:
        ctype = "application/octet-stream"
    if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
        ctype += "; charset=utf-8"

    resp_head = (
        f"HTTP/1.1 200 OK\r\n"
        f"Content-Type: {ctype}\r\n"
        f"Content-Length: {len(content)}\r\n"
        f"Access-Control-Allow-Origin: *\r\n"
        f"Cache-Control: no-cache\r\n"
        f"Connection: close\r\n\r\n"
    ).encode("utf-8")
    writer.write(resp_head if head_only else resp_head + content)
    await writer.drain()


async def handle_websocket_session(reader, writer, query_params, server_port):
    # 启用 TCP_NODELAY 降低实时输入与同步延迟
    sock = writer.get_extra_info("socket")
    if sock is not None:
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except Exception:
            pass

    pid = f"p_{random.randint(100000, 999999)}_{random.randint(10, 99)}"
    current_room = None
    player = None
    remote_room_code = None
    remote_state_cb = None
    remote_direct_cb = None
    session_name = ""

    async def cleanup_membership():
        nonlocal current_room, player, remote_room_code, remote_state_cb, remote_direct_cb
        if current_room and player:
            current_room.remove_player(player.id)
            if current_room.human_count() == 0:
                pop_room(current_room.code)
            current_room = None
            player = None
        if remote_room_code and CLOUD_BRIDGE is not None:
            old_code = remote_room_code
            remote_room_code = None
            if remote_state_cb:
                await CLOUD_BRIDGE.unsubscribe(room_state_topic(old_code), remote_state_cb)
                remote_state_cb = None
            if remote_direct_cb:
                await CLOUD_BRIDGE.unsubscribe(client_direct_topic(pid), remote_direct_cb)
                remote_direct_cb = None
            await CLOUD_BRIDGE.publish(room_req_topic(old_code), {"op": "leave", "cid": pid})

    async def try_join_remote_cloud_room(room_code, clean_name):
        nonlocal remote_room_code, remote_state_cb, remote_direct_cb
        if CLOUD_BRIDGE is None:
            return "not_found"
        await CLOUD_BRIDGE.wait_connected(timeout=1.8)
        if not CLOUD_BRIDGE.connected:
            return "not_found"

        loop = asyncio.get_running_loop()
        join_fut = loop.create_future()

        async def on_direct(_topic, data):
            dtype = data.get("type")
            if dtype in ("joined", "error") and not join_fut.done():
                join_fut.set_result(data)
                return
            await ws_send_json(writer, data)

        await CLOUD_BRIDGE.subscribe(client_direct_topic(pid), on_direct)
        await CLOUD_BRIDGE.publish(room_req_topic(room_code), {
            "op": "join",
            "cid": pid,
            "name": clean_name,
        })

        try:
            resp = await asyncio.wait_for(join_fut, timeout=0.85)
        except asyncio.TimeoutError:
            await CLOUD_BRIDGE.unsubscribe(client_direct_topic(pid), on_direct)
            return "not_found"

        if resp.get("type") == "error":
            await CLOUD_BRIDGE.unsubscribe(client_direct_topic(pid), on_direct)
            await ws_send_json(writer, resp)
            return "rejected"

        async def on_state(_topic, data):
            await ws_send_json(writer, data)

        remote_direct_cb = on_direct
        remote_state_cb = on_state
        remote_room_code = room_code
        await CLOUD_BRIDGE.subscribe(room_state_topic(room_code), on_state)
        resp["lanIps"] = get_lan_ips()
        resp["port"] = server_port
        resp.update(get_cloud_status_dict())
        await ws_send_json(writer, resp)
        return "joined"

    async def join_target_room(room_code, player_name):
        nonlocal current_room, player, session_name
        if player_name:
            session_name = player_name.strip()[:12]
        await cleanup_membership()

        # 若指定了 4 位房间号且不在本机内存中，优先通过免费公网服务器寻址远端好友创建的房间
        if room_code and len(room_code) == 4 and room_code.isdigit() and room_code not in ROOMS:
            probe_name = session_name or "玩家"
            remote_res = await try_join_remote_cloud_room(room_code, probe_name)
            if remote_res == "joined":
                return True
            if remote_res == "rejected":
                # 远端房间已满 5 人，为当前玩家分配一个新本地房间以免黑屏
                room_code = None

        room = get_or_create_room(room_code)
        await ensure_room_cloud_hosted(room)
        clean_name = session_name or f"玩家{len(room.players) + 1}"
        p, err = room.add_player(pid, clean_name, writer)
        if err:
            await ws_send_json(writer, {"type": "error", "message": err})
            return False

        current_room = room
        player = p
        if len(room.players) == 1 and room.round_num == 1:
            room.start_new_round(keep_first_map=True)

        await ws_send_json(writer, {
            "type": "joined",
            "playerId": pid,
            "room": room.code,
            "lanIps": get_lan_ips(),
            "publicUrl": PUBLIC_URL,
            **get_cloud_status_dict(),
            "port": server_port,
            "walls": room.walls,
            "state": room.serialize_state(include_walls=True),
        })
        await broadcast_room_walls(room)
        return True

    init_room = (query_params.get("room", [""])[0] or "").strip()
    init_name = (query_params.get("name", [""])[0] or "").strip()
    await join_target_room(init_room if init_room else None, init_name)

    try:
        while True:
            opcode, payload = await read_ws_frame(reader)
            if opcode is None or opcode == 0x08:
                break
            if opcode == 0x09:
                writer.write(encode_ws_pong(payload))
                await writer.drain()
                continue
            if opcode != 0x01:
                continue

            try:
                msg = json.loads(payload.decode("utf-8"))
            except Exception:
                continue

            mtype = msg.get("type")
            if mtype == "join_room":
                target_code = str(msg.get("room", "")).strip()
                pname = str(msg.get("name", session_name or (player.name if player else ""))).strip()
                await join_target_room(target_code if target_code else None, pname)

            elif mtype == "set_cloud_cluster" and CLOUD_BRIDGE is not None:
                cluster = str(msg.get("cluster", "global")).strip()
                if cluster in PUBLIC_CLUSTERS:
                    await CLOUD_BRIDGE.switch_cluster(cluster)
                    await CLOUD_BRIDGE.wait_connected(timeout=2.5)
                    # 切换节点后如果当前在本机房间，确保重新订阅公网主题
                    if current_room:
                        await ensure_room_cloud_hosted(current_room)
                    await ws_send_json(writer, {
                        "type": "cloud_status",
                        **get_cloud_status_dict(),
                    })

            elif remote_room_code and CLOUD_BRIDGE is not None:
                if mtype == "rename":
                    nm = str(msg.get("name", "")).strip()[:12]
                    if nm:
                        session_name = nm
                await CLOUD_BRIDGE.publish(room_req_topic(remote_room_code), {
                    "op": "msg",
                    "cid": pid,
                    "data": msg,
                })

            elif mtype == "ping":
                await ws_send_json(writer, {"type": "pong", "t": msg.get("t"), **get_cloud_status_dict()})

            elif player and current_room:
                await apply_player_command(current_room, player, msg)

    finally:
        await cleanup_membership()
        try:
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass


async def broadcast_room_walls(room):
    map_obj = {
        "type": "map",
        "round": room.round_num,
        "walls": room.walls,
    }
    msg_bytes = encode_ws_text(json.dumps(map_obj, ensure_ascii=False))
    has_remote = False
    for p in list(room.players.values()):
        if p.is_remote_cloud:
            has_remote = True
        elif not p.is_bot and p.writer and not p.writer.is_closing():
            try:
                p.writer.write(msg_bytes)
                await p.writer.drain()
            except Exception:
                pass
    if has_remote and CLOUD_BRIDGE is not None and CLOUD_BRIDGE.connected:
        await CLOUD_BRIDGE.publish(room_state_topic(room.code), map_obj)


async def handle_client_connection(reader, writer, server_port):
    try:
        raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=8.0)
    except Exception:
        writer.close()
        return

    header_text = raw_head.decode("latin-1", errors="ignore")
    lines = header_text.split("\r\n")
    if not lines:
        writer.close()
        return

    req_parts = lines[0].split(" ")
    if len(req_parts) < 2:
        writer.close()
        return

    method = req_parts[0]
    path = req_parts[1]
    headers = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()

    if headers.get("upgrade", "").lower() == "websocket" and "sec-websocket-key" in headers:
        ws_key = headers["sec-websocket-key"]
        accept_val = base64.b64encode(
            hashlib.sha1((ws_key + WS_MAGIC).encode("ascii")).digest()
        ).decode("ascii")
        handshake = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept_val}\r\n\r\n"
        ).encode("ascii")
        writer.write(handshake)
        await writer.drain()

        query_params = parse_qs(urlparse(path).query)
        await handle_websocket_session(reader, writer, query_params, server_port)
    else:
        try:
            await handle_http_request(method, path, writer, server_port)
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass


# ==================== 主物理与广播循环 ====================
async def game_loop():
    dt = 1.0 / TICK_RATE
    tick_idx = 0
    broadcast_every = max(1, TICK_RATE // BROADCAST_RATE)
    last_time = time.monotonic()

    while True:
        await asyncio.sleep(dt)
        now = time.monotonic()
        real_dt = min(0.05, max(0.001, now - last_time))
        last_time = now
        tick_idx += 1

        empty_codes = []
        for code, room in list(ROOMS.items()):
            # 清理掉线超过 12 秒的公网远程玩家
            for rp in [p for p in room.players.values() if p.is_remote_cloud]:
                if now - rp.last_remote_seen > 12.0:
                    room.remove_player(rp.id)

            if room.human_count() == 0 and (now - room.last_activity > 60.0):
                empty_codes.append(code)
                continue

            prev_round = room.round_num
            room.step(real_dt)
            round_changed = room.round_num != prev_round

            if tick_idx % broadcast_every == 0 or round_changed or bool(room.events):
                state_obj = room.serialize_state(include_walls=round_changed)
                room.events = []
                encoded = encode_ws_text(json.dumps(state_obj, ensure_ascii=False, separators=(",", ":")))
                has_remote = False
                for p in list(room.players.values()):
                    if p.is_remote_cloud:
                        has_remote = True
                    elif not p.is_bot and p.writer and not p.writer.is_closing():
                        try:
                            p.writer.write(encoded)
                        except Exception:
                            pass
                if has_remote and CLOUD_BRIDGE is not None and CLOUD_BRIDGE.connected:
                    asyncio.create_task(CLOUD_BRIDGE.publish(room_state_topic(code), state_obj))

        for c in empty_codes:
            pop_room(c)


async def run_server(host="0.0.0.0", port=8765, enable_cloud_bridge=None):
    global CLOUD_BRIDGE
    if enable_cloud_bridge is None:
        enable_cloud_bridge = os.environ.get("ENABLE_MQTT_BRIDGE", "1").strip() not in ("0", "false", "False")
    if enable_cloud_bridge:
        cluster_env = os.environ.get("CLOUD_CLUSTER", "global").strip()
        CLOUD_BRIDGE = PublicCloudBridge(cluster_key=cluster_env)
        CLOUD_BRIDGE.start()

    server = await asyncio.start_server(
        lambda r, w: handle_client_connection(r, w, port),
        host=host,
        port=port,
    )
    lan_ips = get_lan_ips()
    print("=" * 62)
    print("  坦克大战 (Tank Fight) 跨平台公网/局域网联机服务已启动！")
    print("=" * 62)
    print(f"  服务监听端口  : {port}")
    for ip in lan_ips:
        print(f"  局域网直连地址: http://{ip}:{port}")
    if enable_cloud_bridge:
        print("  公网跨网中继  : 已自动启用免费公共云中继 (EMQX Global/CN)")
    else:
        print("  运行模式      : 云端 Web 独立服务器模式 (支持 HTTPS / WSS 直连)")
    print("  人数与模式    : 最多支持 5 人对战（组队 1v1~3v2 / 5人混战 / AI 补位）")
    print("=" * 62)
    sys.stdout.flush()

    loop_task = asyncio.create_task(game_loop())
    try:
        async with server:
            await server.serve_forever()
    finally:
        loop_task.cancel()
        if CLOUD_BRIDGE is not None:
            await CLOUD_BRIDGE.stop()


def main():
    port = int(os.environ.get("PORT", "8765"))
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    try:
        asyncio.run(run_server(host="0.0.0.0", port=port))
    except KeyboardInterrupt:
        print("\n服务器已退出。")


if __name__ == "__main__":
    main()
