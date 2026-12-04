(() => {
  "use strict";

  const ARENA_SIZE = 720;

  // 与服务端严格一致的物理常量（用于 0ms 客户端预测与弹道航位推算）
  const TANK_RADIUS = 15.5;
  const WALL_THICKNESS = 2.5;
  const TANK_SPEED = 175.0;
  const TANK_TURN_SPEED = 11.0;
  const BULLET_RADIUS = 4.2;
  const BULLET_SPEED = 315.0;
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

  // ==================== DOM 引用 ====================
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const roomCodeBtn = document.getElementById("roomCodeBtn");
  const roomCodeText = document.getElementById("roomCodeText");
  const inviteBtn = document.getElementById("inviteBtn");

  const soloBanner = document.getElementById("soloBanner");
  const quick2v2Btn = document.getElementById("quick2v2Btn");
  const quickFfaBtn = document.getElementById("quickFfaBtn");
  const roundToast = document.getElementById("roundToast");
  const copyToast = document.getElementById("copyToast");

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

  // ==================== Web Audio 轻量合成音效 ====================
  let audioCtx = null;
  let soundEnabled = true;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playFireSound() {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
    gain.gain.setValueAtTime(0.16, now);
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
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(820, now + 0.035);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  function playExplosionSound() {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const bufferSize = Math.floor(ac.sampleRate * 0.24);
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.07));
    }
    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(480, now);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.24);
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
  let roomCode = "----";
  let currentRound = 1;
  let lanIps = [];
  let publicUrl = "";
  let cloudConnected = false;
  let cloudCluster = "global";
  let serverPort = window.location.port || "8765";

  let walls = [];
  let wallBoxes = [];
  let gameMode = "team";
  let modeLabel = "1v0";
  let teamScores = { green: 0, gray: 0 };

  const renderTanks = new Map();
  const renderBullets = new Map();
  const predictedBullets = new Map(); // fid -> 本地乐观预测炮弹
  const particles = [];
  let screenShake = 0;
  let lastScoreSignature = "";

  // 客户端移动预测历史队列与序列号
  let inputSeq = 0;
  const pendingInputs = []; // { seq, mx, my, dt }
  let stopTailFrames = 0;
  let lastSentTa = -999;

  // 本地 0ms 射击冷却跟踪
  let fireSeq = 0;
  let lastLocalFireAt = 0;
  let pendingFireFid = 0;

  // 输入控制状态
  const keys = new Set();
  let mouseArenaX = ARENA_SIZE * 0.5;
  let mouseArenaY = ARENA_SIZE * 0.5;
  let mouseInside = false;
  let mouseDown = false;
  let pendingFireClick = false;
  let myAimAngle = -Math.PI / 2;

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

  function shortestAngleDiff(a, b) {
    return ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  }

  function resolveTankWallsClient(st) {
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

  function stepTankPhysicsClient(st, mx, my, dt) {
    const mag = Math.hypot(mx, my);
    if (mag > 1e-4) {
      const nx = mx / mag;
      const ny = my / mag;
      const scale = Math.min(1.0, mag);
      for (let sub = 0; sub < 2; sub++) {
        st.x += nx * TANK_SPEED * scale * (dt * 0.5);
        st.y += ny * TANK_SPEED * scale * (dt * 0.5);
        resolveTankWallsClient(st);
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

  // ==================== 画布高分屏自适应 ====================
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const rect = canvas.getBoundingClientRect();
    const pxSize = Math.max(720, Math.round(rect.width * dpr));
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  // ==================== 辅助 UI 函数 ====================
  let toastTimeout = null;
  function showCopyToast(text) {
    copyToast.textContent = text;
    copyToast.classList.remove("hidden");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => copyToast.classList.add("hidden"), 2300);
  }

  let roundToastTimeout = null;
  function showRoundToast(text) {
    roundToast.textContent = text;
    roundToast.classList.remove("hidden");
    clearTimeout(roundToastTimeout);
    roundToastTimeout = setTimeout(() => roundToast.classList.add("hidden"), 1450);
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
        networkHintText.textContent = `云端 Web 公网房间号: ${roomCode}（全国/异地好友直接用浏览器打开上方链接即可对战）`;
      } else if (cloudConnected) {
        networkHintText.textContent = `免费公网联机已就绪！异地 Win/Mac 好友启动游戏后选择相同公网线路并输入房间号 ${roomCode} 即可跨网同房对战`;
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

  // ==================== 侧面轮廓小坦克图标 ====================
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
    playerCountText.textContent = String(tanksList.length);
    modeTeamBtn.classList.toggle("active", gameMode === "team");
    modeFfaBtn.classList.toggle("active", gameMode === "ffa");
    switchTeamBtn.style.display = gameMode === "team" ? "inline-block" : "none";

    playerListEl.innerHTML = tanksList
      .map((t) => {
        const pal = PALETTES[t.color] || PALETTES.green;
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
              <span>${escapeHtml(t.name)}${meTag}${botTag}</span>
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

  // ==================== 特效粒子系统 ====================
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

  // ==================== 本地 0ms 乐观开火预测 ====================
  function tryPredictLocalFire() {
    const me = renderTanks.get(myId);
    if (!me || !me.alive) return 0;

    const nowMs = performance.now();
    if (nowMs - lastLocalFireAt < FIRE_COOLDOWN_MS) return 0;

    let myBullets = predictedBullets.size;
    for (const b of renderBullets.values()) {
      if (b.owner === myId) myBullets++;
    }
    if (myBullets >= MAX_BULLETS_PER_TANK) return 0;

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
  function connectWebSocket() {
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
      pendingInputs.length = 0;
      predictedBullets.clear();
      sendWs({ type: "ping", t: performance.now() });
    };

    ws.onmessage = (ev) => {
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
        walls = msg.walls || [];
        rebuildWallBoxes();
        pendingInputs.length = 0;
        predictedBullets.clear();
        roomCodeText.textContent = roomCode;
        targetRoomInput.value = roomCode;

        const newUrl = `${window.location.pathname}?room=${roomCode}`;
        window.history.replaceState({}, "", newUrl);

        updateInviteDisplay();
        if (msg.state) handleServerState(msg.state);
      } else if (msg.type === "cloud_status") {
        updateCloudUI(msg);
        updateInviteDisplay();
        showCopyToast(`已切换至：${msg.cloudLabel || "免费公网服务器"}`);
      } else if (msg.type === "public_url") {
        publicUrl = msg.publicUrl || "";
        updateInviteDisplay();
      } else if (msg.type === "map") {
        walls = msg.walls || [];
        rebuildWallBoxes();
        renderBullets.clear();
        predictedBullets.clear();
        pendingInputs.length = 0;
      } else if (msg.type === "state") {
        handleServerState(msg);
      } else if (msg.type === "error") {
        showCopyToast(msg.message || "加入房间失败");
      } else if (msg.type === "pong" && msg.t) {
        updateCloudUI(msg);
        updateInviteDisplay();
        const ms = Math.max(1, Math.round(performance.now() - msg.t));
        pingText.textContent = `延迟 ${ms} ms`;
      }
    };

    ws.onclose = () => {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectWebSocket, 1000);
    };
  }

  function sendWs(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function handleServerState(st) {
    const roundChanged = st.round && st.round !== currentRound;
    if (st.round) currentRound = st.round;

    if (st.walls) {
      walls = st.walls;
      rebuildWallBoxes();
    }
    if (roundChanged) {
      pendingInputs.length = 0;
      predictedBullets.clear();
    }

    if (st.room && st.room !== roomCode) {
      roomCode = st.room;
      roomCodeText.textContent = roomCode;
      updateInviteDisplay();
    }
    gameMode = st.mode || "team";
    modeLabel = st.modeLabel || "1v1";
    teamScores = st.teamScores || { green: 0, gray: 0 };

    // 同步坦克：本地玩家采用序列号重放对齐(Client-Side Prediction Reconciliation)，远端玩家采用速度航位推算
    const seenIds = new Set();
    for (const t of st.tanks || []) {
      seenIds.add(t.id);
      const existing = renderTanks.get(t.id);

      if (t.id === myId) {
        const ack = Number(t.ack) || 0;
        while (pendingInputs.length > 0 && pendingInputs[0].seq <= ack) {
          pendingInputs.shift();
        }
        // 从服务端权威坐标出发，重放尚未确认的本地输入帧
        const recon = { x: t.x, y: t.y, ba: t.ba };
        if (t.alive) {
          for (let i = 0; i < pendingInputs.length; i++) {
            const inp = pendingInputs[i];
            stepTankPhysicsClient(recon, inp.mx, inp.my, inp.dt);
          }
        }

        if (
          !existing ||
          roundChanged ||
          !existing.alive !== !t.alive ||
          Math.hypot(recon.x - existing.x, recon.y - existing.y) > 80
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
          // 将微小浮点误差存入平滑修正项，彻底消除高延迟拉扯感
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

    // 同步炮弹，并将已获服务端确认的本地乐观预测炮弹无缝交接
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
        // 本地玩家的开火音效/后坐力已在点击瞬间 0ms 播放过，避免重复播放
        if (ev.owner === myId && ev.fid) continue;
        spawnMuzzleFlash(ev.x, ev.y, ev.angle);
        playFireSound();
        const shooter = renderTanks.get(ev.owner);
        if (shooter) shooter.recoil = 4.5;
      } else if (ev.type === "bounce") {
        spawnBounceSparks(ev.x, ev.y);
        playBounceSound();
      } else if (ev.type === "explode") {
        spawnTankExplosion(ev.x, ev.y, ev.color);
        playExplosionSound();
      } else if (ev.type === "round_win" && ev.winner) {
        showRoundToast(ev.winner);
      }
    }

    const totalTanks = (st.tanks || []).length;
    soloBanner.classList.toggle("hidden", totalTanks >= 2);

    renderScoreboard(st.tanks || []);
    updateRoomModalUI(st.tanks || []);
  }

  // ==================== 事件驱动零延迟输入派发 ====================
  function getMoveVector() {
    let mx = 0;
    let my = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
    return [mx, my];
  }

  function dispatchInputNow(forceSend = false) {
    if (!ws || ws.readyState !== WebSocket.OPEN || !myId) return;
    const [mx, my] = getMoveVector();
    const me = renderTanks.get(myId);
    if (me && mouseInside) {
      myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
    }

    const isMoving = mx !== 0 || my !== 0;
    if (isMoving) {
      stopTailFrames = 6; // 松手后延续少量确认包，确保预测队列干净排空
    }

    const aimChanged = Math.abs(shortestAngleDiff(lastSentTa, myAimAngle)) > 0.02;
    const shouldFire = pendingFireClick || mouseDown;

    if (!forceSend && !isMoving && stopTailFrames <= 0 && !shouldFire && !aimChanged) {
      return; // 静止且未操作时零发包，彻底释放免费云服务器 CPU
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
      const had = keys.has(code);
      keys.add(code);
      e.preventDefault();
      if (!had) dispatchInputNow(true); // 按键瞬间 0ms 立即发包
    } else if (code === "Space") {
      e.preventDefault();
      if (!e.repeat) {
        pendingFireClick = true;
        pendingFireFid = tryPredictLocalFire();
        dispatchInputNow(true);
      }
    } else if (code === "Escape") {
      roomModal.classList.add("hidden");
    }
  });

  window.addEventListener("keyup", (e) => {
    if (keys.delete(e.code)) {
      dispatchInputNow(true); // 松键瞬间 0ms 立即同步停止状态
    }
  });

  window.addEventListener("blur", () => {
    if (keys.size > 0 || mouseDown) {
      keys.clear();
      mouseDown = false;
      dispatchInputNow(true);
    }
  });

  function updateMouseCoords(e) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    mouseArenaX = ((e.clientX - rect.left) / rect.width) * ARENA_SIZE;
    mouseArenaY = ((e.clientY - rect.top) / rect.height) * ARENA_SIZE;
    mouseInside = true;
  }

  window.addEventListener("mousemove", updateMouseCoords);

  canvas.addEventListener("mousedown", (e) => {
    ensureAudio();
    if (e.button === 0) {
      if (!roomModal.classList.contains("hidden")) {
        roomModal.classList.add("hidden");
        return;
      }
      updateMouseCoords(e);
      const me = renderTanks.get(myId);
      if (me) {
        myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
      }
      mouseDown = true;
      pendingFireClick = true;
      pendingFireFid = tryPredictLocalFire(); // 点击瞬间 0ms 本地开火
      dispatchInputNow(true);
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0 && mouseDown) {
      mouseDown = false;
      dispatchInputNow(true);
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // 30Hz 智能增量同步（静止时自动休眠零发包）
  setInterval(() => dispatchInputNow(false), 1000 / 30);

  setInterval(() => {
    sendWs({ type: "ping", t: performance.now() });
  }, 2500);

  // Render 免费实例防休眠保活
  setInterval(() => {
    fetch("/healthz", { cache: "no-store" }).catch(() => {});
  }, 240000);

  // ==================== 按钮与房间交互绑定 ====================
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

    const rawHost = targetServerInput.value.trim();
    const code = targetRoomInput.value.trim();

    if (code && !/^\d{4}$/.test(code)) {
      showCopyToast("请输入 4 位数字房间号（如 4826）");
      return;
    }

    if (
      rawHost &&
      /^[a-zA-Z0-9.-]+(:\d{2,5})?$/.test(rawHost) &&
      rawHost !== window.location.host
    ) {
      const isDomain = /[a-zA-Z]/.test(rawHost) && !rawHost.startsWith("localhost");
      const scheme = isDomain && !rawHost.includes(":") ? "https" : "http";
      const targetHost =
        rawHost.includes(":") || isDomain ? rawHost : `${rawHost}:8765`;
      const roomSuffix = code ? `?room=${code}` : "";
      window.location.assign(`${scheme}://${targetHost}/${roomSuffix}`);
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

  // ==================== Canvas 绘制与 60~144Hz 预测/外推渲染循环 ====================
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

  function drawTopDownTank(c, tank, isMe, humanCount) {
    const pal = PALETTES[tank.color] || PALETTES.green;

    c.save();
    c.translate(tank.x, tank.y);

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

    const aim = isMe && mouseInside ? myAimAngle : tank.ta;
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

    if (isMe) {
      c.font =
        '600 17px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillStyle = "#161616";
      c.fillText("你", 0, -22);
    } else if (!tank.isBot && humanCount > 1) {
      c.font =
        '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillStyle = "#555555";
      c.fillText(tank.name, 0, -22);
    }

    c.restore();
  }

  let lastFrameTime = performance.now();

  function renderLoop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    // 1. 本地玩家 0ms 客户端实时物理预测与平滑误差收敛
    const me = renderTanks.get(myId);
    if (me && me.alive) {
      const [mx, my] = getMoveVector();
      stepTankPhysicsClient(me, mx, my, dt);

      // 与周围其他存活坦克做本地圆体碰撞预测，避免穿透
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
          resolveTankWallsClient(me);
        }
      }

      // 记录进预测队列供服务端快照到达时对齐重放
      if (mx !== 0 || my !== 0 || pendingInputs.length > 0) {
        pendingInputs.push({ seq: inputSeq + 1, mx, my, dt });
        if (pendingInputs.length > 90) pendingInputs.shift();
      }

      // 丝滑消除微小网络浮点残差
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

    const scale = canvas.width / ARENA_SIZE;
    ctx.save();
    ctx.scale(scale, scale);

    if (screenShake > 0.1) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
      screenShake *= Math.pow(0.04, dt);
    } else {
      screenShake = 0;
    }

    // 2. 竞技场背景与迷宫墙体
    ctx.fillStyle = "#EFEFEF";
    ctx.fillRect(0, 0, ARENA_SIZE, ARENA_SIZE);

    ctx.strokeStyle = "#1E1E1E";
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";

    for (const w of walls) {
      const [x1, y1, x2, y2] = w;
      const isBorder =
        (x1 === 0 && x2 === 0) ||
        (y1 === 0 && y2 === 0) ||
        (x1 === ARENA_SIZE && x2 === ARENA_SIZE) ||
        (y1 === ARENA_SIZE && y2 === ARENA_SIZE);
      ctx.lineWidth = isBorder ? 5.0 : 3.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.lineWidth = 5.0;
    ctx.strokeRect(1.5, 1.5, ARENA_SIZE - 3.0, ARENA_SIZE - 3.0);

    // 3. 航位推算 + 墙壁反弹模拟渲染所有炮弹（彻底消除炮弹卡顿感）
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

    // 绘制尚未收到服务端回执的本地 0ms 乐观预测炮弹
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

    // 4. 更新远端玩家速度航位推算并绘制全体存活坦克
    const remoteSmooth = 1 - Math.pow(0.0002, dt);
    const angSmooth = 1 - Math.pow(0.0004, dt);
    let humanCount = 0;
    for (const t of renderTanks.values()) {
      if (!t.isBot) humanCount++;
    }

    for (const t of renderTanks.values()) {
      if (t.id !== myId) {
        if (t.alive && (t.vx || t.vy)) {
          t.tx += t.vx * dt;
          t.ty += t.vy * dt;
          resolveTankWallsClient({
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
        drawTopDownTank(ctx, t, t.id === myId, humanCount);
      }
    }

    // 5. 绘制粒子特效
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
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
    requestAnimationFrame(renderLoop);
  }

  connectWebSocket();
  requestAnimationFrame(renderLoop);
})();
