(function (global) {
  'use strict';

  const MIN_TEMP = -30;
  const MAX_TEMP = 80;
  const NEUTRAL_TEMP = 10;
  const DEG_PER_C = 0.55;

  /**
   * Core physics & strategy simulation for Gondola Bimetallic.
   * Supports 1 to 3 interconnected cable lanes, thermal strips, sequential circuit latches,
   * multiple 45° mirror panels, crosswind alignment, and synchronized particle effects.
   */
  class TramwaySimulation {
    constructor(soundEngine) {
      this.sound = soundEngine;
      this.state = null;
    }

    static tempToAngle(temp) {
      return (temp - NEUTRAL_TEMP) * DEG_PER_C;
    }

    loadLevel(level) {
      const lanes = level.lanes.map((cfg, idx) => ({
        id: cfg.id,
        name: cfg.name,
        yShift: cfg.yShift || 0,
        ambientTemp: cfg.ambientTemp,
        temperature: cfg.startTemp,
        targetTemp: cfg.targetTemp,
        tempTolerance: cfg.tempTolerance,
        targetAngle: TramwaySimulation.tempToAngle(cfg.targetTemp),
        angleTolerance: cfg.tempTolerance * DEG_PER_C,
        bendingAngle: TramwaySimulation.tempToAngle(cfg.startTemp),
        circuitClosed: false,
        latchStatus: 'UNLATCHED',
        progress: 0.14 + idx * 0.05,
        velocity: 0,
        swayAngle: 0,
        swayVel: 0,
        latchPos: cfg.latchPos
      }));

      const latches = lanes.map((ln, idx) => ({
        id: idx,
        laneIndex: idx,
        pos: ln.latchPos,
        yShift: ln.yShift,
        activated: false,
        cooldown: 0,
        boostTimer: 0,
        spinBoost: 0,
        feedback: null, // 'SUCCESS' | 'FAIL' | 'SEQ'
        feedbackTimer: 0
      }));

      const mirrorCount = level.mirrorCount || 1;
      const mirrors = Array.from({ length: mirrorCount }, (_, idx) => ({
        id: idx,
        angle: 0,
        targetAngle: 0,
        rotating: false,
        heatOutputs: [0, 0, 0]
      }));

      this.state = {
        level,
        minTemp: MIN_TEMP,
        maxTemp: MAX_TEMP,
        lanes,
        activeLaneIndex: 0,
        latches,
        stability: 100,
        timeRemaining: level.timeLimit,
        elapsed: 0,
        cablePhase: 0,
        wheelAngle: 0,
        gearAngle: 0,
        cableVibration: 0,
        windDirection: 1,
        activeWind: 0.05,
        mechanismAligned: true,
        mirrors,
        switches: {
          heatCooldown: 0,
          coolCooldown: 0,
          mirrorCooldown: 0,
          heatFlash: 0,
          coolFlash: 0,
          mirrorFlash: 0
        },
        driveInput: 0,
        thermalInput: 0,
        heatPower: 1,
        braking: false,
        powerups: {
          windShield: { charges: level.id === 1 ? 1 : 2, timer: 0 },
          stabilizer: { charges: level.id === 1 ? 1 : 2, timer: 0 },
          cryoCool: { charges: level.id === 1 ? 1 : 2 }
        },
        precisionBonus: 0,
        sparks: [],
        particles: [],
        outcome: null
      };

      this.evaluateLaneLatches(true);
      return this.state;
    }

    getActiveLane() {
      return this.state.lanes[this.state.activeLaneIndex] || this.state.lanes[0];
    }

    selectLane(index) {
      if (!this.state || index < 0 || index >= this.state.lanes.length) return;
      this.state.activeLaneIndex = index;
      this.sound.playClick();
    }

    cycleLane() {
      if (!this.state || this.state.lanes.length <= 1) return;
      this.state.activeLaneIndex = (this.state.activeLaneIndex + 1) % this.state.lanes.length;
      this.sound.playClick();
    }

    setControls({ driveInput, thermalInput, braking, heatPower }) {
      if (!this.state) return;
      this.state.driveInput = driveInput;
      this.state.thermalInput = thermalInput;
      this.state.braking = braking;
      if (typeof heatPower === 'number') {
        this.state.heatPower = heatPower;
      }
    }

    triggerHeatSwitch() {
      const s = this.state;
      if (!s || s.outcome || s.switches.heatCooldown > 0) return false;
      const lane = this.getActiveLane();
      lane.temperature = Math.min(MAX_TEMP, lane.temperature + 4.5 * s.heatPower);
      s.switches.heatCooldown = 0.40;
      s.switches.heatFlash = 0.35;
      this.spawnThermalParticles(lane, 'heat', 6);
      this.sound.playSwitch('heat');
      return true;
    }

    triggerCoolSwitch() {
      const s = this.state;
      if (!s || s.outcome || s.switches.coolCooldown > 0) return false;
      const lane = this.getActiveLane();
      lane.temperature = Math.max(MIN_TEMP, lane.temperature - 4.5 * s.heatPower);
      s.switches.coolCooldown = 0.40;
      s.switches.coolFlash = 0.35;
      this.spawnThermalParticles(lane, 'cool', 6);
      this.sound.playSwitch('cool');
      return true;
    }

    toggleMirror(mirrorIndex = 0) {
      const s = this.state;
      if (!s || s.outcome || s.switches.mirrorCooldown > 0) return false;
      const m = s.mirrors[mirrorIndex];
      if (!m || m.rotating) return false;

      m.targetAngle = (m.targetAngle + 45) % 360;
      m.rotating = true;
      s.switches.mirrorCooldown = 0.50;
      s.switches.mirrorFlash = 0.35;
      this.sound.playSwitch('mirror');
      return true;
    }

    /**
     * Power-up 1: Temporary Wind Shield (7s) — blocks crosswind sway & wind stability drain.
     */
    activateWindShield() {
      const s = this.state;
      if (!s || s.outcome) return false;
      const ws = s.powerups.windShield;
      if (ws.charges <= 0 || ws.timer > 0) return false;
      ws.charges -= 1;
      ws.timer = 7.0;
      s.lanes.forEach((ln) => {
        ln.swayVel *= 0.2;
      });
      this.sound.playLatchSnap(true);
      return true;
    }

    /**
     * Power-up 2: Thermal Stabilization (6s) — dampens thermal drift & pulls active strip toward target.
     */
    activateStabilizer() {
      const s = this.state;
      if (!s || s.outcome) return false;
      const st = s.powerups.stabilizer;
      if (st.charges <= 0 || st.timer > 0) return false;
      st.charges -= 1;
      st.timer = 6.0;
      this.sound.playSwitch('mirror');
      return true;
    }

    /**
     * Power-up 3: Emergency Cooling — instant -14°C cryo purge on active thermal strip.
     */
    activateCryoCool() {
      const s = this.state;
      if (!s || s.outcome) return false;
      const cc = s.powerups.cryoCool;
      if (cc.charges <= 0) return false;
      cc.charges -= 1;
      const lane = this.getActiveLane();
      lane.temperature = Math.max(MIN_TEMP, lane.temperature - 14);
      this.spawnThermalParticles(lane, 'cool', 14);
      this.sound.playSwitch('cool');
      return true;
    }

    activateLatch(latchIndex = -1) {
      const s = this.state;
      if (!s || s.outcome) return false;

      let targetIdx = latchIndex;
      if (targetIdx < 0) {
        targetIdx = s.latches.findIndex((l) => !l.activated && l.laneIndex === s.activeLaneIndex);
        if (targetIdx < 0) {
          targetIdx = s.latches.findIndex((l) => !l.activated);
        }
      }

      const latch = s.latches[targetIdx];
      if (!latch || latch.activated || latch.cooldown > 0) {
        return false;
      }

      // Enforce sequential activation when required (e.g. Level 3: 1 -> 2 -> 3)
      if (s.level.requireSequence) {
        const nextRequired = s.latches.findIndex((l) => !l.activated);
        if (targetIdx !== nextRequired) {
          latch.cooldown = 1.0;
          latch.feedback = 'SEQ';
          latch.feedbackTimer = 1.4;
          s.stability = Math.max(0, s.stability - 4);
          this.spawnSparks(latch.pos, latch.yShift, '#fbbf24', 8);
          this.sound.playLatchSnap(false);
          return false;
        }
      }

      const lane = s.lanes[latch.laneIndex];
      const inRange = Math.abs(lane.progress - latch.pos) <= 0.24;
      const thermalValid = lane.latchStatus === 'LOCKED';
      const swayValid = s.mechanismAligned && Math.abs(lane.swayAngle) <= 0.095;

      if (inRange && thermalValid && swayValid) {
        latch.activated = true;
        latch.boostTimer = 1.8;
        latch.spinBoost = 14;
        latch.feedback = 'SUCCESS';
        latch.feedbackTimer = 1.6;
        s.stability = Math.min(100, s.stability + 10);
        s.cableVibration = Math.max(0.2, s.cableVibration * 0.3);

        // Precision adjustment bonus based on temperature & sway accuracy
        const tempAccuracy = Math.max(0, 1 - Math.abs(lane.temperature - lane.targetTemp) / lane.tempTolerance);
        const swayAccuracy = Math.max(0, 1 - Math.abs(lane.swayAngle) / 0.095);
        s.precisionBonus += Math.round(120 + tempAccuracy * 180 + swayAccuracy * 100);

        this.spawnSparks(latch.pos, latch.yShift, '#34d399', 16);
        this.sound.playLatchSnap(true);

        if (s.level.completeOnAllLatches && s.latches.every((l) => l.activated)) {
          s.outcome = 'WIN';
          this.sound.playWin();
        }
        return true;
      } else {
        latch.cooldown = 1.0;
        latch.feedback = 'FAIL';
        latch.feedbackTimer = 1.2;
        s.stability = Math.max(0, s.stability - 6);
        s.cableVibration += 1.6;

        this.spawnSparks(latch.pos, latch.yShift, '#ef4444', 8);
        this.sound.playLatchSnap(false);
        return false;
      }
    }

    spawnSparks(tPos, yShift, color, count) {
      const s = this.state;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        s.sparks.push({
          tPos,
          yShift,
          color,
          vx: Math.cos(angle) * (24 + Math.random() * 32),
          vy: Math.sin(angle) * (24 + Math.random() * 32),
          xOff: 0,
          yOff: 4,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7
        });
      }
    }

    spawnThermalParticles(lane, kind, count) {
      const s = this.state;
      for (let i = 0; i < count; i++) {
        s.particles.push({
          tPos: lane.progress,
          yShift: lane.yShift,
          kind,
          vx: (Math.random() - 0.5) * 26,
          vy: kind === 'heat' ? -(18 + Math.random() * 22) : 10 + Math.random() * 18,
          xOff: (Math.random() - 0.5) * 18,
          yOff: 12,
          r: 2 + Math.random() * 2.5,
          life: 0.55 + Math.random() * 0.3,
          maxLife: 0.85
        });
      }
    }

    evaluateLaneLatches(silent = false) {
      const s = this.state;
      s.lanes.forEach((lane, idx) => {
        const tempDiff = Math.abs(lane.temperature - lane.targetTemp);
        const angleDiff = Math.abs(lane.bendingAngle - lane.targetAngle);
        const inLock = tempDiff <= lane.tempTolerance && angleDiff <= lane.angleTolerance;
        const inStrain = tempDiff <= lane.tempTolerance * 1.45 && angleDiff <= lane.angleTolerance * 1.45;

        const prev = lane.latchStatus;
        if (inLock) {
          lane.latchStatus = 'LOCKED';
          lane.circuitClosed = true;
        } else if (inStrain) {
          lane.latchStatus = 'STRAINED';
          lane.circuitClosed = true;
        } else {
          lane.latchStatus = 'UNLATCHED';
          lane.circuitClosed = false;
        }

        if (!silent && idx === s.activeLaneIndex && prev !== lane.latchStatus) {
          if (lane.latchStatus === 'UNLATCHED') this.sound.playLatchSnap(false);
          else if (prev === 'UNLATCHED') this.sound.playLatchSnap(true);
        }
      });
    }

    update(dt) {
      const s = this.state;
      if (!s || s.outcome) return;

      s.elapsed += dt;
      s.timeRemaining = Math.max(0, s.timeRemaining - dt);

      ['heatCooldown', 'coolCooldown', 'mirrorCooldown', 'heatFlash', 'coolFlash', 'mirrorFlash'].forEach((k) => {
        if (s.switches[k] > 0) s.switches[k] = Math.max(0, s.switches[k] - dt);
      });

      if (s.powerups.windShield.timer > 0) {
        s.powerups.windShield.timer = Math.max(0, s.powerups.windShield.timer - dt);
      }
      if (s.powerups.stabilizer.timer > 0) {
        s.powerups.stabilizer.timer = Math.max(0, s.powerups.stabilizer.timer - dt);
      }

      // 1. Crosswind gusts (suppressed while Wind Shield is active)
      const mult = s.level.windMultiplier !== undefined ? s.level.windMultiplier : 1;
      const gustWave = Math.sin(s.elapsed * 0.92);
      s.windDirection = gustWave >= 0 ? 1 : -1;
      let windZoneBonus = 0;
      for (const z of s.level.zones) {
        if (z.type === 'wind') windZoneBonus += z.intensity * 0.45;
      }
      const rawWind = (0.12 + Math.abs(gustWave) * 0.45 + windZoneBonus) * mult;
      s.activeWind = s.powerups.windShield.timer > 0 ? rawWind * 0.12 : rawWind;

      // 2. Smooth 45-deg mirror rotations & solar-thermal coupling
      let anyMirrorRotating = false;
      const laneMirrorHeat = [0, 0, 0];

      s.mirrors.forEach((m, idx) => {
        let angleDelta = m.targetAngle - (m.angle % 360);
        if (angleDelta > 180) angleDelta -= 360;
        if (angleDelta < -180) angleDelta += 360;

        if (Math.abs(angleDelta) > 0.4) {
          const step = Math.sign(angleDelta) * Math.min(Math.abs(angleDelta), 180 * dt);
          m.angle = (m.angle + step + 360) % 360;
          m.rotating = true;
          anyMirrorRotating = true;
        } else {
          m.angle = m.targetAngle;
          m.rotating = false;
        }

        if (idx === 0) {
          m.heatOutputs = [
            m.targetAngle === 45 ? 10 : m.targetAngle === 90 ? 6 : m.targetAngle === 180 ? -5 : 0,
            m.targetAngle === 225 ? 9 : m.targetAngle === 90 ? 5 : m.targetAngle === 180 ? -5 : 0,
            0
          ];
        } else {
          m.heatOutputs = [
            0,
            m.targetAngle === 45 ? 9 : m.targetAngle === 180 ? -5 : 0,
            m.targetAngle === 135 ? -6 : m.targetAngle === 225 ? 9 : m.targetAngle === 180 ? -6 : 0
          ];
        }

        for (let li = 0; li < 3; li++) {
          laneMirrorHeat[li] += m.heatOutputs[li] || 0;
        }
      });

      // 3. Per-lane thermal, bending, drive & sway physics
      const activeLane = this.getActiveLane();
      let anyUnlatchedSlip = false;

      if (s.thermalInput !== 0 && Math.random() < 12 * dt) {
        this.spawnThermalParticles(activeLane, s.thermalInput > 0 ? 'heat' : 'cool', 1);
      }

      s.lanes.forEach((lane, idx) => {
        const mirrorHeat = laneMirrorHeat[idx] || 0;
        const playerHeat = idx === s.activeLaneIndex ? s.thermalInput * (14 * s.heatPower) : 0;
        const ambientPull = (lane.ambientTemp - lane.temperature) * 0.16;
        const stabilizerActive = s.powerups.stabilizer.timer > 0;
        const driftScale = stabilizerActive ? 0.25 : 1.0;
        const stabPull = stabilizerActive && idx === s.activeLaneIndex ? (lane.targetTemp - lane.temperature) * 1.1 : 0;

        lane.temperature += ((ambientPull + mirrorHeat) * driftScale + playerHeat + stabPull) * dt;
        lane.temperature = Math.max(MIN_TEMP, Math.min(MAX_TEMP, lane.temperature));

        const targetPhysAngle = TramwaySimulation.tempToAngle(lane.temperature);
        lane.bendingAngle += (targetPhysAngle - lane.bendingAngle) * Math.min(1, 10 * dt);

        const maxSpeed = 0.068;
        const drive = idx === s.activeLaneIndex ? s.driveInput : 0;
        if (s.braking && idx === s.activeLaneIndex) {
          lane.velocity *= Math.pow(0.02, dt);
        } else if (!lane.circuitClosed) {
          lane.velocity += -0.028 * dt;
          lane.velocity = Math.max(-0.04, Math.min(0.02, lane.velocity));
          anyUnlatchedSlip = true;
        } else {
          const targetVel = drive * maxSpeed;
          lane.velocity += (targetVel - lane.velocity) * Math.min(1, 3.8 * dt);
        }

        lane.progress += lane.velocity * dt;
        lane.progress = Math.max(0.04, Math.min(0.95, lane.progress));

        const windTorque = s.windDirection * s.activeWind * 0.32 * (s.braking && idx === s.activeLaneIndex ? 0.35 : 1.0);
        const accelTorque = -drive * 0.14;
        const spring = -lane.swayAngle * 13 - lane.swayVel * 3.1;
        lane.swayVel += (windTorque + accelTorque + spring) * dt;
        lane.swayAngle += lane.swayVel * dt;
      });

      this.evaluateLaneLatches(false);

      // 4. Shared cable, sheave, gear & particles
      s.cablePhase = (s.cablePhase + activeLane.velocity * 1.4 * dt + 0.012 * dt) % 1;
      if (s.cablePhase < 0) s.cablePhase += 1;

      const angleDiff = Math.abs(activeLane.bendingAngle - activeLane.targetAngle);
      const angleAlignment = Math.max(0.15, 1 - angleDiff / 30);
      const sheaveSpin = (activeLane.velocity * 48 + 0.65 * angleAlignment) * (activeLane.circuitClosed ? 1 : -0.4);
      s.wheelAngle += sheaveSpin * dt;
      s.gearAngle += sheaveSpin * 1.6 * dt;

      s.latches.forEach((l) => {
        if (l.cooldown > 0) l.cooldown = Math.max(0, l.cooldown - dt);
        if (l.boostTimer > 0) l.boostTimer = Math.max(0, l.boostTimer - dt);
        if (l.feedbackTimer > 0) {
          l.feedbackTimer = Math.max(0, l.feedbackTimer - dt);
          if (l.feedbackTimer === 0) l.feedback = null;
        }
        l.spinBoost *= Math.pow(0.15, dt);
      });

      s.sparks = s.sparks.filter((sp) => {
        sp.xOff += sp.vx * dt;
        sp.yOff += sp.vy * dt;
        sp.vy += 65 * dt;
        sp.life -= dt;
        return sp.life > 0;
      });

      s.particles = s.particles.filter((p) => {
        p.xOff += p.vx * dt;
        p.yOff += p.vy * dt;
        p.life -= dt;
        return p.life > 0;
      });

      let stabilityDrain = 0;
      if (anyUnlatchedSlip && !s.braking) stabilityDrain += 4.2;
      if (s.activeWind > 0.72) stabilityDrain += (s.activeWind - 0.62) * 3.6;

      if (stabilityDrain === 0 && activeLane.latchStatus === 'LOCKED' && s.stability < 100) {
        s.stability = Math.min(100, s.stability + 2.0 * dt);
      } else {
        s.stability = Math.max(0, s.stability - stabilityDrain * dt);
      }

      s.mechanismAligned = Math.abs(activeLane.swayAngle) <= 0.095 && !anyMirrorRotating;

      const targetVib = (!activeLane.circuitClosed ? 2.5 : 0.35) + s.activeWind * 0.85;
      s.cableVibration += (targetVib - s.cableVibration) * Math.min(1, 6 * dt);

      if (s.stability <= 0) {
        s.stability = 0;
        s.outcome = 'FAIL_STABILITY';
        this.sound.playFail();
      } else if (s.timeRemaining <= 0) {
        s.timeRemaining = 0;
        s.outcome = 'FAIL_TIME';
        this.sound.playFail();
      }
    }
  }

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.TramwaySimulation = TramwaySimulation;
})(window);
