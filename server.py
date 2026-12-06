#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
坦克大战 (Tank Fight) — 跨平台实时联机权威服务端（宽屏多地形战术版）
支持 Windows / macOS / Web 云部署，零第三方依赖（Python 3 标准库 asyncio 实现 HTTP + RFC6455 WebSocket）
支持最多 5 人同房实时对战（22×10 宽屏战场、木箱掩体、连锁油桶、河流浅滩、隐蔽草丛、4种战术道具）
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

# ==================== 宽屏竞技场与核心物理常量 ====================
GRID_COLS = 22                  # 水平方向扩展至 22 格（贴近网页左右边界）
GRID_ROWS = 10                  # 纵向高度保持 10 格不变
CELL_SIZE = 72.0                # 单格逻辑尺寸
ARENA_W = GRID_COLS * CELL_SIZE # 1584.0
ARENA_H = GRID_ROWS * CELL_SIZE # 720.0

MAX_PLAYERS = 5                 # 单房间最多支持 5 名玩家（含 AI）
TICK_RATE = 60                  # 服务端物理帧率 60Hz
BROADCAST_RATE = 30             # 状态同步频率 30Hz（事件当帧即时广播）

TANK_RADIUS = 15.5
WALL_THICKNESS = 2.5
TANK_SPEED = 178.0
SPEED_BOOST_MULT = 1.38         # 涡轮加速道具倍率
TANK_TURN_SPEED = 11.0

DASH_DURATION = 0.18            # 主动战术冲刺持续时间 (s)
DASH_COOLDOWN = 3.5             # 主动战术冲刺冷却时间 (s)
DASH_SPEED_MULT = 2.85          # 主动战术冲刺爆发倍率
DASH_IFRAME_DURATION = 0.14     # 冲刺初段机动擦弹偏转帧 (s)

EMP_BLAST_RADIUS = 340.0        # 电磁脉冲 EMP 震荡半径
EMP_DURATION = 2.4              # 电磁脉冲瘫痪开火与减速时长 (s)
HE_BLAST_RADIUS = 64.0          # 穿甲高爆弹破片溅射半径
HE_SPEED_MULT = 1.32            # 穿甲高爆弹初速倍率

CRATE_HALF = 22.0               # 可破坏木箱半边长 (44x44)
BARREL_RADIUS = 13.5            # 爆炸油桶半径
BARREL_BLAST_RADIUS = 118.0     # 油桶爆炸伤害半径
POWERUP_RADIUS = 14.0           # 战场道具拾取半径

BULLET_RADIUS = 4.2
BULLET_SPEED = 325.0
BULLET_MAX_AGE = 6.5
BULLET_MAX_BOUNCES = 6
MAX_BULLETS_PER_TANK = 5
FIRE_COOLDOWN = 0.24

ROUND_END_DELAY = 0.85

FFA_COLORS = ["green", "gray", "blue", "orange", "purple"]
POWERUP_TYPES = ["shield", "speed", "spread", "laser", "emp", "he"]
WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


# ==================== 宽屏连通迷宫与多元素地形生成 ====================
def generate_widescreen_maze(cols=GRID_COLS, rows=GRID_ROWS):
    """
    生成 100% 全连通、开阔带环路的 22×10 宽屏迷宫，并合并共线墙体为平滑长线段
    返回: (segments, h_walls, v_walls)
    """
    h_walls = [[True] * cols for _ in range(rows + 1)]
    v_walls = [[True] * (cols + 1) for _ in range(rows)]
    visited = [[False] * cols for _ in range(rows)]

    def neighbors(r, c):
        res = []
        if r > 0:
            res.append((r - 1, c, "U"))
        if r < rows - 1:
            res.append((r + 1, c, "D"))
        if c > 0:
            res.append((r, c - 1, "L"))
        if c < cols - 1:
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

    # 1. 随机 DFS 生成全连通生成树
    stack = [(random.randrange(rows), random.randrange(cols))]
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

    # 2. 消除死胡同并打通约 48% 内部墙体，形成开阔机动走廊
    for r in range(rows):
        for c in range(cols):
            closed_dirs = []
            if r > 0 and h_walls[r][c]:
                closed_dirs.append("U")
            if r < rows - 1 and h_walls[r + 1][c]:
                closed_dirs.append("D")
            if c > 0 and v_walls[r][c]:
                closed_dirs.append("L")
            if c < cols - 1 and v_walls[r][c + 1]:
                closed_dirs.append("R")
            if len(closed_dirs) >= 3 and random.random() < 0.88:
                remove_wall(r, c, random.choice(closed_dirs))

    for r in range(1, rows):
        for c in range(cols):
            if h_walls[r][c] and random.random() < 0.46:
                h_walls[r][c] = False
    for r in range(rows):
        for c in range(1, cols):
            if v_walls[r][c] and random.random() < 0.46:
                v_walls[r][c] = False

    segments = []
    for r in range(rows + 1):
        c = 0
        while c < cols:
            if h_walls[r][c]:
                sc = c
                while c < cols and h_walls[r][c]:
                    c += 1
                segments.append((sc * CELL_SIZE, r * CELL_SIZE, c * CELL_SIZE, r * CELL_SIZE))
            else:
                c += 1

    for c in range(cols + 1):
        r = 0
        while r < rows:
            if v_walls[r][c]:
                sr = r
                while r < rows and v_walls[r][c]:
                    r += 1
                segments.append((c * CELL_SIZE, sr * CELL_SIZE, c * CELL_SIZE, r * CELL_SIZE))
            else:
                r += 1

    return segments, h_walls, v_walls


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


