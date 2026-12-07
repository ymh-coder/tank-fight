(() => {
  "use strict";

  const ARENA_W = 1584;
  const ARENA_H = 720;
  const CELL_SIZE = 72;
  const GRID_COLS = 22;
  const GRID_ROWS = 10;

  const TANK_RADIUS = 15.5;
  const WALL_THICKNESS = 2.5;
  const BASE_TANK_SPEED = 178.0;
  const SPEED_BOOST_MULT = 1.38;
  const TANK_TURN_SPEED = 11.5;
  const CRATE_HALF = 22.0;
  const BARREL_RADIUS = 13.5;
  const BARREL_BLAST_RADIUS = 118.0;
  const POWERUP_RADIUS = 14.0;
  const BULLET_RADIUS = 4.2;
  const BASE_BULLET_SPEED = 325.0;
  const STORAGE_KEY = "tank_fight_campaign_v1";

  const POWERUP_TYPES = ["shield", "speed", "spread", "laser", "emp", "he"];
  const DASH_DURATION_SEC = 0.18;
  const DASH_SPEED_MULT = 2.85;
  const EMP_BLAST_RADIUS = 360.0;
  const HE_BLAST_RADIUS = 64.0;

  // ==================== 预加载威慑级 Boss 双层矢量贴图素材 ====================
  const BOSS_SPRITE_KEYS = ["crusher", "arachnid", "railgun", "emperor"];
  const BOSS_SPRITES = {};
  for (const key of BOSS_SPRITE_KEYS) {
    const hull = new Image();
    hull.src = `/bosses/boss_${key}_hull.svg`;
    const turret = new Image();
    turret.src = `/bosses/boss_${key}_turret.svg`;
    BOSS_SPRITES[key] = { hull, turret };
  }

  // ==================== 三大装备进化体系（属性 + 模型增量描述） ====================
  const UPGRADE_BRANCHES = {
    weapon: {
      key: "weaponLv",
      title: "🔥 武器火控系统",
      costs: [0, 60, 135, 240, 380],
      tiers: [
        {
          lv: 1,
          name: "标准单管滑膛炮",
          desc: "单发标准穿甲弹 · 基础射速",
          modelDiff: "基础圆角炮塔 + 单根制式滑膛炮管",
          dmg: 1.0,
          cooldown: 0.24,
          bulletSpeedMult: 1.0,
          extraBounce: 0,
        },
        {
          lv: 2,
          name: "加长重型制退火炮",
          desc: "单发伤害提升至 1.4 · 弹速 +18% · 射速加快",
          modelDiff: "模型增量：加长重炮管 + 前端 T 型双室炮口制退器 + 散热格栅",
          dmg: 1.4,
          cooldown: 0.21,
          bulletSpeedMult: 1.18,
          extraBounce: 0,
        },
        {
          lv: 3,
          name: "双联装并列速射机炮",
          desc: "每次开火双管齐射 2 枚高速穿甲弹（总伤 2.4）",
          modelDiff: "模型增量：进化为宽体棱角炮塔 + 左右对称双联装平行机炮管",
          dmg: 1.2,
          cooldown: 0.205,
          bulletSpeedMult: 1.22,
          extraBounce: 0,
        },
        {
          lv: 4,
          name: "双联主炮 + 侧挂高爆舱",
          desc: "双发主弹外加侧翼斜向高爆副弹（3弹齐射，总伤 3.45）",
          modelDiff: "模型增量：炮塔两侧新增重金属导弹副炮挂舱 + 炮管黄金加强箍",
          dmg: 1.15,
          cooldown: 0.195,
          bulletSpeedMult: 1.26,
          extraBounce: 1,
        },
        {
          lv: 5,
          name: "「天启」超导三联电磁轨道炮",
          desc: "三联超高速电浆磁轨弹幕（总伤 4.8，反弹 +2，破甲极强）",
          modelDiff: "模型增量：科幻金绿多面体电磁炮塔 + 发光蓝弧中央磁轨与双翼导轨",
          dmg: 1.6,
          cooldown: 0.18,
          bulletSpeedMult: 1.38,
          extraBounce: 2,
        },
      ],
    },
    hull: {
      key: "hullLv",
      title: "🛡️ 坦克装甲底盘",
      costs: [0, 60, 135, 240, 380],
      tiers: [
        {
          lv: 1,
          name: "轻型侦察履带底盘",
          desc: "最大装甲 3 点 · 标准机动速度",
          modelDiff: "基础双履带圆角车体",
          maxHp: 3,
          speedMult: 1.0,
          ramCrate: false,
        },
        {
          lv: 2,
          name: "楔形复合侧裙底盘",
          desc: "最大装甲 4 点 · 移动速度 +8%",
          modelDiff: "模型增量：折线重装车体 + 两侧防弹金属侧裙护板与铆钉",
          maxHp: 4,
          speedMult: 1.08,
          ramCrate: false,
        },
        {
          lv: 3,
          name: "钨钢破障攻城底盘",
          desc: "最大装甲 5 点 · 移速 +15% · 可直接撞碎残血木箱",
          modelDiff: "模型增量：车头加装锯齿钨钢破障攻城铲（带黑黄警示纹）+ 加宽履带",
          maxHp: 5,
          speedMult: 1.15,
          ramCrate: true,
        },
        {
          lv: 4,
          name: "双涡轮反应装甲底盘",
          desc: "最大装甲 6 点 · 移速 +22% · 撞碎任意满血木箱",
          modelDiff: "模型增量：车尾加装双联氮气推进喷管（移动喷射动态尾焰）+ 反应装甲块",
          maxHp: 6,
          speedMult: 1.22,
          ramCrate: true,
        },
        {
          lv: 5,
          name: "「泰坦」金耀四履带神盾底盘",
          desc: "最大装甲 8 点 · 移速 +28% · 黄金重甲碰撞减伤",
          modelDiff: "模型增量：前后四履带重装底盘 + 帝皇金装甲镶边 + 车体发光核聚变炉心",
          maxHp: 8,
          speedMult: 1.28,
          ramCrate: true,
        },
      ],
    },
    buff: {
      key: "buffLv",
      title: "⚡ 战术 Buff 核心",
      costs: [0, 60, 135, 240, 380],
      tiers: [
        {
          lv: 1,
          name: "基础战术插槽",
          desc: "战场拾取技能持续标准时长",
          modelDiff: "无外挂战术硬件",
          buffDurMult: 1.0,
          startShields: 0,
          shieldRegenSec: 0,
          laserSightMode: 0,
          hasDrone: false,
          healOnPickup: false,
        },
        {
          lv: 2,
          name: "红点光学激光测距仪",
          desc: "永久自带短程激光瞄准线 · 拾取技能时长 +35%",
          modelDiff: "模型增量：炮塔右侧加装红色发光光学激光测距模块",
          buffDurMult: 1.35,
          startShields: 0,
          shieldRegenSec: 0,
          laserSightMode: 1,
          hasDrone: false,
          healOnPickup: false,
        },
        {
          lv: 3,
          name: "四联圣盾能量信标",
          desc: "开局自带 1 层圣盾，破碎后每 15 秒自动充能再生",
          modelDiff: "模型增量：车体四角加装 4 枚蓝光圣盾发生器信标柱",
          buffDurMult: 1.5,
          startShields: 1,
          shieldRegenSec: 15.0,
          laserSightMode: 1,
          hasDrone: false,
          healOnPickup: false,
        },
        {
          lv: 4,
          name: "全息反射战术雷达",
          desc: "永久二段镜面反射激光瞄准 · 拾取技能额外回 1 血 · 护盾11秒再生",
          modelDiff: "模型增量：炮塔尾部加装自动旋转战术雷达天线盘",
          buffDurMult: 1.75,
          startShields: 1,
          shieldRegenSec: 11.0,
          laserSightMode: 2,
          hasDrone: false,
          healOnPickup: true,
        },
        {
          lv: 5,
          name: "「苍穹」环绕浮游激光僚机",
          desc: "环绕浮游无人机自动索敌射击 · 开局双层圣盾（9秒再生）",
          modelDiff: "模型增量：战车外围永久环绕一架发光双翼自动索敌浮游激光僚机",
          buffDurMult: 2.0,
          startShields: 2,
          shieldRegenSec: 9.0,
          laserSightMode: 2,
          hasDrone: true,
          healOnPickup: true,
        },
      ],
    },
  };

  // ==================== 普通敌军兵种模板 ====================
  const ENEMY_ARCHETYPES = {
    scout: {
      kind: "scout",
      label: "侦察轻坦",
      hp: 2.0,
      speed: 142,
      fireCd: [1.15, 1.65],
      bulletSpeed: 295,
      radius: 15.2,
      reward: 18,
      palette: { body: "#6B7280", track: "#4B5563", turret: "#9CA3AF", barrel: "#4B5563", detail: "#1F2937" },
    },
    striker: {
      kind: "striker",
      label: "疾风突击坦",
      hp: 2.8,
      speed: 196,
      fireCd: [0.85, 1.25],
      bulletSpeed: 330,
      radius: 15.0,
      reward: 24,
      palette: { body: "#F59E0B", track: "#B45309", turret: "#FBBF24", barrel: "#D97706", detail: "#78350F" },
    },
    juggernaut: {
      kind: "juggernaut",
      label: "重装铁卫",
      hp: 5.2,
      speed: 122,
      fireCd: [1.1, 1.5],
      bulletSpeed: 320,
      radius: 17.5,
      reward: 32,
      palette: { body: "#2563EB", track: "#1E3A8A", turret: "#3B82F6", barrel: "#1D4ED8", detail: "#172554" },
    },
    sniper: {
      kind: "sniper",
      label: "电磁狙击坦",
      hp: 3.4,
      speed: 138,
      fireCd: [1.35, 1.85],
      bulletSpeed: 430,
      radius: 15.5,
      laserSight: true,
      reward: 30,
      palette: { body: "#7C3AED", track: "#4C1D95", turret: "#8B5CF6", barrel: "#5B21B6", detail: "#2E1065" },
    },
    pyro: {
      kind: "pyro",
      label: "三联散射车",
      hp: 4.4,
      speed: 148,
      fireCd: [1.25, 1.7],
      bulletSpeed: 315,
      spread: 3,
      radius: 16.5,
      reward: 35,
      palette: { body: "#EA580C", track: "#9A3412", turret: "#F97316", barrel: "#C2410C", detail: "#431407" },
    },
  };

  // ==================== 威慑级 Boss 模板（每 3 关 + 第 20 关终局） ====================
  const BOSS_CONFIGS = {
    3: {
      bossType: "crusher",
      spriteKey: "crusher",
      name: "碎骨者 · 重装攻城巨兽",
      hp: 34,
      radius: 30,
      renderSize: 88,
      speed: 118,
      reward: 110,
      escorts: ["scout"],
    },
    6: {
      bossType: "arachnid",
      spriteKey: "arachnid",
      name: "冥蛛 · 八足剧毒机神",
      hp: 50,
      radius: 30,
      renderSize: 90,
      speed: 132,
      reward: 145,
      escorts: ["scout", "striker"],
    },
    9: {
      bossType: "railgun",
      spriteKey: "railgun",
      name: "雷霆裁决 · 双轨磁暴主宰",
      hp: 68,
      radius: 31,
      renderSize: 92,
      speed: 126,
      reward: 185,
      escorts: ["striker", "sniper"],
    },
    12: {
      bossType: "crusher_mk2",
      spriteKey: "crusher",
      name: "狱火碎骨者 · 狂暴攻城督军",
      hp: 92,
      radius: 32,
      renderSize: 95,
      speed: 136,
      reward: 230,
      escorts: ["pyro", "striker"],
    },
    15: {
      bossType: "arachnid_mk2",
      spriteKey: "arachnid",
      name: "深渊母蛛 · 裂变机械女皇",
      hp: 118,
      radius: 32,
      renderSize: 96,
      speed: 140,
      reward: 275,
      escorts: ["sniper", "pyro"],
    },
    18: {
      bossType: "railgun_mk2",
      spriteKey: "railgun",
      name: "苍穹神罚 · 超导歼星巨炮",
      hp: 148,
      radius: 33,
      renderSize: 98,
      speed: 138,
      reward: 330,
      escorts: ["juggernaut", "sniper"],
    },
    20: {
      bossType: "emperor",
      spriteKey: "emperor",
      name: "末日帝皇 · 终焉移动要塞",
      hp: 195,
      radius: 35,
      renderSize: 104,
      speed: 130,
      reward: 500,
      escorts: ["juggernaut", "pyro"],
    },
  };

  // ==================== 20 个递进关卡编排表 ====================
  const CAMPAIGN_STAGES = [
    { stage: 1, title: "新兵试炼场", enemies: ["scout", "scout"], clearBonus: 45 },
    { stage: 2, title: "前哨遭遇战", enemies: ["scout", "scout", "striker"], clearBonus: 55 },
    { stage: 3, title: "首领讨伐：碎骨者", boss: BOSS_CONFIGS[3], enemies: BOSS_CONFIGS[3].escorts, clearBonus: 90 },
    { stage: 4, title: "河谷闪电伏击", enemies: ["striker", "striker", "scout", "scout"], clearBonus: 65 },
    { stage: 5, title: "重甲钢铁防线", enemies: ["juggernaut", "juggernaut", "striker", "scout"], clearBonus: 75 },
    { stage: 6, title: "首领讨伐：剧毒冥蛛", boss: BOSS_CONFIGS[6], enemies: BOSS_CONFIGS[6].escorts, clearBonus: 115 },
    { stage: 7, title: "暗影激光狙击网", enemies: ["sniper", "sniper", "striker", "striker"], clearBonus: 85 },
    { stage: 8, title: "烈焰交叉走廊", enemies: ["pyro", "pyro", "juggernaut", "sniper", "scout"], clearBonus: 95 },
    { stage: 9, title: "首领讨伐：雷霆裁决", boss: BOSS_CONFIGS[9], enemies: BOSS_CONFIGS[9].escorts, clearBonus: 140 },
    { stage: 10, title: "中盘装甲集群", enemies: ["juggernaut", "juggernaut", "sniper", "sniper", "pyro", "striker"], clearBonus: 110 },
    { stage: 11, title: "疾风狼群突袭", enemies: ["striker", "striker", "striker", "pyro", "pyro", "sniper"], clearBonus: 120 },
    { stage: 12, title: "首领讨伐：狱火碎骨者", boss: BOSS_CONFIGS[12], enemies: BOSS_CONFIGS[12].escorts, clearBonus: 170 },
    { stage: 13, title: "死神折线迷宫", enemies: ["sniper", "sniper", "sniper", "juggernaut", "juggernaut", "striker"], clearBonus: 130 },
    { stage: 14, title: "重装火力倾泻", enemies: ["juggernaut", "juggernaut", "juggernaut", "pyro", "pyro", "sniper", "striker"], clearBonus: 145 },
    { stage: 15, title: "首领讨伐：深渊母蛛", boss: BOSS_CONFIGS[15], enemies: BOSS_CONFIGS[15].escorts, clearBonus: 200 },
    { stage: 16, title: "高危爆破雷区", enemies: ["pyro", "pyro", "pyro", "sniper", "sniper", "juggernaut", "juggernaut"], clearBonus: 160 },
    { stage: 17, title: "帝国精锐禁卫", enemies: ["juggernaut", "juggernaut", "juggernaut", "sniper", "sniper", "pyro", "pyro", "striker"], clearBonus: 175, eliteShields: true },
    { stage: 18, title: "首领讨伐：苍穹神罚", boss: BOSS_CONFIGS[18], enemies: BOSS_CONFIGS[18].escorts, clearBonus: 240 },
    { stage: 19, title: "终局前夜：钢铁洪流", enemies: ["juggernaut", "juggernaut", "juggernaut", "pyro", "pyro", "pyro", "sniper", "sniper", "striker", "striker"], clearBonus: 210, eliteShields: true },
    { stage: 20, title: "终极决战：末日帝皇", boss: BOSS_CONFIGS[20], enemies: BOSS_CONFIGS[20].escorts, clearBonus: 360 },
  ];

  // ==================== 海克斯强化符文池（6 白银 + 6 黄金 + 6 棱彩 = 18 张） ====================
  const MAX_HEX_SLOTS = 6;
  const HEX_AUGMENTS = [
    // --- 白银阶 Silver (6) ---
    {
      id: "sil_ricochet",
      tier: "silver",
      icon: "🎯",
      category: "弹道",
      name: "弹射几何学",
      chips: ["↩️ 弹射 +4", "⚡ 弹速 +10%", "🔥 伤害 +16%"],
      shortDesc: "撞墙多次折射，越弹威力越高",
      desc: "反弹次数 +4，每次撞墙弹速 +10%、伤害 +16%（最高叠 4 层）",
    },
    {
      id: "sil_turbo_dash",
      tier: "silver",
      icon: "💨",
      category: "机动",
      name: "氮气尾流",
      chips: ["⏱️ 冲刺CD -32%", "💨 极速 1.6s"],
      shortDesc: "冲刺更快就绪，落地爆发加速",
      desc: "战术冲刺冷却 -32%，冲刺结束获 1.6 秒涡轮极速",
    },
    {
      id: "sil_scavenger",
      tier: "silver",
      icon: "🧰",
      category: "补给",
      name: "战场拾荒者",
      chips: ["❤️ 拾取 +1血", "⚡ 秒刷冲刺"],
      shortDesc: "吃道具回血（满血+12币）并刷冲刺",
      desc: "拾取道具回 1 血（满血转 +12 币），并立即刷新冲刺",
    },
    {
      id: "sil_overclock",
      tier: "silver",
      icon: "⚙️",
      category: "火力",
      name: "超频装弹机",
      chips: ["🔥 射速 +28%", "🎯 秒复位"],
      shortDesc: "主炮装填提速，连射压制更稳",
      desc: "主炮射击冷却 -22%，炮塔后坐力复位速度翻倍",
    },
    {
      id: "sil_plated_armor",
      tier: "silver",
      icon: "🛡️",
      category: "防御",
      name: "复合反应装甲",
      chips: ["❤️ 装甲 +2", "🛡️ 开局 +1盾"],
      shortDesc: "加血上限、送开局护盾并延长无敌",
      desc: "最大装甲 +2，每关开局 +1 圣盾，受击无敌延长至 1.15s",
    },
    {
      id: "sil_amphibious",
      tier: "silver",
      icon: "🌊",
      category: "地形",
      name: "两栖气垫底盘",
      chips: ["🌊 自由渡河", "💨 水上 +22%"],
      shortDesc: "无视浅滩阻碍，涉水移速飙升",
      desc: "可直接跨越水域障碍，处于水面时移速 +22%",
    },
    // --- 黄金阶 Gold (6) ---
    {
      id: "gld_dash_mine",
      tier: "gold",
      icon: "💣",
      category: "陷阱",
      name: "冲刺诡雷轨迹",
      chips: ["💣 布雷 ×2", "💥 3.6 爆伤"],
      shortDesc: "冲刺沿途留雷，敌坦靠近即爆",
      desc: "冲刺路径布下 2 枚感应诡雷，近身或 2.8s 后引爆造成 3.6 范围伤害",
    },
    {
      id: "gld_split_wall",
      tier: "gold",
      icon: "✨",
      category: "弹道",
      name: "分裂跳弹",
      chips: ["✨ 撞墙一分三", "±22° 散射"],
      shortDesc: "主炮首次撞墙分裂出 2 枚副弹",
      desc: "主炮首次撞墙反弹时，分裂出 2 枚 ±22° 散射穿甲弹",
    },
    {
      id: "gld_emp_aegis",
      tier: "gold",
      icon: "⚡",
      category: "反制",
      name: "电磁反击护盾",
      chips: ["⚡ 碎盾震波", "🚫 消弹瘫痪 2.2s"],
      shortDesc: "护盾破碎自动释放 EMP 清弹控场",
      desc: "圣盾破碎时自动释放 260px EMP，清空敌弹并瘫痪敌军 2.2s",
    },
    {
      id: "gld_bush_phantom",
      tier: "gold",
      icon: "🌿",
      category: "刺客",
      name: "丛林幽灵伏击",
      chips: ["🔥 射速 +35%", "💥 免费高爆弹"],
      shortDesc: "进出草丛免费连射穿甲高爆弹",
      desc: "草丛内及出草 2s 内射速 +35%，主炮免费升格为穿甲高爆弹",
    },
    {
      id: "gld_vampiric_core",
      tier: "gold",
      icon: "🩸",
      category: "续航",
      name: "纳米汲取核心",
      chips: ["🩸 3杀 +1血", "🛡️ 满血转盾"],
      shortDesc: "杀敌自动回血，满血溢出护盾",
      desc: "每击毁 3 辆敌坦回 1 血（满血叠 1 层盾，击杀 Boss 回 2 血）",
    },
    {
      id: "gld_twin_drones",
      tier: "gold",
      icon: "🛸",
      category: "召唤",
      name: "双子自律僚机",
      chips: ["🛸 黄金僚机", "🔫 自动索敌"],
      shortDesc: "召唤浮游激光机环绕自动开火",
      desc: "召唤黄金浮游激光僚机自动索敌（满级核心组成双子双僚机）",
    },
    // --- 棱彩阶 Prismatic (6) ---
    {
      id: "pri_titan_colossus",
      tier: "prismatic",
      icon: "👑",
      category: "重装",
      name: "泰坦巨像化",
      chips: ["❤️ 装甲 +4", "🚜 碾箱", "💥 冲撞 4.5伤"],
      shortDesc: "巨型化碾碎木箱，冲刺撞飞敌坦",
      desc: "体型 +24%、装甲 +4，平推碾碎木箱，冲刺撞敌造成 4.5 巨额伤害",
    },
    {
      id: "pri_bullet_waltz",
      tier: "prismatic",
      icon: "🎆",
      category: "弹幕",
      name: "弹幕圆舞曲",
      chips: ["🎆 每4发触发", "💠 10发环状磁轨"],
      shortDesc: "每第 4 炮向四周爆发超导弹幕",
      desc: "每第 4 次开火向四周环状齐射 10 枚超导磁轨弹",
    },
    {
      id: "pri_chain_collapse",
      tier: "prismatic",
      icon: "☢️",
      category: "爆破",
      name: "链式湮灭反应",
      chips: ["☢️ 击杀殉爆", "💥 135px 连锁"],
      shortDesc: "击毁敌坦原地大爆炸连环清场",
      desc: "被击毁的敌坦原地 135px 殉爆，造成 4.2 连锁伤害并碎箱",
    },
    {
      id: "pri_phase_blink",
      tier: "prismatic",
      icon: "🌀",
      category: "机动",
      name: "相位跃迁引擎",
      chips: ["🧱 穿墙冲刺", "💥 落地 3.2 震波"],
      shortDesc: "冲刺无视墙体，落地爆发震荡波",
      desc: "冲刺可穿透内墙与障碍物，落地迸发 130px 震波造成 3.2 伤害",
    },
    {
      id: "pri_apocalypse_he",
      tier: "prismatic",
      icon: "🔥",
      category: "火力",
      name: "天启高爆改装",
      chips: ["💥 永久高爆弹", "🔥 伤害 ×1.55"],
      shortDesc: "主炮永久穿箱高爆且爆破扩围",
      desc: "主炮永久发射穿甲高爆弹（伤害 ×1.55），爆炸半径 +32%",
    },
    {
      id: "pri_time_overdrive",
      tier: "prismatic",
      icon: "⏳",
      category: "掌控",
      name: "超导时间裂隙",
      chips: ["🔥 射速 ×2", "💨 移速 +30%", "⚡ 杀敌返CD"],
      shortDesc: "冲刺后双倍射速，杀敌刷新冲刺",
      desc: "冲刺后 2.4s 射速翻倍、移速 +30%，击杀敌坦返还 70% 冲刺冷却",
    },
  ];
  const HEX_AUGMENT_MAP = new Map(HEX_AUGMENTS.map((a) => [a.id, a]));

  // ==================== 存档管理 ====================
  function loadSaveData() {
    const fallback = {
      unlockedStage: 1,
      selectedStage: 1,
      clearedStages: [],
      coins: 0,
      weaponLv: 1,
      hullLv: 1,
      buffLv: 1,
      hexRunIds: [],
      hexRerolls: 3,
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const validHexIds = Array.isArray(parsed.hexRunIds)
        ? parsed.hexRunIds.filter((id, idx, arr) => HEX_AUGMENT_MAP.has(id) && arr.indexOf(id) === idx).slice(0, MAX_HEX_SLOTS)
        : [];
      const rawRerolls = parsed.hexRerolls === undefined ? 3 : Number(parsed.hexRerolls);
      return {
        unlockedStage: Math.max(1, Math.min(20, Number(parsed.unlockedStage) || 1)),
        selectedStage: Math.max(1, Math.min(20, Number(parsed.selectedStage) || Number(parsed.unlockedStage) || 1)),
        clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : [],
        coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
        weaponLv: Math.max(1, Math.min(5, Number(parsed.weaponLv) || 1)),
        hullLv: Math.max(1, Math.min(5, Number(parsed.hullLv) || 1)),
        buffLv: Math.max(1, Math.min(5, Number(parsed.buffLv) || 1)),
        hexRunIds: validHexIds,
        hexRerolls: Number.isFinite(rawRerolls) ? Math.max(0, Math.min(8, Math.floor(rawRerolls))) : 3,
      };
    } catch (_) {
      return fallback;
    }
  }

  let saveData = loadSaveData();

  function hasHex(id) {
    return Array.isArray(saveData.hexRunIds) && saveData.hexRunIds.includes(id);
  }

  function getEffectivePlayerRadius() {
    return TANK_RADIUS * (hasHex("pri_titan_colossus") ? 1.24 : 1.0);
  }

  function getEffectiveDashCdTotal() {
    const base = Math.max(2.2, 3.5 - (saveData.buffLv - 1) * 0.28);
    return base * (hasHex("sil_turbo_dash") ? 0.68 : 1.0);
  }

  function persistSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
    } catch (_) {}
  }

  function getTankRankTitle(wLv, hLv, bLv) {
    const sum = wLv + hLv + bLv;
    if (sum <= 3) return "新锐侦察坦 Mk.I";
    if (sum <= 6) return "复合突击战车 Mk.II";
    if (sum <= 9) return "重装破阵先锋 Mk.III";
    if (sum <= 12) return "超导风暴统帅 Mk.IV";
    return "「苍穹泰坦」终极神盾号 Mk.V";
  }

  // ==================== 几何与增量进化坦克渲染函数 ====================
  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  /**
   * 核心亮点：根据 (weaponLv, hullLv, buffLv) 绘制具有明显部件增量进化的玩家坦克模型
   */
  function drawEvolvedPlayerTank(c, tank, levels, nowSec, showLabel = true) {
    const wLv = levels.weaponLv || 1;
    const hLv = levels.hullLv || 1;
    const bLv = levels.buffLv || 1;

    let trackPhase = nowSec * 15;
    if (showLabel && hooks && hooks.recordTankTread) {
      trackPhase = hooks.recordTankTread("camp_player", tank.x, tank.y, tank.ba || 0, hLv >= 3 ? 11.8 : 10.8, hLv >= 3 ? 5.4 : 4.8);
    }

    c.save();
    c.translate(tank.x, tank.y);
    if (showLabel && hasHex("pri_titan_colossus")) {
      c.scale(1.24, 1.24);
      c.beginPath();
      c.arc(0, 0, 26.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(232, 121, 249, 0.45)";
      c.lineWidth = 2.2;
      c.stroke();
    }

    // 立体接地软阴影
    c.save();
    c.translate(3.5, 4.5);
    c.rotate(tank.ba || 0);
    roundRectPath(c, -18, -15.5, 36, 31, 6);
    c.fillStyle = "rgba(15, 23, 42, 0.27)";
    c.fill();
    c.restore();

    // 速度光圈
    if (tank.speedActive) {
      c.beginPath();
      c.arc(0, 0, 23.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(245, 158, 11, 0.82)";
      c.lineWidth = 2.5;
      c.stroke();
    }

    // ---------- 1. 旋转车体与装甲底盘增量 (`hullLv 1~5` + `buffLv 3+` 四角信标) ----------
    c.save();
    c.rotate(tank.ba || 0);
    c.strokeStyle = "#0F172A";
    c.lineWidth = 1.9;

    // 车头双探照灯微光锥
    if (showLabel) {
      for (const ly of [-6.5, 6.5]) {
        const beam = c.createLinearGradient(15, ly, 38, ly);
        beam.addColorStop(0, "rgba(254, 240, 138, 0.30)");
        beam.addColorStop(1, "rgba(254, 240, 138, 0)");
        c.fillStyle = beam;
        c.beginPath();
        c.moveTo(15, ly - 1.8);
        c.lineTo(38, ly - 6.8);
        c.lineTo(38, ly + 6.8);
        c.lineTo(15, ly + 1.8);
        c.closePath();
        c.fill();
      }
    }

    // Lv.4+ 尾部双联氮气推进器与双层等离子尾焰
    if (hLv >= 4) {
      const moving = Boolean(tank.isMoving);
      const flameLen = moving ? 10 + Math.sin(nowSec * 38) * 3.8 : 4.2 + Math.sin(nowSec * 14) * 1.3;
      const jetY = hLv >= 5 ? [-8.5, 0, 8.5] : [-6.2, 6.2];
      for (const jy of jetY) {
        roundRectPath(c, -20.8, jy - 2.6, 6.8, 5.2, 1.5);
        c.fillStyle = "#334155";
        c.fill();
        c.stroke();

        c.beginPath();
        c.moveTo(-20.8, jy - 2.3);
        c.lineTo(-20.8 - flameLen, jy);
        c.lineTo(-20.8, jy + 2.3);
        c.closePath();
        c.fillStyle = hLv >= 5 ? "#38BDF8" : "#F97316";
        c.fill();

        c.beginPath();
        c.moveTo(-20.8, jy - 1.1);
        c.lineTo(-20.8 - flameLen * 0.58, jy);
        c.lineTo(-20.8, jy + 1.1);
        c.closePath();
        c.fillStyle = "#FFFBEB";
        c.fill();
      }
    }

    // 履带系统（含实时滚动履带齿）
    const shift = ((trackPhase % 5.5) + 5.5) % 5.5;
    if (hLv >= 5) {
      const segs = [
        [-18.5, -16.4, 17, 6.8],
        [1.0, -16.4, 17.5, 6.8],
        [-18.5, 9.6, 17, 6.8],
        [1.0, 9.6, 17.5, 6.8],
      ];
      for (const [sx, sy, sw, sh] of segs) {
        roundRectPath(c, sx, sy, sw, sh, 2.4);
        c.fillStyle = "#1E293B";
        c.fill();
        c.stroke();

        c.save();
        roundRectPath(c, sx + 0.8, sy + 0.7, sw - 1.6, sh - 1.4, 1.6);
        c.clip();
        c.fillStyle = "#475569";
        for (let gx = sx - 5 + shift; gx <= sx + sw; gx += 5.5) {
          c.fillRect(gx, sy + 0.7, 2.2, sh - 1.4);
        }
        c.restore();
      }
      c.fillStyle = "#FACC15";
      c.fillRect(-17, -15.8, 33.5, 1.9);
      c.fillRect(-17, 13.9, 33.5, 1.9);
    } else {
      const trackH = hLv >= 3 ? 6.5 : 5.8;
      const trackW = hLv >= 2 ? 33.5 : 31.5;
      const trackOffsets = hLv >= 3 ? [-15.2, 8.7] : [-14.0, 8.2];
      for (const ty of trackOffsets) {
        roundRectPath(c, -trackW * 0.52, ty, trackW, trackH, 2.4);
        c.fillStyle = "#27272A";
        c.fill();
        c.stroke();

        c.save();
        roundRectPath(c, -trackW * 0.52 + 1, ty + 0.7, trackW - 2, trackH - 1.4, 1.8);
        c.clip();
        c.fillStyle = "#52525B";
        for (let gx = -18 + shift; gx <= 17; gx += 5.5) {
          c.fillRect(gx, ty + 0.7, 2.2, trackH - 1.4);
        }
        c.restore();
      }
    }

    // Lv.3+ 车头钨钢锯齿破障攻城铲 (+X 方向)
    if (hLv >= 3) {
      const bladeGrad = c.createLinearGradient(13, -13, 23, 13);
      if (hLv >= 5) {
        bladeGrad.addColorStop(0, "#FEF08A");
        bladeGrad.addColorStop(0.5, "#FACC15");
        bladeGrad.addColorStop(1, "#CA8A04");
      } else {
        bladeGrad.addColorStop(0, "#F8FAFC");
        bladeGrad.addColorStop(0.5, "#CBD5E1");
        bladeGrad.addColorStop(1, "#64748B");
      }
      c.beginPath();
      c.moveTo(13.5, -13.5);
      c.lineTo(22.8, -10.5);
      c.lineTo(18.8, -5.0);
      c.lineTo(23.8, 0);
      c.lineTo(18.8, 5.0);
      c.lineTo(22.8, 10.5);
      c.lineTo(13.5, 13.5);
      c.closePath();
      c.fillStyle = bladeGrad;
      c.fill();
      c.stroke();

      c.fillStyle = hLv >= 5 ? "#92400E" : "#F59E0B";
      c.fillRect(14.6, -9.5, 3.2, 4.2);
      c.fillRect(14.6, 5.3, 3.2, 4.2);
    }

    // 主车体金属光泽渐变
    const hullGrad = c.createLinearGradient(-15, -12, 16, 12);
    hullGrad.addColorStop(0, "#86EFAC");
    hullGrad.addColorStop(0.48, hLv >= 4 ? "#22C55E" : "#38C61D");
    hullGrad.addColorStop(1, "#15803D");

    if (hLv === 1) {
      roundRectPath(c, -14.4, -9.4, 28.8, 18.8, 4.2);
      c.fillStyle = hullGrad;
      c.fill();
      c.stroke();

      roundRectPath(c, -12.6, -5.4, 4.8, 10.8, 1.2);
      c.fillStyle = "#1E293B";
      c.fill();
    } else if (hLv <= 4) {
      c.beginPath();
      c.moveTo(-15.5, -8.5);
      c.lineTo(-9.5, -11.5);
      c.lineTo(13.0, -10.8);
      c.lineTo(16.2, -6.5);
      c.lineTo(16.2, 6.5);
      c.lineTo(13.0, 10.8);
      c.lineTo(-9.5, 11.5);
      c.lineTo(-15.5, 8.5);
      c.closePath();
      c.fillStyle = hullGrad;
      c.fill();
      c.stroke();

      c.fillStyle = "#14532D";
      c.fillRect(-11, -11.2, 21, 2.8);
      c.fillRect(-11, 8.4, 21, 2.8);

      roundRectPath(c, -13.2, -5.5, 5.0, 11.0, 1.2);
      c.fillStyle = "#1E293B";
      c.fill();
    } else {
      // Lv.5 泰坦重甲车体 + 帝皇金边 + 核聚变炉心
      c.beginPath();
      c.moveTo(-16.5, -9.5);
      c.lineTo(-10.0, -13.0);
      c.lineTo(13.5, -12.2);
      c.lineTo(17.2, -7.2);
      c.lineTo(17.2, 7.2);
      c.lineTo(13.5, 12.2);
      c.lineTo(-10.0, 13.0);
      c.lineTo(-16.5, 9.5);
      c.closePath();
      c.fillStyle = hullGrad;
      c.fill();
      c.stroke();

      c.strokeStyle = "#FACC15";
      c.lineWidth = 1.8;
      c.strokeRect(-12.5, -9.2, 25.0, 18.4);

      c.beginPath();
      c.arc(-10.5, 0, 4.0, 0, Math.PI * 2);
      c.fillStyle = "#38BDF8";
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = "#0F172A";
      c.stroke();
      c.beginPath();
      c.arc(-10.5, 0, 1.8, 0, Math.PI * 2);
      c.fillStyle = "#FFFBEB";
      c.fill();
    }

    // Buff Lv.3+ 车体四角蓝光圣盾发生器信标柱
    if (bLv >= 3) {
      const nodes = [
        [-11.5, -9.2],
        [10.5, -9.2],
        [-11.5, 9.2],
        [10.5, 9.2],
      ];
      for (const [nx, ny] of nodes) {
        c.beginPath();
        c.arc(nx, ny, 2.7, 0, Math.PI * 2);
        c.fillStyle = "#38BDF8";
        c.fill();
        c.lineWidth = 1.2;
        c.strokeStyle = "#0F172A";
        c.stroke();
      }
    }

    c.restore();

    // ---------- 2. 独立旋转炮塔与武器火炮增量 (`weaponLv 1~5` + `buffLv 2,4` 光学/雷达) ----------
    const recoil = tank.recoil || 0;
    c.save();
    c.rotate(tank.ta || 0);

    // 炮塔在车体甲板上的投射阴影
    c.fillStyle = "rgba(15, 23, 42, 0.25)";
    roundRectPath(c, -8.5 - recoil * 0.3, -6.2, 18, 15, 5.5);
    c.fill();

    c.strokeStyle = "#0F172A";
    c.lineWidth = 1.85;

    // Buff Lv.2+ 右侧红点光学激光测距舱
    if (bLv >= 2) {
      roundRectPath(c, -1 - recoil * 0.3, 6.4, 10.8, 4.4, 1.5);
      c.fillStyle = "#334155";
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(8.9 - recoil * 0.3, 8.6, 1.7, 0, Math.PI * 2);
      c.fillStyle = "#FB7185";
      c.fill();
    }

    const steelGrad = c.createLinearGradient(0, -5, 0, 5);
    steelGrad.addColorStop(0, "#94A3B8");
    steelGrad.addColorStop(0.5, "#475569");
    steelGrad.addColorStop(1, "#1E293B");

    // 武器炮管分支 (Lv.1 ~ Lv.5)
    if (wLv === 1) {
      roundRectPath(c, 3 - recoil, -2.7, 19.5, 5.4, 1.5);
      c.fillStyle = steelGrad;
      c.fill();
      c.stroke();
      roundRectPath(c, 20.5 - recoil, -3.6, 3.8, 7.2, 1.1);
      c.fillStyle = "#1E293B";
      c.fill();
      c.stroke();
    } else if (wLv === 2) {
      roundRectPath(c, 3 - recoil, -3.1, 23.5, 6.2, 1.5);
      c.fillStyle = steelGrad;
      c.fill();
      c.stroke();
      c.fillStyle = "#4ADE80";
      c.fillRect(12 - recoil, -2.5, 2.8, 5.0);
      roundRectPath(c, 23.5 - recoil, -4.8, 5.6, 9.6, 1.5);
      c.fillStyle = "#1E293B";
      c.fill();
      c.stroke();
    } else if (wLv === 3) {
      for (const by of [-4.8, 1.0]) {
        roundRectPath(c, 4 - recoil, by, 23.8, 3.8, 1.2);
        c.fillStyle = steelGrad;
        c.fill();
        c.stroke();
        roundRectPath(c, 24.8 - recoil, by - 0.7, 4.2, 5.2, 1.0);
        c.fillStyle = "#1E293B";
        c.fill();
        c.stroke();
      }
    } else if (wLv === 4) {
      for (const py of [-11.0, 6.6]) {
        roundRectPath(c, -3 - recoil * 0.4, py, 13.8, 4.4, 1.4);
        c.fillStyle = "#334155";
        c.fill();
        c.stroke();
        c.fillStyle = "#EF4444";
        c.fillRect(8.6 - recoil * 0.4, py + 0.9, 2.4, 2.6);
      }
      for (const by of [-5.0, 1.0]) {
        roundRectPath(c, 4 - recoil, by, 25.2, 4.0, 1.2);
        c.fillStyle = steelGrad;
        c.fill();
        c.stroke();
        c.fillStyle = "#FACC15";
        c.fillRect(13 - recoil, by + 0.4, 3.2, 3.2);
        roundRectPath(c, 25.6 - recoil, by - 0.8, 4.6, 5.6, 1.1);
        c.fillStyle = "#0F172A";
        c.fill();
        c.stroke();
      }
    } else {
      // Lv.5 「天启」三联超导电磁轨道炮（发光电浆导轨 + 动态电弧）
      for (const py of [-11.4, 7.0]) {
        roundRectPath(c, -2 - recoil * 0.4, py, 16.2, 4.4, 1.5);
        c.fillStyle = "#1E293B";
        c.fill();
        c.stroke();
        c.fillStyle = "#38BDF8";
        c.fillRect(10 - recoil * 0.4, py + 1.0, 3.8, 2.4);
      }
      c.fillStyle = "#38BDF8";
      c.fillRect(6 - recoil, -2.4, 26.8, 4.8);
      c.fillStyle = "#E0F2FE";
      c.fillRect(7 - recoil, -1.0, 25.0, 2.0);

      roundRectPath(c, 5 - recoil, -6.2, 27.8, 3.6, 1.2);
      c.fillStyle = "#E2E8F0";
      c.fill();
      c.stroke();
      roundRectPath(c, 5 - recoil, 2.6, 27.8, 3.6, 1.2);
      c.fillStyle = "#E2E8F0";
      c.fill();
      c.stroke();

      c.fillStyle = "#FACC15";
      c.fillRect(15 - recoil, -6.4, 3.2, 12.8);
      c.fillRect(23 - recoil, -6.4, 3.2, 12.8);
    }

    // 炮塔主体造型（金属高光渐变）
    const tGrad = c.createLinearGradient(-9, -8, 9, 8);
    tGrad.addColorStop(0, "#A7F3D0");
    tGrad.addColorStop(0.52, wLv >= 5 ? "#22C55E" : "#4ADE33");
    tGrad.addColorStop(1, "#166534");

    if (wLv <= 2) {
      roundRectPath(c, -8.0 - recoil * 0.35, -7.0, 16.0, 14.0, 5.0);
      c.fillStyle = tGrad;
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(-2.2 - recoil * 0.35, -1.6, 3.0, 0, Math.PI * 2);
      c.fillStyle = "#14532D";
      c.fill();
      c.stroke();
    } else if (wLv <= 4) {
      c.beginPath();
      c.moveTo(-9.5 - recoil * 0.35, -5.5);
      c.lineTo(-4.5 - recoil * 0.35, -8.5);
      c.lineTo(6.5 - recoil * 0.35, -7.5);
      c.lineTo(9.0 - recoil * 0.35, 0);
      c.lineTo(6.5 - recoil * 0.35, 7.5);
      c.lineTo(-4.5 - recoil * 0.35, 8.5);
      c.lineTo(-9.5 - recoil * 0.35, 5.5);
      c.closePath();
      c.fillStyle = tGrad;
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(2.5 - recoil * 0.35, 0, 2.4, 0, Math.PI * 2);
      c.fillStyle = "#38BDF8";
      c.fill();
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(-10.5 - recoil * 0.35, -6.0);
      c.lineTo(-4.5 - recoil * 0.35, -9.5);
      c.lineTo(7.5 - recoil * 0.35, -8.2);
      c.lineTo(10.5 - recoil * 0.35, 0);
      c.lineTo(7.5 - recoil * 0.35, 8.2);
      c.lineTo(-4.5 - recoil * 0.35, 9.5);
      c.lineTo(-10.5 - recoil * 0.35, 6.0);
      c.closePath();
      c.fillStyle = tGrad;
      c.fill();
      c.stroke();

      c.beginPath();
      c.arc(-1 - recoil * 0.35, 0, 4.0, 0, Math.PI * 2);
      c.fillStyle = "#38BDF8";
      c.fill();
      c.lineWidth = 1.4;
      c.strokeStyle = "#0F172A";
      c.stroke();
      c.beginPath();
      c.arc(-1 - recoil * 0.35, 0, 1.8, 0, Math.PI * 2);
      c.fillStyle = "#FFFBEB";
      c.fill();
    }

    // Buff Lv.4+ 炮塔后部旋转全息雷达盘
    if (bLv >= 4) {
      c.save();
      c.translate(-6.4 - recoil * 0.35, 0);
      c.rotate(nowSec * 4.2);
      roundRectPath(c, -2.0, -5.8, 4.0, 11.6, 1.6);
      c.fillStyle = "#E2E8F0";
      c.fill();
      c.lineWidth = 1.4;
      c.strokeStyle = "#0F172A";
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 1.9, 0, Math.PI * 2);
      c.fillStyle = "#38BDF8";
      c.fill();
      c.restore();
    }

    c.restore();

    // ---------- 3. 能量护盾层与 Buff Lv.5 环绕浮游激光僚机 ----------
    if ((tank.shields || 0) > 0) {
      c.save();
      c.rotate(nowSec * 2.1);
      const sGrad = c.createRadialGradient(0, 0, 12, 0, 0, 25);
      sGrad.addColorStop(0, "rgba(56, 189, 248, 0.03)");
      sGrad.addColorStop(1, tank.shields >= 2 ? "rgba(14, 165, 233, 0.34)" : "rgba(56, 189, 248, 0.24)");
      c.beginPath();
      c.arc(0, 0, 25, 0, Math.PI * 2);
      c.fillStyle = sGrad;
      c.fill();
      c.lineWidth = tank.shields >= 2 ? 2.8 : 2.2;
      c.setLineDash([9, 4]);
      c.strokeStyle = tank.shields >= 2 ? "#0EA5E9" : "#0284C7";
      c.stroke();
      c.restore();
    }

    const droneCount = (bLv >= 5 ? 1 : 0) + (hasHex("gld_twin_drones") ? 1 : 0);
    for (let di = 0; di < droneCount; di++) {
      const baseAng = tank.droneAngle !== undefined ? tank.droneAngle : nowSec * 2.8;
      const droneAng = baseAng + di * Math.PI;
      const dx = Math.cos(droneAng) * 33;
      const dy = Math.sin(droneAng) * 33;
      const isGoldDrone = di === 1 || (bLv < 5 && hasHex("gld_twin_drones"));
      c.save();
      c.translate(dx, dy);
      const aimVal = di === 0 ? tank.droneAim : tank.droneAim2;
      c.rotate(aimVal !== undefined ? aimVal : droneAng + Math.PI * 0.5);

      c.beginPath();
      c.arc(0, 0, 9.5, 0, Math.PI * 2);
      c.fillStyle = isGoldDrone ? "rgba(251, 191, 36, 0.24)" : "rgba(56, 189, 248, 0.22)";
      c.fill();

      c.beginPath();
      c.moveTo(8.5, 0);
      c.lineTo(-5.2, -7.2);
      c.lineTo(-2.5, 0);
      c.lineTo(-5.2, 7.2);
      c.closePath();
      c.fillStyle = isGoldDrone ? "#FBBF24" : "#38BDF8";
      c.fill();
      c.lineWidth = 1.6;
      c.strokeStyle = "#0F172A";
      c.stroke();

      c.beginPath();
      c.arc(1.2, 0, 2.3, 0, Math.PI * 2);
      c.fillStyle = isGoldDrone ? "#E0F2FE" : "#FEF08A";
      c.fill();
      c.restore();
    }

    if (showLabel) {
      const label = "你";
      c.font = '800 13px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      const pw = c.measureText(label).width + 12;
      const ph = 18;
      roundRectPath(c, -pw * 0.5, -27 - ph, pw, ph, 9);
      c.fillStyle = "rgba(15, 23, 42, 0.85)";
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = "#4ADE80";
      c.stroke();
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#FFFBEB";
      c.fillText(label, 0, -27 - ph * 0.5 + 0.5);
    }

    c.restore();
  }

  // ==================== 宽屏迷宫与地形本地生成器 ====================
  function generateLocalMaze() {
    const hWalls = Array.from({ length: GRID_ROWS + 1 }, () => Array(GRID_COLS).fill(true));
    const vWalls = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS + 1).fill(true));
    const visited = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(false));

    function neighbors(r, c) {
      const res = [];
      if (r > 0) res.push([r - 1, c, "U"]);
      if (r < GRID_ROWS - 1) res.push([r + 1, c, "D"]);
      if (c > 0) res.push([r, c - 1, "L"]);
      if (c < GRID_COLS - 1) res.push([r, c + 1, "R"]);
      return res;
    }

    function removeWall(r, c, d) {
      if (d === "U") hWalls[r][c] = false;
      else if (d === "D") hWalls[r + 1][c] = false;
      else if (d === "L") vWalls[r][c] = false;
      else if (d === "R") vWalls[r][c + 1] = false;
    }

    const sr = Math.floor(Math.random() * GRID_ROWS);
    const sc = Math.floor(Math.random() * GRID_COLS);
    const stack = [[sr, sc]];
    visited[sr][sc] = true;

    while (stack.length > 0) {
      const [cr, cc] = stack[stack.length - 1];
      const unvis = neighbors(cr, cc).filter(([nr, nc]) => !visited[nr][nc]);
      if (unvis.length > 0) {
        const [nr, nc, d] = unvis[Math.floor(Math.random() * unvis.length)];
        removeWall(cr, cc, d);
        visited[nr][nc] = true;
        stack.push([nr, nc]);
      } else {
        stack.pop();
      }
    }

    // Boss 关卡适当更开阔以便巨型 Boss 机动冲锋
    const openProb = currentBoss ? 0.62 : 0.48;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const closed = [];
        if (r > 0 && hWalls[r][c]) closed.push("U");
        if (r < GRID_ROWS - 1 && hWalls[r + 1][c]) closed.push("D");
        if (c > 0 && vWalls[r][c]) closed.push("L");
        if (c < GRID_COLS - 1 && vWalls[r][c + 1]) closed.push("R");
        if (closed.length >= 3 && Math.random() < 0.9) {
          removeWall(r, c, closed[Math.floor(Math.random() * closed.length)]);
        }
      }
    }
    for (let r = 1; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (hWalls[r][c] && Math.random() < openProb) hWalls[r][c] = false;
      }
    }
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 1; c < GRID_COLS; c++) {
        if (vWalls[r][c] && Math.random() < openProb) vWalls[r][c] = false;
      }
    }

    const segments = [];
    for (let r = 0; r <= GRID_ROWS; r++) {
      let c = 0;
      while (c < GRID_COLS) {
        if (hWalls[r][c]) {
          const s = c;
          while (c < GRID_COLS && hWalls[r][c]) c++;
          segments.push([s * CELL_SIZE, r * CELL_SIZE, c * CELL_SIZE, r * CELL_SIZE]);
        } else {
          c++;
        }
      }
    }
    for (let c = 0; c <= GRID_COLS; c++) {
      let r = 0;
      while (r < GRID_ROWS) {
        if (vWalls[r][c]) {
          const s = r;
          while (r < GRID_ROWS && vWalls[r][c]) r++;
          segments.push([c * CELL_SIZE, s * CELL_SIZE, c * CELL_SIZE, r * CELL_SIZE]);
        } else {
          r++;
        }
      }
    }
    return { segments, hWalls, vWalls };
  }

  function isLandConnected(waterSet, hWalls, vWalls) {
    const free = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (!waterSet.has(`${c},${r}`)) free.push([r, c]);
      }
    }
    if (free.length === 0) return false;
    const seen = new Set([`${free[0][0]},${free[0][1]}`]);
    const q = [free[0]];
    while (q.length > 0) {
      const [r, c] = q.shift();
      if (r > 0 && !hWalls[r][c] && !waterSet.has(`${c},${r - 1}`) && !seen.has(`${r - 1},${c}`)) {
        seen.add(`${r - 1},${c}`);
        q.push([r - 1, c]);
      }
      if (r < GRID_ROWS - 1 && !hWalls[r + 1][c] && !waterSet.has(`${c},${r + 1}`) && !seen.has(`${r + 1},${c}`)) {
        seen.add(`${r + 1},${c}`);
        q.push([r + 1, c]);
      }
      if (c > 0 && !vWalls[r][c] && !waterSet.has(`${c - 1},${r}`) && !seen.has(`${r},${c - 1}`)) {
        seen.add(`${r},${c - 1}`);
        q.push([r, c - 1]);
      }
      if (c < GRID_COLS - 1 && !vWalls[r][c + 1] && !waterSet.has(`${c + 1},${r}`) && !seen.has(`${r},${c + 1}`)) {
        seen.add(`${r},${c + 1}`);
        q.push([r, c + 1]);
      }
    }
    return seen.size === free.length;
  }

  // ==================== 单人闯关运行时状态 ====================
  let active = false;
  let pausedForArmory = false;
  let pausedForHexDraft = false;
  let pendingHexTiers = [];
  let currentHexDraftTier = "silver";
  let currentHexChoices = [];
  let stageSettled = false;
  let currentStageNum = 1;
  let currentStageDef = CAMPAIGN_STAGES[0];
  let currentBoss = null;

  let walls = [];
  let wallBoxes = [];
  let cellGraph = new Map();
  let waterCells = [];
  let bushCells = [];
  let crates = [];
  let barrels = [];
  let powerups = [];
  let hexMines = [];
  let entitySeq = 1;
  let nextPowerupIn = 6.0;

  let player = null;
  let enemies = [];
  let spawnQueue = [];
  let nextWaveSpawnIn = 1.2;
  let bullets = [];
  let stageCoinsEarned = 0;
  let stageKills = 0;
  let vampiricKillCounter = 0;

  let hoveredUpgradeBranch = null; // 军械库悬停下一阶预览

  // 外部桥接回调（由 game.js 注入音效、粒子、画布与键鼠读取）
  let hooks = null;

  // ==================== 物理与射线辅助 ====================
  function closestPointOnSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-9) return [x1, y1];
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return [x1 + t * dx, y1 + t * dy];
  }

  function resolveCircleAABB(px, py, radius, minX, minY, maxX, maxY) {
    const cx = Math.max(minX, Math.min(maxX, px));
    const cy = Math.max(minY, Math.min(maxY, py));
    const dx = px - cx;
    const dy = py - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq >= radius * radius) return null;
    const dist = Math.sqrt(distSq);
    if (dist > 1e-6) return [cx + (dx / dist) * radius, cy + (dy / dist) * radius];
    const left = px - minX;
    const right = maxX - px;
    const top = py - minY;
    const bottom = maxY - py;
    const m = Math.min(left, right, top, bottom);
    if (m === left) return [minX - radius, py];
    if (m === right) return [maxX + radius, py];
    if (m === top) return [px, minY - radius];
    return [px, maxY + radius];
  }

  function shortestAngleDiff(a, b) {
    return ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  }

  function segIntersects(ax, ay, bx, by, cx, cy, dx, dy) {
    const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) =>
      (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return (
      ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
      ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
    );
  }

  function hasLineOfSight(x1, y1, x2, y2) {
    for (let i = 0; i < walls.length; i++) {
      const [wx1, wy1, wx2, wy2] = walls[i];
      if (segIntersects(x1, y1, x2, y2, wx1, wy1, wx2, wy2)) return false;
    }
    return true;
  }

  function bfsNextCell(startR, startC, goalR, goalC) {
    const startKey = `${startR},${startC}`;
    const goalKey = `${goalR},${goalC}`;
    if (startKey === goalKey) return [startR, startC];
    const q = [[startR, startC]];
    const prev = new Map([[startKey, null]]);
    while (q.length > 0) {
      const [cr, cc] = q.shift();
      const ck = `${cr},${cc}`;
      if (ck === goalKey) break;
      const nbrs = cellGraph.get(ck) || [];
      for (const [nr, nc] of nbrs) {
        const nk = `${nr},${nc}`;
        if (!prev.has(nk)) {
          prev.set(nk, ck);
          q.push([nr, nc]);
        }
      }
    }
    if (!prev.has(goalKey)) return [startR, startC];
    let stepKey = goalKey;
    while (prev.get(stepKey) && prev.get(stepKey) !== startKey) {
      stepKey = prev.get(stepKey);
    }
    const [sr, sc] = stepKey.split(",").map(Number);
    return [sr, sc];
  }

  // ==================== 战场构建与关卡初始化 ====================
  function buildStageBattlefield(stageDef) {
    currentBoss = null;
    const { segments, hWalls, vWalls } = generateLocalMaze();
    walls = segments;
    wallBoxes = walls.map(([x1, y1, x2, y2]) => [
      x1,
      y1,
      x2,
      y2,
      Math.min(x1, x2),
      Math.min(y1, y2),
      Math.max(x1, x2),
      Math.max(y1, y2),
    ]);

    waterCells = [];
    bushCells = [];
    crates = [];
    barrels = [];
    powerups = [];
    bullets = [];
    enemies = [];
    spawnQueue = [];
    entitySeq = 1;

    const midCells = [];
    for (let r = 1; r < GRID_ROWS - 1; r++) {
      for (let c = 4; c < GRID_COLS - 5; c++) {
        midCells.push([c, r]);
      }
    }
    midCells.sort(() => Math.random() - 0.5);

    const waterSet = new Set();
    const targetWater = stageDef.boss ? 4 : 6;
    for (const [c, r] of midCells) {
      if (waterSet.size >= targetWater) break;
      const cand = new Set(waterSet);
      cand.add(`${c},${r}`);
      if (isLandConnected(cand, hWalls, vWalls)) {
        waterSet.add(`${c},${r}`);
        waterCells.push([c, r]);
      }
    }

    cellGraph = new Map();
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const key = `${r},${c}`;
        cellGraph.set(key, []);
        if (waterSet.has(`${c},${r}`)) continue;
        if (r > 0 && !hWalls[r][c] && !waterSet.has(`${c},${r - 1}`)) cellGraph.get(key).push([r - 1, c]);
        if (r < GRID_ROWS - 1 && !hWalls[r + 1][c] && !waterSet.has(`${c},${r + 1}`)) cellGraph.get(key).push([r + 1, c]);
        if (c > 0 && !vWalls[r][c] && !waterSet.has(`${c - 1},${r}`)) cellGraph.get(key).push([r, c - 1]);
        if (c < GRID_COLS - 1 && !vWalls[r][c + 1] && !waterSet.has(`${c + 1},${r}`)) cellGraph.get(key).push([r, c + 1]);
      }
    }

    const occupied = new Set(waterSet);
    // 保护玩家左侧出生点 (1, 4) 与右侧 Boss 出生区域
    for (let r = 3; r <= 6; r++) {
      occupied.add(`1,${r}`);
      occupied.add(`2,${r}`);
      occupied.add(`19,${r}`);
      occupied.add(`20,${r}`);
    }

    // 草丛
    const bushPool = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 2; c < GRID_COLS - 2; c++) {
        if (!occupied.has(`${c},${r}`)) bushPool.push([c, r]);
      }
    }
    bushPool.sort(() => Math.random() - 0.5);
    const bushSet = new Set();
    for (const [bc, br] of bushPool.slice(0, 6)) {
      bushSet.add(`${bc},${br}`);
      if (bc + 1 < GRID_COLS - 2 && !occupied.has(`${bc + 1},${br}`) && Math.random() < 0.55) {
        bushSet.add(`${bc + 1},${br}`);
      }
    }
    bushCells = Array.from(bushSet).map((s) => s.split(",").map(Number));

    // 木箱
    const cratePool = bushPool.filter(
      ([c, r]) => c >= 3 && c < GRID_COLS - 3 && !bushSet.has(`${c},${r}`) && (cellGraph.get(`${r},${c}`) || []).length >= 2
    );
    const crateCount = stageDef.boss ? 8 : 11;
    for (const [c, r] of cratePool.slice(0, crateCount)) {
      occupied.add(`${c},${r}`);
      crates.push({
        id: entitySeq++,
        x: (c + 0.5) * CELL_SIZE,
        y: (r + 0.5) * CELL_SIZE,
        hp: 2,
      });
    }

    // 炸药桶
    const barrelPool = cratePool.filter(([c, r]) => !occupied.has(`${c},${r}`) && r >= 1 && r < GRID_ROWS - 1);
    const barrelCount = stageDef.stage === 16 ? 9 : 6;
    for (const [c, r] of barrelPool.slice(0, barrelCount)) {
      occupied.add(`${c},${r}`);
      barrels.push({
        id: entitySeq++,
        x: (c + 0.5) * CELL_SIZE,
        y: (r + 0.5) * CELL_SIZE,
      });
    }

    for (let i = 0; i < 3; i++) spawnPowerup();
    nextPowerupIn = 6.5;
  }

  function spawnPowerup(x = null, y = null) {
    if (powerups.length >= 5) return;
    if (x === null || y === null) {
      const free = [];
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 2; c < GRID_COLS - 2; c++) {
          if (waterCells.some(([wc, wr]) => wc === c && wr === r)) continue;
          const cx = (c + 0.5) * CELL_SIZE;
          const cy = (r + 0.5) * CELL_SIZE;
          if (crates.some((cr) => Math.hypot(cr.x - cx, cr.y - cy) < 42)) continue;
          if (barrels.some((br) => Math.hypot(br.x - cx, br.y - cy) < 52)) continue;
          free.push([cx, cy]);
        }
      }
      if (free.length === 0) return;
      [x, y] = free[Math.floor(Math.random() * free.length)];
    }
    if (powerups.some((p) => Math.hypot(p.x - x, p.y - y) < 44)) return;
    powerups.push({
      id: entitySeq++,
      x,
      y,
      kind: POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)],
    });
  }

  function pickEnemySpawnPoint() {
    const candidates = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = Math.floor(GRID_COLS * 0.45); c < GRID_COLS; c++) {
        if (waterCells.some(([wc, wr]) => wc === c && wr === r)) continue;
        const cx = (c + 0.5) * CELL_SIZE;
        const cy = (r + 0.5) * CELL_SIZE;
        if (crates.some((cr) => Math.hypot(cr.x - cx, cr.y - cy) < 45)) continue;
        if (barrels.some((br) => Math.hypot(br.x - cx, br.y - cy) < 55)) continue;
        if (player && Math.hypot(player.x - cx, player.y - cy) < 340) continue;
        candidates.push([cx, cy]);
      }
    }
    if (candidates.length === 0) return [ARENA_W - 108, ARENA_H * 0.5];
    candidates.sort((a, b) => {
      const minA = enemies.reduce((m, e) => Math.min(m, Math.hypot(e.x - a[0], e.y - a[1])), 9999);
      const minB = enemies.reduce((m, e) => Math.min(m, Math.hypot(e.x - b[0], e.y - b[1])), 9999);
      return minB - minA;
    });
    return candidates[0];
  }

  function spawnEnemyFromArchetype(kind, stageScale = 1.0, eliteShield = false) {
    const base = ENEMY_ARCHETYPES[kind] || ENEMY_ARCHETYPES.scout;
    const [sx, sy] = pickEnemySpawnPoint();
    const hp = Math.round(base.hp * stageScale * 10) / 10;
    const e = {
      id: `en_${entitySeq++}`,
      isBoss: false,
      kind: base.kind,
      name: base.label,
      x: sx,
      y: sy,
      ba: Math.PI,
      ta: Math.PI,
      radius: base.radius,
      hp,
      maxHp: hp,
      speed: base.speed * Math.min(1.22, 1 + (currentStageNum - 1) * 0.011),
      fireCdRange: base.fireCd,
      bulletSpeed: base.bulletSpeed,
      spread: base.spread || 1,
      laserSight: Boolean(base.laserSight),
      shields: eliteShield && (kind === "juggernaut" || kind === "pyro") ? 1 : 0,
      reward: base.reward,
      palette: base.palette,
      recoil: 0,
      waypoint: null,
      repathIn: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      fireCooldown: 0.9 + Math.random() * 0.6,
    };
    enemies.push(e);
    if (hooks) hooks.spawnShockwave(sx, sy, 34, "#F97316");
    return e;
  }

  function spawnBossUnit(bossCfg) {
    const sx = (GRID_COLS - 2.5) * CELL_SIZE;
    const sy = (GRID_ROWS * 0.5) * CELL_SIZE;
    // 清空 Boss 出生点周围障碍物，防止卡住巨型底盘
    crates = crates.filter((cr) => Math.hypot(cr.x - sx, cr.y - sy) > 130);
    barrels = barrels.filter((br) => Math.hypot(br.x - sx, br.y - sy) > 140);
    waterCells = waterCells.filter(([wc, wr]) => Math.hypot((wc + 0.5) * CELL_SIZE - sx, (wr + 0.5) * CELL_SIZE - sy) > 140);
    // 同时清理 Boss 出生区的内墙段以便巨兽顺畅出击
    walls = walls.filter(([x1, y1, x2, y2]) => {
      const isOuter =
        (x1 === 0 && x2 === 0) ||
        (y1 === 0 && y2 === 0) ||
        (x1 === ARENA_W && x2 === ARENA_W) ||
        (y1 === ARENA_H && y2 === ARENA_H);
      if (isOuter) return true;
      const [cx, cy] = closestPointOnSeg(sx, sy, x1, y1, x2, y2);
      return Math.hypot(cx - sx, cy - sy) > 95;
    });
    wallBoxes = walls.map(([x1, y1, x2, y2]) => [
      x1,
      y1,
      x2,
      y2,
      Math.min(x1, x2),
      Math.min(y1, y2),
      Math.max(x1, x2),
      Math.max(y1, y2),
    ]);

    const boss = {
      id: `boss_${entitySeq++}`,
      isBoss: true,
      bossType: bossCfg.bossType,
      spriteKey: bossCfg.spriteKey,
      name: bossCfg.name,
      x: sx,
      y: sy,
      ba: Math.PI,
      ta: Math.PI,
      radius: bossCfg.radius,
      renderSize: bossCfg.renderSize,
      hp: bossCfg.hp,
      maxHp: bossCfg.hp,
      speed: bossCfg.speed,
      reward: bossCfg.reward,
      recoil: 0,
      enraged: false,
      shields: 0,
      waypoint: null,
      repathIn: 0,
      primaryCd: 1.3,
      specialCd: 4.0,
      summonCd: 9.0,
      // 特殊技能状态（冲锋预警 / 磁轨蓄力狙击 / 护盾持续）
      state: "normal", // "normal" | "charge_windup" | "charging" | "rail_lock"
      stateTimer: 0,
      chargeAngle: Math.PI,
      aegisTimer: 0,
      spiralPhase: 0,
    };
    currentBoss = boss;
    enemies.push(boss);
    return boss;
  }

  function getTargetHexSlotsForStage(stageNum) {
    if (stageNum >= 13) return 6;
    if (stageNum >= 10) return 5;
    if (stageNum >= 7) return 4;
    if (stageNum >= 4) return 3;
    if (stageNum >= 2) return 2;
    return 1;
  }

  function rollSlotTier(slotIdx) {
    const r = Math.random();
    if (slotIdx <= 0) return r < 0.72 ? "silver" : "gold";
    if (slotIdx === 1) return r < 0.45 ? "silver" : r < 0.88 ? "gold" : "prismatic";
    if (slotIdx === 2) return r < 0.68 ? "gold" : "prismatic";
    if (slotIdx === 3) return "prismatic";
    if (slotIdx === 4) return r < 0.55 ? "gold" : "prismatic";
    return "prismatic";
  }

  function computePlayerMaxHp(hTier) {
    return hTier.maxHp + (hasHex("sil_plated_armor") ? 2 : 0) + (hasHex("pri_titan_colossus") ? 4 : 0);
  }

  function computePlayerStartShields(bTier) {
    return bTier.startShields + (hasHex("sil_plated_armor") ? 1 : 0);
  }

  function startStage(stageNum) {
    const clamped = Math.max(1, Math.min(20, Number(stageNum) || 1));
    currentStageNum = clamped;
    saveData.selectedStage = clamped;
    persistSave();

    active = true;
    currentStageDef = CAMPAIGN_STAGES[clamped - 1];
    stageSettled = false;
    pausedForArmory = false;
    pausedForHexDraft = false;
    pendingHexTiers = [];
    currentHexChoices = [];
    hexMines = [];
    hoveredUpgradeBranch = null;
    stageCoinsEarned = 0;
    stageKills = 0;
    vampiricKillCounter = 0;

    const armoryEl = document.getElementById("armoryModal");
    if (armoryEl) armoryEl.classList.add("hidden");
    const hexEl = document.getElementById("hexDraftOverlay");
    if (hexEl) hexEl.classList.add("hidden");
    const warnBanner = document.getElementById("bossWarningBanner");
    if (warnBanner) warnBanner.classList.add("hidden");

    if (hooks && hooks.resetCombatTransientState) {
      hooks.resetCombatTransientState();
    } else if (hooks && hooks.clearBattlefieldDecals) {
      hooks.clearBattlefieldDecals();
    }

    buildStageBattlefield(currentStageDef);

    const wTier = UPGRADE_BRANCHES.weapon.tiers[saveData.weaponLv - 1];
    const hTier = UPGRADE_BRANCHES.hull.tiers[saveData.hullLv - 1];
    const bTier = UPGRADE_BRANCHES.buff.tiers[saveData.buffLv - 1];

    // 确保玩家左侧出生区畅通
    const px = 1.5 * CELL_SIZE;
    const py = 4.5 * CELL_SIZE;
    waterCells = waterCells.filter(([wc, wr]) => Math.hypot((wc + 0.5) * CELL_SIZE - px, (wr + 0.5) * CELL_SIZE - py) > 125);
    crates = crates.filter((cr) => Math.hypot(cr.x - px, cr.y - py) > 95);
    barrels = barrels.filter((br) => Math.hypot(br.x - px, br.y - py) > 105);

    const totalMaxHp = computePlayerMaxHp(hTier);
    const initShields = computePlayerStartShields(bTier);

    player = {
      x: px,
      y: py,
      radius: getEffectivePlayerRadius(),
      ba: 0,
      ta: 0,
      hp: totalMaxHp,
      maxHp: totalMaxHp,
      shields: initShields,
      maxAutoShields: initShields,
      shieldRegenTimer: bTier.shieldRegenSec,
      speedUntil: 0,
      laserUntil: 0,
      overdriveUntil: 0,
      bushPhantomUntil: 0,
      spreadShots: 0,
      heShots: 0,
      shotCounter: 0,
      dashUntil: 0,
      dashCdUntil: 0,
      dashDirX: 1,
      dashDirY: 0,
      wasDashing: false,
      wasPhaseDashing: false,
      dashMineMidDropped: false,
      lastFireAt: -999,
      invulnUntil: 0,
      recoil: 0,
      isMoving: false,
      droneAngle: 0,
      droneAim: 0,
      droneAim2: Math.PI,
      droneFireCd: 1.0,
      droneFireCd2: 0.65,
      ramHitMap: new Map(),
      wTier,
      hTier,
      bTier,
    };

    const stageHpScale = 1 + (clamped - 1) * 0.065;
    if (currentStageDef.boss) {
      spawnBossUnit(currentStageDef.boss);
      showBossWarningBanner(currentStageDef.boss.name);
    }

    spawnQueue = [...(currentStageDef.enemies || [])];
    const initialCap = currentStageDef.boss ? 2 : 4;
    for (let i = 0; i < initialCap && spawnQueue.length > 0; i++) {
      const nextKind = spawnQueue.shift();
      spawnEnemyFromArchetype(nextKind, stageHpScale, Boolean(currentStageDef.eliteShields));
    }
    nextWaveSpawnIn = 2.0;

    hideCampaignSettlement();
    updateCampaignTopHud();
    updateBossHud();
    renderCampaignBottomHud();

    // 检查本关里程碑是否解锁新的海克斯槽位（含跳关连续补选，死亡重玩本关不会重复刷牌）
    queueMissingHexDraftsForStage(clamped);
  }

  // ==================== 碰撞处理 ====================
  function resolveUnitObstacles(unit, canRamCrates = false, ramFullCrates = false, ignoreWater = false) {
    const rad = unit.radius || TANK_RADIUS;

    if (!ignoreWater) {
      for (let i = 0; i < waterCells.length; i++) {
        const [wc, wr] = waterCells[i];
        const wx = wc * CELL_SIZE;
        const wy = wr * CELL_SIZE;
        const pushed = resolveCircleAABB(unit.x, unit.y, rad, wx, wy, wx + CELL_SIZE, wy + CELL_SIZE);
        if (pushed) {
          unit.x = pushed[0];
          unit.y = pushed[1];
        }
      }
    }

    for (let i = crates.length - 1; i >= 0; i--) {
      const cr = crates[i];
      const pushed = resolveCircleAABB(
        unit.x,
        unit.y,
        rad,
        cr.x - CRATE_HALF,
        cr.y - CRATE_HALF,
        cr.x + CRATE_HALF,
        cr.y + CRATE_HALF
      );
      if (pushed) {
        if (unit.isBoss || (canRamCrates && (ramFullCrates || cr.hp <= 1))) {
          crates.splice(i, 1);
          if (hooks) {
            hooks.spawnCrateBreak(cr.x, cr.y);
            hooks.playBounceSound();
          }
          if (Math.random() < 0.35) spawnPowerup(cr.x, cr.y);
          continue;
        }
        unit.x = pushed[0];
        unit.y = pushed[1];
      }
    }

    const minBarD = rad + BARREL_RADIUS;
    for (let i = 0; i < barrels.length; i++) {
      const bar = barrels[i];
      const dx = unit.x - bar.x;
      const dy = unit.y - bar.y;
      const d = Math.hypot(dx, dy);
      if (d < minBarD) {
        if (d < 1e-5) unit.x += minBarD;
        else {
          unit.x += (dx / d) * (minBarD - d);
          unit.y += (dy / d) * (minBarD - d);
        }
      }
    }

    const minR = rad + WALL_THICKNESS;
    for (let i = 0; i < wallBoxes.length; i++) {
      const [wx1, wy1, wx2, wy2, minx, miny, maxx, maxy] = wallBoxes[i];
      if (
        unit.x < minx - minR ||
        unit.x > maxx + minR ||
        unit.y < miny - minR ||
        unit.y > maxy + minR
      ) {
        continue;
      }
      const [cx, cy] = closestPointOnSeg(unit.x, unit.y, wx1, wy1, wx2, wy2);
      const dx = unit.x - cx;
      const dy = unit.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < minR) {
        if (dist < 1e-6) unit.x += minR;
        else {
          unit.x += (dx / dist) * (minR - dist);
          unit.y += (dy / dist) * (minR - dist);
        }
      }
    }

    unit.x = Math.max(rad + 4, Math.min(ARENA_W - rad - 4, unit.x));
    unit.y = Math.max(rad + 4, Math.min(ARENA_H - rad - 4, unit.y));
  }

  // ==================== 开火与弹幕生成 ====================
  function fireBullet(ownerType, x, y, angle, speed, dmg, maxBounces, style = "normal", radius = BULLET_RADIUS, canSplit = false) {
    bullets.push({
      id: entitySeq++,
      ownerType, // "player" | "enemy"
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg,
      radius,
      bounces: 0,
      maxBounces,
      hasSplit: !canSplit,
      age: 0,
      maxAge: 6.2,
      style, // "normal" | "rail" | "drone" | "he" | "boss_heavy" | "venom" | "boss_rail"
    });
  }

  function tryPlayerFire(nowSec) {
    if (!player || player.hp <= 0 || stageSettled) return;
    const wTier = UPGRADE_BRANCHES.weapon.tiers[saveData.weaponLv - 1];
    let cd = wTier.cooldown;
    if (hasHex("sil_overclock")) cd *= 0.78;
    if (hasHex("gld_bush_phantom") && nowSec < player.bushPhantomUntil) cd *= 0.65;
    if (hasHex("pri_time_overdrive") && nowSec < player.overdriveUntil) cd *= 0.5;
    if (nowSec - player.lastFireAt < cd) return;

    player.lastFireAt = nowSec;
    player.shotCounter = (player.shotCounter || 0) + 1;
    const permApocalypseHe = hasHex("pri_apocalypse_he");
    const freeBushHe = hasHex("gld_bush_phantom") && nowSec < player.bushPhantomUntil;
    const consumeStoredHe = !permApocalypseHe && !freeBushHe && player.heShots > 0;
    if (consumeStoredHe) player.heShots--;
    const useHe = permApocalypseHe || freeBushHe || consumeStoredHe;
    player.recoil = useHe ? 6.4 : 5.0;

    const baseAng = player.ta;
    const spd = BASE_BULLET_SPEED * wTier.bulletSpeedMult * (useHe ? 1.28 : 1.0);
    const heDmgMult = permApocalypseHe ? 1.55 : useHe ? 1.85 : 1.0;
    const shotDmg = wTier.dmg * heDmgMult;
    const bounces = 6 + wTier.extraBounce + (hasHex("sil_ricochet") ? 4 : 0);
    const wLv = saveData.weaponLv;
    const style = useHe ? "he" : wLv >= 5 ? "rail" : "normal";
    const bRad = useHe ? 5.2 : 4.2;
    const muzzleDist = (player.radius || TANK_RADIUS) + 10.0;
    const allowWallSplit = hasHex("gld_split_wall");

    if (wLv <= 2) {
      const angles = player.spreadShots > 0 ? [baseAng, baseAng - 0.19, baseAng + 0.19] : [baseAng];
      if (player.spreadShots > 0) player.spreadShots--;
      for (const ang of angles) {
        fireBullet("player", player.x + Math.cos(ang) * muzzleDist, player.y + Math.sin(ang) * muzzleDist, ang, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      }
    } else if (wLv === 3) {
      // 双联并列双弹道
      const perpX = -Math.sin(baseAng) * 4.2;
      const perpY = Math.cos(baseAng) * 4.2;
      const bx = player.x + Math.cos(baseAng) * muzzleDist;
      const by = player.y + Math.sin(baseAng) * muzzleDist;
      fireBullet("player", bx + perpX, by + perpY, baseAng, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      fireBullet("player", bx - perpX, by - perpY, baseAng, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      if (player.spreadShots > 0) {
        player.spreadShots--;
        fireBullet("player", bx, by, baseAng - 0.22, spd, shotDmg, bounces, style, bRad, allowWallSplit);
        fireBullet("player", bx, by, baseAng + 0.22, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      }
    } else if (wLv === 4) {
      // 双联主弹 + 交替斜向高爆副弹
      const perpX = -Math.sin(baseAng) * 4.5;
      const perpY = Math.cos(baseAng) * 4.5;
      const bx = player.x + Math.cos(baseAng) * muzzleDist;
      const by = player.y + Math.sin(baseAng) * muzzleDist;
      fireBullet("player", bx + perpX, by + perpY, baseAng, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      fireBullet("player", bx - perpX, by - perpY, baseAng, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      const sideSign = (entitySeq % 2 === 0 ? 1 : -1) * 0.13;
      fireBullet("player", bx, by, baseAng + sideSign, spd * 0.96, shotDmg, bounces, style, bRad, allowWallSplit);
      if (player.spreadShots > 0) {
        player.spreadShots--;
        fireBullet("player", bx, by, baseAng - 0.24, spd, shotDmg, bounces, style, bRad, allowWallSplit);
        fireBullet("player", bx, by, baseAng + 0.24, spd, shotDmg, bounces, style, bRad, allowWallSplit);
      }
    } else {
      // Lv.5 天启三联超导轨道弹幕
      const bx = player.x + Math.cos(baseAng) * (muzzleDist + 4);
      const by = player.y + Math.sin(baseAng) * (muzzleDist + 4);
      const topStyle = useHe ? "he" : "rail";
      fireBullet("player", bx, by, baseAng, spd, shotDmg, bounces, topStyle, useHe ? 5.4 : 5.0, allowWallSplit);
      fireBullet("player", bx, by, baseAng - 0.09, spd * 0.97, shotDmg * 0.95, bounces, topStyle, useHe ? 5.0 : 4.5, allowWallSplit);
      fireBullet("player", bx, by, baseAng + 0.09, spd * 0.97, shotDmg * 0.95, bounces, topStyle, useHe ? 5.0 : 4.5, allowWallSplit);
      if (player.spreadShots > 0) {
        player.spreadShots--;
        fireBullet("player", bx, by, baseAng - 0.24, spd, shotDmg, bounces, topStyle, 4.5, allowWallSplit);
        fireBullet("player", bx, by, baseAng + 0.24, spd, shotDmg, bounces, topStyle, 4.5, allowWallSplit);
      }
    }

    // 棱彩海克斯：弹幕圆舞曲（每第 4 次开火环状齐射 10 枚超导磁轨弹幕）
    if (hasHex("pri_bullet_waltz") && player.shotCounter % 4 === 0) {
      const ringCount = 10;
      const rDist = (player.radius || TANK_RADIUS) + 8;
      for (let ri = 0; ri < ringCount; ri++) {
        const rAng = baseAng + (Math.PI * 2 * ri) / ringCount;
        fireBullet("player", player.x + Math.cos(rAng) * rDist, player.y + Math.sin(rAng) * rDist, rAng, spd * 1.06, shotDmg * 0.82, Math.max(4, bounces - 2), "rail", 4.4, false);
      }
      if (hooks) hooks.spawnShockwave(player.x, player.y, 58, "#E879F9");
    }

    if (consumeStoredHe) renderCampaignBottomHud();

    if (hooks) {
      hooks.spawnMuzzleFlash(
        player.x + Math.cos(baseAng) * muzzleDist,
        player.y + Math.sin(baseAng) * muzzleDist,
        baseAng
      );
      hooks.playFireSound();
    }
  }

  // ==================== 敌军与威慑 Boss 多阶段 AI ====================
  function stepBossAI(boss, dt, nowSec) {
    const hpRatio = boss.hp / boss.maxHp;
    if (!boss.enraged && hpRatio <= 0.5) {
      boss.enraged = true;
      if (hooks) {
        hooks.spawnShockwave(boss.x, boss.y, 95, "#EF4444");
        hooks.playExplosionSound(true);
        hooks.showToast(`⚠️ ${boss.name} 进入狂暴二阶段！`);
      }
    }

    if (boss.aegisTimer > 0) {
      boss.aegisTimer = Math.max(0, boss.aegisTimer - dt);
    }
    if (boss.empTimer && boss.empTimer > 0) {
      boss.empTimer = Math.max(0, boss.empTimer - dt);
      dt *= 0.42;
    }

    const dxToP = player.x - boss.x;
    const dyToP = player.y - boss.y;
    const distToP = Math.hypot(dxToP, dyToP);
    const angleToP = Math.atan2(dyToP, dxToP);
    const canSeeP = hasLineOfSight(boss.x, boss.y, player.x, player.y);

    // 1. 处理特殊状态（冲锋预警 / 暴怒冲锋 / 磁轨锁定狙击）
    if (boss.state === "charge_windup") {
      boss.stateTimer -= dt;
      boss.ba = shortestAngleDiff(boss.ba, boss.chargeAngle) * 0.25 + boss.ba;
      boss.ta = boss.chargeAngle;
      if (boss.stateTimer <= 0) {
        boss.state = "charging";
        boss.stateTimer = 0.85;
        if (hooks) hooks.playExplosionSound(false);
      }
      return;
    }

    if (boss.state === "charging") {
      boss.stateTimer -= dt;
      const chargeSpd = boss.speed * (boss.enraged ? 3.05 : 2.65);
      boss.x += Math.cos(boss.chargeAngle) * chargeSpd * dt;
      boss.y += Math.sin(boss.chargeAngle) * chargeSpd * dt;
      boss.ba = boss.chargeAngle;
      boss.ta = angleToP;
      resolveUnitObstacles(boss, true, true);

      if (boss.stateTimer <= 0) {
        boss.state = "normal";
        // 冲锋结束震荡弹幕
        if (boss.enraged || boss.bossType === "crusher_mk2" || boss.bossType === "emperor") {
          const count = boss.bossType === "emperor" ? 12 : 8;
          for (let i = 0; i < count; i++) {
            const ang = (Math.PI * 2 * i) / count;
            fireBullet("enemy", boss.x + Math.cos(ang) * (boss.radius + 6), boss.y + Math.sin(ang) * (boss.radius + 6), ang, 285, 1, 3, "boss_heavy", 5.4);
          }
          if (hooks) hooks.spawnShockwave(boss.x, boss.y, 72, "#F97316");
        }
      }
      return;
    }

    if (boss.state === "rail_lock") {
      boss.stateTimer -= dt;
      const turnRate = 3.2 * dt;
      const diff = shortestAngleDiff(boss.ta, angleToP);
      boss.ta += Math.sign(diff) * Math.min(Math.abs(diff), turnRate);
      if (boss.stateTimer <= 0) {
        boss.state = "normal";
        const mDist = boss.radius + 14;
        const shots = boss.bossType === "railgun_mk2" || boss.bossType === "emperor" ? [-0.09, 0, 0.09] : [0];
        for (const off of shots) {
          const ang = boss.ta + off;
          fireBullet("enemy", boss.x + Math.cos(ang) * mDist, boss.y + Math.sin(ang) * mDist, ang, 510, 1, 5, "boss_rail", 5.8);
        }
        boss.recoil = 8.0;
        if (hooks) {
          hooks.spawnMuzzleFlash(boss.x + Math.cos(boss.ta) * mDist, boss.y + Math.sin(boss.ta) * mDist, boss.ta);
          hooks.playExplosionSound(false);
        }
      }
      return;
    }

    // 2. 常规寻路移动与炮塔瞄准
    boss.repathIn -= dt;
    if (!boss.waypoint || boss.repathIn <= 0) {
      const br = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(boss.y / CELL_SIZE)));
      const bc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(boss.x / CELL_SIZE)));
      const pr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(player.y / CELL_SIZE)));
      const pc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(player.x / CELL_SIZE)));
      const [nr, nc] = bfsNextCell(br, bc, pr, pc);
      boss.waypoint = [(nc + 0.5) * CELL_SIZE, (nr + 0.5) * CELL_SIZE];
      boss.repathIn = 0.4;
    }

    let moveAng = angleToP;
    if (canSeeP && distToP < 250) {
      moveAng = angleToP + Math.sin(nowSec * 1.4) * 1.25;
    } else if (boss.waypoint) {
      moveAng = Math.atan2(boss.waypoint[1] - boss.y, boss.waypoint[0] - boss.x);
    }

    const curSpd = boss.speed * (boss.enraged ? 1.18 : 1.0);
    boss.x += Math.cos(moveAng) * curSpd * dt;
    boss.y += Math.sin(moveAng) * curSpd * dt;
    resolveUnitObstacles(boss, true, true);

    const bDiff = shortestAngleDiff(boss.ba, moveAng);
    boss.ba += Math.sign(bDiff) * Math.min(Math.abs(bDiff), 5.5 * dt);

    const tDiff = shortestAngleDiff(boss.ta, angleToP);
    boss.ta += Math.sign(tDiff) * Math.min(Math.abs(tDiff), 5.8 * dt);

    // 3. 主武器开火
    boss.primaryCd -= dt * (boss.enraged ? 1.28 : 1.0);
    if (boss.primaryCd <= 0 && (canSeeP || distToP < 480)) {
      const mDist = boss.radius + 12;
      if (boss.spriteKey === "crusher") {
        const perpX = -Math.sin(boss.ta) * 9;
        const perpY = Math.cos(boss.ta) * 9;
        const bx = boss.x + Math.cos(boss.ta) * mDist;
        const by = boss.y + Math.sin(boss.ta) * mDist;
        fireBullet("enemy", bx + perpX, by + perpY, boss.ta, 330, 1, 4, "boss_heavy", 5.8);
        fireBullet("enemy", bx - perpX, by - perpY, boss.ta, 330, 1, 4, "boss_heavy", 5.8);
        boss.primaryCd = 1.35;
      } else if (boss.spriteKey === "arachnid") {
        const fan = boss.bossType === "arachnid_mk2" ? [-0.28, -0.14, 0, 0.14, 0.28] : [-0.18, 0, 0.18];
        for (const off of fan) {
          const ang = boss.ta + off;
          fireBullet("enemy", boss.x + Math.cos(ang) * mDist, boss.y + Math.sin(ang) * mDist, ang, 335, 1, 4, "venom", 5.0);
        }
        boss.primaryCd = 1.15;
      } else if (boss.spriteKey === "railgun") {
        for (const off of [-0.12, 0.12]) {
          const ang = boss.ta + off;
          fireBullet("enemy", boss.x + Math.cos(ang) * mDist, boss.y + Math.sin(ang) * mDist, ang, 375, 1, 5, "boss_rail", 4.8);
        }
        boss.primaryCd = 1.25;
      } else {
        // 末日帝皇四联齐射
        const offsets = [-0.22, -0.07, 0.07, 0.22];
        for (const off of offsets) {
          const ang = boss.ta + off;
          fireBullet("enemy", boss.x + Math.cos(ang) * mDist, boss.y + Math.sin(ang) * mDist, ang, 350, 1, 4, "boss_heavy", 5.6);
        }
        boss.primaryCd = 1.2;
      }
      boss.recoil = 6.0;
      if (hooks) hooks.playFireSound();
    }

    // 4. 首领专属威慑大招
    boss.specialCd -= dt * (boss.enraged ? 1.25 : 1.0);
    if (boss.specialCd <= 0) {
      if (boss.spriteKey === "crusher") {
        boss.state = "charge_windup";
        boss.stateTimer = 0.72;
        boss.chargeAngle = angleToP;
        boss.specialCd = 5.6;
      } else if (boss.spriteKey === "arachnid") {
        const count = boss.bossType === "arachnid_mk2" ? 12 : 9;
        boss.spiralPhase += 0.35;
        for (let i = 0; i < count; i++) {
          const ang = boss.spiralPhase + (Math.PI * 2 * i) / count;
          fireBullet("enemy", boss.x + Math.cos(ang) * (boss.radius + 8), boss.y + Math.sin(ang) * (boss.radius + 8), ang, 275, 1, 3, "venom", 5.2);
        }
        if (hooks) hooks.spawnShockwave(boss.x, boss.y, 75, "#10B981");
        boss.specialCd = 4.6;
      } else if (boss.spriteKey === "railgun") {
        boss.state = "rail_lock";
        boss.stateTimer = 0.95;
        boss.aegisTimer = 2.6;
        boss.specialCd = 6.0;
      } else {
        // 末日帝皇：交替释放 冲锋 / 磁轨狙击 / 太阳新星环
        const roll = entitySeq % 3;
        if (roll === 0) {
          boss.state = "charge_windup";
          boss.stateTimer = 0.68;
          boss.chargeAngle = angleToP;
        } else if (roll === 1) {
          boss.state = "rail_lock";
          boss.stateTimer = 0.88;
        } else {
          for (let i = 0; i < 14; i++) {
            const ang = (Math.PI * 2 * i) / 14;
            fireBullet("enemy", boss.x + Math.cos(ang) * (boss.radius + 8), boss.y + Math.sin(ang) * (boss.radius + 8), ang, 295, 1, 3, "boss_heavy", 5.5);
          }
          if (hooks) hooks.spawnShockwave(boss.x, boss.y, 92, "#FACC15");
        }
        boss.specialCd = 4.8;
      }
    }

    // 5. 高阶首领召唤机械护卫（深渊母蛛 & 末日帝皇）
    if ((boss.bossType === "arachnid_mk2" || (boss.bossType === "emperor" && hpRatio < 0.65)) && enemies.length < 4) {
      boss.summonCd -= dt;
      if (boss.summonCd <= 0) {
        spawnEnemyFromArchetype(boss.bossType === "emperor" ? "striker" : "scout", 1.15, false);
        boss.summonCd = 11.5;
      }
    }
  }

  function stepRegularEnemyAI(e, dt) {
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const dist = Math.hypot(dx, dy);
    const angleToP = Math.atan2(dy, dx);
    const canSee = hasLineOfSight(e.x, e.y, player.x, player.y);

    // 躲避来袭玩家炮弹
    let dodgeX = 0;
    let dodgeY = 0;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (b.ownerType !== "player") continue;
      const bdx = e.x - b.x;
      const bdy = e.y - b.y;
      const bd = Math.hypot(bdx, bdy);
      if (bd < 135 && bdx * b.vx + bdy * b.vy > 0) {
        let px = -b.vy;
        let py = b.vx;
        if (px * bdx + py * bdy < 0) {
          px = -px;
          py = -py;
        }
        const n = Math.hypot(px, py) || 1;
        dodgeX += (px / n) * (145 - bd);
        dodgeY += (py / n) * (145 - bd);
      }
    }

    let mx = 0;
    let my = 0;
    if (Math.hypot(dodgeX, dodgeY) > 25) {
      const dn = Math.hypot(dodgeX, dodgeY);
      mx = dodgeX / dn;
      my = dodgeY / dn;
    } else if (canSee && dist < 240) {
      e.repathIn -= dt;
      if (e.repathIn <= 0) {
        e.strafeDir = Math.random() < 0.5 ? -1 : 1;
        e.repathIn = 0.8 + Math.random() * 0.7;
      }
      const strafeAng = angleToP + e.strafeDir * (Math.PI / 2.1);
      mx = Math.cos(strafeAng);
      my = Math.sin(strafeAng);
    } else {
      e.repathIn -= dt;
      if (!e.waypoint || e.repathIn <= 0) {
        const er = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(e.y / CELL_SIZE)));
        const ec = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(e.x / CELL_SIZE)));
        const pr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(player.y / CELL_SIZE)));
        const pc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(player.x / CELL_SIZE)));
        const [nr, nc] = bfsNextCell(er, ec, pr, pc);
        e.waypoint = [(nc + 0.5) * CELL_SIZE, (nr + 0.5) * CELL_SIZE];
        e.repathIn = 0.38;
      }
      const wdx = e.waypoint[0] - e.x;
      const wdy = e.waypoint[1] - e.y;
      const wd = Math.hypot(wdx, wdy) || 1;
      mx = wdx / wd;
      my = wdy / wd;
    }

    const isEmpStunned = e.empTimer && e.empTimer > 0;
    if (isEmpStunned) {
      e.empTimer = Math.max(0, e.empTimer - dt);
    }
    const empSpdMult = isEmpStunned ? 0.22 : 1.0;

    e.x += mx * e.speed * empSpdMult * dt;
    e.y += my * e.speed * empSpdMult * dt;
    resolveUnitObstacles(e, false, false);

    if (Math.hypot(mx, my) > 0.05) {
      const targetBa = Math.atan2(my, mx);
      const bDiff = shortestAngleDiff(e.ba, targetBa);
      e.ba += Math.sign(bDiff) * Math.min(Math.abs(bDiff), 8.5 * empSpdMult * dt);
    }

    const tDiff = shortestAngleDiff(e.ta, angleToP);
    e.ta += Math.sign(tDiff) * Math.min(Math.abs(tDiff), 6.8 * empSpdMult * dt);

    if (!isEmpStunned) {
      e.fireCooldown -= dt;
    }
    if (!isEmpStunned && canSee && Math.abs(tDiff) < 0.24 && e.fireCooldown <= 0) {
      const mDist = e.radius + 9;
      if (hasLineOfSight(e.x, e.y, e.x + Math.cos(e.ta) * 44, e.y + Math.sin(e.ta) * 44)) {
        if (e.spread === 3) {
          for (const off of [-0.19, 0, 0.19]) {
            const ang = e.ta + off;
            fireBullet("enemy", e.x + Math.cos(ang) * mDist, e.y + Math.sin(ang) * mDist, ang, e.bulletSpeed, 1, 5, "normal");
          }
        } else {
          fireBullet("enemy", e.x + Math.cos(e.ta) * mDist, e.y + Math.sin(e.ta) * mDist, e.ta, e.bulletSpeed, 1, 5, e.laserSight ? "boss_rail" : "normal");
        }
        e.recoil = 4.5;
        if (hooks) hooks.playFireSound();
        const [cdMin, cdMax] = e.fireCdRange;
        e.fireCooldown = cdMin + Math.random() * (cdMax - cdMin);
      }
    }
  }

  // ==================== 伤害、油桶爆炸与胜负判定 ====================
  function damagePlayer(nowSec, amount = 1) {
    if (!player || player.hp <= 0 || nowSec < player.invulnUntil) return;
    const invulnHitSec = hasHex("sil_plated_armor") ? 1.15 : 0.75;
    if (player.shields > 0) {
      player.shields--;
      player.invulnUntil = nowSec + (hasHex("sil_plated_armor") ? 0.85 : 0.55);
      const bTier = UPGRADE_BRANCHES.buff.tiers[saveData.buffLv - 1];
      if (bTier.shieldRegenSec > 0) {
        player.shieldRegenTimer = bTier.shieldRegenSec;
      }
      if (hooks) {
        hooks.spawnShieldBreak(player.x, player.y);
        hooks.playBounceSound();
      }
      // 黄金海克斯：电磁反击护盾
      if (hasHex("gld_emp_aegis")) {
        const aegisRad = 260;
        for (let bi = bullets.length - 1; bi >= 0; bi--) {
          if (bullets[bi].ownerType === "enemy" && Math.hypot(bullets[bi].x - player.x, bullets[bi].y - player.y) <= aegisRad) {
            bullets.splice(bi, 1);
          }
        }
        for (const en of [...enemies]) {
          if (Math.hypot(en.x - player.x, en.y - player.y) <= aegisRad) {
            en.shields = 0;
            if (en.aegisTimer) en.aegisTimer = 0;
            en.empTimer = 2.2;
            damageEnemy(en, 1.0);
          }
        }
        if (hooks) {
          if (hooks.spawnEmpBlast) hooks.spawnEmpBlast(player.x, player.y, aegisRad);
          if (hooks.playEmpSound) hooks.playEmpSound();
        }
      }
      renderCampaignBottomHud();
      return;
    }

    player.hp = Math.max(0, player.hp - amount);
    player.invulnUntil = nowSec + invulnHitSec;
    if (hooks) {
      hooks.spawnShockwave(player.x, player.y, 42, "#EF4444");
      hooks.playExplosionSound(false);
    }
    renderCampaignBottomHud();

    if (player.hp <= 0) {
      if (hooks) hooks.spawnTankExplosion(player.x, player.y, "green");
      finishCampaignStage(false);
    }
  }

  function damageEnemy(enemy, dmg) {
    if (enemy.hp <= 0) return;
    if (enemy.aegisTimer && enemy.aegisTimer > 0) {
      if (hooks) {
        hooks.spawnShieldBreak(enemy.x, enemy.y);
        hooks.playBounceSound();
      }
      return;
    }
    if (enemy.shields > 0) {
      enemy.shields--;
      if (hooks) {
        hooks.spawnShieldBreak(enemy.x, enemy.y);
        hooks.playBounceSound();
      }
      return;
    }

    enemy.hp -= dmg;
    if (enemy.isBoss) {
      updateBossHud();
    }

    if (enemy.hp <= 0) {
      const deadX = enemy.x;
      const deadY = enemy.y;
      const wasBoss = Boolean(enemy.isBoss);
      const idx = enemies.indexOf(enemy);
      if (idx !== -1) enemies.splice(idx, 1);
      if (wasBoss) {
        currentBoss = null;
        updateBossHud();
      }

      stageKills++;
      const earned = enemy.reward || 20;
      stageCoinsEarned += earned;
      saveData.coins += earned;
      persistSave();
      updateCampaignTopHud();

      if (hooks) {
        if (wasBoss) {
          hooks.spawnBarrelExplosion(deadX, deadY, 135);
          hooks.playExplosionSound(true);
        } else {
          hooks.spawnTankExplosion(deadX, deadY, "orange");
          hooks.playExplosionSound(false);
        }
      }

      // 黄金海克斯：纳米汲取核心（每击杀 3 辆敌坦回复 1 血或满血叠 1 层护盾，Boss 直接回 2 血）
      if (player && player.hp > 0 && hasHex("gld_vampiric_core")) {
        if (wasBoss) {
          player.hp = Math.min(player.maxHp, player.hp + 2);
        } else {
          vampiricKillCounter++;
          if (vampiricKillCounter >= 3) {
            vampiricKillCounter = 0;
            if (player.hp < player.maxHp) {
              player.hp = Math.min(player.maxHp, player.hp + 1);
            } else {
              player.shields = Math.min(4, player.shields + 1);
            }
            if (hooks) hooks.spawnPickupBurst(player.x, player.y, "shield");
          }
        }
      }

      // 棱彩海克斯：超导时间裂隙（击杀返还 70% 冲刺冷却）
      if (player && player.hp > 0 && hasHex("pri_time_overdrive")) {
        const nowS = performance.now() / 1000;
        if (player.dashCdUntil > nowS) {
          player.dashCdUntil = Math.max(nowS, player.dashCdUntil - getEffectiveDashCdTotal() * 0.7);
        }
      }

      // 棱彩海克斯：链式湮灭反应（被击毁敌坦原地殉爆 135px 造成 4.2 连锁爆炸伤害）
      if (hasHex("pri_chain_collapse")) {
        const chainRad = 135;
        if (hooks) hooks.spawnHeExplosion ? hooks.spawnHeExplosion(deadX, deadY, chainRad) : hooks.spawnShockwave(deadX, deadY, chainRad, "#FB923C");
        for (let ci = crates.length - 1; ci >= 0; ci--) {
          if (Math.hypot(crates[ci].x - deadX, crates[ci].y - deadY) <= chainRad) {
            const [broken] = crates.splice(ci, 1);
            if (hooks && broken) hooks.spawnCrateBreak(broken.x, broken.y);
          }
        }
        for (const otherEn of [...enemies]) {
          if (otherEn.hp > 0 && Math.hypot(otherEn.x - deadX, otherEn.y - deadY) <= chainRad + otherEn.radius * 0.45) {
            damageEnemy(otherEn, 4.2);
          }
        }
      }

      renderCampaignBottomHud();
    }
  }

  function triggerBarrelExplosion(barIdx, nowSec) {
    if (barIdx < 0 || barIdx >= barrels.length) return;
    const [barrel] = barrels.splice(barIdx, 1);
    if (!barrel) return;
    const blastRad = BARREL_BLAST_RADIUS * (hasHex("pri_apocalypse_he") ? 1.32 : 1.0);
    if (hooks) {
      hooks.spawnBarrelExplosion(barrel.x, barrel.y, blastRad);
      hooks.playExplosionSound(true);
    }

    for (let i = crates.length - 1; i >= 0; i--) {
      if (Math.hypot(crates[i].x - barrel.x, crates[i].y - barrel.y) <= blastRad + 14) {
        const [cr] = crates.splice(i, 1);
        if (hooks && cr) hooks.spawnCrateBreak(cr.x, cr.y);
      }
    }

    if (player && player.hp > 0 && Math.hypot(player.x - barrel.x, player.y - barrel.y) <= BARREL_BLAST_RADIUS) {
      damagePlayer(nowSec, 1);
    }

    for (const en of [...enemies]) {
      if (Math.hypot(en.x - barrel.x, en.y - barrel.y) <= blastRad + en.radius * 0.5) {
        damageEnemy(en, en.isBoss ? 8.5 : 6.0);
      }
    }

    while (barrels.length > 0) {
      let chainIdx = -1;
      for (let i = barrels.length - 1; i >= 0; i--) {
        if (Math.hypot(barrels[i].x - barrel.x, barrels[i].y - barrel.y) <= blastRad + 12) {
          chainIdx = i;
          break;
        }
      }
      if (chainIdx === -1) break;
      triggerBarrelExplosion(chainIdx, nowSec);
    }
  }

  function finishCampaignStage(victory) {
    if (stageSettled) return;
    stageSettled = true;
    bullets = [];
    hexMines = [];

    let bonus = 0;
    let firstClearBonus = 0;
    if (victory) {
      bonus = currentStageDef.clearBonus || 50;
      if (!saveData.clearedStages.includes(currentStageNum)) {
        saveData.clearedStages.push(currentStageNum);
        firstClearBonus = currentStageDef.boss ? 80 : 35;
      }
      if (currentStageDef.boss) {
        saveData.hexRerolls = Math.min(8, (saveData.hexRerolls || 0) + 1);
      }
      if (currentStageNum < 20 && saveData.unlockedStage <= currentStageNum) {
        saveData.unlockedStage = currentStageNum + 1;
      }
      saveData.coins += bonus + firstClearBonus;
      persistSave();
    }

    updateCampaignTopHud();
    if (hooks) hooks.playResultFanfare(victory ? "victory" : "defeat");
    showCampaignSettlement(victory, bonus, firstClearBonus);
  }

  // ==================== 主物理帧更新 ====================
  function step(dt, nowMs) {
    if (!active || pausedForArmory || pausedForHexDraft || stageSettled || !player) return;
    const nowSec = nowMs / 1000;

    // 1. 战场补给与波次增援
    nextPowerupIn -= dt;
    if (nextPowerupIn <= 0) {
      spawnPowerup();
      nextPowerupIn = 6.5 + Math.random() * 2.5;
    }

    if (spawnQueue.length > 0 && enemies.length < (currentBoss ? 3 : 4)) {
      nextWaveSpawnIn -= dt;
      if (nextWaveSpawnIn <= 0) {
        const nextKind = spawnQueue.shift();
        const stageHpScale = 1 + (currentStageNum - 1) * 0.065;
        spawnEnemyFromArchetype(nextKind, stageHpScale, Boolean(currentStageDef.eliteShields));
        nextWaveSpawnIn = 1.8;
        renderCampaignBottomHud();
      }
    }

    // 2. 玩家战车移动、瞄准、海克斯地形/冲刺联动、自动充能圣盾与浮游僚机
    const hTier = UPGRADE_BRANCHES.hull.tiers[saveData.hullLv - 1];
    const bTier = UPGRADE_BRANCHES.buff.tiers[saveData.buffLv - 1];
    const amphibious = hasHex("sil_amphibious");
    const colossus = hasHex("pri_titan_colossus");
    const phaseBlink = hasHex("pri_phase_blink");
    player.radius = getEffectivePlayerRadius();

    // 检测是否处于草丛或水域（供两栖底盘与丛林幽灵伏击使用）
    const pCol = Math.floor(player.x / CELL_SIZE);
    const pRow = Math.floor(player.y / CELL_SIZE);
    const inBush = bushCells.some(([bc, br]) => bc === pCol && br === pRow);
    if (inBush && hasHex("gld_bush_phantom")) {
      player.bushPhantomUntil = nowSec + 2.0;
    }
    const onWater = amphibious && waterCells.some(([wc, wr]) => wc === pCol && wr === pRow);

    const [mx, my] = hooks ? hooks.getMoveVector() : [0, 0];
    const mag = Math.hypot(mx, my);
    player.isMoving = mag > 1e-4;
    player.speedActive = nowSec < player.speedUntil || (hasHex("pri_time_overdrive") && nowSec < player.overdriveUntil);

    if (hooks) {
      const [aimX, aimY] = hooks.getMouseArena();
      player.ta = Math.atan2(aimY - player.y, aimX - player.x);
      if (hooks.consumeDashIntent && hooks.consumeDashIntent()) {
        if (nowSec >= player.dashCdUntil) {
          const dashCd = getEffectiveDashCdTotal();
          if (mag > 1e-4) {
            player.dashDirX = mx / mag;
            player.dashDirY = my / mag;
          } else {
            player.dashDirX = Math.cos(player.ta);
            player.dashDirY = Math.sin(player.ta);
          }
          player.ba = Math.atan2(player.dashDirY, player.dashDirX);
          player.dashUntil = nowSec + (phaseBlink ? 0.2 : DASH_DURATION_SEC);
          player.dashCdUntil = nowSec + dashCd;
          player.invulnUntil = Math.max(player.invulnUntil, nowSec + (phaseBlink ? 0.32 : 0.22));
          player.wasDashing = true;
          player.wasPhaseDashing = phaseBlink;
          player.dashMineMidDropped = false;
          if (hasHex("pri_time_overdrive")) {
            player.overdriveUntil = nowSec + 2.4;
          }
          if (hasHex("gld_dash_mine")) {
            hexMines.push({ id: entitySeq++, x: player.x, y: player.y, explodeAt: nowSec + 2.8, armAt: nowSec + 0.15 });
          }
          const burstColor = phaseBlink ? "#E879F9" : "#38BDF8";
          if (hooks.spawnDashBurst) hooks.spawnDashBurst(player.x, player.y, player.ba, burstColor);
          if (hooks.playDashSound) hooks.playDashSound();
        }
      }
    }

    const canRamAnyCrate = hTier.ramCrate || colossus;
    const ramFullCrate = saveData.hullLv >= 4 || colossus;

    if (nowSec < player.dashUntil) {
      const dashSpd = BASE_TANK_SPEED * hTier.speedMult * (phaseBlink ? 3.25 : DASH_SPEED_MULT);
      for (let s = 0; s < 4; s++) {
        player.x += player.dashDirX * dashSpd * (dt * 0.25);
        player.y += player.dashDirY * dashSpd * (dt * 0.25);
        if (phaseBlink) {
          const pr = player.radius;
          player.x = Math.max(pr + 6, Math.min(ARENA_W - pr - 6, player.x));
          player.y = Math.max(pr + 6, Math.min(ARENA_H - pr - 6, player.y));
        } else {
          resolveUnitObstacles(player, true, saveData.hullLv >= 3 || colossus, amphibious);
        }
      }
      if (hasHex("gld_dash_mine") && !player.dashMineMidDropped && player.dashUntil - nowSec <= DASH_DURATION_SEC * 0.5) {
        player.dashMineMidDropped = true;
        hexMines.push({ id: entitySeq++, x: player.x, y: player.y, explodeAt: nowSec + 2.8, armAt: nowSec + 0.15 });
      }
      if (hooks && hooks.spawnDashBurst && Math.random() < 0.45) {
        hooks.spawnDashBurst(player.x, player.y, player.ba, phaseBlink ? "#E879F9" : "#38BDF8");
      }
    } else {
      // 冲刺刚结束时的落地结算（氮气尾流加速 + 相位跃迁震荡波）
      if (player.wasDashing) {
        player.wasDashing = false;
        if (hasHex("sil_turbo_dash")) {
          player.speedUntil = Math.max(player.speedUntil, nowSec + 1.6);
        }
        if (player.wasPhaseDashing) {
          player.wasPhaseDashing = false;
          resolveUnitObstacles(player, true, true, amphibious);
          const blinkBlast = 130;
          if (hooks) {
            hooks.spawnShockwave(player.x, player.y, blinkBlast, "#E879F9");
            hooks.playExplosionSound(false);
          }
          for (let ci = crates.length - 1; ci >= 0; ci--) {
            if (Math.hypot(crates[ci].x - player.x, crates[ci].y - player.y) <= blinkBlast) {
              const [broken] = crates.splice(ci, 1);
              if (hooks && broken) hooks.spawnCrateBreak(broken.x, broken.y);
            }
          }
          for (const en of [...enemies]) {
            if (en.hp > 0 && Math.hypot(en.x - player.x, en.y - player.y) <= blinkBlast + en.radius * 0.4) {
              damageEnemy(en, 3.2);
            }
          }
        }
      }

      if (player.isMoving) {
        const nx = mx / mag;
        const ny = my / mag;
        let spd = BASE_TANK_SPEED * hTier.speedMult * (player.speedActive ? SPEED_BOOST_MULT : 1.0);
        if (onWater) spd *= 1.22;
        for (let s = 0; s < 2; s++) {
          player.x += nx * spd * (dt * 0.5);
          player.y += ny * spd * (dt * 0.5);
          resolveUnitObstacles(player, canRamAnyCrate, ramFullCrate, amphibious);
        }
        const targetBa = Math.atan2(ny, nx);
        const adiff = shortestAngleDiff(player.ba, targetBa);
        player.ba += Math.sign(adiff) * Math.min(Math.abs(adiff), TANK_TURN_SPEED * dt);
      }
    }

    if (hooks && hooks.consumeFireIntent()) {
      tryPlayerFire(nowSec);
    }

    if (player.recoil > 0) {
      const recRate = hasHex("sil_overclock") ? 48 : 24;
      player.recoil = Math.max(0, player.recoil - recRate * dt);
    }

    // 冲刺诡雷检测引爆
    for (let mi = hexMines.length - 1; mi >= 0; mi--) {
      const mine = hexMines[mi];
      let triggered = nowSec >= mine.explodeAt;
      if (!triggered && nowSec >= mine.armAt) {
        for (const en of enemies) {
          if (en.hp > 0 && Math.hypot(en.x - mine.x, en.y - mine.y) <= en.radius + 28) {
            triggered = true;
            break;
          }
        }
      }
      if (triggered) {
        hexMines.splice(mi, 1);
        const mRad = 96;
        if (hooks) {
          if (hooks.spawnHeExplosion) hooks.spawnHeExplosion(mine.x, mine.y, mRad);
          else hooks.spawnShockwave(mine.x, mine.y, mRad, "#F59E0B");
          hooks.playExplosionSound(false);
        }
        for (let ci = crates.length - 1; ci >= 0; ci--) {
          if (Math.hypot(crates[ci].x - mine.x, crates[ci].y - mine.y) <= mRad) {
            const [broken] = crates.splice(ci, 1);
            if (hooks && broken) hooks.spawnCrateBreak(broken.x, broken.y);
          }
        }
        for (const en of [...enemies]) {
          if (en.hp > 0 && Math.hypot(en.x - mine.x, en.y - mine.y) <= mRad + en.radius * 0.45) {
            damageEnemy(en, 3.6);
          }
        }
      }
    }

    // 圣盾自动再生
    const maxShields = computePlayerStartShields(bTier);
    if (maxShields > 0 && player.shields < maxShields && bTier.shieldRegenSec > 0) {
      player.shieldRegenTimer -= dt;
      if (player.shieldRegenTimer <= 0) {
        player.shields++;
        player.shieldRegenTimer = bTier.shieldRegenSec;
        if (hooks) {
          hooks.spawnPickupBurst(player.x, player.y, "shield");
          hooks.playPickupSound();
        }
        renderCampaignBottomHud();
      }
    }

    // Buff Lv.5 苍穹浮游激光僚机 + 黄金海克斯「双子自律僚机」自动索敌射击
    const activeDrones = (bTier.hasDrone ? 1 : 0) + (hasHex("gld_twin_drones") ? 1 : 0);
    if (activeDrones > 0) {
      player.droneAngle += 2.75 * dt;
      for (let di = 0; di < activeDrones; di++) {
        const dAng = player.droneAngle + di * Math.PI;
        const droneX = player.x + Math.cos(dAng) * 33;
        const droneY = player.y + Math.sin(dAng) * 33;
        let nearest = null;
        let bestD = 540;
        for (const en of enemies) {
          const d = Math.hypot(en.x - droneX, en.y - droneY);
          if (d < bestD && hasLineOfSight(droneX, droneY, en.x, en.y)) {
            bestD = d;
            nearest = en;
          }
        }
        if (nearest) {
          const aim = Math.atan2(nearest.y - droneY, nearest.x - droneX);
          if (di === 0) {
            player.droneAim = aim;
            player.droneFireCd -= dt;
            if (player.droneFireCd <= 0) {
              fireBullet("player", droneX, droneY, aim, 440, 0.95, 2, "drone", 3.4);
              player.droneFireCd = 1.18;
            }
          } else {
            player.droneAim2 = aim;
            player.droneFireCd2 -= dt;
            if (player.droneFireCd2 <= 0) {
              fireBullet("player", droneX, droneY, aim, 440, 0.95, 2, "drone", 3.4);
              player.droneFireCd2 = 1.18;
            }
          }
        } else if (di === 0) {
          player.droneAim = dAng + Math.PI * 0.5;
        } else {
          player.droneAim2 = dAng + Math.PI * 0.5;
        }
      }
    }

    // 拾取战场技能
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pu = powerups[i];
      if (Math.hypot(player.x - pu.x, player.y - pu.y) <= player.radius + POWERUP_RADIUS) {
        powerups.splice(i, 1);
        const durMult = bTier.buffDurMult;
        if (pu.kind === "shield") {
          player.shields = Math.min(4, player.shields + 1);
        } else if (pu.kind === "speed") {
          player.speedUntil = nowSec + 7.5 * durMult;
        } else if (pu.kind === "spread") {
          player.spreadShots += 4;
        } else if (pu.kind === "laser") {
          player.laserUntil = nowSec + 9.5 * durMult;
        } else if (pu.kind === "he") {
          player.heShots += 4;
          if (hooks) hooks.showToast("💥 装填穿甲高爆弹 ×4！贯穿木箱并触发范围破片爆轰");
        } else if (pu.kind === "emp") {
          const empRad = EMP_BLAST_RADIUS * (1 + (saveData.buffLv - 1) * 0.08);
          for (let bi = bullets.length - 1; bi >= 0; bi--) {
            if (bullets[bi].ownerType === "enemy" && Math.hypot(bullets[bi].x - pu.x, bullets[bi].y - pu.y) <= empRad) {
              bullets.splice(bi, 1);
            }
          }
          for (const en of [...enemies]) {
            if (Math.hypot(en.x - pu.x, en.y - pu.y) <= empRad) {
              en.shields = 0;
              if (en.aegisTimer) en.aegisTimer = 0;
              en.empTimer = (en.isBoss ? 2.0 : 2.8) * durMult;
              damageEnemy(en, 1.2);
            }
          }
          if (hooks) {
            if (hooks.spawnEmpBlast) hooks.spawnEmpBlast(pu.x, pu.y, empRad);
            if (hooks.playEmpSound) hooks.playEmpSound();
            hooks.showToast("⚡ 释放电磁脉冲！范围内敌军护盾瓦解并瘫痪火控");
          }
        }
        if (bTier.healOnPickup && player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + 1);
        }
        // 白银海克斯：战场拾荒者（拾取回血或转赏金，并立即刷新冲刺冷却）
        if (hasHex("sil_scavenger")) {
          player.dashCdUntil = 0;
          if (player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 1);
          } else {
            saveData.coins += 12;
            stageCoinsEarned += 12;
            persistSave();
            updateCampaignTopHud();
          }
        }
        if (pu.kind !== "emp" && hooks) {
          hooks.spawnPickupBurst(pu.x, pu.y, pu.kind);
          hooks.playPickupSound();
        }
        renderCampaignBottomHud();
      }
    }

    // 3. 敌军与 Boss 步进 + 车体碰撞（含泰坦巨像化冲刺碾压）
    for (const en of [...enemies]) {
      if (stageSettled || !player || player.hp <= 0) break;
      if (en.hp <= 0 || !enemies.includes(en)) continue;
      if (en.recoil > 0) en.recoil = Math.max(0, en.recoil - 22 * dt);
      if (en.isBoss) stepBossAI(en, dt, nowSec);
      else stepRegularEnemyAI(en, dt);

      const minDist = player.radius + en.radius;
      const dx = player.x - en.x;
      const dy = player.y - en.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const ux = dist > 1e-4 ? dx / dist : 1;
        const uy = dist > 1e-4 ? dy / dist : 0;
        const push = minDist - dist;
        if (colossus && nowSec < player.dashUntil) {
          en.x -= ux * (push + 16);
          en.y -= uy * (push + 16);
          resolveUnitObstacles(en, true, true, false);
          const lastRam = player.ramHitMap.get(en.id) || 0;
          if (nowSec - lastRam > 0.32) {
            player.ramHitMap.set(en.id, nowSec);
            if (hooks) hooks.spawnShockwave(en.x, en.y, 64, "#E879F9");
            damageEnemy(en, 4.5);
          }
        } else {
          player.x += ux * push;
          player.y += uy * push;
          resolveUnitObstacles(player, canRamAnyCrate, ramFullCrate, amphibious);
          if (en.isBoss && en.state === "charging") {
            damagePlayer(nowSec, saveData.hullLv >= 5 ? 1 : 2);
          }
        }
      }
    }
    if (stageSettled || !player || player.hp <= 0) return;

    // 4. 炮弹步进与碰撞（含弹射几何学增伤加速 + 分裂跳弹 + 天启高爆大范围破片）
    const subSteps = 3;
    const subDt = dt / subSteps;
    const heRadius = HE_BLAST_RADIUS * (hasHex("pri_apocalypse_he") ? 1.32 : 1.0);
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      if (stageSettled || !player || player.hp <= 0) break;
      if (bi >= bullets.length) continue;
      const b = bullets[bi];
      if (!b) continue;

      b.age += dt;
      if (b.age > b.maxAge) {
        bullets.splice(bi, 1);
        continue;
      }

      let removed = false;
      for (let s = 0; s < subSteps && !removed && !stageSettled; s++) {
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;

        // 墙壁反弹
        const minR = b.radius + WALL_THICKNESS;
        let bounced = false;
        for (let w = 0; w < wallBoxes.length; w++) {
          const [wx1, wy1, wx2, wy2, minx, miny, maxx, maxy] = wallBoxes[w];
          if (b.x < minx - minR || b.x > maxx + minR || b.y < miny - minR || b.y > maxy + minR) continue;
          const [cx, cy] = closestPointOnSeg(b.x, b.y, wx1, wy1, wx2, wy2);
          const dx = b.x - cx;
          const dy = b.y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist < minR) {
            let nx = dist > 1e-6 ? dx / dist : -(wy2 - wy1) / (Math.hypot(wx2 - wx1, wy2 - wy1) || 1);
            let ny = dist > 1e-6 ? dy / dist : (wx2 - wx1) / (Math.hypot(wx2 - wx1, wy2 - wy1) || 1);
            b.x = cx + nx * (minR + 0.4);
            b.y = cy + ny * (minR + 0.4);
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0 && !bounced) {
              b.vx -= 2 * vn * nx;
              b.vy -= 2 * vn * ny;
              b.bounces++;
              bounced = true;
              if (b.ownerType === "player") {
                if (hasHex("sil_ricochet") && b.bounces <= 4) {
                  b.vx *= 1.1;
                  b.vy *= 1.1;
                  b.dmg *= 1.16;
                }
                if (!b.hasSplit && hasHex("gld_split_wall") && bullets.length < 72) {
                  b.hasSplit = true;
                  const refAng = Math.atan2(b.vy, b.vx);
                  const refSpd = Math.hypot(b.vx, b.vy) * 0.96;
                  const childStyle = b.style === "he" ? "rail" : b.style;
                  fireBullet("player", b.x, b.y, refAng - 0.38, refSpd, b.dmg * 0.55, Math.max(2, b.maxBounces - 2), childStyle, 3.6, false);
                  fireBullet("player", b.x, b.y, refAng + 0.38, refSpd, b.dmg * 0.55, Math.max(2, b.maxBounces - 2), childStyle, 3.6, false);
                }
              }
              if (hooks) hooks.spawnBounceSparks(b.x, b.y);
              if (b.bounces > b.maxBounces) {
                removed = true;
                break;
              }
            }
          }
        }
        if (removed) break;

        // 击中木箱（穿甲高爆弹一击碎箱并贯穿继续飞行）
        for (let ci = crates.length - 1; ci >= 0; ci--) {
          const cr = crates[ci];
          if (resolveCircleAABB(b.x, b.y, b.radius, cr.x - CRATE_HALF, cr.y - CRATE_HALF, cr.x + CRATE_HALF, cr.y + CRATE_HALF)) {
            if (b.style === "he") {
              crates.splice(ci, 1);
              if (hooks) hooks.spawnCrateBreak(cr.x, cr.y);
              if (Math.random() < 0.45) spawnPowerup(cr.x, cr.y);
              continue;
            }
            removed = true;
            cr.hp -= b.dmg >= 1.35 ? 2 : 1;
            if (cr.hp <= 0) {
              crates.splice(ci, 1);
              if (hooks) hooks.spawnCrateBreak(cr.x, cr.y);
              if (Math.random() < 0.42) spawnPowerup(cr.x, cr.y);
            } else if (hooks) {
              hooks.spawnBounceSparks(b.x, b.y);
            }
            break;
          }
        }
        if (removed) break;

        // 击中油桶
        for (let bari = barrels.length - 1; bari >= 0; bari--) {
          if (Math.hypot(b.x - barrels[bari].x, b.y - barrels[bari].y) <= b.radius + BARREL_RADIUS) {
            removed = true;
            triggerBarrelExplosion(bari, nowSec);
            break;
          }
        }
        if (removed || stageSettled) break;

        // 击中敌坦或玩家（单人闯关玩家炮弹不误伤自己，穿甲高爆弹附带范围破片溅射）
        if (b.ownerType === "player") {
          for (const en of [...enemies]) {
            if (Math.hypot(b.x - en.x, b.y - en.y) <= en.radius + b.radius) {
              removed = true;
              damageEnemy(en, b.dmg);
              if (b.style === "he") {
                if (hooks && hooks.spawnHeExplosion) hooks.spawnHeExplosion(b.x, b.y, heRadius);
                if (hooks && hooks.playExplosionSound) hooks.playExplosionSound(false);
                for (let cidx = crates.length - 1; cidx >= 0; cidx--) {
                  if (Math.hypot(crates[cidx].x - b.x, crates[cidx].y - b.y) <= heRadius + 12) {
                    const [broken] = crates.splice(cidx, 1);
                    if (hooks && broken) hooks.spawnCrateBreak(broken.x, broken.y);
                  }
                }
                for (const otherEn of [...enemies]) {
                  if (otherEn !== en && otherEn.hp > 0 && Math.hypot(otherEn.x - b.x, otherEn.y - b.y) <= heRadius + otherEn.radius * 0.4) {
                    damageEnemy(otherEn, b.dmg * 0.65);
                  }
                }
              }
              break;
            }
          }
        } else if (player && player.hp > 0) {
          if (Math.hypot(b.x - player.x, b.y - player.y) <= player.radius + b.radius - 1) {
            removed = true;
            damagePlayer(nowSec, 1);
            break;
          }
        }
      }

      if (stageSettled) break;
      if (removed) {
        const curIdx = bullets[bi] === b ? bi : bullets.indexOf(b);
        if (curIdx !== -1) bullets.splice(curIdx, 1);
      }
    }

    // 5. 通关判定
    if (!stageSettled && player.hp > 0 && enemies.length === 0 && spawnQueue.length === 0) {
      finishCampaignStage(true);
    }
  }

  // ==================== 战场敌军兵种专属差异化建模与高威慑力 Boss 渲染 ====================
  function drawEnemyTank(c, e, nowSec) {
    if (e.isBoss) {
      drawBossEntity(c, e, nowSec);
      return;
    }

    const pal = e.palette;
    const scale = e.radius / TANK_RADIUS;
    const trackPhase =
      hooks && hooks.recordTankTread
        ? hooks.recordTankTread(e.id, e.x, e.y, e.ba, 10.6 * scale, 4.6 * scale)
        : nowSec * 12;

    if (e.laserSight && player && player.hp > 0) {
      c.save();
      c.strokeStyle = "rgba(139, 92, 246, 0.20)";
      c.lineWidth = 4.2;
      c.beginPath();
      c.moveTo(e.x, e.y);
      c.lineTo(e.x + Math.cos(e.ta) * 340, e.y + Math.sin(e.ta) * 340);
      c.stroke();

      c.strokeStyle = "rgba(167, 139, 250, 0.72)";
      c.lineWidth = 1.6;
      c.setLineDash([6, 5]);
      c.stroke();
      c.restore();
    }

    c.save();
    c.translate(e.x, e.y);
    c.scale(scale, scale);

    // 敌坦接地投影
    c.save();
    c.translate(3.2, 4.2);
    c.rotate(e.ba);
    roundRectPath(c, -16.5, -14.2, 33, 28.4, 5);
    c.fillStyle = "rgba(15, 23, 42, 0.25)";
    c.fill();
    c.restore();

    // ---------- 1. 差异化敌军装甲车体与滚动履带 ----------
    c.save();
    c.rotate(e.ba);
    c.lineWidth = 1.85;
    c.strokeStyle = "#0F172A";

    const shift = ((trackPhase % 5.5) + 5.5) % 5.5;
    for (const ty of [-14.0, 8.2]) {
      roundRectPath(c, -16.2, ty, 32.4, 5.8, 2.4);
      c.fillStyle = "#27272A";
      c.fill();
      c.stroke();

      c.save();
      roundRectPath(c, -15.2, ty + 0.6, 30.4, 4.6, 1.8);
      c.clip();
      c.fillStyle = "#52525B";
      for (let gx = -18 + shift; gx <= 16; gx += 5.5) {
        c.fillRect(gx, ty + 0.6, 2.1, 4.6);
      }
      c.restore();
    }

    // 重装铁卫专属：车首重型破城推土铲
    if (e.kind === "juggernaut") {
      roundRectPath(c, 13.0, -13.2, 5.8, 26.4, 1.8);
      c.fillStyle = "#94A3B8";
      c.fill();
      c.stroke();
    }

    // 疾风突击坦专属：尾部双涡轮橙光喷口
    if (e.kind === "striker") {
      for (const jy of [-5.2, 5.2]) {
        c.fillStyle = "#FB923C";
        c.beginPath();
        c.moveTo(-15, jy - 2);
        c.lineTo(-22 - Math.sin(nowSec * 32) * 2.5, jy);
        c.lineTo(-15, jy + 2);
        c.closePath();
        c.fill();
      }
    }

    const hGrad = c.createLinearGradient(-15, -10, 15, 10);
    hGrad.addColorStop(0, pal.turret);
    hGrad.addColorStop(0.55, pal.body);
    hGrad.addColorStop(1, pal.detail);

    c.beginPath();
    c.moveTo(-14.6, -8.2);
    c.lineTo(-10.5, -10.2);
    c.lineTo(12.2, -9.8);
    c.lineTo(15.2, -6.5);
    c.lineTo(15.2, 6.5);
    c.lineTo(12.2, 9.8);
    c.lineTo(-10.5, 10.2);
    c.lineTo(-14.6, 8.2);
    c.closePath();
    c.fillStyle = hGrad;
    c.fill();
    c.stroke();

    // 三联散射车专属：车尾双高压赤红燃料罐
    if (e.kind === "pyro") {
      for (const fy of [-5.2, 1.4]) {
        roundRectPath(c, -13.6, fy, 6.2, 3.8, 1.6);
        c.fillStyle = "#EF4444";
        c.fill();
        c.stroke();
      }
    } else {
      roundRectPath(c, -12.8, -5.2, 4.8, 10.4, 1.2);
      c.fillStyle = "#1E293B";
      c.fill();
    }

    // 猩红敌军战术车头灯
    for (const ly of [-6.0, 6.0]) {
      c.fillStyle = "#F87171";
      c.beginPath();
      c.arc(13.8, ly, 1.4, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    // ---------- 2. 差异化敌军炮塔与火炮 ----------
    const rec = e.recoil || 0;
    c.save();
    c.rotate(e.ta);
    c.fillStyle = "rgba(15, 23, 42, 0.24)";
    roundRectPath(c, -7.2 - rec * 0.3, -5.2, 16, 13.8, 5);
    c.fill();

    c.lineWidth = 1.85;
    c.strokeStyle = "#0F172A";
    if (e.spread === 3) {
      for (const by of [-4.6, 0.8]) {
        roundRectPath(c, 3 - rec, by, 19.2, 3.8, 1.2);
        c.fillStyle = "#475569";
        c.fill();
        c.stroke();
        c.fillStyle = "#FACC15";
        c.fillRect(16 - rec, by + 0.5, 3.0, 2.8);
      }
    } else if (e.kind === "sniper") {
      roundRectPath(c, 3 - rec, -2.4, 24.5, 4.8, 1.4);
      c.fillStyle = "#334155";
      c.fill();
      c.stroke();
      c.fillStyle = "#C084FC";
      c.fillRect(10 - rec, -1.2, 13, 2.4);
    } else {
      roundRectPath(c, 3 - rec, -2.7, 19.5, 5.4, 1.5);
      c.fillStyle = "#475569";
      c.fill();
      c.stroke();
      roundRectPath(c, 20.5 - rec, -3.6, 3.8, 7.2, 1.1);
      c.fillStyle = "#1E293B";
      c.fill();
      c.stroke();
    }

    const tGrad = c.createLinearGradient(-8, -7, 8, 7);
    tGrad.addColorStop(0, pal.turret);
    tGrad.addColorStop(0.6, pal.body);
    tGrad.addColorStop(1, pal.detail);

    roundRectPath(c, -7.8 - rec * 0.35, -6.8, 15.6, 13.6, 4.8);
    c.fillStyle = tGrad;
    c.fill();
    c.stroke();

    // 敌坦猩红光学观瞄镜
    c.beginPath();
    c.arc(3.0 - rec * 0.35, 0, 2.1, 0, Math.PI * 2);
    c.fillStyle = "#FB7185";
    c.fill();
    c.lineWidth = 1.0;
    c.stroke();
    c.restore();

    if (e.shields > 0) {
      c.save();
      c.rotate(-nowSec * 2.0);
      c.beginPath();
      c.arc(0, 0, 22.5, 0, Math.PI * 2);
      c.fillStyle = "rgba(56, 189, 248, 0.16)";
      c.fill();
      c.strokeStyle = "#38BDF8";
      c.lineWidth = 2.2;
      c.setLineDash([8, 4]);
      c.stroke();
      c.restore();
    }
    if (e.empTimer && e.empTimer > 0 && hooks && hooks.drawEmpArcs) {
      hooks.drawEmpArcs(c, 22, nowSec);
    }
    c.restore();

    // 敌坦头顶精致装甲血条
    if (e.hp < e.maxHp || e.maxHp >= 3.5) {
      const bw = 34;
      const bx = e.x - bw * 0.5;
      const by = e.y - e.radius - 12;
      roundRectPath(c, bx, by, bw, 5.5, 2.5);
      c.fillStyle = "rgba(15, 23, 42, 0.78)";
      c.fill();
      const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
      if (ratio > 0) {
        roundRectPath(c, bx + 1, by + 1, (bw - 2) * ratio, 3.5, 1.8);
        c.fillStyle = ratio > 0.45 ? "#F97316" : "#EF4444";
        c.fill();
      }
    }
  }

  function drawBossEntity(c, boss, nowSec) {
    const sprites = BOSS_SPRITES[boss.spriteKey] || BOSS_SPRITES.crusher;
    const sz = boss.renderSize || 92;

    if (hooks && hooks.recordTankTread) {
      hooks.recordTankTread(boss.id, boss.x, boss.y, boss.ba, boss.radius * 0.72, 7.6);
    }

    // 1. 冲锋动态箭头预警红毯带 / 电磁蓄力双层激光束
    if (boss.state === "charge_windup") {
      c.save();
      c.translate(boss.x, boss.y);
      c.rotate(boss.chargeAngle);
      const laneW = boss.radius * 1.7;
      const laneGrad = c.createLinearGradient(0, 0, 400, 0);
      laneGrad.addColorStop(0, "rgba(239, 68, 68, 0.46)");
      laneGrad.addColorStop(1, "rgba(239, 68, 68, 0.04)");
      c.fillStyle = laneGrad;
      c.fillRect(0, -laneW * 0.5, 400, laneW);

      c.strokeStyle = "rgba(254, 240, 138, 0.75)";
      c.lineWidth = 2.4;
      const scroll = (nowSec * 180) % 42;
      for (let ax = 24 + scroll; ax < 370; ax += 42) {
        c.beginPath();
        c.moveTo(ax - 10, -laneW * 0.32);
        c.lineTo(ax + 4, 0);
        c.lineTo(ax - 10, laneW * 0.32);
        c.stroke();
      }
      c.restore();
    } else if (boss.state === "rail_lock") {
      c.save();
      const blink = Math.sin(nowSec * 38) > 0;
      c.strokeStyle = blink ? "rgba(56, 189, 248, 0.28)" : "rgba(244, 63, 94, 0.28)";
      c.lineWidth = 9.0;
      c.beginPath();
      c.moveTo(boss.x, boss.y);
      c.lineTo(boss.x + Math.cos(boss.ta) * 920, boss.y + Math.sin(boss.ta) * 920);
      c.stroke();

      c.strokeStyle = blink ? "#38BDF8" : "#F43F5E";
      c.lineWidth = 2.8;
      c.setLineDash([12, 5]);
      c.stroke();
      c.restore();
    }

    c.save();
    c.translate(boss.x, boss.y);

    // 巨兽立体落地重影与狂暴二阶段烈焰光环
    c.beginPath();
    c.arc(5, 6, boss.radius + 9, 0, Math.PI * 2);
    c.fillStyle = "rgba(15, 23, 42, 0.30)";
    c.fill();

    if (boss.enraged) {
      const pulseR = boss.radius + 13 + Math.sin(nowSec * 8.5) * 3.8;
      const rGrad = c.createRadialGradient(0, 0, boss.radius * 0.6, 0, 0, pulseR);
      rGrad.addColorStop(0, "rgba(220, 38, 38, 0.04)");
      rGrad.addColorStop(1, "rgba(239, 68, 68, 0.28)");
      c.beginPath();
      c.arc(0, 0, pulseR, 0, Math.PI * 2);
      c.fillStyle = rGrad;
      c.fill();
      c.lineWidth = 2.8;
      c.setLineDash([10, 6]);
      c.strokeStyle = "#EF4444";
      c.stroke();
      c.setLineDash([]);
    }

    // 绘制巨型 Boss 底盘 SVG
    c.save();
    const spiderStride = boss.spriteKey === "arachnid" ? Math.sin(nowSec * 11) * 0.065 : 0;
    c.rotate(boss.ba + spiderStride);
    if (sprites.hull.complete && sprites.hull.naturalWidth > 0) {
      c.drawImage(sprites.hull, -sz / 2, -sz / 2, sz, sz);
    } else {
      c.beginPath();
      c.arc(0, 0, boss.radius, 0, Math.PI * 2);
      c.fillStyle = "#7F1D1D";
      c.fill();
      c.stroke();
    }
    c.restore();

    // 绘制巨型 Boss 独立旋转重炮塔 SVG
    c.save();
    c.rotate(boss.ta);
    const rec = boss.recoil || 0;
    c.translate(-rec, 0);
    if (sprites.turret.complete && sprites.turret.naturalWidth > 0) {
      c.drawImage(sprites.turret, -sz / 2, -sz / 2, sz, sz);
    }
    c.restore();

    // 电磁偏转护盾罩
    if (boss.aegisTimer > 0) {
      c.save();
      c.rotate(-nowSec * 2.5);
      c.beginPath();
      c.arc(0, 0, boss.radius + 12, 0, Math.PI * 2);
      c.fillStyle = "rgba(56, 189, 248, 0.24)";
      c.fill();
      c.lineWidth = 3.2;
      c.setLineDash([12, 5]);
      c.strokeStyle = "#38BDF8";
      c.stroke();
      c.restore();
    }
    if (boss.empTimer && boss.empTimer > 0 && hooks && hooks.drawEmpArcs) {
      hooks.drawEmpArcs(c, boss.radius + 8, nowSec);
    }

    c.restore();
  }

  function render(ctx, nowMs, dt = 0.016) {
    if (!active || !hooks) return;
    const nowSec = nowMs / 1000;

    if (hooks.drawGroundLayer) {
      hooks.drawGroundLayer(ctx, dt);
    } else {
      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    }

    hooks.drawTerrainLayer(ctx, nowSec, waterCells, crates, barrels, powerups);

    // 绘制海克斯冲刺诡雷
    for (const mine of hexMines) {
      ctx.save();
      ctx.translate(mine.x, mine.y);
      const pulse = 0.55 + 0.45 * Math.sin(nowSec * 16);
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(245, 158, 11, ${(0.25 + pulse * 0.35).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
      ctx.fillStyle = "#1E293B";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#F59E0B";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = pulse > 0.5 ? "#EF4444" : "#FDE047";
      ctx.fill();
      ctx.restore();
    }

    if (hooks.drawWallsLayer) {
      hooks.drawWallsLayer(ctx, walls);
    }

    // 高精度流光曳光弹幕渲染
    for (const b of bullets) {
      if (hooks.drawProjectile) {
        hooks.drawProjectile(ctx, b);
      } else {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fillStyle = "#141414";
        ctx.fill();
      }
    }

    // 玩家激光瞄准线（含装备 Buff 核心自带或战场激光道具）
    if (player && player.hp > 0) {
      const bTier = UPGRADE_BRANCHES.buff.tiers[saveData.buffLv - 1];
      const hasPickupLaser = nowSec < player.laserUntil;
      const mode = hasPickupLaser ? 2 : bTier.laserSightMode;
      if (mode > 0) {
        const mx = player.x + Math.cos(player.ta) * ((player.radius || TANK_RADIUS) + 10);
        const my = player.y + Math.sin(player.ta) * ((player.radius || TANK_RADIUS) + 10);
        if (mode === 1) {
          ctx.save();
          ctx.strokeStyle = "rgba(244, 63, 94, 0.22)";
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(mx + Math.cos(player.ta) * 240, my + Math.sin(player.ta) * 240);
          ctx.stroke();
          ctx.strokeStyle = "rgba(225, 29, 72, 0.72)";
          ctx.lineWidth = 1.7;
          ctx.setLineDash([6, 5]);
          ctx.stroke();
          ctx.restore();
        } else if (hooks.traceLaserCustom) {
          const pts = hooks.traceLaserCustom(mx, my, player.ta, walls, crates);
          ctx.save();
          ctx.strokeStyle = "rgba(244, 63, 94, 0.24)";
          c_drawPoly(ctx, pts);
          ctx.lineWidth = 4.6;
          ctx.stroke();
          ctx.strokeStyle = "rgba(225, 29, 72, 0.85)";
          ctx.lineWidth = 1.8;
          ctx.setLineDash([7, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
          const ep = pts[pts.length - 1];
          ctx.fillStyle = "#FB7185";
          ctx.beginPath();
          ctx.arc(ep[0], ep[1], 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      if (nowSec < player.invulnUntil && Math.floor(nowSec * 20) % 2 === 0) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        drawEvolvedPlayerTank(ctx, player, saveData, nowSec, true);
        ctx.restore();
      } else {
        drawEvolvedPlayerTank(ctx, player, saveData, nowSec, true);
      }
      const dashCdTotal = getEffectiveDashCdTotal();
      const dashRem = player.dashCdUntil - nowSec;
      if (dashRem > 0.04) {
        const ratio = Math.max(0, Math.min(1, 1 - dashRem / dashCdTotal));
        const barY = player.y + (hasHex("pri_titan_colossus") ? 26 : 21);
        ctx.save();
        roundRectPath(ctx, player.x - 15, barY, 30, 4.4, 2.2);
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fill();
        roundRectPath(ctx, player.x - 14, barY + 0.9, 28 * ratio, 2.6, 1.3);
        ctx.fillStyle = hasHex("pri_phase_blink") ? "#E879F9" : "#38BDF8";
        ctx.fill();
        ctx.restore();
      }
    }

    for (const en of enemies) {
      drawEnemyTank(ctx, en, nowSec);
    }

    hooks.drawBushesLayer(ctx, player && player.hp > 0 ? player : null, bushCells, nowSec);
  }

  function c_drawPoly(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  }

  // ==================== 海克斯三选一抽卡与流派重铸交互 ====================
  function drawUniqueHexChoices(preferredTier, count = 3, extraExcluded = []) {
    const ownedSet = new Set([...(saveData.hexRunIds || []), ...extraExcluded]);
    const tierOrder =
      preferredTier === "prismatic"
        ? ["prismatic", "gold", "silver"]
        : preferredTier === "gold"
          ? ["gold", "silver", "prismatic"]
          : ["silver", "gold", "prismatic"];
    const result = [];
    for (const t of tierOrder) {
      if (result.length >= count) break;
      const pool = HEX_AUGMENTS.filter((a) => a.tier === t && !ownedSet.has(a.id) && !result.some((r) => r.id === a.id));
      pool.sort(() => Math.random() - 0.5);
      while (pool.length > 0 && result.length < count) {
        result.push(pool.shift());
      }
    }
    return result;
  }

  function queueMissingHexDraftsForStage(stageNum) {
    const targetSlots = Math.min(MAX_HEX_SLOTS, getTargetHexSlotsForStage(stageNum));
    const currentCount = Array.isArray(saveData.hexRunIds) ? saveData.hexRunIds.length : 0;
    pendingHexTiers = [];
    for (let slotIdx = currentCount; slotIdx < targetSlots; slotIdx++) {
      pendingHexTiers.push(rollSlotTier(slotIdx));
    }
    if (pendingHexTiers.length > 0) {
      openNextQueuedHexDraft();
    }
  }

  function openNextQueuedHexDraft() {
    if (pendingHexTiers.length === 0 || (saveData.hexRunIds || []).length >= MAX_HEX_SLOTS) {
      pausedForHexDraft = false;
      currentHexChoices = [];
      const overlay = document.getElementById("hexDraftOverlay");
      if (overlay) overlay.classList.add("hidden");
      return;
    }
    currentHexDraftTier = pendingHexTiers.shift();
    currentHexChoices = drawUniqueHexChoices(currentHexDraftTier, 3);
    if (currentHexChoices.length === 0) {
      pausedForHexDraft = false;
      return;
    }
    pausedForHexDraft = true;
    const overlay = document.getElementById("hexDraftOverlay");
    if (overlay) overlay.classList.remove("hidden");
    renderHexDraftModalUI();
  }

  function renderHexDraftModalUI() {
    const overlayEl = document.getElementById("hexDraftOverlay");
    const badgeEl = document.getElementById("hexDraftTierBadge");
    const titleEl = document.getElementById("hexDraftTitle");
    const subtitleEl = document.getElementById("hexDraftSubtitle");
    const timerWrapEl = document.getElementById("hexDraftTimerBarWrap");
    const lockBarEl = document.getElementById("hexDraftLockStatusBar");
    const rowEl = document.getElementById("hexCardsRow");
    const ownedBarEl = document.getElementById("hexOwnedPreviewBar");
    if (!rowEl) return;

    if (overlayEl) overlayEl.classList.remove("is-locked-waiting");
    if (timerWrapEl) timerWrapEl.classList.add("hidden");
    if (lockBarEl) lockBarEl.classList.add("hidden");

    const slotNumber = Math.min(MAX_HEX_SLOTS, (saveData.hexRunIds || []).length + 1);
    const tierMeta = {
      silver: { label: "SILVER · 白银阶", title: `⚡ 海克斯 ${slotNumber}/${MAX_HEX_SLOTS}` },
      gold: { label: "GOLD · 黄金阶", title: `⚡ 海克斯 ${slotNumber}/${MAX_HEX_SLOTS}` },
      prismatic: { label: "PRISMATIC · 棱彩神装", title: `⚡ 海克斯 ${slotNumber}/${MAX_HEX_SLOTS}` },
    }[currentHexDraftTier] || { label: "HEXTECH", title: "⚡ 海克斯三选一" };

    if (badgeEl) {
      badgeEl.className = `hex-tier-pill ${currentHexDraftTier}`;
      badgeEl.textContent = tierMeta.label;
    }
    if (titleEl) titleEl.textContent = tierMeta.title;
    if (subtitleEl) {
      subtitleEl.innerHTML = `<kbd class="ui-kbd">1</kbd><kbd class="ui-kbd">2</kbd><kbd class="ui-kbd">3</kbd> 秒选 · 🎲 ×<strong id="hexRerollCountText">${Number(saveData.hexRerolls) || 0}</strong>`;
    }

    const canReroll = (saveData.hexRerolls || 0) > 0;
    const tierCnMap = { silver: "白银", gold: "黄金", prismatic: "棱彩" };
    rowEl.innerHTML = currentHexChoices
      .map((aug, idx) => {
        const chipsHtml = (aug.chips || [])
          .map((ch) => `<span class="hex-stat-chip">${ch}</span>`)
          .join("");
        return `
        <div class="hex-card ${aug.tier}" data-hex-card-index="${idx}" title="${aug.desc}">
          <div class="hex-card-top">
            <div class="hex-card-meta-row">
              <span class="hex-hotkey-badge">[${idx + 1}]</span>
              <span class="hex-cat-tag">${tierCnMap[aug.tier] || ""} · ${aug.category}</span>
            </div>
            <div class="hex-emblem-circle">${aug.icon}</div>
            <div class="hex-card-name">${aug.name}</div>
            <div class="hex-stat-chips">${chipsHtml}</div>
          </div>
          <div class="hex-short-desc">${aug.shortDesc || aug.desc}</div>
          <div class="hex-card-actions">
            <button type="button" class="hex-select-btn" data-hex-pick="${idx}">选择 [${idx + 1}]</button>
            <button type="button" class="hex-reroll-btn" data-hex-reroll="${idx}" title="换一张卡牌" ${canReroll ? "" : "disabled"}>
              🎲 ×${saveData.hexRerolls || 0}
            </button>
          </div>
        </div>
      `;
      })
      .join("");

    if (ownedBarEl) {
      const owned = (saveData.hexRunIds || []).map((id) => HEX_AUGMENT_MAP.get(id)).filter(Boolean);
      const unlockStages = [1, 2, 4, 7, 10, 13];
      let slotsHtml = "";
      for (let i = 0; i < MAX_HEX_SLOTS; i++) {
        const a = owned[i];
        if (a) {
          slotsHtml += `<span class="hex-mini-chip ${a.tier}" title="${a.name}：${a.desc}">${a.icon} ${a.name}</span>`;
        } else {
          slotsHtml += `<span class="hex-socket-empty" title="第 ${unlockStages[i]} 关解锁">○</span>`;
        }
      }
      ownedBarEl.innerHTML = `<span class="hex-slot-sockets">${slotsHtml}</span>`;
    }
  }

  function applyNewlyPickedHexToActivePlayer(augId) {
    if (!player) return;
    player.radius = getEffectivePlayerRadius();
    const hTier = UPGRADE_BRANCHES.hull.tiers[saveData.hullLv - 1];
    const newMaxHp = computePlayerMaxHp(hTier);
    if (newMaxHp > player.maxHp) {
      const diff = newMaxHp - player.maxHp;
      player.maxHp = newMaxHp;
      player.hp += diff;
    }
    if (augId === "sil_plated_armor") {
      player.shields = Math.min(4, player.shields + 1);
    }
    resolveUnitObstacles(player, true, true, hasHex("sil_amphibious"));
  }

  function pickHexCard(index) {
    if (!pausedForHexDraft || index < 0 || index >= currentHexChoices.length) return false;
    const chosen = currentHexChoices[index];
    if (!chosen) return false;
    if (!Array.isArray(saveData.hexRunIds)) saveData.hexRunIds = [];
    if (!saveData.hexRunIds.includes(chosen.id) && saveData.hexRunIds.length < MAX_HEX_SLOTS) {
      saveData.hexRunIds.push(chosen.id);
      persistSave();
      applyNewlyPickedHexToActivePlayer(chosen.id);
    }
    if (hooks) {
      hooks.playPickupSound();
      hooks.showToast(`⚡ 已激活海克斯强化：【${chosen.name}】`);
    }
    updateCampaignTopHud();
    renderCampaignBottomHud();
    if (pendingHexTiers.length > 0 && saveData.hexRunIds.length < MAX_HEX_SLOTS) {
      openNextQueuedHexDraft();
    } else {
      pausedForHexDraft = false;
      currentHexChoices = [];
      const overlay = document.getElementById("hexDraftOverlay");
      if (overlay) overlay.classList.add("hidden");
    }
    return true;
  }

  function rerollHexCard(index) {
    if (!pausedForHexDraft || (saveData.hexRerolls || 0) <= 0) return false;
    if (index < 0 || index >= currentHexChoices.length) return false;
    const currentIds = currentHexChoices.map((c) => c.id);
    const targetTier = currentHexChoices[index] ? currentHexChoices[index].tier : currentHexDraftTier;
    const replacement = drawUniqueHexChoices(targetTier, 1, currentIds);
    if (replacement.length === 0) {
      if (hooks) hooks.showToast("当前符文池已无更多可替换词条");
      return false;
    }
    saveData.hexRerolls = Math.max(0, (saveData.hexRerolls || 0) - 1);
    persistSave();
    currentHexChoices[index] = replacement[0];
    if (hooks) hooks.playBounceSound();
    renderHexDraftModalUI();
    return true;
  }

  function resetHexBuildRun() {
    saveData.hexRunIds = [];
    saveData.hexRerolls = 3;
    persistSave();
    closeArmoryModal();
    if (hooks) {
      hooks.playPickupSound();
      hooks.showToast("⚡ 已清空本轮海克斯词条并重置 3 次重随，请重新构筑流派！");
    }
    startStage(currentStageNum || saveData.selectedStage || 1);
  }

  // ==================== UI 面板与实时改装预览台更新 ====================
  function updateStartScreenSummary() {}

  function updateCampaignTopHud() {
    const stagePill = document.getElementById("campaignStagePill");
    const coinsEl = document.getElementById("topCoinsValue");
    const hexCountEl = document.getElementById("topHexCount");
    if (stagePill) {
      const isBoss = Boolean(currentStageDef && currentStageDef.boss);
      stagePill.textContent = isBoss
        ? `💀 ${currentStageNum} / 20 BOSS`
        : `🚩 ${currentStageNum} / 20 关`;
      stagePill.title = currentStageDef ? `第 ${currentStageNum} 关：${currentStageDef.title}` : "";
      stagePill.classList.toggle("is-boss", isBoss);
    }
    if (coinsEl) {
      coinsEl.textContent = String(saveData.coins);
    }
    if (hexCountEl) {
      hexCountEl.textContent = String((saveData.hexRunIds || []).length);
    }
    updateStartScreenSummary();
  }

  function updateBossHud() {
    const bar = document.getElementById("bossHudBar");
    if (!bar) return;
    if (!active || !currentBoss || currentBoss.hp <= 0) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const nameEl = document.getElementById("bossNameLabel");
    const phaseEl = document.getElementById("bossPhaseTag");
    const numEl = document.getElementById("bossHpNumbers");
    const fillEl = document.getElementById("bossHpFill");

    if (nameEl) nameEl.textContent = `💀 ${currentBoss.name}`;
    if (phaseEl) phaseEl.classList.toggle("hidden", !currentBoss.enraged);
    const curHp = Math.max(0, Math.ceil(currentBoss.hp));
    if (numEl) numEl.textContent = `${curHp} / ${currentBoss.maxHp}`;
    if (fillEl) {
      const pct = Math.max(0, Math.min(100, (currentBoss.hp / currentBoss.maxHp) * 100));
      fillEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  let bossWarnTimer = null;
  function showBossWarningBanner(bossName) {
    const banner = document.getElementById("bossWarningBanner");
    const title = document.getElementById("warningBossTitle");
    if (!banner || !title) return;
    title.textContent = bossName;
    banner.classList.remove("hidden");
    clearTimeout(bossWarnTimer);
    bossWarnTimer = setTimeout(() => banner.classList.add("hidden"), 2100);
  }

  function renderCampaignBottomHud() {
    if (!active) return;
    const sb = document.getElementById("scoreboard");
    if (!sb || !player) return;

    let hpHtml = "";
    for (let i = 0; i < player.maxHp; i++) {
      hpHtml += `<span class="hp-pip ${i < player.hp ? "" : "empty"}"></span>`;
    }
    for (let s = 0; s < player.shields; s++) {
      hpHtml += `<span class="hp-pip shield-pip" title="圣盾护甲"></span>`;
    }

    const remaining = enemies.length + spawnQueue.length;
    const heBadge = hasHex("pri_apocalypse_he")
      ? `<span class="camp-lv-chip" style="color:#f472b6;border-color:rgba(244,114,182,0.5)" title="永久穿甲高爆弹">🔥∞</span>`
      : player.heShots > 0
        ? `<span class="camp-lv-chip" style="color:#fb923c;border-color:rgba(251,146,60,0.5)" title="剩余穿甲高爆弹">💥×${player.heShots}</span>`
        : "";
    const ownedHex = (saveData.hexRunIds || []).map((id) => HEX_AUGMENT_MAP.get(id)).filter(Boolean);
    const hexHudHtml =
      ownedHex.length > 0
        ? `<span class="camp-hex-icon-dock">${ownedHex
            .map((a) => `<span class="player-hex-mini tier-${a.tier}" title="${a.name}：${a.desc}">${a.icon}</span>`)
            .join("")}</span>`
        : "";
    sb.innerHTML = `
      <div class="camp-hud-visual">
        <span class="camp-hud-pill" title="装甲生命与圣盾">
          <span class="hp-hearts">${hpHtml}</span>
          <span>${player.hp}/${player.maxHp}</span>
          ${player.shields > 0 ? `<span style="color:#38bdf8">🛡️×${player.shields}</span>` : ""}
        </span>
        ${heBadge}
        <span class="camp-hud-pill threat" title="本关剩余敌坦">👾 ×<strong>${remaining}</strong></span>
        <span class="camp-lv-group">
          <span class="camp-lv-chip" title="武器火控等级">🔥Lv.${saveData.weaponLv}</span>
          <span class="camp-lv-chip" title="底盘装甲等级">🛡️Lv.${saveData.hullLv}</span>
          <span class="camp-lv-chip" title="战术核心等级">⚡Lv.${saveData.buffLv}</span>
        </span>
        ${hexHudHtml}
      </div>
    `;
  }

  function showCampaignSettlement(victory, clearBonus, firstClearBonus) {
    const overlay = document.getElementById("campaignSettlementOverlay");
    const card = document.getElementById("campSettlementCard");
    const badge = document.getElementById("campSettlementBadge");
    const title = document.getElementById("campSettlementTitle");
    const sub = document.getElementById("campSettlementSubtitle");
    const rewardBox = document.getElementById("campRewardBox");
    const nextBtn = document.getElementById("campNextStageBtn");
    const retryBtn = document.getElementById("campRetryBtn");
    if (!overlay) return;

    overlay.classList.remove("hidden");
    card.classList.remove("victory", "defeat");
    card.classList.add(victory ? "victory" : "defeat");

    if (victory) {
      const isFinal = currentStageNum === 20;
      badge.textContent = isFinal ? "CAMPAIGN CLEAR" : "STAGE CLEAR";
      title.textContent = isFinal ? "🏆 20关全通！" : `🏆 第 ${currentStageNum} 关通关`;
      sub.textContent = currentStageDef.boss ? `💀 ${currentStageDef.boss.name}` : "";
      const totalEarned = stageCoinsEarned + clearBonus + firstClearBonus;
      rewardBox.innerHTML = `
        <div class="loot-chips-row">
          <span class="loot-chip" title="击毁赏金">🎯 +${stageCoinsEarned}</span>
          <span class="loot-chip" title="通关赏金">🏆 +${clearBonus}</span>
          ${firstClearBonus > 0 ? `<span class="loot-chip" title="首通奖励">⭐ +${firstClearBonus}</span>` : ""}
          <span class="loot-chip gold-total" title="当前总战功币：${saveData.coins}">💰 +${totalEarned}</span>
        </div>
      `;
      nextBtn.classList.remove("hidden");
      nextBtn.textContent = currentStageNum < 20 ? `第 ${currentStageNum + 1} 关 ↵` : "再战终局 ↵";
      if (retryBtn) retryBtn.textContent = "↻ 重玩";
    } else {
      badge.textContent = "DESTROYED";
      title.textContent = "💥 战车损毁";
      sub.textContent = "";
      rewardBox.innerHTML = `
        <div class="loot-chips-row">
          <span class="loot-chip">🎯 本局缴获 +${stageCoinsEarned}</span>
          <span class="loot-chip gold-total">💰 可用 ${saveData.coins}</span>
        </div>
      `;
      nextBtn.classList.add("hidden");
      if (retryBtn) retryBtn.textContent = "↻ 重玩 ↵";
    }
  }

  function hideCampaignSettlement() {
    const overlay = document.getElementById("campaignSettlementOverlay");
    if (overlay) overlay.classList.add("hidden");
  }

  // ==================== 改装厂升级与 20 关选关中心 ====================
  function openArmoryModal() {
    pausedForArmory = true;
    hoveredUpgradeBranch = null;
    const modal = document.getElementById("armoryModal");
    if (modal) modal.classList.remove("hidden");
    renderArmoryModalUI();
  }

  function closeArmoryModal() {
    pausedForArmory = false;
    hoveredUpgradeBranch = null;
    const modal = document.getElementById("armoryModal");
    if (modal) modal.classList.add("hidden");
  }

  function applyLiveUpgradesToActivePlayer() {
    if (!player) return;
    const oldMax = player.maxHp;
    const hTier = UPGRADE_BRANCHES.hull.tiers[saveData.hullLv - 1];
    const bTier = UPGRADE_BRANCHES.buff.tiers[saveData.buffLv - 1];
    const targetMaxHp = computePlayerMaxHp(hTier);
    player.maxHp = targetMaxHp;
    if (targetMaxHp > oldMax) {
      player.hp += targetMaxHp - oldMax;
    }
    player.shields = Math.max(player.shields, computePlayerStartShields(bTier));
    renderCampaignBottomHud();
  }

  function renderArmoryModalUI() {
    const coinsText = document.getElementById("armoryCoinsText");
    const cardsEl = document.getElementById("upgradeCardsList");
    const gridEl = document.getElementById("stageSelectorGrid");
    const launchBtn = document.getElementById("launchSelectedStageBtn");
    const rankTitleEl = document.getElementById("previewTankTitle");
    const statsGridEl = document.getElementById("previewStatsGrid");
    const previewHintEl = document.getElementById("previewModeHint");
    const hexCountHintEl = document.getElementById("armoryHexCountHint");
    const hexListEl = document.getElementById("armoryHexList");
    if (!cardsEl || !gridEl) return;

    if (coinsText) coinsText.textContent = String(saveData.coins);

    const ownedHex = (saveData.hexRunIds || []).map((id) => HEX_AUGMENT_MAP.get(id)).filter(Boolean);
    if (hexCountHintEl) {
      hexCountHintEl.textContent = `${ownedHex.length}/${MAX_HEX_SLOTS} · 🎲×${saveData.hexRerolls || 0}`;
    }
    if (hexListEl) {
      hexListEl.classList.add("compact-grid");
      const unlockStages = [1, 2, 4, 7, 10, 13];
      let hexSlotsHtml = "";
      for (let i = 0; i < MAX_HEX_SLOTS; i++) {
        const a = ownedHex[i];
        if (a) {
          const chip0 = a.chips && a.chips[0] ? a.chips[0] : a.category;
          hexSlotsHtml += `
            <div class="armory-hex-item ${a.tier}" title="${a.desc}">
              <span class="armory-hex-icon">${a.icon}</span>
              <div>
                <div class="armory-hex-name">${a.name}</div>
                <div class="armory-hex-desc">${chip0}</div>
              </div>
            </div>
          `;
        } else {
          hexSlotsHtml += `<div class="armory-hex-slot-empty" title="进入第 ${unlockStages[i]} 关自动解锁三选一">⚡ 第 ${unlockStages[i]} 关</div>`;
        }
      }
      hexListEl.innerHTML = hexSlotsHtml;
    }

    renderArmoryPreviewHeaderOnly();

    // 渲染三大进化分支卡片（分段进度条 + 属性胶囊代替长段落）
    cardsEl.innerHTML = Object.entries(UPGRADE_BRANCHES)
      .map(([bKey, branch]) => {
        const curLv = saveData[branch.key];
        const curTier = branch.tiers[curLv - 1];
        const nextTier = curLv < 5 ? branch.tiers[curLv] : null;
        const cost = curLv < 5 ? branch.costs[curLv] : 0;
        const canAfford = nextTier && saveData.coins >= cost;

        let segsHtml = "";
        for (let i = 1; i <= 5; i++) {
          const cls = i <= curLv ? "filled" : i === curLv + 1 ? "preview-next" : "";
          segsHtml += `<span class="upgrade-seg-pip ${cls}"></span>`;
        }

        const curChips = curTier.desc
          .split(" · ")
          .map((s) => `<span class="upgrade-delta-chip">${s}</span>`)
          .join("");
        const nextVisualChip = nextTier
          ? `<span class="upgrade-delta-chip next-gain" title="${nextTier.modelDiff}">✨ 下一阶：${nextTier.name}</span>`
          : `<span class="upgrade-delta-chip next-gain">★ 终极满阶</span>`;

        return `
          <div class="upgrade-item-card" title="${nextTier ? nextTier.modelDiff : curTier.name}">
            <div class="upgrade-info-left">
              <div class="upgrade-title-line">
                <span class="upgrade-branch-name">${branch.title}</span>
                <span class="upgrade-seg-track">${segsHtml}</span>
                <span class="upgrade-lv-pips">Lv.${curLv}</span>
              </div>
              <div class="upgrade-delta-chips">
                ${curChips}
                ${nextVisualChip}
              </div>
            </div>
            <button
              class="upgrade-buy-btn ${!nextTier ? "maxed" : ""}"
              data-upgrade-branch="${bKey}"
              ${!nextTier || !canAfford ? "disabled" : ""}
            >
              ${nextTier ? `💰 ${cost}` : "MAX"}
            </button>
          </div>
        `;
      })
      .join("");

    cardsEl.querySelectorAll("[data-upgrade-branch]").forEach((btn) => {
      const bKey = btn.getAttribute("data-upgrade-branch");
      const card = btn.closest(".upgrade-item-card");
      if (card) {
        card.addEventListener("mouseenter", () => {
          const curLv = saveData[UPGRADE_BRANCHES[bKey].key];
          if (curLv < 5) {
            hoveredUpgradeBranch = bKey;
            renderArmoryPreviewHeaderOnly();
          }
        });
        card.addEventListener("mouseleave", () => {
          if (hoveredUpgradeBranch === bKey) {
            hoveredUpgradeBranch = null;
            renderArmoryPreviewHeaderOnly();
          }
        });
      }

      btn.addEventListener("click", () => {
        const branch = UPGRADE_BRANCHES[bKey];
        const curLv = saveData[branch.key];
        if (curLv >= 5) return;
        const cost = branch.costs[curLv];
        if (saveData.coins < cost) return;

        saveData.coins -= cost;
        saveData[branch.key] = curLv + 1;
        hoveredUpgradeBranch = null;
        persistSave();
        applyLiveUpgradesToActivePlayer();
        updateCampaignTopHud();
        if (hooks) {
          hooks.playPickupSound();
          hooks.showToast(`✨ ${branch.tiers[curLv].name}`);
        }
        renderArmoryModalUI();
      });
    });

    // 渲染 20 关选关网格
    gridEl.innerHTML = CAMPAIGN_STAGES.map((st) => {
      const unlocked = st.stage <= saveData.unlockedStage;
      const cleared = saveData.clearedStages.includes(st.stage);
      const selected = st.stage === saveData.selectedStage;
      const isBoss = Boolean(st.boss);
      const subIcon = !unlocked ? "🔒" : isBoss ? (cleared ? "💀★" : "💀") : cleared ? "★" : "·";
      return `
        <button
          class="stage-cell-btn ${isBoss ? "boss-stage" : ""} ${selected ? "selected-stage" : ""}"
          data-stage-num="${st.stage}"
          title="第 ${st.stage} 关：${st.title}"
          ${!unlocked ? "disabled" : ""}
        >
          <span>${st.stage}</span>
          <span class="stage-sub-icon">${subIcon}</span>
        </button>
      `;
    }).join("");

    gridEl.querySelectorAll("[data-stage-num]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const num = Number(btn.getAttribute("data-stage-num"));
        saveData.selectedStage = num;
        persistSave();
        renderArmoryModalUI();
      });
    });

    if (launchBtn) {
      const selDef = CAMPAIGN_STAGES[saveData.selectedStage - 1];
      launchBtn.textContent = `▶ 出击第 ${selDef.stage} 关${selDef.boss ? " 💀" : ""}`;
    }
  }

  function renderArmoryPreviewHeaderOnly() {
    const rankTitleEl = document.getElementById("previewTankTitle");
    const statsGridEl = document.getElementById("previewStatsGrid");
    const previewHintEl = document.getElementById("previewModeHint");
    const previewLevels = {
      weaponLv: saveData.weaponLv,
      hullLv: saveData.hullLv,
      buffLv: saveData.buffLv,
    };
    if (hoveredUpgradeBranch) {
      const k = UPGRADE_BRANCHES[hoveredUpgradeBranch].key;
      if (previewLevels[k] < 5) previewLevels[k]++;
    }
    if (previewHintEl) {
      previewHintEl.textContent = hoveredUpgradeBranch ? "✨ 下一阶变形预览" : "👁️ 悬停卡片预览变形";
      previewHintEl.style.color = hoveredUpgradeBranch ? "#4ade80" : "#94a3b8";
    }
    if (rankTitleEl) {
      rankTitleEl.textContent = getTankRankTitle(previewLevels.weaponLv, previewLevels.hullLv, previewLevels.buffLv);
    }
    const wT = UPGRADE_BRANCHES.weapon.tiers[previewLevels.weaponLv - 1];
    const hT = UPGRADE_BRANCHES.hull.tiers[previewLevels.hullLv - 1];
    const bT = UPGRADE_BRANCHES.buff.tiers[previewLevels.buffLv - 1];
    if (statsGridEl) {
      const volleyShots = previewLevels.weaponLv >= 4 ? 3 : previewLevels.weaponLv === 3 ? 2 : 1;
      const firePower = wT.dmg * volleyShots;
      const totalHp = computePlayerMaxHp(hT);
      const totalShield = computePlayerStartShields(bT);
      const hasAnyDrone = bT.hasDrone || hasHex("gld_twin_drones");
      const firePct = Math.min(100, Math.round((firePower / 6.6) * 100));
      const hpPct = Math.min(100, Math.round((totalHp / 12) * 100));
      const spdPct = Math.min(100, Math.round(((hT.speedMult - 0.85) / 0.45) * 100));
      const shdPct = Math.min(100, Math.round(((totalShield + (hasAnyDrone ? 1 : 0)) / 4) * 100));
      statsGridEl.innerHTML = `
        <div class="stat-mini-box">
          <span>🔥 火力 <strong>${firePower.toFixed(1)}</strong></span>
          <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${firePct}%"></div></div>
        </div>
        <div class="stat-mini-box">
          <span>🛡️ 装甲 <strong>${totalHp}</strong></span>
          <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${hpPct}%"></div></div>
        </div>
        <div class="stat-mini-box">
          <span>💨 机动 <strong>${Math.round(hT.speedMult * 100)}%</strong></span>
          <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${spdPct}%"></div></div>
        </div>
        <div class="stat-mini-box">
          <span>⚡ 护盾 <strong>${totalShield}${hasAnyDrone ? "+🛸" : ""}</strong></span>
          <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${shdPct}%"></div></div>
        </div>
      `;
    }
  }

  function resetAllUpgrades() {
    let refunded = 0;
    for (const branch of Object.values(UPGRADE_BRANCHES)) {
      const lv = saveData[branch.key];
      for (let i = 1; i < lv; i++) refunded += branch.costs[i];
      saveData[branch.key] = 1;
    }
    if (refunded <= 0) {
      if (hooks) hooks.showToast("当前所有装备均为初始等级 Lv.1");
      return;
    }
    saveData.coins += refunded;
    persistSave();
    applyLiveUpgradesToActivePlayer();
    updateCampaignTopHud();
    renderArmoryModalUI();
    if (hooks) hooks.showToast(`已重置改装并全额返还 💰 ${refunded} 战功币`);
  }

  // 实时绘制改装厂中的动态进化战车全息预览转盘
  function renderPreviewCanvases(nowMs) {
    const nowSec = nowMs / 1000;
    const armoryModal = document.getElementById("armoryModal");
    if (armoryModal && !armoryModal.classList.contains("hidden")) {
      const uc = document.getElementById("upgradePreviewCanvas");
      if (uc) {
        const uctx = uc.getContext("2d");
        uctx.clearRect(0, 0, uc.width, uc.height);

        uctx.save();
        uctx.translate(uc.width * 0.5, uc.height * 0.53);

        // 全息机库金属圆盘与反向双层刻度环
        const padGrad = uctx.createRadialGradient(0, 0, 12, 0, 0, 82);
        padGrad.addColorStop(0, "rgba(56, 189, 248, 0.24)");
        padGrad.addColorStop(0.65, "rgba(34, 197, 94, 0.10)");
        padGrad.addColorStop(1, "rgba(9, 14, 24, 0)");
        uctx.fillStyle = padGrad;
        uctx.beginPath();
        uctx.arc(0, 0, 82, 0, Math.PI * 2);
        uctx.fill();

        uctx.save();
        uctx.rotate(nowSec * 0.45);
        uctx.beginPath();
        uctx.arc(0, 0, 74, 0, Math.PI * 2);
        uctx.strokeStyle = "rgba(74, 222, 128, 0.48)";
        uctx.lineWidth = 2;
        uctx.setLineDash([8, 6]);
        uctx.stroke();
        uctx.restore();

        uctx.save();
        uctx.rotate(-nowSec * 0.3);
        uctx.beginPath();
        uctx.arc(0, 0, 62, 0, Math.PI * 2);
        uctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
        uctx.lineWidth = 1.5;
        uctx.setLineDash([4, 8]);
        uctx.stroke();
        uctx.restore();

        const previewLevels = {
          weaponLv: saveData.weaponLv,
          hullLv: saveData.hullLv,
          buffLv: saveData.buffLv,
        };
        if (hoveredUpgradeBranch) {
          const k = UPGRADE_BRANCHES[hoveredUpgradeBranch].key;
          if (previewLevels[k] < 5) previewLevels[k]++;
        }
        const bT = UPGRADE_BRANCHES.buff.tiers[previewLevels.buffLv - 1];

        uctx.scale(2.2, 2.2);
        drawEvolvedPlayerTank(
          uctx,
          {
            x: 0,
            y: 0,
            ba: Math.sin(nowSec * 0.7) * 0.22,
            ta: Math.sin(nowSec * 1.5) * 0.55,
            isMoving: true,
            shields: bT.startShields,
          },
          previewLevels,
          nowSec,
          false
        );
        uctx.restore();
      }
    }
  }

  // ==================== 对外导出接口 ====================
  window.TankCampaign = {
    init(bridgeHooks) {
      hooks = bridgeHooks;
      updateStartScreenSummary();

      const closeArmoryBtn = document.getElementById("closeArmoryBtn");
      const resetUpgradesBtn = document.getElementById("resetUpgradesBtn");
      const resetHexRunBtn = document.getElementById("resetHexRunBtn");
      const launchSelectedBtn = document.getElementById("launchSelectedStageBtn");
      const openArmoryBtn = document.getElementById("openArmoryBtn");
      const openHexDeckBtn = document.getElementById("openHexDeckBtn");
      const retryStageBtn = document.getElementById("retryStageBtn");
      const campNextStageBtn = document.getElementById("campNextStageBtn");
      const campOpenArmoryBtn = document.getElementById("campOpenArmoryBtn");
      const campRetryBtn = document.getElementById("campRetryBtn");
      const hexCardsRow = document.getElementById("hexCardsRow");

      if (closeArmoryBtn) closeArmoryBtn.addEventListener("click", () => { closeArmoryBtn.blur(); closeArmoryModal(); });
      if (resetUpgradesBtn) resetUpgradesBtn.addEventListener("click", () => { resetUpgradesBtn.blur(); resetAllUpgrades(); });
      if (resetHexRunBtn) resetHexRunBtn.addEventListener("click", () => { resetHexRunBtn.blur(); resetHexBuildRun(); });
      if (openArmoryBtn) openArmoryBtn.addEventListener("click", () => { openArmoryBtn.blur(); openArmoryModal(); });
      if (openHexDeckBtn) {
        openHexDeckBtn.addEventListener("click", () => {
          openHexDeckBtn.blur();
          if (pausedForHexDraft) return;
          openArmoryModal();
        });
      }
      if (hexCardsRow) {
        hexCardsRow.addEventListener("click", (ev) => {
          if (!active || !pausedForHexDraft) return;
          const rerollBtn = ev.target.closest("[data-hex-reroll]");
          if (rerollBtn) {
            ev.stopPropagation();
            rerollHexCard(Number(rerollBtn.getAttribute("data-hex-reroll")));
            return;
          }
          const pickBtn = ev.target.closest("[data-hex-pick]");
          if (pickBtn) {
            ev.stopPropagation();
            pickHexCard(Number(pickBtn.getAttribute("data-hex-pick")));
            return;
          }
          const cardEl = ev.target.closest("[data-hex-card-index]");
          if (cardEl) {
            pickHexCard(Number(cardEl.getAttribute("data-hex-card-index")));
          }
        });
      }
      if (retryStageBtn) {
        retryStageBtn.addEventListener("click", () => {
          retryStageBtn.blur();
          if (hooks && hooks.ensureCampaignModeActive) {
            hooks.ensureCampaignModeActive(currentStageNum);
          } else {
            startStage(currentStageNum);
          }
        });
      }

      if (launchSelectedBtn) {
        launchSelectedBtn.addEventListener("click", () => {
          launchSelectedBtn.blur();
          closeArmoryModal();
          if (hooks && hooks.ensureCampaignModeActive) {
            hooks.ensureCampaignModeActive(saveData.selectedStage);
          } else {
            startStage(saveData.selectedStage);
          }
        });
      }

      if (campNextStageBtn) {
        campNextStageBtn.addEventListener("click", () => {
          campNextStageBtn.blur();
          const nextNum = Math.min(20, currentStageNum + 1);
          if (hooks && hooks.ensureCampaignModeActive) {
            hooks.ensureCampaignModeActive(nextNum);
          } else {
            startStage(nextNum);
          }
        });
      }
      if (campOpenArmoryBtn) {
        campOpenArmoryBtn.addEventListener("click", () => {
          campOpenArmoryBtn.blur();
          openArmoryModal();
        });
      }
      if (campRetryBtn) {
        campRetryBtn.addEventListener("click", () => {
          campRetryBtn.blur();
          if (hooks && hooks.ensureCampaignModeActive) {
            hooks.ensureCampaignModeActive(currentStageNum);
          } else {
            startStage(currentStageNum);
          }
        });
      }
    },
    enterCampaign(stageNum = null) {
      active = true;
      const target = stageNum || saveData.unlockedStage || 1;
      startStage(target);
    },
    exitCampaign() {
      active = false;
      pausedForArmory = false;
      pausedForHexDraft = false;
      pendingHexTiers = [];
      currentHexChoices = [];
      stageSettled = false;
      bullets = [];
      hexMines = [];
      enemies = [];
      spawnQueue = [];
      currentBoss = null;
      hideCampaignSettlement();
      const hexOverlay = document.getElementById("hexDraftOverlay");
      const bossBar = document.getElementById("bossHudBar");
      const warnBanner = document.getElementById("bossWarningBanner");
      if (hexOverlay) hexOverlay.classList.add("hidden");
      if (bossBar) bossBar.classList.add("hidden");
      if (warnBanner) warnBanner.classList.add("hidden");
      updateStartScreenSummary();
    },
    isActive() {
      return active;
    },
    isSettled() {
      return stageSettled;
    },
    isHexDraftOpen() {
      return active && pausedForHexDraft;
    },
    pickHexCard,
    rerollHexCard,
    resetHexBuildRun,
    triggerEnterKeyNext() {
      if (!active || pausedForArmory || pausedForHexDraft || !stageSettled || !player) return false;
      if (player.hp > 0) {
        startStage(Math.min(20, currentStageNum + 1));
        return true;
      }
      startStage(currentStageNum);
      return true;
    },
    openArmoryModal,
    closeArmoryModal,
    step,
    render,
    renderPreviewCanvases,
    getStages: () => CAMPAIGN_STAGES,
    getSaveData: () => saveData,
    getHexPool: () => HEX_AUGMENTS,
    getPlayerCenter: () =>
      active && player && player.hp > 0 && !pausedForArmory && !pausedForHexDraft && !stageSettled
        ? { x: player.x, y: player.y }
        : null,
  };
})();
