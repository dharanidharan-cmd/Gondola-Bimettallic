(function (global) {
  'use strict';

  const MIN_TEMP = -30;
  const MAX_TEMP = 80;
  const NEUTRAL_TEMP = 10;
  const DEG_PER_C = 0.55;

  /**
   * Core physics & strategy simulation for Gondola Bimetallic.
   * Supports 1 or 2 independent cable lanes, thermal strips, circuit latches,
   * interactive switches with cooldowns, 45° mirror panels, and crosswind alignment.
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
        progress: 0.12 + idx * 0.06,
        velocity: 0,
        swayAngle: 0,
        swayVel: 0,
        latchPos: cfg.latchPos
      }));

      // Create one circuit latch per lane (or per pylon if 1 lane with multiple pylons)
      const latches =
        lanes.length > 1
          ? lanes.map((ln, idx) => ({
              id: idx,
              laneIndex: idx,
              pos: ln.latchPos,
              yShift: ln.yShift,
              activated: false,
              cooldown: 0,
              boostTimer: 0,
              spinBoost: 0,
              feedback: null,
              feedbackTimer: 0
            }))
          : level.pylons.map((pos, idx) => ({
              id: idx,
              laneIndex: 0,
              pos,
              yShift: lanes[0].yShift,
              activated: false,
              cooldown: 0,
              boostTimer: 0,
              spinBoost: 0,
              feedback: null,
              feedbackTimer: 0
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
        returnProgress: 0.88,
        returnSwayAngle: 0,
        cableVibration: 0,
        windDirection: 1,
        activeWind: 0.05,
        mechanismAligned: true,
        mirror: {
          angle: 0,
          targetAngle: 0,
          rotating: false,
          heatEffectLane1: 0,
          heatEffectLane2: 0
        },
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
        sparks: [],
        outcome: null
      };

      // Initialize initial latch status for each lane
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
      s.switches.heatCooldown = 0.42;
      s.switches.heatFlash = 0.35;
      this.sound.playSwitch('heat');
      return true;
    }

    triggerCoolSwitch() {
      const s = this.state;
      if (!s || s.outcome || s.switches.coolCooldown > 0) return false;
      const lane = this.getActiveLane();
      lane.temperature = Math.max(MIN_TEMP, lane.temperature - 4.5 * s.heatPower);
      s.switches.coolCooldown = 0.42;
      s.switches.coolFlash = 0.35;
      this.sound.playSwitch('cool');
      return true;
    }

    toggleMirror() {
      const s = this.state;
      if (!s || s.outcome || s.mirror.rotating || s.switches.mirrorCooldown > 0) {
        return false;
      }
      s.mirror.targetAngle = (s.mirror.targetAngle + 45) % 360;
      s.mirror.rotating = true;
      s.switches.mirrorCooldown = 0.55;
      s.switches.mirrorFlash = 0.35;
      this.sound.playSwitch('mirror');
      return true;
    }

    activateLatch(latchIndex = -1) {
      const s = this.state;
      if (!s || s.outcome) return false;

      let targetIdx = latchIndex;
      if (targetIdx < 0) {
        // Prefer unactivated latch on active lane
        targetIdx = s.latches.findIndex((l) => !l.activated && l.laneIndex === s.activeLaneIndex);
        if (targetIdx < 0) {
          targetIdx = s.latches.findIndex((l) => !l.activated);
        }
      }

      const latch = s.latches[targetIdx];
      if (!latch || latch.activated || latch.cooldown > 0) {
        return false;
      }

      const lane = s.lanes[latch.laneIndex];
      const inRange = Math.abs(lane.progress - latch.pos) <= 0.22;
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

        this.spawnSparks(latch.pos, latch.yShift, '#34d399', 14);
        this.sound.playLatchSnap(true);

        // Complete level immediately when all required latches are activated
        if (s.level.completeOnAllLatches && s.latches.every((l) => l.activated)) {
          s.outcome = 'WIN';
          this.sound.playWin();
        }
        return true;
      } else {
        latch.cooldown = 1.1;
        latch.feedback = 'FAIL';
        latch.feedbackTimer = 1.1;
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

      // Update switch cooldowns & flashes
      ['heatCooldown', 'coolCooldown', 'mirrorCooldown', 'heatFlash', 'coolFlash', 'mirrorFlash'].forEach((k) => {
        if (s.switches[k] > 0) s.switches[k] = Math.max(0, s.switches[k] - dt);
      });

      // 1. Crosswind gusts (minimal in Level 1, stronger in Level 2+)
      const mult = s.level.windMultiplier !== undefined ? s.level.windMultiplier : 1;
      const gustWave = Math.sin(s.elapsed * 0.9);
      s.windDirection = gustWave >= 0 ? 1 : -1;
      let windZoneBonus = 0;
      for (const z of s.level.zones) {
        if (z.type === 'wind') windZoneBonus += z.intensity * 0.5;
      }
      s.activeWind = (0.12 + Math.abs(gustWave) * 0.45 + windZoneBonus) * mult;

      // 2. Mirror smooth 45-deg rotation & thermal effect on lanes
      const m = s.mirror;
      let angleDelta = m.targetAngle - (m.angle % 360);
      if (angleDelta > 180) angleDelta -= 360;
      if (angleDelta < -180) angleDelta += 360;

      if (Math.abs(angleDelta) > 0.4) {
        const step = Math.sign(angleDelta) * Math.min(Math.abs(angleDelta), 180 * dt);
        m.angle = (m.angle + step + 360) % 360;
        m.rotating = true;
      } else {
        m.angle = m.targetAngle;
        m.rotating = false;
      }

      // Mirror angle directs solar heat or shade onto Upper (Lane 1) & Lower (Lane 2)
      m.heatEffectLane1 = m.targetAngle === 45 ? 10 : m.targetAngle === 90 ? 6 : m.targetAngle === 180 ? -5 : 0;
      m.heatEffectLane2 = m.targetAngle === 225 ? 10 : m.targetAngle === 90 ? 5 : m.targetAngle === 180 ? -6 : 0;

      // 3. Per-lane thermal, bending, drive & sway physics
      const activeLane = this.getActiveLane();
      let anyUnlatchedSlip = false;

      s.lanes.forEach((lane, idx) => {
        let zoneTempDelta = 0;
        for (const z of s.level.zones) {
          if (lane.progress >= z.start && lane.progress <= z.end) {
            if (z.type === 'cold') zoneTempDelta -= z.intensity;
            else if (z.type === 'heat') zoneTempDelta += z.intensity;
          }
        }

        const mirrorHeat = idx === 0 ? m.heatEffectLane1 : m.heatEffectLane2;
        const playerHeat = idx === s.activeLaneIndex ? s.thermalInput * (14 * s.heatPower) : 0;
        const ambientPull = (lane.ambientTemp - lane.temperature) * 0.16;

        lane.temperature += (ambientPull + zoneTempDelta + mirrorHeat + playerHeat) * dt;
        lane.temperature = Math.max(MIN_TEMP, Math.min(MAX_TEMP, lane.temperature));

        const targetPhysAngle = TramwaySimulation.tempToAngle(lane.temperature);
        lane.bendingAngle += (targetPhysAngle - lane.bendingAngle) * Math.min(1, 10 * dt);

        // Drive physics (active lane responds to player throttle; inactive lane coasts gently)
        const maxSpeed = 0.068;
        const drive = idx === s.activeLaneIndex ? s.driveInput : 0;
        if (s.braking && idx === s.activeLaneIndex) {
          lane.velocity *= Math.pow(0.02, dt);
        } else if (!lane.circuitClosed) {
          lane.velocity += -0.032 * dt;
          lane.velocity = Math.max(-0.04, Math.min(0.02, lane.velocity));
          anyUnlatchedSlip = true;
        } else {
          const targetVel = drive * maxSpeed;
          lane.velocity += (targetVel - lane.velocity) * Math.min(1, 3.8 * dt);
        }

        lane.progress += lane.velocity * dt;
        lane.progress = Math.max(0.04, Math.min(0.95, lane.progress));

        // Sway dynamics
        const windTorque = s.windDirection * s.activeWind * 0.32 * (s.braking && idx === s.activeLaneIndex ? 0.35 : 1.0);
        const accelTorque = -drive * 0.14;
        const spring = -lane.swayAngle * 13 - lane.swayVel * 3.1;
        lane.swayVel += (windTorque + accelTorque + spring) * dt;
        lane.swayAngle += lane.swayVel * dt;
      });

      this.evaluateLaneLatches(false);

      // 4. Shared cable, sheave, gear & stability updates
      s.cablePhase = (s.cablePhase + activeLane.velocity * 1.4 * dt + 0.012 * dt) % 1;
      if (s.cablePhase < 0) s.cablePhase += 1;

      const angleDiff = Math.abs(activeLane.bendingAngle - activeLane.targetAngle);
      const angleAlignment = Math.max(0.15, 1 - angleDiff / 30);
      const sheaveSpin = (activeLane.velocity * 48 + 0.65 * angleAlignment) * (activeLane.circuitClosed ? 1 : -0.4);
      s.wheelAngle += sheaveSpin * dt;
      s.gearAngle += sheaveSpin * 1.6 * dt;

      s.returnProgress = Math.max(0.04, Math.min(0.96, 1.0 - activeLane.progress));
      s.returnSwayAngle = Math.sin(s.elapsed * 2.2 + 1.4) * (0.04 + s.activeWind * 0.05);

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

      let stabilityDrain = 0;
      if (anyUnlatchedSlip && !s.braking) stabilityDrain += 4.5;
      if (s.activeWind > 0.7) stabilityDrain += (s.activeWind - 0.6) * 3.8;

      if (stabilityDrain === 0 && activeLane.latchStatus === 'LOCKED' && s.stability < 100) {
        s.stability = Math.min(100, s.stability + 2.0 * dt);
      } else {
        s.stability = Math.max(0, s.stability - stabilityDrain * dt);
      }

      s.mechanismAligned = Math.abs(activeLane.swayAngle) <= 0.095 && !s.mirror.rotating;

      const targetVib = (!activeLane.circuitClosed ? 2.6 : 0.35) + s.activeWind * 0.9;
      s.cableVibration += (targetVib - s.cableVibration) * Math.min(1, 6 * dt);

      // Loss conditions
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
