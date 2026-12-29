(function (global) {
  'use strict';

  const MIN_TEMP = -30;
  const MAX_TEMP = 80;
  const NEUTRAL_TEMP = 10; // Temperature at which bimetallic strip is flat (0 deg)
  const DEG_PER_C = 0.55; // Bending sensitivity (deg per °C)

  /**
   * Core physics & strategy simulation for Gondola Bimetallic.
   * Models bimetallic strip bending angle, circuit latch threshold,
   * cable animation, gondola pendulum swing, and interactive pylon sheaves.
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
        returnProgress: 0.92, // Counterweight / return cabin on lower cable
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
        swayAngle: 0,
        swayVel: 0,
        returnSwayAngle: 0,
        cableVibration: 0,
        activeWind: 0.15,
        driveInput: 0,
        thermalInput: 0,
        heatPower: 1, // Adjustable 1x / 2x regulator intensity
        braking: false,
        sheaves: level.pylons.map((pos, idx) => ({
          id: idx,
          pos,
          cooldown: 0,
          boostTimer: 0,
          spinBoost: 0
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
     * Player interaction with a pylon cable-sheave mechanism:
     * Tensioning & lubricating the sheave restores cable stability and dampens vibration.
     */
    interactSheave(sheaveIndex) {
      const s = this.state;
      if (!s || s.outcome) return false;
      const sheave = s.sheaves[sheaveIndex];
      if (!sheave || sheave.cooldown > 0) return false;

      sheave.cooldown = 6.0;
      sheave.boostTimer = 1.6;
      sheave.spinBoost = 12;
      s.stability = Math.min(100, s.stability + 12);
      s.cableVibration = Math.max(0.2, s.cableVibration * 0.35);

      // Spawn mechanical spark burst at the sheave
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
        s.sparks.push({
          tPos: sheave.pos,
          vx: Math.cos(angle) * (24 + Math.random() * 32),
          vy: Math.sin(angle) * (24 + Math.random() * 32),
          xOff: 0,
          yOff: 4,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7
        });
      }

      this.sound.playLatchSnap(true);
      return true;
    }

    update(dt) {
      const s = this.state;
      if (!s || s.outcome) return;

      s.elapsed += dt;
      s.timeRemaining = Math.max(0, s.timeRemaining - dt);

      // 1. Environmental zones at current progress
      let zoneTempDelta = 0;
      let windStrength = 0.15;
      for (const z of s.level.zones) {
        if (s.progress >= z.start && s.progress <= z.end) {
          if (z.type === 'cold') zoneTempDelta -= z.intensity;
          else if (z.type === 'heat') zoneTempDelta += z.intensity;
          else if (z.type === 'wind') windStrength += z.intensity;
        }
      }
      s.activeWind = windStrength;

      // 2. Bimetallic strip thermal dynamics (clamped to MIN_TEMP .. MAX_TEMP)
      const ambientPull = (s.level.ambientTemp - s.temperature) * 0.22;
      const regulatorPower = s.thermalInput * (20 * s.heatPower);
      s.temperature += (ambientPull + zoneTempDelta + regulatorPower) * dt;
      s.temperature = Math.max(MIN_TEMP, Math.min(MAX_TEMP, s.temperature));

      // Smoothly update bimetallic strip bending angle from temperature
      const targetPhysicalAngle = TramwaySimulation.tempToAngle(s.temperature);
      s.bendingAngle += (targetPhysicalAngle - s.bendingAngle) * Math.min(1, 10 * dt);

      // 3. Circuit latch triggered strictly by exact heat threshold AND required bending angle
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
        if (s.latchStatus === 'UNLATCHED') {
          this.sound.playLatchSnap(false);
        } else if (prevLatch === 'UNLATCHED') {
          this.sound.playLatchSnap(true);
        }
      }

      // 4. Gondola drive, return cabin & animated cable movement
      const maxSpeed = 0.068;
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

      // Return cabin moves inversely along the lower haul cable
      s.returnProgress = Math.max(0.04, Math.min(0.96, 1.0 - s.progress));

      // Advance animated cable strand phase & bullwheels
      s.cablePhase = (s.cablePhase + s.velocity * 1.4 * dt + 0.012 * dt) % 1;
      if (s.cablePhase < 0) s.cablePhase += 1;
      s.wheelAngle += s.velocity * 48 * dt + 0.45 * dt;

      // Update interactive sheaves & sparks
      s.sheaves.forEach((sh) => {
        if (sh.cooldown > 0) sh.cooldown = Math.max(0, sh.cooldown - dt);
        if (sh.boostTimer > 0) sh.boostTimer = Math.max(0, sh.boostTimer - dt);
        sh.spinBoost *= Math.pow(0.15, dt);
      });

      s.sparks = s.sparks.filter((sp) => {
        sp.xOff += sp.vx * dt;
        sp.yOff += sp.vy * dt;
        sp.vy += 65 * dt;
        sp.life -= dt;
        return sp.life > 0;
      });

      // 5. Cable stability & realistic gondola swinging
      let stabilityDrain = 0;
      if (!s.circuitClosed && !s.braking) {
        stabilityDrain += 7.5;
      }

      const nearPylon = s.level.pylons.some((p) => Math.abs(s.progress - p) < 0.022);
      const speedRatio = Math.abs(s.velocity) / maxSpeed;
      if (nearPylon && speedRatio > 0.65) {
        stabilityDrain += (speedRatio - 0.65) * 18;
      }

      if (windStrength > 0.5) {
        stabilityDrain += (windStrength - 0.4) * speedRatio * 7.5;
      }

      if (stabilityDrain === 0 && s.latchStatus === 'LOCKED' && s.stability < 100) {
        s.stability = Math.min(100, s.stability + 1.8 * dt);
      } else {
        s.stability = Math.max(0, s.stability - stabilityDrain * dt);
      }

      const windTorque = Math.sin(s.elapsed * 3.1) * windStrength * 0.30;
      const accelTorque = -s.driveInput * 0.16;
      const spring = -s.swayAngle * 14 - s.swayVel * 3.2;
      s.swayVel += (windTorque + accelTorque + spring) * dt;
      s.swayAngle += s.swayVel * dt;
      s.returnSwayAngle = Math.sin(s.elapsed * 2.2 + 1.4) * (0.04 + windStrength * 0.04);

      const targetVib =
        (!s.circuitClosed ? 3.4 : 0.35) +
        (nearPylon && speedRatio > 0.65 ? 2.4 : 0) +
        (1 - s.stability / 100) * 3.0;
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
