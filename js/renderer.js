(function (global) {
  'use strict';

  /**
   * Responsive HTML5 Canvas 2D renderer for the alpine tramway environment,
   * industrial stations, pylons, catenary cables, and bimetallic gondola.
   */
  class TramwayRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.snowflakes = Array.from({ length: 85 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.2,
        speed: 0.04 + Math.random() * 0.09,
        drift: (Math.random() - 0.5) * 0.03
      }));
      this.resize();
    }

    resize() {
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      this.width = Math.max(320, rect.width || global.innerWidth);
      this.height = Math.max(320, rect.height || global.innerHeight);
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    /**
     * Maps normalized route progress t in [0, 1] to screen coordinates (x, y)
     * along a realistic ascending alpine cableway with catenary sag between pylons.
     */
    getCablePoint(t, state) {
      const marginX = Math.max(70, this.width * 0.08);
      const startX = marginX;
      const endX = this.width - marginX;
      const startY = this.height * 0.72;
      const endY = this.height * 0.25;

      const x = startX + (endX - startX) * t;
      const linearY = startY + (endY - startY) * t;

      // Pylon anchor points divide the cable into catenary spans
      const pylons = state.level.pylons || [0.33, 0.67];
      const anchors = [0, ...pylons, 1];
      let spanStart = 0;
      let spanEnd = 1;
      for (let i = 0; i < anchors.length - 1; i++) {
        if (t >= anchors[i] && t <= anchors[i + 1]) {
          spanStart = anchors[i];
          spanEnd = anchors[i + 1];
          break;
        }
      }

      const localT = (t - spanStart) / Math.max(0.001, spanEnd - spanStart);
      const spanLength = spanEnd - spanStart;
      const sag = Math.sin(localT * Math.PI) * (24 * spanLength + 8);
      const vibration = state.cableVibration * Math.sin(state.elapsed * 28 + t * 18);

      return {
        x,
        y: linearY + sag + vibration,
        baseY: linearY + sag
      };
    }

    getCableAngle(t, state) {
      const dt = 0.004;
      const p1 = this.getCablePoint(Math.max(0, t - dt), state);
      const p2 = this.getCablePoint(Math.min(1, t + dt), state);
      return Math.atan2(p2.y - p1.y, p2.x - p1.x);
    }

    render(state, dt) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      ctx.clearRect(0, 0, w, h);

      this.drawSky(ctx, w, h, state);
      this.drawMountains(ctx, w, h, state);
      this.drawThermalZones(ctx, w, h, state);
      this.drawPylons(ctx, state);
      this.drawCables(ctx, state);
      this.drawStations(ctx, state);
      this.drawGondola(ctx, state);
      this.drawSnow(ctx, w, h, dt, state);
    }

    drawSky(ctx, w, h, state) {
      const palette = state.level.sky || ['#091526', '#16304f', '#284d73'];
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, palette[0]);
      grad.addColorStop(0.55, palette[1]);
      grad.addColorStop(1, palette[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Alpine sun / atmospheric halo
      const sunX = w * 0.78;
      const sunY = h * 0.18;
      const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 180);
      halo.addColorStop(0, 'rgba(254, 240, 199, 0.55)');
      halo.addColorStop(0.35, 'rgba(251, 191, 36, 0.16)');
      halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 180, 0, Math.PI * 2);
      ctx.fill();
    }

    drawMountains(ctx, w, h, state) {
      // Far mountain range
      ctx.fillStyle = '#14263f';
      ctx.beginPath();
      ctx.moveTo(0, h);
      const farPeaks = [
        [0, 0.62], [0.14, 0.36], [0.28, 0.52], [0.44, 0.24],
        [0.61, 0.48], [0.76, 0.20], [0.91, 0.40], [1, 0.28]
      ];
      farPeaks.forEach(([px, py]) => ctx.lineTo(px * w, py * h));
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Snow caps on far peaks
      ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
      [
        [0.14, 0.36, 0.06],
        [0.44, 0.24, 0.08],
        [0.76, 0.20, 0.09]
      ].forEach(([px, py, span]) => {
        ctx.beginPath();
        ctx.moveTo(px * w, py * h);
        ctx.lineTo((px - span) * w, (py + 0.09) * h);
        ctx.lineTo((px - span * 0.25) * w, (py + 0.06) * h);
        ctx.lineTo((px + span * 0.3) * w, (py + 0.085) * h);
        ctx.lineTo((px + span) * w, (py + 0.095) * h);
        ctx.closePath();
        ctx.fill();
      });

      // Midground snowy ridge
      ctx.fillStyle = '#1b324e';
      ctx.beginPath();
      ctx.moveTo(0, h);
      const midPeaks = [
        [0, 0.78], [0.18, 0.58], [0.35, 0.69], [0.54, 0.45],
        [0.72, 0.56], [0.88, 0.33], [1, 0.36]
      ];
      midPeaks.forEach(([px, py]) => ctx.lineTo(px * w, py * h));
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Foreground terrain slope under the tramway
      const slopeGrad = ctx.createLinearGradient(0, h * 0.35, 0, h);
      slopeGrad.addColorStop(0, '#dbeafe');
      slopeGrad.addColorStop(0.35, '#94a3b8');
      slopeGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = slopeGrad;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.84);
      ctx.quadraticCurveTo(w * 0.35, h * 0.82, w * 0.62, h * 0.62);
      ctx.quadraticCurveTo(w * 0.82, h * 0.46, w, h * 0.40);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Pine tree silhouettes along the lower slope
      ctx.fillStyle = '#0f2537';
      for (let i = 0; i < 18; i++) {
        const tx = w * (0.04 + i * 0.052);
        const ty = h * (0.85 - i * 0.022);
        const treeH = 18 + (i % 3) * 7;
        ctx.beginPath();
        ctx.moveTo(tx, ty - treeH);
        ctx.lineTo(tx - 7, ty);
        ctx.lineTo(tx + 7, ty);
        ctx.closePath();
        ctx.fill();
      }
    }

    drawThermalZones(ctx, w, h, state) {
      const zones = state.level.zones || [];
      zones.forEach((zone) => {
        const p1 = this.getCablePoint(zone.start, state);
        const p2 = this.getCablePoint(zone.end, state);
        const cx = (p1.x + p2.x) * 0.5;
        const cy = (p1.y + p2.y) * 0.5;
        const radiusX = Math.max(36, (p2.x - p1.x) * 0.55);
        const radiusY = 72;

        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, radiusX);
        if (zone.type === 'cold') {
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        } else if (zone.type === 'heat') {
          grad.addColorStop(0, 'rgba(249, 115, 22, 0.30)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        } else {
          grad.addColorStop(0, 'rgba(148, 163, 184, 0.24)');
          grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, radiusX, radiusY, -0.25, 0, Math.PI * 2);
        ctx.fill();

        // Zone label badge
        ctx.font = '700 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = zone.type === 'cold' ? '#7dd3fc' : zone.type === 'heat' ? '#fdba74' : '#cbd5e1';
        const label = zone.type === 'cold' ? '❄ CRYO POCKET' : zone.type === 'heat' ? '🔥 THERMAL VENT' : '💨 CROSSWIND';
        ctx.fillText(label, cx, cy - 46);
        ctx.restore();
      });
    }

    drawPylons(ctx, state) {
      const pylons = state.level.pylons || [0.33, 0.67];
      pylons.forEach((pt) => {
        const anchor = this.getCablePoint(pt, state);
        const baseY = Math.min(this.height * 0.92, anchor.baseY + 135);

        ctx.save();
        // Steel lattice tower legs
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(anchor.x - 16, baseY);
        ctx.lineTo(anchor.x - 5, anchor.baseY + 8);
        ctx.moveTo(anchor.x + 16, baseY);
        ctx.lineTo(anchor.x + 5, anchor.baseY + 8);
        ctx.stroke();

        // Cross-bracing
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#94a3b8';
        const steps = 5;
        for (let i = 0; i < steps; i++) {
          const y1 = anchor.baseY + 12 + ((baseY - anchor.baseY - 12) * i) / steps;
          const y2 = anchor.baseY + 12 + ((baseY - anchor.baseY - 12) * (i + 1)) / steps;
          const w1 = 5 + (11 * i) / steps;
          const w2 = 5 + (11 * (i + 1)) / steps;
          ctx.beginPath();
          ctx.moveTo(anchor.x - w1, y1);
          ctx.lineTo(anchor.x + w2, y2);
          ctx.moveTo(anchor.x + w1, y1);
          ctx.lineTo(anchor.x - w2, y2);
          ctx.stroke();
        }

        // Top cross-arm & rotating sheave wheels
        ctx.fillStyle = '#334155';
        ctx.fillRect(anchor.x - 18, anchor.baseY + 4, 36, 7);
        this.drawWheel(ctx, anchor.x - 11, anchor.baseY + 4, 6, state.wheelAngle, '#f59e0b');
        this.drawWheel(ctx, anchor.x + 11, anchor.baseY + 4, 6, state.wheelAngle, '#f59e0b');
        ctx.restore();
      });
    }

    drawCables(ctx, state) {
      const segments = 90;

      // Upper track cable
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = this.getCablePoint(t, state);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      // Lower haul cable
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = this.getCablePoint(t, state);
        if (i === 0) ctx.moveTo(p.x, p.y + 8);
        else ctx.lineTo(p.x, p.y + 8);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawStations(ctx, state) {
      const startPt = this.getCablePoint(0, state);
      const endPt = this.getCablePoint(1, state);

      this.drawStationTerminal(ctx, startPt.x, startPt.y, 'VALLEY', state.wheelAngle, false);
      this.drawStationTerminal(ctx, endPt.x, endPt.y, 'SUMMIT', state.wheelAngle, true);
    }

    drawStationTerminal(ctx, x, y, label, wheelAngle, isSummit) {
      ctx.save();
      // Concrete & steel housing
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = isSummit ? '#f59e0b' : '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - 36, y - 14, 72, 54, 6);
      ctx.fill();
      ctx.stroke();

      // Support pillar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - 24, y + 40, 48, 34);

      // Industrial bullwheel & drive gear
      this.drawWheel(ctx, x, y + 4, 17, wheelAngle, '#f59e0b');
      this.drawWheel(ctx, x + (isSummit ? -18 : 18), y + 22, 9, -wheelAngle * 1.8, '#94a3b8');

      // Label plate
      ctx.fillStyle = isSummit ? '#fbbf24' : '#cbd5e1';
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - 20);
      ctx.restore();
    }

    drawWheel(ctx, cx, cy, r, angle, rimColor) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawGondola(ctx, state) {
      const pos = this.getCablePoint(state.progress, state);
      const cableAngle = this.getCableAngle(state.progress, state);

      ctx.save();
      ctx.translate(pos.x, pos.y);

      // Bimetallic latch assembly on the cable
      const latchColor =
        state.latchStatus === 'LOCKED'
          ? '#10b981'
          : state.latchStatus === 'STRAINED'
          ? '#f59e0b'
          : '#ef4444';

      ctx.save();
      ctx.rotate(cableAngle);

      // Thermal glow when heater or cooler is active
      if (state.thermalInput !== 0) {
        ctx.fillStyle = state.thermalInput > 0 ? 'rgba(249, 115, 22, 0.35)' : 'rgba(56, 189, 248, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 2, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bimetallic strip jaws (visibly bend open when unlatched!)
      const bend = state.latchStatus === 'UNLATCHED' ? 7 : state.latchStatus === 'STRAINED' ? 2.5 : 0;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-12, -2 - bend);
      ctx.lineTo(12, -2 - bend);
      ctx.stroke();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-12, 4 + bend);
      ctx.lineTo(12, 4 + bend);
      ctx.stroke();

      // Latch status beacon
      ctx.fillStyle = latchColor;
      ctx.beginPath();
      ctx.arc(0, 1, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Hanger arm + cabin sway
      ctx.rotate(state.swayAngle);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(0, 24);
      ctx.stroke();

      // Gondola cabin body
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-21, 24, 42, 30, 7);
      ctx.fill();
      ctx.stroke();

      // Cabin roof accent
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-16, 22, 32, 3.5);

      // Illuminated cabin windows
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(-15, 30, 12, 11, 2);
      ctx.roundRect(3, 30, 12, 11, 2);
      ctx.fill();

      ctx.restore();
    }

    drawSnow(ctx, w, h, dt, state) {
      ctx.save();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
      const windDrift = state.activeWind * 0.14;
      this.snowflakes.forEach((f) => {
        f.y += f.speed * dt;
        f.x += (f.drift + windDrift) * dt;
        if (f.y > 1) f.y = 0;
        if (f.x > 1) f.x = 0;
        if (f.x < 0) f.x = 1;

        ctx.beginPath();
        ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  }

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.TramwayRenderer = TramwayRenderer;
})(window);
