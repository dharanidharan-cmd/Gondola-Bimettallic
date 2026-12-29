(function (global) {
  'use strict';

  /**
   * Core physics & strategy simulation for Gondola Bimetallic.
   * Tracks bimetallic strip temperature, latch engagement, cable stability,
   * pylon shocks, wind sway, and route progress.
   */
  class TramwaySimulation {
    constructor(soundEngine) {
      this.sound = soundEngine;
      this.state = null;
    }

    loadLevel(level) {
      this.state = {
        level,
        progress: 0.02, // Normalized [0..1] along cable
        velocity: 0,
        temperature: level.startTemp,
        latchStatus: 'LOCKED', // LOCKED | STRAINED | UNLATCHED
        stability: 100,
        timeRemaining: level.timeLimit,
        elapsed: 0,
        wheelAngle: 0,
        swayAngle: 0,
        swayVel: 0,
        cableVibration: 0,
        activeWind: 0.15,
        driveInput: 0, // -1 reverse, 0 coast, +1 forward
        thermalInput: 0, // -1 cool, 0 off, +1 heat
        braking: false,
        outcome: null // 'WIN' | 'FAIL_STABILITY' | 'FAIL_TIME'
      };
      return this.state;
    }

    setControls({ driveInput, thermalInput, braking }) {
      if (!this.state) return;
      this.state.driveInput = driveInput;
      this.state.thermalInput = thermalInput;
      this.state.braking = braking;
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

      // 2. Bimetallic strip thermal dynamics
      // Ambient pull + active zone + player thermal regulator
      const ambientPull = (s.level.ambientTemp - s.temperature) * 0.25;
      const regulatorPower = s.thermalInput * 24;
      s.temperature += (ambientPull + zoneTempDelta + regulatorPower) * dt;
      s.temperature = Math.max(-35, Math.min(75, s.temperature));

      // 3. Latch status based on bimetallic optimal band [-10°C .. +45°C]
      const prevLatch = s.latchStatus;
      if (s.temperature < -10 || s.temperature > 45) {
        s.latchStatus = 'UNLATCHED';
      } else if (s.temperature < -2 || s.temperature > 37) {
        s.latchStatus = 'STRAINED';
      } else {
        s.latchStatus = 'LOCKED';
      }

      if (prevLatch !== s.latchStatus) {
        if (s.latchStatus === 'UNLATCHED') {
          this.sound.playLatchSnap(false);
        } else if (prevLatch === 'UNLATCHED') {
          this.sound.playLatchSnap(true);
        }
      }

      // 4. Gondola drive & slip physics
      const maxSpeed = 0.068; // ~15s full span at top speed
      if (s.braking) {
        s.velocity *= Math.pow(0.02, dt);
      } else if (s.latchStatus === 'UNLATCHED') {
        // Gravity pulls unlatched gondola downhill!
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

      // Spin industrial bullwheels & sheaves proportional to cable speed
      s.wheelAngle += s.velocity * 48 * dt + 0.35 * dt;

      // 5. Cable stability & sway dynamics
      let stabilityDrain = 0;

      // Unlatched slipping stresses the cable
      if (s.latchStatus === 'UNLATCHED' && !s.braking) {
        stabilityDrain += 7.5;
      }

      // Crossing a steel pylon at high speed causes cable shock
      const nearPylon = s.level.pylons.some((p) => Math.abs(s.progress - p) < 0.022);
      const speedRatio = Math.abs(s.velocity) / maxSpeed;
      if (nearPylon && speedRatio > 0.65) {
        stabilityDrain += (speedRatio - 0.65) * 18;
      }

      // Crosswind + high speed drains stability
      if (windStrength > 0.5) {
        stabilityDrain += (windStrength - 0.4) * speedRatio * 7.5;
      }

      // Gentle recovery when locked, steady, and calm
      if (stabilityDrain === 0 && s.latchStatus === 'LOCKED' && s.stability < 100) {
        s.stability = Math.min(100, s.stability + 1.8 * dt);
      } else {
        s.stability = Math.max(0, s.stability - stabilityDrain * dt);
      }

      // Pendulum sway & cable vibration
      const windTorque = Math.sin(s.elapsed * 3.1) * windStrength * 0.28;
      const accelTorque = -s.driveInput * 0.14;
      const spring = -s.swayAngle * 14 - s.swayVel * 3.4;
      s.swayVel += (windTorque + accelTorque + spring) * dt;
      s.swayAngle += s.swayVel * dt;

      const targetVib =
        (s.latchStatus === 'UNLATCHED' ? 3.5 : 0.4) +
        (nearPylon && speedRatio > 0.65 ? 2.5 : 0) +
        (1 - s.stability / 100) * 3.0;
      s.cableVibration += (targetVib - s.cableVibration) * Math.min(1, 6 * dt);

      // 6. Check win / loss conditions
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