def resolve_circle_aabb(px, py, radius, min_x, min_y, max_x, max_y):
    """圆与轴对齐矩形碰撞检测，返回 (hit, new_px, new_py, nx, ny)"""
    cx = max(min_x, min(max_x, px))
    cy = max(min_y, min(max_y, py))
    dx = px - cx
    dy = py - cy
    dist_sq = dx * dx + dy * dy
    if dist_sq >= radius * radius:
        return False, px, py, 0.0, 0.0
    dist = math.sqrt(dist_sq)
    if dist > 1e-6:
        nx, ny = dx / dist, dy / dist
        return True, cx + nx * radius, cy + ny * radius, nx, ny
    # 圆心已陷入矩形内部时，按最近边推出
    left = px - min_x
    right = max_x - px
    top = py - min_y
    bottom = max_y - py
    m = min(left, right, top, bottom)
    if m == left:
        return True, min_x - radius, py, -1.0, 0.0
    if m == right:
        return True, max_x + radius, py, 1.0, 0.0
    if m == top:
        return True, px, min_y - radius, 0.0, -1.0
    return True, px, max_y + radius, 0.0, 1.0


def shortest_angle_diff(a, b):
    return (b - a + math.pi) % (2.0 * math.pi) - math.pi


def segment_intersects_segment(ax, ay, bx, by, cx, cy, dx, dy):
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
        self.writer = writer
        self.team = "green"
        self.color = "green"
        self.score = 0
        self.kills = 0

        self.x = 100.0
        self.y = 100.0
        self.vx = 0.0
        self.vy = 0.0
        self.body_angle = 0.0
        self.turret_angle = 0.0
        self.alive = True
        self.last_fire_time = -999.0

        # 战术道具与主动技能状态
        self.shield = False
        self.speed_until = 0.0
        self.laser_until = 0.0
        self.spread_shots = 0
        self.he_shots = 0
        self.emp_until = 0.0
        self.dash_until = 0.0
        self.dash_iframe_until = 0.0
        self.dash_cd_until = 0.0
        self.dash_dir_x = 1.0
        self.dash_dir_y = 0.0

        # 客户端输入与预测对齐序列号
        self.move_x = 0.0
        self.move_y = 0.0
        self.last_seq = 0
        self.pending_fid = 0
        self.fire_requested = False
        self.fire_held = False
        self.dash_requested = False

        self.is_remote_cloud = False
        self.last_remote_seen = time.monotonic()

        # AI 状态
        self.ai_waypoint = None
        self.ai_repath_at = 0.0
        self.ai_strafe_dir = 1.0
        self.ai_next_fire_delay = 0.0

    def reset_buffs(self):
        self.shield = False
        self.speed_until = 0.0
        self.laser_until = 0.0
        self.spread_shots = 0
        self.he_shots = 0
        self.emp_until = 0.0
        self.dash_until = 0.0
        self.dash_iframe_until = 0.0
        self.dash_cd_until = 0.0
        self.dash_requested = False


class Bullet:
    _next_id = 1

    def __init__(self, owner_id, owner_team, x, y, angle, fid=0, is_he=False):
        self.id = Bullet._next_id
        Bullet._next_id += 1
        self.owner_id = owner_id
        self.owner_team = owner_team
        self.fid = fid
        self.is_he = bool(is_he)
        self.x = x
        self.y = y
        spd = BULLET_SPEED * (HE_SPEED_MULT if self.is_he else 1.0)
        self.vx = math.cos(angle) * spd
        self.vy = math.sin(angle) * spd
        self.created_at = time.monotonic()
        self.bounces = 0
        self.alive = True


