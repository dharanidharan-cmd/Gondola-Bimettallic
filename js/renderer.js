(function (global) {
  'use strict';

  /**
   * Responsive HTML5 Canvas 2D renderer supporting 1 or 2 separate cable lanes,
   * dual bimetallic thermal strips, interactive circuit latches, 45° mirror panels,
   * crosswind indicators, and guided Level 1 hints.
   */
  class TramwayRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.hoveredLatch = -1;
      this.hoveredMirror = -1;
      this.showEffects = true;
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

    getCablePoint(t, state, yShift = 0) {
      const marginX = Math.max(70, this.width * 0.08);
      const startX = marginX;
      const endX = this.width - marginX;
      const startY = this.height * (0.72 + yShift);
      const endY = this.height * (0.25 + yShift);

      const x = startX + (endX - startX) * t;
      const linearY = startY + (endY - startY) * t;

      const pylons = state.level.pylons || [0.5];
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
      const sag = Math.sin(localT * Math.PI) * (20 * spanLength + 7);
      const vibration = state.cableVibration * Math.sin(state.elapsed * 28 + t * 18);

      return {
        x,
        y: linearY + sag + vibration,
        baseY: linearY + sag
      };
    }

    getCableAngle(t, state, yShift = 0) {
      const dt = 0.004;
      const p1 = this.getCablePoint(Math.max(0, t - dt), state, yShift);
      const p2 = this.getCablePoint(Math.min(1, t + dt), state, yShift);
      return Math.atan2(p2.y - p1.y, p2.x - p1.x);
    }

    getMirrorPos(idx = 0) {
      return {
        x: this.width * (idx === 0 ? 0.18 : 0.34),
        y: this.height * (idx === 0 ? 0.78 : 0.74)
      };
    }

    hitTestMirror(x, y, state) {
      if (!state || !state.mirrors) return -1;
      for (let i = 0; i < state.mirrors.length; i++) {
        const m = this.getMirrorPos(i);
        const dx = x - m.x;
        const dy = y - (m.y - 26);
        if (dx * dx + dy * dy <= 34 * 34) return i;
      }
      return -1;
    }

    hitTestLatch(x, y, state) {
      if (!state || !state.latches) return -1;
      for (let i = 0; i < state.latches.length; i++) {
        const l = state.latches[i];
        const anchor = this.getCablePoint(l.pos, state, l.yShift);
        const dx = x - anchor.x;
        const dy = y - (anchor.baseY + 8);
        if (dx * dx + dy * dy <= 34 * 34) {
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

      // Draw each cable lane (1 in Level 1, 2 in Level 2)
      state.lanes.forEach((lane, idx) => {
        this.drawCables(ctx, state, lane.yShift, idx === state.activeLaneIndex);
        this.drawStations(ctx, state, lane.yShift, idx);
      });

      this.drawPylons(ctx, state);
      this.drawMirrorPanel(ctx, state);

      state.lanes.forEach((lane, idx) => {
        this.drawGondola(ctx, state, lane, idx === state.activeLaneIndex);
      });

      this.drawSparks(ctx, state);
      if (this.showEffects) {
        this.drawThermalParticles(ctx, state);
        this.drawSnow(ctx, w, h, dt, state);
      }

      if (showInspector) {
        this.drawBimetallicInspector(ctx, state);
        this.drawWindIndicator(ctx, w, state);
        if (state.level.guidedHint) {
          this.drawGuidedHint(ctx, w, state);
        }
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
        const p1 = this.getCablePoint(zone.start, state, 0);
        const p2 = this.getCablePoint(zone.end, state, 0);
        const cx = (p1.x + p2.x) * 0.5;
        const cy = (p1.y + p2.y) * 0.5;
        const radiusX = Math.max(36, (p2.x - p1.x) * 0.55);
        const radiusY = 85;

        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, radiusX);
        if (zone.type === 'cold') {
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        } else if (zone.type === 'heat') {
          grad.addColorStop(0, 'rgba(249, 115, 22, 0.28)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        } else {
          grad.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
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
        ctx.fillText(label, cx, cy - 52);
        ctx.restore();
      });
    }

    drawWindStreaks(ctx, w, h, dt, state) {
      const intensity = state.activeWind || 0.1;
      ctx.save();
      ctx.strokeStyle = `rgba(186, 230, 253, ${Math.min(0.45, intensity * 0.28)})`;
      ctx.lineWidth = 1.5;
      this.windStreaks.forEach((ws) => {
        ws.x += state.windDirection * ws.speed * (0.5 + intensity) * dt;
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
        const anchor = this.getCablePoint(l.pos, state, l.yShift);
        const lane = state.lanes[l.laneIndex];
        const baseY = Math.min(this.height * 0.92, anchor.baseY + 120);
        const isHovered = this.hoveredLatch === idx;
        const inRange = Math.abs(lane.progress - l.pos) <= 0.22;
        const sheaveAngle = state.wheelAngle + l.spinBoost * (l.boostTimer > 0 ? 1 : 0);

        ctx.save();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(anchor.x - 14, baseY);
        ctx.lineTo(anchor.x - 5, anchor.baseY + 8);
        ctx.moveTo(anchor.x + 14, baseY);
        ctx.lineTo(anchor.x + 5, anchor.baseY + 8);
        ctx.stroke();

        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#94a3b8';
        for (let i = 0; i < 4; i++) {
          const y1 = anchor.baseY + 12 + ((baseY - anchor.baseY - 12) * i) / 4;
          const y2 = anchor.baseY + 12 + ((baseY - anchor.baseY - 12) * (i + 1)) / 4;
          ctx.beginPath();
          ctx.moveTo(anchor.x - 6, y1);
          ctx.lineTo(anchor.x + 8, y2);
          ctx.moveTo(anchor.x + 6, y1);
          ctx.lineTo(anchor.x - 8, y2);
          ctx.stroke();
        }

        const gearX = anchor.x;
        const gearY = anchor.baseY + 22;
        this.drawGear(ctx, gearX, gearY, 8.5, 8, state.gearAngle, l.activated ? '#10b981' : '#64748b');

        const crankX = gearX + Math.cos(state.gearAngle) * 5;
        const crankY = gearY + Math.sin(state.gearAngle) * 5;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(crankX, crankY);
        ctx.lineTo(anchor.x + 11, anchor.baseY + 4);
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.fillRect(anchor.x - 18, anchor.baseY + 4, 36, 7);
        this.drawWheel(ctx, anchor.x - 11, anchor.baseY + 4, 6.5, sheaveAngle, '#f59e0b');
        this.drawWheel(ctx, anchor.x + 11, anchor.baseY + 4, 6.5, sheaveAngle, '#f59e0b');

        if (l.activated) {
          ctx.beginPath();
          ctx.arc(anchor.x, anchor.baseY + 8, 22, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.9)';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        } else if (inRange || isHovered) {
          ctx.beginPath();
          ctx.arc(anchor.x, anchor.baseY + 8, 24, 0, Math.PI * 2);
          const ready = lane.latchStatus === 'LOCKED' && state.mechanismAligned;
          ctx.strokeStyle = ready ? 'rgba(52, 211, 153, 0.95)' : 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.fillStyle = ready ? '#34d399' : '#fde68a';
          ctx.font = '800 10px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            ready ? `LATCH ${idx + 1} READY [E / CLICK]` : `LATCH ${idx + 1}: REACH ${lane.targetTemp}°C`,
            anchor.x,
            anchor.baseY - 22
          );
        }

        if (l.feedback) {
          ctx.font = '800 11px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle =
            l.feedback === 'SUCCESS' ? '#34d399' : l.feedback === 'SEQ' ? '#fbbf24' : '#f87171';
          const text =
            l.feedback === 'SUCCESS'
              ? '✓ LATCH ENGAGED'
              : l.feedback === 'SEQ'
              ? '⚠ ACTIVATE IN SEQUENCE'
              : '✕ MISALIGNED';
          ctx.fillText(text, anchor.x, anchor.baseY - 36);
        }

        ctx.restore();
      });
    }

    drawCables(ctx, state, yShift, isActive) {
      const segments = 90;

      ctx.save();
      ctx.strokeStyle = isActive ? '#e2e8f0' : '#94a3b8';
      ctx.lineWidth = isActive ? 2.8 : 2.0;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = this.getCablePoint(t, state, yShift);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = this.getCablePoint(t, state, yShift);
        if (i === 0) ctx.moveTo(p.x, p.y + 9);
        else ctx.lineTo(p.x, p.y + 9);
      }
      ctx.stroke();

      const markerCount = 14;
      for (let i = 0; i < markerCount; i++) {
        const tUpper = (i / markerCount + state.cablePhase) % 1;
        const pu = this.getCablePoint(tUpper, state, yShift);
        ctx.fillStyle = isActive ? '#f59e0b' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(pu.x, pu.y, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawStations(ctx, state, yShift, laneIdx) {
      const startPt = this.getCablePoint(0, state, yShift);
      const endPt = this.getCablePoint(1, state, yShift);
      const suffix = state.lanes.length > 1 ? ` L${laneIdx + 1}` : '';

      this.drawStationTerminal(ctx, startPt.x, startPt.y, `VALLEY${suffix}`, state.wheelAngle, state.gearAngle, false);
      this.drawStationTerminal(ctx, endPt.x, endPt.y, `SUMMIT${suffix}`, state.wheelAngle, state.gearAngle, true);
    }

    drawStationTerminal(ctx, x, y, label, wheelAngle, gearAngle, isSummit) {
      ctx.save();
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = isSummit ? '#f59e0b' : '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - 34, y - 14, 68, 50, 6);
      ctx.fill();
      ctx.stroke();

      this.drawWheel(ctx, x + 4, y + 4, 14, wheelAngle, '#f59e0b');
      this.drawGear(ctx, x + (isSummit ? -16 : 18), y + 20, 7.5, 8, -gearAngle, '#94a3b8');

      ctx.fillStyle = isSummit ? '#fbbf24' : '#cbd5e1';
      ctx.font = '800 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - 19);
      ctx.restore();
    }

    drawWheel(ctx, cx, cy, r, angle, rimColor) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawMirrorPanel(ctx, state) {
      if (!state.mirrors) return;
      state.mirrors.forEach((m, idx) => {
        const pos = this.getMirrorPos(idx);
        const mastTopY = pos.y - 28;
        const maxHeat = Math.max(...m.heatOutputs);
        const minHeat = Math.min(...m.heatOutputs);

        ctx.save();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y + 18);
        ctx.lineTo(pos.x, mastTopY);
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(pos.x - 14, pos.y + 14, 28, 8);

        // Reflected solar beam toward target lane when heating
        if (maxHeat > 0 && !m.rotating) {
          const targetIdx = m.heatOutputs.findIndex((v) => v === maxHeat);
          const targetLane = state.lanes[targetIdx] || state.lanes[0];
          const gPos = this.getCablePoint(targetLane.progress, state, targetLane.yShift);
          const beamGrad = ctx.createLinearGradient(pos.x, mastTopY, gPos.x, gPos.y);
          beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
          beamGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
          ctx.strokeStyle = beamGrad;
          ctx.lineWidth = 11;
          ctx.beginPath();
          ctx.moveTo(pos.x, mastTopY);
          ctx.lineTo(gPos.x, gPos.y);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(pos.x, mastTopY);
        ctx.rotate((m.angle * Math.PI) / 180);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-22, -4, 44, 6);
        ctx.fillStyle = maxHeat > 0 ? '#fef08a' : minHeat < 0 ? '#38bdf8' : '#7dd3fc';
        ctx.fillRect(-20, -7, 40, 3.5);
        ctx.restore();

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(pos.x, mastTopY, 4.5, 0, Math.PI * 2);
        ctx.fill();

        if (this.hoveredMirror === idx) {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pos.x, mastTopY, 28, 0, Math.PI * 2);
          ctx.stroke();
        }

        const label = state.mirrors.length > 1 ? `M${idx + 1}: ${Math.round(m.angle)}°` : `MIRROR: ${Math.round(m.angle)}°`;
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 10px "Cascadia Code", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, pos.x, mastTopY - 26);

        ctx.restore();
      });
    }

    drawGondola(ctx, state, lane, isActive) {
      const pos = this.getCablePoint(lane.progress, state, lane.yShift);
      const cableAngle = this.getCableAngle(lane.progress, state, lane.yShift);

      ctx.save();
      ctx.translate(pos.x, pos.y);

      const latchColor =
        lane.latchStatus === 'LOCKED'
          ? '#10b981'
          : lane.latchStatus === 'STRAINED'
          ? '#f59e0b'
          : '#ef4444';

      ctx.save();
      ctx.rotate(cableAngle);

      // Heating / cooling thermal glow around active gondola grip
      if (isActive && state.thermalInput !== 0) {
        ctx.fillStyle =
          state.thermalInput > 0 ? 'rgba(249, 115, 22, 0.42)' : 'rgba(56, 189, 248, 0.42)';
        ctx.beginPath();
        ctx.arc(0, 2, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      const bend = lane.latchStatus === 'UNLATCHED' ? 7 : lane.latchStatus === 'STRAINED' ? 2.5 : 0;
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

      ctx.rotate(lane.swayAngle);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(0, 22);
      ctx.stroke();

      ctx.fillStyle = isActive ? '#1e293b' : '#0f172a';
      ctx.strokeStyle = isActive ? '#f59e0b' : '#64748b';
      ctx.lineWidth = isActive ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(-20, 22, 40, 28, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isActive ? '#f59e0b' : '#64748b';
      ctx.fillRect(-15, 20, 30, 3);

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(-14, 27, 11, 10, 2);
      ctx.roundRect(3, 27, 11, 10, 2);
      ctx.fill();

      if (state.lanes.length > 1) {
        ctx.fillStyle = isActive ? '#fde047' : '#94a3b8';
        ctx.font = '800 9px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`L${lane.id}`, 0, 62);
      }

      if (state.powerups && state.powerups.windShield.timer > 0) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 32, 30, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawSparks(ctx, state) {
      if (!state.sparks || state.sparks.length === 0) return;
      ctx.save();
      state.sparks.forEach((sp) => {
        const anchor = this.getCablePoint(sp.tPos, state, sp.yShift || 0);
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color || '#fde047';
        ctx.beginPath();
        ctx.arc(anchor.x + sp.xOff, anchor.baseY + sp.yOff, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    drawThermalParticles(ctx, state) {
      if (!state.particles || state.particles.length === 0) return;
      ctx.save();
      state.particles.forEach((p) => {
        const anchor = this.getCablePoint(p.tPos, state, p.yShift || 0);
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.85;
        ctx.fillStyle = p.kind === 'heat' ? '#fb923c' : '#7dd3fc';
        ctx.beginPath();
        ctx.arc(anchor.x + p.xOff, anchor.y + p.yOff, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    drawBimetallicInspector(ctx, state) {
      const boxW = 276;
      const boxH = 56 + state.lanes.length * 64;
      const x = 18;
      const y = 92;

      ctx.save();
      ctx.fillStyle = 'rgba(11, 19, 34, 0.88)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.fillText('BIMETALLIC STRIPS & GEAR LATCHES', x + 12, y + 17);

      state.lanes.forEach((lane, idx) => {
        const rowY = y + 48 + idx * 66;
        const isActive = idx === state.activeLaneIndex;
        const anchorX = x + 28;
        const stripLen = 104;

        ctx.fillStyle = isActive ? '#fde047' : '#94a3b8';
        ctx.font = '800 9px "Segoe UI", sans-serif';
        ctx.fillText(`L${lane.id}${isActive ? ' [ACTIVE]' : ''}`, x + 12, rowY - 14);

        ctx.fillStyle = '#475569';
        ctx.fillRect(anchorX - 8, rowY - 10, 10, 20);

        const targetRad = (lane.targetAngle * Math.PI) / 180;
        const targetTipX = anchorX + Math.cos(targetRad) * stripLen;
        const targetTipY = rowY + Math.sin(targetRad) * stripLen;
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(targetTipX + 6, targetTipY, 6, 0, Math.PI * 2);
        ctx.stroke();

        const rad = (lane.bendingAngle * Math.PI) / 180;
        const tipX = anchorX + Math.cos(rad) * stripLen;
        const tipY = rowY + Math.sin(rad) * stripLen;
        const ctrlX = anchorX + stripLen * 0.5;
        const ctrlY = rowY + Math.sin(rad) * stripLen * 0.28;

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(anchorX, rowY - 2);
        ctx.quadraticCurveTo(ctrlX, ctrlY - 2, tipX, tipY - 2);
        ctx.stroke();

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(anchorX, rowY + 2);
        ctx.quadraticCurveTo(ctrlX, ctrlY + 2, tipX, tipY + 2);
        ctx.stroke();

        const gearX = x + 226;
        const gearY = rowY;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(gearX, gearY);
        ctx.stroke();

        this.drawGear(ctx, gearX, gearY, 11, 8, state.gearAngle, lane.circuitClosed ? '#10b981' : '#ef4444');

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 9.5px "Cascadia Code", monospace';
        ctx.fillText(
          `${lane.temperature.toFixed(1)}°C / TGT ${lane.targetTemp}°C (${lane.bendingAngle >= 0 ? '+' : ''}${lane.bendingAngle.toFixed(1)}°)`,
          x + 12,
          rowY + 26
        );
      });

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

    drawGuidedHint(ctx, w, state) {
      const lane = state.lanes[0];
      const latch = state.latches[0];
      let msg = 'STEP 1: Heat [W] or Cool [S] the strip to 22°C (±4.5°C)';
      if (lane.latchStatus === 'LOCKED' && Math.abs(lane.progress - latch.pos) > 0.22) {
        msg = 'STEP 2: Drive gondola [D / →] to the pylon latch!';
      } else if (lane.latchStatus === 'LOCKED') {
        msg = 'STEP 3: Press [E] or click the pylon latch to engage & complete Level 1!';
      }

      ctx.save();
      ctx.font = '700 12px "Segoe UI", sans-serif';
      const textW = ctx.measureText(msg).width + 28;
      const x = (w - textW) * 0.5;
      const y = 92;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, textW, 30, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.fillText(msg, w * 0.5, y + 19);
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
