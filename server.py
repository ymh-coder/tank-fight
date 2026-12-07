#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
坦克大战 (Tank Fight) — 跨平台实时联机权威服务端（宽屏多地形战术 + 海克斯大乱斗权威同步版）
支持 Windows / macOS / Web 云部署，零第三方依赖（Python 3 标准库 asyncio 实现 HTTP + RFC6455 WebSocket）
支持最多 5 人同房实时对战（22×10 宽屏战场、木箱掩体、连锁油桶、河流浅滩、隐蔽草丛、6种战术道具、18张权威海克斯符文全员限时同步三选一）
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
COLOSSUS_SCALE = 1.22           # 棱彩「泰坦巨像化」体型倍率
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

MINE_TRIGGER_RADIUS = 26.0      # 冲刺诡雷触发附加半径
MINE_BLAST_RADIUS = 82.0        # 冲刺诡雷爆炸杀伤半径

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

# ==================== 多人海克斯大乱斗权威常量与 18 张符文池 ====================
MAX_MULTI_HEX_SLOTS = 4         # 多人对战每名玩家最多装配 4 枚海克斯符文（第 1 / 3 / 5 / 7 局同步抽取）
HEX_DRAFT_DURATION = 12.0       # 全员同步限时三选一倒计时 (s)

MULTI_HEX_AUGMENTS = [
    # --- 白银阶 Silver (6) ---
    {
        "id": "sil_ricochet",
        "tier": "silver",
        "icon": "🎯",
        "category": "弹道强化",
        "name": "弹射几何学",
        "desc": "炮弹最大反弹次数 +4，且每次撞墙反弹后弹速提升 10%（最多叠满 4 次）。",
    },
    {
        "id": "sil_turbo_dash",
        "tier": "silver",
        "icon": "💨",
        "category": "机动战术",
        "name": "氮气尾流",
        "desc": "战术冲刺冷却缩短 32%（仅 2.38 秒），且冲刺结束后额外获得 1.5 秒涡轮加速。",
    },
    {
        "id": "sil_scavenger",
        "tier": "silver",
        "icon": "🧰",
        "category": "续航补给",
        "name": "战场拾荒者",
        "desc": "拾取任意道具立即重置战术冲刺冷却并获得 2.2 秒极速推进；无盾拾取散射或激光额外获盾。",
    },
    {
        "id": "sil_overclock",
        "tier": "silver",
        "icon": "⚙️",
        "category": "火力强化",
        "name": "超频装弹机",
        "desc": "主炮射击冷却缩短 25%，同屏最大在途炮弹上限 +2（提升至 7 枚）。",
    },
    {
        "id": "sil_aegis_plating",
        "tier": "silver",
        "icon": "🛡️",
        "category": "重装防御",
        "name": "反应圣盾装甲",
        "desc": "每局开战自带 1 层圣盾护甲，且圣盾破碎瞬间获得 0.45 秒机动擦弹偏转保护。",
    },
    {
        "id": "sil_amphibious",
        "tier": "silver",
        "icon": "🌊",
        "category": "地形特化",
        "name": "两栖气垫底盘",
        "desc": "战车可直接无视浅滩水域自由高速渡河，且处于水域上时移动速度额外 +20%。",
    },
    # --- 黄金阶 Gold (6) ---
    {
        "id": "gld_dash_mine",
        "tier": "gold",
        "icon": "💣",
        "category": "战术陷阱",
        "name": "冲刺诡雷轨迹",
        "desc": "每次战术冲刺在起点与中途布下 2 枚高爆感应诡雷，敌坦靠近或 3.2 秒后引爆碎箱杀敌。",
    },
    {
        "id": "gld_split_wall",
        "tier": "gold",
        "icon": "✨",
        "category": "弹道质变",
        "name": "分裂跳弹",
        "desc": "主炮炮弹首次撞墙反弹时，额外向两侧分裂出 2 枚 ±20° 高速次级穿甲弹。",
    },
    {
        "id": "gld_emp_aegis",
        "tier": "gold",
        "icon": "⚡",
        "category": "控制反制",
        "name": "电磁反击护盾",
        "desc": "每当你的圣盾被击碎时，自动向周围释放 250px 电磁脉冲，清敌弹、碎敌盾并瘫痪敌坦 1.8 秒。",
    },
    {
        "id": "gld_bush_phantom",
        "tier": "gold",
        "icon": "🌿",
        "category": "地形刺客",
        "name": "丛林幽灵伏击",
        "desc": "进入草丛及出草后 1.8 秒内移速提升 18%，且主炮免费升格为穿甲高爆弹！",
    },
    {
        "id": "gld_vampiric_shield",
        "tier": "gold",
        "icon": "🩸",
        "category": "以战养战",
        "name": "嗜血圣盾核心",
        "desc": "每次击毁敌方坦克立即为你充能 1 层圣盾护甲，并瞬间重置战术冲刺冷却！",
    },
    {
        "id": "gld_twin_drone",
        "tier": "gold",
        "icon": "🛸",
        "category": "召唤协同",
        "name": "自律浮游僚机",
        "desc": "战车外围环绕一架黄金浮游激光僚机，每 1.35 秒向视野内最近敌坦自动发射高速激光弹。",
    },
    # --- 棱彩阶 Prismatic (6) ---
    {
        "id": "pri_titan_colossus",
        "tier": "prismatic",
        "icon": "👑",
        "category": "终极重装",
        "name": "泰坦巨像化",
        "desc": "战车体型放大 22%，每局自带双层圣盾护甲，可直接碾碎木箱，冲刺撞击敌坦直接造成碾压杀伤！",
    },
    {
        "id": "pri_bullet_waltz",
        "tier": "prismatic",
        "icon": "🎆",
        "category": "终极弹幕",
        "name": "弹幕圆舞曲",
        "desc": "每第 4 次主炮开火时，额外向四周 360° 环状齐射 8 枚高速穿甲弹幕，瞬间横扫近身死角！",
    },
    {
        "id": "pri_chain_collapse",
        "tier": "prismatic",
        "icon": "☢️",
        "category": "终极爆破",
        "name": "链式湮灭反应",
        "desc": "被你击毁的敌方坦克会原地发生 115px 剧烈高爆殉爆，粉碎木箱、引爆油桶并连锁杀伤旁侧敌坦！",
    },
    {
        "id": "pri_phase_blink",
        "tier": "prismatic",
        "icon": "🌀",
        "category": "终极机动",
        "name": "相位跃迁引擎",
        "desc": "战术冲刺升格为无视内墙、水域与木箱的量子穿墙跃迁，落地迸发 110px 相位震荡波碎箱杀敌！",
    },
    {
        "id": "pri_apocalypse_he",
        "tier": "prismatic",
        "icon": "🔥",
        "category": "终极火力",
        "name": "天启高爆改装",
        "desc": "主炮永久发射穿甲高爆弹（无需拾取弹药），且高爆破片与油桶爆炸半径扩大 30%！",
    },
    {
        "id": "pri_time_overdrive",
        "tier": "prismatic",
        "icon": "⏳",
        "category": "终极掌控",
        "name": "超导时间裂隙",
        "desc": "每次战术冲刺后的 2.4 秒内主炮射速翻倍、移速 +28%，且击毁敌坦立即返还 75% 冲刺冷却！",
    },
]
MULTI_HEX_MAP = {aug["id"]: aug for aug in MULTI_HEX_AUGMENTS}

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

        # 战术道具、主动技能与多层护盾状态
        self.shield_layers = 0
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

        # 多人海克斯大乱斗专属状态
        self.hex_ids = []
        self.hex_rerolls = 2
        self.hex_choices = []
        self.hex_locked = False
        self.ai_lock_at = 0.0

        self.shot_counter = 0
        self.overdrive_until = 0.0
        self.bush_phantom_until = 0.0
        self.was_dashing = False
        self.was_phase_dashing = False
        self.dash_mine_mid_dropped = False
        self.drone_angle = random.uniform(0.0, math.pi * 2.0)
        self.drone_aim = 0.0
        self.drone_cd = 1.1
        self.ram_hit_until = {}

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

    @property
    def shield(self):
        return self.shield_layers > 0

    @shield.setter
    def shield(self, val):
        if val:
            self.shield_layers = max(1, self.shield_layers)
        else:
            self.shield_layers = 0

    def has_hex(self, aug_id):
        return aug_id in self.hex_ids

    def get_radius(self):
        return TANK_RADIUS * (COLOSSUS_SCALE if self.has_hex("pri_titan_colossus") else 1.0)

    def get_dash_cooldown(self):
        return DASH_COOLDOWN * (0.68 if self.has_hex("sil_turbo_dash") else 1.0)

    def reset_buffs(self):
        self.shield_layers = 0
        self.speed_until = 0.0
        self.laser_until = 0.0
        self.spread_shots = 0
        self.he_shots = 0
        self.emp_until = 0.0
        self.dash_until = 0.0
        self.dash_iframe_until = 0.0
        self.dash_cd_until = 0.0
        self.dash_requested = False
        self.shot_counter = 0
        self.overdrive_until = 0.0
        self.bush_phantom_until = 0.0
        self.was_dashing = False
        self.was_phase_dashing = False
        self.dash_mine_mid_dropped = False
        self.drone_cd = 1.0
        self.ram_hit_until.clear()