class GameRoom:
    def __init__(self, code):
        self.code = code
        self.host_id = None
        self.mode = "team"
        self.self_damage = True
        self.players = {}
        self.bullets = []
        self.events = []

        self.team_scores = {"green": 0, "gray": 0}
        self.round_num = 1

        # 地图与丰富战场元素
        self.walls = []
        self.wall_boxes = []
        self.water_cells = []   # [(col, row), ...] 浅滩水域（挡车不挡弹）
        self.bush_cells = []    # [(col, row), ...] 隐蔽草丛（遮蔽视野）
        self.crates = {}        # id -> {"id", "x", "y", "hp"} 可破坏木箱
        self.barrels = {}       # id -> {"id", "x", "y"} 连锁爆炸红油桶
        self.powerups = {}      # id -> {"id", "x", "y", "kind"} 战场补给道具
        self._entity_seq = 1
        self.next_powerup_at = time.monotonic() + 5.5

        self._generate_battlefield()

        self.round_ending_at = None
        self.settlement = None
        self.last_activity = time.monotonic()
        self.bot_seq = 1

    def _next_eid(self):
        eid = self._entity_seq
        self._entity_seq += 1
        return eid

    def _build_wall_boxes(self):
        return [
            (x1, y1, x2, y2, min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
            for (x1, y1, x2, y2) in self.walls
        ]

    def _is_graph_connected(self, blocked_cells, h_walls, v_walls):
        """确保加入水域后全图陆地格子依然 100% 互相连通"""
        free_cells = [
            (r, c)
            for r in range(GRID_ROWS)
            for c in range(GRID_COLS)
            if (c, r) not in blocked_cells
        ]
        if not free_cells:
            return False
        visited = {free_cells[0]}
        q = deque([free_cells[0]])
        while q:
            r, c = q.popleft()
            # U, D, L, R
            if r > 0 and not h_walls[r][c] and (c, r - 1) not in blocked_cells and (r - 1, c) not in visited:
                visited.add((r - 1, c))
                q.append((r - 1, c))
            if r < GRID_ROWS - 1 and not h_walls[r + 1][c] and (c, r + 1) not in blocked_cells and (r + 1, c) not in visited:
                visited.add((r + 1, c))
                q.append((r + 1, c))
            if c > 0 and not v_walls[r][c] and (c - 1, r) not in blocked_cells and (r, c - 1) not in visited:
                visited.add((r, c - 1))
                q.append((r, c - 1))
            if c < GRID_COLS - 1 and not v_walls[r][c + 1] and (c + 1, r) not in blocked_cells and (r, c + 1) not in visited:
                visited.add((r, c + 1))
                q.append((r, c + 1))
        return len(visited) == len(free_cells)

    def _generate_battlefield(self):
        """生成宽屏迷宫 + 隔河浅滩 + 伏击草丛 + 木箱掩体 + 爆炸油桶 + 初始道具"""
        self.walls, h_walls, v_walls = generate_widescreen_maze()
        self.wall_boxes = self._build_wall_boxes()
        self.water_cells = []
        self.bush_cells = []
        self.crates.clear()
        self.barrels.clear()
        self.powerups.clear()

        # 预留左右两侧出生安全区 (左 3 列与右 3 列不放水域和油桶)
        mid_cells = [
            (c, r)
            for r in range(1, GRID_ROWS - 1)
            for c in range(4, GRID_COLS - 4)
        ]
        random.shuffle(mid_cells)

        # 1. 放置 5~7 格浅滩水域（保证陆地 100% 连通，形成隔河对射地形）
        water_set = set()
        target_water = random.randint(5, 7)
        for c, r in mid_cells:
            if len(water_set) >= target_water:
                break
            cand_set = water_set | {(c, r)}
            if self._is_graph_connected(cand_set, h_walls, v_walls):
                water_set.add((c, r))
        self.water_cells = sorted(list(water_set))

        # 构建陆地寻路图（供 AI 绕开水域）
        self.cell_graph = {(r, c): [] for r in range(GRID_ROWS) for c in range(GRID_COLS)}
        for r in range(GRID_ROWS):
            for c in range(GRID_COLS):
                if (c, r) in water_set:
                    continue
                if r > 0 and not h_walls[r][c] and (c, r - 1) not in water_set:
                    self.cell_graph[(r, c)].append((r - 1, c))
                if r < GRID_ROWS - 1 and not h_walls[r + 1][c] and (c, r + 1) not in water_set:
                    self.cell_graph[(r, c)].append((r + 1, c))
                if c > 0 and not v_walls[r][c] and (c - 1, r) not in water_set:
                    self.cell_graph[(r, c)].append((r, c - 1))
                if c < GRID_COLS - 1 and not v_walls[r][c + 1] and (c + 1, r) not in water_set:
                    self.cell_graph[(r, c)].append((r, c + 1))

        occupied = set(water_set)

        # 2. 放置 12~16 格翠绿伏击草丛（倾向成片分布，增强战术隐蔽性）
        bush_candidates = [
            (c, r)
            for r in range(GRID_ROWS)
            for c in range(2, GRID_COLS - 2)
            if (c, r) not in occupied
        ]
        random.shuffle(bush_candidates)
        bush_set = set()
        for bc, br in bush_candidates[:6]:
            bush_set.add((bc, br))
            for dc, dr in [(1, 0), (0, 1), (-1, 0)]:
                nc, nr = bc + dc, br + dr
                if 2 <= nc < GRID_COLS - 2 and 0 <= nr < GRID_ROWS and (nc, nr) not in occupied and random.random() < 0.55:
                    bush_set.add((nc, nr))
        self.bush_cells = sorted(list(bush_set))

        # 3. 放置 10~14 个可破坏木箱（放在宽敞格中心，不堵死唯一通道）
        crate_pool = [
            (c, r)
            for r in range(GRID_ROWS)
            for c in range(3, GRID_COLS - 3)
            if (c, r) not in occupied and (c, r) not in bush_set and len(self.cell_graph[(r, c)]) >= 2
        ]
        random.shuffle(crate_pool)
        for c, r in crate_pool[: random.randint(10, 13)]:
            occupied.add((c, r))
            cid = self._next_eid()
            self.crates[cid] = {
                "id": cid,
                "x": round((c + 0.5) * CELL_SIZE, 1),
                "y": round((r + 0.5) * CELL_SIZE, 1),
                "hp": 2,
            }

        # 4. 放置 5~7 个高危连锁爆炸红油桶
        barrel_pool = [
            (c, r)
            for r in range(1, GRID_ROWS - 1)
            for c in range(4, GRID_COLS - 4)
            if (c, r) not in occupied and len(self.cell_graph[(r, c)]) >= 2
        ]
        random.shuffle(barrel_pool)
        for c, r in barrel_pool[: random.randint(5, 7)]:
            occupied.add((c, r))
            bid = self._next_eid()
            self.barrels[bid] = {
                "id": bid,
                "x": round((c + 0.5) * CELL_SIZE, 1),
                "y": round((r + 0.5) * CELL_SIZE, 1),
            }

        # 5. 初始生成 3 个随机战术道具
        for _ in range(3):
            self._spawn_random_powerup()
        self.next_powerup_at = time.monotonic() + 6.0

    def _is_cell_free_for_spawn(self, c, r):
        if (c, r) in self.water_cells:
            return False
        cx = (c + 0.5) * CELL_SIZE
        cy = (r + 0.5) * CELL_SIZE
        for cr in self.crates.values():
            if math.hypot(cr["x"] - cx, cr["y"] - cy) < 42:
                return False
        for br in self.barrels.values():
            if math.hypot(br["x"] - cx, br["y"] - cy) < 55:
                return False
        return True

    def _spawn_random_powerup(self, x=None, y=None):
        if len(self.powerups) >= 5:
            return
        if x is None or y is None:
            cells = [
                (c, r)
                for r in range(GRID_ROWS)
                for c in range(2, GRID_COLS - 2)
                if self._is_cell_free_for_spawn(c, r)
            ]
            if not cells:
                return
            c, r = random.choice(cells)
            x = round((c + 0.5) * CELL_SIZE, 1)
            y = round((r + 0.5) * CELL_SIZE, 1)
        # 避免道具重叠
        for pu in self.powerups.values():
            if math.hypot(pu["x"] - x, pu["y"] - y) < 45:
                return
        pid = self._next_eid()
        self.powerups[pid] = {
            "id": pid,
            "x": round(x, 1),
            "y": round(y, 1),
            "kind": random.choice(POWERUP_TYPES),
        }

    def get_map_payload(self):
        return {
            "type": "map",
            "round": self.round_num,
            "arenaW": ARENA_W,
            "arenaH": ARENA_H,
            "walls": self.walls,
            "water": self.water_cells,
            "bushes": self.bush_cells,
        }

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
                p.team = p.id

    def pick_balanced_team(self):
        greens = sum(1 for p in self.players.values() if p.team == "green")
        grays = sum(1 for p in self.players.values() if p.team == "gray")
        return "green" if greens <= grays else "gray"

    def _ensure_valid_host(self):
        if self.host_id in self.players and not self.players[self.host_id].is_bot:
            return
        self.host_id = next((p.id for p in self.players.values() if not p.is_bot), None)

    def add_player(self, pid, name, writer):
        if len(self.players) >= MAX_PLAYERS:
            bot_ids = [b.id for b in self.players.values() if b.is_bot]
            if bot_ids:
                self.remove_player(bot_ids[-1])
            else:
                return None, "房间已满（最多支持 5 人同时对战）"

        p = PlayerTank(pid, name, is_bot=False, writer=writer)
        p.team = self.pick_balanced_team()
        self.players[pid] = p
        self._ensure_valid_host()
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
        for bid in [p.id for p in self.players.values() if p.is_bot]:
            del self.players[bid]

        if preset == "clear":
            self.assign_colors_and_teams()
            return

        if preset == "2v2":
            self.mode = "team"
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

        self.start_new_round(keep_first_map=False)

    def remove_player(self, pid):
        if pid in self.players:
            del self.players[pid]
            self._ensure_valid_host()
            self.assign_colors_and_teams()
            self.last_activity = time.monotonic()

    def spawn_single_player(self, player):
        player.reset_buffs()
        candidates = [
            (r, c)
            for r in range(GRID_ROWS)
            for c in range(GRID_COLS)
            if self._is_cell_free_for_spawn(c, r)
        ]
        if not candidates:
            candidates = [(0, 0)]
        random.shuffle(candidates)

        # 组队模式下绿队倾向左侧，灰队倾向右侧
        if self.mode == "team":
            preferred = [
                (r, c)
                for (r, c) in candidates
                if (c < 5 if player.team == "green" else c >= GRID_COLS - 5)
            ]
            if preferred:
                candidates = preferred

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
        angle = 0.0 if player.team == "green" else math.pi
        player.body_angle = angle
        player.turret_angle = angle
        player.alive = True

    def start_new_round(self, keep_first_map=False):
        self.bullets.clear()
        self.round_ending_at = None
        self.settlement = None
        if not keep_first_map:
            self.round_num += 1
            self._generate_battlefield()

        self.assign_colors_and_teams()
        players_list = list(self.players.values())
        if not players_list:
            return

        for p in players_list:
            p.alive = False

        for p in players_list:
            self.spawn_single_player(p)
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

        target = min(enemies, key=lambda e: math.hypot(e.x - bot.x, e.y - bot.y))
        dist_to_target = math.hypot(target.x - bot.x, target.y - bot.y)

        # 紧急闪避来袭炮弹
        dodge_x, dodge_y = 0.0, 0.0
        for b in self.bullets:
            dx = bot.x - b.x
            dy = bot.y - b.y
            d = math.hypot(dx, dy)
            if d < 155.0 and (dx * b.vx + dy * b.vy) > 0:
                perp_x, perp_y = -b.vy, b.vx
                if perp_x * dx + perp_y * dy < 0:
                    perp_x, perp_y = -perp_x, -perp_y
                norm = math.hypot(perp_x, perp_y) or 1.0
                dodge_x += (perp_x / norm) * (165.0 - d)
                dodge_y += (perp_y / norm) * (165.0 - d)

        if math.hypot(dodge_x, dodge_y) > 25.0:
            dn = math.hypot(dodge_x, dodge_y)
            bot.move_x = dodge_x / dn
            bot.move_y = dodge_y / dn
        else:
            # 若附近有道具则顺路拾取
            near_pu = None
            for pu in self.powerups.values():
                if math.hypot(pu["x"] - bot.x, pu["y"] - bot.y) < 150.0 and has_line_of_sight(bot.x, bot.y, pu["x"], pu["y"], self.walls):
                    near_pu = pu
                    break

            if near_pu:
                dx, dy = near_pu["x"] - bot.x, near_pu["y"] - bot.y
                dn = math.hypot(dx, dy) or 1.0
                bot.move_x, bot.move_y = dx / dn, dy / dn
            else:
                my_rc = (
                    max(0, min(GRID_ROWS - 1, int(bot.y // CELL_SIZE))),
                    max(0, min(GRID_COLS - 1, int(bot.x // CELL_SIZE))),
                )
                tg_rc = (
                    max(0, min(GRID_ROWS - 1, int(target.y // CELL_SIZE))),
                    max(0, min(GRID_COLS - 1, int(target.x // CELL_SIZE))),
                )
                can_see = has_line_of_sight(bot.x, bot.y, target.x, target.y, self.walls)

                if can_see and dist_to_target < 240.0:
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
                    if wd > 10.0:
                        bot.move_x = wdx / wd
                        bot.move_y = wdy / wd
                    else:
                        bot.ai_repath_at = 0.0

        desired_aim = math.atan2(target.y - bot.y, target.x - bot.x)
        can_shoot = has_line_of_sight(bot.x, bot.y, target.x, target.y, self.walls)
        diff = shortest_angle_diff(bot.turret_angle, desired_aim)
        bot.turret_angle += max(-6.8 * dt, min(6.8 * dt, diff))

        if can_shoot and abs(diff) < 0.22 and now >= bot.ai_next_fire_delay:
            muzzle_ok = has_line_of_sight(
                bot.x, bot.y,
                bot.x + math.cos(bot.turret_angle) * 52.0,
                bot.y + math.sin(bot.turret_angle) * 52.0,
                self.walls,
            )
            if muzzle_ok:
                bot.fire_requested = True
                bot.ai_next_fire_delay = now + random.uniform(0.45, 0.9)

    # ==================== 伤害与连锁爆炸结算 ====================
    def _damage_tank(self, target, attacker_id):
        """处理护盾抵挡或击毁坦克"""
        if not target.alive:
            return
        if target.shield:
            target.shield = False
            self.events.append({
                "type": "shield_break",
                "x": round(target.x, 1),
                "y": round(target.y, 1),
            })
            return

        target.alive = False
        if attacker_id and attacker_id in self.players and attacker_id != target.id:
            self.players[attacker_id].kills += 1
        self.events.append({
            "type": "explode",
            "x": round(target.x, 1),
            "y": round(target.y, 1),
            "color": target.color,
        })

    def _trigger_barrel_explosion(self, barrel_id, attacker_id):
        if barrel_id not in self.barrels:
            return
        barrel = self.barrels.pop(barrel_id)
        bx, by = barrel["x"], barrel["y"]
        self.events.append({
            "type": "barrel_explode",
            "x": bx,
            "y": by,
            "r": BARREL_BLAST_RADIUS,
        })

        # 1. 摧毁爆炸半径内的木箱
        for cid, cr in list(self.crates.items()):
            if math.hypot(cr["x"] - bx, cr["y"] - by) <= BARREL_BLAST_RADIUS + 14.0:
                self.crates.pop(cid, None)
                self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})

        # 2. 伤害爆炸半径内的所有坦克
        for p in list(self.players.values()):
            if p.alive and math.hypot(p.x - bx, p.y - by) <= BARREL_BLAST_RADIUS:
                self._damage_tank(p, attacker_id)

        # 3. 连锁引爆相邻油桶
        for other_id, ob in list(self.barrels.items()):
            if math.hypot(ob["x"] - bx, ob["y"] - by) <= BARREL_BLAST_RADIUS + 12.0:
                self._trigger_barrel_explosion(other_id, attacker_id)

    def _trigger_emp_pulse(self, owner, px, py, now):
        """释放电磁脉冲震荡波：清除范围内敌方飞行弹幕、击碎护盾并瘫痪敌坦火控与机动"""
        self.events.append({
            "type": "emp_blast",
            "x": round(px, 1),
            "y": round(py, 1),
            "r": EMP_BLAST_RADIUS,
            "owner": owner.id,
        })
        for b in self.bullets:
            if not b.alive or b.owner_id == owner.id:
                continue
            if self.mode == "team" and b.owner_team == owner.team:
                continue
            if math.hypot(b.x - px, b.y - py) <= EMP_BLAST_RADIUS:
                b.alive = False
                self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})

        for t in self.players.values():
            if not t.alive or t.id == owner.id:
                continue
            if self.mode == "team" and t.team == owner.team:
                continue
            if math.hypot(t.x - px, t.y - py) <= EMP_BLAST_RADIUS:
                if t.shield:
                    t.shield = False
                    self.events.append({"type": "shield_break", "x": round(t.x, 1), "y": round(t.y, 1)})
                t.emp_until = max(t.emp_until, now + EMP_DURATION)

    def _trigger_he_explosion(self, bx, by, attacker_id, attacker_team, direct_target=None):
        """穿甲高爆弹爆轰：范围摧毁木箱、引爆红油桶并对溅射圈内敌坦造成破片杀伤"""
        self.events.append({
            "type": "he_explode",
            "x": round(bx, 1),
            "y": round(by, 1),
            "r": HE_BLAST_RADIUS,
        })
        for cid, cr in list(self.crates.items()):
            if math.hypot(cr["x"] - bx, cr["y"] - by) <= HE_BLAST_RADIUS + 12.0:
                self.crates.pop(cid, None)
                self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})

        for bid_bar, bar in list(self.barrels.items()):
            if math.hypot(bar["x"] - bx, bar["y"] - by) <= HE_BLAST_RADIUS + 10.0:
                self._trigger_barrel_explosion(bid_bar, attacker_id)

        for t in list(self.players.values()):
            if not t.alive or t is direct_target:
                continue
            if t.id == attacker_id:
                continue
            if self.mode == "team" and t.team == attacker_team:
                continue
            if math.hypot(t.x - bx, t.y - by) <= HE_BLAST_RADIUS + TANK_RADIUS * 0.5:
                self._damage_tank(t, attacker_id)

    def _try_dash(self, tank, now):
        """主动战术氮气冲刺：沿移动方向（静止时沿炮口朝向）短距爆发位移并获得初段擦弹偏转帧"""
        if now < tank.dash_cd_until or now < tank.emp_until:
            return False
        mag = math.hypot(tank.move_x, tank.move_y)
        if mag > 1e-4:
            dx, dy = tank.move_x / mag, tank.move_y / mag
        else:
            dx, dy = math.cos(tank.turret_angle), math.sin(tank.turret_angle)
        tank.dash_dir_x = dx
        tank.dash_dir_y = dy
        tank.body_angle = math.atan2(dy, dx)
        tank.dash_until = now + DASH_DURATION
        tank.dash_iframe_until = now + DASH_IFRAME_DURATION
        tank.dash_cd_until = now + DASH_COOLDOWN
        self.events.append({
            "type": "dash",
            "x": round(tank.x, 1),
            "y": round(tank.y, 1),
            "angle": round(tank.body_angle, 3),
            "owner": tank.id,
        })
        return True

    # ==================== 物理帧步进 ====================
    def step(self, dt):
        if self.settlement is not None:
            for p in self.players.values():
                p.vx = 0.0
                p.vy = 0.0
            return

        now = time.monotonic()

        # 定时刷新战场道具
        if now >= self.next_powerup_at:
            self._spawn_random_powerup()
            self.next_powerup_at = now + random.uniform(5.5, 8.5)

        alive_tanks = [p for p in self.players.values() if p.alive]

        for p in alive_tanks:
            if p.is_bot:
                self.update_ai(p, now, dt)

            if p.dash_requested:
                p.dash_requested = False
                self._try_dash(p, now)

            prev_x, prev_y = p.x, p.y
            if now < p.dash_until:
                dash_spd = TANK_SPEED * DASH_SPEED_MULT
                for _ in range(4):
                    p.x += p.dash_dir_x * dash_spd * (dt * 0.25)
                    p.y += p.dash_dir_y * dash_spd * (dt * 0.25)
                    self._resolve_tank_obstacles(p)
            else:
                mx, my = p.move_x, p.move_y
                mag = math.hypot(mx, my)
                emp_mult = 0.28 if now < p.emp_until else 1.0
                cur_speed = TANK_SPEED * (SPEED_BOOST_MULT if now < p.speed_until else 1.0) * emp_mult

                if mag > 1e-4:
                    nx, ny = mx / mag, my / mag
                    speed_scale = min(1.0, mag)
                    for _ in range(2):
                        p.x += nx * cur_speed * speed_scale * (dt * 0.5)
                        p.y += ny * cur_speed * speed_scale * (dt * 0.5)
                        self._resolve_tank_obstacles(p)

                    target_body = math.atan2(ny, nx)
                    adiff = shortest_angle_diff(p.body_angle, target_body)
                    max_step = TANK_TURN_SPEED * emp_mult * dt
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

            # 检查拾取道具
            for pid_pu, pu in list(self.powerups.items()):
                if math.hypot(p.x - pu["x"], p.y - pu["y"]) <= TANK_RADIUS + POWERUP_RADIUS:
                    kind = pu["kind"]
                    self.powerups.pop(pid_pu, None)
                    if kind == "shield":
                        p.shield = True
                    elif kind == "speed":
                        p.speed_until = now + 7.5
                    elif kind == "spread":
                        p.spread_shots = 3
                    elif kind == "laser":
                        p.laser_until = now + 9.0
                    elif kind == "emp":
                        self._trigger_emp_pulse(p, pu["x"], pu["y"], now)
                    elif kind == "he":
                        p.he_shots = 3
                    self.events.append({
                        "type": "pickup",
                        "x": pu["x"],
                        "y": pu["y"],
                        "kind": kind,
                        "owner": p.id,
                    })

        # 坦克间碰撞分离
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
                    self._resolve_tank_obstacles(a)
                    self._resolve_tank_obstacles(b)

        # 开火处理
        for p in alive_tanks:
            if p.fire_requested or p.fire_held:
                p.fire_requested = False
                self._try_fire(p, now)

        # 炮弹步进、反弹与多元素交互
        sub_steps = 3
        sub_dt = dt / sub_steps
        for b in self.bullets:
            if not b.alive:
                continue
            if now - b.created_at > BULLET_MAX_AGE:
                b.alive = False
                continue

            for _ in range(sub_steps):
                if not b.alive:
                    break
                b.x += b.vx * sub_dt
                b.y += b.vy * sub_dt

                # 1. 墙壁镜面反弹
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
                            wdx, wdy = wx2 - wx1, wy2 - wy1
                            wlen = math.hypot(wdx, wdy) or 1.0
                            nx, ny = -wdy / wlen, wdx / wlen
                            if nx * b.vx + ny * b.vy > 0:
                                nx, ny = -nx, -ny
                        else:
                            nx, ny = dx / dist, dy / dist

                        b.x = cx + nx * (min_r + 0.4)
                        b.y = cy + ny * (min_r + 0.4)
                        vn = b.vx * nx + b.vy * ny
                        if vn < 0 and not bounced_this_sub:
                            b.vx -= 2.0 * vn * nx
                            b.vy -= 2.0 * vn * ny
                            b.bounces += 1
                            bounced_this_sub = True
                            self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})
                            if b.bounces > BULLET_MAX_BOUNCES:
                                b.alive = False
                                if b.is_he:
                                    self._trigger_he_explosion(b.x, b.y, b.owner_id, b.owner_team)
                                break

                if not b.alive:
                    break

                # 2. 击中可破坏木箱（穿甲高爆弹一击贯穿木箱继续飞行）
                for cid, cr in list(self.crates.items()):
                    hit_c, _, _, _, _ = resolve_circle_aabb(
                        b.x, b.y, BULLET_RADIUS,
                        cr["x"] - CRATE_HALF, cr["y"] - CRATE_HALF,
                        cr["x"] + CRATE_HALF, cr["y"] + CRATE_HALF,
                    )
                    if hit_c:
                        if b.is_he:
                            self.crates.pop(cid, None)
                            self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})
                            if random.random() < 0.42:
                                self._spawn_random_powerup(cr["x"], cr["y"])
                            continue
                        b.alive = False
                        cr["hp"] -= 1
                        if cr["hp"] <= 0:
                            self.crates.pop(cid, None)
                            self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})
                            if random.random() < 0.38:
                                self._spawn_random_powerup(cr["x"], cr["y"])
                        else:
                            self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})
                        break

                if not b.alive:
                    break

                # 3. 击中爆炸红油桶
                for bid_bar, bar in list(self.barrels.items()):
                    if math.hypot(b.x - bar["x"], b.y - bar["y"]) <= BULLET_RADIUS + BARREL_RADIUS:
                        b.alive = False
                        self._trigger_barrel_explosion(bid_bar, b.owner_id)
                        break

                if not b.alive:
                    break

                # 4. 击中坦克（主动冲刺初段可偏转普通弹丸）
                for target in self.players.values():
                    if not target.alive:
                        continue
                    if target.id == b.owner_id:
                        if b.bounces == 0 or not self.self_damage or (now - b.created_at) < 0.35:
                            continue
                    elif self.mode == "team" and target.team == b.owner_team:
                        continue

                    if math.hypot(target.x - b.x, target.y - b.y) <= (TANK_RADIUS + BULLET_RADIUS - 1.0):
                        if now < target.dash_iframe_until and not b.is_he:
                            b.alive = False
                            self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})
                            break
                        b.alive = False
                        self._damage_tank(target, b.owner_id)
                        if b.is_he:
                            self._trigger_he_explosion(b.x, b.y, b.owner_id, b.owner_team, direct_target=target)
                        break

        self.bullets = [b for b in self.bullets if b.alive]
        self._check_round_end(now)

    def _resolve_tank_obstacles(self, tank):
        # 1. 水域阻挡坦克（但允许炮弹飞跃）
        for wc, wr in self.water_cells:
            wx, wy = wc * CELL_SIZE, wr * CELL_SIZE
            hit, nx_p, ny_p, _, _ = resolve_circle_aabb(
                tank.x, tank.y, TANK_RADIUS, wx, wy, wx + CELL_SIZE, wy + CELL_SIZE
            )
            if hit:
                tank.x, tank.y = nx_p, ny_p

        # 2. 木箱阻挡坦克
        for cr in self.crates.values():
            hit, nx_p, ny_p, _, _ = resolve_circle_aabb(
                tank.x, tank.y, TANK_RADIUS,
                cr["x"] - CRATE_HALF, cr["y"] - CRATE_HALF,
                cr["x"] + CRATE_HALF, cr["y"] + CRATE_HALF,
            )
            if hit:
                tank.x, tank.y = nx_p, ny_p

        # 3. 油桶阻挡坦克
        min_bar_d = TANK_RADIUS + BARREL_RADIUS
        for bar in self.barrels.values():
            dx = tank.x - bar["x"]
            dy = tank.y - bar["y"]
            d = math.hypot(dx, dy)
            if d < min_bar_d:
                if d < 1e-5:
                    tank.x += min_bar_d
                else:
                    push = min_bar_d - d
                    tank.x += (dx / d) * push
                    tank.y += (dy / d) * push

        # 4. 迷宫墙体阻挡坦克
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
        if now < tank.emp_until:
            tank.pending_fid = 0
            return
        if now - tank.last_fire_time < FIRE_COOLDOWN:
            return
        max_allowed = MAX_BULLETS_PER_TANK + (4 if tank.spread_shots > 0 else 0)
        active_count = sum(1 for b in self.bullets if b.owner_id == tank.id and b.alive)
        if active_count >= max_allowed:
            return

        tank.last_fire_time = now
        fid = tank.pending_fid
        tank.pending_fid = 0
        base_ang = tank.turret_angle

        use_he = False
        if tank.he_shots > 0:
            tank.he_shots -= 1
            use_he = True

        if tank.spread_shots > 0:
            tank.spread_shots -= 1
            angles = [base_ang, base_ang - 0.19, base_ang + 0.19]
        else:
            angles = [base_ang]

        muzzle_dist = TANK_RADIUS + 8.5
        for idx, ang in enumerate(angles):
            cur_fid = fid if idx == 0 else 0
            bx = tank.x + math.cos(ang) * muzzle_dist
            by = tank.y + math.sin(ang) * muzzle_dist
            if not has_line_of_sight(tank.x, tank.y, bx, by, self.walls):
                bx = tank.x + math.cos(ang) * 4.0
                by = tank.y + math.sin(ang) * 4.0
                bullet = Bullet(tank.id, tank.team, bx, by, ang, fid=cur_fid, is_he=use_he)
                bullet.bounces = 1
            else:
                bullet = Bullet(tank.id, tank.team, bx, by, ang, fid=cur_fid, is_he=use_he)
            self.bullets.append(bullet)

        self.events.append({
            "type": "fire",
            "x": round(tank.x + math.cos(base_ang) * muzzle_dist, 1),
            "y": round(tank.y + math.sin(base_ang) * muzzle_dist, 1),
            "angle": round(base_ang, 3),
            "owner": tank.id,
            "fid": fid,
            "he": use_he,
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
                    self.round_ending_at = None
                    self.bullets.clear()
                    if alive_green and not alive_gray:
                        self.team_scores["green"] += 1
                        self.settlement = {
                            "mode": "team",
                            "winnerTeam": "green",
                            "subtitle": "绿队全歼敌方阵营，赢得本局胜利！",
                        }
                    elif alive_gray and not alive_green:
                        self.team_scores["gray"] += 1
                        self.settlement = {
                            "mode": "team",
                            "winnerTeam": "gray",
                            "subtitle": "灰队全歼敌方阵营，赢得本局胜利！",
                        }
                    else:
                        self.settlement = {
                            "mode": "team",
                            "winnerTeam": "draw",
                            "subtitle": "双方同归于尽，本局战平！",
                        }
                    self.events.append({"type": "settled"})
        else:
            alive_players = [p for p in self.players.values() if p.alive]
            if len(alive_players) <= 1:
                if self.round_ending_at is None:
                    self.round_ending_at = now + ROUND_END_DELAY
                elif now >= self.round_ending_at:
                    self.round_ending_at = None
                    self.bullets.clear()
                    if len(alive_players) == 1:
                        winner = alive_players[0]
                        winner.score += 1
                        self.settlement = {
                            "mode": "ffa",
                            "winnerId": winner.id,
                            "winnerName": winner.name,
                            "subtitle": f"{winner.name} 存活到最后，夺得本局冠军！",
                        }
                    else:
                        self.settlement = {
                            "mode": "ffa",
                            "winnerId": None,
                            "winnerName": "",
                            "subtitle": "全员同归于尽，本局战平！",
                        }
                    self.events.append({"type": "settled"})

    def serialize_state(self, include_walls=False):
        now = time.monotonic()
        greens = sum(1 for p in self.players.values() if p.team == "green")
        grays = sum(1 for p in self.players.values() if p.team == "gray")
        mode_label = f"{greens}v{grays}" if self.mode == "team" else f"{len(self.players)}人混战"

        payload = {
            "type": "state",
            "room": self.code,
            "hostId": self.host_id,
            "mode": self.mode,
            "modeLabel": mode_label,
            "selfDamage": self.self_damage,
            "round": self.round_num,
            "teamScores": self.team_scores,
            "settlement": self.settlement,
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
                    "shield": p.shield,
                    "speed": now < p.speed_until,
                    "laser": now < p.laser_until,
                    "spread": p.spread_shots,
                    "he": p.he_shots,
                    "emp": now < p.emp_until,
                    "dash": now < p.dash_until,
                    "dashCd": round(max(0.0, p.dash_cd_until - now), 2),
                }
                for p in self.players.values()
            ],
            "bullets": [
                {
                    "id": b.id,
                    "owner": b.owner_id,
                    "fid": b.fid,
                    "he": b.is_he,
                    "x": round(b.x, 2),
                    "y": round(b.y, 2),
                    "vx": round(b.vx, 1),
                    "vy": round(b.vy, 1),
                }
                for b in self.bullets
            ],
            "crates": list(self.crates.values()),
            "barrels": list(self.barrels.values()),
            "powerups": list(self.powerups.values()),
            "events": self.events,
        }
        if include_walls:
            payload["arenaW"] = ARENA_W
            payload["arenaH"] = ARENA_H
            payload["walls"] = self.walls
            payload["water"] = self.water_cells
            payload["bushes"] = self.bush_cells
        return payload


