(() => {
  "use strict";

  let ARENA_W = 1584;
  let ARENA_H = 720;
  const CELL_SIZE = 72;

  // 与服务端严格一致的物理常量（用于多人模式 0ms 客户端移动与道具拾取预测）
  const TANK_RADIUS = 15.5;
  const WALL_THICKNESS = 2.5;
  const TANK_SPEED = 178.0;
  const SPEED_BOOST_MULT = 1.38;
  const TANK_TURN_SPEED = 11.0;
  const DASH_DURATION_SEC = 0.18;
  const DASH_COOLDOWN_SEC = 3.5;
  const DASH_SPEED_MULT = 2.85;
  const HE_SPEED_MULT = 1.32;
  const CRATE_HALF = 22.0;
  const BARREL_RADIUS = 13.5;
  const POWERUP_RADIUS = 14.0;
  const BULLET_RADIUS = 4.2;
  const BULLET_SPEED = 325.0;
  const BULLET_MAX_BOUNCES = 6;
  const FIRE_COOLDOWN_MS = 240;
  const MAX_BULLETS_PER_TANK = 5;

  const PALETTES = {
    green: {
      bodyHi: "#86EFAC",
      body: "#38C61D",
      bodyLo: "#166534",
      track: "#2B332C",
      fender: "#2EA818",
      turretHi: "#A7F3D0",
      turret: "#4ADE33",
      barrel: "#334155",
      detail: "#14532D",
      tracer: "#4ADE80",
      glow: "rgba(74, 222, 128, 0.42)",
    },
    gray: {
      bodyHi: "#CBD5E1",
      body: "#64748B",
      bodyLo: "#334155",
      track: "#27272A",
      fender: "#475569",
      turretHi: "#E2E8F0",
      turret: "#78879B",
      barrel: "#334155",
      detail: "#1E293B",
      tracer: "#FBBF24",
      glow: "rgba(251, 191, 36, 0.40)",
    },
    blue: {
      bodyHi: "#7DD3FC",
      body: "#0284C7",
      bodyLo: "#0C4A6E",
      track: "#1E293B",
      fender: "#0369A1",
      turretHi: "#BAE6FD",
      turret: "#38BDF8",
      barrel: "#334155",
      detail: "#082F49",
      tracer: "#38BDF8",
      glow: "rgba(56, 189, 248, 0.44)",
    },
    orange: {
      bodyHi: "#FDBA74",
      body: "#EA580C",
      bodyLo: "#7C2D12",
      track: "#292524",
      fender: "#C2410C",
      turretHi: "#FED7AA",
      turret: "#F97316",
      barrel: "#334155",
      detail: "#431407",
      tracer: "#FB923C",
      glow: "rgba(251, 146, 60, 0.44)",
    },
    purple: {
      bodyHi: "#DDD6FE",
      body: "#7C3AED",
      bodyLo: "#4C1D95",
      track: "#272235",
      fender: "#6D28D9",
      turretHi: "#EDE9FE",
      turret: "#8B5CF6",
      barrel: "#334155",
      detail: "#2E1065",
      tracer: "#C084FC",
      glow: "rgba(192, 132, 252, 0.44)",
    },
  };

  const POWERUP_META = {
    shield: {
      aura: "rgba(29, 122, 226, 0.36)",
      spark: "#38BDF8",
      toast: "获得圣盾护甲！可抵挡一次致命伤害",
      src: "/icons/shield.svg",
    },
    speed: {
      aura: "rgba(245, 159, 0, 0.38)",
      spark: "#FBBF24",
      toast: "获得氮气涡轮！移动速度大幅提升",
      src: "/icons/speed.svg",
    },
    spread: {
      aura: "rgba(238, 75, 43, 0.36)",
      spark: "#FB7185",
      toast: "获得三联散射炮！",
      src: "/icons/spread.svg",
    },
    laser: {
      aura: "rgba(214, 41, 118, 0.36)",
      spark: "#F472B6",
      toast: "获得光学激光瞄准镜！",
      src: "/icons/laser.svg",
    },
    emp: {
      aura: "rgba(99, 102, 241, 0.42)",
      spark: "#67E8F9",
      toast: "释放电磁脉冲 EMP！范围内敌坦碎盾并瘫痪熄火",
      src: "/icons/emp.svg",
    },
    he: {
      aura: "rgba(239, 68, 68, 0.40)",
      spark: "#FB923C",
      toast: "装填穿甲高爆弹！一击贯穿木箱并触发范围破片爆轰",
      src: "/icons/he.svg",
    },
  };

  // 预加载精细矢量技能图标精灵
  const SKILL_IMAGES = {};
  for (const [kind, info] of Object.entries(POWERUP_META)) {
    const img = new Image();
    img.src = info.src;
    SKILL_IMAGES[kind] = img;
  }

  // ==================== DOM 引用 ====================
  const startScreen = document.getElementById("startScreen");
  const startBgCanvas = document.getElementById("startBgCanvas");
  const startBgCtx = startBgCanvas ? startBgCanvas.getContext("2d") : null;
  const startBgmBtn = document.getElementById("startBgmBtn");
  const topBgmBtn = document.getElementById("topBgmBtn");
  const namePromptModal = document.getElementById("namePromptModal");
  const playerNameModalInput = document.getElementById("playerNameModalInput");
  const playerNameError = document.getElementById("playerNameError");
  const confirmNameModalBtn = document.getElementById("confirmNameModalBtn");
  const cancelNameModalBtn = document.getElementById("cancelNameModalBtn");
  const closeNameModalBtn = document.getElementById("closeNameModalBtn");
  const appShell = document.getElementById("appShell");
  const enterMultiBtn = document.getElementById("enterMultiBtn");
  const enterCampaignBtn = document.getElementById("enterCampaignBtn");
  const backToMenuBtn = document.getElementById("backToMenuBtn");
  const multiTopControls = document.getElementById("multiTopControls");
  const campaignTopControls = document.getElementById("campaignTopControls");

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const fpsValueEl = document.getElementById("fpsValue");
  const campFpsValueEl = document.getElementById("campFpsValue");
  const topPingValueEl = document.getElementById("topPingValue");
  const roomCodeBtn = document.getElementById("roomCodeBtn");
  const roomCodeText = document.getElementById("roomCodeText");
  const multiHexBadgeBtn = document.getElementById("multiHexBadgeBtn");
  const restartGameBtn = document.getElementById("restartGameBtn");
  const inviteBtn = document.getElementById("inviteBtn");

  const soloBanner = document.getElementById("soloBanner");
  const openLobbyRoomsBtn = document.getElementById("openLobbyRoomsBtn");
  const quick2v2Btn = document.getElementById("quick2v2Btn");
  const quickFfaBtn = document.getElementById("quickFfaBtn");
  const roundToast = document.getElementById("roundToast");
  const copyToast = document.getElementById("copyToast");

  // 多人结算面板 DOM
  const settlementOverlay = document.getElementById("settlementOverlay");
  const settlementCard = document.getElementById("settlementCard");
  const settlementBadge = document.getElementById("settlementBadge");
  const settlementTitle = document.getElementById("settlementTitle");
  const settlementSubtitle = document.getElementById("settlementSubtitle");
  const settlementScoreSummary = document.getElementById("settlementScoreSummary");
  const settlementPlayerList = document.getElementById("settlementPlayerList");
  const hostSettlementBtns = document.getElementById("hostSettlementBtns");
  const guestSettlementWait = document.getElementById("guestSettlementWait");
  const nextRoundBtn = document.getElementById("nextRoundBtn");
  const settlementRestartBtn = document.getElementById("settlementRestartBtn");

  const roomModal = document.getElementById("roomModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const activeRoomCountText = document.getElementById("activeRoomCountText");
  const refreshRoomsBtn = document.getElementById("refreshRoomsBtn");
  const createNewRoomBtn = document.getElementById("createNewRoomBtn");
  const activeRoomsListEl = document.getElementById("activeRoomsList");
  const mqttClusterSection = document.getElementById("mqttClusterSection");
  const cloudStatusBadge = document.getElementById("cloudStatusBadge");
  const clusterGlobalBtn = document.getElementById("clusterGlobalBtn");
  const clusterCnBtn = document.getElementById("clusterCnBtn");
  const inviteLinkInput = document.getElementById("inviteLinkInput");
  const copyInviteBtn = document.getElementById("copyInviteBtn");
  const networkHintText = document.getElementById("networkHintText");

  const nicknameInput = document.getElementById("nicknameInput");
  const targetRoomInput = document.getElementById("targetRoomInput");
  const targetServerInput = document.getElementById("targetServerInput");
  const joinRoomBtn = document.getElementById("joinRoomBtn");

  const modeTeamBtn = document.getElementById("modeTeamBtn");
  const modeFfaBtn = document.getElementById("modeFfaBtn");
  const switchTeamBtn = document.getElementById("switchTeamBtn");
  const newMapBtn = document.getElementById("newMapBtn");
  const resetScoreBtn = document.getElementById("resetScoreBtn");
  const soundToggleBtn = document.getElementById("soundToggleBtn");
  const multiHexToggleBtn = document.getElementById("multiHexToggleBtn");
  const multiHexResetBtn = document.getElementById("multiHexResetBtn");

  // 多人海克斯大乱斗同步抽卡 DOM
  const hexDraftOverlayEl = document.getElementById("hexDraftOverlay");
  const hexDraftTierBadgeEl = document.getElementById("hexDraftTierBadge");
  const hexDraftTitleEl = document.getElementById("hexDraftTitle");
  const hexDraftSubtitleEl = document.getElementById("hexDraftSubtitle");
  const hexDraftTimerWrapEl = document.getElementById("hexDraftTimerBarWrap");
  const hexDraftTimerFillEl = document.getElementById("hexDraftTimerFill");
  const hexDraftTimerTextEl = document.getElementById("hexDraftTimerText");
  const hexDraftLockBarEl = document.getElementById("hexDraftLockStatusBar");
  const hexCardsRowEl = document.getElementById("hexCardsRow");
  const hexOwnedPreviewBarEl = document.getElementById("hexOwnedPreviewBar");

  const MULTI_HEX_META = {
    sil_ricochet: { tier: "silver", icon: "🎯", tag: "弹道", name: "弹射几何学", chips: ["↩️ 弹射 +4", "⚡ 弹速 +10%/次"], shortDesc: "撞墙多次折射且越弹越快", desc: "反弹次数 +4，每次撞墙反弹后弹速 +10%（最高叠 4 层）" },
    sil_turbo_dash: { tier: "silver", icon: "💨", tag: "机动", name: "氮气尾流", chips: ["⏱️ 冲刺CD -32%", "💨 极速 1.5s"], shortDesc: "冲刺更快就绪，落地爆发极速", desc: "战术冲刺冷却缩短 32%，冲刺结束获 1.5 秒涡轮极速" },
    sil_scavenger: { tier: "silver", icon: "🧰", tag: "补给", name: "战场拾荒者", chips: ["⚡ 秒刷冲刺", "🛡️ 拾取赠盾"], shortDesc: "吃道具刷新冲刺并获加速护盾", desc: "拾取任意道具重置冲刺冷却，并获 2.2 秒加速与短暂圣盾" },
    sil_overclock: { tier: "silver", icon: "⚙️", tag: "火力", name: "超频装弹机", chips: ["🔥 射速 +28%", "💣 弹仓 +2"], shortDesc: "装填提速且同屏子弹上限 +2", desc: "主炮射击冷却 -22%，同时在场炮弹上限 +2（5→7 发）" },
    sil_aegis_plating: { tier: "silver", icon: "🛡️", tag: "防御", name: "反应圣盾装甲", chips: ["🛡️ 开局 +1盾", "✨ 上限 2层"], shortDesc: "每局自带圣盾，最高可叠双盾", desc: "每小局开局自带 1 层圣盾，圣盾上限提升至 2 层" },
    sil_amphibious: { tier: "silver", icon: "🌊", tag: "地形", name: "两栖气垫底盘", chips: ["🌊 自由渡河", "💨 水上 +20%"], shortDesc: "无视浅滩阻碍，涉水高速突袭", desc: "战车可直接跨越水域障碍，处于水面时移速 +20%" },
    gld_dash_mine: { tier: "gold", icon: "💣", tag: "陷阱", name: "冲刺诡雷轨迹", chips: ["💣 布雷 ×2", "💥 近身引爆"], shortDesc: "冲刺沿途留雷，敌坦靠近即爆", desc: "冲刺路径布下 2 枚高爆诡雷，敌坦靠近或 3 秒后引爆杀敌" },
    gld_split_wall: { tier: "gold", icon: "✨", tag: "弹道", name: "分裂跳弹", chips: ["✨ 撞墙一分三", "±20° 散射"], shortDesc: "主炮首次撞墙分裂出 2 枚副弹", desc: "主炮首次撞墙反弹时，额外分裂出 2 枚 ±20° 散射穿甲弹" },
    gld_emp_aegis: { tier: "gold", icon: "⚡", tag: "反制", name: "电磁反击护盾", chips: ["⚡ 碎盾EMP", "🚫 瘫痪 2.0s"], shortDesc: "圣盾被破自动清弹并瘫痪周围", desc: "圣盾破碎瞬间释放 240px EMP，清空敌弹并瘫痪敌坦 2 秒" },
    gld_bush_phantom: { tier: "gold", icon: "🌿", tag: "刺客", name: "丛林幽灵伏击", chips: ["🔥 射速 +30%", "💥 免费高爆弹"], shortDesc: "进出草丛免费连射穿甲高爆弹", desc: "草丛内及出草 1.8s 内射速 +30%，主炮免费升格为穿甲高爆弹" },
    gld_vampiric_shield: { tier: "gold", icon: "🩸", tag: "收割", name: "嗜血圣盾核心", chips: ["🩸 击杀 +1盾", "⚡ 秒刷冲刺"], shortDesc: "击杀敌坦立即叠盾并刷新冲刺", desc: "每次击毁敌坦立即获 1 层圣盾（上限 2 层）并刷新冲刺冷却" },
    gld_twin_drone: { tier: "gold", icon: "🛸", tag: "召唤", name: "自律浮游僚机", chips: ["🛸 黄金僚机", "🔫 自动索敌"], shortDesc: "环绕激光僚机自动索敌射击", desc: "外围环绕黄金浮游僚机，每 1.45s 向视野内敌坦自动发射激光弹" },
    pri_titan_colossus: { tier: "prismatic", icon: "👑", tag: "重装", name: "泰坦巨像化", chips: ["🛡️ 开局双盾", "🚜 冲刺碾杀"], shortDesc: "巨型化碾碎木箱，冲刺撞爆敌坦", desc: "体型 +22%、开局双层圣盾，平推碎箱，冲刺撞击直接碾毁无盾敌坦" },
    pri_bullet_waltz: { tier: "prismatic", icon: "🎆", tag: "弹幕", name: "弹幕圆舞曲", chips: ["🎆 每4发触发", "💠 8发环状磁轨"], shortDesc: "每第 4 炮向四周齐射超导弹幕", desc: "每第 4 次开火向四周环状齐射 8 枚超导磁轨弹幕" },
    pri_chain_collapse: { tier: "prismatic", icon: "☢️", tag: "爆破", name: "链式湮灭反应", chips: ["☢️ 击杀殉爆", "💥 125px 连环"], shortDesc: "击毁敌坦原地大爆炸连锁清场", desc: "被击毁的敌坦原地 125px 剧烈殉爆，炸毁木箱并连锁杀伤旁侧敌坦" },
    pri_phase_blink: { tier: "prismatic", icon: "🌀", tag: "机动", name: "相位跃迁引擎", chips: ["🧱 穿墙冲刺", "💥 落地震杀"], shortDesc: "冲刺无视内墙，落地震波杀敌", desc: "冲刺升格为无视内墙与障碍物的穿墙跃迁，落地迸发 120px 致命震波" },
    pri_apocalypse_he: { tier: "prismatic", icon: "🔥", tag: "火力", name: "天启高爆改装", chips: ["💥 永久高爆弹", "⭕ 爆炸 +30%"], shortDesc: "主炮永久穿箱高爆且爆破扩围", desc: "主炮永久发射穿甲高爆弹（贯箱破片溅射），爆炸半径扩大 30%" },
    pri_time_overdrive: { tier: "prismatic", icon: "⏳", tag: "掌控", name: "超导时间裂隙", chips: ["🔥 射速 ×2", "💨 移速 +30%", "⚡ 杀敌返CD"], shortDesc: "冲刺后双倍射速，杀敌返冲刺", desc: "冲刺后 2.4s 射速翻倍、移速 +30%，击杀敌坦立即返还 75% 冲刺冷却" },
  };

  const playerCountText = document.getElementById("playerCountText");
  const pingText = document.getElementById("pingText");
  const playerListEl = document.getElementById("playerList");
  const scoreboardEl = document.getElementById("scoreboard");

  // ==================== 当前激活的游戏大模式 ====================
  // "start" (启动主界面) | "multiplayer" (多人联机模式) | "campaign" (单人闯关模式)
  let activeAppMode = "start";

  // ==================== Web Audio 音效与多轨合成背景音乐 (BGM) ====================
  let audioCtx = null;
  let soundEnabled = true;
  let bgmEnabled = true;
  try {
    const savedBgm = window.localStorage.getItem("tank_fight_bgm_v1");
    if (savedBgm === "0") bgmEnabled = false;
  } catch (_) {}

  let bgmMasterGain = null;
  let bgmSnareBuffer = null;
  let bgmTimerId = null;
  let bgmStepIndex = 0;
  let bgmNextStepTime = 0;
  const BGM_STEP_SEC = 60 / 132 / 4; // 132 BPM 十六分音符步进

  // 8小节（128步）热血装甲进行曲旋律表：[起始步, 持续步数, MIDI音高]
  const BGM_MELODY_NOTES = [
    [0, 3, 74], [3, 1, 74], [4, 2, 77], [6, 2, 74], [8, 4, 81], [12, 2, 79], [14, 2, 77],
    [16, 3, 77], [19, 1, 77], [20, 2, 79], [22, 2, 77], [24, 4, 74], [28, 4, 72],
    [32, 3, 70], [35, 1, 72], [36, 2, 74], [38, 2, 77], [40, 4, 79], [44, 2, 77], [46, 2, 76],
    [48, 3, 76], [51, 1, 77], [52, 2, 76], [54, 2, 73], [56, 6, 69],
    [64, 2, 74], [66, 2, 77], [68, 4, 81], [72, 2, 82], [74, 2, 81], [76, 2, 79], [78, 2, 77],
    [80, 4, 79], [84, 4, 77], [88, 2, 76], [90, 2, 77], [92, 4, 74],
    [96, 2, 70], [98, 2, 74], [100, 4, 79], [104, 2, 77], [106, 2, 76], [108, 2, 74], [110, 2, 73],
    [112, 6, 74], [118, 2, 69], [120, 6, 74],
  ];
  const BGM_MELODY_MAP = new Map(BGM_MELODY_NOTES.map(([st, dur, midi]) => [st, [dur, midi]]));

  // 16个半小节（每8步切换一次和声根音与琶音和弦）：Dm - Bb - Gm/C - A7 | Dm - Bb/F - Gm/Bb - A7/Dm
  const BGM_CHORD_BLOCKS = [
    { bass: 38, arp: [62, 65, 69] },
    { bass: 38, arp: [62, 65, 69] },
    { bass: 34, arp: [58, 62, 65] },
    { bass: 34, arp: [58, 62, 65] },
    { bass: 31, arp: [55, 58, 62] },
    { bass: 36, arp: [60, 64, 67] },
    { bass: 33, arp: [57, 61, 64] },
    { bass: 33, arp: [57, 61, 67] },
    { bass: 38, arp: [62, 65, 69] },
    { bass: 38, arp: [62, 69, 74] },
    { bass: 34, arp: [58, 62, 65] },
    { bass: 41, arp: [60, 65, 69] },
    { bass: 31, arp: [55, 58, 62] },
    { bass: 34, arp: [58, 62, 67] },
    { bass: 33, arp: [57, 61, 64] },
    { bass: 38, arp: [62, 65, 69] },
  ];

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function getOrCreateAudioCtx() {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && !bgmMasterGain) {
        bgmMasterGain = audioCtx.createGain();
        bgmMasterGain.gain.value = bgmEnabled ? 0.25 : 0.0001;
        bgmMasterGain.connect(audioCtx.destination);
      }
    } catch (_) {
      return null;
    }
    return audioCtx;
  }

  function syncBgmGainTarget() {
    if (!audioCtx || !bgmMasterGain) return;
    try {
      const now = audioCtx.currentTime;
      const target = !bgmEnabled ? 0.0001 : activeAppMode === "start" ? 0.26 : 0.15;
      bgmMasterGain.gain.cancelScheduledValues(now);
      bgmMasterGain.gain.setTargetAtTime(target, now, 0.08);
    } catch (_) {}
  }

  function updateBgmButtonsUI() {
    const icon = bgmEnabled ? "🎵" : "🔇";
    const tip = bgmEnabled ? "背景音乐: 开（点击静音）" : "背景音乐: 关（点击开启）";
    if (startBgmBtn) {
      startBgmBtn.textContent = icon;
      startBgmBtn.title = tip;
    }
    if (topBgmBtn) {
      topBgmBtn.textContent = icon;
      topBgmBtn.title = tip;
    }
  }

  function ensureSnareBuffer(ac) {
    if (bgmSnareBuffer) return bgmSnareBuffer;
    const len = Math.floor(ac.sampleRate * 0.12);
    bgmSnareBuffer = ac.createBuffer(1, len, ac.sampleRate);
    const ch = bgmSnareBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.032));
    }
    return bgmSnareBuffer;
  }

  function scheduleBgmStep(ac, step, when) {
    const block = BGM_CHORD_BLOCKS[Math.floor(step / 8) % BGM_CHORD_BLOCKS.length];
    const sub = step % 16;

    // 1. 低音合成贝斯（八度推进律动）
    if (step % 2 === 0) {
      const octaveUp = step % 4 === 2 ? 12 : 0;
      const osc = ac.createOscillator();
      const flt = ac.createBiquadFilter();
      const g = ac.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(midiToFreq(block.bass + octaveUp), when);
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(380, when);
      g.gain.setValueAtTime(0.26, when);
      g.gain.exponentialRampToValueAtTime(0.008, when + BGM_STEP_SEC * 1.85);
      osc.connect(flt);
      flt.connect(g);
      g.connect(bgmMasterGain);
      osc.start(when);
      osc.stop(when + BGM_STEP_SEC * 1.9);
    }

    // 2. 战术琶音铺底
    const arpMidi = block.arp[step % block.arp.length];
    const arpOsc = ac.createOscillator();
    const arpGain = ac.createGain();
    arpOsc.type = "triangle";
    arpOsc.frequency.setValueAtTime(midiToFreq(arpMidi), when);
    arpGain.gain.setValueAtTime(0.065, when);
    arpGain.gain.exponentialRampToValueAtTime(0.003, when + BGM_STEP_SEC * 0.92);
    arpOsc.connect(arpGain);
    arpGain.connect(bgmMasterGain);
    arpOsc.start(when);
    arpOsc.stop(when + BGM_STEP_SEC * 0.95);

    // 3. 主旋律铜管/芯片合成音色
    const mel = BGM_MELODY_MAP.get(step);
    if (mel) {
      const [durSteps, midi] = mel;
      const durSec = durSteps * BGM_STEP_SEC * 0.92;
      const freq = midiToFreq(midi);
      const lead1 = ac.createOscillator();
      const lead2 = ac.createOscillator();
      const leadFilter = ac.createBiquadFilter();
      const leadGain = ac.createGain();
      lead1.type = "square";
      lead2.type = "triangle";
      lead1.frequency.setValueAtTime(freq, when);
      lead2.frequency.setValueAtTime(freq * 1.003, when);
      leadFilter.type = "lowpass";
      leadFilter.frequency.setValueAtTime(2200, when);
      leadGain.gain.setValueAtTime(0.002, when);
      leadGain.gain.linearRampToValueAtTime(0.18, when + 0.012);
      leadGain.gain.exponentialRampToValueAtTime(0.008, when + durSec);
      lead1.connect(leadFilter);
      lead2.connect(leadFilter);
      leadFilter.connect(leadGain);
      leadGain.connect(bgmMasterGain);
      lead1.start(when);
      lead2.start(when);
      lead1.stop(when + durSec + 0.02);
      lead2.stop(when + durSec + 0.02);
    }

    // 4. 鼓组：底鼓 + 军鼓 + 踩镲
    if (sub === 0 || sub === 6 || sub === 8) {
      const kick = ac.createOscillator();
      const kg = ac.createGain();
      kick.type = "sine";
      kick.frequency.setValueAtTime(132, when);
      kick.frequency.exponentialRampToValueAtTime(38, when + 0.09);
      kg.gain.setValueAtTime(0.38, when);
      kg.gain.exponentialRampToValueAtTime(0.005, when + 0.1);
      kick.connect(kg);
      kg.connect(bgmMasterGain);
      kick.start(when);
      kick.stop(when + 0.105);
    }
    if (sub === 4 || sub === 12) {
      const sn = ac.createBufferSource();
      sn.buffer = ensureSnareBuffer(ac);
      const sf = ac.createBiquadFilter();
      sf.type = "bandpass";
      sf.frequency.setValueAtTime(1450, when);
      const sg = ac.createGain();
      sg.gain.setValueAtTime(0.22, when);
      sg.gain.exponentialRampToValueAtTime(0.005, when + 0.11);
      sn.connect(sf);
      sf.connect(sg);
      sg.connect(bgmMasterGain);
      sn.start(when);
    } else if (sub % 2 === 1) {
      const hh = ac.createBufferSource();
      hh.buffer = ensureSnareBuffer(ac);
      const hf = ac.createBiquadFilter();
      hf.type = "highpass";
      hf.frequency.setValueAtTime(5200, when);
      const hg = ac.createGain();
      hg.gain.setValueAtTime(0.05, when);
      hg.gain.exponentialRampToValueAtTime(0.002, when + 0.035);
      hh.connect(hf);
      hf.connect(hg);
      hg.connect(bgmMasterGain);
      hh.start(when);
      hh.stop(when + 0.04);
    }
  }

  function startBgmScheduler() {
    if (!bgmEnabled) return;
    const ac = getOrCreateAudioCtx();
    if (!ac) return;
    if (ac.state === "suspended") {
      ac.resume().catch(() => {});
    }
    syncBgmGainTarget();
    if (bgmTimerId !== null) return;
    bgmNextStepTime = ac.currentTime + 0.04;
    bgmTimerId = setInterval(() => {
      try {
        if (!bgmEnabled || !audioCtx || audioCtx.state !== "running") return;
        if (bgmNextStepTime < audioCtx.currentTime - 0.2) {
          bgmNextStepTime = audioCtx.currentTime + 0.02;
        }
        while (bgmNextStepTime < audioCtx.currentTime + 0.14) {
          scheduleBgmStep(audioCtx, bgmStepIndex, bgmNextStepTime);
          bgmStepIndex = (bgmStepIndex + 1) % 128;
          bgmNextStepTime += BGM_STEP_SEC;
        }
      } catch (_) {}
    }, 40);
  }

  function stopBgmScheduler() {
    if (bgmTimerId !== null) {
      clearInterval(bgmTimerId);
      bgmTimerId = null;
    }
    syncBgmGainTarget();
  }

  function toggleBgm() {
    bgmEnabled = !bgmEnabled;
    try {
      window.localStorage.setItem("tank_fight_bgm_v1", bgmEnabled ? "1" : "0");
    } catch (_) {}
    updateBgmButtonsUI();
    if (bgmEnabled) {
      startBgmScheduler();
    } else {
      stopBgmScheduler();
    }
  }

  function playUiHoverTick() {
    try {
      if (!soundEnabled || !audioCtx || audioCtx.state !== "running") return;
      const now = audioCtx.currentTime;
      const osc = acCreateOsc(audioCtx);
      const g = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.028);
      g.gain.setValueAtTime(0.05, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    } catch (_) {}
  }

  function acCreateOsc(ac) {
    return ac.createOscillator();
  }

  function ensureAudio() {
    try {
      const ac = getOrCreateAudioCtx();
      if (ac && ac.state === "suspended") {
        ac.resume().catch(() => {});
      }
      if (bgmEnabled) startBgmScheduler();
      if (!soundEnabled) return null;
      return ac;
    } catch (_) {
      return null;
    }
  }

  function playFireSound() {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(215, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch (_) {}
  }

  function playBounceSound() {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.035);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } catch (_) {}
  }

  function playPickupSound() {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.12);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (_) {}
  }

  function playResultFanfare(outcome) {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const notes =
        outcome === "victory"
          ? [523.25, 659.25, 783.99, 1046.5]
          : outcome === "draw"
          ? [440, 440, 523.25]
          : [392.0, 349.23, 293.66];
      notes.forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "triangle";
        const start = now + idx * 0.09;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
    } catch (_) {}
  }

  function playExplosionSound(heavy = false) {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const dur = heavy ? 0.38 : 0.24;
      const bufferSize = Math.max(1, Math.floor(ac.sampleRate * dur));
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * (heavy ? 0.11 : 0.07)));
      }
      const noise = ac.createBufferSource();
      noise.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(heavy ? 360 : 480, now);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(heavy ? 0.38 : 0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + dur);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      noise.start(now);
    } catch (_) {}
  }

  function playEmpSound() {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.28);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.3);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.31);
    } catch (_) {}
  }

  function playDashSound() {
    try {
      const ac = ensureAudio();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.11);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.14);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch (_) {}
  }

  // ==================== 客户端运行与预测状态 ====================
  const PLAYER_NAME_STORAGE_KEY = "tank_fight_player_name";
  const initParams = new URLSearchParams(window.location.search);
  let desiredRoomCode = (initParams.get("room") || "").replace(/\D/g, "").slice(0, 4);
  let playerName = "";

  let ws = null;
  let reconnectTimer = null;
  let myId = null;
  let hostId = null;
  let roomCode = "----";
  let activeRooms = [];
  let lastRenderedActiveRoomsKey = "";
  let currentRound = 1;
  let lanIps = [];
  let publicUrl = "";
  let cloudConnected = false;
  let cloudCluster = "global";
  let serverPort = window.location.port || "8765";

  let walls = [];
  let wallBoxes = [];
  let waterCells = [];
  let bushCells = [];
  let crates = [];
  let barrels = [];
  let powerups = [];
  let multiMines = [];

  let multiHexBrawlEnabled = true;
  let multiHexUnlockedSlots = 0;
  let multiHexDraft = null;
  let multiHexDeadlineMs = 0;
  let multiHexDurationSec = 12;
  let multiHexPickedIdx = -1;
  let lastRenderedMultiHexKey = "";

  // 零文字画布内嵌操作引导状态（玩家首次移动与开火后自动渐隐）
  let onboardHasMoved = false;
  let onboardHasFired = false;
  let onboardMoveAlpha = 1.0;
  let onboardFireAlpha = 1.0;

  const consumedPowerupIds = new Map();
  const optimisticBuffUntil = {
    shield: 0,
    speed: 0,
    spread: 0,
    laser: 0,
    he: 0,
  };

  let settlementState = null;
  let lastRenderedSettlementKey = "";

  let gameMode = "team";
  let modeLabel = "1v0";
  let teamScores = { green: 0, gray: 0 };

  const renderTanks = new Map();
  const renderBullets = new Map();
  const predictedBullets = new Map();
  const particles = [];
  const shockwaves = [];
  const dashGhosts = [];
  let screenShake = 0;
  let lastScoreSignature = "";

  let fpsFrameCount = 0;
  let fpsLastSample = performance.now();

  let inputSeq = 0;
  const pendingInputs = [];
  let stopTailFrames = 0;
  let lastSentTa = -999;

  let fireSeq = 0;
  let lastLocalFireAt = 0;
  let pendingFireFid = 0;

  let localDashUntil = 0;
  let localDashCdUntil = 0;
  let localDashDirX = 1;
  let localDashDirY = 0;

  const keys = new Set();
  let mouseArenaX = ARENA_W * 0.5;
  let mouseArenaY = ARENA_H * 0.5;
  let mouseInside = false;
  let mouseDown = false;
  let pendingFireClick = false;
  let pendingDashClick = false;
  let campaignFirePulse = false;
  let campaignDashPulse = false;
  let myAimAngle = 0;

  // ==================== 开始界面动态战场粒子与炮火特效 ====================
  const startEmbers = Array.from({ length: 46 }, () => ({
    x: Math.random(),
    y: 0.25 + Math.random() * 0.75,
    vy: 0.035 + Math.random() * 0.075,
    vx: (Math.random() - 0.5) * 0.03,
    r: 1.2 + Math.random() * 2.4,
    phase: Math.random() * Math.PI * 2,
    color: Math.random() < 0.6 ? "#fbbf24" : Math.random() < 0.5 ? "#fb7185" : "#4ade80",
  }));
  const startTracers = [];
  const startSparks = [];
  let nextTracerCountdown = 0.2;

  function renderStartScreenBg(dt, nowSec) {
    if (!startBgCanvas || !startBgCtx) return;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    if (startBgCanvas.width !== w || startBgCanvas.height !== h) {
      startBgCanvas.width = w;
      startBgCanvas.height = h;
    }
    const c = startBgCtx;
    c.clearRect(0, 0, w, h);

    // 1. 中心防空雷达微光扫描线
    const radarCx = w * 0.5;
    const radarCy = h * 0.38;
    const radarR = Math.min(w, h) * 0.24;
    const sweepAng = nowSec * 1.15;
    c.save();
    c.translate(radarCx, radarCy);
    c.rotate(sweepAng);
    const grad = c.createLinearGradient(0, 0, radarR, 0);
    grad.addColorStop(0, "rgba(251, 191, 36, 0.16)");
    grad.addColorStop(1, "rgba(251, 191, 36, 0)");
    c.strokeStyle = grad;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(radarR, 0);
    c.stroke();
    c.restore();

    // 2. 周期性发射两侧坦克交火曳光弹并在中央碰撞爆出火星
    nextTracerCountdown -= dt;
    if (nextTracerCountdown <= 0) {
      nextTracerCountdown = 0.55 + Math.random() * 0.65;
      const fromLeft = Math.random() < 0.5;
      const sx = fromLeft ? w * 0.29 : w * 0.68;
      const sy = h * (0.71 + (Math.random() - 0.5) * 0.03);
      const tx = w * (0.48 + (Math.random() - 0.5) * 0.06);
      const ty = h * (0.61 + (Math.random() - 0.5) * 0.04);
      const ang = Math.atan2(ty - sy, tx - sx);
      const spd = Math.max(w, h) * 0.85;
      startTracers.push({
        x: sx,
        y: sy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        tx,
        ty,
        color: fromLeft ? "#86efac" : "#fda4af",
        glow: fromLeft ? "#22c55e" : "#ef4444",
      });
    }

    for (let i = startTracers.length - 1; i >= 0; i--) {
      const tr = startTracers[i];
      const prevX = tr.x;
      const prevY = tr.y;
      tr.x += tr.vx * dt;
      tr.y += tr.vy * dt;
      c.save();
      c.strokeStyle = tr.color;
      c.shadowColor = tr.glow;
      c.shadowBlur = 12;
      c.lineWidth = 3.2;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(prevX - tr.vx * 0.035, prevY - tr.vy * 0.035);
      c.lineTo(tr.x, tr.y);
      c.stroke();
      c.restore();

      if ((tr.vx > 0 && tr.x >= tr.tx) || (tr.vx < 0 && tr.x <= tr.tx)) {
        for (let k = 0; k < 10; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 40 + Math.random() * 140;
          startSparks.push({
            x: tr.tx,
            y: tr.ty,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            alpha: 1,
            r: 1.5 + Math.random() * 2.2,
            color: k % 2 === 0 ? "#fef08a" : tr.color,
          });
        }
        startTracers.splice(i, 1);
      }
    }

    for (let i = startSparks.length - 1; i >= 0; i--) {
      const sp = startSparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 120 * dt;
      sp.alpha -= 2.4 * dt;
      if (sp.alpha <= 0) {
        startSparks.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = sp.alpha;
      c.fillStyle = sp.color;
      c.beginPath();
      c.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // 3. 飘升的战场火星余烬
    for (let i = 0; i < startEmbers.length; i++) {
      const em = startEmbers[i];
      em.y -= em.vy * dt;
      em.x += (em.vx + Math.sin(nowSec * 1.8 + em.phase) * 0.012) * dt;
      if (em.y < -0.04) {
        em.y = 1.02;
        em.x = Math.random();
      }
      if (em.x < -0.02) em.x = 1.02;
      if (em.x > 1.02) em.x = -0.02;

      const alpha = 0.28 + 0.45 * (0.5 + 0.5 * Math.sin(nowSec * 3.4 + em.phase));
      c.save();
      c.globalAlpha = alpha;
      c.fillStyle = em.color;
      c.beginPath();
      c.arc(em.x * w, em.y * h, em.r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  // ==================== 多人模式前置必填用户名弹窗与模式切换逻辑 ====================
  function openMultiplayerNamePrompt() {
    ensureAudio();
    if (!namePromptModal || !playerNameModalInput) return;
    let cachedName = playerName;
    if (!cachedName) {
      try {
        cachedName = (window.localStorage.getItem(PLAYER_NAME_STORAGE_KEY) || "").trim();
      } catch (_) {}
    }
    playerNameModalInput.value = cachedName.slice(0, 12);
    playerNameModalInput.classList.remove("input-error");
    if (playerNameError) playerNameError.classList.add("hidden");
    namePromptModal.classList.remove("hidden");
    requestAnimationFrame(() => {
      playerNameModalInput.focus();
      playerNameModalInput.select();
    });
  }

  function closeMultiplayerNamePrompt() {
    if (!namePromptModal) return;
    namePromptModal.classList.add("hidden");
    if (playerNameModalInput) playerNameModalInput.classList.remove("input-error");
    if (playerNameError) playerNameError.classList.add("hidden");
  }

  function confirmMultiplayerName() {
    ensureAudio();
    const rawVal = playerNameModalInput ? playerNameModalInput.value : "";
    const clean = rawVal.trim().slice(0, 12);
    if (!clean) {
      if (playerNameError) playerNameError.classList.remove("hidden");
      if (playerNameModalInput) {
        playerNameModalInput.classList.remove("input-error");
        void playerNameModalInput.offsetWidth;
        playerNameModalInput.classList.add("input-error");
        playerNameModalInput.focus();
      }
      return false;
    }
    playerName = clean;
    try {
      window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, playerName);
    } catch (_) {}
    if (nicknameInput) nicknameInput.value = playerName;
    closeMultiplayerNamePrompt();
    enterMultiplayerMode();
    return true;
  }

  function enterMultiplayerMode() {
    if (!playerName || !playerName.trim()) {
      openMultiplayerNamePrompt();
      return;
    }
    ensureAudio();
    if (window.TankCampaign) {
      window.TankCampaign.closeArmoryModal();
      window.TankCampaign.exitCampaign();
    }
    activeAppMode = "multiplayer";
    syncBgmGainTarget();
    startScreen.classList.add("hidden");
    appShell.classList.remove("hidden");
    multiTopControls.classList.remove("hidden");
    campaignTopControls.classList.add("hidden");
    if (nicknameInput) nicknameInput.value = playerName;
    lastScoreSignature = "";
    particles.length = 0;
    shockwaves.length = 0;
    requestAnimationFrame(() => {
      resizeCanvas();
      connectWebSocket();
    });
  }

  function resetCombatTransientState() {
    particles.length = 0;
    shockwaves.length = 0;
    dashGhosts.length = 0;
    screenShake = 0;
    mouseDown = false;
    pendingFireClick = false;
    pendingDashClick = false;
    campaignFirePulse = false;
    campaignDashPulse = false;
    localDashUntil = 0;
    localDashCdUntil = 0;
    clearBattlefieldDecals();
  }

  function enterCampaignMode(stageNum = null) {
    ensureAudio();
    closeMultiplayerNamePrompt();
    disconnectWebSocket();
    activeAppMode = "campaign";
    syncBgmGainTarget();
    startScreen.classList.add("hidden");
    appShell.classList.remove("hidden");
    multiTopControls.classList.add("hidden");
    campaignTopControls.classList.remove("hidden");
    roomModal.classList.add("hidden");
    settlementOverlay.classList.add("hidden");
    soloBanner.classList.add("hidden");
    lastScoreSignature = "";
    resetCombatTransientState();
    ensureRenderLoopRunning();
    resizeCanvas();
    if (window.TankCampaign) {
      window.TankCampaign.enterCampaign(stageNum);
    }
    requestAnimationFrame(resizeCanvas);
  }

  function returnToStartMenu() {
    ensureAudio();
    closeMultiplayerNamePrompt();
    disconnectWebSocket();
    if (window.TankCampaign) {
      window.TankCampaign.closeArmoryModal();
      window.TankCampaign.exitCampaign();
    }
    activeAppMode = "start";
    syncBgmGainTarget();
    keys.clear();
    resetCombatTransientState();
    roomModal.classList.add("hidden");
    settlementOverlay.classList.add("hidden");
    soloBanner.classList.add("hidden");
    appShell.classList.add("hidden");
    startScreen.classList.remove("hidden");
    ensureRenderLoopRunning();
  }

  function disconnectWebSocket() {
    clearTimeout(reconnectTimer);
    if (ws) {
      try {
        ws.onclose = null;
        ws.close();
      } catch (_) {}
      ws = null;
    }
    settlementState = null;
    multiHexDraft = null;
    multiHexDeadlineMs = 0;
    multiHexPickedIdx = -1;
    lastRenderedMultiHexKey = "";
    if (activeAppMode === "multiplayer" && hexDraftOverlayEl) {
      hexDraftOverlayEl.classList.add("hidden");
      hexDraftOverlayEl.classList.remove("is-locked-waiting");
    }
    renderTanks.clear();
    renderBullets.clear();
    resetRoundPredictionCaches();
  }

  if (enterMultiBtn) {
    enterMultiBtn.addEventListener("mouseenter", playUiHoverTick);
    enterMultiBtn.addEventListener("click", openMultiplayerNamePrompt);
  }
  if (confirmNameModalBtn) {
    confirmNameModalBtn.addEventListener("click", confirmMultiplayerName);
  }
  if (cancelNameModalBtn) {
    cancelNameModalBtn.addEventListener("click", closeMultiplayerNamePrompt);
  }
  if (closeNameModalBtn) {
    closeNameModalBtn.addEventListener("click", closeMultiplayerNamePrompt);
  }
  if (namePromptModal) {
    namePromptModal.addEventListener("click", (e) => {
      if (e.target === namePromptModal) closeMultiplayerNamePrompt();
    });
  }
  if (playerNameModalInput) {
    playerNameModalInput.addEventListener("input", () => {
      playerNameModalInput.classList.remove("input-error");
      if (playerNameError) playerNameError.classList.add("hidden");
    });
    playerNameModalInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        confirmMultiplayerName();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMultiplayerNamePrompt();
      }
    });
  }
  if (enterCampaignBtn) {
    enterCampaignBtn.addEventListener("mouseenter", playUiHoverTick);
    enterCampaignBtn.addEventListener("click", () => {
      enterCampaignBtn.blur();
      enterCampaignMode(null);
    });
  }
  if (backToMenuBtn) {
    backToMenuBtn.addEventListener("click", () => {
      backToMenuBtn.blur();
      returnToStartMenu();
    });
  }
  if (startBgmBtn) {
    startBgmBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      startBgmBtn.blur();
      toggleBgm();
    });
  }
  if (topBgmBtn) {
    topBgmBtn.addEventListener("click", () => {
      topBgmBtn.blur();
      toggleBgm();
    });
  }

  // 页面加载即同步音乐按钮状态并尝试启动 BGM；若受浏览器自动播放策略挂起则在首次点击/按键瞬间解锁
  updateBgmButtonsUI();
  if (bgmEnabled) {
    startBgmScheduler();
  }
  const unlockAudioOnce = () => {
    if (bgmEnabled) startBgmScheduler();
    if (audioCtx && audioCtx.state === "running") {
      window.removeEventListener("pointerdown", unlockAudioOnce, true);
      window.removeEventListener("keydown", unlockAudioOnce, true);
      window.removeEventListener("touchstart", unlockAudioOnce, true);
    }
  };
  window.addEventListener("pointerdown", unlockAudioOnce, true);
  window.addEventListener("keydown", unlockAudioOnce, true);
  window.addEventListener("touchstart", unlockAudioOnce, true);

  function rebuildWallBoxes() {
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
  }

  function hasEffectiveBuff(tank, isMe, kind, nowMs) {
    if (tank[kind]) return true;
    if (isMe && optimisticBuffUntil[kind] > nowMs) return true;
    return false;
  }

  // ==================== 客户端与服务端同构物理引擎 ====================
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
    if (dist > 1e-6) {
      return [cx + (dx / dist) * radius, cy + (dy / dist) * radius];
    }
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

  function isPointOnWaterCell(px, py) {
    const col = Math.floor(px / CELL_SIZE);
    const row = Math.floor(py / CELL_SIZE);
    for (let i = 0; i < waterCells.length; i++) {
      if (waterCells[i][0] === col && waterCells[i][1] === row) return true;
    }
    return false;
  }

  function resolveTankObstaclesClient(st, tankRadius = TANK_RADIUS, ignoreWater = false, crushCrates = false) {
    if (!ignoreWater) {
      for (let i = 0; i < waterCells.length; i++) {
        const [wc, wr] = waterCells[i];
        const wx = wc * CELL_SIZE;
        const wy = wr * CELL_SIZE;
        const pushed = resolveCircleAABB(st.x, st.y, tankRadius, wx, wy, wx + CELL_SIZE, wy + CELL_SIZE);
        if (pushed) {
          st.x = pushed[0];
          st.y = pushed[1];
        }
      }
    }

    if (!crushCrates) {
      for (let i = 0; i < crates.length; i++) {
        const cr = crates[i];
        const pushed = resolveCircleAABB(
          st.x,
          st.y,
          tankRadius,
          cr.x - CRATE_HALF,
          cr.y - CRATE_HALF,
          cr.x + CRATE_HALF,
          cr.y + CRATE_HALF
        );
        if (pushed) {
          st.x = pushed[0];
          st.y = pushed[1];
        }
      }
    }

    const minBarD = tankRadius + BARREL_RADIUS;
    for (let i = 0; i < barrels.length; i++) {
      const bar = barrels[i];
      const dx = st.x - bar.x;
      const dy = st.y - bar.y;
      const d = Math.hypot(dx, dy);
      if (d < minBarD) {
        if (d < 1e-5) {
          st.x += minBarD;
        } else {
          const push = minBarD - d;
          st.x += (dx / d) * push;
          st.y += (dy / d) * push;
        }
      }
    }

    const minR = tankRadius + WALL_THICKNESS;
    for (let i = 0; i < wallBoxes.length; i++) {
      const [wx1, wy1, wx2, wy2, minx, miny, maxx, maxy] = wallBoxes[i];
      if (
        st.x < minx - minR ||
        st.x > maxx + minR ||
        st.y < miny - minR ||
        st.y > maxy + minR
      ) {
        continue;
      }
      const [cx, cy] = closestPointOnSeg(st.x, st.y, wx1, wy1, wx2, wy2);
      const dx = st.x - cx;
      const dy = st.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < minR) {
        if (dist < 1e-6) {
          st.x += minR;
        } else {
          const push = minR - dist;
          st.x += (dx / dist) * push;
          st.y += (dy / dist) * push;
        }
      }
    }
  }

  function stepTankPhysicsClient(st, mx, my, dt, hasSpeedBoost = false, isEmp = false, dashVec = null, hexIds = null) {
    const hList = Array.isArray(hexIds) ? hexIds : [];
    const hasTitan = hList.includes("pri_titan_colossus");
    const hasAmphibious = hList.includes("sil_amphibious");
    const hasPhaseBlink = hList.includes("pri_phase_blink");
    const tankR = hasTitan ? TANK_RADIUS * 1.22 : TANK_RADIUS;

    if (dashVec) {
      const dashSpd = TANK_SPEED * (hasPhaseBlink ? 3.25 : DASH_SPEED_MULT);
      for (let sub = 0; sub < 4; sub++) {
        st.x += dashVec[0] * dashSpd * (dt * 0.25);
        st.y += dashVec[1] * dashSpd * (dt * 0.25);
        if (hasPhaseBlink) {
          const margin = tankR + WALL_THICKNESS;
          st.x = Math.max(margin, Math.min(ARENA_W - margin, st.x));
          st.y = Math.max(margin, Math.min(ARENA_H - margin, st.y));
        } else {
          resolveTankObstaclesClient(st, tankR, hasAmphibious, hasTitan);
        }
      }
      st.ba = Math.atan2(dashVec[1], dashVec[0]);
      return;
    }
    const mag = Math.hypot(mx, my);
    if (mag > 1e-4) {
      const nx = mx / mag;
      const ny = my / mag;
      const scale = Math.min(1.0, mag);
      const empMult = isEmp ? 0.28 : 1.0;
      const waterMult = hasAmphibious && isPointOnWaterCell(st.x, st.y) ? 1.2 : 1.0;
      const spd = TANK_SPEED * (hasSpeedBoost ? SPEED_BOOST_MULT : 1.0) * waterMult * empMult;
      for (let sub = 0; sub < 2; sub++) {
        st.x += nx * spd * scale * (dt * 0.5);
        st.y += ny * spd * scale * (dt * 0.5);
        resolveTankObstaclesClient(st, tankR, hasAmphibious, hasTitan);
      }
      const targetBa = Math.atan2(ny, nx);
      const adiff = shortestAngleDiff(st.ba, targetBa);
      const maxStep = TANK_TURN_SPEED * empMult * dt;
      if (Math.abs(adiff) <= maxStep) {
        st.ba = targetBa;
      } else {
        st.ba += Math.sign(adiff) * maxStep;
      }
    }
  }

  function stepBulletPhysicsClient(b, dt) {
    const subSteps = 2;
    const subDt = dt / subSteps;
    const minR = BULLET_RADIUS + WALL_THICKNESS;
    for (let s = 0; s < subSteps; s++) {
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;
      let bounced = false;
      for (let i = 0; i < wallBoxes.length; i++) {
        const [wx1, wy1, wx2, wy2, minx, miny, maxx, maxy] = wallBoxes[i];
        if (
          b.x < minx - minR ||
          b.x > maxx + minR ||
          b.y < miny - minR ||
          b.y > maxy + minR
        ) {
          continue;
        }
        const [cx, cy] = closestPointOnSeg(b.x, b.y, wx1, wy1, wx2, wy2);
        const dx = b.x - cx;
        const dy = b.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < minR) {
          let nx, ny;
          if (dist < 1e-6) {
            const wdx = wx2 - wx1;
            const wdy = wy2 - wy1;
            const wlen = Math.hypot(wdx, wdy) || 1;
            nx = -wdy / wlen;
            ny = wdx / wlen;
            if (nx * b.vx + ny * b.vy > 0) {
              nx = -nx;
              ny = -ny;
            }
          } else {
            nx = dx / dist;
            ny = dy / dist;
          }
          b.x = cx + nx * (minR + 0.4);
          b.y = cy + ny * (minR + 0.4);
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0 && !bounced) {
            b.vx -= 2 * vn * nx;
            b.vy -= 2 * vn * ny;
            b.bounces = (b.bounces || 0) + 1;
            bounced = true;
          }
        }
      }
    }
  }

  // ==================== 激光瞄准镜反射射线计算 ====================
  function raySegmentHit(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-8) return null;
    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t > 0.5 && u >= 0 && u <= 1) {
      let nx = -sy;
      let ny = sx;
      const nlen = Math.hypot(nx, ny) || 1;
      nx /= nlen;
      ny /= nlen;
      if (nx * dx + ny * dy > 0) {
        nx = -nx;
        ny = -ny;
      }
      return { t, x: ox + dx * t, y: oy + dy * t, nx, ny };
    }
    return null;
  }

  function traceLaserSightCustom(ox, oy, angle, wallList, crateList) {
    const pts = [[ox, oy]];
    let curX = ox;
    let curY = oy;
    let dx = Math.cos(angle);
    let dy = Math.sin(angle);
    let remaining = 560;

    for (let bounce = 0; bounce < 2 && remaining > 10; bounce++) {
      let best = null;
      for (let i = 0; i < wallList.length; i++) {
        const [x1, y1, x2, y2] = wallList[i];
        const hit = raySegmentHit(curX, curY, dx, dy, x1, y1, x2, y2);
        if (hit && hit.t < remaining && (!best || hit.t < best.t)) {
          best = hit;
        }
      }
      for (let i = 0; i < crateList.length; i++) {
        const cr = crateList[i];
        const x0 = cr.x - CRATE_HALF;
        const y0 = cr.y - CRATE_HALF;
        const x1 = cr.x + CRATE_HALF;
        const y1 = cr.y + CRATE_HALF;
        const edges = [
          [x0, y0, x1, y0],
          [x1, y0, x1, y1],
          [x1, y1, x0, y1],
          [x0, y1, x0, y0],
        ];
        for (const [ax, ay, bx, by] of edges) {
          const hit = raySegmentHit(curX, curY, dx, dy, ax, ay, bx, by);
          if (hit && hit.t < remaining && (!best || hit.t < best.t)) {
            best = hit;
          }
        }
      }

      if (!best) {
        pts.push([curX + dx * remaining, curY + dy * remaining]);
        break;
      }
      pts.push([best.x, best.y]);
      remaining -= best.t;
      const vn = dx * best.nx + dy * best.ny;
      dx -= 2 * vn * best.nx;
      dy -= 2 * vn * best.ny;
      curX = best.x + best.nx * 0.8;
      curY = best.y + best.ny * 0.8;
    }
    return pts;
  }

  function traceLaserSight(ox, oy, angle) {
    return traceLaserSightCustom(ox, oy, angle, walls, crates);
  }

  // ==================== 画布高分屏自适应 ====================
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    const pxW = Math.max(960, Math.round(rect.width * dpr));
    const pxH = Math.max(440, Math.round(rect.height * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
  }
  window.addEventListener("resize", resizeCanvas);

  // ==================== 辅助 UI 与结算画面渲染 ====================
  let toastTimeout = null;
  function showCopyToast(text) {
    copyToast.textContent = text;
    copyToast.classList.remove("hidden");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => copyToast.classList.add("hidden"), 2200);
  }

  let roundToastTimeout = null;
  function showRoundToast(text) {
    roundToast.textContent = text;
    roundToast.classList.remove("hidden");
    clearTimeout(roundToastTimeout);
    roundToastTimeout = setTimeout(() => roundToast.classList.add("hidden"), 1450);
  }

  function updatePingDisplay(ms) {
    if (topPingValueEl) {
      topPingValueEl.textContent = String(ms);
      if (ms < 80) topPingValueEl.style.color = "#4ade80";
      else if (ms < 160) topPingValueEl.style.color = "#fbbf24";
      else topPingValueEl.style.color = "#f87171";
    }
    if (pingText) {
      pingText.textContent = `延迟 ${ms} ms`;
    }
  }

  function updateSettlementOverlay(settlement, tanksList) {
    if (activeAppMode !== "multiplayer") return;
    settlementState = settlement || null;
    if (!settlement) {
      settlementOverlay.classList.add("hidden");
      lastRenderedSettlementKey = "";
      return;
    }

    settlementOverlay.classList.remove("hidden");
    const me = tanksList.find((t) => t.id === myId);

    let outcome = "draw";
    if (settlement.mode === "team") {
      if (settlement.winnerTeam === "draw") {
        outcome = "draw";
      } else if (me && me.team === settlement.winnerTeam) {
        outcome = "victory";
      } else {
        outcome = "defeat";
      }
    } else {
      if (!settlement.winnerId) {
        outcome = "draw";
      } else if (settlement.winnerId === myId) {
        outcome = "victory";
      } else {
        outcome = "defeat";
      }
    }

    const renderKey = `${currentRound}:${outcome}:${hostId}:${tanksList.map((t) => `${t.id}:${t.kills}:${t.score}:${t.alive}:${(t.hexIds || []).join("+")}`).join(",")}`;
    if (renderKey === lastRenderedSettlementKey) return;
    const isFirstPopup = lastRenderedSettlementKey === "";
    lastRenderedSettlementKey = renderKey;

    if (isFirstPopup) {
      playResultFanfare(outcome);
    }

    settlementCard.classList.remove("victory", "defeat", "draw");
    settlementCard.classList.add(outcome);

    if (outcome === "victory") {
      settlementBadge.textContent = "VICTORY";
      settlementTitle.textContent = "🏆 胜 利";
    } else if (outcome === "defeat") {
      settlementBadge.textContent = "DEFEAT";
      settlementTitle.textContent = "💥 惜 败";
    } else {
      settlementBadge.textContent = "DRAW";
      settlementTitle.textContent = "🤝 平 局";
    }

    settlementSubtitle.textContent = settlement.subtitle || "";

    if (gameMode === "team") {
      settlementScoreSummary.textContent = `🟢 绿队 ${Number(teamScores.green) || 0}  :  ${Number(teamScores.gray) || 0} 灰队 ⚪`;
    } else {
      settlementScoreSummary.textContent = `🔥 第 ${currentRound} 局战绩榜`;
    }

    const sorted = [...tanksList].sort((a, b) => (b.score - a.score) || (b.kills - a.kills));
    settlementPlayerList.innerHTML = sorted
      .map((t) => {
        const pal = PALETTES[t.color] || PALETTES.green;
        const meTag = t.id === myId ? " (你)" : "";
        const hostTag = t.id === hostId ? " [房主]" : "";
        const botTag = t.isBot ? " [AI]" : "";
        const hexHtml = renderTankHexBadgesHtml(t.hexIds);
        const statusHtml = t.alive
          ? '<span class="status-alive">存活</span>'
          : '<span class="status-dead">阵亡</span>';
        const statText =
          gameMode === "team"
            ? `击毁 ${Number(t.kills) || 0}`
            : `得分 ${Number(t.score) || 0} · 击毁 ${Number(t.kills) || 0}`;
        return `
          <li class="settlement-player-row">
            <div class="player-badge-left">
              <span class="color-dot" style="background:${pal.body}"></span>
              <span>${escapeHtml(t.name)}${hostTag}${meTag}${botTag}${hexHtml}</span>
            </div>
            <div>${statText} · ${statusHtml}</div>
          </li>
        `;
      })
      .join("");

    const canControlNext = Boolean(myId && (hostId === myId || tanksList.filter((t) => !t.isBot).length <= 1));
    hostSettlementBtns.classList.toggle("hidden", !canControlNext);
    guestSettlementWait.classList.toggle("hidden", canControlNext);
  }

  function isPublicWebDomain() {
    const h = window.location.hostname;
    return (
      h !== "localhost" &&
      h !== "127.0.0.1" &&
      !/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)
    );
  }

  function updateCloudUI(msg) {
    if (mqttClusterSection && isPublicWebDomain()) {
      mqttClusterSection.classList.add("hidden");
      return;
    }
    if (typeof msg.cloudConnected === "boolean") {
      cloudConnected = msg.cloudConnected;
    }
    if (msg.cloudCluster) {
      cloudCluster = msg.cloudCluster;
    }
    if (cloudStatusBadge) {
      cloudStatusBadge.textContent = cloudConnected ? "● 在线" : "○ 重连中";
      cloudStatusBadge.style.color = cloudConnected ? "#4ade80" : "#fbbf24";
    }
    if (clusterGlobalBtn && clusterCnBtn) {
      clusterGlobalBtn.classList.toggle("active", cloudCluster === "global");
      clusterCnBtn.classList.toggle("active", cloudCluster === "cn");
    }
  }

  function getInviteText() {
    if (publicUrl) {
      return `${publicUrl}/?room=${roomCode}`;
    }
    const curHost = window.location.host;
    if (isPublicWebDomain()) {
      return `${window.location.protocol}//${curHost}/?room=${roomCode}`;
    }
    const clusterDesc = cloudCluster === "cn" ? "国内加速" : "全球互通";
    const lanUrl =
      lanIps.length > 0
        ? `http://${lanIps[0]}:${serverPort}/?room=${roomCode}`
        : `http://${curHost}/?room=${roomCode}`;
    if (cloudConnected) {
      return `房间 #${roomCode}（${clusterDesc} | ${lanUrl}）`;
    }
    return lanUrl;
  }

  function updateInviteDisplay() {
    if (roomCode && roomCode !== "----") {
      inviteLinkInput.value = getInviteText();
      if (publicUrl || isPublicWebDomain()) {
        networkHintText.textContent = `房号 #${roomCode} · 好友打开链接即刻同房`;
      } else if (cloudConnected) {
        networkHintText.textContent = `房号 #${roomCode} · 输入同一 4 位房号即可联机`;
      } else if (lanIps.length > 0) {
        networkHintText.textContent = `LAN ${lanIps.join(" / ")} · #${roomCode}`;
      }
    }
  }

  async function copyInviteToClipboard() {
    const text = getInviteText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        showCopyToast(`🔗 已复制 #${roomCode} 邀请链接`);
        return;
      } catch (_) {}
    }
    inviteLinkInput.focus();
    inviteLinkInput.select();
    showCopyToast("按 Cmd+C / Ctrl+C 复制");
  }

  function createSideTankSVG(colorKey) {
    const p = PALETTES[colorKey] || PALETTES.green;
    const gid = `sideGrad_${colorKey}`;
    return `
      <svg class="side-tank-svg" viewBox="0 0 58 32" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${p.bodyHi}"/>
            <stop offset="55%" stop-color="${p.body}"/>
            <stop offset="100%" stop-color="${p.bodyLo}"/>
          </linearGradient>
        </defs>
        <ellipse cx="26" cy="29" rx="22" ry="2.2" fill="rgba(15,23,42,0.18)"/>
        <rect x="33" y="7.2" width="19" height="4.2" rx="1.5" fill="#475569" stroke="#0F172A" stroke-width="1.8"/>
        <rect x="50" y="6.2" width="4.5" height="6.2" rx="1.2" fill="#1E293B" stroke="#0F172A" stroke-width="1.5"/>
        <path d="M14 14 L17 4.2 H33 L36.5 14 Z" fill="url(#${gid})" stroke="#0F172A" stroke-width="1.9" stroke-linejoin="round"/>
        <circle cx="28" cy="9" r="2" fill="#38BDF8" stroke="#0F172A" stroke-width="1.2"/>
        <path d="M5 19 L9 12.5 H42 L46 19 Z" fill="url(#${gid})" stroke="#0F172A" stroke-width="1.9" stroke-linejoin="round"/>
        <rect x="3" y="18" width="45" height="10" rx="5" fill="#27272A" stroke="#0F172A" stroke-width="1.9"/>
        <circle cx="10" cy="23" r="2.4" fill="#94A3B8" stroke="#0F172A" stroke-width="1.1"/>
        <circle cx="18" cy="23" r="2.2" fill="#64748B" stroke="#0F172A" stroke-width="1.1"/>
        <circle cx="25.5" cy="23" r="2.4" fill="#94A3B8" stroke="#0F172A" stroke-width="1.1"/>
        <circle cx="33" cy="23" r="2.2" fill="#64748B" stroke="#0F172A" stroke-width="1.1"/>
        <circle cx="41" cy="23" r="2.4" fill="#94A3B8" stroke="#0F172A" stroke-width="1.1"/>
      </svg>
    `;
  }

  function renderTankHexBadgesHtml(hexIds) {
    if (!Array.isArray(hexIds) || hexIds.length === 0) return "";
    const items = hexIds
      .map((hid) => {
        const meta = MULTI_HEX_META[hid];
        if (!meta) return "";
        const tierCn = meta.tier === "prismatic" ? "棱彩" : meta.tier === "gold" ? "黄金" : "白银";
        const tip = `${meta.name}（${tierCn}）：${meta.desc}`;
        return `<span class="player-hex-mini tier-${meta.tier}" title="${escapeHtml(tip)}">${meta.icon}</span>`;
      })
      .join("");
    return items ? `<span class="player-hex-icons">${items}</span>` : "";
  }

  function renderScoreboard(tanksList) {
    if (activeAppMode !== "multiplayer") return;
    let sig = "";
    if (gameMode === "team") {
      const greenUnits = tanksList.filter((t) => !t.isBot && t.team === "green");
      const grayUnits = tanksList.filter((t) => !t.isBot && t.team === "gray");
      const greenKey = greenUnits.map((t) => `${t.name}:${(t.hexIds || []).join("+")}`).join("/");
      const grayKey = grayUnits.map((t) => `${t.name}:${(t.hexIds || []).join("+")}`).join("/");
      sig = `team:${teamScores.green}:${modeLabel}:${teamScores.gray}:${greenKey}:${grayKey}:${multiHexBrawlEnabled ? 1 : 0}`;
      if (sig === lastScoreSignature) return;
      lastScoreSignature = sig;
      const greenHtml = greenUnits
        .map((t) => `<span class="score-player-name">${escapeHtml(t.name)}${renderTankHexBadgesHtml(t.hexIds)}</span>`)
        .join("");
      const grayHtml = grayUnits
        .map((t) => `<span class="score-player-name">${escapeHtml(t.name)}${renderTankHexBadgesHtml(t.hexIds)}</span>`)
        .join("");
      scoreboardEl.innerHTML = `
        <div class="score-unit">
          ${greenHtml}
          ${createSideTankSVG("green")}
          <span class="score-num">${Number(teamScores.green) || 0}</span>
        </div>
        <div class="mode-divider">${escapeHtml(modeLabel)}${multiHexBrawlEnabled ? " · ⚡" : ""}</div>
        <div class="score-unit">
          ${createSideTankSVG("gray")}
          <span class="score-num">${Number(teamScores.gray) || 0}</span>
          ${grayHtml}
        </div>
      `;
    } else {
      sig = "ffa:" + tanksList.map((t) => `${t.id}:${t.name}:${t.color}:${t.score}:${(t.hexIds || []).join("+")}`).join("|") + `:${multiHexBrawlEnabled ? 1 : 0}`;
      if (sig === lastScoreSignature) return;
      lastScoreSignature = sig;
      scoreboardEl.innerHTML =
        tanksList
          .map(
            (t) => `
          <div class="score-unit" title="${escapeHtml(t.name)}">
            ${createSideTankSVG(t.color)}
            <span class="score-player-name">${escapeHtml(t.name)}${renderTankHexBadgesHtml(t.hexIds)}</span>
            <span class="score-num">${Number(t.score) || 0}</span>
          </div>
        `
          )
          .join("") + `<div class="mode-divider">混战${multiHexBrawlEnabled ? " · ⚡" : ""}</div>`;
    }
  }

  function updateRoomModalUI(tanksList) {
    if (restartGameBtn) {
      restartGameBtn.classList.toggle("hidden", activeAppMode !== "multiplayer" || !myId || hostId !== myId);
    }
    const humanTotal = tanksList.filter((t) => !t.isBot).length;
    const canControlHex = Boolean(myId && (hostId === myId || humanTotal <= 1));
    const meTank = tanksList.find((t) => t.id === myId);
    const myHexCount = meTank && Array.isArray(meTank.hexIds) ? meTank.hexIds.length : 0;

    if (multiHexBadgeBtn) {
      multiHexBadgeBtn.classList.toggle("is-off", !multiHexBrawlEnabled);
      multiHexBadgeBtn.textContent = multiHexBrawlEnabled ? `⚡ ${myHexCount}/4` : "🛡️ 纯净";
    }
    if (multiHexToggleBtn) {
      multiHexToggleBtn.classList.toggle("active", multiHexBrawlEnabled);
      multiHexToggleBtn.disabled = !canControlHex;
      multiHexToggleBtn.textContent = multiHexBrawlEnabled ? "⚡ 海克斯：开" : "🛡️ 纯净竞技";
    }
    if (multiHexResetBtn) {
      multiHexResetBtn.disabled = !canControlHex;
      multiHexResetBtn.classList.toggle("hidden", !multiHexBrawlEnabled);
    }

    playerCountText.textContent = String(tanksList.length);
    modeTeamBtn.classList.toggle("active", gameMode === "team");
    modeFfaBtn.classList.toggle("active", gameMode === "ffa");
    switchTeamBtn.style.display = gameMode === "team" ? "inline-block" : "none";

    playerListEl.innerHTML = tanksList
      .map((t) => {
        const pal = PALETTES[t.color] || PALETTES.green;
        const hostTag = t.id === hostId ? " 👑" : "";
        const meTag = t.id === myId ? " (你)" : "";
        const botTag = t.isBot ? " 🤖" : "";
        const hexHtml = renderTankHexBadgesHtml(t.hexIds);
        const teamText =
          gameMode === "team"
            ? t.team === "green"
              ? "绿队"
              : "灰队"
            : `🏆 ${Number(t.score) || 0}`;
        return `
          <li class="player-item">
            <div class="player-badge-left">
              <span class="color-dot" style="background:${pal.body}"></span>
              <span>${escapeHtml(t.name)}${hostTag}${meTag}${botTag}${hexHtml}</span>
            </div>
            <span class="player-meta">${teamText} · 🎯 ${Number(t.kills) || 0}</span>
          </li>
        `;
      })
      .join("");
  }

  function syncActiveRooms(list) {
    activeRooms = Array.isArray(list) ? list : [];
    renderActiveRoomsList();
  }

  function renderActiveRoomsList() {
    if (!activeRoomsListEl) return;
    if (activeRoomCountText) {
      activeRoomCountText.textContent = String(activeRooms.length);
    }
    const renderKey =
      `${roomCode}|` +
      activeRooms
        .map(
          (r) =>
            `${r.code}:${r.hostName || ""}:${r.humans ?? r.count ?? 0}:${r.bots || 0}:${r.max || 5}:${r.joinable}:${r.modeLabel || r.mode || ""}:${r.round || 1}:${r.inSettlement ? 1 : 0}:${r.hexBrawl !== false ? 1 : 0}`
        )
        .join(";");
    if (renderKey === lastRenderedActiveRoomsKey) return;
    lastRenderedActiveRoomsKey = renderKey;

    if (activeRooms.length === 0) {
      activeRoomsListEl.innerHTML =
        '<li class="empty-rooms-hint">暂无公开房间 · 点击右上「+ 新建」</li>';
      return;
    }

    activeRoomsListEl.innerHTML = activeRooms
      .map((r) => {
        const codeStr = String(r.code || "");
        const isCurrent = codeStr === String(roomCode);
        const humans = Number(r.humans !== undefined ? r.humans : r.count || 0);
        const bots = Number(r.bots || 0);
        const maxP = Number(r.max || 5);
        const joinable = r.joinable !== undefined ? Boolean(r.joinable) : humans < maxP;
        const popText = bots > 0 ? `👤 ${humans}/${maxP} +${bots}🤖` : `👤 ${humans}/${maxP}`;
        const modeText = escapeHtml(r.modeLabel || (r.mode === "ffa" ? "混战" : "组队"));
        const hostLabel = r.hostName ? `👑 ${escapeHtml(r.hostName)}` : "公开房";
        const hexPill = r.hexBrawl !== false ? '<span class="room-hex-tag">⚡海克斯</span>' : "";

        let actionHtml = "";
        if (isCurrent) {
          actionHtml = '<button type="button" class="room-join-action-btn current-tag" disabled>当前</button>';
        } else if (joinable) {
          actionHtml = `<button type="button" class="room-join-action-btn" data-join-room="${escapeHtml(codeStr)}">加入</button>`;
        } else {
          actionHtml = '<button type="button" class="room-join-action-btn" disabled>满员</button>';
        }

        return `
          <li class="active-room-item${isCurrent ? " is-current" : ""}">
            <div class="room-row-main">
              <span class="room-code-pill">#${escapeHtml(codeStr)}</span>
              <span class="room-host-text">${hostLabel}</span>
              ${hexPill}
              <span class="room-meta-tag">${modeText}</span>
              <span class="room-meta-tag">${popText}</span>
            </div>
            ${actionHtml}
          </li>
        `;
      })
      .join("");
  }

  function requestActiveRooms(showManualToast = false) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendWs({ type: "list_rooms" });
      if (showManualToast) showCopyToast("已刷新活跃公开房间列表");
      return;
    }
    fetch("/api/info", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.activeRooms)) {
          syncActiveRooms(data.activeRooms);
        }
        if (showManualToast) showCopyToast("已刷新活跃公开房间列表");
      })
      .catch(() => {});
  }

  function joinPublicRoomByCode(code) {
    ensureAudio();
    const cleanCode = String(code || "").trim();
    if (cleanCode && cleanCode === String(roomCode)) {
      showCopyToast(`你已在房间 ${cleanCode} 中`);
      return;
    }
    const typedName = nicknameInput ? nicknameInput.value.trim().slice(0, 12) : "";
    if (typedName) {
      playerName = typedName;
      try {
        window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, typedName);
      } catch (_) {}
    }
    desiredRoomCode = cleanCode;
    if (targetRoomInput) {
      targetRoomInput.value = cleanCode;
    }
    sendWs({ type: "join_room", room: cleanCode, name: playerName });
    if (cleanCode) {
      roomModal.classList.add("hidden");
      showCopyToast(`已加入公开房间 ${cleanCode}`);
    } else {
      showCopyToast("已创建并切换至新公开房间");
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])
    );
  }

  // ==================== 战场持久化贴花与多层影视级粒子特效系统 ====================
  const scorchMarks = [];
  const treadMarks = [];
  const shellCasings = [];
  const muzzleFlashes = [];
  const sparkStreaks = [];
  const tankTrackSampler = new Map();

  function clearBattlefieldDecals() {
    scorchMarks.length = 0;
    treadMarks.length = 0;
    shellCasings.length = 0;
    muzzleFlashes.length = 0;
    sparkStreaks.length = 0;
    tankTrackSampler.clear();
  }

  function addScorchCrater(x, y, radius) {
    scorchMarks.push({
      x,
      y,
      r: radius,
      seed: Math.random() * Math.PI * 2,
      alpha: 0.72,
    });
    if (scorchMarks.length > 28) scorchMarks.shift();
  }

  function recordTankTread(unitId, x, y, ba, halfSpan = 10.8, cleatW = 4.6) {
    let st = tankTrackSampler.get(unitId);
    if (!st) {
      st = { lx: x, ly: y, phase: 0 };
      tankTrackSampler.set(unitId, st);
      return 0;
    }
    const dist = Math.hypot(x - st.lx, y - st.ly);
    if (dist > 60) {
      st.lx = x;
      st.ly = y;
      return st.phase;
    }
    st.phase = (st.phase + dist * 0.45) % 1000;
    if (dist >= 6.8) {
      st.lx = x;
      st.ly = y;
      const px = -Math.sin(ba);
      const py = Math.cos(ba);
      const backX = x - Math.cos(ba) * 6;
      const backY = y - Math.sin(ba) * 6;
      treadMarks.push({
        x1: backX + px * halfSpan,
        y1: backY + py * halfSpan,
        x2: backX - px * halfSpan,
        y2: backY - py * halfSpan,
        angle: ba,
        w: cleatW,
        alpha: 0.28,
      });
      if (treadMarks.length > 420) treadMarks.shift();

      // 引擎尾气轻烟
      if (Math.random() < 0.36) {
        const exX = x - Math.cos(ba) * 15 + (Math.random() - 0.5) * 4;
        const exY = y - Math.sin(ba) * 15 + (Math.random() - 0.5) * 4;
        particles.push({
          x: exX,
          y: exY,
          vx: -Math.cos(ba) * (12 + Math.random() * 18) + (Math.random() - 0.5) * 10,
          vy: -Math.sin(ba) * (12 + Math.random() * 18) + (Math.random() - 0.5) * 10,
          r: 2.2 + Math.random() * 2.2,
          grow: 4.5,
          alpha: 0.22,
          decay: 0.75,
          color: "#94A3B8",
        });
      }
    }
    return st.phase;
  }

  function spawnShockwave(x, y, maxR, color) {
    shockwaves.push({ x, y, r: 8, maxR: maxR || 48, alpha: 0.92, color: color || "#FF5722", width: 3.8 });
  }

  function spawnMuzzleFlash(x, y, angle) {
    muzzleFlashes.push({ x, y, angle, life: 0.075, maxLife: 0.075, size: 17 + Math.random() * 5 });

    // 抛射旋转黄铜弹壳
    const sideAng = angle + Math.PI * 0.58 + (Math.random() - 0.5) * 0.3;
    const cSpd = 52 + Math.random() * 38;
    shellCasings.push({
      x: x - Math.cos(angle) * 10,
      y: y - Math.sin(angle) * 10,
      vx: Math.cos(sideAng) * cSpd,
      vy: Math.sin(sideAng) * cSpd,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 10),
      alpha: 0.95,
    });
    if (shellCasings.length > 48) shellCasings.shift();

    // 膛口火星与硝烟环
    for (let i = 0; i < 8; i++) {
      const spread = angle + (Math.random() - 0.5) * 0.72;
      const spd = i < 4 ? 85 + Math.random() * 95 : 28 + Math.random() * 48;
      particles.push({
        x,
        y,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        r: i < 4 ? 1.8 + Math.random() * 1.6 : 3.2 + Math.random() * 2.8,
        grow: i < 4 ? 0 : 6.0,
        alpha: i < 4 ? 0.95 : 0.42,
        decay: i < 4 ? 5.2 : 1.6,
        color: i < 4 ? (i % 2 === 0 ? "#FEF08A" : "#FB923C") : "#CBD5E1",
      });
    }
  }

  function spawnBounceSparks(x, y) {
    for (let i = 0; i < 7; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 125;
      sparkStreaks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        alpha: 1.0,
        decay: 5.2,
        color: i % 2 === 0 ? "#FEF08A" : "#F97316",
      });
    }
  }

  function spawnPickupBurst(x, y, kind) {
    const meta = POWERUP_META[kind] || POWERUP_META.shield;
    shockwaves.push({ x, y, r: 8, maxR: 42, alpha: 0.95, color: meta.spark, width: 3.2 });
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.25;
      const spd = 50 + Math.random() * 90;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 1.8,
        grow: 0,
        alpha: 1.0,
        decay: 2.6,
        color: i % 2 === 0 ? meta.spark : "#FFFFFF",
      });
    }
  }

  function spawnCrateBreak(x, y) {
    shockwaves.push({ x, y, r: 8, maxR: 34, alpha: 0.55, color: "#D97706", width: 2.4 });
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 135;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.6 + Math.random() * 3.8,
        grow: 0,
        alpha: 0.98,
        decay: 2.0,
        color: i % 3 === 0 ? "#F59E0B" : i % 2 === 0 ? "#B45309" : "#78350F",
      });
    }
  }

  function spawnShieldBreak(x, y) {
    shockwaves.push({ x, y, r: 14, maxR: 50, alpha: 0.95, color: "#38BDF8", width: 3.6 });
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 130;
      sparkStreaks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        alpha: 1.0,
        decay: 4.0,
        color: i % 2 === 0 ? "#E0F2FE" : "#38BDF8",
      });
    }
  }

  function spawnBarrelExplosion(x, y, blastR) {
    screenShake = Math.max(screenShake, 12.5);
    addScorchCrater(x, y, 36);
    shockwaves.push({ x, y, r: 12, maxR: blastR || 118, alpha: 0.98, color: "#FF5722", width: 5.0 });
    shockwaves.push({ x, y, r: 6, maxR: (blastR || 118) * 0.68, alpha: 0.9, color: "#FEF08A", width: 3.2 });
    particles.push({ x, y, vx: 0, vy: 0, r: 26, grow: 48, alpha: 0.95, decay: 6.5, color: "#FFFBEB" });
    for (let i = 0; i < 42; i++) {
      const ang = Math.random() * Math.PI * 2;
      const isSmoke = i >= 26;
      const spd = isSmoke ? 25 + Math.random() * 95 : 55 + Math.random() * 245;
      const colors = ["#FF4500", "#F97316", "#FACC15", "#FEF08A"];
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: isSmoke ? 7 + Math.random() * 7 : 3.2 + Math.random() * 5.5,
        grow: isSmoke ? 12 : 0,
        alpha: isSmoke ? 0.55 : 1.0,
        decay: isSmoke ? 0.85 : 1.55 + Math.random() * 0.9,
        color: isSmoke ? "#1E293B" : colors[i % colors.length],
      });
    }
    for (let s = 0; s < 14; s++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 140 + Math.random() * 220;
      sparkStreaks.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, alpha: 1, decay: 3.2, color: "#FEF08A" });
    }
  }

  function spawnTankExplosion(x, y, colorKey) {
    const pal = PALETTES[colorKey] || PALETTES.green;
    screenShake = Math.max(screenShake, 7.5);
    addScorchCrater(x, y, 25);
    shockwaves.push({ x, y, r: 10, maxR: 58, alpha: 0.92, color: "#FB923C", width: 3.8 });
    particles.push({ x, y, vx: 0, vy: 0, r: 18, grow: 32, alpha: 0.92, decay: 7.0, color: "#FFFBEB" });
    for (let i = 0; i < 30; i++) {
      const ang = Math.random() * Math.PI * 2;
      const isSmoke = i >= 20;
      const spd = isSmoke ? 20 + Math.random() * 65 : 40 + Math.random() * 175;
      const colors = [pal.body, pal.bodyHi, "#F97316", "#FACC15", "#334155"];
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: isSmoke ? 5.5 + Math.random() * 5 : 2.6 + Math.random() * 4.5,
        grow: isSmoke ? 9 : 0,
        alpha: isSmoke ? 0.5 : 1.0,
        decay: isSmoke ? 0.95 : 1.65 + Math.random() * 1.0,
        color: isSmoke ? "#334155" : colors[i % colors.length],
      });
    }
    for (let s = 0; s < 10; s++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * 170;
      sparkStreaks.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, alpha: 1, decay: 3.8, color: "#FDE047" });
    }
  }

  function spawnEmpBlast(x, y, blastR) {
    screenShake = Math.max(screenShake, 6.5);
    shockwaves.push({ x, y, r: 16, maxR: blastR || 340, alpha: 0.95, color: "#67E8F9", width: 4.5 });
    shockwaves.push({ x, y, r: 8, maxR: (blastR || 340) * 0.72, alpha: 0.85, color: "#818CF8", width: 2.8 });
    for (let i = 0; i < 24; i++) {
      const ang = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.18;
      const spd = 150 + Math.random() * 240;
      sparkStreaks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        alpha: 1.0,
        decay: 3.1,
        color: i % 2 === 0 ? "#67E8F9" : "#A5B4FC",
      });
    }
  }

  function spawnHeExplosion(x, y, blastR) {
    screenShake = Math.max(screenShake, 8.0);
    addScorchCrater(x, y, 22);
    shockwaves.push({ x, y, r: 10, maxR: blastR || 58, alpha: 0.96, color: "#F97316", width: 4.2 });
    shockwaves.push({ x, y, r: 5, maxR: (blastR || 58) * 0.65, alpha: 0.9, color: "#FEF08A", width: 2.6 });
    particles.push({ x, y, vx: 0, vy: 0, r: 15, grow: 30, alpha: 0.92, decay: 7.2, color: "#FFFBEB" });
    for (let i = 0; i < 22; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 165;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 4.0,
        grow: 0,
        alpha: 0.96,
        decay: 2.1,
        color: i % 3 === 0 ? "#FEF08A" : i % 2 === 0 ? "#F97316" : "#EF4444",
      });
    }
  }

  function spawnDashBurst(x, y, angle, colorStr = "#38BDF8") {
    dashGhosts.push({ x, y, ba: angle, alpha: 0.58, color: colorStr });
    if (dashGhosts.length > 36) dashGhosts.shift();
    shockwaves.push({ x, y, r: 8, maxR: 34, alpha: 0.78, color: colorStr, width: 2.6 });
    for (let i = 0; i < 10; i++) {
      const spread = angle + Math.PI + (Math.random() - 0.5) * 0.85;
      const spd = 65 + Math.random() * 115;
      particles.push({
        x: x - Math.cos(angle) * 10,
        y: y - Math.sin(angle) * 10,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        r: 2.2 + Math.random() * 2.4,
        grow: 0,
        alpha: 0.9,
        decay: 3.6,
        color: i % 2 === 0 ? "#67E8F9" : "#FFFBEB",
      });
    }
  }

  function drawEmpArcs(c, radius, nowSec) {
    c.save();
    c.strokeStyle = Math.floor(nowSec * 16) % 2 === 0 ? "#67E8F9" : "#A5B4FC";
    c.lineWidth = 1.8;
    for (let k = 0; k < 3; k++) {
      const base = nowSec * 5.2 + (k * Math.PI * 2) / 3;
      c.beginPath();
      for (let s = 0; s <= 4; s++) {
        const a = base + s * 0.28;
        const rr = radius + (s % 2 === 0 ? -2.5 : 3.2);
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (s === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.stroke();
    }
    c.restore();
  }

  // ==================== 本地 0ms 乐观开火与战术冲刺预测（多人模式） ====================
  function tankHasMultiHex(tank, hexId) {
    return Boolean(tank && Array.isArray(tank.hexIds) && tank.hexIds.includes(hexId));
  }

  function isMultiHexDraftActive() {
    return activeAppMode === "multiplayer" && Boolean(multiHexDraft && multiHexDraft.active);
  }

  function pickMultiHexCard(idx) {
    if (!isMultiHexDraftActive() || !multiHexDraft || multiHexDraft.locked) return;
    const choices = multiHexDraft.choices || [];
    if (idx < 0 || idx >= choices.length) return;
    multiHexPickedIdx = idx;
    multiHexDraft.locked = true;
    lastRenderedMultiHexKey = "";
    syncMultiHexDraftUI(multiHexDraft, Array.from(renderTanks.values()));
    playPickupSound();
    sendWs({ type: "hex_pick", index: idx });
  }

  function rerollMultiHexCard(idx) {
    if (!isMultiHexDraftActive() || !multiHexDraft || multiHexDraft.locked) return;
    if ((Number(multiHexDraft.rerolls) || 0) <= 0) return;
    const choices = multiHexDraft.choices || [];
    if (idx < 0 || idx >= choices.length) return;
    playBounceSound();
    sendWs({ type: "hex_reroll", index: idx });
  }

  function updateMultiHexDraftCountdown(nowMs) {
    if (!isMultiHexDraftActive() || !hexDraftTimerFillEl || !hexDraftTimerTextEl) return;
    const remSec = Math.max(0, (multiHexDeadlineMs - nowMs) / 1000);
    const pct = Math.max(0, Math.min(100, (remSec / Math.max(1, multiHexDurationSec)) * 100));
    hexDraftTimerFillEl.style.width = `${pct.toFixed(1)}%`;
    hexDraftTimerFillEl.classList.toggle("is-urgent", remSec <= 3.5);
    const locks = Array.isArray(multiHexDraft.locks) ? multiHexDraft.locks : [];
    const lockedCnt = locks.filter((l) => l.locked).length;
    hexDraftTimerTextEl.textContent = `⏱ ${remSec.toFixed(1)}s · ✓ ${lockedCnt}/${locks.length}`;
  }

  function syncMultiHexDraftUI(rawDraft, tanksList) {
    if (activeAppMode !== "multiplayer" || !hexDraftOverlayEl) return;
    if (!rawDraft || !rawDraft.active) {
      if (multiHexDraft) {
        multiHexDraft = null;
        multiHexDeadlineMs = 0;
        multiHexPickedIdx = -1;
        lastRenderedMultiHexKey = "";
      }
      hexDraftOverlayEl.classList.add("hidden");
      hexDraftOverlayEl.classList.remove("is-locked-waiting");
      return;
    }

    const myPayload =
      rawDraft.playersDraft && myId && rawDraft.playersDraft[myId]
        ? rawDraft.playersDraft[myId]
        : rawDraft;
    const choices = Array.isArray(myPayload.choices) ? myPayload.choices : [];
    const rerolls = Number(myPayload.rerolls) || 0;
    const locked = Boolean(myPayload.locked);
    const slotNum = Number(rawDraft.slot) || 1;
    const maxSlots = Number(rawDraft.maxSlots) || 4;
    const tier = rawDraft.tier || "silver";
    const locks = Array.isArray(rawDraft.locks) ? rawDraft.locks : [];
    multiHexDurationSec = Number(rawDraft.duration) || 12;

    const nowMs = performance.now();
    const targetDeadline = nowMs + Math.max(0, Number(rawDraft.remaining) || 0) * 1000;
    if (!multiHexDeadlineMs || Math.abs(targetDeadline - multiHexDeadlineMs) > 360) {
      multiHexDeadlineMs = targetDeadline;
    }
    if (!locked) {
      multiHexPickedIdx = -1;
    }

    multiHexDraft = {
      active: true,
      slot: slotNum,
      maxSlots,
      tier,
      choices,
      rerolls,
      locked,
      locks,
    };

    hexDraftOverlayEl.classList.remove("hidden");
    hexDraftOverlayEl.classList.toggle("is-locked-waiting", locked);
    if (hexDraftTimerWrapEl) hexDraftTimerWrapEl.classList.remove("hidden");
    if (hexDraftLockBarEl) hexDraftLockBarEl.classList.remove("hidden");
    updateMultiHexDraftCountdown(nowMs);

    const meTank = tanksList.find((t) => t.id === myId);
    const myOwnedIds = meTank && Array.isArray(meTank.hexIds) ? meTank.hexIds : [];
    const renderKey = [
      slotNum,
      tier,
      locked ? 1 : 0,
      multiHexPickedIdx,
      rerolls,
      choices.map((c) => c.id).join(","),
      locks.map((l) => `${l.id}:${l.locked ? 1 : 0}`).join(","),
      myOwnedIds.join(","),
    ].join("|");

    if (renderKey === lastRenderedMultiHexKey) return;
    lastRenderedMultiHexKey = renderKey;

    const tierMeta = {
      silver: { label: "SILVER · 白银阶", title: `⚡ 同步选牌 ${slotNum}/${maxSlots}` },
      gold: { label: "GOLD · 黄金阶", title: `⚡ 同步选牌 ${slotNum}/${maxSlots}` },
      prismatic: { label: "PRISMATIC · 棱彩神装", title: `⚡ 棱彩选牌 ${slotNum}/${maxSlots}` },
    }[tier] || { label: "HEXTECH", title: "⚡ 同步三选一" };

    if (hexDraftTierBadgeEl) {
      hexDraftTierBadgeEl.className = `hex-tier-pill ${tier}`;
      hexDraftTierBadgeEl.textContent = tierMeta.label;
    }
    if (hexDraftTitleEl) hexDraftTitleEl.textContent = tierMeta.title;
    if (hexDraftSubtitleEl) {
      hexDraftSubtitleEl.innerHTML = locked
        ? "<strong>✅ 已锁定</strong> · 全员就绪即刻开战"
        : `<kbd class="ui-kbd">1</kbd><kbd class="ui-kbd">2</kbd><kbd class="ui-kbd">3</kbd> 秒锁 · 🎲 ×<strong>${rerolls}</strong>`;
    }

    if (hexDraftLockBarEl) {
      hexDraftLockBarEl.innerHTML = locks
        .map((lk) => {
          const meMark = lk.id === myId ? " (你)" : lk.isBot ? " 🤖" : "";
          const markIcon = lk.locked ? "✓" : "…";
          return `
            <span class="hex-lock-player-chip${lk.locked ? " is-locked" : ""}">
              <span class="hex-lock-dot"></span>
              <span>${escapeHtml(lk.name || "玩家")}${meMark} ${markIcon}</span>
            </span>
          `;
        })
        .join("");
    }

    const tierCnMap = { silver: "白银", gold: "黄金", prismatic: "棱彩" };
    const canReroll = !locked && rerolls > 0;
    if (hexCardsRowEl) {
      hexCardsRowEl.innerHTML = choices
        .map((aug, idx) => {
          const meta = MULTI_HEX_META[aug.id] || aug;
          const isPicked = locked && (multiHexPickedIdx === idx || myOwnedIds.includes(aug.id));
          const chipsHtml = (meta.chips || [])
            .map((ch) => `<span class="hex-stat-chip">${escapeHtml(ch)}</span>`)
            .join("");
          return `
            <div class="hex-card ${aug.tier}${isPicked ? " locked-choice" : ""}" data-multi-hex-card="${idx}" title="${escapeHtml(meta.desc || aug.desc || "")}">
              <div class="hex-card-top">
                <div class="hex-card-meta-row">
                  <span class="hex-hotkey-badge">[${idx + 1}]</span>
                  <span class="hex-cat-tag">${escapeHtml(tierCnMap[aug.tier] || "")} · ${escapeHtml(meta.tag || aug.tag || "")}</span>
                </div>
                <div class="hex-emblem-circle">${aug.icon || "⚡"}</div>
                <div class="hex-card-name">${escapeHtml(aug.name || "")}</div>
                <div class="hex-stat-chips">${chipsHtml}</div>
              </div>
              <div class="hex-short-desc">${escapeHtml(meta.shortDesc || aug.desc || "")}</div>
              <div class="hex-card-actions">
                <button type="button" class="hex-select-btn" data-multi-hex-pick="${idx}" ${locked ? "disabled" : ""}>
                  ${isPicked ? "✓ 已锁" : `锁定 [${idx + 1}]`}
                </button>
                <button type="button" class="hex-reroll-btn" data-multi-hex-reroll="${idx}" title="换一张卡牌" ${canReroll ? "" : "disabled"}>
                  🎲 ×${rerolls}
                </button>
              </div>
            </div>
          `;
        })
        .join("");
    }

    if (hexOwnedPreviewBarEl) {
      const unlockRounds = [1, 3, 5, 7];
      let slotsHtml = "";
      for (let i = 0; i < maxSlots; i++) {
        const hid = myOwnedIds[i];
        const a = hid ? MULTI_HEX_META[hid] : null;
        if (a) {
          slotsHtml += `<span class="hex-mini-chip ${a.tier}" title="${escapeHtml(a.name + "：" + a.desc)}">${a.icon} ${escapeHtml(a.name)}</span>`;
        } else {
          slotsHtml += `<span class="hex-socket-empty" title="第 ${unlockRounds[i] || i * 2 + 1} 局解锁">○</span>`;
        }
      }
      hexOwnedPreviewBarEl.innerHTML = `<span class="hex-slot-sockets">${slotsHtml}</span>`;
    }
  }

  function tryPredictLocalFire() {
    if (settlementState || isMultiHexDraftActive()) return 0;
    const me = renderTanks.get(myId);
    if (!me || !me.alive || me.emp) return 0;

    const nowMs = performance.now();
    let cdMs = FIRE_COOLDOWN_MS;
    if (tankHasMultiHex(me, "sil_overclock")) cdMs *= 0.78;
    if (me.overdrive) cdMs *= 0.5;
    if (me.bushPhantom) cdMs *= 0.7;
    if (nowMs - lastLocalFireAt < cdMs) return 0;

    let myBullets = predictedBullets.size;
    for (const b of renderBullets.values()) {
      if (b.owner === myId) myBullets++;
    }
    const bonusCap = (tankHasMultiHex(me, "sil_overclock") ? 2 : 0) + (me.spread > 0 || optimisticBuffUntil.spread > nowMs ? 4 : 0);
    const maxAllowed = MAX_BULLETS_PER_TANK + bonusCap;
    if (myBullets >= maxAllowed) return 0;

    lastLocalFireAt = nowMs;
    const fid = ++fireSeq;
    const ang = myAimAngle;
    const tankR = tankHasMultiHex(me, "pri_titan_colossus") ? TANK_RADIUS * 1.22 : TANK_RADIUS;
    const muzzleDist = tankR + 8.5;
    const bx = me.x + Math.cos(ang) * muzzleDist;
    const by = me.y + Math.sin(ang) * muzzleDist;
    const useHe =
      (me.he || 0) > 0 ||
      optimisticBuffUntil.he > nowMs ||
      tankHasMultiHex(me, "pri_apocalypse_he") ||
      Boolean(me.bushPhantom);
    const bSpd = BULLET_SPEED * (useHe ? HE_SPEED_MULT : 1.0);

    predictedBullets.set(fid, {
      fid,
      x: bx,
      y: by,
      vx: Math.cos(ang) * bSpd,
      vy: Math.sin(ang) * bSpd,
      createdAt: nowMs,
      bounces: 0,
      style: useHe ? "he" : "normal",
      colorKey: me.color || "green",
    });

    me.recoil = useHe ? 6.2 : 4.8;
    spawnMuzzleFlash(bx, by, ang);
    playFireSound();
    return fid;
  }

  function tryPredictLocalDash() {
    if (settlementState || isMultiHexDraftActive()) return false;
    const me = renderTanks.get(myId);
    if (!me || !me.alive || me.emp) return false;
    const nowMs = performance.now();
    if (nowMs < localDashCdUntil || (me.dashCd && me.dashCd > 0.12)) return false;

    const [mx, my] = getMoveVector();
    const mag = Math.hypot(mx, my);
    if (mag > 1e-4) {
      localDashDirX = mx / mag;
      localDashDirY = my / mag;
    } else {
      localDashDirX = Math.cos(myAimAngle);
      localDashDirY = Math.sin(myAimAngle);
    }
    const dashAng = Math.atan2(localDashDirY, localDashDirX);
    me.ba = dashAng;
    const isPhase = tankHasMultiHex(me, "pri_phase_blink");
    const durSec = isPhase ? 0.2 : DASH_DURATION_SEC;
    const cdSec = DASH_COOLDOWN_SEC * (tankHasMultiHex(me, "sil_turbo_dash") ? 0.68 : 1.0);
    localDashUntil = nowMs + durSec * 1000;
    localDashCdUntil = nowMs + cdSec * 1000;
    spawnDashBurst(me.x, me.y, dashAng, isPhase ? "#E879F9" : "#38BDF8");
    playDashSound();
    return true;
  }

  // ==================== 同源 WebSocket 联机通信 ====================
  function applyMapGeometry(msg) {
    if (msg.arenaW) ARENA_W = msg.arenaW;
    if (msg.arenaH) ARENA_H = msg.arenaH;
    if (msg.walls) {
      walls = msg.walls;
      rebuildWallBoxes();
    }
    if (msg.water) waterCells = msg.water;
    if (msg.bushes) bushCells = msg.bushes;
  }

  function resetRoundPredictionCaches() {
    pendingInputs.length = 0;
    predictedBullets.clear();
    consumedPowerupIds.clear();
    multiMines = [];
    dashGhosts.length = 0;
    clearBattlefieldDecals();
    localDashUntil = 0;
    localDashCdUntil = 0;
    optimisticBuffUntil.shield = 0;
    optimisticBuffUntil.speed = 0;
    optimisticBuffUntil.spread = 0;
    optimisticBuffUntil.laser = 0;
    optimisticBuffUntil.he = 0;
  }

  function connectWebSocket() {
    if (activeAppMode !== "multiplayer") return;
    if (ws) {
      try {
        ws.onclose = null;
        ws.close();
      } catch (_) {}
    }

    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const qs = new URLSearchParams();
    if (desiredRoomCode) qs.set("room", desiredRoomCode);
    if (playerName) qs.set("name", playerName);

    const wsUrl = `${wsProto}//${window.location.host}/ws?${qs.toString()}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      clearTimeout(reconnectTimer);
      resetRoundPredictionCaches();
      sendWs({ type: "ping", t: performance.now() });
    };

    ws.onmessage = (ev) => {
      if (activeAppMode !== "multiplayer") return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }

      if (msg.type === "joined") {
        myId = msg.playerId;
        roomCode = msg.room;
        desiredRoomCode = roomCode;
        lanIps = msg.lanIps || [];
        if (msg.publicUrl) publicUrl = msg.publicUrl;
        updateCloudUI(msg);
        serverPort = String(msg.port || serverPort);
        applyMapGeometry(msg);
        resetRoundPredictionCaches();
        roomCodeText.textContent = roomCode;
        targetRoomInput.value = roomCode;
        if (nicknameInput && playerName) {
          nicknameInput.value = playerName;
        }

        const newUrl = `${window.location.pathname}?room=${roomCode}`;
        window.history.replaceState({}, "", newUrl);

        updateInviteDisplay();
        if (Array.isArray(msg.activeRooms)) {
          syncActiveRooms(msg.activeRooms);
        } else {
          renderActiveRoomsList();
        }
        if (msg.state) handleServerState(msg.state);
        sendWs({ type: "ping", t: performance.now() });
      } else if (msg.type === "room_list") {
        syncActiveRooms(msg.activeRooms);
      } else if (msg.type === "cloud_status") {
        updateCloudUI(msg);
        updateInviteDisplay();
        showCopyToast(`已切换至：${msg.cloudLabel || "免费公网服务器"}`);
      } else if (msg.type === "public_url") {
        publicUrl = msg.publicUrl || "";
        updateInviteDisplay();
      } else if (msg.type === "map") {
        applyMapGeometry(msg);
        renderBullets.clear();
        resetRoundPredictionCaches();
      } else if (msg.type === "state") {
        handleServerState(msg);
      } else if (msg.type === "error") {
        showCopyToast(msg.message || "加入房间失败");
      } else if (msg.type === "pong" && msg.t) {
        updateCloudUI(msg);
        if (Array.isArray(msg.activeRooms)) {
          syncActiveRooms(msg.activeRooms);
        }
        updateInviteDisplay();
        const ms = Math.max(1, Math.round(performance.now() - msg.t));
        updatePingDisplay(ms);
      }
    };

    ws.onclose = () => {
      if (activeAppMode === "multiplayer") {
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectWebSocket, 1000);
      }
    };
  }

  function sendWs(obj) {
    if (activeAppMode === "multiplayer" && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function handleServerState(st) {
    const nowMs = performance.now();
    const roundChanged = st.round && st.round !== currentRound;
    if (st.round) currentRound = st.round;

    applyMapGeometry(st);
    if (roundChanged) {
      resetRoundPredictionCaches();
    }

    if (st.hostId !== undefined) {
      hostId = st.hostId;
    }
    if (st.hexBrawl !== undefined) {
      multiHexBrawlEnabled = Boolean(st.hexBrawl);
    }
    if (st.hexUnlockedSlots !== undefined) {
      multiHexUnlockedSlots = Number(st.hexUnlockedSlots) || 0;
    }
    if (st.crates) crates = st.crates;
    if (st.barrels) barrels = st.barrels;
    if (Array.isArray(st.mines)) multiMines = st.mines;

    for (const [cid, ts] of Array.from(consumedPowerupIds.entries())) {
      if (nowMs - ts > 4000) consumedPowerupIds.delete(cid);
    }
    if (st.powerups) {
      powerups = st.powerups.filter((pu) => !consumedPowerupIds.has(pu.id));
    }

    if (st.room && st.room !== roomCode) {
      roomCode = st.room;
      roomCodeText.textContent = roomCode;
      updateInviteDisplay();
      renderActiveRoomsList();
    }
    gameMode = st.mode || "team";
    modeLabel = st.modeLabel || "1v1";
    teamScores = st.teamScores || { green: 0, gray: 0 };

    const draftPaused = Boolean(st.hexDraft && st.hexDraft.active);
    if (draftPaused) {
      pendingInputs.length = 0;
    }

    const seenIds = new Set();
    for (const t of st.tanks || []) {
      seenIds.add(t.id);
      const existing = renderTanks.get(t.id);

      if (t.id === myId) {
        const ack = Number(t.ack) || 0;
        while (pendingInputs.length > 0 && pendingInputs[0].seq <= ack) {
          pendingInputs.shift();
        }
        const recon = { x: t.x, y: t.y, ba: t.ba };
        if (t.alive && !st.settlement && !draftPaused) {
          const speedActive = Boolean(t.speed) || Boolean(t.overdrive) || optimisticBuffUntil.speed > nowMs;
          for (let i = 0; i < pendingInputs.length; i++) {
            const inp = pendingInputs[i];
            stepTankPhysicsClient(recon, inp.mx, inp.my, inp.dt, speedActive, Boolean(t.emp), inp.dashVec || null, t.hexIds);
          }
        }

        if (
          !existing ||
          roundChanged ||
          !existing.alive !== !t.alive ||
          Math.hypot(recon.x - existing.x, recon.y - existing.y) > 85
        ) {
          renderTanks.set(t.id, {
            ...t,
            x: recon.x,
            y: recon.y,
            ba: recon.ba,
            tx: recon.x,
            ty: recon.y,
            tba: recon.ba,
            tta: t.ta,
            errX: 0,
            errY: 0,
            recoil: existing ? existing.recoil : 0,
          });
        } else {
          existing.name = t.name;
          existing.isBot = t.isBot;
          existing.team = t.team;
          existing.color = t.color;
          existing.score = t.score;
          existing.kills = t.kills;
          existing.alive = t.alive;
          existing.shield = t.shield;
          existing.shieldLayers = t.shieldLayers || 0;
          existing.speed = t.speed;
          existing.overdrive = Boolean(t.overdrive);
          existing.bushPhantom = Boolean(t.bushPhantom);
          existing.laser = t.laser;
          existing.spread = t.spread;
          existing.he = t.he;
          existing.emp = t.emp;
          existing.dash = t.dash;
          existing.dashCd = t.dashCd;
          existing.hexIds = Array.isArray(t.hexIds) ? t.hexIds : [];
          existing.droneAngle = t.droneAngle;
          existing.droneAim = t.droneAim;
          existing.errX = recon.x - existing.x;
          existing.errY = recon.y - existing.y;
          existing.tba = recon.ba;
        }
      } else {
        if (
          !existing ||
          roundChanged ||
          Math.hypot(t.x - existing.x, t.y - existing.y) > 95
        ) {
          renderTanks.set(t.id, {
            ...t,
            vx: t.vx || 0,
            vy: t.vy || 0,
            tx: t.x,
            ty: t.y,
            tba: t.ba,
            tta: t.ta,
            recoil: 0,
          });
        } else {
          existing.name = t.name;
          existing.isBot = t.isBot;
          existing.team = t.team;
          existing.color = t.color;
          existing.score = t.score;
          existing.kills = t.kills;
          existing.alive = t.alive;
          existing.shield = t.shield;
          existing.shieldLayers = t.shieldLayers || 0;
          existing.speed = t.speed;
          existing.overdrive = Boolean(t.overdrive);
          existing.bushPhantom = Boolean(t.bushPhantom);
          existing.laser = t.laser;
          existing.spread = t.spread;
          existing.he = t.he;
          existing.emp = t.emp;
          existing.dash = t.dash;
          existing.dashCd = t.dashCd;
          existing.hexIds = Array.isArray(t.hexIds) ? t.hexIds : [];
          existing.droneAngle = t.droneAngle;
          existing.droneAim = t.droneAim;
          existing.tx = t.x;
          existing.ty = t.y;
          existing.vx = t.vx || 0;
          existing.vy = t.vy || 0;
          existing.tba = t.ba;
          existing.tta = t.ta;
        }
      }
    }
    for (const id of Array.from(renderTanks.keys())) {
      if (!seenIds.has(id)) renderTanks.delete(id);
    }

    const seenBullets = new Set();
    for (const b of st.bullets || []) {
      seenBullets.add(b.id);
      const bStyle = b.style || (b.he ? "he" : "normal");
      if (b.owner === myId && b.fid && predictedBullets.has(b.fid)) {
        const pb = predictedBullets.get(b.fid);
        predictedBullets.delete(b.fid);
        renderBullets.set(b.id, {
          x: pb.x,
          y: pb.y,
          tx: b.x,
          ty: b.y,
          vx: b.vx,
          vy: b.vy,
          style: bStyle,
          owner: b.owner,
        });
        continue;
      }
      const eb = renderBullets.get(b.id);
      if (!eb || Math.hypot(b.x - eb.x, b.y - eb.y) > 85) {
        renderBullets.set(b.id, {
          x: b.x,
          y: b.y,
          tx: b.x,
          ty: b.y,
          vx: b.vx,
          vy: b.vy,
          style: bStyle,
          owner: b.owner,
        });
      } else {
        eb.tx = b.x;
        eb.ty = b.y;
        eb.vx = b.vx;
        eb.vy = b.vy;
        eb.style = bStyle;
      }
    }
    for (const bid of Array.from(renderBullets.keys())) {
      if (!seenBullets.has(bid)) renderBullets.delete(bid);
    }

    for (const ev of st.events || []) {
      if (ev.type === "fire") {
        if (ev.owner === myId && ev.fid) continue;
        spawnMuzzleFlash(ev.x, ev.y, ev.angle);
        playFireSound();
        const shooter = renderTanks.get(ev.owner);
        if (shooter) shooter.recoil = ev.he ? 6.0 : 4.5;
      } else if (ev.type === "bounce") {
        spawnBounceSparks(ev.x, ev.y);
        playBounceSound();
      } else if (ev.type === "crate_break") {
        spawnCrateBreak(ev.x, ev.y);
        playBounceSound();
      } else if (ev.type === "shield_break") {
        spawnShieldBreak(ev.x, ev.y);
        optimisticBuffUntil.shield = 0;
        playBounceSound();
      } else if (ev.type === "barrel_explode") {
        spawnBarrelExplosion(ev.x, ev.y, ev.r);
        playExplosionSound(true);
      } else if (ev.type === "emp_blast") {
        spawnEmpBlast(ev.x, ev.y, ev.r);
        playEmpSound();
      } else if (ev.type === "he_explode") {
        spawnHeExplosion(ev.x, ev.y, ev.r);
        playExplosionSound(false);
      } else if (ev.type === "dash") {
        if (ev.owner !== myId) {
          spawnDashBurst(ev.x, ev.y, ev.angle, ev.phase ? "#E879F9" : "#38BDF8");
          playDashSound();
        }
      } else if (ev.type === "pickup") {
        if (ev.owner !== myId) {
          spawnPickupBurst(ev.x, ev.y, ev.kind);
          playPickupSound();
        }
      } else if (ev.type === "explode") {
        spawnTankExplosion(ev.x, ev.y, ev.color);
        playExplosionSound(false);
      } else if (ev.type === "hex_draft_start") {
        keys.clear();
        mouseDown = false;
        playPickupSound();
      } else if (ev.type === "hex_locked" && ev.owner === myId) {
        playPickupSound();
      } else if (ev.type === "round_win" && ev.winner) {
        showRoundToast(ev.winner);
      }
    }

    const totalTanks = (st.tanks || []).length;
    soloBanner.classList.toggle("hidden", totalTanks >= 2 || Boolean(st.settlement) || draftPaused);

    syncMultiHexDraftUI(st.hexDraft || null, st.tanks || []);
    updateSettlementOverlay(st.settlement, st.tanks || []);
    renderScoreboard(st.tanks || []);
    updateRoomModalUI(st.tanks || []);
  }

  // ==================== 事件驱动零延迟输入派发 ====================
  function getRawMoveVector() {
    let mx = 0;
    let my = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
    return [mx, my];
  }

  function getMoveVector() {
    if (activeAppMode === "multiplayer" && (settlementState || isMultiHexDraftActive())) return [0, 0];
    return getRawMoveVector();
  }

  function dispatchInputNow(forceSend = false) {
    if (activeAppMode !== "multiplayer") return;
    if (!ws || ws.readyState !== WebSocket.OPEN || !myId || settlementState || isMultiHexDraftActive()) return;
    const [mx, my] = getMoveVector();
    const me = renderTanks.get(myId);
    if (me && mouseInside) {
      myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
    }

    const isMoving = mx !== 0 || my !== 0;
    if (isMoving) {
      stopTailFrames = 6;
    }

    const aimChanged = Math.abs(shortestAngleDiff(lastSentTa, myAimAngle)) > 0.02;
    const shouldFire = pendingFireClick || mouseDown;
    const shouldDash = pendingDashClick;

    if (!forceSend && !isMoving && stopTailFrames <= 0 && !shouldFire && !shouldDash && !aimChanged) {
      return;
    }

    if (!isMoving && stopTailFrames > 0) {
      stopTailFrames--;
    }

    let fid = 0;
    if (shouldFire) {
      fid = pendingFireFid || tryPredictLocalFire();
      pendingFireFid = 0;
    }

    const seq = ++inputSeq;
    lastSentTa = myAimAngle;

    const pkt = {
      type: "input",
      seq,
      mx,
      my,
      ta: Number(myAimAngle.toFixed(4)),
      fire: pendingFireClick || fid > 0,
      fireHeld: mouseDown,
    };
    if (fid > 0) pkt.fid = fid;
    if (shouldDash) pkt.dash = true;

    sendWs(pkt);
    pendingFireClick = false;
    pendingDashClick = false;
  }

  function isTypingInInput() {
    const el = document.activeElement;
    return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
  }

  window.addEventListener("keydown", (e) => {
    if (isTypingInInput()) return;
    const code = e.code;

    if (activeAppMode === "multiplayer" && !e.repeat && isMultiHexDraftActive()) {
      if (code === "Digit1" || code === "Numpad1") {
        e.preventDefault();
        pickMultiHexCard(0);
        return;
      }
      if (code === "Digit2" || code === "Numpad2") {
        e.preventDefault();
        pickMultiHexCard(1);
        return;
      }
      if (code === "Digit3" || code === "Numpad3") {
        e.preventDefault();
        pickMultiHexCard(2);
        return;
      }
    }

    if (
      activeAppMode === "campaign" &&
      !e.repeat &&
      window.TankCampaign &&
      window.TankCampaign.isHexDraftOpen &&
      window.TankCampaign.isHexDraftOpen()
    ) {
      if (code === "Digit1" || code === "Numpad1") {
        e.preventDefault();
        window.TankCampaign.pickHexCard(0);
        return;
      }
      if (code === "Digit2" || code === "Numpad2") {
        e.preventDefault();
        window.TankCampaign.pickHexCard(1);
        return;
      }
      if (code === "Digit3" || code === "Numpad3") {
        e.preventDefault();
        window.TankCampaign.pickHexCard(2);
        return;
      }
    }

    if (code === "Enter") {
      if (activeAppMode === "campaign" && window.TankCampaign && window.TankCampaign.triggerEnterKeyNext()) {
        e.preventDefault();
        return;
      }
      if (activeAppMode === "multiplayer" && settlementState) {
        if (myId && (hostId === myId || Array.from(renderTanks.values()).filter((t) => !t.isBot).length <= 1)) {
          e.preventDefault();
          sendWs({ type: "next_round" });
        }
        return;
      }
    }

    if (
      code === "KeyW" ||
      code === "KeyA" ||
      code === "KeyS" ||
      code === "KeyD" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight"
    ) {
      if (activeAppMode === "start") return;
      onboardHasMoved = true;
      const had = keys.has(code);
      keys.add(code);
      e.preventDefault();
      if (!had && activeAppMode === "multiplayer" && !isMultiHexDraftActive()) dispatchInputNow(true);
    } else if (code === "ShiftLeft" || code === "ShiftRight") {
      if (activeAppMode === "start") return;
      e.preventDefault();
      if (!e.repeat) {
        onboardHasMoved = true;
        if (activeAppMode === "campaign") {
          campaignDashPulse = true;
        } else if (activeAppMode === "multiplayer" && !settlementState && !isMultiHexDraftActive()) {
          if (tryPredictLocalDash()) {
            pendingDashClick = true;
            dispatchInputNow(true);
          }
        }
      }
    } else if (code === "Space") {
      if (activeAppMode === "start") return;
      e.preventDefault();
      if (!e.repeat) {
        onboardHasFired = true;
        if (activeAppMode === "campaign") {
          campaignFirePulse = true;
        } else if (!settlementState && !isMultiHexDraftActive()) {
          pendingFireClick = true;
          pendingFireFid = tryPredictLocalFire();
          dispatchInputNow(true);
        }
      }
    } else if (code === "Escape") {
      closeMultiplayerNamePrompt();
      roomModal.classList.add("hidden");
      if (window.TankCampaign) window.TankCampaign.closeArmoryModal();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (keys.delete(e.code) && activeAppMode === "multiplayer") {
      dispatchInputNow(true);
    }
  });

  window.addEventListener("blur", () => {
    if (keys.size > 0 || mouseDown) {
      keys.clear();
      mouseDown = false;
      campaignFirePulse = false;
      campaignDashPulse = false;
      if (activeAppMode === "multiplayer") dispatchInputNow(true);
    }
  });

  function updateMouseCoords(e) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    mouseArenaX = ((e.clientX - rect.left) / rect.width) * ARENA_W;
    mouseArenaY = ((e.clientY - rect.top) / rect.height) * ARENA_H;
    mouseInside = true;
  }

  window.addEventListener("mousemove", updateMouseCoords);

  canvas.addEventListener("mousedown", (e) => {
    ensureAudio();
    if (e.button === 2) {
      e.preventDefault();
      if (activeAppMode === "campaign") {
        updateMouseCoords(e);
        campaignDashPulse = true;
        return;
      }
      if (activeAppMode === "multiplayer" && !settlementState && !isMultiHexDraftActive()) {
        updateMouseCoords(e);
        const me = renderTanks.get(myId);
        if (me) {
          myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
        }
        if (tryPredictLocalDash()) {
          pendingDashClick = true;
          dispatchInputNow(true);
        }
      }
      return;
    }
    if (e.button === 0) {
      if (activeAppMode === "campaign") {
        onboardHasFired = true;
        updateMouseCoords(e);
        mouseDown = true;
        campaignFirePulse = true;
        return;
      }
      if (activeAppMode !== "multiplayer") return;
      if (!roomModal.classList.contains("hidden")) {
        roomModal.classList.add("hidden");
        return;
      }
      if (settlementState || isMultiHexDraftActive()) return;
      onboardHasFired = true;
      updateMouseCoords(e);
      const me = renderTanks.get(myId);
      if (me) {
        myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
      }
      mouseDown = true;
      pendingFireClick = true;
      pendingFireFid = tryPredictLocalFire();
      dispatchInputNow(true);
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0 && mouseDown) {
      mouseDown = false;
      if (activeAppMode === "multiplayer" && !isMultiHexDraftActive()) dispatchInputNow(true);
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  setInterval(() => dispatchInputNow(false), 1000 / 30);

  setInterval(() => {
    if (activeAppMode === "multiplayer") {
      sendWs({ type: "ping", t: performance.now() });
    }
  }, 1500);

  setInterval(() => {
    fetch("/healthz", { cache: "no-store" }).catch(() => {});
  }, 240000);

  // ==================== 按钮与结算交互绑定 ====================
  if (nextRoundBtn) {
    nextRoundBtn.addEventListener("click", () => {
      ensureAudio();
      sendWs({ type: "next_round" });
    });
  }

  if (settlementRestartBtn) {
    settlementRestartBtn.addEventListener("click", () => {
      ensureAudio();
      sendWs({ type: "restart_game" });
    });
  }

  if (restartGameBtn) {
    restartGameBtn.addEventListener("click", () => {
      ensureAudio();
      sendWs({ type: "restart_game" });
    });
  }

  if (multiHexBadgeBtn) {
    multiHexBadgeBtn.addEventListener("click", () => {
      ensureAudio();
      toggleOrOpenRoomModal(true);
    });
  }

  if (multiHexToggleBtn) {
    multiHexToggleBtn.addEventListener("click", () => {
      ensureAudio();
      sendWs({ type: "toggle_hex_brawl" });
    });
  }

  if (multiHexResetBtn) {
    multiHexResetBtn.addEventListener("click", () => {
      ensureAudio();
      sendWs({ type: "reset_hex_brawl" });
    });
  }

  if (hexCardsRowEl) {
    hexCardsRowEl.addEventListener("click", (ev) => {
      if (!isMultiHexDraftActive()) return;
      ensureAudio();
      const rerollBtn = ev.target.closest("[data-multi-hex-reroll]");
      if (rerollBtn) {
        ev.stopPropagation();
        rerollMultiHexCard(Number(rerollBtn.getAttribute("data-multi-hex-reroll")));
        return;
      }
      const pickBtn = ev.target.closest("[data-multi-hex-pick]");
      if (pickBtn) {
        ev.stopPropagation();
        pickMultiHexCard(Number(pickBtn.getAttribute("data-multi-hex-pick")));
        return;
      }
      const cardEl = ev.target.closest("[data-multi-hex-card]");
      if (cardEl) {
        pickMultiHexCard(Number(cardEl.getAttribute("data-multi-hex-card")));
      }
    });
  }

  function toggleOrOpenRoomModal(forceOpen = false) {
    if (forceOpen) {
      roomModal.classList.remove("hidden");
    } else {
      roomModal.classList.toggle("hidden");
    }
    if (!roomModal.classList.contains("hidden")) {
      if (nicknameInput && playerName && !nicknameInput.value.trim()) {
        nicknameInput.value = playerName;
      }
      renderActiveRoomsList();
      requestActiveRooms(false);
    }
  }

  inviteBtn.addEventListener("click", () => {
    ensureAudio();
    copyInviteToClipboard();
    toggleOrOpenRoomModal(false);
  });

  roomCodeBtn.addEventListener("click", () => {
    ensureAudio();
    toggleOrOpenRoomModal(false);
  });

  if (openLobbyRoomsBtn) {
    openLobbyRoomsBtn.addEventListener("click", () => {
      ensureAudio();
      toggleOrOpenRoomModal(true);
    });
  }

  if (refreshRoomsBtn) {
    refreshRoomsBtn.addEventListener("click", () => {
      ensureAudio();
      requestActiveRooms(true);
    });
  }

  if (createNewRoomBtn) {
    createNewRoomBtn.addEventListener("click", () => {
      joinPublicRoomByCode("");
    });
  }

  if (activeRoomsListEl) {
    activeRoomsListEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-join-room]");
      if (!btn || btn.disabled) return;
      const targetCode = btn.getAttribute("data-join-room") || "";
      if (targetCode) {
        joinPublicRoomByCode(targetCode);
      }
    });
  }

  closeModalBtn.addEventListener("click", () => {
    roomModal.classList.add("hidden");
  });

  copyInviteBtn.addEventListener("click", () => {
    copyInviteToClipboard();
  });

  quick2v2Btn.addEventListener("click", () => {
    ensureAudio();
    sendWs({ type: "bot_action", action: "2v2" });
  });

  quickFfaBtn.addEventListener("click", () => {
    ensureAudio();
    sendWs({ type: "bot_action", action: "ffa5" });
  });

  joinRoomBtn.addEventListener("click", () => {
    const newName = nicknameInput.value.trim().slice(0, 12);
    if (newName) {
      playerName = newName;
      try {
        window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, newName);
      } catch (_) {}
      sendWs({ type: "rename", name: newName });
    }

    const code = targetRoomInput.value.trim();
    if (code && !/^\d{4}$/.test(code)) {
      showCopyToast("请输入 4 位数字房间号（如 4826）");
      return;
    }

    desiredRoomCode = code;
    sendWs({ type: "join_room", room: code, name: newName || playerName });
    showCopyToast(code ? `已切换至房间 ${code}` : "已创建新房间");
  });

  nicknameInput.addEventListener("change", () => {
    const nm = nicknameInput.value.trim().slice(0, 12);
    if (nm) {
      playerName = nm;
      try {
        window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, nm);
      } catch (_) {}
      sendWs({ type: "rename", name: nm });
    } else if (playerName) {
      nicknameInput.value = playerName;
    }
  });

  if (clusterGlobalBtn) {
    clusterGlobalBtn.addEventListener("click", () => {
      sendWs({ type: "set_cloud_cluster", cluster: "global" });
    });
  }
  if (clusterCnBtn) {
    clusterCnBtn.addEventListener("click", () => {
      sendWs({ type: "set_cloud_cluster", cluster: "cn" });
    });
  }

  modeTeamBtn.addEventListener("click", () => sendWs({ type: "set_mode", mode: "team" }));
  modeFfaBtn.addEventListener("click", () => sendWs({ type: "set_mode", mode: "ffa" }));
  switchTeamBtn.addEventListener("click", () => sendWs({ type: "switch_team" }));
  newMapBtn.addEventListener("click", () => sendWs({ type: "new_map" }));
  resetScoreBtn.addEventListener("click", () => sendWs({ type: "reset_score" }));

  soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.textContent = soundEnabled ? "🔊 音效" : "🔇 静音";
  });

  document.querySelectorAll(".bot-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ensureAudio();
      const act = btn.getAttribute("data-bot");
      sendWs({ type: "bot_action", action: act });
    });
  });

  // ==================== 高精度材质、离屏缓存地面/装甲墙与实体渲染引擎 ====================
  function lerpAngle(a, b, t) {
    const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  }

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

  function detHash(a, b) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  // 1. 离屏预渲染：战术石板与混凝土试炼场地砖（0.1ms/帧极速绘制）
  let groundCacheCanvas = null;
  let groundCacheW = 0;
  let groundCacheH = 0;

  function ensureArenaGroundCanvas() {
    if (groundCacheCanvas && groundCacheW === ARENA_W && groundCacheH === ARENA_H) {
      return groundCacheCanvas;
    }
    groundCacheW = ARENA_W;
    groundCacheH = ARENA_H;
    groundCacheCanvas = document.createElement("canvas");
    groundCacheCanvas.width = ARENA_W;
    groundCacheCanvas.height = ARENA_H;
    const g = groundCacheCanvas.getContext("2d");

    g.fillStyle = "#DCE1E8";
    g.fillRect(0, 0, ARENA_W, ARENA_H);

    const cols = Math.round(ARENA_W / CELL_SIZE);
    const rows = Math.round(ARENA_H / CELL_SIZE);
    const tileTones = ["#E4E8EE", "#DFE4EC", "#E8ECF2", "#DCE1EA"];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * CELL_SIZE;
        const y = r * CELL_SIZE;
        const h = detHash(c + 1, r + 1);
        g.fillStyle = tileTones[Math.floor(h * tileTones.length)];
        g.fillRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2);

        // 石板左上受光斜切高光与右下微阴影
        g.strokeStyle = "rgba(255, 255, 255, 0.58)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x + 1.5, y + CELL_SIZE - 1.5);
        g.lineTo(x + 1.5, y + 1.5);
        g.lineTo(x + CELL_SIZE - 1.5, y + 1.5);
        g.stroke();

        g.strokeStyle = "rgba(100, 116, 139, 0.22)";
        g.beginPath();
        g.moveTo(x + CELL_SIZE - 1.5, y + 1.5);
        g.lineTo(x + CELL_SIZE - 1.5, y + CELL_SIZE - 1.5);
        g.lineTo(x + 1.5, y + CELL_SIZE - 1.5);
        g.stroke();

        // 细微石材颗粒肌理
        for (let k = 0; k < 4; k++) {
          const sx = x + 10 + detHash(c * 7 + k, r * 13 + k) * (CELL_SIZE - 20);
          const sy = y + 10 + detHash(c * 19 + k, r * 5 + k) * (CELL_SIZE - 20);
          g.fillStyle = k % 2 === 0 ? "rgba(71, 85, 105, 0.08)" : "rgba(255, 255, 255, 0.35)";
          g.fillRect(sx, sy, 1.8, 1.8);
        }
      }
    }

    // 地面装甲板十字接缝铆钉
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const ix = c * CELL_SIZE;
        const iy = r * CELL_SIZE;
        g.fillStyle = "rgba(100, 116, 139, 0.34)";
        g.beginPath();
        g.arc(ix, iy, 2.1, 0, Math.PI * 2);
        g.fill();
      }
    }

    // 中央竞技场战术罗盘暗纹
    g.save();
    g.translate(ARENA_W * 0.5, ARENA_H * 0.5);
    g.strokeStyle = "rgba(71, 85, 105, 0.085)";
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0, 0, 108, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([10, 8]);
    g.beginPath();
    g.arc(0, 0, 146, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.restore();

    // 四周内边缘立体环境光遮蔽暗角
    const edgeGradTop = g.createLinearGradient(0, 0, 0, 38);
    edgeGradTop.addColorStop(0, "rgba(15, 23, 42, 0.14)");
    edgeGradTop.addColorStop(1, "rgba(15, 23, 42, 0)");
    g.fillStyle = edgeGradTop;
    g.fillRect(0, 0, ARENA_W, 38);

    const edgeGradBot = g.createLinearGradient(0, ARENA_H - 38, 0, ARENA_H);
    edgeGradBot.addColorStop(0, "rgba(15, 23, 42, 0)");
    edgeGradBot.addColorStop(1, "rgba(15, 23, 42, 0.14)");
    g.fillStyle = edgeGradBot;
    g.fillRect(0, ARENA_H - 38, ARENA_W, 38);

    return groundCacheCanvas;
  }

  // 2. 离屏预渲染：3D 斜切钢甲迷宫墙 + 投射阴影 + 铆钉转角立柱
  let wallCacheCanvas = null;
  let wallCacheSig = "";

  function ensureArenaWallCanvas(wallsList) {
    const sig = `${ARENA_W}x${ARENA_H}:` + wallsList.map((w) => w.join(",")).join("|");
    if (wallCacheCanvas && wallCacheSig === sig) return wallCacheCanvas;
    wallCacheSig = sig;
    wallCacheCanvas = document.createElement("canvas");
    wallCacheCanvas.width = ARENA_W;
    wallCacheCanvas.height = ARENA_H;
    const wc = wallCacheCanvas.getContext("2d");

    // (a) 墙体向右下投射的立体软阴影
    wc.save();
    wc.strokeStyle = "rgba(15, 23, 42, 0.22)";
    wc.lineCap = "round";
    for (let i = 0; i < wallsList.length; i++) {
      const [x1, y1, x2, y2] = wallsList[i];
      wc.lineWidth = 9.5;
      wc.beginPath();
      wc.moveTo(x1 + 4.5, y1 + 5.5);
      wc.lineTo(x2 + 4.5, y2 + 5.5);
      wc.stroke();
    }
    wc.restore();

    // (b) 装甲墙暗钢底座描边
    wc.lineCap = "square";
    const nodeMap = new Map();
    for (let i = 0; i < wallsList.length; i++) {
      const [x1, y1, x2, y2] = wallsList[i];
      const isBorder =
        (x1 === 0 && x2 === 0) ||
        (y1 === 0 && y2 === 0) ||
        (x1 === ARENA_W && x2 === ARENA_W) ||
        (y1 === ARENA_H && y2 === ARENA_H);
      wc.strokeStyle = "#0F172A";
      wc.lineWidth = isBorder ? 11.5 : 8.8;
      wc.beginPath();
      wc.moveTo(x1, y1);
      wc.lineTo(x2, y2);
      wc.stroke();

      if (!isBorder) {
        nodeMap.set(`${x1},${y1}`, [x1, y1]);
        nodeMap.set(`${x2},${y2}`, [x2, y2]);
      }
    }

    // (c) 墙体顶面拉丝钢灰装甲层与高光棱边
    for (let i = 0; i < wallsList.length; i++) {
      const [x1, y1, x2, y2] = wallsList[i];
      const isBorder =
        (x1 === 0 && x2 === 0) ||
        (y1 === 0 && y2 === 0) ||
        (x1 === ARENA_W && x2 === ARENA_W) ||
        (y1 === ARENA_H && y2 === ARENA_H);
      wc.strokeStyle = isBorder ? "#334155" : "#526075";
      wc.lineWidth = isBorder ? 6.8 : 4.8;
      wc.beginPath();
      wc.moveTo(x1, y1);
      wc.lineTo(x2, y2);
      wc.stroke();

      if (!isBorder) {
        wc.strokeStyle = "#CBD5E1";
        wc.lineWidth = 1.3;
        wc.beginPath();
        wc.moveTo(x1 - 0.9, y1 - 0.9);
        wc.lineTo(x2 - 0.9, y2 - 0.9);
        wc.stroke();
      }
    }

    // (d) 外框钢甲边界
    wc.strokeStyle = "#0F172A";
    wc.lineWidth = 9.0;
    wc.strokeRect(2.5, 2.5, ARENA_W - 5.0, ARENA_H - 5.0);
    wc.strokeStyle = "#475569";
    wc.lineWidth = 4.2;
    wc.strokeRect(3.2, 3.2, ARENA_W - 6.4, ARENA_H - 6.4);

    // (e) 迷宫墙端点与转角处的钢甲铆钉立柱帽
    for (const [nx, ny] of nodeMap.values()) {
      if (nx <= 2 || nx >= ARENA_W - 2 || ny <= 2 || ny >= ARENA_H - 2) continue;
      roundRectPath(wc, nx - 5.2, ny - 5.2, 10.4, 10.4, 2.2);
      wc.fillStyle = "#334155";
      wc.fill();
      wc.lineWidth = 1.6;
      wc.strokeStyle = "#0F172A";
      wc.stroke();

      wc.fillStyle = "#CBD5E1";
      wc.beginPath();
      wc.arc(nx - 0.4, ny - 0.4, 1.7, 0, Math.PI * 2);
      wc.fill();
    }

    return wallCacheCanvas;
  }

  function drawGroundAndDecals(c, dt) {
    c.drawImage(ensureArenaGroundCanvas(), 0, 0);

    // 爆炸焦黑弹坑贴花
    for (let i = 0; i < scorchMarks.length; i++) {
      const sm = scorchMarks[i];
      c.save();
      c.translate(sm.x, sm.y);
      const grad = c.createRadialGradient(0, 0, 2, 0, 0, sm.r);
      grad.addColorStop(0, `rgba(15, 23, 42, ${sm.alpha * 0.72})`);
      grad.addColorStop(0.48, `rgba(30, 41, 59, ${sm.alpha * 0.42})`);
      grad.addColorStop(1, "rgba(30, 41, 59, 0)");
      c.fillStyle = grad;
      c.beginPath();
      c.arc(0, 0, sm.r, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = `rgba(15, 23, 42, ${sm.alpha * 0.35})`;
      c.lineWidth = 1.3;
      for (let k = 0; k < 6; k++) {
        const a = sm.seed + (Math.PI * 2 * k) / 6;
        c.beginPath();
        c.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
        c.lineTo(Math.cos(a + 0.15) * sm.r * 0.78, Math.sin(a + 0.15) * sm.r * 0.78);
        c.stroke();
      }
      c.restore();
    }

    // 战车双侧橡胶钢履带压痕
    for (let i = treadMarks.length - 1; i >= 0; i--) {
      const tm = treadMarks[i];
      if (dt > 0) tm.alpha -= 0.058 * dt;
      if (tm.alpha <= 0.01) {
        treadMarks.splice(i, 1);
        continue;
      }
      c.save();
      c.fillStyle = `rgba(30, 41, 59, ${tm.alpha})`;
      for (const [tx, ty] of [[tm.x1, tm.y1], [tm.x2, tm.y2]]) {
        c.save();
        c.translate(tx, ty);
        c.rotate(tm.angle);
        c.fillRect(-1.8, -tm.w * 0.5, 3.4, tm.w);
        c.restore();
      }
      c.restore();
    }

    // 抛射落地的黄铜弹壳
    for (let i = shellCasings.length - 1; i >= 0; i--) {
      const sc = shellCasings[i];
      if (dt > 0) {
        sc.x += sc.vx * dt;
        sc.y += sc.vy * dt;
        sc.vx *= Math.pow(0.03, dt);
        sc.vy *= Math.pow(0.03, dt);
        sc.rot += sc.vrot * dt;
        sc.vrot *= Math.pow(0.04, dt);
        sc.alpha -= 0.28 * dt;
      }
      if (sc.alpha <= 0.02) {
        shellCasings.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = sc.alpha;
      c.translate(sc.x, sc.y);
      c.rotate(sc.rot);
      c.fillStyle = "#FACC15";
      c.strokeStyle = "#713F12";
      c.lineWidth = 0.8;
      c.fillRect(-2.6, -1.1, 5.2, 2.2);
      c.strokeRect(-2.6, -1.1, 5.2, 2.2);
      c.restore();
    }
  }

  function drawArenaWalls(c, wallsList = walls) {
    c.drawImage(ensureArenaWallCanvas(wallsList), 0, 0);
  }

  function drawWaterCells(c, nowSec, list = waterCells) {
    for (let i = 0; i < list.length; i++) {
      const [wc, wr] = list[i];
      const x = wc * CELL_SIZE + 2.5;
      const y = wr * CELL_SIZE + 2.5;
      const sz = CELL_SIZE - 5;

      c.save();
      // 石质池岸外框
      roundRectPath(c, x - 1.5, y - 1.5, sz + 3, sz + 3, 9);
      c.fillStyle = "#94A3B8";
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = "#475569";
      c.stroke();

      // 水域深浅立体渐变
      roundRectPath(c, x, y, sz, sz, 7.5);
      c.clip();
      const wGrad = c.createLinearGradient(x, y, x + sz, y + sz);
      wGrad.addColorStop(0, "#0284C7");
      wGrad.addColorStop(0.5, "#38BDF8");
      wGrad.addColorStop(1, "#0EA5E9");
      c.fillStyle = wGrad;
      c.fillRect(x, y, sz, sz);

      // 浅滩内侧白沫水际线
      roundRectPath(c, x + 2.5, y + 2.5, sz - 5, sz - 5, 6);
      c.strokeStyle = "rgba(224, 242, 254, 0.62)";
      c.lineWidth = 2.4;
      c.stroke();

      // 水底鹅卵石细节
      c.fillStyle = "rgba(12, 74, 110, 0.22)";
      c.beginPath();
      c.ellipse(x + 18, y + 48, 5, 3.2, 0.3, 0, Math.PI * 2);
      c.ellipse(x + 48, y + 20, 4.2, 2.8, -0.4, 0, Math.PI * 2);
      c.fill();

      // 动态双层焦散波纹与阳光反光点
      const waveShift = Math.sin(nowSec * 2.4 + wc * 1.3 + wr) * 4.2;
      c.strokeStyle = "rgba(255, 255, 255, 0.52)";
      c.lineWidth = 1.6;
      c.lineCap = "round";
      for (let row = 0; row < 3; row++) {
        const wy = y + 16 + row * 17;
        const dir = row % 2 === 0 ? 1 : -1;
        c.beginPath();
        c.moveTo(x + 11 + waveShift * dir, wy);
        c.quadraticCurveTo(x + sz * 0.5, wy - 4.5 * dir, x + sz - 11 + waveShift * dir, wy);
        c.stroke();
      }

      const glintAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(nowSec * 4.2 + wc * 2.1 + wr));
      c.fillStyle = `rgba(255, 255, 255, ${glintAlpha})`;
      c.beginPath();
      c.arc(x + 24 + waveShift * 0.6, y + 26, 2.1, 0, Math.PI * 2);
      c.arc(x + 44 - waveShift * 0.5, y + 44, 1.6, 0, Math.PI * 2);
      c.fill();

      // 岸边内投影
      c.strokeStyle = "rgba(12, 74, 110, 0.38)";
      c.lineWidth = 3;
      c.strokeRect(x, y, sz, sz);
      c.restore();
    }
  }

  function drawCrates(c, list = crates) {
    for (let i = 0; i < list.length; i++) {
      const cr = list[i];
      const x = cr.x - CRATE_HALF;
      const y = cr.y - CRATE_HALF;
      const w = CRATE_HALF * 2;

      c.save();
      // 地面接触阴影
      roundRectPath(c, x + 3.5, y + 4.5, w, w, 5);
      c.fillStyle = "rgba(15, 23, 42, 0.24)";
      c.fill();

      // 实木箱体斜切渐变
      roundRectPath(c, x, y, w, w, 4.5);
      const woodGrad = c.createLinearGradient(x, y, x + w, y + w);
      woodGrad.addColorStop(0, "#DF9E55");
      woodGrad.addColorStop(0.55, "#C37D38");
      woodGrad.addColorStop(1, "#965A1E");
      c.fillStyle = woodGrad;
      c.fill();
      c.lineWidth = 2.0;
      c.strokeStyle = "#3E230B";
      c.stroke();

      // 内部木板条纹理
      c.fillStyle = "#B36E2C";
      c.fillRect(x + 5, y + 5, w - 10, w - 10);
      c.strokeStyle = "rgba(62, 35, 11, 0.45)";
      c.lineWidth = 1.1;
      for (let py = y + 12; py < y + w - 6; py += 7.5) {
        c.beginPath();
        c.moveTo(x + 5, py);
        c.lineTo(x + w - 5, py);
        c.stroke();
      }

      // 交叉加固木梁与内边框
      c.strokeStyle = "#D8964E";
      c.lineWidth = 4.2;
      c.beginPath();
      c.moveTo(x + 6.5, y + 6.5);
      c.lineTo(x + w - 6.5, y + w - 6.5);
      c.stroke();
      c.strokeStyle = "#5C3412";
      c.lineWidth = 1.5;
      c.strokeRect(x + 5, y + 5, w - 10, w - 10);

      // 四角黑铁包角护片与银色铆钉
      const corners = [
        [x + 1, y + 1],
        [x + w - 9, y + 1],
        [x + 1, y + w - 9],
        [x + w - 9, y + w - 9],
      ];
      for (const [cx, cy] of corners) {
        c.fillStyle = "#334155";
        c.fillRect(cx, cy, 8, 8);
        c.strokeStyle = "#0F172A";
        c.lineWidth = 1;
        c.strokeRect(cx, cy, 8, 8);
        c.fillStyle = "#CBD5E1";
        c.beginPath();
        c.arc(cx + 4, cy + 4, 1.3, 0, Math.PI * 2);
        c.fill();
      }

      // 受损裂纹与内部微光透出
      if (cr.hp <= 1) {
        c.strokeStyle = "#FEF08A";
        c.lineWidth = 3.2;
        c.beginPath();
        c.moveTo(cr.x - 10, cr.y - 12);
        c.lineTo(cr.x - 1, cr.y - 2);
        c.lineTo(cr.x + 8, cr.y + 4);
        c.lineTo(cr.x + 3, cr.y + 13);
        c.stroke();

        c.strokeStyle = "#1C0F04";
        c.lineWidth = 1.8;
        c.stroke();
      }
      c.restore();
    }
  }

  function drawBarrels(c, nowSec, list = barrels) {
    const pulse = 0.5 + 0.5 * Math.sin(nowSec * 6.0);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      c.save();
      c.translate(b.x, b.y);

      // 底部阴影与热能危险微光
      c.beginPath();
      c.arc(3, 4, BARREL_RADIUS + 1.5, 0, Math.PI * 2);
      c.fillStyle = "rgba(15, 23, 42, 0.28)";
      c.fill();

      c.beginPath();
      c.arc(0, 0, BARREL_RADIUS + 3.5 + pulse * 2.2, 0, Math.PI * 2);
      c.fillStyle = `rgba(239, 68, 68, ${0.1 + pulse * 0.14})`;
      c.fill();

      // 3D 圆柱顶盖金属径向高光
      const bGrad = c.createRadialGradient(-4.5, -4.5, 1.5, 0, 0, BARREL_RADIUS);
      bGrad.addColorStop(0, "#FF7B6B");
      bGrad.addColorStop(0.52, "#DC2626");
      bGrad.addColorStop(1, "#7F1D1D");
      c.beginPath();
      c.arc(0, 0, BARREL_RADIUS, 0, Math.PI * 2);
      c.fillStyle = bGrad;
      c.fill();
      c.lineWidth = 2.2;
      c.strokeStyle = "#18181B";
      c.stroke();

      // 钢制滚箍内环
      c.beginPath();
      c.arc(0, 0, BARREL_RADIUS - 2.8, 0, Math.PI * 2);
      c.strokeStyle = "rgba(254, 202, 202, 0.38)";
      c.lineWidth = 1.2;
      c.stroke();

      // 黄黑菱形高爆警示牌
      c.save();
      c.rotate(Math.PI * 0.25);
      roundRectPath(c, -5.6, -5.6, 11.2, 11.2, 2);
      c.fillStyle = pulse > 0.45 ? "#FACC15" : "#F59E0B";
      c.fill();
      c.lineWidth = 1.4;
      c.strokeStyle = "#18181B";
      c.stroke();
      c.restore();

      // 顶部泄压阀口与闪烁引信灯
      c.beginPath();
      c.arc(-5.5, -5.5, 2.1, 0, Math.PI * 2);
      c.fillStyle = "#CBD5E1";
      c.fill();
      c.lineWidth = 1;
      c.strokeStyle = "#0F172A";
      c.stroke();

      c.beginPath();
      c.arc(0, 0, 2.7, 0, Math.PI * 2);
      c.fillStyle = pulse > 0.5 ? "#FEF08A" : "#DC2626";
      c.fill();
      c.stroke();

      c.restore();
    }
  }

  function drawPowerups(c, nowSec, list = powerups, ignoreConsumed = false) {
    for (let i = 0; i < list.length; i++) {
      const pu = list[i];
      if (!ignoreConsumed && consumedPowerupIds.has(pu.id)) continue;

      const meta = POWERUP_META[pu.kind] || POWERUP_META.shield;
      const img = SKILL_IMAGES[pu.kind];
      const bob = Math.sin(nowSec * 4.0 + pu.id) * 2.8;
      const pulseScale = 1 + 0.09 * Math.sin(nowSec * 5.2 + pu.id);

      c.save();
      // 地面全息投影金属底座
      c.translate(pu.x, pu.y);
      c.beginPath();
      c.arc(0, 2, 16.5, 0, Math.PI * 2);
      c.fillStyle = "rgba(15, 23, 42, 0.20)";
      c.fill();

      c.save();
      c.rotate(nowSec * 1.6 + pu.id);
      c.beginPath();
      c.arc(0, 0, 18.5, 0, Math.PI * 2);
      c.strokeStyle = meta.spark;
      c.lineWidth = 1.6;
      c.setLineDash([5, 5]);
      c.stroke();
      c.restore();

      // 悬浮能量球主体
      c.translate(0, bob - 1.5);
      c.beginPath();
      c.arc(0, 0, 20.5 * pulseScale, 0, Math.PI * 2);
      c.fillStyle = meta.aura;
      c.fill();

      if (img && img.complete && img.naturalWidth > 0) {
        c.drawImage(img, -17, -17, 34, 34);
      } else {
        c.beginPath();
        c.arc(0, 0, 15, 0, Math.PI * 2);
        c.fillStyle = meta.spark;
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = "#181818";
        c.stroke();
      }

      // 水晶球高光弧面反光
      c.beginPath();
      c.arc(-5, -6, 6.5, Math.PI * 0.95, Math.PI * 1.65);
      c.strokeStyle = "rgba(255, 255, 255, 0.65)";
      c.lineWidth = 2.0;
      c.lineCap = "round";
      c.stroke();

      c.restore();
    }
  }

  function drawBushes(c, meTank, list = bushCells, nowSec = performance.now() / 1000) {
    for (let i = 0; i < list.length; i++) {
      const [bc, br] = list[i];
      const cx = (bc + 0.5) * CELL_SIZE;
      const cy = (br + 0.5) * CELL_SIZE;

      const inBush = Boolean(meTank && Math.hypot(meTank.x - cx, meTank.y - cy) < 48);
      const alpha = inBush ? 0.38 : 0.94;
      const swayX = Math.sin(nowSec * 2.1 + bc * 0.9 + br * 0.6) * 1.6;
      const swayY = Math.cos(nowSec * 1.8 + bc * 0.5 + br * 1.1) * 1.2;

      c.save();
      // 树冠落地柔影
      c.fillStyle = "rgba(15, 23, 42, 0.18)";
      c.beginPath();
      c.arc(cx + 4, cy + 5, 27, 0, Math.PI * 2);
      c.fill();

      c.globalAlpha = alpha;
      c.translate(cx + swayX, cy + swayY);

      // 底层深绿暗部叶簇
      const baseTufts = [
        [-15, -12, 16.5],
        [14, -12, 15.5],
        [-14, 13, 15.5],
        [15, 12, 16.5],
        [0, 2, 19.5],
      ];
      c.fillStyle = "#166534";
      c.strokeStyle = "#052E16";
      c.lineWidth = 1.6;
      for (const [ox, oy, rad] of baseTufts) {
        c.beginPath();
        c.arc(ox, oy, rad, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }

      // 中层鲜翠树冠
      const midTufts = [
        [-13, -13, 13.5, "#22C55E"],
        [12, -12, 12.5, "#16A34A"],
        [-12, 11, 12.5, "#16A34A"],
        [13, 10, 13.5, "#22C55E"],
        [0, -1, 16.5, "#22C55E"],
      ];
      for (const [ox, oy, rad, col] of midTufts) {
        c.beginPath();
        c.arc(ox, oy, rad, 0, Math.PI * 2);
        c.fillStyle = col;
        c.fill();
      }

      // 顶层向阳嫩绿高光叶片
      c.fillStyle = "#86EFAC";
      for (const [lx, ly, lr] of [[-14, -16, 5.2], [10, -15, 4.5], [-3, -5, 6.8], [11, 7, 4.8]]) {
        c.beginPath();
        c.arc(lx, ly, lr, 0, Math.PI * 2);
        c.fill();
      }

      if (inBush) {
        c.globalAlpha = 0.75;
        c.strokeStyle = "#4ADE80";
        c.lineWidth = 1.5;
        c.setLineDash([5, 5]);
        c.beginPath();
        c.arc(0, 0, 26, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }
  }

  // ==================== 高精度流光曳光弹头渲染（多人与单人通用） ====================
  function drawStylizedProjectile(c, b) {
    const vx = b.vx || 0;
    const vy = b.vy || 0;
    const ang = Math.atan2(vy, vx);
    const style = b.style || "normal";
    const r = style === "he" ? (b.radius || 5.1) : (b.radius || 4.3);

    const coreCol = "#FFFBEB";
    let jacketCol = "#F59E0B";
    let tailCol = "rgba(251, 191, 36, 0.55)";
    let tailLen = 19;

    if (style === "he") {
      jacketCol = "#F97316";
      tailCol = "rgba(239, 68, 68, 0.84)";
      tailLen = 29;
    } else if (style === "rail") {
      jacketCol = "#38BDF8";
      tailCol = "rgba(56, 189, 248, 0.78)";
      tailLen = 30;
    } else if (style === "boss_rail") {
      jacketCol = "#F43F5E";
      tailCol = "rgba(244, 63, 94, 0.78)";
      tailLen = 32;
    } else if (style === "venom") {
      jacketCol = "#10B981";
      tailCol = "rgba(16, 185, 129, 0.68)";
      tailLen = 22;
    } else if (style === "drone") {
      jacketCol = "#0EA5E9";
      tailCol = "rgba(14, 165, 233, 0.68)";
      tailLen = 18;
    } else if (style === "boss_heavy") {
      jacketCol = "#EF4444";
      tailCol = "rgba(239, 68, 68, 0.72)";
      tailLen = 24;
    } else if (b.colorKey && PALETTES[b.colorKey]) {
      jacketCol = PALETTES[b.colorKey].tracer;
      tailCol = PALETTES[b.colorKey].glow;
      tailLen = 20;
    } else if (b.ownerType === "player") {
      jacketCol = "#4ADE80";
      tailCol = "rgba(74, 222, 128, 0.62)";
      tailLen = 21;
    } else if (b.ownerType === "enemy") {
      jacketCol = "#FB7185";
      tailCol = "rgba(251, 113, 133, 0.58)";
      tailLen = 19;
    }

    c.save();
    c.translate(b.x, b.y);
    c.rotate(ang);

    // 地面微投影
    c.fillStyle = "rgba(15, 23, 42, 0.16)";
    c.beginPath();
    c.ellipse(-2, 4.5, r * 1.4, r * 0.75, 0, 0, Math.PI * 2);
    c.fill();

    // 锥形流光曳光尾迹
    const tGrad = c.createLinearGradient(2, 0, -tailLen, 0);
    tGrad.addColorStop(0, tailCol);
    tGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = tGrad;
    c.beginPath();
    c.moveTo(2, -r * 0.92);
    c.lineTo(-tailLen, 0);
    c.lineTo(2, r * 0.92);
    c.closePath();
    c.fill();

    // 外发光晕圈
    c.fillStyle = tailCol;
    c.beginPath();
    c.ellipse(0, 0, r * 1.65, r * 1.25, 0, 0, Math.PI * 2);
    c.fill();

    // 尖头穿甲弹体
    c.beginPath();
    c.moveTo(r * 1.55, 0);
    c.quadraticCurveTo(r * 0.5, -r * 0.95, -r * 1.05, -r * 0.78);
    c.lineTo(-r * 1.05, r * 0.78);
    c.quadraticCurveTo(r * 0.5, r * 0.95, r * 1.55, 0);
    c.closePath();
    c.fillStyle = jacketCol;
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = "#0F172A";
    c.stroke();

    // 炽白高能弹芯
    c.fillStyle = coreCol;
    c.beginPath();
    c.ellipse(r * 0.25, 0, r * 0.72, r * 0.42, 0, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  function drawMultiMines(c, nowSec) {
    if (!multiMines || multiMines.length === 0) return;
    for (let i = 0; i < multiMines.length; i++) {
      const m = multiMines[i];
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 9.5 + (m.id || i));
      c.save();
      c.translate(m.x, m.y);
      c.beginPath();
      c.arc(0, 0, 28, 0, Math.PI * 2);
      c.strokeStyle = `rgba(249, 115, 22, ${(0.22 + pulse * 0.25).toFixed(2)})`;
      c.lineWidth = 1.3;
      c.setLineDash([5, 4]);
      c.stroke();
      c.setLineDash([]);

      c.beginPath();
      c.arc(0, 0, 8.6, 0, Math.PI * 2);
      c.fillStyle = "#1E293B";
      c.fill();
      c.lineWidth = 1.8;
      c.strokeStyle = "#F59E0B";
      c.stroke();

      c.beginPath();
      c.arc(0, 0, 3.6 + pulse * 1.4, 0, Math.PI * 2);
      c.fillStyle = pulse > 0.5 ? "#EF4444" : "#FBBF24";
      c.fill();
      c.restore();
    }
  }

  // ==================== 高精细度金属装甲多人坦克渲染 ====================
  function drawTopDownTank(c, tank, isMe, humanCount, nowSec, nowMs) {
    const pal = PALETTES[tank.color] || PALETTES.green;
    const aim = isMe && mouseInside ? myAimAngle : tank.ta;
    const isTitan = tankHasMultiHex(tank, "pri_titan_colossus");
    const scaleMult = isTitan ? 1.22 : 1.0;

    // 记录履带压痕与滚动相位
    const trackPhase = recordTankTread(tank.id, tank.x, tank.y, tank.ba, 11.0 * scaleMult, 4.8 * scaleMult);

    // 光学反射激光瞄准束
    if (hasEffectiveBuff(tank, isMe, "laser", nowMs)) {
      const muzzleX = tank.x + Math.cos(aim) * (TANK_RADIUS * scaleMult + 9);
      const muzzleY = tank.y + Math.sin(aim) * (TANK_RADIUS * scaleMult + 9);
      const pts = traceLaserSight(muzzleX, muzzleY, aim);
      c.save();
      c.strokeStyle = isMe ? "rgba(244, 63, 94, 0.28)" : "rgba(244, 63, 94, 0.14)";
      c.lineWidth = 5.0;
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.stroke();

      c.strokeStyle = isMe ? "rgba(225, 29, 72, 0.88)" : "rgba(225, 29, 72, 0.42)";
      c.lineWidth = 1.8;
      c.setLineDash([7, 5]);
      c.stroke();
      c.setLineDash([]);
      const endPt = pts[pts.length - 1];
      c.fillStyle = "#FB7185";
      c.beginPath();
      c.arc(endPt[0], endPt[1], 3.2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    c.save();
    c.translate(tank.x, tank.y);

    if (isTitan) {
      c.save();
      c.rotate(-nowSec * 1.1);
      c.beginPath();
      c.arc(0, 0, 29.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(232, 121, 249, 0.55)";
      c.lineWidth = 1.8;
      c.setLineDash([8, 5]);
      c.stroke();
      c.restore();
    }
    if (tank.overdrive) {
      c.beginPath();
      c.arc(0, 0, 25.5 * scaleMult, 0, Math.PI * 2);
      c.strokeStyle = "rgba(168, 85, 247, 0.78)";
      c.lineWidth = 2.1;
      c.stroke();
    } else if (tank.bushPhantom) {
      c.beginPath();
      c.arc(0, 0, 24.0 * scaleMult, 0, Math.PI * 2);
      c.strokeStyle = "rgba(74, 222, 128, 0.72)";
      c.lineWidth = 1.8;
      c.stroke();
    }

    c.save();
    c.scale(scaleMult, scaleMult);

    // 战车立体落地阴影
    c.save();
    c.translate(3.5, 4.5);
    c.rotate(tank.ba);
    roundRectPath(c, -16.5, -14.2, 33, 28.4, 5);
    c.fillStyle = "rgba(15, 23, 42, 0.26)";
    c.fill();
    c.restore();

    const speedBuff = hasEffectiveBuff(tank, isMe, "speed", nowMs);
    if (speedBuff) {
      c.beginPath();
      c.arc(0, 0, 22.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(245, 158, 11, 0.78)";
      c.lineWidth = 2.4;
      c.stroke();
    }

    // ---------- 1. 车体与动态滚动履带 ----------
    c.save();
    c.rotate(tank.ba);

    // 车头战术探照灯微光锥
    for (const ly of [-6.2, 6.2]) {
      const beam = c.createLinearGradient(14, ly, 36, ly);
      beam.addColorStop(0, "rgba(254, 240, 138, 0.32)");
      beam.addColorStop(1, "rgba(254, 240, 138, 0)");
      c.fillStyle = beam;
      c.beginPath();
      c.moveTo(14, ly - 1.8);
      c.lineTo(35, ly - 6.5);
      c.lineTo(35, ly + 6.5);
      c.lineTo(14, ly + 1.8);
      c.closePath();
      c.fill();
    }

    // 氮气加速状态尾部双喷焰
    if (speedBuff) {
      const fl = 9 + Math.sin(nowSec * 38) * 3.2;
      for (const jy of [-5.5, 5.5]) {
        c.fillStyle = "#FACC15";
        c.beginPath();
        c.moveTo(-15.5, jy - 2.2);
        c.lineTo(-15.5 - fl, jy);
        c.lineTo(-15.5, jy + 2.2);
        c.closePath();
        c.fill();
      }
    }

    // 左右重型钢履带与动态滚动履带齿
    const trackOffsets = [-14.2, 8.2];
    for (const ty of trackOffsets) {
      roundRectPath(c, -16.5, ty, 33, 6.0, 2.4);
      c.fillStyle = pal.track;
      c.fill();
      c.lineWidth = 1.8;
      c.strokeStyle = "#0F172A";
      c.stroke();

      c.save();
      roundRectPath(c, -15.5, ty + 0.6, 31, 4.8, 1.8);
      c.clip();
      c.fillStyle = "#52525B";
      const shift = ((trackPhase % 5.5) + 5.5) % 5.5;
      for (let gx = -18 + shift; gx <= 16; gx += 5.5) {
        c.fillRect(gx, ty + 0.6, 2.2, 4.8);
      }
      c.restore();

      // 翼子板金属护条
      c.fillStyle = pal.fender;
      c.fillRect(-13.5, ty > 0 ? ty - 0.6 : ty + 5.2, 27, 1.4);
    }

    // 倾斜复合装甲车体（金属光泽线性渐变）
    const hullGrad = c.createLinearGradient(-15, -10, 15, 10);
    hullGrad.addColorStop(0, pal.bodyHi);
    hullGrad.addColorStop(0.48, pal.body);
    hullGrad.addColorStop(1, pal.bodyLo);

    c.beginPath();
    c.moveTo(-14.8, -8.2);
    c.lineTo(-11.2, -10.2);
    c.lineTo(12.2, -9.8);
    c.lineTo(15.4, -6.6);
    c.lineTo(15.4, 6.6);
    c.lineTo(12.2, 9.8);
    c.lineTo(-11.2, 10.2);
    c.lineTo(-14.8, 8.2);
    c.closePath();
    c.fillStyle = hullGrad;
    c.fill();
    c.lineWidth = 1.9;
    c.strokeStyle = "#0F172A";
    c.stroke();

    // 车首倾斜防弹折线与车尾发动机散热百叶窗
    c.strokeStyle = "rgba(255, 255, 255, 0.42)";
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(10.5, -7.2);
    c.lineTo(10.5, 7.2);
    c.stroke();

    roundRectPath(c, -13.0, -5.8, 5.2, 11.6, 1.4);
    c.fillStyle = "#1E293B";
    c.fill();
    c.strokeStyle = pal.detail;
    c.lineWidth = 1;
    c.stroke();
    c.strokeStyle = "#64748B";
    for (let gy = -3.8; gy <= 3.8; gy += 2.5) {
      c.beginPath();
      c.moveTo(-12.0, gy);
      c.lineTo(-8.8, gy);
      c.stroke();
    }

    // 双前照灯珠
    for (const ly of [-6.2, 6.2]) {
      c.fillStyle = "#FEF08A";
      c.beginPath();
      c.arc(14.2, ly, 1.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    // ---------- 2. 独立旋转炮塔与制退主炮 ----------
    const recoilOffset = tank.recoil || 0;
    c.save();
    c.rotate(aim);

    // 炮塔投射在车体甲板上的阴影
    c.fillStyle = "rgba(15, 23, 42, 0.25)";
    roundRectPath(c, -7.2 - recoilOffset * 0.3, -5.2, 16.2, 14.0, 5.2);
    c.fill();

    // 阶梯式防盾与加厚金属炮管 + 炮口制退器
    const spreadActive = hasEffectiveBuff(tank, isMe, "spread", nowMs);
    c.strokeStyle = "#0F172A";
    c.lineWidth = 1.8;

    if (spreadActive) {
      for (const offA of [-0.14, 0, 0.14]) {
        c.save();
        c.rotate(offA);
        roundRectPath(c, 4 - recoilOffset, -2.0, 17.5, 4.0, 1.2);
        c.fillStyle = "#475569";
        c.fill();
        c.stroke();
        c.restore();
      }
    } else {
      const bGrad = c.createLinearGradient(0, -3, 0, 3);
      bGrad.addColorStop(0, "#94A3B8");
      bGrad.addColorStop(0.5, "#475569");
      bGrad.addColorStop(1, "#1E293B");
      roundRectPath(c, 4 - recoilOffset, -2.7, 18.2, 5.4, 1.4);
      c.fillStyle = bGrad;
      c.fill();
      c.stroke();

      // 炮管涂装识别箍环
      c.fillStyle = pal.bodyHi;
      c.fillRect(11.5 - recoilOffset, -2.3, 2.4, 4.6);

      // T型双室炮口制退器
      roundRectPath(c, 20.5 - recoilOffset, -3.8, 4.2, 7.6, 1.2);
      c.fillStyle = "#1E293B";
      c.fill();
      c.stroke();
    }

    // 炮根装甲防盾
    roundRectPath(c, 4.5 - recoilOffset * 0.5, -4.4, 5.0, 8.8, 1.6);
    c.fillStyle = pal.bodyLo;
    c.fill();
    c.stroke();

    // 多面体铸造炮塔
    const tGrad = c.createLinearGradient(-8, -7, 8, 7);
    tGrad.addColorStop(0, pal.turretHi);
    tGrad.addColorStop(0.55, pal.turret);
    tGrad.addColorStop(1, pal.bodyLo);

    c.beginPath();
    c.moveTo(-8.8 - recoilOffset * 0.35, -5.0);
    c.lineTo(-4.2 - recoilOffset * 0.35, -7.4);
    c.lineTo(5.5 - recoilOffset * 0.35, -6.6);
    c.lineTo(8.0 - recoilOffset * 0.35, -3.6);
    c.lineTo(8.0 - recoilOffset * 0.35, 3.6);
    c.lineTo(5.5 - recoilOffset * 0.35, 6.6);
    c.lineTo(-4.2 - recoilOffset * 0.35, 7.4);
    c.lineTo(-8.8 - recoilOffset * 0.35, 5.0);
    c.closePath();
    c.fillStyle = tGrad;
    c.fill();
    c.stroke();

    // 车长指挥塔舱盖与蓝宝石潜望镜
    c.beginPath();
    c.arc(-2.2 - recoilOffset * 0.35, -1.6, 3.2, 0, Math.PI * 2);
    c.fillStyle = pal.bodyLo;
    c.fill();
    c.lineWidth = 1.3;
    c.stroke();

    c.beginPath();
    c.arc(3.5 - recoilOffset * 0.35, 2.2, 1.9, 0, Math.PI * 2);
    c.fillStyle = "#38BDF8";
    c.fill();
    c.lineWidth = 1.0;
    c.stroke();
    c.restore();

    // ---------- 3. 圣盾全息能量罩（支持双层金耀圣盾） ----------
    if (hasEffectiveBuff(tank, isMe, "shield", nowMs) || (tank.shieldLayers || 0) > 0) {
      c.save();
      c.rotate(nowSec * 1.9);
      const sGrad = c.createRadialGradient(0, 0, 12, 0, 0, 24.5);
      sGrad.addColorStop(0, "rgba(56, 189, 248, 0.03)");
      sGrad.addColorStop(1, "rgba(56, 189, 248, 0.28)");
      c.beginPath();
      c.arc(0, 0, 24.5, 0, Math.PI * 2);
      c.fillStyle = sGrad;
      c.fill();
      c.lineWidth = 2.3;
      c.setLineDash([9, 4]);
      c.strokeStyle = "#0EA5E9";
      c.stroke();
      if ((tank.shieldLayers || 0) >= 2) {
        c.rotate(-nowSec * 3.1);
        c.beginPath();
        c.arc(0, 0, 27.2, 0, Math.PI * 2);
        c.lineWidth = 2.0;
        c.setLineDash([6, 4]);
        c.strokeStyle = "#FBBF24";
        c.stroke();
      }
      c.restore();
    }

    // 穿甲高爆弹装填红金能量光环
    if ((tank.he || 0) > 0 || (isMe && optimisticBuffUntil.he > nowMs) || tankHasMultiHex(tank, "pri_apocalypse_he")) {
      c.beginPath();
      c.arc(0, 0, 21.0, 0, Math.PI * 2);
      c.strokeStyle = "rgba(249, 115, 22, 0.85)";
      c.lineWidth = 1.9;
      c.stroke();
    }

    // EMP 电磁瘫痪电弧
    if (tank.emp) {
      drawEmpArcs(c, 21.5, nowSec);
    }

    c.restore(); // 结束 scaleMult 车体缩放

    // 黄金自律浮游激光僚机 (gld_twin_drone)
    if (tankHasMultiHex(tank, "gld_twin_drone")) {
      const orbitA = typeof tank.droneAngle === "number" ? tank.droneAngle : nowSec * 2.3;
      const dAim = typeof tank.droneAim === "number" ? tank.droneAim : aim;
      const orbitR = 30.0 * scaleMult;
      const dx = Math.cos(orbitA) * orbitR;
      const dy = Math.sin(orbitA) * orbitR;
      c.save();
      c.translate(dx, dy);
      c.rotate(dAim);
      c.beginPath();
      c.moveTo(8.5, 0);
      c.lineTo(-5.5, -5.8);
      c.lineTo(-2.5, 0);
      c.lineTo(-5.5, 5.8);
      c.closePath();
      c.fillStyle = "#F59E0B";
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = "#FEF3C7";
      c.stroke();
      c.beginPath();
      c.arc(1.5, 0, 2.2, 0, Math.PI * 2);
      c.fillStyle = "#38BDF8";
      c.fill();
      c.restore();
    }

    // 战术冲刺流光残影采样与自身冷却条
    if (tank.dash || (isMe && nowMs < localDashUntil)) {
      if (Math.random() < 0.65) {
        const ghostCol = tankHasMultiHex(tank, "pri_phase_blink") ? "#E879F9" : "#38BDF8";
        dashGhosts.push({ x: tank.x, y: tank.y, ba: tank.ba, alpha: 0.44, color: ghostCol });
        if (dashGhosts.length > 36) dashGhosts.shift();
      }
    }

    if (isMe) {
      const maxDashCd = DASH_COOLDOWN_SEC * (tankHasMultiHex(tank, "sil_turbo_dash") ? 0.68 : 1.0);
      const cdRemSec = Math.max((localDashCdUntil - nowMs) / 1000, Number(tank.dashCd) || 0);
      if (cdRemSec > 0.04) {
        const ratio = Math.max(0, Math.min(1, 1 - cdRemSec / maxDashCd));
        roundRectPath(c, -14, 20.5 * scaleMult, 28, 4.2, 2.1);
        c.fillStyle = "rgba(15, 23, 42, 0.82)";
        c.fill();
        roundRectPath(c, -13, 21.3 * scaleMult, 26 * ratio, 2.6, 1.3);
        c.fillStyle = tankHasMultiHex(tank, "pri_phase_blink") ? "#E879F9" : "#38BDF8";
        c.fill();
      }
    }

    // ---------- 4. 清晰悬浮玩家用户名铭牌 + 海克斯微缩图标 ----------
    const hexIconsStr =
      Array.isArray(tank.hexIds) && tank.hexIds.length > 0
        ? tank.hexIds.map((hid) => (MULTI_HEX_META[hid] ? MULTI_HEX_META[hid].icon : "")).join("")
        : "";
    if (isMe || !tank.isBot || hexIconsStr) {
      const baseLabel = (isMe ? (tank.name || playerName) : tank.name) || "AI";
      const label = hexIconsStr ? `${baseLabel} ${hexIconsStr}` : baseLabel;
      c.font =
        (isMe ? "800 12.5px " : "700 12px ") +
        '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      const tw = c.measureText(label).width;
      const dotSpace = 10;
      const pw = tw + 16 + dotSpace;
      const ph = 19;
      const py = -26 * scaleMult - ph;
      roundRectPath(c, -pw * 0.5, py, pw, ph, 9.5);
      c.fillStyle = isMe ? "rgba(15, 23, 42, 0.90)" : "rgba(15, 23, 42, 0.82)";
      c.fill();
      c.lineWidth = isMe ? 1.4 : 1.2;
      c.strokeStyle = isMe ? pal.tracer : pal.body;
      c.stroke();

      // 左侧阵营识别微光圆点
      c.beginPath();
      c.arc(-pw * 0.5 + 8.5, py + ph * 0.5, 3.1, 0, Math.PI * 2);
      c.fillStyle = isMe ? pal.tracer : pal.body;
      c.fill();

      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = isMe ? "#FFFBEB" : "#E2E8F0";
      c.fillText(label, dotSpace * 0.42, py + ph * 0.5 + 0.5);
    }

    c.restore();
  }

  function stepAndDrawParticles(c, dt) {
    // 0. 战术冲刺全息残影
    for (let i = dashGhosts.length - 1; i >= 0; i--) {
      const dg = dashGhosts[i];
      dg.alpha -= 2.8 * dt;
      if (dg.alpha <= 0) {
        dashGhosts.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = Math.max(0, dg.alpha);
      c.translate(dg.x, dg.y);
      c.rotate(dg.ba);
      roundRectPath(c, -15.5, -11.5, 31, 23, 4.5);
      c.fillStyle = dg.color || "#38BDF8";
      c.fill();
      c.restore();
    }

    // 1. 炮口方向性烈焰闪光
    for (let i = muzzleFlashes.length - 1; i >= 0; i--) {
      const mf = muzzleFlashes[i];
      mf.life -= dt;
      if (mf.life <= 0) {
        muzzleFlashes.splice(i, 1);
        continue;
      }
      const ratio = mf.life / mf.maxLife;
      const sz = mf.size * (0.65 + 0.35 * ratio);
      c.save();
      c.translate(mf.x, mf.y);
      c.rotate(mf.angle);
      c.globalAlpha = ratio;

      c.fillStyle = "rgba(251, 146, 60, 0.78)";
      c.beginPath();
      c.moveTo(-2, -4.5);
      c.lineTo(sz * 1.15, 0);
      c.lineTo(-2, 4.5);
      c.moveTo(0, -2);
      c.lineTo(sz * 0.55, -sz * 0.45);
      c.lineTo(sz * 0.25, 0);
      c.lineTo(sz * 0.55, sz * 0.45);
      c.closePath();
      c.fill();

      c.fillStyle = "#FFFBEB";
      c.beginPath();
      c.ellipse(sz * 0.28, 0, sz * 0.42, 3.0, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // 2. 冲击波光环
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.r += (sw.maxR - sw.r) * (1 - Math.pow(0.0008, dt));
      sw.alpha -= 2.6 * dt;
      if (sw.alpha <= 0) {
        shockwaves.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = Math.max(0, sw.alpha);
      c.strokeStyle = sw.color;
      c.lineWidth = sw.width || 3.5;
      c.beginPath();
      c.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // 3. 高速跳弹金属火花线
    for (let i = sparkStreaks.length - 1; i >= 0; i--) {
      const sp = sparkStreaks[i];
      const px = sp.x;
      const py = sp.y;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= Math.pow(0.12, dt);
      sp.vy *= Math.pow(0.12, dt);
      sp.alpha -= sp.decay * dt;
      if (sp.alpha <= 0) {
        sparkStreaks.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = Math.max(0, sp.alpha);
      c.strokeStyle = sp.color;
      c.lineWidth = 2.0;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(px - sp.vx * 0.022, py - sp.vy * 0.022);
      c.lineTo(sp.x, sp.y);
      c.stroke();
      c.restore();
    }

    // 4. 体积烟雾与爆炸火球粒子
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.18, dt);
      p.vy *= Math.pow(0.18, dt);
      if (p.grow) p.r += p.grow * dt;
      p.alpha -= p.decay * dt;
      if (p.alpha <= 0) {
        particles.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = Math.max(0, p.alpha);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  // ==================== 初始化单人闯关引擎桥接 ====================
  if (window.TankCampaign) {
    window.TankCampaign.init({
      drawGroundLayer(c, dt) {
        drawGroundAndDecals(c, dt);
      },
      drawWallsLayer(c, wallsList) {
        drawArenaWalls(c, wallsList);
      },
      drawTerrainLayer(c, nowSec, wList, cList, bList, pList) {
        drawWaterCells(c, nowSec, wList);
        drawCrates(c, cList);
        drawBarrels(c, nowSec, bList);
        drawPowerups(c, nowSec, pList, true);
      },
      drawBushesLayer(c, meTank, bList, nowSec) {
        drawBushes(c, meTank, bList, nowSec);
      },
      drawProjectile: drawStylizedProjectile,
      recordTankTread,
      clearBattlefieldDecals,
      resetCombatTransientState,
      traceLaserCustom: traceLaserSightCustom,
      spawnMuzzleFlash,
      spawnBounceSparks,
      spawnPickupBurst,
      spawnCrateBreak,
      spawnShieldBreak,
      spawnBarrelExplosion,
      spawnTankExplosion,
      spawnEmpBlast,
      spawnHeExplosion,
      spawnDashBurst,
      drawEmpArcs,
      spawnShockwave,
      playFireSound,
      playBounceSound,
      playPickupSound,
      playExplosionSound,
      playEmpSound,
      playDashSound,
      playResultFanfare,
      showToast: showCopyToast,
      getMoveVector: getRawMoveVector,
      getMouseArena: () => [mouseArenaX, mouseArenaY],
      consumeFireIntent() {
        const fired = campaignFirePulse || mouseDown;
        campaignFirePulse = false;
        return fired;
      },
      consumeDashIntent() {
        const dashed = campaignDashPulse;
        campaignDashPulse = false;
        return dashed;
      },
      ensureCampaignModeActive(stageNum) {
        if (activeAppMode !== "campaign") {
          enterCampaignMode(stageNum);
        } else {
          resetCombatTransientState();
          ensureRenderLoopRunning();
          resizeCanvas();
          if (window.TankCampaign) {
            window.TankCampaign.enterCampaign(stageNum);
          }
        }
      },
    });
  }

  // ==================== 主渲染循环（前置 RAF 保活 + 异常隔离 + 矩阵栈保护） ====================
  let lastFrameTime = performance.now();
  let rafScheduled = false;

  function ensureRenderLoopRunning() {
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(renderLoop);
    }
  }

  function renderLoop(now) {
    rafScheduled = false;
    ensureRenderLoopRunning();

    try {
      fpsFrameCount++;
      if (now - fpsLastSample >= 400) {
        const fps = Math.round((fpsFrameCount * 1000) / (now - fpsLastSample));
        if (fpsValueEl) fpsValueEl.textContent = String(fps);
        if (campFpsValueEl) campFpsValueEl.textContent = String(fps);
        fpsFrameCount = 0;
        fpsLastSample = now;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      const nowSec = now / 1000;

      // 实时驱动启动界面与改装厂中的动态进化战车预览画布
      if (window.TankCampaign) {
        window.TankCampaign.renderPreviewCanvases(now);
      }

      if (activeAppMode === "start") {
        renderStartScreenBg(dt, nowSec);
        return;
      }

      if (onboardHasMoved && onboardMoveAlpha > 0) {
        onboardMoveAlpha = Math.max(0, onboardMoveAlpha - dt * 2.2);
      }
      if (onboardHasFired && onboardFireAlpha > 0) {
        onboardFireAlpha = Math.max(0, onboardFireAlpha - dt * 2.2);
      }

      if (activeAppMode === "campaign" && window.TankCampaign) {
        window.TankCampaign.step(dt, now);

        const scaleX = canvas.width / ARENA_W;
        const scaleY = canvas.height / ARENA_H;
        ctx.save();
        try {
          ctx.scale(scaleX, scaleY);

          if (screenShake > 0.1) {
            const sx = (Math.random() - 0.5) * screenShake;
            const sy = (Math.random() - 0.5) * screenShake;
            ctx.translate(sx, sy);
            screenShake *= Math.pow(0.04, dt);
          } else {
            screenShake = 0;
          }

          window.TankCampaign.render(ctx, now, dt);
          stepAndDrawParticles(ctx, dt);
          drawTacticalReticleAndMoveGuide(ctx, window.TankCampaign.getPlayerCenter ? window.TankCampaign.getPlayerCenter() : null, nowSec);
        } finally {
          ctx.restore();
        }
        return;
      }

      // ---------- 多人联机模式 0ms 物理预测与渲染 ----------
      if (isMultiHexDraftActive()) {
        updateMultiHexDraftCountdown(now);
      }

      const me = renderTanks.get(myId);
      const draftFrozen = isMultiHexDraftActive();
      if (me && me.alive && !settlementState && !draftFrozen) {
        const [mx, my] = getMoveVector();
        const speedActive = hasEffectiveBuff(me, true, "speed", now) || Boolean(me.overdrive);
        const activeDashVec = now < localDashUntil ? [localDashDirX, localDashDirY] : null;
        const myR = tankHasMultiHex(me, "pri_titan_colossus") ? TANK_RADIUS * 1.22 : TANK_RADIUS;
        const myAmph = tankHasMultiHex(me, "sil_amphibious");
        const myTitan = tankHasMultiHex(me, "pri_titan_colossus");
        stepTankPhysicsClient(me, mx, my, dt, speedActive, Boolean(me.emp), activeDashVec, me.hexIds);

        if (!(activeDashVec && myTitan)) {
          for (const other of renderTanks.values()) {
            if (other.id === myId || !other.alive) continue;
            const otherR = tankHasMultiHex(other, "pri_titan_colossus") ? TANK_RADIUS * 1.22 : TANK_RADIUS;
            const dx = me.x - other.x;
            const dy = me.y - other.y;
            const dist = Math.hypot(dx, dy);
            const minDist = myR + otherR;
            if (dist > 1e-4 && dist < minDist) {
              const push = minDist - dist;
              me.x += (dx / dist) * push;
              me.y += (dy / dist) * push;
              resolveTankObstaclesClient(me, myR, myAmph, myTitan);
            }
          }
        }

        const pickupRange = myR + POWERUP_RADIUS;
        for (let i = powerups.length - 1; i >= 0; i--) {
          const pu = powerups[i];
          if (consumedPowerupIds.has(pu.id)) continue;
          if (Math.hypot(me.x - pu.x, me.y - pu.y) <= pickupRange) {
            consumedPowerupIds.set(pu.id, now);
            powerups.splice(i, 1);
            if (optimisticBuffUntil[pu.kind] !== undefined) {
              optimisticBuffUntil[pu.kind] = now + 650;
            }
            if (tankHasMultiHex(me, "sil_scavenger")) {
              localDashCdUntil = 0;
              optimisticBuffUntil.speed = now + 2200;
            }
            if (pu.kind === "emp") {
              spawnEmpBlast(pu.x, pu.y, 340);
              playEmpSound();
            } else {
              spawnPickupBurst(pu.x, pu.y, pu.kind);
              playPickupSound();
            }
            const meta = POWERUP_META[pu.kind];
            if (meta && meta.toast) showCopyToast(meta.toast);
          }
        }

        if (mx !== 0 || my !== 0 || activeDashVec || pendingInputs.length > 0) {
          pendingInputs.push({ seq: inputSeq + 1, mx, my, dt, dashVec: activeDashVec });
          if (pendingInputs.length > 90) pendingInputs.shift();
        }

        if (me.errX || me.errY) {
          const corr = 1 - Math.pow(0.0005, dt);
          me.x += me.errX * corr;
          me.y += me.errY * corr;
          me.errX *= 1 - corr;
          me.errY *= 1 - corr;
          if (Math.abs(me.errX) < 0.05) me.errX = 0;
          if (Math.abs(me.errY) < 0.05) me.errY = 0;
        }

        if (mouseInside) {
          myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
        }
      }

      const scaleX = canvas.width / ARENA_W;
      const scaleY = canvas.height / ARENA_H;
      ctx.save();
      try {
        ctx.scale(scaleX, scaleY);

        if (screenShake > 0.1) {
          const sx = (Math.random() - 0.5) * screenShake;
          const sy = (Math.random() - 0.5) * screenShake;
          ctx.translate(sx, sy);
          screenShake *= Math.pow(0.04, dt);
        } else {
          screenShake = 0;
        }

        drawGroundAndDecals(ctx, dt);
        drawWaterCells(ctx, nowSec);
        drawCrates(ctx);
        drawBarrels(ctx, nowSec);
        drawMultiMines(ctx, nowSec);
        drawPowerups(ctx, nowSec);
        drawArenaWalls(ctx, walls);

        if (!settlementState && !draftFrozen) {
          const bulletBlend = 1 - Math.pow(0.001, dt);

          for (const b of renderBullets.values()) {
            const targetRef = { x: b.tx, y: b.ty, vx: b.vx, vy: b.vy, bounces: 0 };
            stepBulletPhysicsClient(b, dt);
            stepBulletPhysicsClient(targetRef, dt);
            b.tx = targetRef.x;
            b.ty = targetRef.y;
            b.x += (b.tx - b.x) * bulletBlend;
            b.y += (b.ty - b.y) * bulletBlend;
            const ownerTank = renderTanks.get(b.owner);
            b.colorKey = ownerTank ? ownerTank.color : "gray";
            drawStylizedProjectile(ctx, b);
          }

          for (const [fid, pb] of Array.from(predictedBullets.entries())) {
            const maxB = me && tankHasMultiHex(me, "sil_ricochet") ? BULLET_MAX_BOUNCES + 4 : BULLET_MAX_BOUNCES;
            if (now - pb.createdAt > 750 || pb.bounces > maxB) {
              predictedBullets.delete(fid);
              continue;
            }
            stepBulletPhysicsClient(pb, dt);
            drawStylizedProjectile(ctx, pb);
          }
        }

        const remoteSmooth = 1 - Math.pow(0.0002, dt);
        const angSmooth = 1 - Math.pow(0.0004, dt);
        let humanCount = 0;
        for (const t of renderTanks.values()) {
          if (!t.isBot) humanCount++;
        }

        for (const t of renderTanks.values()) {
          if (t.id !== myId) {
            if (t.alive && !settlementState && !draftFrozen && (t.vx || t.vy)) {
              t.tx += t.vx * dt;
              t.ty += t.vy * dt;
              const rRad = tankHasMultiHex(t, "pri_titan_colossus") ? TANK_RADIUS * 1.22 : TANK_RADIUS;
              resolveTankObstaclesClient(
                {
                  get x() { return t.tx; },
                  set x(v) { t.tx = v; },
                  get y() { return t.ty; },
                  set y(v) { t.ty = v; },
                },
                rRad,
                tankHasMultiHex(t, "sil_amphibious"),
                tankHasMultiHex(t, "pri_titan_colossus")
              );
            }
            t.x += (t.tx - t.x) * remoteSmooth;
            t.y += (t.ty - t.y) * remoteSmooth;
            t.ba = lerpAngle(t.ba, t.tba, angSmooth);
            t.ta = lerpAngle(t.ta, t.tta, angSmooth);
          }
          if (t.recoil > 0) {
            t.recoil = Math.max(0, t.recoil - 24 * dt);
          }
          if (t.alive) {
            drawTopDownTank(ctx, t, t.id === myId, humanCount, nowSec, now);
          }
        }

        drawBushes(ctx, me && me.alive ? me : null, bushCells, nowSec);
        stepAndDrawParticles(ctx, dt);
        drawTacticalReticleAndMoveGuide(ctx, me && me.alive && !settlementState && !draftFrozen ? me : null, nowSec);
      } finally {
        ctx.restore();
      }
    } catch (err) {
      console.error("[TankFight] renderLoop error:", err);
    }
  }

  // 零文字战场内嵌视觉引导：战车脚下四向微光箭头（移动即消隐）+ 战术准星环
  function drawTacticalReticleAndMoveGuide(c, focusTank, nowSec) {
    if (focusTank && onboardMoveAlpha > 0.02) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.2);
      const dist = 34 + pulse * 3.5;
      c.save();
      c.translate(focusTank.x, focusTank.y);
      c.globalAlpha = onboardMoveAlpha * (0.48 + 0.32 * pulse);
      c.strokeStyle = "#4ADE80";
      c.lineWidth = 2.2;
      c.lineCap = "round";
      c.lineJoin = "round";
      for (let dir = 0; dir < 4; dir++) {
        c.save();
        c.rotate((dir * Math.PI) / 2);
        c.beginPath();
        c.moveTo(dist - 4.5, -5.0);
        c.lineTo(dist + 1.5, 0);
        c.lineTo(dist - 4.5, 5.0);
        c.stroke();
        c.restore();
      }
      c.restore();
    }

    if (mouseInside && focusTank) {
      c.save();
      c.translate(mouseArenaX, mouseArenaY);
      const rPulse = 10.5 + (onboardFireAlpha > 0.05 ? Math.sin(nowSec * 6.5) * 2.0 : 0);
      c.strokeStyle = onboardFireAlpha > 0.05 ? "rgba(74, 222, 128, 0.72)" : "rgba(226, 232, 240, 0.38)";
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(0, 0, rPulse, 0, Math.PI * 2);
      c.stroke();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        c.beginPath();
        c.moveTo(Math.cos(a) * (rPulse - 3.5), Math.sin(a) * (rPulse - 3.5));
        c.lineTo(Math.cos(a) * (rPulse + 3.5), Math.sin(a) * (rPulse + 3.5));
        c.stroke();
      }
      c.fillStyle = "#4ADE80";
      c.beginPath();
      c.arc(0, 0, 1.8, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  ensureRenderLoopRunning();
})();
