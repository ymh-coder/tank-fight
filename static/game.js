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
      body: "#4BD323",
      track: "#3CAE1A",
      turret: "#57DF2E",
      barrel: "#42BE1D",
      detail: "#256F0F",
    },
    gray: {
      body: "#5E6265",
      track: "#494D50",
      turret: "#6C7073",
      barrel: "#53575A",
      detail: "#2E3133",
    },
    blue: {
      body: "#2D9CDB",
      track: "#207AB0",
      turret: "#44AEEC",
      barrel: "#2589C4",
      detail: "#144E70",
    },
    orange: {
      body: "#F06440",
      track: "#C64B2C",
      turret: "#FA7857",
      barrel: "#DA5432",
      detail: "#7E2A14",
    },
    purple: {
      body: "#9B51E0",
      track: "#7839B5",
      turret: "#AD68EE",
      barrel: "#8942CB",
      detail: "#4B1E78",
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
  const restartGameBtn = document.getElementById("restartGameBtn");
  const inviteBtn = document.getElementById("inviteBtn");

  const soloBanner = document.getElementById("soloBanner");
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
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && !bgmMasterGain) {
      bgmMasterGain = audioCtx.createGain();
      bgmMasterGain.gain.value = bgmEnabled ? 0.25 : 0.0001;
      bgmMasterGain.connect(audioCtx.destination);
    }
    return audioCtx;
  }

  function syncBgmGainTarget() {
    if (!audioCtx || !bgmMasterGain) return;
    const now = audioCtx.currentTime;
    const target = !bgmEnabled ? 0.0001 : activeAppMode === "start" ? 0.26 : 0.15;
    bgmMasterGain.gain.cancelScheduledValues(now);
    bgmMasterGain.gain.setTargetAtTime(target, now, 0.08);
  }

  function updateBgmButtonsUI() {
    const label = bgmEnabled ? "🎵 音乐: 开" : "🔇 音乐: 关";
    if (startBgmBtn) startBgmBtn.textContent = label;
    if (topBgmBtn) topBgmBtn.textContent = label;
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
      if (!bgmEnabled || !audioCtx || audioCtx.state !== "running") return;
      if (bgmNextStepTime < audioCtx.currentTime - 0.2) {
        bgmNextStepTime = audioCtx.currentTime + 0.02;
      }
      while (bgmNextStepTime < audioCtx.currentTime + 0.14) {
        scheduleBgmStep(audioCtx, bgmStepIndex, bgmNextStepTime);
        bgmStepIndex = (bgmStepIndex + 1) % 128;
        bgmNextStepTime += BGM_STEP_SEC;
      }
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
    if (!soundEnabled || !audioCtx || audioCtx.state !== "running") return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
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
  }

  function ensureAudio() {
    const ac = getOrCreateAudioCtx();
    if (ac && ac.state === "suspended") {
      ac.resume().catch(() => {});
    }
    if (bgmEnabled) startBgmScheduler();
    if (!soundEnabled) return null;
    return ac;
  }

  function playFireSound() {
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
  }

  function playBounceSound() {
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
  }

  function playPickupSound() {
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
  }

  function playResultFanfare(outcome) {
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
  }

  function playExplosionSound(heavy = false) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const dur = heavy ? 0.38 : 0.24;
    const bufferSize = Math.floor(ac.sampleRate * dur);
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
  }

  // ==================== 客户端运行与预测状态 ====================
  const initParams = new URLSearchParams(window.location.search);
  let desiredRoomCode = (initParams.get("room") || "").replace(/\D/g, "").slice(0, 4);
  let playerName = "";

  let ws = null;
  let reconnectTimer = null;
  let myId = null;
  let hostId = null;
  let roomCode = "----";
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

  const consumedPowerupIds = new Map();
  const optimisticBuffUntil = {
    shield: 0,
    speed: 0,
    spread: 0,
    laser: 0,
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

  const keys = new Set();
  let mouseArenaX = ARENA_W * 0.5;
  let mouseArenaY = ARENA_H * 0.5;
  let mouseInside = false;
  let mouseDown = false;
  let pendingFireClick = false;
  let campaignFirePulse = false;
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

  // ==================== 模式切换核心逻辑 ====================
  function enterMultiplayerMode() {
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
    lastScoreSignature = "";
    particles.length = 0;
    shockwaves.length = 0;
    requestAnimationFrame(() => {
      resizeCanvas();
      connectWebSocket();
    });
  }

  function enterCampaignMode(stageNum = null) {
    ensureAudio();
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
    particles.length = 0;
    shockwaves.length = 0;

    requestAnimationFrame(() => {
      resizeCanvas();
      if (window.TankCampaign) {
        window.TankCampaign.enterCampaign(stageNum);
      }
    });
  }

  function returnToStartMenu() {
    ensureAudio();
    disconnectWebSocket();
    if (window.TankCampaign) {
      window.TankCampaign.closeArmoryModal();
      window.TankCampaign.exitCampaign();
    }
    activeAppMode = "start";
    syncBgmGainTarget();
    keys.clear();
    mouseDown = false;
    pendingFireClick = false;
    campaignFirePulse = false;
    roomModal.classList.add("hidden");
    settlementOverlay.classList.add("hidden");
    soloBanner.classList.add("hidden");
    appShell.classList.add("hidden");
    startScreen.classList.remove("hidden");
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
    renderTanks.clear();
    renderBullets.clear();
    resetRoundPredictionCaches();
  }

  if (enterMultiBtn) {
    enterMultiBtn.addEventListener("mouseenter", playUiHoverTick);
    enterMultiBtn.addEventListener("click", enterMultiplayerMode);
  }
  if (enterCampaignBtn) {
    enterCampaignBtn.addEventListener("mouseenter", playUiHoverTick);
    enterCampaignBtn.addEventListener("click", () => enterCampaignMode(null));
  }
  if (backToMenuBtn) {
    backToMenuBtn.addEventListener("click", returnToStartMenu);
  }
  if (startBgmBtn) {
    startBgmBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleBgm();
    });
  }
  if (topBgmBtn) {
    topBgmBtn.addEventListener("click", toggleBgm);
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

  function resolveTankObstaclesClient(st) {
    for (let i = 0; i < waterCells.length; i++) {
      const [wc, wr] = waterCells[i];
      const wx = wc * CELL_SIZE;
      const wy = wr * CELL_SIZE;
      const pushed = resolveCircleAABB(st.x, st.y, TANK_RADIUS, wx, wy, wx + CELL_SIZE, wy + CELL_SIZE);
      if (pushed) {
        st.x = pushed[0];
        st.y = pushed[1];
      }
    }

    for (let i = 0; i < crates.length; i++) {
      const cr = crates[i];
      const pushed = resolveCircleAABB(
        st.x,
        st.y,
        TANK_RADIUS,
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

    const minBarD = TANK_RADIUS + BARREL_RADIUS;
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

    const minR = TANK_RADIUS + WALL_THICKNESS;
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

  function stepTankPhysicsClient(st, mx, my, dt, hasSpeedBoost = false) {
    const mag = Math.hypot(mx, my);
    if (mag > 1e-4) {
      const nx = mx / mag;
      const ny = my / mag;
      const scale = Math.min(1.0, mag);
      const spd = TANK_SPEED * (hasSpeedBoost ? SPEED_BOOST_MULT : 1.0);
      for (let sub = 0; sub < 2; sub++) {
        st.x += nx * spd * scale * (dt * 0.5);
        st.y += ny * spd * scale * (dt * 0.5);
        resolveTankObstaclesClient(st);
      }
      const targetBa = Math.atan2(ny, nx);
      const adiff = shortestAngleDiff(st.ba, targetBa);
      const maxStep = TANK_TURN_SPEED * dt;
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
      if (ms < 80) topPingValueEl.style.color = "#188620";
      else if (ms < 160) topPingValueEl.style.color = "#c97a08";
      else topPingValueEl.style.color = "#d0342c";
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

    const renderKey = `${currentRound}:${outcome}:${hostId}:${tanksList.map((t) => `${t.id}:${t.kills}:${t.score}:${t.alive}`).join(",")}`;
    if (renderKey === lastRenderedSettlementKey) return;
    const isFirstPopup = lastRenderedSettlementKey === "";
    lastRenderedSettlementKey = renderKey;

    if (isFirstPopup) {
      playResultFanfare(outcome);
    }

    settlementCard.classList.remove("victory", "defeat", "draw");
    settlementCard.classList.add(outcome);

    if (outcome === "victory") {
      settlementBadge.textContent = "VICTORY · 本局获胜";
      settlementTitle.textContent = "胜 利！";
    } else if (outcome === "defeat") {
      settlementBadge.textContent = "DEFEAT · 本局惜败";
      settlementTitle.textContent = "失 败";
    } else {
      settlementBadge.textContent = "DRAW · 势均力敌";
      settlementTitle.textContent = "平 局";
    }

    settlementSubtitle.textContent = settlement.subtitle || "";

    if (gameMode === "team") {
      settlementScoreSummary.textContent = `当前总比分 — 绿队 ${Number(teamScores.green) || 0}  :  ${Number(teamScores.gray) || 0} 灰队`;
    } else {
      settlementScoreSummary.textContent = `第 ${currentRound} 局混战战绩排行`;
    }

    const sorted = [...tanksList].sort((a, b) => (b.score - a.score) || (b.kills - a.kills));
    settlementPlayerList.innerHTML = sorted
      .map((t) => {
        const pal = PALETTES[t.color] || PALETTES.green;
        const meTag = t.id === myId ? " (你)" : "";
        const hostTag = t.id === hostId ? " [房主]" : "";
        const botTag = t.isBot ? " [AI]" : "";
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
              <span>${escapeHtml(t.name)}${hostTag}${meTag}${botTag}</span>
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
      cloudStatusBadge.textContent = cloudConnected
        ? "● 已连接免费公网服"
        : "○ 公网服重连中...";
      cloudStatusBadge.style.color = cloudConnected ? "#229a29" : "#d97706";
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
    const clusterDesc = cloudCluster === "cn" ? "国内加速公网服" : "全球互通公网服";
    const lanUrl =
      lanIps.length > 0
        ? `http://${lanIps[0]}:${serverPort}/?room=${roomCode}`
        : `http://${curHost}/?room=${roomCode}`;
    if (cloudConnected) {
      return `房间号 ${roomCode}（公网线路: ${clusterDesc} | 局域网直连: ${lanUrl}）`;
    }
    return lanUrl;
  }

  function updateInviteDisplay() {
    if (roomCode && roomCode !== "----") {
      inviteLinkInput.value = getInviteText();
      if (publicUrl || isPublicWebDomain()) {
        networkHintText.textContent = `公网房间号: ${roomCode}（好友直接用浏览器打开上方链接即可进入同房对战）`;
      } else if (cloudConnected) {
        networkHintText.textContent = `免费公网联机已就绪！异地好友选择相同线路并输入房间号 ${roomCode} 即可同房对战`;
      } else if (lanIps.length > 0) {
        networkHintText.textContent = `局域网 IP: ${lanIps.join(" / ")} · 房间号: ${roomCode}`;
      }
    }
  }

  async function copyInviteToClipboard() {
    const text = getInviteText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        showCopyToast(`已复制房间 ${roomCode} 邀请链接！发给好友即可加入`);
        return;
      } catch (_) {}
    }
    inviteLinkInput.focus();
    inviteLinkInput.select();
    showCopyToast("请按 Ctrl+C / Cmd+C 复制邀请信息");
  }

  function createSideTankSVG(colorKey) {
    const p = PALETTES[colorKey] || PALETTES.green;
    return `
      <svg class="side-tank-svg" viewBox="0 0 56 30" xmlns="http://www.w3.org/2000/svg">
        <rect x="33" y="7.5" width="19" height="4.2" rx="1.6" fill="${p.barrel}" stroke="#1A1A1A" stroke-width="2"/>
        <rect x="15" y="4" width="21" height="10.5" rx="5" fill="${p.turret}" stroke="#1A1A1A" stroke-width="2"/>
        <rect x="6" y="12" width="38" height="8" rx="3.5" fill="${p.body}" stroke="#1A1A1A" stroke-width="2"/>
        <rect x="3" y="17.5" width="44" height="9.5" rx="4.75" fill="${p.track}" stroke="#1A1A1A" stroke-width="2"/>
        <circle cx="10" cy="22.3" r="1.9" fill="${p.detail}"/>
        <circle cx="18" cy="22.3" r="1.6" fill="${p.detail}"/>
        <circle cx="25" cy="22.3" r="1.9" fill="${p.detail}"/>
        <circle cx="32" cy="22.3" r="1.6" fill="${p.detail}"/>
        <circle cx="40" cy="22.3" r="1.9" fill="${p.detail}"/>
      </svg>
    `;
  }

  function renderScoreboard(tanksList) {
    if (activeAppMode !== "multiplayer") return;
    let sig = "";
    if (gameMode === "team") {
      sig = `team:${teamScores.green}:${modeLabel}:${teamScores.gray}`;
      if (sig === lastScoreSignature) return;
      lastScoreSignature = sig;
      scoreboardEl.innerHTML = `
        <div class="score-unit">
          ${createSideTankSVG("green")}
          <span class="score-num">${Number(teamScores.green) || 0}</span>
        </div>
        <div class="mode-divider">${escapeHtml(modeLabel)}</div>
        <div class="score-unit">
          ${createSideTankSVG("gray")}
          <span class="score-num">${Number(teamScores.gray) || 0}</span>
        </div>
      `;
    } else {
      sig = "ffa:" + tanksList.map((t) => `${t.id}:${t.color}:${t.score}`).join("|");
      if (sig === lastScoreSignature) return;
      lastScoreSignature = sig;
      scoreboardEl.innerHTML =
        tanksList
          .map(
            (t) => `
          <div class="score-unit" title="${escapeHtml(t.name)}">
            ${createSideTankSVG(t.color)}
            <span class="score-num">${Number(t.score) || 0}</span>
          </div>
        `
          )
          .join("") + `<div class="mode-divider">混战</div>`;
    }
  }

  function updateRoomModalUI(tanksList) {
    if (restartGameBtn) {
      restartGameBtn.classList.toggle("hidden", activeAppMode !== "multiplayer" || !myId || hostId !== myId);
    }
    playerCountText.textContent = String(tanksList.length);
    modeTeamBtn.classList.toggle("active", gameMode === "team");
    modeFfaBtn.classList.toggle("active", gameMode === "ffa");
    switchTeamBtn.style.display = gameMode === "team" ? "inline-block" : "none";

    playerListEl.innerHTML = tanksList
      .map((t) => {
        const pal = PALETTES[t.color] || PALETTES.green;
        const hostTag = t.id === hostId ? " [房主]" : "";
        const meTag = t.id === myId ? " (你)" : "";
        const botTag = t.isBot ? " [AI]" : "";
        const teamText =
          gameMode === "team"
            ? t.team === "green"
              ? "绿队"
              : "灰队"
            : `得分 ${Number(t.score) || 0}`;
        return `
          <li class="player-item">
            <div class="player-badge-left">
              <span class="color-dot" style="background:${pal.body}"></span>
              <span>${escapeHtml(t.name)}${hostTag}${meTag}${botTag}</span>
            </div>
            <span class="player-meta">${teamText} · 击毁 ${Number(t.kills) || 0}</span>
          </li>
        `;
      })
      .join("");
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])
    );
  }

  // ==================== 特效粒子与冲击波系统 ====================
  function spawnShockwave(x, y, maxR, color) {
    shockwaves.push({ x, y, r: 10, maxR: maxR || 48, alpha: 0.9, color: color || "#FF5722" });
  }

  function spawnMuzzleFlash(x, y, angle) {
    for (let i = 0; i < 6; i++) {
      const spread = angle + (Math.random() - 0.5) * 0.65;
      const spd = 40 + Math.random() * 75;
      particles.push({
        x,
        y,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        r: 2 + Math.random() * 2.5,
        alpha: 0.9,
        decay: 3.4,
        color: i % 2 === 0 ? "#333333" : "#888888",
      });
    }
  }

  function spawnBounceSparks(x, y) {
    for (let i = 0; i < 5; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 60;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 1.8,
        alpha: 0.85,
        decay: 4.2,
        color: "#222222",
      });
    }
  }

  function spawnPickupBurst(x, y, kind) {
    const meta = POWERUP_META[kind] || POWERUP_META.shield;
    shockwaves.push({ x, y, r: 10, maxR: 36, alpha: 0.9, color: meta.spark });
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
      const spd = 45 + Math.random() * 75;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.6,
        alpha: 0.95,
        decay: 2.8,
        color: i % 2 === 0 ? meta.spark : "#FFFFFF",
      });
    }
  }

  function spawnCrateBreak(x, y) {
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 115;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 3.5,
        alpha: 0.95,
        decay: 2.1,
        color: i % 2 === 0 ? "#C68642" : "#8D5524",
      });
    }
  }

  function spawnShieldBreak(x, y) {
    shockwaves.push({ x, y, r: 16, maxR: 44, alpha: 0.9, color: "#1E90FF" });
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 100;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.4,
        alpha: 0.95,
        decay: 2.6,
        color: "#38BDF8",
      });
    }
  }

  function spawnBarrelExplosion(x, y, blastR) {
    screenShake = Math.max(screenShake, 11.0);
    shockwaves.push({ x, y, r: 14, maxR: blastR || 118, alpha: 0.95, color: "#FF5722" });
    for (let i = 0; i < 34; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 230;
      const colors = ["#FF4500", "#FFA000", "#FFE066", "#2B2B2B"];
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 3 + Math.random() * 5.2,
        alpha: 1.0,
        decay: 1.45 + Math.random() * 0.9,
        color: colors[i % colors.length],
      });
    }
  }

  function spawnTankExplosion(x, y, colorKey) {
    const pal = PALETTES[colorKey] || PALETTES.green;
    screenShake = Math.max(screenShake, 6.5);
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 165;
      const colors = [pal.body, pal.track, "#222222", "#FF8A2B"];
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 4.5,
        alpha: 1.0,
        decay: 1.6 + Math.random() * 1.1,
        color: colors[i % colors.length],
      });
    }
  }

  // ==================== 本地 0ms 乐观开火预测（多人模式） ====================
  function tryPredictLocalFire() {
    if (settlementState) return 0;
    const me = renderTanks.get(myId);
    if (!me || !me.alive) return 0;

    const nowMs = performance.now();
    if (nowMs - lastLocalFireAt < FIRE_COOLDOWN_MS) return 0;

    let myBullets = predictedBullets.size;
    for (const b of renderBullets.values()) {
      if (b.owner === myId) myBullets++;
    }
    const maxAllowed = MAX_BULLETS_PER_TANK + (me.spread > 0 || optimisticBuffUntil.spread > nowMs ? 4 : 0);
    if (myBullets >= maxAllowed) return 0;

    lastLocalFireAt = nowMs;
    const fid = ++fireSeq;
    const ang = myAimAngle;
    const muzzleDist = TANK_RADIUS + 8.5;
    const bx = me.x + Math.cos(ang) * muzzleDist;
    const by = me.y + Math.sin(ang) * muzzleDist;

    predictedBullets.set(fid, {
      fid,
      x: bx,
      y: by,
      vx: Math.cos(ang) * BULLET_SPEED,
      vy: Math.sin(ang) * BULLET_SPEED,
      createdAt: nowMs,
      bounces: 0,
    });

    me.recoil = 4.5;
    spawnMuzzleFlash(bx, by, ang);
    playFireSound();
    return fid;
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
    optimisticBuffUntil.shield = 0;
    optimisticBuffUntil.speed = 0;
    optimisticBuffUntil.spread = 0;
    optimisticBuffUntil.laser = 0;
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

        const newUrl = `${window.location.pathname}?room=${roomCode}`;
        window.history.replaceState({}, "", newUrl);

        updateInviteDisplay();
        if (msg.state) handleServerState(msg.state);
        sendWs({ type: "ping", t: performance.now() });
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
    if (st.crates) crates = st.crates;
    if (st.barrels) barrels = st.barrels;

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
    }
    gameMode = st.mode || "team";
    modeLabel = st.modeLabel || "1v1";
    teamScores = st.teamScores || { green: 0, gray: 0 };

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
        if (t.alive && !st.settlement) {
          const speedActive = Boolean(t.speed) || optimisticBuffUntil.speed > nowMs;
          for (let i = 0; i < pendingInputs.length; i++) {
            const inp = pendingInputs[i];
            stepTankPhysicsClient(recon, inp.mx, inp.my, inp.dt, speedActive);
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
          existing.speed = t.speed;
          existing.laser = t.laser;
          existing.spread = t.spread;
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
          existing.speed = t.speed;
          existing.laser = t.laser;
          existing.spread = t.spread;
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
          owner: b.owner,
        });
      } else {
        eb.tx = b.x;
        eb.ty = b.y;
        eb.vx = b.vx;
        eb.vy = b.vy;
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
        if (shooter) shooter.recoil = 4.5;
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
      } else if (ev.type === "pickup") {
        if (ev.owner !== myId) {
          spawnPickupBurst(ev.x, ev.y, ev.kind);
          playPickupSound();
        }
      } else if (ev.type === "explode") {
        spawnTankExplosion(ev.x, ev.y, ev.color);
        playExplosionSound(false);
      } else if (ev.type === "round_win" && ev.winner) {
        showRoundToast(ev.winner);
      }
    }

    const totalTanks = (st.tanks || []).length;
    soloBanner.classList.toggle("hidden", totalTanks >= 2 || Boolean(st.settlement));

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
    if (activeAppMode === "multiplayer" && settlementState) return [0, 0];
    return getRawMoveVector();
  }

  function dispatchInputNow(forceSend = false) {
    if (activeAppMode !== "multiplayer") return;
    if (!ws || ws.readyState !== WebSocket.OPEN || !myId || settlementState) return;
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

    if (!forceSend && !isMoving && stopTailFrames <= 0 && !shouldFire && !aimChanged) {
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

    sendWs(pkt);
    pendingFireClick = false;
  }

  function isTypingInInput() {
    const el = document.activeElement;
    return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
  }

  window.addEventListener("keydown", (e) => {
    if (isTypingInInput()) return;
    const code = e.code;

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
      const had = keys.has(code);
      keys.add(code);
      e.preventDefault();
      if (!had && activeAppMode === "multiplayer") dispatchInputNow(true);
    } else if (code === "Space") {
      if (activeAppMode === "start") return;
      e.preventDefault();
      if (!e.repeat) {
        if (activeAppMode === "campaign") {
          campaignFirePulse = true;
        } else if (!settlementState) {
          pendingFireClick = true;
          pendingFireFid = tryPredictLocalFire();
          dispatchInputNow(true);
        }
      }
    } else if (code === "Escape") {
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
    if (e.button === 0) {
      if (activeAppMode === "campaign") {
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
      if (settlementState) return;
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
      if (activeAppMode === "multiplayer") dispatchInputNow(true);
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

  inviteBtn.addEventListener("click", () => {
    ensureAudio();
    copyInviteToClipboard();
    roomModal.classList.toggle("hidden");
  });

  roomCodeBtn.addEventListener("click", () => {
    ensureAudio();
    roomModal.classList.toggle("hidden");
  });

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
    const newName = nicknameInput.value.trim();
    if (newName) {
      playerName = newName;
      sendWs({ type: "rename", name: newName });
    }

    const code = targetRoomInput.value.trim();
    if (code && !/^\d{4}$/.test(code)) {
      showCopyToast("请输入 4 位数字房间号（如 4826）");
      return;
    }

    desiredRoomCode = code;
    sendWs({ type: "join_room", room: code, name: newName });
    showCopyToast(code ? `已切换至房间 ${code}` : "已创建新房间");
  });

  nicknameInput.addEventListener("change", () => {
    const nm = nicknameInput.value.trim();
    if (nm) {
      playerName = nm;
      sendWs({ type: "rename", name: nm });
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
    soundToggleBtn.textContent = soundEnabled ? "音效: 开" : "音效: 关";
  });

  document.querySelectorAll(".bot-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ensureAudio();
      const act = btn.getAttribute("data-bot");
      sendWs({ type: "bot_action", action: act });
    });
  });

  // ==================== 丰富地图元素与精细 SVG 技能徽章渲染 ====================
  function lerpAngle(a, b, t) {
    const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  }

  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawWaterCells(c, nowSec, list = waterCells) {
    for (let i = 0; i < list.length; i++) {
      const [wc, wr] = list[i];
      const x = wc * CELL_SIZE + 3;
      const y = wr * CELL_SIZE + 3;
      const sz = CELL_SIZE - 6;

      roundRectPath(c, x, y, sz, sz, 7);
      c.fillStyle = "#C7EAFA";
      c.fill();
      c.lineWidth = 1.6;
      c.strokeStyle = "#7DC1E6";
      c.stroke();

      c.strokeStyle = "#62AFDA";
      c.lineWidth = 1.5;
      const waveShift = Math.sin(nowSec * 2.2 + wc + wr) * 3.5;
      for (let row = 0; row < 3; row++) {
        const wy = y + 16 + row * 17;
        c.beginPath();
        c.moveTo(x + 12 + waveShift, wy);
        c.quadraticCurveTo(x + sz * 0.5, wy - 4, x + sz - 12 + waveShift, wy);
        c.stroke();
      }
    }
  }

  function drawCrates(c, list = crates) {
    for (let i = 0; i < list.length; i++) {
      const cr = list[i];
      const x = cr.x - CRATE_HALF;
      const y = cr.y - CRATE_HALF;
      const w = CRATE_HALF * 2;

      roundRectPath(c, x, y, w, w, 4);
      c.fillStyle = "#CA8D4E";
      c.fill();
      c.lineWidth = 2.0;
      c.strokeStyle = "#4A2E12";
      c.stroke();

      c.strokeStyle = "#8C5823";
      c.lineWidth = 1.6;
      c.strokeRect(x + 5, y + 5, w - 10, w - 10);
      c.beginPath();
      c.moveTo(x + 5, y + 5);
      c.lineTo(x + w - 5, y + w - 5);
      c.moveTo(x + w - 5, y + 5);
      c.lineTo(x + 5, y + w - 5);
      c.stroke();

      if (cr.hp <= 1) {
        c.strokeStyle = "#2D1806";
        c.lineWidth = 2.1;
        c.beginPath();
        c.moveTo(cr.x - 9, cr.y - 12);
        c.lineTo(cr.x - 1, cr.y - 2);
        c.lineTo(cr.x + 8, cr.y + 4);
        c.lineTo(cr.x + 3, cr.y + 13);
        c.stroke();
      }
    }
  }

  function drawBarrels(c, nowSec, list = barrels) {
    const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.0);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      c.save();
      c.translate(b.x, b.y);

      c.beginPath();
      c.arc(0, 0, BARREL_RADIUS, 0, Math.PI * 2);
      c.fillStyle = "#DF3B2A";
      c.fill();
      c.lineWidth = 2.0;
      c.strokeStyle = "#1E1E1E";
      c.stroke();

      c.beginPath();
      c.arc(0, 0, 7.2, 0, Math.PI * 2);
      c.fillStyle = pulse > 0.5 ? "#FFD43B" : "#F59F00";
      c.fill();
      c.lineWidth = 1.3;
      c.stroke();

      c.beginPath();
      c.arc(0, 0, 2.3, 0, Math.PI * 2);
      c.fillStyle = "#1E1E1E";
      c.fill();

      c.restore();
    }
  }

  function drawPowerups(c, nowSec, list = powerups, ignoreConsumed = false) {
    for (let i = 0; i < list.length; i++) {
      const pu = list[i];
      if (!ignoreConsumed && consumedPowerupIds.has(pu.id)) continue;

      const meta = POWERUP_META[pu.kind] || POWERUP_META.shield;
      const img = SKILL_IMAGES[pu.kind];
      const bob = Math.sin(nowSec * 4.0 + pu.id) * 2.6;
      const pulseScale = 1 + 0.1 * Math.sin(nowSec * 5.2 + pu.id);

      c.save();
      c.fillStyle = "rgba(0, 0, 0, 0.14)";
      c.beginPath();
      c.ellipse(pu.x, pu.y + 15.5, 13 - bob * 0.4, 4.5, 0, 0, Math.PI * 2);
      c.fill();

      c.translate(pu.x, pu.y + bob);

      c.beginPath();
      c.arc(0, 0, 19.5 * pulseScale, 0, Math.PI * 2);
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

      c.restore();
    }
  }

  function drawBushes(c, meTank, list = bushCells) {
    for (let i = 0; i < list.length; i++) {
      const [bc, br] = list[i];
      const cx = (bc + 0.5) * CELL_SIZE;
      const cy = (br + 0.5) * CELL_SIZE;

      let alpha = 0.88;
      if (meTank && Math.hypot(meTank.x - cx, meTank.y - cy) < 46) {
        alpha = 0.42;
      }

      c.save();
      c.globalAlpha = alpha;
      c.translate(cx, cy);

      const tufts = [
        [-14, -12, 16, "#37A628"],
        [13, -11, 15, "#45B935"],
        [-13, 12, 15, "#45B935"],
        [14, 12, 16, "#37A628"],
        [0, 0, 19, "#52C741"],
      ];
      for (const [ox, oy, rad, col] of tufts) {
        c.beginPath();
        c.arc(ox, oy, rad, 0, Math.PI * 2);
        c.fillStyle = col;
        c.fill();
        c.lineWidth = 1.4;
        c.strokeStyle = "#246B1A";
        c.stroke();
      }
      c.restore();
    }
  }

  function drawTopDownTank(c, tank, isMe, humanCount, nowSec, nowMs) {
    const pal = PALETTES[tank.color] || PALETTES.green;
    const aim = isMe && mouseInside ? myAimAngle : tank.ta;

    if (hasEffectiveBuff(tank, isMe, "laser", nowMs)) {
      const muzzleX = tank.x + Math.cos(aim) * (TANK_RADIUS + 8);
      const muzzleY = tank.y + Math.sin(aim) * (TANK_RADIUS + 8);
      const pts = traceLaserSight(muzzleX, muzzleY, aim);
      c.save();
      c.strokeStyle = isMe ? "rgba(225, 29, 72, 0.75)" : "rgba(225, 29, 72, 0.35)";
      c.lineWidth = 1.9;
      c.setLineDash([6, 5]);
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        c.lineTo(pts[i][0], pts[i][1]);
      }
      c.stroke();
      c.restore();
    }

    c.save();
    c.translate(tank.x, tank.y);

    if (hasEffectiveBuff(tank, isMe, "speed", nowMs)) {
      c.beginPath();
      c.arc(0, 0, 21.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(245, 158, 11, 0.7)";
      c.lineWidth = 2.2;
      c.stroke();
    }

    c.save();
    c.rotate(tank.ba);
    c.lineWidth = 1.9;
    c.strokeStyle = "#181818";

    const trackOffsets = [-13.8, 8.2];
    for (const ty of trackOffsets) {
      roundRectPath(c, -16, ty, 31, 5.6, 2.4);
      c.fillStyle = pal.track;
      c.fill();
      c.stroke();

      c.fillStyle = pal.detail;
      for (const rx of [-11, -5, 1, 7, 11]) {
        c.beginPath();
        c.arc(rx, ty + 2.8, 1.05, 0, Math.PI * 2);
        c.fill();
      }
    }

    roundRectPath(c, -14.2, -9.2, 28.4, 18.4, 4.2);
    c.fillStyle = pal.body;
    c.fill();
    c.stroke();

    c.strokeStyle = pal.detail;
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-10.5, -5.2);
    c.lineTo(-10.5, 5.2);
    c.stroke();
    c.restore();

    const recoilOffset = tank.recoil || 0;
    c.save();
    c.rotate(aim);
    c.strokeStyle = "#181818";
    c.lineWidth = 1.9;

    roundRectPath(c, 3 - recoilOffset, -2.6, 19.5, 5.2, 1.5);
    c.fillStyle = pal.barrel;
    c.fill();
    c.stroke();

    roundRectPath(c, -7.5 - recoilOffset * 0.35, -6.5, 15, 13, 5.2);
    c.fillStyle = pal.turret;
    c.fill();
    c.stroke();
    c.restore();

    if (hasEffectiveBuff(tank, isMe, "shield", nowMs)) {
      c.save();
      c.rotate(nowSec * 2.0);
      c.beginPath();
      c.arc(0, 0, 23.5, 0, Math.PI * 2);
      c.fillStyle = "rgba(56, 189, 248, 0.17)";
      c.fill();
      c.lineWidth = 2.2;
      c.setLineDash([8, 4]);
      c.strokeStyle = "#0284C7";
      c.stroke();
      c.restore();
    }

    if (isMe) {
      c.font =
        '600 17px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillStyle = "#161616";
      c.fillText("你", 0, -23);
    } else if (!tank.isBot && humanCount > 1) {
      c.font =
        '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillStyle = "#555555";
      c.fillText(tank.name, 0, -23);
    }

    c.restore();
  }

  function stepAndDrawParticles(c, dt) {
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
      c.lineWidth = 3.5;
      c.beginPath();
      c.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.18, dt);
      p.vy *= Math.pow(0.18, dt);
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
      drawTerrainLayer(c, nowSec, wList, cList, bList, pList) {
        drawWaterCells(c, nowSec, wList);
        drawCrates(c, cList);
        drawBarrels(c, nowSec, bList);
        drawPowerups(c, nowSec, pList, true);
      },
      drawBushesLayer(c, meTank, bList) {
        drawBushes(c, meTank, bList);
      },
      traceLaserCustom: traceLaserSightCustom,
      spawnMuzzleFlash,
      spawnBounceSparks,
      spawnPickupBurst,
      spawnCrateBreak,
      spawnShieldBreak,
      spawnBarrelExplosion,
      spawnTankExplosion,
      spawnShockwave,
      playFireSound,
      playBounceSound,
      playPickupSound,
      playExplosionSound,
      playResultFanfare,
      showToast: showCopyToast,
      getMoveVector: getRawMoveVector,
      getMouseArena: () => [mouseArenaX, mouseArenaY],
      consumeFireIntent() {
        const fired = campaignFirePulse || mouseDown;
        campaignFirePulse = false;
        return fired;
      },
      ensureCampaignModeActive(stageNum) {
        enterCampaignMode(stageNum);
      },
    });
  }

  // ==================== 主渲染循环 ====================
  let lastFrameTime = performance.now();

  function renderLoop(now) {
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
      requestAnimationFrame(renderLoop);
      return;
    }

    if (activeAppMode === "campaign" && window.TankCampaign) {
      window.TankCampaign.step(dt, now);

      const scaleX = canvas.width / ARENA_W;
      const scaleY = canvas.height / ARENA_H;
      ctx.save();
      ctx.scale(scaleX, scaleY);

      if (screenShake > 0.1) {
        const sx = (Math.random() - 0.5) * screenShake;
        const sy = (Math.random() - 0.5) * screenShake;
        ctx.translate(sx, sy);
        screenShake *= Math.pow(0.04, dt);
      } else {
        screenShake = 0;
      }

      window.TankCampaign.render(ctx, now);
      stepAndDrawParticles(ctx, dt);
      ctx.restore();
      requestAnimationFrame(renderLoop);
      return;
    }

    // ---------- 多人联机模式 0ms 物理预测与渲染 ----------
    const me = renderTanks.get(myId);
    if (me && me.alive && !settlementState) {
      const [mx, my] = getMoveVector();
      const speedActive = hasEffectiveBuff(me, true, "speed", now);
      stepTankPhysicsClient(me, mx, my, dt, speedActive);

      for (const other of renderTanks.values()) {
        if (other.id === myId || !other.alive) continue;
        const dx = me.x - other.x;
        const dy = me.y - other.y;
        const dist = Math.hypot(dx, dy);
        const minDist = TANK_RADIUS * 2.0;
        if (dist > 1e-4 && dist < minDist) {
          const push = minDist - dist;
          me.x += (dx / dist) * push;
          me.y += (dy / dist) * push;
          resolveTankObstaclesClient(me);
        }
      }

      const pickupRange = TANK_RADIUS + POWERUP_RADIUS;
      for (let i = powerups.length - 1; i >= 0; i--) {
        const pu = powerups[i];
        if (consumedPowerupIds.has(pu.id)) continue;
        if (Math.hypot(me.x - pu.x, me.y - pu.y) <= pickupRange) {
          consumedPowerupIds.set(pu.id, now);
          powerups.splice(i, 1);
          optimisticBuffUntil[pu.kind] = now + 650;
          spawnPickupBurst(pu.x, pu.y, pu.kind);
          playPickupSound();
          const meta = POWERUP_META[pu.kind];
          if (meta && meta.toast) showCopyToast(meta.toast);
        }
      }

      if (mx !== 0 || my !== 0 || pendingInputs.length > 0) {
        pendingInputs.push({ seq: inputSeq + 1, mx, my, dt });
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
    ctx.scale(scaleX, scaleY);

    if (screenShake > 0.1) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
      screenShake *= Math.pow(0.04, dt);
    } else {
      screenShake = 0;
    }

    ctx.fillStyle = "#EFEFEF";
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    ctx.strokeStyle = "rgba(0, 0, 0, 0.032)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = CELL_SIZE; gx < ARENA_W; gx += CELL_SIZE) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, ARENA_H);
    }
    for (let gy = CELL_SIZE; gy < ARENA_H; gy += CELL_SIZE) {
      ctx.moveTo(0, gy);
      ctx.lineTo(ARENA_W, gy);
    }
    ctx.stroke();

    drawWaterCells(ctx, nowSec);
    drawCrates(ctx);
    drawBarrels(ctx, nowSec);
    drawPowerups(ctx, nowSec);

    ctx.strokeStyle = "#1E1E1E";
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";

    for (const w of walls) {
      const [x1, y1, x2, y2] = w;
      const isBorder =
        (x1 === 0 && x2 === 0) ||
        (y1 === 0 && y2 === 0) ||
        (x1 === ARENA_W && x2 === ARENA_W) ||
        (y1 === ARENA_H && y2 === ARENA_H);
      ctx.lineWidth = isBorder ? 5.0 : 3.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.lineWidth = 5.0;
    ctx.strokeRect(1.5, 1.5, ARENA_W - 3.0, ARENA_H - 3.0);

    if (!settlementState) {
      const bulletBlend = 1 - Math.pow(0.001, dt);
      ctx.fillStyle = "#141414";

      for (const b of renderBullets.values()) {
        const targetRef = { x: b.tx, y: b.ty, vx: b.vx, vy: b.vy, bounces: 0 };
        stepBulletPhysicsClient(b, dt);
        stepBulletPhysicsClient(targetRef, dt);
        b.tx = targetRef.x;
        b.ty = targetRef.y;
        b.x += (b.tx - b.x) * bulletBlend;
        b.y += (b.ty - b.y) * bulletBlend;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.3, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const [fid, pb] of Array.from(predictedBullets.entries())) {
        if (now - pb.createdAt > 750 || pb.bounces > BULLET_MAX_BOUNCES) {
          predictedBullets.delete(fid);
          continue;
        }
        stepBulletPhysicsClient(pb, dt);
        ctx.beginPath();
        ctx.arc(pb.x, pb.y, 4.3, 0, Math.PI * 2);
        ctx.fill();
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
        if (t.alive && !settlementState && (t.vx || t.vy)) {
          t.tx += t.vx * dt;
          t.ty += t.vy * dt;
          resolveTankObstaclesClient({
            get x() { return t.tx; },
            set x(v) { t.tx = v; },
            get y() { return t.ty; },
            set y(v) { t.ty = v; },
          });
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

    drawBushes(ctx, me && me.alive ? me : null);
    stepAndDrawParticles(ctx, dt);

    ctx.restore();
    requestAnimationFrame(renderLoop);
  }

  requestAnimationFrame(renderLoop);
})();
