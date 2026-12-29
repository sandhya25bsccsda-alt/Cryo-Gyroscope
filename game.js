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
  const ringBtns = document.querySelectorAll('.ctrl-btn[data-ring]');
  const rotCCWBtn = document.getElementById('rotCCWBtn');
  const rotCWBtn = document.getElementById('rotCWBtn');
  const levelBtns = document.querySelectorAll('.lvl-btn');
  let selectedStartLevel = 1;

  levelBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedStartLevel = Number(btn.dataset.level) || 1;
      levelBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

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

  // Resize & Layout
  let width = window.innerWidth;
  let height = window.innerHeight;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildLayout();
  }

  // Single-Screen Layout Entities
  const gyro = {
    x: 0,
    y: 0,
    radius: 54,
    outerAngle: 0,
    middleAngle: 0,
    innerAngle: 0,
    selectedRing: null, // 'outer' | 'middle' | 'inner' | null
    precessionBias: 0,  // induced tilt from ring rotation
    precessionMid: 0,   // induced counter-tilt on mid platforms
    pulseCooldown: 0,
  };

  function selectRingAt(clientX, clientY) {
    const dist = Math.hypot(clientX - gyro.x, clientY - gyro.y);
    let hit = null;
    if (dist <= gyro.radius * 0.58) hit = 'inner';
    else if (dist <= gyro.radius * 0.86) hit = 'middle';
    else if (dist <= gyro.radius * 1.15) hit = 'outer';

    if (hit) {
      gyro.selectedRing = gyro.selectedRing === hit ? null : hit;
      playTone(hit === 'inner' ? 880 : hit === 'middle' ? 660 : 520, 0.1, 'sine', 0.07);
      return true;
    }
    return false;
  }

  let platforms = [];
  let chutes = { left: null, right: null };

  function buildLayout() {
    gyro.x = width * 0.5;
    gyro.y = height * 0.24;
    gyro.radius = Math.max(42, Math.min(62, Math.min(width, height) * 0.075));

    const platW = Math.min(210, width * 0.22);
    const platH = 14;

    platforms = [
      // Top central splitter platform directly under the frost-valve gyroscope
      { x: width * 0.5, y: height * 0.43, w: platW * 1.15, h: platH, angle: 0, targetAngle: 0, invert: 1 },
      // Mid-left and mid-right tilting platforms
      { x: width * 0.30, y: height * 0.59, w: platW, h: platH, angle: 0, targetAngle: 0, invert: 1 },
      { x: width * 0.70, y: height * 0.59, w: platW, h: platH, angle: 0, targetAngle: 0, invert: 1 },
      // Lower central deflector platform
      { x: width * 0.5, y: height * 0.74, w: platW * 1.2, h: platH, angle: 0, targetAngle: 0, invert: -1 },
    ];

    const chuteW = Math.min(180, width * 0.22);
    const chuteH = 66;
    chutes.left = {
      x: width * 0.22 - chuteW / 2,
      y: height - chuteH - 18,
      w: chuteW,
      h: chuteH,
      type: 'cryo',
      label: 'CRYO-CONTAINMENT',
      color: '#00f0ff',
      glow: 0,
      count: 0,
      throughput: 0,
    };
    chutes.right = {
      x: width * 0.78 - chuteW / 2,
      y: height - chuteH - 18,
      w: chuteW,
      h: chuteH,
      type: 'slag',
      label: 'THERMAL EXHAUST',
      color: '#ff9d00',
      glow: 0,
      count: 0,
      throughput: 0,
    };
  }

  window.addEventListener('resize', resize);

  // Input State
  const keys = {};
  let pointerTilt = null; // -1 to 1 when mouse/touch is used

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === 'p' || k === 'escape') {
      if (state.mode === 'playing' || state.mode === 'paused') togglePause();
    }
    if (k === 'm') toggleMute();
    if (k === ' ' && state.mode === 'playing') {
      e.preventDefault();
      triggerValvePulse();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    pointerTilt = ((e.clientX / width) - 0.5) * 2; // -1 (left) to +1 (right)
  });

  canvas.addEventListener('mousedown', (e) => {
    if (state.mode !== 'playing') return;
    ensureAudio();
    if (e.button === 0) {
      if (!selectRingAt(e.clientX, e.clientY)) {
        triggerValvePulse();
      }
    }
  });

  canvas.addEventListener('wheel', (e) => {
    if (state.mode !== 'playing' || !gyro.selectedRing) return;
    e.preventDefault();
    const delta = Math.sign(e.deltaY) * 0.22; // positive = clockwise, negative = anticlockwise
    if (gyro.selectedRing === 'outer') {
      gyro.outerAngle += delta;
      gyro.precessionBias = Math.max(-0.35, Math.min(0.35, gyro.precessionBias + delta * 0.45));
    } else if (gyro.selectedRing === 'middle') {
      gyro.middleAngle += delta;
      gyro.precessionMid = Math.max(-0.35, Math.min(0.35, gyro.precessionMid + delta * 0.55));
    } else if (gyro.selectedRing === 'inner') {
      gyro.innerAngle += delta;
      gyro.precessionBias = Math.max(-0.35, Math.min(0.35, gyro.precessionBias + delta * 0.25));
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      pointerTilt = ((e.touches[0].clientX / width) - 0.5) * 2;
    }
  }, { passive: true });

  canvas.addEventListener('touchstart', (e) => {
    if (state.mode !== 'playing') return;
    ensureAudio();
    if (e.touches.length === 1) {
      selectRingAt(e.touches[0].clientX, e.touches[0].clientY);
    } else if (e.touches.length === 2) {
      triggerValvePulse();
    }
  }, { passive: true });

  // Game State
  const state = {
    mode: 'start', // start | playing | paused | gameover
    score: 0,
    combo: 1,
    sector: 1,
    elapsed: 0,
    sectorTimeLeft: 25,
    sectorRouted: 0,
    sectorObjective: 6,
    routedCount: 0,
    integrity: 100,
    energy: 100,
    shake: 0,
    flash: 0,
    tiltInput: 0,
    joltInstability: 0,
    joltTimer: 6.5,
  };

  let orbs = [];
  let pulses = [];
  let particles = [];
  let fractures = [];
  let floatingTexts = [];
  let bgMist = [];

  function initMist() {
    bgMist = [];
    for (let i = 0; i < 40; i++) {
      bgMist.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1 + Math.random() * 2,
        vy: 12 + Math.random() * 28,
        alpha: 0.12 + Math.random() * 0.35,
      });
    }
  }

  resize();
  initMist();

  function resetGame() {
    state.score = 0;
    state.combo = 1;
    state.sector = selectedStartLevel;
    state.elapsed = 0;
    state.sectorTimeLeft = 25 + Math.min(15, selectedStartLevel * 2);
    state.sectorRouted = 0;
    state.sectorObjective = 5 + selectedStartLevel * 3;
    state.routedCount = 0;
    state.integrity = 100;
    state.energy = 100;
    state.shake = 0;
    state.flash = 0;
    state.tiltInput = 0;
    state.joltInstability = 0;
    state.joltTimer = 6.5;

    gyro.pulseCooldown = 0;
    orbs = [];
    pulses = [];
    particles = [];
    fractures = [];
    floatingTexts = [];
    if (chutes.left) { chutes.left.count = 0; chutes.left.throughput = 0; chutes.left.glow = 0; }
    if (chutes.right) { chutes.right.count = 0; chutes.right.throughput = 0; chutes.right.glow = 0; }
    spawnOrb();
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
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        r: 2 + Math.random() * 3,
        color,
      });
    }
  }

  function spawnFracture() {
    const fromLeft = Math.random() < 0.5;
    const len = 70 + Math.random() * 60;
    const angle = (Math.random() - 0.5) * 0.6;
    const speedMult = state.sector >= 3 ? 1.45 : 1.0;
    fractures.push({
      x: fromLeft ? -len : width + len,
      y: height * (0.32 + Math.random() * 0.45),
      vx: (fromLeft ? 1 : -1) * (45 + state.sector * 8) * speedMult,
      vy: (Math.random() - 0.5) * 18 * speedMult,
      len,
      angle,
      hp: 2,
    });
  }

  function spawnOrb() {
    const isSlag = Math.random() < Math.min(0.48, 0.28 + state.sector * 0.04);
    orbs.push({
      x: gyro.x + (Math.random() - 0.5) * 18,
      y: gyro.y + gyro.radius + 6,
      vx: (Math.random() - 0.5) * 55,
      vy: 40,
      r: 11,
      type: isSlag ? 'slag' : 'cryo',
    });
  }

  function triggerValvePulse() {
    if (gyro.pulseCooldown > 0 || state.energy < 25) return;
    state.energy -= 25;
    gyro.pulseCooldown = 0.7;
    pulses.push({
      x: gyro.x,
      y: gyro.y,
      r: gyro.radius,
      maxR: Math.max(width, height) * 0.55,
      alpha: 1,
    });
    playTone(540, 0.25, 'triangle', 0.1, 160);
    spawnParticles(gyro.x, gyro.y, '#00f0ff', 14, 150);
  }

  function triggerExternalJolt() {
    state.joltInstability = 1.0;
    state.shake = 11;
    playTone(95, 0.35, 'sawtooth', 0.1, 45);
    for (const p of platforms) {
      p.joltOffset = (Math.random() - 0.5) * 0.55;
    }
  }

  function spawnFloatingText(x, y, text, color = '#00f0ff') {
    floatingTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function addScore(base) {
    const balanced = chutes.left && chutes.right && Math.abs(chutes.right.throughput - chutes.left.throughput) < 0.3;
    const overdrive = balanced && state.joltInstability <= 0.2;
    state.score += Math.round(base * state.combo * (overdrive ? 1.5 : 1));
    state.combo = Math.min(12, state.combo + 1);
  }

  function damageVault(amount) {
    state.integrity = Math.max(0, state.integrity - amount);
    state.shake = 10;
    state.flash = 0.32;
    state.combo = 1;
    playTone(150, 0.28, 'sawtooth', 0.11, 55);
    if (state.integrity <= 0) {
      endGame();
    }
  }

  function endGame(won = false) {
    state.mode = 'gameover';
    if (state.score > highScore) {
      highScore = state.score;
      localStorage.setItem(STORAGE_KEY, String(highScore));
    }
    const badge = gameOverScreen.querySelector('.badge');
    const heading = gameOverScreen.querySelector('h2');
    if (won) {
      badge.textContent = 'VAULT CONTAINMENT STABILIZED';
      badge.classList.remove('danger');
      heading.textContent = 'VICTORY // ALL 3 SECTORS CLEARED';
      playTone(880, 0.35, 'triangle', 0.1, 1320);
    } else {
      badge.textContent = 'THERMAL BREACH DETECTED';
      badge.classList.add('danger');
      heading.textContent = 'CORE MELTDOWN';
    }
    finalScore.textContent = state.score.toLocaleString();
    finalHighScore.textContent = highScore.toLocaleString();
    finalSector.textContent = String(state.sector).padStart(2, '0');
    finalCells.textContent = state.routedCount;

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

    const intPct = Math.round(state.integrity);
    integrityPct.textContent = `${intPct}%`;
    integrityBar.style.width = `${intPct}%`;

    const engPct = Math.round(state.energy);
    energyPct.textContent = `${engPct}%`;
    energyBar.style.width = `${engPct}%`;
  }

  let spawnTimer = 1.6;
  let fractureTimer = 5.5;

  function update(dt) {
    for (const m of bgMist) {
      m.y += m.vy * dt;
      if (m.y > height + 5) {
        m.y = -5;
        m.x = Math.random() * width;
      }
    }

    if (state.mode !== 'playing') return;

    state.elapsed += dt;
    state.sectorTimeLeft -= dt;
    if (state.sectorRouted >= state.sectorObjective || state.sectorTimeLeft <= 0) {
      if (state.sector >= 3 && state.sectorRouted >= state.sectorObjective) {
        addScore(1000);
        endGame(true);
        return;
      }
      // Sector Clear Reward & Level Progression
      if (state.sectorRouted >= state.sectorObjective) {
        addScore(500 * state.sector);
        state.integrity = Math.min(100, state.integrity + 15);
        state.energy = Math.min(100, state.energy + 30);
        playTone(660, 0.28, 'triangle', 0.1, 1100);
      }
      state.sector++;
      state.sectorRouted = 0;
      state.sectorObjective = 5 + state.sector * 3;
      state.sectorTimeLeft = 25 + Math.min(15, state.sector * 2);
    }
    const balanceThreshold = state.sector >= 3 ? 0.18 : 0.3;
    const balanced = Math.abs(chutes.left.throughput - chutes.right.throughput) < balanceThreshold;
    const energyRegen = balanced ? 18 : 12;
    state.energy = Math.min(100, state.energy + energyRegen * dt);
    if (state.sector >= 3 && !balanced) {
      state.integrity = Math.max(0, state.integrity - 1.5 * dt);
      if (state.integrity <= 0) endGame();
    }

    if (gyro.pulseCooldown > 0) gyro.pulseCooldown -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 32);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.8);

    gyro.outerAngle += (1.2 + state.sector * 0.2) * dt;
    gyro.middleAngle -= (2.3 + state.sector * 0.3) * dt;
    gyro.innerAngle += (3.8 + state.sector * 0.45) * dt;

    // Manual clockwise (E) / anticlockwise (Q) rotation for the selected ring
    if (gyro.selectedRing) {
      let rotDir = 0;
      if (keys['q']) rotDir -= 1; // anticlockwise
      if (keys['e']) rotDir += 1; // clockwise
      if (rotDir !== 0) {
        const manualSpeed = 4.5 * dt * rotDir;
        if (gyro.selectedRing === 'outer') {
          gyro.outerAngle += manualSpeed;
          gyro.precessionBias = Math.max(-0.35, Math.min(0.35, gyro.precessionBias + manualSpeed * 0.4));
        } else if (gyro.selectedRing === 'middle') {
          gyro.middleAngle += manualSpeed;
          gyro.precessionMid = Math.max(-0.35, Math.min(0.35, gyro.precessionMid + manualSpeed * 0.5));
        } else if (gyro.selectedRing === 'inner') {
          gyro.innerAngle += manualSpeed;
          gyro.precessionBias = Math.max(-0.35, Math.min(0.35, gyro.precessionBias + manualSpeed * 0.25));
        }
      }
    }

    // Gyroscope precession decay
    gyro.precessionBias *= Math.pow(0.25, dt);
    gyro.precessionMid *= Math.pow(0.25, dt);

    // Platform tilt input
    let keyTilt = 0;
    if (keys['a'] || keys['arrowleft']) keyTilt -= 1;
    if (keys['d'] || keys['arrowright']) keyTilt += 1;

    if (keyTilt !== 0) {
      state.tiltInput = keyTilt;
      pointerTilt = null;
    } else if (pointerTilt !== null) {
      state.tiltInput = Math.max(-1, Math.min(1, pointerTilt));
    } else {
      state.tiltInput *= 0.88;
    }

    // External jolts (disabled in Level 1 beginner tutorial; multiple jolts in Level 3+)
    if (state.sector > 1) {
      state.joltTimer -= dt;
      if (state.joltTimer <= 0) {
        triggerExternalJolt();
        if (state.sector >= 3) {
          setTimeout(() => {
            if (state.mode === 'playing') triggerExternalJolt();
          }, 420);
        }
        state.joltTimer = Math.max(3.6, 9.5 - state.sector * 0.7);
      }
    }
    if (state.joltInstability > 0) {
      state.joltInstability = Math.max(0, state.joltInstability - dt * 0.38);
    }

    const maxTilt = 0.42; // ~24 degrees
    const naturalPrecession = Math.sin(gyro.outerAngle) * 0.06;
    platforms.forEach((p, idx) => {
      const midOffset = (idx === 1 || idx === 2) ? gyro.precessionMid : 0;
      const wobble = state.joltInstability > 0
        ? Math.sin(state.elapsed * 22 + idx * 1.7) * 0.14 * state.joltInstability
        : 0;
      p.joltOffset = (p.joltOffset || 0) * Math.pow(0.2, dt);
      p.targetAngle = state.tiltInput * maxTilt * p.invert + gyro.precessionBias + naturalPrecession + midOffset + p.joltOffset + wobble;
      p.angle += (p.targetAngle - p.angle) * Math.min(1, dt * 12);
    });

    // Spawn orbs from central frost-valve gyroscope
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnOrb();
      spawnTimer = Math.max(0.75, 2.0 - state.sector * 0.14);
    }

    // Spawn brittle frost fractures (disabled in Level 1 beginner tutorial)
    if (state.sector > 1) {
      fractureTimer -= dt;
      if (fractureTimer <= 0) {
        spawnFracture();
        fractureTimer = Math.max(3.5, 7.5 - state.sector * 0.45);
      }
    }

    // Update fractures & collision detection (platforms + vulnerable areas)
    for (let i = fractures.length - 1; i >= 0; i--) {
      const f = fractures[i];
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      // 1. Fracture vs. Tilting Platforms
      for (const p of platforms) {
        if (Math.abs(f.x - p.x) < p.w * 0.5 + f.len * 0.35 &&
            Math.abs(f.y - p.y) < p.h * 0.5 + 12) {
          f.hp = 0;
          p.joltOffset = (p.joltOffset || 0) + (Math.random() - 0.5) * 0.35;
          playTone(320, 0.12, 'triangle', 0.06, 180);
          spawnParticles(f.x, f.y, '#a8f9ff', 10, 150);
          break;
        }
      }

      // 2. Fracture vs. Vulnerable Area: Central Frost-Valve Gyroscope
      if (f.hp > 0 && Math.hypot(f.x - gyro.x, f.y - gyro.y) < gyro.radius + f.len * 0.35) {
        f.hp = 0;
        damageVault(8);
        spawnParticles(f.x, f.y, '#ff2a5f', 12, 170);
      }

      // 3. Fracture vs. Vulnerable Areas: Output Chutes
      if (f.hp > 0) {
        for (const key of ['left', 'right']) {
          const c = chutes[key];
          if (f.x + f.len * 0.3 > c.x && f.x - f.len * 0.3 < c.x + c.w &&
              f.y + 10 > c.y && f.y - 10 < c.y + c.h) {
            f.hp = 0;
            c.throughput = Math.max(0, c.throughput - 0.15);
            damageVault(6);
            spawnParticles(f.x, f.y, '#ff2a5f', 12, 160);
            break;
          }
        }
      }

      if (f.x < -f.len - 40 || f.x > width + f.len + 40 || f.hp <= 0) {
        fractures.splice(i, 1);
      }
    }

    // Pulses (convert thermal slag into cryo-orbs & shatter fractures!)
    for (let i = pulses.length - 1; i >= 0; i--) {
      const pu = pulses[i];
      pu.r += 480 * dt;
      pu.alpha = 1 - pu.r / pu.maxR;
      for (const o of orbs) {
        if (o.type === 'slag' && Math.hypot(o.x - pu.x, o.y - pu.y) < pu.r + o.r) {
          o.type = 'cryo';
          spawnParticles(o.x, o.y, '#00f0ff', 10, 120);
        }
      }
      for (let j = fractures.length - 1; j >= 0; j--) {
        const f = fractures[j];
        if (Math.hypot(f.x - pu.x, f.y - pu.y) < pu.r + f.len * 0.4) {
          f.hp = 0;
          addScore(75);
          spawnParticles(f.x, f.y, '#a8f9ff', 14, 170);
        }
      }
      if (pu.r >= pu.maxR) pulses.splice(i, 1);
    }

    // Chute glow & throughput decay
    chutes.left.glow = Math.max(0, chutes.left.glow - dt * 2.5);
    chutes.right.glow = Math.max(0, chutes.right.glow - dt * 2.5);
    chutes.left.throughput = Math.max(0, chutes.left.throughput - dt * 0.18);
    chutes.right.throughput = Math.max(0, chutes.right.throughput - dt * 0.18);

    // Orbs physics & platform collisions
    const gravity = 460;
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      o.vy += gravity * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;

      // Side walls
      if (o.x < o.r + 12) { o.x = o.r + 12; o.vx = Math.abs(o.vx) * 0.75; }
      if (o.x > width - o.r - 12) { o.x = width - o.r - 12; o.vx = -Math.abs(o.vx) * 0.75; }

      // Tilting platform collisions
      for (const p of platforms) {
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const cos = Math.cos(-p.angle);
        const sin = Math.sin(-p.angle);
        const localX = dx * cos - dy * sin;
        const localY = dx * sin + dy * cos;

        const halfW = p.w / 2;
        const halfH = p.h / 2;

        if (localX > -halfW - o.r && localX < halfW + o.r &&
            localY > -halfH - o.r && localY < halfH + o.r) {
          // Rotate velocity into platform space
          const lvx = o.vx * cos - o.vy * sin;
          let lvy = o.vx * sin + o.vy * cos;

          if (lvy > 0) {
            // Push out above platform
            const clampedY = -halfH - o.r;
            const wCos = Math.cos(p.angle);
            const wSin = Math.sin(p.angle);
            o.x = p.x + localX * wCos - clampedY * wSin;
            o.y = p.y + localX * wSin + clampedY * wCos;

            lvy = -lvy * 0.42;
            const newVx = lvx * wCos - lvy * wSin + Math.sin(p.angle) * 180;
            const newVy = lvx * wSin + lvy * wCos;
            o.vx = newVx;
            o.vy = newVy;
          }
        }
      }

      // Check Output Chutes
      let handled = false;
      for (const key of ['left', 'right']) {
        const c = chutes[key];
        if (o.x > c.x && o.x < c.x + c.w && o.y + o.r > c.y && o.y < c.y + c.h) {
          handled = true;
          if (o.type === c.type) {
            state.routedCount++;
            state.sectorRouted++;
            c.count++;
            c.throughput = Math.min(1, c.throughput + 0.32);
            if (c.type === 'cryo') {
              // Left Chute: restores Cryo-Integrity & Stasis Energy
              state.integrity = Math.min(100, state.integrity + 4);
              state.energy = Math.min(100, state.energy + 15);
              addScore(100);
              spawnFloatingText(o.x, o.y - 10, `+${100 * state.combo}`, '#00f0ff');
            } else {
              // Right Chute: vents heat, stabilizes platform jolts, & awards supply bonus
              state.joltInstability = Math.max(0, state.joltInstability - 0.35);
              addScore(150);
              spawnFloatingText(o.x, o.y - 10, `+${150 * state.combo} STABILIZED`, '#ff9d00');
            }
            c.glow = 1;
            playTone(o.type === 'cryo' ? 720 : 480, 0.14, 'sine', 0.08, 960);
            spawnParticles(o.x, o.y, c.color, 14, 160);
          } else {
            damageVault(18);
            spawnParticles(o.x, o.y, '#ff2a5f', 16, 180);
          }
          break;
        }
      }

      if (handled) {
        orbs.splice(i, 1);
        continue;
      }

      // Missed all chutes (fell to bottom)
      if (o.y > height + 20) {
        orbs.splice(i, 1);
        damageVault(12);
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

    // Floating Texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 36 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    updateHUD();
  }

  function drawVaultBackground() {
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.3, 40, width * 0.5, height * 0.5, Math.max(width, height) * 0.8);
    grad.addColorStop(0, '#071d38');
    grad.addColorStop(0.55, '#030d1e');
    grad.addColorStop(1, '#02060f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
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

    for (const m of bgMist) {
      ctx.fillStyle = `rgba(160, 245, 255, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, width - 16, height - 16);

    // Vault Bulkhead Corner Brackets
    const b = 28;
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.6)';
    ctx.lineWidth = 3;
    const corners = [
      [14, 14, 1, 1],
      [width - 14, 14, -1, 1],
      [14, height - 14, 1, -1],
      [width - 14, height - 14, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * b, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * b);
      ctx.stroke();
    }
  }

  function drawCentralGyroscope() {
    ctx.save();
    ctx.translate(gyro.x, gyro.y);

    // 1. Outer Gimbal Ring
    const outerSel = gyro.selectedRing === 'outer';
    ctx.save();
    ctx.rotate(gyro.outerAngle);
    ctx.strokeStyle = outerSel ? '#ffffff' : '#00f0ff';
    ctx.lineWidth = outerSel ? 6 : 4;
    ctx.shadowColor = outerSel ? '#ffffff' : '#00f0ff';
    ctx.shadowBlur = outerSel ? 24 : 18;
    ctx.beginPath();
    ctx.arc(0, 0, gyro.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Outer gimbal bearings & struts
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (gyro.radius * 0.78), Math.sin(a) * (gyro.radius * 0.78));
      ctx.lineTo(Math.cos(a) * gyro.radius, Math.sin(a) * gyro.radius);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Middle Gimbal Ring (counter-rotating, plasma violet)
    const midSel = gyro.selectedRing === 'middle';
    ctx.save();
    ctx.rotate(gyro.middleAngle);
    ctx.strokeStyle = midSel ? '#ffffff' : '#a855f7';
    ctx.lineWidth = midSel ? 5 : 3;
    ctx.shadowColor = midSel ? '#ffffff' : '#a855f7';
    ctx.shadowBlur = midSel ? 22 : 14;
    ctx.beginPath();
    ctx.arc(0, 0, gyro.radius * 0.74, 0.2, Math.PI * 1.85);
    ctx.stroke();

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.fillStyle = midSel ? '#ffffff' : '#7afcff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (gyro.radius * 0.74), Math.sin(a) * (gyro.radius * 0.74), 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Inner Gimbal Ring (fast independent spin, cryo-mint)
    const innerSel = gyro.selectedRing === 'inner';
    ctx.save();
    ctx.rotate(gyro.innerAngle);
    ctx.strokeStyle = innerSel ? '#ffffff' : '#38f9d7';
    ctx.lineWidth = innerSel ? 4.5 : 2.5;
    ctx.shadowColor = innerSel ? '#ffffff' : '#38f9d7';
    ctx.shadowBlur = innerSel ? 20 : 12;
    ctx.beginPath();
    ctx.arc(0, 0, gyro.radius * 0.46, 0, Math.PI * 1.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, gyro.radius * 0.46, Math.PI * 1.6, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();

    // Central Frost-Valve Core
    ctx.fillStyle = '#e0faff';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.shadowBlur = 0;
    ctx.fillStyle = gyro.selectedRing ? '#ffffff' : 'rgba(214, 251, 255, 0.65)';
    ctx.font = '11px "Share Tech Mono", monospace';
    ctx.textAlign = 'center';
    const label = gyro.selectedRing
      ? `FROST-VALVE [${gyro.selectedRing.toUpperCase()} RING SELECTED]`
      : 'FROST-VALVE GYROSCOPR';
    ctx.fillText(label, 0, -gyro.radius - 12);

    // Ring Alignment Indicators (top reference notch + 3 ring alignment dots)
    const norm = (a) => Math.abs(((a % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    const alignOuter = Math.max(0, 1 - norm(gyro.outerAngle) / Math.PI);
    const alignMid = Math.max(0, 1 - norm(gyro.middleAngle) / Math.PI);
    const alignInner = Math.max(0, 1 - norm(gyro.innerAngle) / Math.PI);
    const avgAlign = Math.round(((alignOuter + alignMid + alignInner) / 3) * 100);

    ctx.fillStyle = avgAlign > 75 ? '#00f0ff' : 'rgba(214, 251, 255, 0.7)';
    ctx.font = '10px "Share Tech Mono", monospace';
    ctx.fillText(`RING ALIGNMENT: ${avgAlign}%`, 0, gyro.radius + 18);

    ctx.restore();
  }

  function drawPlatforms() {
    for (const p of platforms) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);

      const unstable = state.joltInstability > 0.15;
      ctx.fillStyle = unstable ? 'rgba(48, 22, 18, 0.9)' : 'rgba(8, 30, 58, 0.9)';
      ctx.strokeStyle = unstable ? '#ff9d00' : '#00f0ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = unstable ? '#ff9d00' : '#00f0ff';
      ctx.shadowBlur = unstable ? 14 : 10;

      ctx.beginPath();
      ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 5);
      ctx.fill();
      ctx.stroke();

      // Center pivot hinge
      ctx.fillStyle = '#e0faff';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawChutes() {
    for (const key of ['left', 'right']) {
      const c = chutes[key];
      ctx.save();
      ctx.fillStyle = c.type === 'cryo'
        ? `rgba(0, 240, 255, ${0.12 + c.glow * 0.25})`
        : `rgba(255, 157, 0, ${0.12 + c.glow * 0.25})`;
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 12 + c.glow * 14;

      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, c.h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = c.color;
      ctx.font = 'bold 12px "Orbitron", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.label, c.x + c.w / 2, c.y + 24);

      // Separate throughput indicator bar & count
      const barW = c.w - 24;
      const barX = c.x + 12;
      const barY = c.y + c.h - 20;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(barX, barY, barW, 7);
      ctx.fillStyle = c.color;
      ctx.fillRect(barX, barY, barW * c.throughput, 7);

      ctx.font = '10px "Share Tech Mono", monospace';
      ctx.fillStyle = 'rgba(214, 251, 255, 0.85)';
      ctx.fillText(`THROUGHPUT: ${c.count} (${Math.round(c.throughput * 100)}%)`, c.x + c.w / 2, barY - 5);
      ctx.restore();
    }
  }

  function drawTelemetryMeters() {
    const cx = width * 0.5;
    const baseY = height - 62;
    const meterW = Math.min(200, width * 0.24);

    // 1. Live Stability Meter
    const stability = Math.max(0, Math.round((1 - state.joltInstability) * 100));
    const stabColor = stability > 65 ? '#00f0ff' : stability > 35 ? '#ff9d00' : '#ff2a5f';
    ctx.save();
    ctx.fillStyle = 'rgba(6, 20, 40, 0.8)';
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - meterW / 2, baseY - 22, meterW, 48, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = stabColor;
    ctx.font = '10px "Share Tech Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`STABILITY: ${stability}%`, cx, baseY - 7);

    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(cx - meterW / 2 + 10, baseY - 2, meterW - 20, 6);
    ctx.fillStyle = stabColor;
    ctx.fillRect(cx - meterW / 2 + 10, baseY - 2, (meterW - 20) * (stability / 100), 6);

    // 2. Supply Balance Display
    const diff = chutes.right.throughput - chutes.left.throughput; // -1 (left heavy) to +1 (right heavy)
    const balanced = Math.abs(diff) < 0.3;
    const overdrive = balanced && stability >= 80;
    ctx.fillStyle = overdrive ? '#00f0ff' : balanced ? '#7afcff' : '#ff9d00';
    ctx.fillText(overdrive ? 'CRYO-OVERDRIVE ACTIVE' : balanced ? 'SUPPLY: BALANCED' : 'SUPPLY: IMBALANCED', cx, baseY + 18);

    // 3. Level Objective & Timer
    ctx.fillStyle = 'rgba(214, 251, 255, 0.85)';
    ctx.font = '11px "Share Tech Mono", monospace';
    ctx.fillText(
      `LEVEL ${state.sector} OBJ: ${state.sectorRouted}/${state.sectorObjective}  |  TIME: ${Math.max(0, Math.ceil(state.sectorTimeLeft))}s`,
      cx,
      58
    );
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
    drawCentralGyroscope();
    drawPlatforms();
    drawChutes();
    drawTelemetryMeters();

    // Brittle Frost Fractures
    for (const f of fractures) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      ctx.strokeStyle = 'rgba(180, 248, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#7afcff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      const segs = 5;
      for (let s = 0; s <= segs; s++) {
        const px = -f.len / 2 + (f.len * s) / segs;
        const py = (s % 2 === 0 ? -1 : 1) * (s === 0 || s === segs ? 0 : 7);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Pulses
    for (const pu of pulses) {
      ctx.save();
      ctx.strokeStyle = `rgba(0, 240, 255, ${pu.alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pu.x, pu.y, pu.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Orbs
    for (const o of orbs) {
      const isCryo = o.type === 'cryo';
      const color = isCryo ? '#00f0ff' : '#ff9d00';
      ctx.save();
      ctx.fillStyle = isCryo ? 'rgba(0, 240, 255, 0.3)' : 'rgba(255, 157, 0, 0.3)';
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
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

    // Floating Texts
    for (const ft of floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 12px "Orbitron", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // Level 1 Beginner Tutorial Banner
    if (state.sector === 1 && state.mode === 'playing') {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 240, 255, 0.85)';
      ctx.font = '12px "Share Tech Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('LEVEL 1 TUTORIAL: Click a ring + Q/E to align  |  A/D or Mouse to tilt platforms', width * 0.5, 86);
      ctx.restore();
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

  function syncRingButtons() {
    ringBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ring === gyro.selectedRing);
    });
  }

  ringBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.mode !== 'playing') return;
      ensureAudio();
      const ring = btn.dataset.ring;
      gyro.selectedRing = gyro.selectedRing === ring ? null : ring;
      syncRingButtons();
      playTone(ring === 'inner' ? 880 : ring === 'middle' ? 660 : 520, 0.1, 'sine', 0.07);
    });
  });

  const bindHold = (btn, keyName) => {
    btn.addEventListener('mousedown', () => { keys[keyName] = true; });
    btn.addEventListener('mouseup', () => { keys[keyName] = false; });
    btn.addEventListener('mouseleave', () => { keys[keyName] = false; });
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); keys[keyName] = true; }, { passive: false });
    btn.addEventListener('touchend', () => { keys[keyName] = false; });
  };
  bindHold(rotCCWBtn, 'q');
  bindHold(rotCWBtn, 'e');

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);
  restartFromPauseBtn.addEventListener('click', startGame);
  resumeBtn.addEventListener('click', togglePause);
  pauseBtn.addEventListener('click', togglePause);
  muteBtn.addEventListener('click', toggleMute);
})();