class Bullet:
    _next_id = 1

    def __init__(
        self,
        owner_id,
        owner_team,
        x,
        y,
        angle,
        fid=0,
        is_he=False,
        max_bounces=BULLET_MAX_BOUNCES,
        can_split=False,
        is_bonus=False,
        style="normal",
        speed_mult=1.0,
    ):
        self.id = Bullet._next_id
        Bullet._next_id += 1
        self.owner_id = owner_id
        self.owner_team = owner_team
        self.fid = fid
        self.is_he = bool(is_he)
        self.max_bounces = int(max_bounces)
        self.can_split = bool(can_split)
        self.is_bonus = bool(is_bonus)
        self.style = "he" if self.is_he else style
        self.x = x
        self.y = y
        spd = BULLET_SPEED * (HE_SPEED_MULT if self.is_he else 1.0) * speed_mult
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
        self.mines = {}         # id -> {"id", "owner_id", "owner_team", "x", "y", "arm_at", "explode_at"}
        self.events = []

        self.team_scores = {"green": 0, "gray": 0}
        self.round_num = 1

        # 海克斯大乱斗全员限时同步三选一状态机
        self.hex_brawl_enabled = True
        self.hex_unlocked_slots = 0
        self.hex_slot_tiers = []
        self.hex_draft_active = False
        self.hex_draft_deadline = 0.0
        self.hex_draft_tier = "silver"
        self.hex_draft_slot = 1

        # 地图与丰富战场元素
        self.walls = []
        self.wall_boxes = []
        self.water_cells = []   # [(col, row), ...] 浅滩水域（挡车不挡弹）
        self.water_cells_set = set()
        self.bush_cells = []    # [(col, row), ...] 隐蔽草丛（遮蔽视野）
        self.bush_cells_set = set()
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

    # ==================== 海克斯大乱斗权威发牌、重随与锁定状态机 ====================
    def _target_hex_slots_for_round(self):
        if not self.hex_brawl_enabled:
            return 0
        if self.round_num >= 7:
            return 4
        if self.round_num >= 5:
            return 3
        if self.round_num >= 3:
            return 2
        return 1

    def _roll_room_hex_tier(self, slot_num):
        u = random.random()
        if slot_num <= 1:
            return "silver" if u < 0.70 else "gold"
        if slot_num == 2:
            return "silver" if u < 0.35 else ("gold" if u < 0.90 else "prismatic")
        if slot_num == 3:
            return "gold" if u < 0.65 else "prismatic"
        return "prismatic"

    def _tier_fallback_order(self, preferred_tier):
        if preferred_tier == "prismatic":
            return ["prismatic", "gold", "silver"]
        if preferred_tier == "gold":
            return ["gold", "silver", "prismatic"]
        return ["silver", "gold", "prismatic"]

    def _draw_unique_hex_cards(self, preferred_tier, count, excluded_ids):
        excl = set(excluded_ids)
        result = []
        for t in self._tier_fallback_order(preferred_tier):
            if len(result) >= count:
                break
            pool = [
                aug for aug in MULTI_HEX_AUGMENTS
                if aug["tier"] == t and aug["id"] not in excl
            ]
            random.shuffle(pool)
            for aug in pool:
                if len(result) >= count:
                    break
                result.append(aug)
                excl.add(aug["id"])
        return result

    def _apply_player_round_hex_buffs(self, player):
        layers = 0
        if player.has_hex("sil_aegis_plating"):
            layers += 1
        if player.has_hex("pri_titan_colossus"):
            layers += 2
        if layers > 0:
            player.shield_layers = max(player.shield_layers, min(3, layers))

    def _apply_newly_picked_hex(self, player, aug_id):
        if aug_id == "sil_aegis_plating":
            player.shield_layers = min(3, player.shield_layers + 1)
        elif aug_id == "pri_titan_colossus":
            player.shield_layers = min(3, player.shield_layers + 2)
            self._resolve_tank_obstacles(player, crush_crates=True)

    def _catch_up_player_hex(self, player, upto_slots):
        if not self.hex_brawl_enabled or upto_slots <= 0:
            return
        while len(player.hex_ids) < min(MAX_MULTI_HEX_SLOTS, upto_slots):
            slot_idx = len(player.hex_ids)
            tier = self.hex_slot_tiers[slot_idx] if slot_idx < len(self.hex_slot_tiers) else "silver"
            picks = self._draw_unique_hex_cards(tier, 1, player.hex_ids)
            if not picks:
                break
            aug_id = picks[0]["id"]
            player.hex_ids.append(aug_id)
            self._apply_newly_picked_hex(player, aug_id)

    def reset_match_hex_progress(self):
        self.hex_unlocked_slots = 0
        self.hex_slot_tiers = []
        self.hex_draft_active = False
        self.hex_draft_deadline = 0.0
        self.mines.clear()
        for p in self.players.values():
            p.hex_ids = []
            p.hex_rerolls = 2
            p.hex_choices = []
            p.hex_locked = False
            p.ai_lock_at = 0.0
            p.shield_layers = 0

    def _maybe_open_hex_draft(self, now=None):
        if now is None:
            now = time.monotonic()
        if not self.hex_brawl_enabled or len(self.players) < 2 or self.settlement is not None or self.hex_draft_active:
            return False
        target_slots = min(MAX_MULTI_HEX_SLOTS, self._target_hex_slots_for_round())
        if self.hex_unlocked_slots >= target_slots:
            return False

        self.hex_unlocked_slots += 1
        slot_num = self.hex_unlocked_slots
        tier = self._roll_room_hex_tier(slot_num)
        self.hex_slot_tiers.append(tier)

        self.hex_draft_active = True
        self.hex_draft_slot = slot_num
        self.hex_draft_tier = tier
        self.hex_draft_deadline = now + HEX_DRAFT_DURATION

        for p in self.players.values():
            self._catch_up_player_hex(p, slot_num - 1)
            if slot_num >= 2:
                p.hex_rerolls = min(5, p.hex_rerolls + 1)
            p.hex_choices = self._draw_unique_hex_cards(tier, 3, p.hex_ids)
            p.hex_locked = len(p.hex_choices) == 0
            p.move_x = 0.0
            p.move_y = 0.0
            p.vx = 0.0
            p.vy = 0.0
            p.fire_requested = False
            p.fire_held = False
            p.dash_requested = False
            if p.is_bot and not p.hex_locked:
                p.ai_lock_at = now + random.uniform(0.75, 1.65)

        self.events.append({
            "type": "hex_draft_start",
            "slot": slot_num,
            "tier": tier,
            "duration": HEX_DRAFT_DURATION,
        })
        return True

    def _choose_smart_bot_hex_index(self, bot):
        if not bot.hex_choices:
            return 0
        priority = {
            "pri_titan_colossus": 9,
            "pri_apocalypse_he": 9,
            "pri_bullet_waltz": 8,
            "pri_time_overdrive": 8,
            "pri_chain_collapse": 8,
            "pri_phase_blink": 7,
            "gld_twin_drone": 7,
            "gld_split_wall": 7,
            "gld_vampiric_shield": 6,
            "gld_emp_aegis": 6,
            "sil_overclock": 5,
            "sil_aegis_plating": 5,
            "sil_ricochet": 5,
        }
        best_idx = 0
        best_score = -1.0
        for idx, card in enumerate(bot.hex_choices):
            sc = priority.get(card["id"], 4) + random.uniform(0.0, 2.2)
            if sc > best_score:
                best_score = sc
                best_idx = idx
        return best_idx

    def _auto_lock_remaining_players(self, only_bots=False):
        for p in self.players.values():
            if p.hex_locked:
                continue
            if only_bots and not p.is_bot:
                continue
            if p.hex_choices:
                idx = self._choose_smart_bot_hex_index(p) if p.is_bot else 0
                chosen = p.hex_choices[idx]
                if chosen["id"] not in p.hex_ids and len(p.hex_ids) < MAX_MULTI_HEX_SLOTS:
                    p.hex_ids.append(chosen["id"])
                    self._apply_newly_picked_hex(p, chosen["id"])
            p.hex_locked = True

    def _finish_hex_draft(self, now=None):
        if not self.hex_draft_active:
            return
        if now is None:
            now = time.monotonic()
        self.hex_draft_active = False
        for p in self.players.values():
            p.move_x = 0.0
            p.move_y = 0.0
            p.vx = 0.0
            p.vy = 0.0
            p.fire_requested = False
            p.dash_requested = False
            p.last_fire_time = now - FIRE_COOLDOWN * 0.65
        self.events.append({
            "type": "hex_draft_end",
            "round": self.round_num,
            "slot": self.hex_draft_slot,
        })
        self.events.append({
            "type": "round_win",
            "winner": f"⚡ 全员海克斯锁定完毕 · 第 {self.round_num} 局开战！",
        })

    def pick_hex_card(self, player, index, now=None):
        if now is None:
            now = time.monotonic()
        if not self.hex_draft_active or player.hex_locked:
            return False
        if not isinstance(index, int) or index < 0 or index >= len(player.hex_choices):
            return False

        chosen = player.hex_choices[index]
        if chosen["id"] not in player.hex_ids and len(player.hex_ids) < MAX_MULTI_HEX_SLOTS:
            player.hex_ids.append(chosen["id"])
            self._apply_newly_picked_hex(player, chosen["id"])
        player.hex_locked = True
        self.events.append({
            "type": "hex_locked",
            "playerId": player.id,
            "name": player.name,
            "augId": chosen["id"],
        })

        humans = [p for p in self.players.values() if not p.is_bot]
        if humans and all(h.hex_locked for h in humans):
            self._auto_lock_remaining_players(only_bots=True)
            self._finish_hex_draft(now)
        elif not humans and all(p.hex_locked for p in self.players.values()):
            self._finish_hex_draft(now)
        return True

    def reroll_hex_card(self, player, index):
        if not self.hex_draft_active or player.hex_locked or player.hex_rerolls <= 0:
            return False
        if not isinstance(index, int) or index < 0 or index >= len(player.hex_choices):
            return False

        excluded = set(player.hex_ids) | {c["id"] for c in player.hex_choices}
        target_tier = player.hex_choices[index].get("tier", self.hex_draft_tier)
        fresh = self._draw_unique_hex_cards(target_tier, 1, excluded)
        if not fresh:
            return False

        player.hex_rerolls -= 1
        player.hex_choices[index] = fresh[0]
        self.events.append({
            "type": "hex_rerolled",
            "playerId": player.id,
        })
        return True

    def serialize_hex_draft_for(self, viewer_id=None, include_all_players=False, now=None):
        if not self.hex_draft_active:
            return None
        if now is None:
            now = time.monotonic()
        rem = round(max(0.0, self.hex_draft_deadline - now), 2)
        locks = [
            {
                "id": p.id,
                "name": p.name,
                "isBot": p.is_bot,
                "color": p.color,
                "locked": p.hex_locked,
            }
            for p in self.players.values()
        ]
        draft_obj = {
            "active": True,
            "slot": self.hex_draft_slot,
            "maxSlots": MAX_MULTI_HEX_SLOTS,
            "tier": self.hex_draft_tier,
            "duration": HEX_DRAFT_DURATION,
            "remaining": rem,
            "locks": locks,
        }
        if viewer_id and viewer_id in self.players:
            vp = self.players[viewer_id]
            draft_obj["choices"] = vp.hex_choices
            draft_obj["rerolls"] = vp.hex_rerolls
            draft_obj["locked"] = vp.hex_locked
        if include_all_players:
            draft_obj["playersDraft"] = {
                p.id: {
                    "choices": p.hex_choices,
                    "rerolls": p.hex_rerolls,
                    "locked": p.hex_locked,
                }
                for p in self.players.values()
                if not p.is_bot
            }
        return draft_obj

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
        self.water_cells_set.clear()
        self.bush_cells = []
        self.bush_cells_set.clear()
        self.crates.clear()
        self.barrels.clear()
        self.powerups.clear()
        self.mines.clear()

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
        self.water_cells_set = set(water_set)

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
        self.bush_cells_set = set(bush_set)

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
        if (c, r) in self.water_cells_set:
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

    def _sync_new_participant_hex(self, p):
        now = time.monotonic()
        if not self.hex_brawl_enabled:
            return
        if self.hex_draft_active:
            self._catch_up_player_hex(p, self.hex_unlocked_slots - 1)
            p.hex_choices = self._draw_unique_hex_cards(self.hex_draft_tier, 3, p.hex_ids)
            p.hex_locked = len(p.hex_choices) == 0
            if p.is_bot and not p.hex_locked:
                p.ai_lock_at = now + random.uniform(0.65, 1.35)
        elif (
            self.hex_unlocked_slots == 0
            and len(self.players) >= 2
            and self.round_num == 1
            and self.settlement is None
            and all(pl.kills == 0 for pl in self.players.values())
        ):
            self._maybe_open_hex_draft(now)
        elif self.hex_unlocked_slots > 0:
            self._catch_up_player_hex(p, self.hex_unlocked_slots)
            self._apply_player_round_hex_buffs(p)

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
        self._sync_new_participant_hex(p)
        self.last_activity = time.monotonic()
        return p, None

    def add_bot(self, preferred_team=None, skip_hex_sync=False):
        if len(self.players) >= MAX_PLAYERS:
            return None
        bid = f"bot_{self.bot_seq}_{random.randint(100, 999)}"
        self.bot_seq += 1
        bot = PlayerTank(bid, f"AI-{self.bot_seq - 1}", is_bot=True)
        bot.team = preferred_team if preferred_team in ("green", "gray") else self.pick_balanced_team()
        self.players[bid] = bot
        self.assign_colors_and_teams()
        self.spawn_single_player(bot)
        if not skip_hex_sync:
            self._sync_new_participant_hex(bot)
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
                self.add_bot(preferred_team=target_team, skip_hex_sync=True)
        elif preset == "1v1":
            self.mode = "team"
            self.assign_colors_and_teams()
            if len(self.players) < 2:
                my_teams = [p.team for p in self.players.values()]
                opp = "gray" if my_teams and my_teams[0] == "green" else "green"
                self.add_bot(preferred_team=opp, skip_hex_sync=True)
        elif preset == "3v2":
            self.mode = "team"
            self.assign_colors_and_teams()
            while len(self.players) < 5:
                self.add_bot(skip_hex_sync=True)
        elif preset == "ffa5":
            self.mode = "ffa"
            self.assign_colors_and_teams()
            while len(self.players) < 5:
                self.add_bot(skip_hex_sync=True)

        self.team_scores = {"green": 0, "gray": 0}
        for p in self.players.values():
            p.score = 0
            p.kills = 0
        self.reset_match_hex_progress()
        self.round_num = 0
        self.start_new_round(keep_first_map=False)

    def remove_player(self, pid):
        if pid in self.players:
            del self.players[pid]
            self._ensure_valid_host()
            self.assign_colors_and_teams()
            if self.hex_draft_active:
                if len(self.players) < 2:
                    self.hex_draft_active = False
                else:
                    humans = [p for p in self.players.values() if not p.is_bot]
                    if humans and all(h.hex_locked for h in humans):
                        self._auto_lock_remaining_players(only_bots=True)
                        self._finish_hex_draft()
            self.last_activity = time.monotonic()

    def spawn_single_player(self, player):
        player.reset_buffs()
        self._apply_player_round_hex_buffs(player)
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
        self.mines.clear()
        self.round_ending_at = None
        self.settlement = None
        self.hex_draft_active = False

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

        if not keep_first_map:
            self._maybe_open_hex_draft(time.monotonic())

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

        # 紧急闪避来袭炮弹（若拥有相位跃迁或氮气尾流在危急时也会主动冲刺规避）
        dodge_x, dodge_y = 0.0, 0.0
        urgent_threat = False
        for b in self.bullets:
            if b.owner_id == bot.id or (self.mode == "team" and b.owner_team == bot.team):
                continue
            dx = bot.x - b.x
            dy = bot.y - b.y
            d = math.hypot(dx, dy)
            if d < 155.0 and (dx * b.vx + dy * b.vy) > 0:
                if d < 85.0:
                    urgent_threat = True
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
            if urgent_threat and now >= bot.dash_cd_until and random.random() < 0.35:
                bot.dash_requested = True
        else:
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

    # ==================== 伤害、护盾反制与连锁爆炸结算 ====================
    def _damage_tank(self, target, attacker_id):
        """处理多层护盾抵挡（含反应圣盾偏转与电磁反击护盾）或击毁坦克（含嗜血圣盾、时间裂隙与链式湮灭）"""
        if not target.alive:
            return
        now = time.monotonic()
        if target.shield_layers > 0:
            target.shield_layers -= 1
            if target.has_hex("sil_aegis_plating"):
                target.dash_iframe_until = max(target.dash_iframe_until, now + 0.45)
            self.events.append({
                "type": "shield_break",
                "x": round(target.x, 1),
                "y": round(target.y, 1),
            })
            if target.has_hex("gld_emp_aegis"):
                self._trigger_emp_pulse(target, target.x, target.y, now, blast_radius=250.0, stun_duration=1.8)
            return

        target.alive = False
        dead_x, dead_y = target.x, target.y
        attacker = self.players.get(attacker_id) if (attacker_id and attacker_id != target.id) else None
        if attacker is not None:
            attacker.kills += 1
            if attacker.alive and attacker.has_hex("gld_vampiric_shield"):
                attacker.shield_layers = min(3, attacker.shield_layers + 1)
                attacker.dash_cd_until = 0.0
                self.events.append({
                    "type": "pickup",
                    "x": round(attacker.x, 1),
                    "y": round(attacker.y, 1),
                    "kind": "shield",
                    "owner": attacker.id,
                })
            if attacker.alive and attacker.has_hex("pri_time_overdrive") and attacker.dash_cd_until > now:
                attacker.dash_cd_until = max(now, attacker.dash_cd_until - attacker.get_dash_cooldown() * 0.75)

        self.events.append({
            "type": "explode",
            "x": round(dead_x, 1),
            "y": round(dead_y, 1),
            "color": target.color,
        })

        # 棱彩海克斯：链式湮灭反应（被击毁敌坦原地发生 115px 殉爆）
        if attacker is not None and attacker.has_hex("pri_chain_collapse"):
            self._trigger_he_explosion(dead_x, dead_y, attacker.id, attacker.team, direct_target=target, blast_radius=115.0)

    def _trigger_barrel_explosion(self, barrel_id, attacker_id):
        if barrel_id not in self.barrels:
            return
        barrel = self.barrels.pop(barrel_id)
        bx, by = barrel["x"], barrel["y"]
        attacker = self.players.get(attacker_id) if attacker_id else None
        blast_r = BARREL_BLAST_RADIUS * (1.30 if (attacker and attacker.has_hex("pri_apocalypse_he")) else 1.0)
        self.events.append({
            "type": "barrel_explode",
            "x": bx,
            "y": by,
            "r": round(blast_r, 1),
        })

        # 1. 摧毁爆炸半径内的木箱
        for cid, cr in list(self.crates.items()):
            if math.hypot(cr["x"] - bx, cr["y"] - by) <= blast_r + 14.0:
                self.crates.pop(cid, None)
                self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})

        # 2. 伤害爆炸半径内的所有坦克
        for p in list(self.players.values()):
            if p.alive and math.hypot(p.x - bx, p.y - by) <= blast_r:
                self._damage_tank(p, attacker_id)

        # 3. 连锁引爆相邻油桶
        for other_id, ob in list(self.barrels.items()):
            if math.hypot(ob["x"] - bx, ob["y"] - by) <= blast_r + 12.0:
                self._trigger_barrel_explosion(other_id, attacker_id)

    def _trigger_emp_pulse(self, owner, px, py, now, blast_radius=EMP_BLAST_RADIUS, stun_duration=EMP_DURATION):
        """释放电磁脉冲震荡波：清除范围内敌方飞行弹幕、击碎护盾并瘫痪敌坦火控与机动"""
        self.events.append({
            "type": "emp_blast",
            "x": round(px, 1),
            "y": round(py, 1),
            "r": round(blast_radius, 1),
            "owner": owner.id,
        })
        for b in self.bullets:
            if not b.alive or b.owner_id == owner.id:
                continue
            if self.mode == "team" and b.owner_team == owner.team:
                continue
            if math.hypot(b.x - px, b.y - py) <= blast_radius:
                b.alive = False
                self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})

        for t in self.players.values():
            if not t.alive or t.id == owner.id:
                continue
            if self.mode == "team" and t.team == owner.team:
                continue
            if math.hypot(t.x - px, t.y - py) <= blast_radius:
                if t.shield_layers > 0:
                    t.shield_layers = 0
                    self.events.append({"type": "shield_break", "x": round(t.x, 1), "y": round(t.y, 1)})
                t.emp_until = max(t.emp_until, now + stun_duration)

    def _trigger_he_explosion(self, bx, by, attacker_id, attacker_team, direct_target=None, blast_radius=None):
        """穿甲高爆弹爆轰：范围摧毁木箱、引爆红油桶并对溅射圈内敌坦造成破片杀伤"""
        if blast_radius is None:
            attacker = self.players.get(attacker_id) if attacker_id else None
            blast_radius = HE_BLAST_RADIUS * (1.30 if (attacker and attacker.has_hex("pri_apocalypse_he")) else 1.0)

        self.events.append({
            "type": "he_explode",
            "x": round(bx, 1),
            "y": round(by, 1),
            "r": round(blast_radius, 1),
        })
        for cid, cr in list(self.crates.items()):
            if math.hypot(cr["x"] - bx, cr["y"] - by) <= blast_radius + 12.0:
                self.crates.pop(cid, None)
                self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})

        for bid_bar, bar in list(self.barrels.items()):
            if math.hypot(bar["x"] - bx, bar["y"] - by) <= blast_radius + 10.0:
                self._trigger_barrel_explosion(bid_bar, attacker_id)

        for t in list(self.players.values()):
            if not t.alive or t is direct_target:
                continue
            if t.id == attacker_id:
                continue
            if self.mode == "team" and t.team == attacker_team:
                continue
            if math.hypot(t.x - bx, t.y - by) <= blast_radius + t.get_radius() * 0.5:
                self._damage_tank(t, attacker_id)

    def _spawn_hex_mine(self, owner, x, y, now):
        owner_mines = [m for m in self.mines.values() if m["owner_id"] == owner.id]
        if len(owner_mines) >= 6:
            oldest = min(owner_mines, key=lambda m: m["id"])
            self.mines.pop(oldest["id"], None)
        mid = self._next_eid()
        self.mines[mid] = {
            "id": mid,
            "owner_id": owner.id,
            "owner_team": owner.team,
            "x": round(x, 1),
            "y": round(y, 1),
            "arm_at": now + 0.32,
            "explode_at": now + 3.2,
        }

    def _try_dash(self, tank, now):
        """主动战术氮气冲刺：支持氮气尾流减CD、冲刺诡雷布设、时间裂隙超频与相位跃迁穿墙"""
        if now < tank.dash_cd_until or now < tank.emp_until:
            return False
        mag = math.hypot(tank.move_x, tank.move_y)
        if mag > 1e-4:
            dx, dy = tank.move_x / mag, tank.move_y / mag
        else:
            dx, dy = math.cos(tank.turret_angle), math.sin(tank.turret_angle)

        phase_blink = tank.has_hex("pri_phase_blink")
        dur = 0.20 if phase_blink else DASH_DURATION
        tank.dash_dir_x = dx
        tank.dash_dir_y = dy
        tank.body_angle = math.atan2(dy, dx)
        tank.dash_until = now + dur
        tank.dash_iframe_until = max(tank.dash_iframe_until, now + (0.24 if phase_blink else DASH_IFRAME_DURATION))
        tank.dash_cd_until = now + tank.get_dash_cooldown()
        tank.was_dashing = True
        tank.was_phase_dashing = phase_blink
        tank.dash_mine_mid_dropped = False

        if tank.has_hex("pri_time_overdrive"):
            tank.overdrive_until = now + 2.4
        if tank.has_hex("gld_dash_mine"):
            self._spawn_hex_mine(tank, tank.x, tank.y, now)

        self.events.append({
            "type": "dash",
            "x": round(tank.x, 1),
            "y": round(tank.y, 1),
            "angle": round(tank.body_angle, 3),
            "owner": tank.id,
            "phase": phase_blink,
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

        # 海克斯全员限时同步三选一阶段：暂停战斗位移与射击，驱动 AI 选牌与超时自动锁定
        if self.hex_draft_active:
            self.next_powerup_at += dt
            for p in self.players.values():
                p.vx = 0.0
                p.vy = 0.0
                if p.is_bot and not p.hex_locked and now >= p.ai_lock_at:
                    self.pick_hex_card(p, self._choose_smart_bot_hex_index(p), now)
            if self.hex_draft_active and now >= self.hex_draft_deadline:
                self._auto_lock_remaining_players(only_bots=False)
                self._finish_hex_draft(now)
            return

        # 定时刷新战场道具
        if now >= self.next_powerup_at:
            self._spawn_random_powerup()
            self.next_powerup_at = now + random.uniform(5.5, 8.5)

        alive_tanks = [p for p in self.players.values() if p.alive]

        for p in alive_tanks:
            if p.is_bot:
                self.update_ai(p, now, dt)

            p_col = max(0, min(GRID_COLS - 1, int(p.x // CELL_SIZE)))
            p_row = max(0, min(GRID_ROWS - 1, int(p.y // CELL_SIZE)))
            if (p_col, p_row) in self.bush_cells_set and p.has_hex("gld_bush_phantom"):
                p.bush_phantom_until = now + 1.8
            on_water = p.has_hex("sil_amphibious") and ((p_col, p_row) in self.water_cells_set)
            colossus = p.has_hex("pri_titan_colossus")

            if p.dash_requested:
                p.dash_requested = False
                self._try_dash(p, now)

            prev_x, prev_y = p.x, p.y
            if now < p.dash_until:
                phase_blink = p.has_hex("pri_phase_blink")
                dash_spd = TANK_SPEED * (3.20 if phase_blink else DASH_SPEED_MULT)
                p_rad = p.get_radius()
                for _ in range(4):
                    p.x += p.dash_dir_x * dash_spd * (dt * 0.25)
                    p.y += p.dash_dir_y * dash_spd * (dt * 0.25)
                    if phase_blink:
                        p.x = max(p_rad + 5.0, min(ARENA_W - p_rad - 5.0, p.x))
                        p.y = max(p_rad + 5.0, min(ARENA_H - p_rad - 5.0, p.y))
                    else:
                        self._resolve_tank_obstacles(p, crush_crates=colossus)
                if (
                    p.has_hex("gld_dash_mine")
                    and not p.dash_mine_mid_dropped
                    and (p.dash_until - now) <= DASH_DURATION * 0.5
                ):
                    p.dash_mine_mid_dropped = True
                    self._spawn_hex_mine(p, p.x, p.y, now)
            else:
                if p.was_dashing:
                    p.was_dashing = False
                    if p.has_hex("sil_turbo_dash"):
                        p.speed_until = max(p.speed_until, now + 1.5)
                    if p.was_phase_dashing:
                        p.was_phase_dashing = False
                        self._resolve_tank_obstacles(p, crush_crates=True)
                        self._trigger_he_explosion(p.x, p.y, p.id, p.team, blast_radius=110.0)

                mx, my = p.move_x, p.move_y
                mag = math.hypot(mx, my)
                emp_mult = 0.28 if now < p.emp_until else 1.0
                spd_mult = SPEED_BOOST_MULT if now < p.speed_until else 1.0
                if now < p.overdrive_until:
                    spd_mult = max(spd_mult, 1.28)
                if now < p.bush_phantom_until:
                    spd_mult *= 1.18
                if on_water:
                    spd_mult *= 1.20
                cur_speed = TANK_SPEED * spd_mult * emp_mult

                if mag > 1e-4:
                    nx, ny = mx / mag, my / mag
                    speed_scale = min(1.0, mag)
                    for _ in range(2):
                        p.x += nx * cur_speed * speed_scale * (dt * 0.5)
                        p.y += ny * cur_speed * speed_scale * (dt * 0.5)
                        self._resolve_tank_obstacles(p, crush_crates=colossus)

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

            # 黄金海克斯：自律浮游僚机环绕索敌射击
            if p.alive and p.has_hex("gld_twin_drone"):
                p.drone_angle = (p.drone_angle + 2.75 * dt) % (math.pi * 2.0)
                dx_d = p.x + math.cos(p.drone_angle) * 32.0
                dy_d = p.y + math.sin(p.drone_angle) * 32.0
                nearest_enemy = None
                best_ed = 385.0
                for other in alive_tanks:
                    if not other.alive or other.id == p.id:
                        continue
                    if self.mode == "team" and other.team == p.team:
                        continue
                    ed = math.hypot(other.x - dx_d, other.y - dy_d)
                    if ed >= best_ed:
                        continue
                    oc = max(0, min(GRID_COLS - 1, int(other.x // CELL_SIZE)))
                    orow = max(0, min(GRID_ROWS - 1, int(other.y // CELL_SIZE)))
                    if (oc, orow) in self.bush_cells_set and ed > 115.0:
                        continue
                    if has_line_of_sight(dx_d, dy_d, other.x, other.y, self.walls):
                        best_ed = ed
                        nearest_enemy = other
                if nearest_enemy is not None:
                    p.drone_aim = math.atan2(nearest_enemy.y - dy_d, nearest_enemy.x - dx_d)
                    p.drone_cd -= dt
                    if p.drone_cd <= 0.0 and now >= p.emp_until:
                        p.drone_cd = 1.35
                        d_bullet = Bullet(
                            p.id, p.team, dx_d, dy_d, p.drone_aim,
                            is_he=False, max_bounces=2, is_bonus=True, style="drone", speed_mult=1.28,
                        )
                        self.bullets.append(d_bullet)
                        self.events.append({
                            "type": "fire",
                            "x": round(dx_d, 1),
                            "y": round(dy_d, 1),
                            "angle": round(p.drone_aim, 3),
                            "owner": p.id,
                            "fid": 0,
                            "he": False,
                        })
                else:
                    p.drone_aim = p.drone_angle + math.pi * 0.5

            # 检查拾取道具
            p_rad = p.get_radius()
            for pid_pu, pu in list(self.powerups.items()):
                if math.hypot(p.x - pu["x"], p.y - pu["y"]) <= p_rad + POWERUP_RADIUS:
                    kind = pu["kind"]
                    self.powerups.pop(pid_pu, None)
                    if kind == "shield":
                        p.shield_layers = min(3, max(1, p.shield_layers + 1))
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

                    if p.has_hex("sil_scavenger"):
                        p.dash_cd_until = 0.0
                        p.speed_until = max(p.speed_until, now + 2.2)
                        if kind in ("spread", "laser") and p.shield_layers == 0:
                            p.shield_layers = 1

                    self.events.append({
                        "type": "pickup",
                        "x": pu["x"],
                        "y": pu["y"],
                        "kind": kind,
                        "owner": p.id,
                    })

        # 冲刺诡雷感应与定时爆轰
        for mid, mine in list(self.mines.items()):
            triggered = now >= mine["explode_at"]
            if not triggered and now >= mine["arm_at"]:
                for t in alive_tanks:
                    if not t.alive or t.id == mine["owner_id"]:
                        continue
                    if self.mode == "team" and t.team == mine["owner_team"]:
                        continue
                    if math.hypot(t.x - mine["x"], t.y - mine["y"]) <= t.get_radius() + MINE_TRIGGER_RADIUS:
                        triggered = True
                        break
            if triggered:
                self.mines.pop(mid, None)
                self._trigger_he_explosion(
                    mine["x"], mine["y"],
                    mine["owner_id"], mine["owner_team"],
                    blast_radius=MINE_BLAST_RADIUS,
                )

        # 坦克间碰撞分离（含泰坦巨像化冲刺撞击碾压）
        alive_tanks = [p for p in self.players.values() if p.alive]
        n_alive = len(alive_tanks)
        for i in range(n_alive):
            for j in range(i + 1, n_alive):
                a, b = alive_tanks[i], alive_tanks[j]
                if not (a.alive and b.alive):
                    continue
                dx = b.x - a.x
                dy = b.y - a.y
                dist = math.hypot(dx, dy)
                min_dist = a.get_radius() + b.get_radius()
                if dist < min_dist:
                    if dist < 1e-5:
                        dx, dy, dist = 1.0, 0.0, 1.0
                    overlap = (min_dist - dist) * 0.5
                    ux, uy = dx / dist, dy / dist
                    a.x -= ux * overlap
                    a.y -= uy * overlap
                    b.x += ux * overlap
                    b.y += uy * overlap
                    self._resolve_tank_obstacles(a, crush_crates=a.has_hex("pri_titan_colossus"))
                    self._resolve_tank_obstacles(b, crush_crates=b.has_hex("pri_titan_colossus"))

                    is_enemy_pair = self.mode == "ffa" or a.team != b.team
                    if is_enemy_pair:
                        if a.has_hex("pri_titan_colossus") and now < a.dash_until and now >= a.ram_hit_until.get(b.id, 0.0):
                            a.ram_hit_until[b.id] = now + 0.35
                            self._damage_tank(b, a.id)
                        if b.alive and b.has_hex("pri_titan_colossus") and now < b.dash_until and now >= b.ram_hit_until.get(a.id, 0.0):
                            b.ram_hit_until[a.id] = now + 0.35
                            self._damage_tank(a, b.id)

        # 开火处理
        for p in [pl for pl in self.players.values() if pl.alive]:
            if p.fire_requested or p.fire_held:
                p.fire_requested = False
                self._try_fire(p, now)

        # 炮弹步进、反弹、分裂与多元素交互
        sub_steps = 3
        sub_dt = dt / sub_steps
        spawned_split_bullets = []
        for b in list(self.bullets):
            if not b.alive:
                continue
            if now - b.created_at > BULLET_MAX_AGE:
                b.alive = False
                continue

            owner_tank = self.players.get(b.owner_id)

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

                            if owner_tank is not None and owner_tank.has_hex("sil_ricochet") and b.bounces <= 4:
                                b.vx *= 1.10
                                b.vy *= 1.10

                            if b.can_split and b.bounces == 1 and (len(self.bullets) + len(spawned_split_bullets)) < 68:
                                b.can_split = False
                                ref_ang = math.atan2(b.vy, b.vx)
                                cur_spd_mult = (math.hypot(b.vx, b.vy) / BULLET_SPEED) * 0.94
                                for off in (-0.35, 0.35):
                                    sb = Bullet(
                                        b.owner_id, b.owner_team, b.x, b.y, ref_ang + off,
                                        is_he=False, max_bounces=max(2, b.max_bounces - 2),
                                        can_split=False, is_bonus=True, style="rail", speed_mult=cur_spd_mult,
                                    )
                                    sb.bounces = 1
                                    spawned_split_bullets.append(sb)

                            if b.bounces > b.max_bounces:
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

                # 4. 击中坦克（主动冲刺初段或反应圣盾破碎瞬间可偏转普通弹丸）
                for target in list(self.players.values()):
                    if not target.alive:
                        continue
                    if target.id == b.owner_id:
                        if b.bounces == 0 or b.is_bonus or not self.self_damage or (now - b.created_at) < 0.35:
                            continue
                    elif self.mode == "team" and target.team == b.owner_team:
                        continue

                    if math.hypot(target.x - b.x, target.y - b.y) <= (target.get_radius() + BULLET_RADIUS - 1.0):
                        if now < target.dash_iframe_until and not b.is_he:
                            b.alive = False
                            self.events.append({"type": "bounce", "x": round(b.x, 1), "y": round(b.y, 1)})
                            break
                        b.alive = False
                        self._damage_tank(target, b.owner_id)
                        if b.is_he:
                            self._trigger_he_explosion(b.x, b.y, b.owner_id, b.owner_team, direct_target=target)
                        break

        if spawned_split_bullets:
            self.bullets.extend(spawned_split_bullets)
        self.bullets = [b for b in self.bullets if b.alive]
        self._check_round_end(now)

    def _resolve_tank_obstacles(self, tank, crush_crates=False):
        rad = tank.get_radius()
        ignore_water = tank.has_hex("sil_amphibious")

        # 1. 水域阻挡坦克（两栖气垫底盘无视水域阻挡）
        if not ignore_water:
            for wc, wr in self.water_cells:
                wx, wy = wc * CELL_SIZE, wr * CELL_SIZE
                hit, nx_p, ny_p, _, _ = resolve_circle_aabb(
                    tank.x, tank.y, rad, wx, wy, wx + CELL_SIZE, wy + CELL_SIZE
                )
                if hit:
                    tank.x, tank.y = nx_p, ny_p

        # 2. 木箱阻挡坦克（泰坦巨像化或相位落地可直接碾碎木箱）
        for cid, cr in list(self.crates.items()):
            hit, nx_p, ny_p, _, _ = resolve_circle_aabb(
                tank.x, tank.y, rad,
                cr["x"] - CRATE_HALF, cr["y"] - CRATE_HALF,
                cr["x"] + CRATE_HALF, cr["y"] + CRATE_HALF,
            )
            if hit:
                if crush_crates:
                    self.crates.pop(cid, None)
                    self.events.append({"type": "crate_break", "x": cr["x"], "y": cr["y"]})
                    if random.random() < 0.35:
                        self._spawn_random_powerup(cr["x"], cr["y"])
                    continue
                tank.x, tank.y = nx_p, ny_p

        # 3. 油桶阻挡坦克
        min_bar_d = rad + BARREL_RADIUS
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
        min_r = rad + WALL_THICKNESS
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

        tank.x = max(rad + 3.0, min(ARENA_W - rad - 3.0, tank.x))
        tank.y = max(rad + 3.0, min(ARENA_H - rad - 3.0, tank.y))

    def _try_fire(self, tank, now):
        if now < tank.emp_until or self.hex_draft_active:
            tank.pending_fid = 0
            return

        cd = FIRE_COOLDOWN
        if tank.has_hex("sil_overclock"):
            cd *= 0.75
        if now < tank.overdrive_until:
            cd *= 0.50
        if now - tank.last_fire_time < cd:
            return

        extra_cap = (4 if tank.spread_shots > 0 else 0) + (2 if tank.has_hex("sil_overclock") else 0)
        max_allowed = MAX_BULLETS_PER_TANK + extra_cap
        active_count = sum(
            1 for b in self.bullets
            if b.owner_id == tank.id and b.alive and not b.is_bonus
        )
        if active_count >= max_allowed:
            return

        tank.last_fire_time = now
        tank.shot_counter += 1
        fid = tank.pending_fid
        tank.pending_fid = 0
        base_ang = tank.turret_angle

        perm_he = tank.has_hex("pri_apocalypse_he")
        free_bush_he = tank.has_hex("gld_bush_phantom") and (now < tank.bush_phantom_until)
        use_he = False
        if perm_he or free_bush_he:
            use_he = True
        elif tank.he_shots > 0:
            tank.he_shots -= 1
            use_he = True

        if tank.spread_shots > 0:
            tank.spread_shots -= 1
            angles = [base_ang, base_ang - 0.19, base_ang + 0.19]
        else:
            angles = [base_ang]

        max_bounces = BULLET_MAX_BOUNCES + (4 if tank.has_hex("sil_ricochet") else 0)
        allow_split = tank.has_hex("gld_split_wall")
        muzzle_dist = tank.get_radius() + 8.5

        for idx, ang in enumerate(angles):
            cur_fid = fid if idx == 0 else 0
            bx = tank.x + math.cos(ang) * muzzle_dist
            by = tank.y + math.sin(ang) * muzzle_dist
            if not has_line_of_sight(tank.x, tank.y, bx, by, self.walls):
                bx = tank.x + math.cos(ang) * 4.0
                by = tank.y + math.sin(ang) * 4.0
                bullet = Bullet(
                    tank.id, tank.team, bx, by, ang,
                    fid=cur_fid, is_he=use_he, max_bounces=max_bounces, can_split=allow_split,
                )
                bullet.bounces = 1
            else:
                bullet = Bullet(
                    tank.id, tank.team, bx, by, ang,
                    fid=cur_fid, is_he=use_he, max_bounces=max_bounces, can_split=allow_split,
                )
            self.bullets.append(bullet)

        # 棱彩海克斯：弹幕圆舞曲（每第 4 次开火向四周 360° 齐射 8 枚超导弹幕）
        if tank.has_hex("pri_bullet_waltz") and (tank.shot_counter % 4 == 0):
            ring_n = 8
            r_dist = tank.get_radius() + 7.5
            for ri in range(ring_n):
                r_ang = base_ang + (math.pi * 2.0 * ri) / ring_n
                rx = tank.x + math.cos(r_ang) * r_dist
                ry = tank.y + math.sin(r_ang) * r_dist
                if not has_line_of_sight(tank.x, tank.y, rx, ry, self.walls):
                    rx = tank.x + math.cos(r_ang) * 4.0
                    ry = tank.y + math.sin(r_ang) * 4.0
                w_bullet = Bullet(
                    tank.id, tank.team, rx, ry, r_ang,
                    is_he=False, max_bounces=4, can_split=False, is_bonus=True, style="rail", speed_mult=1.08,
                )
                self.bullets.append(w_bullet)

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
        if len(self.players) < 2 or self.hex_draft_active:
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
                    self.mines.clear()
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
                    self.mines.clear()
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

    def serialize_state(self, include_walls=False, viewer_id=None, include_all_drafts=False):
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
            "hexBrawl": self.hex_brawl_enabled,
            "hexDraft": self.serialize_hex_draft_for(
                viewer_id=viewer_id,
                include_all_players=include_all_drafts,
                now=now,
            ),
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
                    "shieldLayers": p.shield_layers,
                    "speed": now < p.speed_until or now < p.overdrive_until,
                    "laser": now < p.laser_until,
                    "spread": p.spread_shots,
                    "he": p.he_shots,
                    "emp": now < p.emp_until,
                    "dash": now < p.dash_until,
                    "dashCd": round(max(0.0, p.dash_cd_until - now), 2),
                    "hexIds": list(p.hex_ids),
                    "overdrive": now < p.overdrive_until,
                    "bushPhantom": now < p.bush_phantom_until,
                    "droneAngle": round(p.drone_angle, 3) if p.has_hex("gld_twin_drone") else 0.0,
                    "droneAim": round(p.drone_aim, 3) if p.has_hex("gld_twin_drone") else 0.0,
                }
                for p in self.players.values()
            ],
            "bullets": [
                {
                    "id": b.id,
                    "owner": b.owner_id,
                    "fid": b.fid,
                    "he": b.is_he,
                    "style": b.style,
                    "x": round(b.x, 2),
                    "y": round(b.y, 2),
                    "vx": round(b.vx, 1),
                    "vy": round(b.vy, 1),
                }
                for b in self.bullets
            ],
            "mines": [
                {
                    "id": m["id"],
                    "owner": m["owner_id"],
                    "x": m["x"],
                    "y": m["y"],
                    "armed": now >= m["arm_at"],
                }
                for m in self.mines.values()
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
            "hexBrawl": r.hex_brawl_enabled,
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
        if "ta" in msg:
            player.turret_angle = float(msg["ta"])
        if room.hex_draft_active:
            player.move_x = 0.0
            player.move_y = 0.0
            player.fire_requested = False
            player.fire_held = False
            player.dash_requested = False
            room.last_activity = time.monotonic()
            return
        player.move_x = max(-1.0, min(1.0, float(msg.get("mx", 0.0))))
        player.move_y = max(-1.0, min(1.0, float(msg.get("my", 0.0))))
        if msg.get("fire"):
            player.fire_requested = True
            if "fid" in msg:
                player.pending_fid = int(msg["fid"])
        if msg.get("dash"):
            player.dash_requested = True
        player.fire_held = bool(msg.get("fireHeld", False))
        room.last_activity = time.monotonic()
    elif mtype == "dash":
        if not room.hex_draft_active:
            player.dash_requested = True
        room.last_activity = time.monotonic()
    elif mtype == "hex_pick":
        try:
            idx = int(msg.get("index", -1))
        except (TypeError, ValueError):
            idx = -1
        room.pick_hex_card(player, idx)
        room.last_activity = time.monotonic()
    elif mtype == "hex_reroll":
        try:
            idx = int(msg.get("index", -1))
        except (TypeError, ValueError):
            idx = -1
        room.reroll_hex_card(player, idx)
        room.last_activity = time.monotonic()
    elif mtype == "toggle_hex_brawl":
        if player.id == room.host_id or room.human_count() <= 1:
            room.hex_brawl_enabled = not room.hex_brawl_enabled
            room.team_scores = {"green": 0, "gray": 0}
            for p in room.players.values():
                p.score = 0
                p.kills = 0
            room.reset_match_hex_progress()
            room.round_num = 0
            room.start_new_round(keep_first_map=False)
            status_txt = "已开启⚡海克斯大乱斗模式！" if room.hex_brawl_enabled else "已切换为经典纯粹竞技模式"
            room.events.append({"type": "round_win", "winner": status_txt})
            await broadcast_room_walls(room)
    elif mtype == "reset_hex_brawl":
        if player.id == room.host_id or room.human_count() <= 1:
            room.hex_brawl_enabled = True
            room.team_scores = {"green": 0, "gray": 0}
            for p in room.players.values():
                p.score = 0
                p.kills = 0
            room.reset_match_hex_progress()
            room.round_num = 0
            room.start_new_round(keep_first_map=False)
            room.events.append({"type": "round_win", "winner": "⚡ 已重铸全员海克斯符文并开启新一轮同步选牌！"})
            await broadcast_room_walls(room)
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
                p.kills = 0
            room.reset_match_hex_progress()
            room.round_num = 0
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
        if player.id == room.host_id or room.human_count() <= 1:
            room.team_scores = {"green": 0, "gray": 0}
            for p in room.players.values():
                p.score = 0
                p.kills = 0
            room.reset_match_hex_progress()
            room.round_num = 0
            room.start_new_round(keep_first_map=False)
            room.events.append({"type": "round_win", "winner": "房主已重新开始海克斯对局！"})
            await broadcast_room_walls(room)
    elif mtype == "reset_score":
        room.team_scores = {"green": 0, "gray": 0}
        for p in room.players.values():
            p.score = 0
            p.kills = 0
        room.reset_match_hex_progress()
        room.round_num = 0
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
                "state": room.serialize_state(include_walls=True, viewer_id=cid),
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
            "state": room.serialize_state(include_walls=True, viewer_id=pid),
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
                base_state = room.serialize_state(include_walls=round_changed)
                room.events = []
                has_remote = any(p.is_remote_cloud for p in room.players.values())

                if not room.hex_draft_active:
                    shared_encoded = encode_ws_text(
                        json.dumps(base_state, ensure_ascii=False, separators=(",", ":"))
                    )
                    for p in list(room.players.values()):
                        if not p.is_remote_cloud and not p.is_bot and p.writer and not p.writer.is_closing():
                            try:
                                p.writer.write(shared_encoded)
                            except Exception:
                                pass
                    if has_remote and CLOUD_BRIDGE is not None and CLOUD_BRIDGE.connected:
                        asyncio.create_task(CLOUD_BRIDGE.publish(room_state_topic(code), base_state))
                else:
                    # 选牌阶段为每名真人连接单独注入其私密 3 张候选卡与重随次数，杜绝抓包窥牌
                    for p in list(room.players.values()):
                        if not p.is_remote_cloud and not p.is_bot and p.writer and not p.writer.is_closing():
                            personal_state = dict(base_state)
                            personal_state["hexDraft"] = room.serialize_hex_draft_for(viewer_id=p.id, now=now)
                            try:
                                p.writer.write(
                                    encode_ws_text(
                                        json.dumps(personal_state, ensure_ascii=False, separators=(",", ":"))
                                    )
                                )
                            except Exception:
                                pass
                    if has_remote and CLOUD_BRIDGE is not None and CLOUD_BRIDGE.connected:
                        cloud_state = dict(base_state)
                        cloud_state["hexDraft"] = room.serialize_hex_draft_for(
                            include_all_players=True, now=now
                        )
                        asyncio.create_task(CLOUD_BRIDGE.publish(room_state_topic(code), cloud_state))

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
    print("  人数与模式    : 最多支持 5 人对战（22×10 宽屏多地形 + 海克斯大乱斗）")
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
