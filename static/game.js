(() => {
  "use strict";

  const ARENA_SIZE = 720;

  // 严格还原参考图色彩体系 + 5人混战高辨识度配色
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

  // ==================== 客户端运行状态 ====================
  const initParams = new URLSearchParams(window.location.search);
  let desiredRoomCode = (initParams.get("room") || "").replace(/\D/g, "").slice(0, 4);
  let playerName = "";

  let ws = null;
  let reconnectTimer = null;
  let myId = null;
  let roomCode = "----";
  let lanIps = [];
  let publicUrl = "";
  let cloudConnected = false;
  let cloudCluster = "global";
  let serverPort = window.location.port || "8765";

  let walls = [];
  let gameMode = "team";
  let modeLabel = "1v0";
  let teamScores = { green: 0, gray: 0 };

  const renderTanks = new Map();
  const renderBullets = new Map();
  const particles = [];
  let screenShake = 0;
  let lastScoreSignature = "";

  // 输入控制状态
  const keys = new Set();
  let mouseArenaX = ARENA_SIZE * 0.5;
  let mouseArenaY = ARENA_SIZE * 0.5;
  let mouseInside = false;
  let mouseDown = false;
  let pendingFireClick = false;
  let myAimAngle = -Math.PI / 2;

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
    return h !== "localhost" && h !== "127.0.0.1" && !/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(h);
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
    const isLocal =
      curHost.startsWith("localhost") || curHost.startsWith("127.0.0.1");
    if (!isLocal) {
      return `${window.location.protocol}//${curHost}/?room=${roomCode}`;
    }
    const clusterDesc = cloudCluster === "cn" ? "国内加速公网服" : "全球互通公网服";
    const lanUrl =
      lanIps.length > 0 ? `http://${lanIps[0]}:${serverPort}/?room=${roomCode}` : `http://${curHost}/?room=${roomCode}`;
    if (cloudConnected) {
      return `房间号 ${roomCode}（公网线路: ${clusterDesc} | 局域网直连: ${lanUrl}）`;
    }
    return lanUrl;
  }

  function updateInviteDisplay() {
    if (roomCode && roomCode !== "----") {
      inviteLinkInput.value = getInviteText();
      if (publicUrl || (!window.location.host.startsWith("localhost") && !window.location.host.startsWith("127.0.0.1"))) {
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
        showCopyToast(`已复制房间 ${roomCode} 公网/局域网邀请信息！`);
        return;
      } catch (_) {}
    }
    inviteLinkInput.focus();
    inviteLinkInput.select();
    showCopyToast(`请按 Ctrl+C / Cmd+C 复制邀请信息`);
  }

  // ==================== 侧面轮廓小坦克图标（还原参考图底部计分板） ====================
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
        renderBullets.clear();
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
      reconnectTimer = setTimeout(connectWebSocket, 1200);
    };
  }

  function sendWs(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function handleServerState(st) {
    if (st.walls) walls = st.walls;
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
      if (!existing || Math.hypot(t.x - existing.x, t.y - existing.y) > 95) {
        renderTanks.set(t.id, {
          ...t,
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
        existing.tba = t.ba;
        existing.tta = t.ta;
      }
    }
    for (const id of Array.from(renderTanks.keys())) {
      if (!seenIds.has(id)) renderTanks.delete(id);
    }

    const seenBullets = new Set();
    for (const b of st.bullets || []) {
      seenBullets.add(b.id);
      const eb = renderBullets.get(b.id);
      if (!eb || Math.hypot(b.x - eb.x, b.y - eb.y) > 65) {
        renderBullets.set(b.id, { x: b.x, y: b.y, tx: b.x, ty: b.y, vx: b.vx, vy: b.vy });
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

  // ==================== 输入事件监听 ====================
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
      keys.add(code);
      e.preventDefault();
    } else if (code === "Space") {
      pendingFireClick = true;
      e.preventDefault();
    } else if (code === "Escape") {
      roomModal.classList.add("hidden");
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", () => {
    keys.clear();
    mouseDown = false;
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
      mouseDown = true;
      pendingFireClick = true;
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0) {
      mouseDown = false;
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  setInterval(() => {
    if (!ws || ws.readyState !== WebSocket.OPEN || !myId) return;
    let mx = 0;
    let my = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;

    const me = renderTanks.get(myId);
    if (me && mouseInside) {
      myAimAngle = Math.atan2(mouseArenaY - me.y, mouseArenaX - me.x);
    }

    sendWs({
      type: "input",
      mx,
      my,
      ta: Number(myAimAngle.toFixed(4)),
      fire: pendingFireClick,
      fireHeld: mouseDown,
    });
    pendingFireClick = false;
  }, 1000 / 60);

  setInterval(() => {
    sendWs({ type: "ping", t: performance.now() });
  }, 2500);

  // Render 免费实例每 15 分钟检测 HTTP 入站请求，页面打开期间每 4 分钟保活一次防止对局中休眠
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

    if (rawHost && /^[a-zA-Z0-9.-]+(:\d{2,5})?$/.test(rawHost) && rawHost !== window.location.host) {
      const isDomain = /[a-zA-Z]/.test(rawHost) && !rawHost.startsWith("localhost");
      const scheme = isDomain && !rawHost.includes(":") ? "https" : "http";
      const targetHost = rawHost.includes(":") || isDomain ? rawHost : `${rawHost}:8765`;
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

  // ==================== Canvas 绘制逻辑（严格还原参考图） ====================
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

    // 1. 绘制车体与双侧履带（跟随 bodyAngle）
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

    // 2. 绘制独立瞄准炮塔与炮管（本地玩家零延迟响应鼠标角度）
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

    // 3. 绘制正上方水平文字标识（严格还原参考图右下角坦克正上方的“你”）
    if (isMe) {
      c.font = '600 17px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillStyle = "#161616";
      c.fillText("你", 0, -22);
    } else if (!tank.isBot && humanCount > 1) {
      c.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillStyle = "#555555";
      c.fillText(tank.name, 0, -22);
    }

    c.restore();
  }

  let lastFrameTime = performance.now();

  function renderLoop(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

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

    // 1. 竞技场浅灰背景（#EFEFEF）
    ctx.fillStyle = "#EFEFEF";
    ctx.fillRect(0, 0, ARENA_SIZE, ARENA_SIZE);

    // 2. 绘制迷宫墙体与外框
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

    // 3. 插值并绘制所有炮弹
    const bulletSmooth = 1 - Math.pow(0.0008, dt);
    ctx.fillStyle = "#141414";
    for (const b of renderBullets.values()) {
      b.x += (b.tx - b.x) * bulletSmooth;
      b.y += (b.ty - b.y) * bulletSmooth;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. 插值并绘制存活坦克
    const posSmooth = 1 - Math.pow(0.0005, dt);
    const angSmooth = 1 - Math.pow(0.0006, dt);
    let humanCount = 0;
    for (const t of renderTanks.values()) {
      if (!t.isBot) humanCount++;
    }

    for (const t of renderTanks.values()) {
      t.x += (t.tx - t.x) * posSmooth;
      t.y += (t.ty - t.y) * posSmooth;
      t.ba = lerpAngle(t.ba, t.tba, angSmooth);
      t.ta = lerpAngle(t.ta, t.tta, angSmooth);
      if (t.recoil > 0) {
        t.recoil = Math.max(0, t.recoil - 24 * dt);
      }
      if (t.alive) {
        drawTopDownTank(ctx, t, t.id === myId, humanCount);
      }
    }

    // 5. 更新并绘制粒子特效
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
