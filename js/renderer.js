(function (global) {
  'use strict';

  /**
   * Responsive HTML5 Canvas 2D renderer for the alpine tramway environment,
   * industrial stations, interactive circuit latches with gears & connecting rods,
   * animated cables, crosswind indicators, and live bimetallic strip cutaway.
   */
  class TramwayRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.hoveredLatch = -1;
      this.hoveredMirror = false;
      this.snowflakes = Array.from({ length: 95 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.2,
        speed: 0.04 + Math.random() * 0.09,
        drift: (Math.random() - 0.5) * 0.03
      }));
      this.windStreaks = Array.from({ length: 18 }, () => ({
        x: Math.random(),
        y: 0.16 + Math.random() * 0.65,
        len: 35 + Math.random() * 55,
        speed: 0.25 + Math.random() * 0.35
      }));
      this.clouds = Array.from({ length: 5 }, (_, i) => ({
        x: i * 0.24,
        y: 0.14 + (i % 3) * 0.08,
        w: 140 + (i % 2) * 70,
        speed: 0.006 + (i % 3) * 0.003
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

    getCablePoint(t, state) {
      const marginX = Math.max(70, this.width * 0.08);
      const startX = marginX;
      const endX = this.width - marginX;
      const startY = this.height * 0.72;
      const endY = this.height * 0.25;

      const x = startX + (endX - startX) * t;
      const linearY = startY + (endY - startY) * t;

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

    getMirrorPos() {
      return {
        x: this.width * 0.22,
        y: this.height * 0.78
      };
    }

    hitTestMirror(x, y) {
      const m = this.getMirrorPos();
      const dx = x - m.x;
      const dy = y - (m.y - 26);
      return dx * dx + dy * dy <= 34 * 34;
    }

    hitTestLatch(x, y, state) {
      if (!state || !state.latches) return -1;
      for (let i = 0; i < state.latches.length; i++) {
        const anchor = this.getCablePoint(state.latches[i].pos, state);
        const dx = x - anchor.x;
        const dy = y - (anchor.baseY + 8);
        if (dx * dx + dy * dy <= 32 * 32) {
          return i;
        }
      }
      return -1;
    }

    render(state, dt, showInspector = false) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      ctx.clearRect(0, 0, w, h);

      this.drawSky(ctx, w, h, dt, state);
      this.drawMountains(ctx, w, h);
      this.drawThermalZones(ctx, state);
      this.drawWindStreaks(ctx, w, h, dt, state);
      this.drawPylons(ctx, state);
      this.drawCables(ctx, state);
      this.drawReturnGondola(ctx, state);
      this.drawStations(ctx, state);
      this.drawMirrorPanel(ctx, state);
      this.drawGondola(ctx, state);
      this.drawSparks(ctx, state);
      this.drawSnow(ctx, w, h, dt, state);

      if (showInspector) {
        this.drawBimetallicInspector(ctx, state);
        this.drawWindIndicator(ctx, w, state);
      }
    }

    drawSky(ctx, w, h, dt, state) {
      const palette = state.level.sky || ['#091526', '#16304f', '#284d73'];
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, palette[0]);
      grad.addColorStop(0.55, palette[1]);
      grad.addColorStop(1, palette[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const sunX = w * 0.78;
      const sunY = h * 0.18;
      const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
      halo.addColorStop(0, 'rgba(254, 240, 199, 0.55)');
      halo.addColorStop(0.35, 'rgba(251, 191, 36, 0.16)');
      halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 190, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      this.clouds.forEach((c) => {
        c.x = (c.x + c.speed * dt) % 1.25;
        const cx = (c.x - 0.12) * w;
        const cy = c.y * h;
        const cGrad = ctx.createLinearGradient(cx, cy - 16, cx, cy + 16);
        cGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
        cGrad.addColorStop(1, 'rgba(226, 232, 240, 0)');
        ctx.fillStyle = cGrad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, c.w * 0.5, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    drawMountains(ctx, w, h) {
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

      [
        [0.14, 0.36, 0.06],
        [0.44, 0.24, 0.08],
        [0.76, 0.20, 0.09]
      ].forEach(([px, py, span]) => {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.32)';
        ctx.beginPath();
        ctx.moveTo(px * w, py * h);
        ctx.lineTo((px - span) * w, (py + 0.09) * h);
        ctx.lineTo((px - span * 0.25) * w, (py + 0.06) * h);
        ctx.lineTo((px + span * 0.3) * w, (py + 0.085) * h);
        ctx.lineTo((px + span) * w, (py + 0.095) * h);
        ctx.closePath();
        ctx.fill();
      });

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

      const slopeGrad = ctx.createLinearGradient(0, h * 0.35, 0, h);
      slopeGrad.addColorStop(0, '#e2e8f0');
      slopeGrad.addColorStop(0.32, '#94a3b8');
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

      for (let i = 0; i < 20; i++) {
        const tx = w * (0.04 + i * 0.048);
        const ty = h * (0.85 - i * 0.021);
        const treeH = 18 + (i % 3) * 8;
        ctx.fillStyle = '#0f2537';
        ctx.beginPath();
        ctx.moveTo(tx, ty - treeH);
        ctx.lineTo(tx - 7, ty);
        ctx.lineTo(tx + 7, ty);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.beginPath();
        ctx.moveTo(tx, ty - treeH);
        ctx.lineTo(tx - 3.5, ty - treeH * 0.55);
        ctx.lineTo(tx + 3.5, ty - treeH * 0.55);
        ctx.closePath();
        ctx.fill();
      }
    }

    drawThermalZones(ctx, state) {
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

        ctx.font = '700 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = zone.type === 'cold' ? '#7dd3fc' : zone.type === 'heat' ? '#fdba74' : '#cbd5e1';
        const label = zone.type === 'cold' ? '❄ CRYO POCKET' : zone.type === 'heat' ? '🔥 THERMAL VENT' : '💨 CROSSWIND';
        ctx.fillText(label, cx, cy - 46);
        ctx.restore();
      });
    }

    drawWindStreaks(ctx, w, h, dt, state) {
      const intensity = state.activeWind || 0.2;
      ctx.save();
      ctx.strokeStyle = `rgba(186, 230, 253, ${Math.min(0.45, intensity * 0.28)})`;
      ctx.lineWidth = 1.5;
      this.windStreaks.forEach((ws) => {
        ws.x += state.windDirection * ws.speed * (0.6 + intensity) * dt;
        if (ws.x > 1.1) ws.x = -0.1;
        if (ws.x < -0.1) ws.x = 1.1;

        const x1 = ws.x * w;
        const y1 = ws.y * h;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + state.windDirection * ws.len * Math.min(1.4, intensity), y1 + 4);
        ctx.stroke();
      });
      ctx.restore();
    }

    drawGear(ctx, cx, cy, r, teeth, angle, color) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i * Math.PI) / teeth;
        const rad = i % 2 === 0 ? r : r - 2.5;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawPylons(ctx, state) {
      const latches = state.latches || [];
      latches.forEach((l, idx) => {
        const anchor = this.getCablePoint(l.pos, state);
        const baseY = Math.min(this.height * 0.92, anchor.baseY + 135);
        const isHovered = this.hoveredLatch === idx;
        const inRange = Math.abs(state.progress - l.pos) <= 0.14;
        const sheaveAngle = state.wheelAngle + l.spinBoost * (l.boostTimer > 0 ? 1 : 0);

        ctx.save();
        // Lattice tower legs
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

        // Mechanical gear & connecting rod linked to sheave
        const gearX = anchor.x;
        const gearY = anchor.baseY + 22;
        this.drawGear(ctx, gearX, gearY, 8.5, 8, state.gearAngle, l.activated ? '#10b981' : '#64748b');

        // Articulated connecting rod from gear crank to upper sheave arm
        const crankX = gearX + Math.cos(state.gearAngle) * 5;
        const crankY = gearY + Math.sin(state.gearAngle) * 5;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(crankX, crankY);
        ctx.lineTo(anchor.x + 11, anchor.baseY + 4);
        ctx.stroke();

        // Top cross-arm & rotating sheave wheels
        ctx.fillStyle = '#334155';
        ctx.fillRect(anchor.x - 18, anchor.baseY + 4, 36, 7);
        this.drawWheel(ctx, anchor.x - 11, anchor.baseY + 4, 6.5, sheaveAngle, '#f59e0b');
        this.drawWheel(ctx, anchor.x + 11, anchor.baseY + 4, 6.5, sheaveAngle, '#f59e0b');

        // Circuit latch status ring & visual feedback
        if (l.activated) {
          ctx.beginPath();
          ctx.arc(anchor.x, anchor.baseY + 8, 22, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        } else if (inRange || isHovered) {
          ctx.beginPath();
          ctx.arc(anchor.x, anchor.baseY + 8, 24, 0, Math.PI * 2);
          ctx.strokeStyle =
            state.latchStatus === 'LOCKED' && state.mechanismAligned
              ? 'rgba(52, 211, 153, 0.95)'
              : 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.fillStyle =
            state.latchStatus === 'LOCKED' && state.mechanismAligned ? '#34d399' : '#fde68a';
          ctx.font = '800 10px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            state.latchStatus === 'LOCKED' && state.mechanismAligned
              ? 'LATCH READY [E / CLICK]'
              : 'ALIGN TEMP & SWAY',
            anchor.x,
            anchor.baseY - 22
          );
        }

        if (l.feedback) {
          ctx.font = '800 11px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = l.feedback === 'SUCCESS' ? '#34d399' : '#f87171';
          ctx.fillText(
            l.feedback === 'SUCCESS' ? '✓ LATCH ENGAGED' : '✕ MISALIGNED',
            anchor.x,
            anchor.baseY - 36
          );
        }

        ctx.restore();
      });
    }

    drawCables(ctx, state) {
      const segments = 90;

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

      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = this.getCablePoint(t, state);
        if (i === 0) ctx.moveTo(p.x, p.y + 10);
        else ctx.lineTo(p.x, p.y + 10);
      }
      ctx.stroke();

      const markerCount = 16;
      for (let i = 0; i < markerCount; i++) {
        const tUpper = (i / markerCount + state.cablePhase) % 1;
        const pu = this.getCablePoint(tUpper, state);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(pu.x, pu.y, 2.2, 0, Math.PI * 2);
        ctx.fill();

        const tLower = 1 - ((i / markerCount + state.cablePhase) % 1);
        const pl = this.getCablePoint(tLower, state);
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(pl.x, pl.y + 10, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawReturnGondola(ctx, state) {
      const t = state.returnProgress !== undefined ? state.returnProgress : 0.85;
      const pos = this.getCablePoint(t, state);

      ctx.save();
      ctx.translate(pos.x, pos.y + 10);
      ctx.scale(0.75, 0.75);
      ctx.rotate(state.returnSwayAngle || 0);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 20);
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-16, 20, 32, 22, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.fillRect(-10, 25, 8, 8);
      ctx.fillRect(2, 25, 8, 8);
      ctx.restore();
    }

    drawStations(ctx, state) {
      const startPt = this.getCablePoint(0, state);
      const endPt = this.getCablePoint(1, state);

      this.drawStationTerminal(ctx, startPt.x, startPt.y, 'VALLEY', state.wheelAngle, state.gearAngle, false);
      this.drawStationTerminal(ctx, endPt.x, endPt.y, 'SUMMIT', state.wheelAngle, state.gearAngle, true);
    }

    drawStationTerminal(ctx, x, y, label, wheelAngle, gearAngle, isSummit) {
      ctx.save();
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = isSummit ? '#f59e0b' : '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - 38, y - 16, 76, 58, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.fillRect(x - 28, y + 24, 18, 10);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - 24, y + 42, 48, 34);

      this.drawWheel(ctx, x + 4, y + 4, 17, wheelAngle, '#f59e0b');
      this.drawGear(ctx, x + (isSummit ? -18 : 20), y + 24, 8.5, 8, -gearAngle, '#94a3b8');

      ctx.fillStyle = isSummit ? '#10b981' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(x - 28, y - 10, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isSummit ? '#fbbf24' : '#cbd5e1';
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - 22);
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

    drawMirrorPanel(ctx, state) {
      if (!state.mirror) return;
      const pos = this.getMirrorPos();
      const mastTopY = pos.y - 28;
      const m = state.mirror;

      ctx.save();
      // Heliostat support mast
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y + 18);
      ctx.lineTo(pos.x, mastTopY);
      ctx.stroke();

      // Base pedestal
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(pos.x - 14, pos.y + 14, 28, 8);

      // Reflected solar beam toward gondola when focused (45° or 90°)
      if (m.heatEffect > 0 && !m.rotating) {
        const gPos = this.getCablePoint(state.progress, state);
        const beamGrad = ctx.createLinearGradient(pos.x, mastTopY, gPos.x, gPos.y);
        beamGrad.addColorStop(0, `rgba(253, 224, 71, ${m.heatEffect > 8 ? 0.36 : 0.2})`);
        beamGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.strokeStyle = beamGrad;
        ctx.lineWidth = m.heatEffect > 8 ? 14 : 8;
        ctx.beginPath();
        ctx.moveTo(pos.x, mastTopY);
        ctx.lineTo(gPos.x, gPos.y);
        ctx.stroke();
      }

      // Rotating mirror panel (rotates smoothly in 45° steps)
      ctx.save();
      ctx.translate(pos.x, mastTopY);
      ctx.rotate((m.angle * Math.PI) / 180);

      // Backing frame
      ctx.fillStyle = '#334155';
      ctx.fillRect(-22, -4, 44, 6);
      // Reflective glass surface
      ctx.fillStyle = m.heatEffect > 0 ? '#fef08a' : '#7dd3fc';
      ctx.fillRect(-20, -7, 40, 3.5);
      ctx.restore();

      // Pivot hub
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(pos.x, mastTopY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Hover ring & angle label
      if (this.hoveredMirror) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, mastTopY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#fde68a';
      ctx.font = '800 10px "Cascadia Code", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`MIRROR: ${Math.round(m.angle)}°`, pos.x, mastTopY - 26);

      if (m.heatEffect !== 0) {
        ctx.fillStyle = m.heatEffect > 0 ? '#fbbf24' : '#38bdf8';
        ctx.font = '700 9px "Segoe UI", sans-serif';
        ctx.fillText(
          m.heatEffect > 0 ? `☀ +${m.heatEffect}°C/s` : `❄ ${m.heatEffect}°C/s`,
          pos.x,
          mastTopY - 38
        );
      }

      ctx.restore();
    }

    drawGondola(ctx, state) {
      const pos = this.getCablePoint(state.progress, state);
      const cableAngle = this.getCableAngle(state.progress, state);

      ctx.save();
      ctx.translate(pos.x, pos.y);

      const latchColor =
        state.latchStatus === 'LOCKED'
          ? '#10b981'
          : state.latchStatus === 'STRAINED'
          ? '#f59e0b'
          : '#ef4444';

      ctx.save();
      ctx.rotate(cableAngle);

      if (state.thermalInput !== 0) {
        ctx.fillStyle = state.thermalInput > 0 ? 'rgba(249, 115, 22, 0.35)' : 'rgba(56, 189, 248, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 2, 18, 0, Math.PI * 2);
        ctx.fill();
      }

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

      ctx.fillStyle = latchColor;
      ctx.beginPath();
      ctx.arc(0, 1, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.rotate(state.swayAngle);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(0, 24);
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-21, 24, 42, 30, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-16, 22, 32, 3.5);

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(-15, 30, 12, 11, 2);
      ctx.roundRect(3, 30, 12, 11, 2);
      ctx.fill();

      ctx.restore();
    }

    drawSparks(ctx, state) {
      if (!state.sparks || state.sparks.length === 0) return;
      ctx.save();
      state.sparks.forEach((sp) => {
        const anchor = this.getCablePoint(sp.tPos, state);
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color || '#fde047';
        ctx.beginPath();
        ctx.arc(anchor.x + sp.xOff, anchor.baseY + sp.yOff, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    /**
     * Renders the live Bimetallic Thermal Strip, Connecting Rod, Gear & Circuit Latch cutaway.
     */
    drawBimetallicInspector(ctx, state) {
      const boxW = 264;
      const boxH = 124;
      const x = 18;
      const y = 92;

      ctx.save();
      ctx.fillStyle = 'rgba(11, 19, 34, 0.88)';
      ctx.strokeStyle = state.circuitClosed ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.fillText('BIMETALLIC STRIP & GEAR LATCH', x + 12, y + 17);

      const anchorX = x + 26;
      const anchorY = y + 58;
      ctx.fillStyle = '#475569';
      ctx.fillRect(anchorX - 10, anchorY - 12, 12, 24);

      const stripLen = 104;
      const targetRad = (state.targetAngle * Math.PI) / 180;
      const targetTipX = anchorX + Math.cos(targetRad) * stripLen;
      const targetTipY = anchorY + Math.sin(targetRad) * stripLen;

      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(targetTipX + 6, targetTipY, 7, 0, Math.PI * 2);
      ctx.stroke();

      const rad = (state.bendingAngle * Math.PI) / 180;
      const tipX = anchorX + Math.cos(rad) * stripLen;
      const tipY = anchorY + Math.sin(rad) * stripLen;
      const ctrlX = anchorX + stripLen * 0.5;
      const ctrlY = anchorY + Math.sin(rad) * stripLen * 0.28;

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY - 2.5);
      ctx.quadraticCurveTo(ctrlX, ctrlY - 2.5, tipX, tipY - 2.5);
      ctx.stroke();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY + 2.5);
      ctx.quadraticCurveTo(ctrlX, ctrlY + 2.5, tipX, tipY + 2.5);
      ctx.stroke();

      // Connecting rod from strip tip to driven mechanical gear
      const gearX = x + 216;
      const gearY = y + 60;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(gearX, gearY);
      ctx.stroke();

      this.drawGear(ctx, gearX, gearY, 13, 10, state.gearAngle, state.circuitClosed ? '#10b981' : '#ef4444');

      ctx.fillStyle = state.circuitClosed ? '#34d399' : '#ef4444';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10px "Cascadia Code", monospace';
      ctx.fillText(
        `ANGLE: ${state.bendingAngle >= 0 ? '+' : ''}${state.bendingAngle.toFixed(1)}°  TGT: ${state.targetAngle >= 0 ? '+' : ''}${state.targetAngle.toFixed(1)}°`,
        x + 12,
        y + 108
      );
      ctx.fillStyle = state.circuitClosed ? '#34d399' : '#f87171';
      ctx.fillText(state.circuitClosed ? 'CLOSED' : 'OPEN', x + 206, y + 17);

      ctx.restore();
    }

    drawWindIndicator(ctx, w, state) {
      const boxW = 190;
      const boxH = 56;
      const x = w - boxW - 18;
      const y = 92;

      ctx.save();
      ctx.fillStyle = 'rgba(11, 19, 34, 0.86)';
      ctx.strokeStyle = state.mechanismAligned ? 'rgba(56, 189, 248, 0.45)' : 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      const kmh = Math.round(state.activeWind * 42);
      const arrow = state.windDirection > 0 ? '→' : '←';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '800 11px "Segoe UI", sans-serif';
      ctx.fillText(`CROSSWIND: ${arrow} ${kmh} km/h`, x + 12, y + 22);

      ctx.fillStyle = state.mechanismAligned ? '#34d399' : '#fbbf24';
      ctx.font = '700 10px "Cascadia Code", monospace';
      ctx.fillText(
        state.mechanismAligned ? 'ALIGNMENT: STEADY' : 'ALIGNMENT: SWAYING!',
        x + 12,
        y + 42
      );
      ctx.restore();
    }

    drawSnow(ctx, w, h, dt, state) {
      ctx.save();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
      const windDrift = state.windDirection * state.activeWind * 0.14;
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