# ==================== 全局房间与公网管理 ====================
ROOMS = {}
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").strip().rstrip("/")
CLOUD_BRIDGE = None


def get_cloud_status_dict():
    if CLOUD_BRIDGE is None:
        return {"cloudConnected": False, "cloudCluster": "global", "cloudLabel": "未启用"}
    return {
        "cloudConnected": CLOUD_BRIDGE.connected,
        "cloudCluster": CLOUD_BRIDGE.cluster_key,
        "cloudLabel": CLOUD_BRIDGE.cluster_info["label"],
    }


def serialize_active_rooms():
    items = []
    for r in list(ROOMS.values()):
        humans = r.human_count()
        if humans <= 0:
            continue
        bots = sum(1 for p in r.players.values() if p.is_bot)
        host_p = r.players.get(r.host_id)
        if host_p is None or host_p.is_bot:
            host_p = next((p for p in r.players.values() if not p.is_bot), None)
        host_name = host_p.name if host_p else "玩家"
        if r.mode == "team":
            greens = sum(1 for p in r.players.values() if p.team == "green")
            grays = sum(1 for p in r.players.values() if p.team == "gray")
            mode_label = f"组队 {max(1, greens)}v{max(1, grays)}" if len(r.players) >= 2 else "组队对抗"
        else:
            mode_label = f"{len(r.players)}人混战" if len(r.players) >= 2 else "各自混战"
        joinable = humans < MAX_PLAYERS
        items.append({
            "code": r.code,
            "hostName": host_name,
            "humans": humans,
            "bots": bots,
            "count": len(r.players),
            "max": MAX_PLAYERS,
            "joinable": joinable,
            "mode": r.mode,
            "modeLabel": mode_label,
            "round": r.round_num,
            "inSettlement": bool(r.settlement),
            "_lastActivity": r.last_activity,
        })
    items.sort(key=lambda it: (not it["joinable"], -it["humans"], -it["_lastActivity"]))
    for it in items:
        it.pop("_lastActivity", None)
    return items


