(function (global) {
  'use strict';

  const MIN_TEMP = -30;
  const MAX_TEMP = 80;
  const NEUTRAL_TEMP = 10;
  const DEG_PER_C = 0.55;

  /**
   * Core physics & strategy simulation for Gondola Bimetallic.
   * Models bimetallic strip bending angle, interactive relay circuit latches,
   * gear/connecting-rod sheave coupling, and timed crosswind sway alignment.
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
      const targetAngle = TramwaySimulation.tempToAngle(level.targetTemp);
      this.state = {
        level,
        minTemp: MIN_TEMP,
        maxTemp: MAX_TEMP,
        targetTemp: level.targetTemp,
        tempTolerance: level.tempTolerance,
        targetAngle,
        angleTolerance: level.tempTolerance * DEG_PER_C,
        progress: 0.02,
        returnProgress: 0.92,
        velocity: 0,
        cablePhase: 0,
        temperature: level.startTemp,
        bendingAngle: TramwaySimulation.tempToAngle(level.startTemp),
        circuitClosed: true,
        latchStatus: 'LOCKED', // LOCKED | STRAINED | UNLATCHED
        stability: 100,
        timeRemaining: level.timeLimit,
        elapsed: 0,
        wheelAngle: 0,
        gearAngle: 0,
        swayAngle: 0,
        swayVel: 0,
        returnSwayAngle: 0,
        cableVibration: 0,
        windDirection: 1, // +1 right, -1 left
        activeWind: 0.15, // 0..1.6
        mechanismAligned: true,
        mirror: {
          angle: 0, // Current animated angle in degrees
          targetAngle: 0, // Discrete 45-deg steps (0..315)
          rotating: false,
          heatEffect: 0
        },
        driveInput: 0,
        thermalInput: 0,
        heatPower: 1,
        braking: false,
        latches: level.pylons.map((pos, idx) => ({
          id: idx,
          pos,
          activated: false,
          cooldown: 0,
          boostTimer: 0,
          spinBoost: 0,
          feedback: null, // 'SUCCESS' | 'FAIL' | null
          feedbackTimer: 0
        })),
        sparks: [],
        outcome: null
      };
      return this.state;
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

    /**
     * Rotates the interactive mirror panel by exactly 45 degrees.
     * Prevents unintended repeated rotations while a rotation is already in progress.
     */
    toggleMirror() {
      const s = this.state;
      if (!s || s.outcome || s.mirror.rotating) {
        return false;
      }
      s.mirror.targetAngle = (s.mirror.targetAngle + 45) % 360;
      s.mirror.rotating = true;
      this.sound.playClick();
      return true;
    }

    /**
     * Attempts to activate a pylon's interactive circuit latch (or the nearest unactivated latch).
     * Requires: (1) not already activated, (2) exact temperature & bending angle threshold,
     * and (3) mechanism aligned (not swaying excessively from crosswind).
     */
    activateLatch(latchIndex = -1) {
      const s = this.state;
      if (!s || s.outcome) return false;

      let targetIdx = latchIndex;
      if (targetIdx < 0) {
        // Find nearest unactivated latch within proximity
        let bestDist = Infinity;
        s.latches.forEach((l, idx) => {
          if (!l.activated) {
            const d = Math.abs(s.progress - l.pos);
            if (d < bestDist) {
              bestDist = d;
              targetIdx = idx;
            }
          }
        });
      }

      const latch = s.latches[targetIdx];
      if (!latch || latch.activated || latch.cooldown > 0) {
        return false; // Prevent repeated or invalid activation
      }

      // Must be within range of the pylon mechanism (unless clicked directly while close)
      const inRange = Math.abs(s.progress - latch.pos) <= 0.14;
      const thermalValid = s.latchStatus === 'LOCKED';
      const swayValid = s.mechanismAligned;

      if (inRange && thermalValid && swayValid) {
        latch.activated = true;
        latch.boostTimer = 1.8;
        latch.spinBoost = 14;
        latch.feedback = 'SUCCESS';
        latch.feedbackTimer = 1.6;
        s.stability = Math.min(100, s.stability + 10);
        s.cableVibration = Math.max(0.2, s.cableVibration * 0.3);

        this.spawnSparks(latch.pos, '#34d399', 14);
        this.sound.playLatchSnap(true);
        return true;
      } else {
        // Failed activation (wrong temp/angle, wind misalignment, or out of range)
        latch.cooldown = 1.2;
        latch.feedback = 'FAIL';
        latch.feedbackTimer = 1.2;
        s.stability = Math.max(0, s.stability - 6);
        s.cableVibration += 1.8;

        this.spawnSparks(latch.pos, '#ef4444', 8);
        this.sound.playLatchSnap(false);
        return false;
      }
    }

    spawnSparks(tPos, color, count) {
      const s = this.state;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        s.sparks.push({
          tPos,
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

    update(dt) {
      const s = this.state;
      if (!s || s.outcome) return;

      s.elapsed += dt;
      s.timeRemaining = Math.max(0, s.timeRemaining - dt);

      // 1. Environmental zones & dynamic crosswind gusts
      let zoneTempDelta = 0;
      let windBase = 0.2;
      for (const z of s.level.zones) {
        if (s.progress >= z.start && s.progress <= z.end) {
          if (z.type === 'cold') zoneTempDelta -= z.intensity;
          else if (z.type === 'heat') zoneTempDelta += z.intensity;
          else if (z.type === 'wind') windBase += z.intensity;
        }
      }
      // Periodic crosswind gusts with alternating direction
      const gustWave = Math.sin(s.elapsed * 0.85);
      s.windDirection = gustWave >= 0 ? 1 : -1;
      s.activeWind = windBase + Math.abs(gustWave) * (0.35 + s.level.id * 0.08);

      // 1b. Smooth 45-degree mirror panel rotation & solar-thermal effect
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

      // Mirror orientation influences bimetallic strip heating
      if (m.targetAngle === 45) m.heatEffect = 11;
      else if (m.targetAngle === 90) m.heatEffect = 6;
      else if (m.targetAngle === 180) m.heatEffect = -4; // Shade deflection
      else m.heatEffect = 0;

      // 2. Bimetallic strip thermal dynamics
      const ambientPull = (s.level.ambientTemp - s.temperature) * 0.22;
      const regulatorPower = s.thermalInput * (20 * s.heatPower);
      s.temperature += (ambientPull + zoneTempDelta + regulatorPower + m.heatEffect) * dt;
      s.temperature = Math.max(MIN_TEMP, Math.min(MAX_TEMP, s.temperature));

      const targetPhysicalAngle = TramwaySimulation.tempToAngle(s.temperature);
      s.bendingAngle += (targetPhysicalAngle - s.bendingAngle) * Math.min(1, 10 * dt);

      // 3. Circuit latch threshold check (exact temperature + bending angle)
      const tempDiff = Math.abs(s.temperature - s.targetTemp);
      const angleDiff = Math.abs(s.bendingAngle - s.targetAngle);
      const inLockBand = tempDiff <= s.tempTolerance && angleDiff <= s.angleTolerance;
      const inStrainBand = tempDiff <= s.tempTolerance * 1.45 && angleDiff <= s.angleTolerance * 1.45;

      const prevLatch = s.latchStatus;
      if (inLockBand) {
        s.latchStatus = 'LOCKED';
        s.circuitClosed = true;
      } else if (inStrainBand) {
        s.latchStatus = 'STRAINED';
        s.circuitClosed = true;
      } else {
        s.latchStatus = 'UNLATCHED';
        s.circuitClosed = false;
      }

      if (prevLatch !== s.latchStatus) {
        if (s.latchStatus === 'UNLATCHED') this.sound.playLatchSnap(false);
        else if (prevLatch === 'UNLATCHED') this.sound.playLatchSnap(true);
      }

      // 4. Gondola drive, sheave coupling & gear rotation
      // Activated relay latches boost traction and speed!
      const activatedCount = s.latches.filter((l) => l.activated).length;
      const tractionBonus = 1 + activatedCount * 0.06;
      const maxSpeed = 0.066 * tractionBonus;

      if (s.braking) {
        s.velocity *= Math.pow(0.02, dt);
      } else if (!s.circuitClosed) {
        s.velocity += -0.055 * dt;
        s.velocity = Math.max(-0.06, Math.min(0.02, s.velocity));
      } else {
        const accel = s.latchStatus === 'STRAINED' ? 0.075 : 0.11;
        const targetVel = s.driveInput * maxSpeed * (s.latchStatus === 'STRAINED' ? 0.78 : 1.0);
        s.velocity += (targetVel - s.velocity) * Math.min(1, accel * 35 * dt);
      }

      s.progress += s.velocity * dt;
      if (s.progress < 0.01) {
        s.progress = 0.01;
        s.velocity = Math.max(0, s.velocity);
      }

      s.returnProgress = Math.max(0.04, Math.min(0.96, 1.0 - s.progress));
      s.cablePhase = (s.cablePhase + s.velocity * 1.4 * dt + 0.012 * dt) % 1;
      if (s.cablePhase < 0) s.cablePhase += 1;

      // Sheave & gear rotation directly respond to bending angle alignment + velocity
      const angleAlignment = Math.max(0.15, 1 - angleDiff / 30);
      const sheaveSpinRate = (s.velocity * 48 + 0.65 * angleAlignment) * (s.circuitClosed ? 1 : -0.4);
      s.wheelAngle += sheaveSpinRate * dt;
      s.gearAngle += sheaveSpinRate * 1.6 * dt;

      // Update latches & sparks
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

      // 5. Crosswind sway, mechanism alignment & cable stability
      let stabilityDrain = 0;
      if (!s.circuitClosed && !s.braking) {
        stabilityDrain += 7.5;
      }

      const nearPylon = s.level.pylons.some((p) => Math.abs(s.progress - p) < 0.022);
      const speedRatio = Math.abs(s.velocity) / maxSpeed;
      if (nearPylon && speedRatio > 0.65) {
        stabilityDrain += (speedRatio - 0.65) * 18;
      }

      if (s.activeWind > 0.65) {
        stabilityDrain += (s.activeWind - 0.55) * (0.4 + speedRatio) * 5.2;
      }

      if (stabilityDrain === 0 && s.latchStatus === 'LOCKED' && s.stability < 100) {
        s.stability = Math.min(100, s.stability + 1.8 * dt);
      } else {
        s.stability = Math.max(0, s.stability - stabilityDrain * dt);
      }

      const windTorque = s.windDirection * s.activeWind * 0.34 * (s.braking ? 0.35 : 1.0);
      const accelTorque = -s.driveInput * 0.14;
      const spring = -s.swayAngle * 13 - s.swayVel * 3.1;
      s.swayVel += (windTorque + accelTorque + spring) * dt;
      s.swayAngle += s.swayVel * dt;
      s.returnSwayAngle = Math.sin(s.elapsed * 2.2 + 1.4) * (0.04 + s.activeWind * 0.05);

      // Mechanism alignment: strong wind sway or active mirror rotation misaligns the latch
      s.mechanismAligned = Math.abs(s.swayAngle) <= 0.085 && !s.mirror.rotating;

      const targetVib =
        (!s.circuitClosed ? 3.4 : 0.35) +
        (nearPylon && speedRatio > 0.65 ? 2.4 : 0) +
        s.activeWind * 0.9 +
        (1 - s.stability / 100) * 2.8;
      s.cableVibration += (targetVib - s.cableVibration) * Math.min(1, 6 * dt);

      // 6. Win / loss conditions
      if (s.progress >= 0.98) {
        s.progress = 0.98;
        s.outcome = 'WIN';
        this.sound.playWin();
      } else if (s.stability <= 0) {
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
