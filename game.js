(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // UI Elements
  const hud = document.getElementById('hud');
  const startScreen = document.getElementById('startScreen');
  const pauseScreen = document.getElementById('pauseScreen');
  const gameOverScreen = document.getElementById('gameOverScreen');

  const scoreVal = document.getElementById('scoreVal');
  const comboVal = document.getElementById('comboVal');
  const sectorVal = document.getElementById('sectorVal');
  const integrityPct = document.getElementById('integrityPct');
  const integrityBar = document.getElementById('integrityBar');
  const energyPct = document.getElementById('energyPct');
  const energyBar = document.getElementById('energyBar');

  const startHighScore = document.getElementById('startHighScore');
  const finalScore = document.getElementById('finalScore');
  const finalHighScore = document.getElementById('finalHighScore');
  const finalSector = document.getElementById('finalSector');
  const finalCells = document.getElementById('finalCells');

  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const restartFromPauseBtn = document.getElementById('restartFromPauseBtn');
  const restartBtn = document.getElementById('restartBtn');
  const muteBtn = document.getElementById('muteBtn');
  const pauseBtn = document.getElementById('pauseBtn');

  const STORAGE_KEY = 'cryogyroscopr_highscore_v1';
  let highScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  startHighScore.textContent = highScore.toLocaleString();

  // Audio Engine (Web Audio API)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.08, slideTo = null) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  // Resize
  let width = window.innerWidth;
  let height = window.innerHeight;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Input State
  const keys = {};
  const pointer = { x: width / 2, y: height / 2, active: false };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === 'p' || k === 'escape') {
      if (state.mode === 'playing') togglePause();
      else if (state.mode === 'paused') togglePause();
    }
    if (k === 'm') toggleMute();
    if (k === ' ' && state.mode === 'playing') {
      e.preventDefault();
      triggerPulse();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (state.mode !== 'playing') return;
    ensureAudio();
    if (e.button === 0) triggerPulse();
    if (e.button === 2) keys['shift'] = true;
  });

  canvas.addEventListener('mouseup', (e) => {
    if (e.button === 2) keys['shift'] = false;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      pointer.x = e.touches[0].clientX;
      pointer.y = e.touches[0].clientY;
      pointer.active = true;
    }
  }, { passive: true });

  canvas.addEventListener('touchstart', (e) => {
    if (state.mode !== 'playing') return;
    ensureAudio();
    if (e.touches.length > 0) {
      pointer.x = e.touches[0].clientX;
      pointer.y = e.touches[0].clientY;
      pointer.active = true;
    }
    if (e.touches.length === 2) triggerPulse();
  }, { passive: true });

  // Game State
  const state = {
    mode: 'start', // start | playing | paused | gameover
    score: 0,
    combo: 1,
    comboTimer: 0,
    sector: 1,
    elapsed: 0,
    cellsCollected: 0,
    shake: 0,
    flash: 0,
  };

  const player = {
    x: width / 2,
    y: height / 2,
    vx: 0,
    vy: 0,
    radius: 20,
    angle: 0,
    spinSpeed: 4,
    integrity: 100,
    energy: 100,
    pulseCooldown: 0,
    invuln: 0,
    boosted: false,
    trail: [],
  };

  let cells = [];
  let drones = [];
  let rings = [];
  let lasers = [];
  let pulses = [];
  let particles = [];
  let bgMist = [];

  function initMist() {
    bgMist = [];
    for (let i = 0; i < 45; i++) {
      bgMist.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1 + Math.random() * 2.5,
        vy: 15 + Math.random() * 35,
        alpha: 0.15 + Math.random() * 0.45,
      });
    }
  }
  initMist();

  function resetGame() {
    state.score = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.sector = 1;
    state.elapsed = 0;
    state.cellsCollected = 0;
    state.shake = 0;
    state.flash = 0;

    player.x = width / 2;
    player.y = height / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.spinSpeed = 4;
    player.integrity = 100;
    player.energy = 100;
    player.pulseCooldown = 0;
    player.invuln = 0;
    player.trail = [];

    cells = [];
    drones = [];
    rings = [];
    lasers = [];
    pulses = [];
    particles = [];

    for (let i = 0; i < 4; i++) spawnCell();
    spawnRing();
    spawnDrone();
    updateHUD();
  }

  function spawnParticles(x, y, color, count = 14, speed = 160) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.7) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.4 + Math.random() * 0.4,
        maxLife: 0.8,
        r: 2 + Math.random() * 3,
        color,
      });
    }
  }

  function spawnCell() {
    const pad = 60;
    cells.push({
      x: pad + Math.random() * (width - pad * 2),
      y: pad + Math.random() * (height - pad * 2),
      r: 12,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function spawnRing() {
    const pad = 90;
    rings.push({
      x: pad + Math.random() * (width - pad * 2),
      y: pad + Math.random() * (height - pad * 2),
      r: 30,
      rot: 0,
      life: 14,
    });
  }

  function spawnDrone() {
    const edge = Math.floor(Math.random() * 4);
    let x, y;
    if (edge === 0) { x = Math.random() * width; y = -30; }
    else if (edge === 1) { x = width + 30; y = Math.random() * height; }
    else if (edge === 2) { x = Math.random() * width; y = height + 30; }
    else { x = -30; y = Math.random() * height; }

    drones.push({
      x,
      y,
      vx: 0,
      vy: 0,
      r: 15,
      speed: 75 + state.sector * 14 + Math.random() * 30,
      frozen: 0,
      angle: 0,
    });
  }

  function spawnLaser() {
    const horizontal = Math.random() < 0.5;
    const pos = horizontal
      ? 70 + Math.random() * (height - 140)
      : 70 + Math.random() * (width - 140);
    lasers.push({
      horizontal,
      pos,
      warnTime: 1.35,
      activeTime: 0.75,
      timer: 0,
    });
  }

  function triggerPulse() {
    if (player.pulseCooldown > 0 || player.energy < 22) return;
    player.energy -= 22;
    player.pulseCooldown = 0.65;
    pulses.push({
      x: player.x,
      y: player.y,
      r: 20,
      maxR: 185,
      alpha: 1,
    });
    playTone(520, 0.25, 'triangle', 0.1, 140);
    spawnParticles(player.x, player.y, '#00f0ff', 12, 140);
  }

  function addScore(base) {
    state.score += Math.round(base * state.combo);
    state.combo = Math.min(12, state.combo + 1);
    state.comboTimer = 4.0;
  }

  function damagePlayer(amount) {
    if (player.invuln > 0) return;
    player.integrity = Math.max(0, player.integrity - amount);
    player.invuln = 0.75;
    state.shake = 12;
    state.flash = 0.35;
    state.combo = 1;
    playTone(150, 0.3, 'sawtooth', 0.12, 55);
    spawnParticles(player.x, player.y, '#ff2a5f', 18, 220);

    if (player.integrity <= 0) {
      endGame();
    }
  }

  function endGame() {
    state.mode = 'gameover';
    if (state.score > highScore) {
      highScore = state.score;
      localStorage.setItem(STORAGE_KEY, String(highScore));
    }
    finalScore.textContent = state.score.toLocaleString();
    finalHighScore.textContent = highScore.toLocaleString();
    finalSector.textContent = String(state.sector).padStart(2, '0');
    finalCells.textContent = state.cellsCollected;

    hud.classList.add('hidden');
    gameOverScreen.classList.remove('hidden');
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      pauseScreen.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      pauseScreen.classList.add('hidden');
    }
  }

  function toggleMute() {
    muted = !muted;
    muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  function updateHUD() {
    scoreVal.textContent = String(state.score).padStart(6, '0');
    comboVal.textContent = `x${state.combo}`;
    sectorVal.textContent = String(state.sector).padStart(2, '0');

    const intPct = Math.round(player.integrity);
    integrityPct.textContent = `${intPct}%`;
    integrityBar.style.width = `${intPct}%`;

    const engPct = Math.round(player.energy);
    energyPct.textContent = `${engPct}%`;
    energyBar.style.width = `${engPct}%`;
  }

  // Spawn timers
  let droneTimer = 2.5;
  let laserTimer = 6.0;
  let ringTimer = 8.0;

  function update(dt) {
    // Background mist always drifts
    for (const m of bgMist) {
      m.y += m.vy * dt;
      if (m.y > height + 5) {
        m.y = -5;
        m.x = Math.random() * width;
      }
    }

    if (state.mode !== 'playing') return;

    state.elapsed += dt;
    state.sector = 1 + Math.floor(state.elapsed / 25);

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 35);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.8);

    // Player movement
    let ax = 0;
    let ay = 0;
    if (keys['w'] || keys['arrowup']) ay -= 1;
    if (keys['s'] || keys['arrowdown']) ay += 1;
    if (keys['a'] || keys['arrowleft']) ax -= 1;
    if (keys['d'] || keys['arrowright']) ax += 1;

    const usingKeys = ax !== 0 || ay !== 0;
    if (usingKeys) {
      const len = Math.hypot(ax, ay);
      ax /= len;
      ay /= len;
    } else if (pointer.active) {
      const dx = pointer.x - player.x;
      const dy = pointer.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 8) {
        ax = dx / dist;
        ay = dy / dist;
      }
    }

    const boosting = (keys['shift'] || false) && player.energy > 5;
    player.boosted = boosting;
    const accel = boosting ? 1450 : 950;
    if (boosting) {
      player.energy = Math.max(0, player.energy - 28 * dt);
    } else {
      player.energy = Math.min(100, player.energy + 11 * dt);
    }

    player.vx += ax * accel * dt;
    player.vy += ay * accel * dt;

    const damping = Math.pow(0.06, dt);
    player.vx *= damping;
    player.vy *= damping;

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Keep inside vault
    const margin = player.radius + 8;
    if (player.x < margin) { player.x = margin; player.vx *= -0.4; }
    if (player.x > width - margin) { player.x = width - margin; player.vx *= -0.4; }
    if (player.y < margin) { player.y = margin; player.vy *= -0.4; }
    if (player.y > height - margin) { player.y = height - margin; player.vy *= -0.4; }

    const speed = Math.hypot(player.vx, player.vy);
    player.spinSpeed = 3.5 + speed * 0.015 + (boosting ? 6 : 0);
    player.angle += player.spinSpeed * dt;

    if (player.pulseCooldown > 0) player.pulseCooldown -= dt;
    if (player.invuln > 0) player.invuln -= dt;

    player.trail.push({ x: player.x, y: player.y, alpha: 0.65 });
    if (player.trail.length > 14) player.trail.shift();
    for (const t of player.trail) t.alpha *= 0.88;

    // Spawners
    droneTimer -= dt;
    if (droneTimer <= 0) {
      spawnDrone();
      droneTimer = Math.max(0.85, 3.2 - state.sector * 0.25);
    }

    laserTimer -= dt;
    if (laserTimer <= 0) {
      spawnLaser();
      laserTimer = Math.max(2.2, 6.0 - state.sector * 0.35);
    }

    ringTimer -= dt;
    if (ringTimer <= 0) {
      if (rings.length < 2) spawnRing();
      ringTimer = 7.5;
    }

    // Cells
    for (let i = cells.length - 1; i >= 0; i--) {
      const c = cells[i];
      c.pulse += dt * 4;
      if (Math.hypot(player.x - c.x, player.y - c.y) < player.radius + c.r) {
        cells.splice(i, 1);
        state.cellsCollected++;
        player.integrity = Math.min(100, player.integrity + 6);
        player.energy = Math.min(100, player.energy + 18);
        addScore(100);
        playTone(680 + state.combo * 35, 0.14, 'sine', 0.08, 980);
        spawnParticles(c.x, c.y, '#00f0ff', 12, 130);
        spawnCell();
      }
    }

    // Stasis Rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.rot += dt * 2.2;
      r.life -= dt;
      if (Math.hypot(player.x - r.x, player.y - r.y) < player.radius + r.r * 0.75) {
        rings.splice(i, 1);
        addScore(250);
        player.energy = 100;
        playTone(880, 0.22, 'triangle', 0.09, 1320);
        spawnParticles(r.x, r.y, '#7afcff', 20, 180);
      } else if (r.life <= 0) {
        rings.splice(i, 1);
      }
    }

    // Pulses
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.r += 520 * dt;
      p.alpha = 1 - p.r / p.maxR;
      for (const d of drones) {
        if (Math.hypot(d.x - p.x, d.y - p.y) < p.r + d.r) {
          d.frozen = 4.0;
        }
      }
      if (p.r >= p.maxR) pulses.splice(i, 1);
    }

    // Drones
    for (let i = drones.length - 1; i >= 0; i--) {
      const d = drones[i];
      if (d.frozen > 0) {
        d.frozen -= dt;
      } else {
        const dx = player.x - d.x;
        const dy = player.y - d.y;
        const dist = Math.hypot(dx, dy) || 1;
        d.vx = (dx / dist) * d.speed;
        d.vy = (dy / dist) * d.speed;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.angle += dt * 4;
      }

      if (Math.hypot(player.x - d.x, player.y - d.y) < player.radius + d.r) {
        if (d.frozen > 0 || player.boosted) {
          drones.splice(i, 1);
          addScore(150);
          playTone(420, 0.16, 'square', 0.07, 190);
          spawnParticles(d.x, d.y, '#7afcff', 16, 200);
        } else {
          drones.splice(i, 1);
          damagePlayer(22);
        }
      }
    }

    // Lasers
    for (let i = lasers.length - 1; i >= 0; i--) {
      const l = lasers[i];
      l.timer += dt;
      const active = l.timer >= l.warnTime;
      if (active) {
        const hit = l.horizontal
          ? Math.abs(player.y - l.pos) < player.radius + 7
          : Math.abs(player.x - l.pos) < player.radius + 7;
        if (hit && !player.boosted) {
          damagePlayer(18);
        }
      }
      if (l.timer >= l.warnTime + l.activeTime) {
        lasers.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    updateHUD();
  }

  function drawVaultBackground() {
    ctx.fillStyle = '#020813';
    ctx.fillRect(0, 0, width, height);

    // Subtle cryo grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.055)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Drifting cryo mist
    for (const m of bgMist) {
      ctx.fillStyle = `rgba(160, 245, 255, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vault border frame
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, width - 16, height - 16);
  }

  function drawPlayer() {
    // Trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      const ratio = i / player.trail.length;
      ctx.fillStyle = player.boosted
        ? `rgba(0, 240, 255, ${t.alpha * 0.45})`
        : `rgba(0, 180, 255, ${t.alpha * 0.25})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, player.radius * ratio * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    if (player.invuln > 0 && Math.floor(player.invuln * 16) % 2 === 0) return;

    ctx.save();
    ctx.translate(player.x, player.y);

    // Outer gyroscope ring
    ctx.save();
    ctx.rotate(player.angle);
    ctx.strokeStyle = player.boosted ? '#ffffff' : '#00f0ff';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Gyroscope blades
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
      ctx.lineTo(Math.cos(a) * player.radius, Math.sin(a) * player.radius);
      ctx.stroke();
    }
    ctx.restore();

    // Inner counter-rotating ring
    ctx.save();
    ctx.rotate(-player.angle * 1.6);
    ctx.strokeStyle = '#7afcff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius * 0.55, 0.3, Math.PI * 1.7);
    ctx.stroke();
    ctx.restore();

    // Cryo core
    ctx.fillStyle = '#e0faff';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function render() {
    ctx.save();
    if (state.shake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * state.shake,
        (Math.random() - 0.5) * state.shake
      );
    }

    drawVaultBackground();

    // Lasers
    for (const l of lasers) {
      const active = l.timer >= l.warnTime;
      ctx.save();
      if (!active) {
        ctx.strokeStyle = 'rgba(255, 157, 0, 0.55)';
        ctx.setLineDash([10, 10]);
        ctx.lineWidth = 2;
      } else {
        ctx.strokeStyle = '#ff2a5f';
        ctx.shadowColor = '#ff2a5f';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 10;
      }
      ctx.beginPath();
      if (l.horizontal) {
        ctx.moveTo(0, l.pos);
        ctx.lineTo(width, l.pos);
      } else {
        ctx.moveTo(l.pos, 0);
        ctx.lineTo(l.pos, height);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Stasis Rings
    for (const r of rings) {
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      ctx.strokeStyle = '#7afcff';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 8]);
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Cryo-Cells
    for (const c of cells) {
      const s = 1 + Math.sin(c.pulse) * 0.12;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(s, s);
      ctx.strokeStyle = '#00f0ff';
      ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * c.r;
        const py = Math.sin(a) * c.r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Pulses
    for (const p of pulses) {
      ctx.save();
      ctx.strokeStyle = `rgba(0, 240, 255, ${p.alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Drones
    for (const d of drones) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      const isFrozen = d.frozen > 0;
      ctx.strokeStyle = isFrozen ? '#7afcff' : '#ff2a5f';
      ctx.fillStyle = isFrozen ? 'rgba(122, 252, 255, 0.25)' : 'rgba(255, 42, 95, 0.22)';
      ctx.shadowColor = isFrozen ? '#00f0ff' : '#ff2a5f';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(d.r, 0);
      ctx.lineTo(-d.r * 0.7, d.r * 0.8);
      ctx.lineTo(-d.r * 0.4, 0);
      ctx.lineTo(-d.r * 0.7, -d.r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of particles) {
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (state.mode === 'playing' || state.mode === 'paused') {
      drawPlayer();
    }

    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 42, 95, ${state.flash * 0.4})`;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.restore();
  }

  // Main Loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Button Handlers
  function startGame() {
    ensureAudio();
    resetGame();
    state.mode = 'playing';
    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    playTone(440, 0.2, 'triangle', 0.08, 880);
  }

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);
  restartFromPauseBtn.addEventListener('click', startGame);
  resumeBtn.addEventListener('click', togglePause);
  pauseBtn.addEventListener('click', togglePause);
  muteBtn.addEventListener('click', toggleMute);
})();