def set_public_url(url):
    global PUBLIC_URL
    PUBLIC_URL = (url or "").strip().rstrip("/")
    if not PUBLIC_URL:
        return
    encoded = encode_ws_text(json.dumps({"type": "public_url", "publicUrl": PUBLIC_URL}, ensure_ascii=False))
    for room in list(ROOMS.values()):
        for p in list(room.players.values()):
            if not p.is_bot and p.writer and not p.writer.is_closing():
                try:
                    p.writer.write(encoded)
                except Exception:
                    pass


async def apply_player_command(room, player, msg):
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
        if msg.get("dash"):
            player.dash_requested = True
        player.fire_held = bool(msg.get("fireHeld", False))
        room.last_activity = time.monotonic()
    elif mtype == "dash":
        player.dash_requested = True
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
    elif mtype == "next_round":
        if player.id == room.host_id or room.human_count() <= 1:
            room.start_new_round(keep_first_map=False)
            await broadcast_room_walls(room)
    elif mtype == "new_map":
        room.start_new_round(keep_first_map=False)
        await broadcast_room_walls(room)
    elif mtype == "restart_game":
        if player.id == room.host_id:
            room.team_scores = {"green": 0, "gray": 0}
            for p in room.players.values():
                p.score = 0
                p.kills = 0
            room.round_num = 0
            room.start_new_round(keep_first_map=False)
            room.events.append({"type": "round_win", "winner": "房主已重新开始对局！"})
            await broadcast_room_walls(room)
    elif mtype == "reset_score":
        room.team_scores = {"green": 0, "gray": 0}
        for p in room.players.values():
            p.score = 0
            p.kills = 0
        room.start_new_round(keep_first_map=False)
        await broadcast_room_walls(room)


