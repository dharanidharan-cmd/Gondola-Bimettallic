(function (global) {
  'use strict';

  /**
   * Procedural Web Audio synthesizer for Gondola Bimetallic.
   * Provides background alpine music, dynamic mountain wind ambience,
   * cable/gear hum, heating/cooling effects, switch clicks, and victory/fail audio.
   * Zero external audio assets required; runs 100% offline after user interaction.
   */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.windGain = null;
      this.windFilter = null;
      this.cableOsc = null;
      this.cableGain = null;
      this.musicTimer = null;
      this.musicStep = 0;
      this.muted = false;
      this.volume = 0.7;
      this.unlocked = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);

        this.setupAmbience();
        this.startMusicLoop();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    }

    setupAmbience() {
      if (!this.ctx) return;

      // 1. Mountain wind ambience (filtered noise buffer)
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }

      const windSource = this.ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 1.4;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;

      windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSource.start();

      // 2. Gondola cable & mechanical gear hum
      this.cableOsc = this.ctx.createOscillator();
      this.cableOsc.type = 'triangle';
      this.cableOsc.frequency.value = 72;

      this.cableGain = this.ctx.createGain();
      this.cableGain.gain.value = 0.0;

      this.cableOsc.connect(this.cableGain);
      this.cableGain.connect(this.masterGain);
      this.cableOsc.start();
    }

    startMusicLoop() {
      if (this.musicTimer) return;
      const scale = [220, 261.63, 329.63, 392.0, 440, 392.0, 329.63, 293.66];
      this.musicTimer = setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
        const freq = scale[this.musicStep % scale.length];
        this.musicStep++;
        this.playTone(freq, 0.7, 'sine', 0.028, null, true);
      }, 850);
    }

    updateContinuous(isPlaying, windIntensity, cableSpeed) {
      if (!this.ctx || !this.windGain || !this.cableGain) return;
      const now = this.ctx.currentTime;

      if (!isPlaying || this.muted) {
        this.windGain.gain.setTargetAtTime(0, now, 0.12);
        this.cableGain.gain.setTargetAtTime(0, now, 0.12);
        return;
      }

      const windVol = Math.min(0.22, 0.03 + windIntensity * 0.12);
      this.windGain.gain.setTargetAtTime(windVol, now, 0.15);
      this.windFilter.frequency.setTargetAtTime(240 + windIntensity * 340, now, 0.15);

      const speedNorm = Math.min(1, Math.abs(cableSpeed) / 0.07);
      this.cableGain.gain.setTargetAtTime(speedNorm * 0.045, now, 0.1);
      this.cableOsc.frequency.setTargetAtTime(65 + speedNorm * 45, now, 0.1);
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, val));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
      }
      return this.volume;
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
      }
      return this.muted;
    }

    playTone(freq, duration, type = 'sine', volume = 0.08, slideTo = null, isMusic = false) {
      if (this.muted) return;
      if (!isMusic) this.init();
      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }

      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + duration);
    }

    playLatchSnap(locked) {
      if (locked) {
        this.playTone(420, 0.1, 'triangle', 0.11, 720);
      } else {
        this.playTone(210, 0.24, 'sawtooth', 0.11, 90);
      }
    }

    playClick() {
      this.playTone(540, 0.05, 'sine', 0.06, 440);
    }

    playSwitch(kind) {
      if (kind === 'heat') {
        this.playTone(280, 0.14, 'sawtooth', 0.075, 520);
      } else if (kind === 'cool') {
        this.playTone(660, 0.14, 'sine', 0.075, 290);
      } else if (kind === 'mirror') {
        this.playTone(460, 0.14, 'triangle', 0.085, 690);
      } else {
        this.playClick();
      }
    }

    playWin(isFinal = false) {
      const notes = isFinal
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playTone(n, 0.28, 'triangle', 0.1), idx * 95);
      });
    }

    playFail() {
      const notes = [280, 220, 165];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playTone(n, 0.28, 'sawtooth', 0.09), idx * 120);
      });
    }
  }

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.SoundEngine = SoundEngine;
})(window);
