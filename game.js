(function (global) {
  'use strict';

  const { LEVELS, SoundEngine, TramwaySimulation, TramwayRenderer } = global.GondolaApp;

  const STORAGE_KEY = 'gondola_bimetallic_stars_v1';

  class GondolaGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.sound = new SoundEngine();
      this.sim = new TramwaySimulation(this.sound);
      this.renderer = new TramwayRenderer(this.canvas);

      this.mode = 'MENU'; // MENU | PLAYING | PAUSED | RESULT
      this.currentLevelIndex = 0;
      this.starsByLevel = this.loadProgress();
      this.keys = new Set();
      this.pointerControls = { rev: false, fwd: false, brake: false, cool: false, heat: false };

      this.cacheDom();
      this.bindEvents();
      this.buildLevelGrid();

      // Load level 1 in background so the main menu has a live animated alpine tramway!
      this.sim.loadLevel(LEVELS[0]);
      this.lastTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    cacheDom() {
      this.hud = document.getElementById('hud');
      this.controlDeck = document.getElementById('control-deck');
      this.mainMenu = document.getElementById('main-menu');
      this.instructionsScreen = document.getElementById('instructions-screen');
      this.levelScreen = document.getElementById('level-screen');
      this.resultScreen = document.getElementById('result-screen');

      this.hudLevel = document.getElementById('hud-level');
      this.hudTimer = document.getElementById('hud-timer');
      this.hudTempVal = document.getElementById('hud-temp-val');
      this.hudTempSafe = document.getElementById('hud-temp-safe');
      this.hudTempNeedle = document.getElementById('hud-temp-needle');
      this.hudLatchDot = document.getElementById('hud-latch-dot');
      this.hudLatchText = document.getElementById('hud-latch-text');
      this.hudRelays = document.getElementById('hud-relays');
      this.laneDeckGroup = document.getElementById('lane-deck-group');
      this.hudStabilityVal = document.getElementById('hud-stability-val');
      this.hudStabilityFill = document.getElementById('hud-stability-fill');
      this.hudProgressFill = document.getElementById('hud-progress-fill');

      this.levelGrid = document.getElementById('level-grid');
      this.btnMute = document.getElementById('btn-mute');
      this.btnPause = document.getElementById('btn-pause');

      this.resultBadge = document.getElementById('result-badge');
      this.resultTitle = document.getElementById('result-title');
      this.resultMessage = document.getElementById('result-message');
      this.resultStats = document.getElementById('result-stats');
      this.btnResultPrimary = document.getElementById('btn-result-primary');
      this.btnResultRetry = document.getElementById('btn-result-retry');
      this.btnResultMenu = document.getElementById('btn-result-menu');

      this.heatPower = 1;
      this.ctrlBtns = {
        rev: document.getElementById('ctrl-rev'),
        brake: document.getElementById('ctrl-brake'),
        fwd: document.getElementById('ctrl-fwd'),
        cool: document.getElementById('ctrl-cool'),
        heat: document.getElementById('ctrl-heat'),
        power: document.getElementById('ctrl-power'),
        latch: document.getElementById('ctrl-latch'),
        mirror: document.getElementById('ctrl-mirror'),
        lane: document.getElementById('ctrl-lane')
      };
    }

    bindEvents() {
      global.addEventListener('resize', () => this.renderer.resize());

      // Menu buttons
      document.getElementById('btn-play').addEventListener('click', () => {
        this.sound.playClick();
        this.startLevel(this.currentLevelIndex);
      });

      document.getElementById('btn-instructions').addEventListener('click', () => {
        this.sound.playClick();
        this.mainMenu.classList.add('hidden');
        this.instructionsScreen.classList.remove('hidden');
      });

      document.getElementById('btn-close-instructions').addEventListener('click', () => {
        this.sound.playClick();
        this.instructionsScreen.classList.add('hidden');
        this.mainMenu.classList.remove('hidden');
      });

      document.getElementById('btn-instructions-play').addEventListener('click', () => {
        this.sound.playClick();
        this.instructionsScreen.classList.add('hidden');
        this.startLevel(this.currentLevelIndex);
      });

      document.getElementById('btn-levels').addEventListener('click', () => {
        this.sound.playClick();
        this.buildLevelGrid();
        this.mainMenu.classList.add('hidden');
        this.levelScreen.classList.remove('hidden');
      });

      document.getElementById('btn-close-levels').addEventListener('click', () => {
        this.sound.playClick();
        this.levelScreen.classList.add('hidden');
        this.mainMenu.classList.remove('hidden');
      });

      // HUD buttons
      this.btnMute.addEventListener('click', () => {
        const muted = this.sound.toggleMute();
        this.btnMute.textContent = muted ? '🔇' : '🔊';
      });

      this.btnPause.addEventListener('click', () => this.togglePause());

      // Result / Pause modal buttons
      this.btnResultPrimary.addEventListener('click', () => {
        this.sound.playClick();
        if (this.mode === 'PAUSED') {
          this.togglePause();
        } else if (this.sim.state && this.sim.state.outcome === 'WIN') {
          const next = (this.currentLevelIndex + 1) % LEVELS.length;
          this.startLevel(next);
        } else {
          this.startLevel(this.currentLevelIndex);
        }
      });

      this.btnResultRetry.addEventListener('click', () => {
        this.sound.playClick();
        this.startLevel(this.currentLevelIndex);
      });

      this.btnResultMenu.addEventListener('click', () => {
        this.sound.playClick();
        this.returnToMenu();
      });

      // Keyboard input
      global.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && (this.mode === 'PLAYING' || this.mode === 'PAUSED')) {
          this.togglePause();
          return;
        }
        if (e.code === 'KeyQ' && this.mode === 'PLAYING') {
          this.toggleHeatPower();
          return;
        }
        if (e.code === 'KeyE' && !e.repeat && this.mode === 'PLAYING') {
          this.sim.activateLatch(-1);
          return;
        }
        if (e.code === 'KeyR' && !e.repeat && this.mode === 'PLAYING') {
          this.sim.toggleMirror();
          return;
        }
        if ((e.code === 'Tab' || e.code === 'Digit1' || e.code === 'Digit2') && !e.repeat && this.mode === 'PLAYING') {
          e.preventDefault();
          if (e.code === 'Digit1') this.sim.selectLane(0);
          else if (e.code === 'Digit2') this.sim.selectLane(1);
          else this.sim.cycleLane();
          return;
        }
        if ((e.code === 'KeyW' || e.code === 'ArrowUp') && !e.repeat && this.mode === 'PLAYING') {
          this.sim.triggerHeatSwitch();
        }
        if ((e.code === 'KeyS' || e.code === 'ArrowDown') && !e.repeat && this.mode === 'PLAYING') {
          this.sim.triggerCoolSwitch();
        }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
          if (this.mode === 'PLAYING') e.preventDefault();
        }
        this.keys.add(e.code);
      });

      global.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      // Canvas latch & mirror hover / click interaction
      this.canvas.addEventListener('pointermove', (e) => {
        if (this.mode !== 'PLAYING') {
          this.renderer.hoveredLatch = -1;
          this.renderer.hoveredMirror = false;
          this.canvas.style.cursor = 'default';
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const idx = this.renderer.hitTestLatch(px, py, this.sim.state);
        const onMirror = this.renderer.hitTestMirror(px, py);
        this.renderer.hoveredLatch = idx;
        this.renderer.hoveredMirror = onMirror;
        this.canvas.style.cursor = idx >= 0 || onMirror ? 'pointer' : 'default';
      });

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.mode !== 'PLAYING') return;
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const idx = this.renderer.hitTestLatch(px, py, this.sim.state);
        if (idx >= 0) {
          this.sim.activateLatch(idx);
          return;
        }
        if (this.renderer.hitTestMirror(px, py)) {
          this.sim.toggleMirror();
        }
      });

      this.ctrlBtns.power.addEventListener('click', () => this.toggleHeatPower());
      this.ctrlBtns.latch.addEventListener('click', () => {
        if (this.mode === 'PLAYING') this.sim.activateLatch(-1);
      });
      this.ctrlBtns.mirror.addEventListener('click', () => {
        if (this.mode === 'PLAYING') this.sim.toggleMirror();
      });
      this.ctrlBtns.lane.addEventListener('click', () => {
        if (this.mode === 'PLAYING') this.sim.cycleLane();
      });

      // Touch / Mouse control deck buttons
      ['rev', 'brake', 'fwd', 'cool', 'heat'].forEach((key) => {
        const btn = this.ctrlBtns[key];
        const setActive = (val) => {
          this.pointerControls[key] = val;
        };
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          setActive(true);
          if (key === 'heat' && this.mode === 'PLAYING') this.sim.triggerHeatSwitch();
          if (key === 'cool' && this.mode === 'PLAYING') this.sim.triggerCoolSwitch();
        });
        btn.addEventListener('pointerup', () => setActive(false));
        btn.addEventListener('pointerleave', () => setActive(false));
        btn.addEventListener('pointercancel', () => setActive(false));
      });
    }

    loadProgress() {
      try {
        return JSON.parse(global.localStorage.getItem(STORAGE_KEY) || '{}');
      } catch {
        return {};
      }
    }

    saveProgress(levelId, stars) {
      const prev = this.starsByLevel[levelId] || 0;
      if (stars > prev) {
        this.starsByLevel[levelId] = stars;
        try {
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.starsByLevel));
        } catch {
          // Ignore storage quota errors in restricted environments
        }
      }
    }

    buildLevelGrid() {
      this.levelGrid.innerHTML = '';
      LEVELS.forEach((lvl, idx) => {
        const stars = this.starsByLevel[lvl.id] || 0;
        const card = document.createElement('button');
        card.className = 'level-card-btn';
        card.innerHTML = `
          <div class="lvl-num">SECTOR ${lvl.id} · ${lvl.difficulty}</div>
          <div class="lvl-name">${lvl.name}</div>
          <div class="lvl-meta">${lvl.description}</div>
          <div class="lvl-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        `;
        card.addEventListener('click', () => {
          this.sound.playClick();
          this.levelScreen.classList.add('hidden');
          this.startLevel(idx);
        });
        this.levelGrid.appendChild(card);
      });
    }

    startLevel(index) {
      this.currentLevelIndex = index;
      const level = LEVELS[index];
      this.sim.loadLevel(level);
      this.keys.clear();
      Object.keys(this.pointerControls).forEach((k) => (this.pointerControls[k] = false));

      this.mode = 'PLAYING';
      this.mainMenu.classList.add('hidden');
      this.instructionsScreen.classList.add('hidden');
      this.levelScreen.classList.add('hidden');
      this.resultScreen.classList.add('hidden');
      this.hud.classList.remove('hidden');
      this.controlDeck.classList.remove('hidden');

      this.hudLevel.textContent = `LVL ${level.id} · ${level.name}`;
      this.laneDeckGroup.classList.toggle('hidden', level.lanes.length <= 1);
      this.syncHud();
    }

    returnToMenu() {
      this.mode = 'MENU';
      this.hud.classList.add('hidden');
      this.controlDeck.classList.add('hidden');
      this.resultScreen.classList.add('hidden');
      this.mainMenu.classList.remove('hidden');
      this.sim.loadLevel(LEVELS[this.currentLevelIndex]);
    }

    togglePause() {
      if (this.mode === 'PLAYING') {
        this.mode = 'PAUSED';
        this.resultBadge.textContent = 'SYSTEM PAUSED';
        this.resultTitle.textContent = 'TRAMWAY HALTED';
        this.resultMessage.textContent = 'Operations suspended. Resume when ready.';
        this.resultStats.innerHTML = '';
        this.btnResultPrimary.textContent = 'RESUME';
        this.btnResultRetry.classList.remove('hidden');
        this.resultScreen.classList.remove('hidden');
      } else if (this.mode === 'PAUSED') {
        this.mode = 'PLAYING';
        this.resultScreen.classList.add('hidden');
      }
    }

    toggleHeatPower() {
      this.sound.playClick();
      this.heatPower = this.heatPower === 1 ? 2 : 1;
      this.ctrlBtns.power.textContent = `${this.heatPower}x PWR`;
      this.ctrlBtns.power.classList.toggle('active', this.heatPower === 2);
    }

    readInputs() {
      const fwd = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.pointerControls.fwd;
      const rev = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.pointerControls.rev;
      const heat = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.pointerControls.heat;
      const cool = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.pointerControls.cool;
      const braking = this.keys.has('Space') || this.pointerControls.brake;

      this.ctrlBtns.fwd.classList.toggle('active', fwd);
      this.ctrlBtns.rev.classList.toggle('active', rev);
      this.ctrlBtns.heat.classList.toggle('active', heat);
      this.ctrlBtns.cool.classList.toggle('active', cool);
      this.ctrlBtns.brake.classList.toggle('active', braking);

      this.sim.setControls({
        driveInput: (fwd ? 1 : 0) - (rev ? 1 : 0),
        thermalInput: (heat ? 1 : 0) - (cool ? 1 : 0),
        braking,
        heatPower: this.heatPower
      });
    }

    syncHud() {
      const s = this.sim.state;
      if (!s) return;
      const lane = this.sim.getActiveLane();

      // Timer MM:SS
      const totalSec = Math.ceil(s.timeRemaining);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      this.hudTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      this.hudTimer.style.color = totalSec <= 15 ? '#f87171' : '#f1f5f9';

      // Active lane temperature & needle (-30°C..80°C mapped to 0%..100%)
      const span = s.maxTemp - s.minTemp;
      this.hudTempVal.textContent = `${lane.temperature.toFixed(1)}°C / ${lane.targetTemp}°C`;
      const tempPct = ((lane.temperature - s.minTemp) / span) * 100;
      this.hudTempNeedle.style.left = `${Math.max(2, Math.min(98, tempPct))}%`;

      const safeLeft = ((lane.targetTemp - lane.tempTolerance - s.minTemp) / span) * 100;
      const safeWidth = ((lane.tempTolerance * 2) / span) * 100;
      this.hudTempSafe.style.left = `${Math.max(0, safeLeft)}%`;
      this.hudTempSafe.style.width = `${Math.min(100, safeWidth)}%`;

      // Latch status + live bending angle + activated relay latches
      this.hudLatchText.textContent = `${lane.latchStatus} (${lane.bendingAngle >= 0 ? '+' : ''}${lane.bendingAngle.toFixed(1)}°)`;
      this.hudLatchDot.className = `status-dot ${lane.latchStatus.toLowerCase()}`;
      const activated = s.latches.filter((l) => l.activated).length;
      this.hudRelays.textContent = `RELAYS: ${activated} / ${s.latches.length}`;

      // Cable stability
      const stab = Math.round(s.stability);
      this.hudStabilityVal.textContent = `${stab}%`;
      this.hudStabilityFill.style.width = `${stab}%`;
      this.hudStabilityFill.style.background =
        stab > 50
          ? 'linear-gradient(90deg, #10b981, #38bdf8)'
          : stab > 25
          ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
          : 'linear-gradient(90deg, #ef4444, #f87171)';

      // Switch cooldowns, activation animations, mirror & lane UI
      this.ctrlBtns.heat.classList.toggle('cooldown', s.switches.heatCooldown > 0);
      this.ctrlBtns.cool.classList.toggle('cooldown', s.switches.coolCooldown > 0);
      this.ctrlBtns.mirror.classList.toggle('cooldown', s.switches.mirrorCooldown > 0);
      this.ctrlBtns.heat.classList.toggle('switch-flash', s.switches.heatFlash > 0);
      this.ctrlBtns.cool.classList.toggle('switch-flash', s.switches.coolFlash > 0);
      this.ctrlBtns.mirror.classList.toggle('switch-flash', s.switches.mirrorFlash > 0);

      if (s.mirror) {
        this.ctrlBtns.mirror.textContent = `🪞 ${s.mirror.targetAngle}°`;
        this.ctrlBtns.mirror.classList.toggle('active', s.mirror.heatEffectLane1 > 0 || s.mirror.heatEffectLane2 > 0);
      }

      if (s.lanes.length > 1) {
        this.ctrlBtns.lane.textContent = `LANE ${s.activeLaneIndex + 1}`;
      }

      // Route progress
      this.hudProgressFill.style.width = `${Math.round(lane.progress * 100)}%`;
    }

    showOutcome() {
      const s = this.sim.state;
      this.mode = 'RESULT';

      if (s.outcome === 'WIN') {
        const stars = s.stability >= 80 && s.timeRemaining >= 20 ? 3 : s.stability >= 50 ? 2 : 1;
        this.saveProgress(s.level.id, stars);

        this.resultBadge.textContent = `SECTOR ${s.level.id} CLEARED`;
        this.resultTitle.textContent = 'SUMMIT REACHED';
        this.resultMessage.textContent = `Gondola docked safely at ${s.level.name} (${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}).`;
        this.btnResultPrimary.textContent =
          this.currentLevelIndex < LEVELS.length - 1 ? 'NEXT SECTOR' : 'REPLAY FROM SECTOR 1';
      } else {
        this.resultBadge.textContent = 'EMERGENCY ALERT';
        this.resultTitle.textContent =
          s.outcome === 'FAIL_STABILITY' ? 'CABLE STABILITY LOST' : 'STORM TIMER EXPIRED';
        this.resultMessage.textContent =
          s.outcome === 'FAIL_STABILITY'
            ? 'Excessive cable shock or unlatched slipping damaged the tramway.'
            : 'The alpine blizzard closed the summit station before arrival.';
        this.btnResultPrimary.textContent = 'RETRY SECTOR';
      }

      this.resultStats.innerHTML = `
        <div class="stat-box">
          <div class="stat-lbl">STABILITY</div>
          <div class="stat-val">${Math.round(s.stability)}%</div>
        </div>
        <div class="stat-box">
          <div class="stat-lbl">TIME LEFT</div>
          <div class="stat-val">${Math.ceil(s.timeRemaining)}s</div>
        </div>
      `;

      this.resultScreen.classList.remove('hidden');
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (this.mode === 'PLAYING') {
        this.readInputs();
        this.sim.update(dt);
        this.syncHud();
        if (this.sim.state.outcome) {
          this.showOutcome();
        }
      } else if (this.mode === 'MENU') {
        // Gentle idle animation on the main menu background
        const s = this.sim.state;
        s.elapsed += dt;
        s.wheelAngle += 0.55 * dt;
        s.swayAngle = Math.sin(s.elapsed * 1.4) * 0.03;
      }

      this.renderer.render(this.sim.state, dt, this.mode === 'PLAYING');
      requestAnimationFrame((t) => this.loop(t));
    }
  }

  global.addEventListener('DOMContentLoaded', () => {
    global.gondolaGame = new GondolaGame();
  });
})(window);