async def ensure_room_cloud_hosted(room):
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
                "arenaW": ARENA_W,
                "arenaH": ARENA_H,
                "walls": room.walls,
                "water": room.water_cells,
                "bushes": room.bush_cells,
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

        if length > 262144:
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
        writer.write(encode_ws_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":"))))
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
            "activeRooms": serialize_active_rooms(),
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

    if full_path.endswith(".svg"):
        ctype = "image/svg+xml"
    else:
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

        if room_code and len(room_code) == 4 and room_code.isdigit() and room_code not in ROOMS:
            probe_name = session_name or "玩家"
            remote_res = await try_join_remote_cloud_room(room_code, probe_name)
            if remote_res == "joined":
                return True
            if remote_res == "rejected":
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

        await ws_send_json(writer, {
            "type": "joined",
            "playerId": pid,
            "room": room.code,
            "lanIps": get_lan_ips(),
            "publicUrl": PUBLIC_URL,
            **get_cloud_status_dict(),
            "activeRooms": serialize_active_rooms(),
            "port": server_port,
            "arenaW": ARENA_W,
            "arenaH": ARENA_H,
            "walls": room.walls,
            "water": room.water_cells,
            "bushes": room.bush_cells,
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

            elif mtype == "list_rooms":
                await ws_send_json(writer, {
                    "type": "room_list",
                    "activeRooms": serialize_active_rooms(),
                })

            elif mtype == "set_cloud_cluster" and CLOUD_BRIDGE is not None:
                cluster = str(msg.get("cluster", "global")).strip()
                if cluster in PUBLIC_CLUSTERS:
                    await CLOUD_BRIDGE.switch_cluster(cluster)
                    await CLOUD_BRIDGE.wait_connected(timeout=2.5)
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
                await ws_send_json(writer, {
                    "type": "pong",
                    "t": msg.get("t"),
                    **get_cloud_status_dict(),
                    "activeRooms": serialize_active_rooms(),
                })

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
    map_obj = room.get_map_payload()
    msg_bytes = encode_ws_text(json.dumps(map_obj, ensure_ascii=False, separators=(",", ":")))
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
    print("  人数与模式    : 最多支持 5 人对战（22×10 宽屏多地形战场）")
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
