(function (global) {
  'use strict';

  /**
   * Procedural Web Audio synthesizer for Gondola Bimetallic.
   * Zero external audio assets required; runs 100% offline.
   */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone(freq, duration, type = 'sine', volume = 0.08, slideTo = null) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;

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
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + duration);
    }

    playLatchSnap(locked) {
      if (locked) {
        this.playTone(420, 0.09, 'triangle', 0.1, 680);
      } else {
        this.playTone(220, 0.22, 'sawtooth', 0.1, 95);
      }
    }

    playClick() {
      this.playTone(540, 0.05, 'sine', 0.05, 440);
    }

    playSwitch(kind) {
      if (kind === 'heat') {
        this.playTone(320, 0.12, 'sawtooth', 0.07, 520);
      } else if (kind === 'cool') {
        this.playTone(620, 0.12, 'sine', 0.07, 290);
      } else if (kind === 'mirror') {
        this.playTone(460, 0.14, 'triangle', 0.08, 690);
      } else {
        this.playClick();
      }
    }

    playWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playTone(n, 0.25, 'triangle', 0.09), idx * 95);
      });
    }

    playFail() {
      const notes = [280, 220, 165];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playTone(n, 0.28, 'sawtooth', 0.08), idx * 120);
      });
    }
  }

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.SoundEngine = SoundEngine;
})(window);
