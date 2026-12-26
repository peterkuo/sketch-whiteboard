'use strict';

// Pure deterministic hand-drawn sketchy geometry + Canvas2D & SVG dual renderer.
// Zero external dependencies; identical output across live board, SVG export, and PNG export.
const Sketch = (() => {
  const STROKE_PALETTE = ['#252c29', '#2f5646', '#2d567c', '#b84a39', '#9c6b1f', '#4c7361'];
  const FILL_PALETTE = ['transparent', '#f5efe0', '#e6eff6', '#e7f0ea', '#f7e8e4', '#f8f1d7'];
  const VALID_TYPES = new Set(['rect', 'diamond', 'ellipse', 'line', 'arrow', 'pen', 'text']);
  const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", "Noto Sans TC", "PingFang TC", sans-serif';

  // Fast deterministic PRNG (Mulberry32) so shapes never flicker during drag/zoom.
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashStr(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // Generate sketchy quadratic-bezier segment commands between two points.
  function roughLineOps(x1, y1, x2, y2, roughness, rand, doublePass = true) {
    const ops = [];
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.01) return ops;
    const r = Math.max(0, roughness || 0);
    if (r === 0) {
      ops.push({ t: 'M', x: x1, y: y1 }, { t: 'L', x: x2, y: y2 });
      return ops;
    }
    const maxOffset = Math.min(len * 0.06, 2.2 * r);
    const passes = doublePass ? 2 : 1;
    for (let p = 0; p < passes; p++) {
      const jitter = () => (rand() * 2 - 1) * maxOffset * (p === 0 ? 1 : 0.72);
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;
      const bow = (rand() * 2 - 1) * maxOffset * 0.9;
      const mx = (x1 + x2) / 2 + nx * bow;
      const my = (y1 + y2) / 2 + ny * bow;
      const sx = x1 + jitter() * 0.55;
      const sy = y1 + jitter() * 0.55;
      const ex = x2 + jitter() * 0.55;
      const ey = y2 + jitter() * 0.55;
      ops.push({ t: 'M', x: sx, y: sy }, { t: 'Q', cx: mx, cy: my, x: ex, y: ey });
    }
    return ops;
  }

  // Generate closed hand-drawn rounded rectangle polygon contour.
  function rectPolygon(x, y, w, h, r = 10) {
    const rx = Math.max(0, Math.min(r, Math.abs(w) / 4, Math.abs(h) / 4));
    if (rx < 1) {
      return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    }
    return [
      [x + rx, y], [x + w - rx, y],
      [x + w, y + rx], [x + w, y + h - rx],
      [x + w - rx, y + h], [x + rx, y + h],
      [x, y + h - rx], [x, y + rx]
    ];
  }

  function ellipsePoints(cx, cy, rx, ry, steps = 28, roughness = 0, rand = null) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const j = roughness > 0 && rand ? (rand() * 2 - 1) * 1.45 * roughness : 0;
      pts.push([cx + Math.cos(angle) * (rx + j), cy + Math.sin(angle) * (ry + j)]);
    }
    return pts;
  }

  // Smooth closed loop through polygon points via midpoints.
  function smoothClosedOps(pts) {
    if (pts.length < 3) return [];
    const ops = [];
    const last = pts[pts.length - 1];
    const first = pts[0];
    ops.push({ t: 'M', x: (last[0] + first[0]) / 2, y: (last[1] + first[1]) / 2 });
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const next = pts[(i + 1) % pts.length];
      ops.push({ t: 'Q', cx: p[0], cy: p[1], x: (p[0] + next[0]) / 2, y: (p[1] + next[1]) / 2 });
    }
    ops.push({ t: 'Z' });
    return ops;
  }

  function smoothOpenOps(pts) {
    if (pts.length === 0) return [];
    if (pts.length === 1) return [{ t: 'M', x: pts[0][0], y: pts[0][1] }, { t: 'L', x: pts[0][0] + 0.1, y: pts[0][1] + 0.1 }];
    if (pts.length === 2) return [{ t: 'M', x: pts[0][0], y: pts[0][1] }, { t: 'L', x: pts[1][0], y: pts[1][1] }];
    const ops = [{ t: 'M', x: pts[0][0], y: pts[0][1] }];
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ops.push({ t: 'Q', cx: pts[i][0], cy: pts[i][1], x: mx, y: my });
    }
    const last = pts[pts.length - 1];
    ops.push({ t: 'L', x: last[0], y: last[1] });
    return ops;
  }

  function opsToSvgPath(ops) {
    return ops.map(op => {
      if (op.t === 'M') return `M${op.x.toFixed(1)} ${op.y.toFixed(1)}`;
      if (op.t === 'L') return `L${op.x.toFixed(1)} ${op.y.toFixed(1)}`;
      if (op.t === 'Q') return `Q${op.cx.toFixed(1)} ${op.cy.toFixed(1)} ${op.x.toFixed(1)} ${op.y.toFixed(1)}`;
      return 'Z';
    }).join(' ');
  }

  function traceOpsCanvas(ctx, ops) {
    ctx.beginPath();
    for (const op of ops) {
      if (op.t === 'M') ctx.moveTo(op.x, op.y);
      else if (op.t === 'L') ctx.lineTo(op.x, op.y);
      else if (op.t === 'Q') ctx.quadraticCurveTo(op.cx, op.cy, op.x, op.y);
      else if (op.t === 'Z') ctx.closePath();
    }
  }

  function getShapeBounds(el) {
    if (el.type === 'pen' || el.type === 'line' || el.type === 'arrow') {
      if (el.points && el.points.length) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const [px, py] of el.points) {
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
        }
        return { x: el.x + minX, y: el.y + minY, w: Math.max(2, maxX - minX), h: Math.max(2, maxY - minY) };
      }
      const x1 = Math.min(el.x, el.x + (el.w || 0));
      const y1 = Math.min(el.y, el.y + (el.h || 0));
      return { x: x1, y: y1, w: Math.max(2, Math.abs(el.w || 0)), h: Math.max(2, Math.abs(el.h || 0)) };
    }
    if (el.type === 'text') {
      const fs = el.fontSize || 20;
      const lines = String(el.text || ' ').split('\n');
      const estW = Math.max(40, ...lines.map(l => measureTextApprox(l, fs)));
      const estH = Math.max(fs * 1.4, lines.length * fs * 1.32);
      return { x: el.x, y: el.y, w: Math.max(el.w || 0, estW + 12), h: Math.max(el.h || 0, estH + 6) };
    }
    const x = el.w >= 0 ? el.x : el.x + el.w;
    const y = el.h >= 0 ? el.y : el.y + el.h;
    return { x, y, w: Math.abs(el.w), h: Math.abs(el.h) };
  }

  function measureTextApprox(line, fs) {
    let w = 0;
    for (const ch of String(line || '')) {
      w += ch.charCodeAt(0) > 255 ? fs * 1.02 : fs * 0.56;
    }
    return w;
  }

  function shapeAnchorPoint(el, towardX, towardY) {
    const b = getShapeBounds(el);
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const dx = towardX - cx;
    const dy = towardY - cy;
    const len = Math.hypot(dx, dy);
    if (len < 1) return { x: cx, y: b.y + b.h };
    const ux = dx / len;
    const uy = dy / len;
    if (el.type === 'ellipse') {
      const rx = b.w / 2;
      const ry = b.h / 2;
      const denom = Math.hypot(ux / Math.max(rx, 1), uy / Math.max(ry, 1));
      const t = denom > 0 ? 1 / denom : 0;
      return { x: cx + ux * (t + 5), y: cy + uy * (t + 5) };
    }
    if (el.type === 'diamond') {
      const rx = Math.max(b.w / 2, 1);
      const ry = Math.max(b.h / 2, 1);
      const t = 1 / (Math.abs(ux) / rx + Math.abs(uy) / ry);
      return { x: cx + ux * (t + 6), y: cy + uy * (t + 6) };
    }
    // Rect / text box intersection
    const hx = Math.max(b.w / 2, 1) + 5;
    const hy = Math.max(b.h / 2, 1) + 5;
    const tx = Math.abs(ux) > 1e-4 ? hx / Math.abs(ux) : Infinity;
    const ty = Math.abs(uy) > 1e-4 ? hy / Math.abs(uy) : Infinity;
    const t = Math.min(tx, ty);
    return { x: cx + ux * t, y: cy + uy * t };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-5) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function findSnapTarget(elements, wx, wy, excludeId, threshold = 24) {
    let best = null;
    let bestDist = threshold;
    for (let i = elements.length - 1; i >= 0; i--) {
      const el = elements[i];
      if (el.id === excludeId || el.type === 'line' || el.type === 'arrow' || el.type === 'pen') continue;
      const b = getShapeBounds(el);
      const dx = Math.max(b.x - wx, 0, wx - (b.x + b.w));
      const dy = Math.max(b.y - wy, 0, wy - (b.y + b.h));
      const d = Math.hypot(dx, dy);
      if (d <= bestDist) {
        bestDist = d;
        best = el;
      }
    }
    return best;
  }

  function resolveArrowEndpoints(el, mapById) {
    let x1 = el.x;
    let y1 = el.y;
    let x2 = el.x + (el.w || 0);
    let y2 = el.y + (el.h || 0);
    const startTarget = el.startBinding && mapById.get(el.startBinding);
    const endTarget = el.endBinding && mapById.get(el.endBinding);
    const startCenter = startTarget ? (() => { const b = getShapeBounds(startTarget); return [b.x + b.w / 2, b.y + b.h / 2]; })() : [x1, y1];
    const endCenter = endTarget ? (() => { const b = getShapeBounds(endTarget); return [b.x + b.w / 2, b.y + b.h / 2]; })() : [x2, y2];
    if (startTarget) {
      const pt = shapeAnchorPoint(startTarget, endCenter[0], endCenter[1]);
      x1 = pt.x; y1 = pt.y;
    }
    if (endTarget) {
      const pt = shapeAnchorPoint(endTarget, startCenter[0], startCenter[1]);
      x2 = pt.x; y2 = pt.y;
    }
    return { x1, y1, x2, y2 };
  }

  function buildElementGeometry(el, mapById) {
    const rand = rng(el.seed || hashStr(el.id));
    const rough = el.roughness ?? 1;
    let fillOps = null;
    let strokeOps = [];
    let labelPos = null;

    if (el.type === 'rect') {
      const b = getShapeBounds(el);
      const r = Math.min(12, b.w / 5, b.h / 5);
      if (el.fill && el.fill !== 'transparent') {
        fillOps = smoothClosedOps(rectPolygon(b.x, b.y, b.w, b.h, r));
      }
      if (rough === 0) {
        strokeOps = smoothClosedOps(rectPolygon(b.x, b.y, b.w, b.h, r));
      } else {
        const corners = [
          [b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]
        ];
        for (let i = 0; i < 4; i++) {
          const p1 = corners[i];
          const p2 = corners[(i + 1) % 4];
          strokeOps.push(...roughLineOps(p1[0], p1[1], p2[0], p2[1], rough, rand, true));
        }
      }
      labelPos = { x: b.x + b.w / 2, y: b.y + b.h / 2, maxW: Math.max(24, b.w - 18) };
    } else if (el.type === 'diamond') {
      const b = getShapeBounds(el);
      const pts = [
        [b.x + b.w / 2, b.y],
        [b.x + b.w, b.y + b.h / 2],
        [b.x + b.w / 2, b.y + b.h],
        [b.x, b.y + b.h / 2]
      ];
      if (el.fill && el.fill !== 'transparent') {
        fillOps = [{ t: 'M', x: pts[0][0], y: pts[0][1] },
          { t: 'L', x: pts[1][0], y: pts[1][1] },
          { t: 'L', x: pts[2][0], y: pts[2][1] },
          { t: 'L', x: pts[3][0], y: pts[3][1] },
          { t: 'Z' }];
      }
      if (rough === 0) {
        strokeOps = [{ t: 'M', x: pts[0][0], y: pts[0][1] },
          { t: 'L', x: pts[1][0], y: pts[1][1] },
          { t: 'L', x: pts[2][0], y: pts[2][1] },
          { t: 'L', x: pts[3][0], y: pts[3][1] },
          { t: 'Z' }];
      } else {
        for (let i = 0; i < 4; i++) {
          strokeOps.push(...roughLineOps(pts[i][0], pts[i][1], pts[(i + 1) % 4][0], pts[(i + 1) % 4][1], rough, rand, true));
        }
      }
      labelPos = { x: b.x + b.w / 2, y: b.y + b.h / 2, maxW: Math.max(24, b.w * 0.58) };
    } else if (el.type === 'ellipse') {
      const b = getShapeBounds(el);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const rx = Math.max(2, b.w / 2);
      const ry = Math.max(2, b.h / 2);
      if (el.fill && el.fill !== 'transparent') {
        fillOps = smoothClosedOps(ellipsePoints(cx, cy, rx, ry, 28, rough * 0.4, rand));
      }
      strokeOps = smoothClosedOps(ellipsePoints(cx, cy, rx, ry, 28, rough * 0.55, rand));
      if (rough > 0) {
        strokeOps.push(...smoothClosedOps(ellipsePoints(cx, cy, rx, ry, 24, rough * 0.7, rand)));
      }
      labelPos = { x: cx, y: cy, maxW: Math.max(24, b.w * 0.74) };
    } else if (el.type === 'line' || el.type === 'arrow') {
      const { x1, y1, x2, y2 } = resolveArrowEndpoints(el, mapById);
      strokeOps.push(...roughLineOps(x1, y1, x2, y2, rough, rand, rough > 0));
      if (el.type === 'arrow') {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(10, Math.min(20, Math.hypot(x2 - x1, y2 - y1) * 0.25));
        const a1 = angle + Math.PI * 0.82;
        const a2 = angle - Math.PI * 0.82;
        strokeOps.push(...roughLineOps(x2, y2, x2 + Math.cos(a1) * headLen, y2 + Math.sin(a1) * headLen, rough * 0.6, rand, false));
        strokeOps.push(...roughLineOps(x2, y2, x2 + Math.cos(a2) * headLen, y2 + Math.sin(a2) * headLen, rough * 0.6, rand, false));
      }
      labelPos = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 12, maxW: 160, isConnectorLabel: true };
    } else if (el.type === 'pen') {
      const absPts = (el.points || []).map(([px, py]) => [el.x + px, el.y + py]);
      strokeOps = smoothOpenOps(absPts);
    } else if (el.type === 'text') {
      const b = getShapeBounds(el);
      labelPos = { x: b.x + b.w / 2, y: b.y + b.h / 2, maxW: Math.max(40, b.w) };
    }
    return { fillOps, strokeOps, labelPos };
  }

  function wrapLabel(text, maxW, fs) {
    const paragraphs = String(text || '').split('\n');
    const lines = [];
    for (const para of paragraphs) {
      if (!para.length) { lines.push(''); continue; }
      let line = '';
      for (const ch of para) {
        const next = line + ch;
        if (measureTextApprox(next, fs) > maxW && line.length > 0) {
          if (ch === ' ') {
            lines.push(line);
            line = '';
            continue;
          }
          const lastSpace = line.lastIndexOf(' ');
          if (lastSpace > 0 && lastSpace > line.length - 10) {
            lines.push(line.slice(0, lastSpace));
            line = line.slice(lastSpace + 1) + ch;
          } else {
            lines.push(line);
            line = ch;
          }
        } else {
          line = next;
        }
      }
      if (line.length) lines.push(line);
    }
    return lines;
  }

  function drawElementCanvas(ctx, el, mapById, paperColor = '#f7f5ef') {
    const { fillOps, strokeOps, labelPos } = buildElementGeometry(el, mapById);
    const sw = el.strokeWidth || 2;
    const strokeColor = el.stroke || STROKE_PALETTE[0];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (fillOps) {
      traceOpsCanvas(ctx, fillOps);
      ctx.fillStyle = el.fill;
      ctx.fill();
    }
    if (strokeOps.length) {
      traceOpsCanvas(ctx, strokeOps);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = el.type === 'pen' ? sw * 1.15 : sw;
      if (el.strokeStyle === 'dashed') ctx.setLineDash([sw * 3.4, sw * 2.6]);
      else ctx.setLineDash([]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (el.text && el.text.trim() && labelPos) {
      const fs = el.fontSize || 18;
      const lines = wrapLabel(el.text, labelPos.maxW, fs);
      const lh = fs * 1.3;
      const totalH = lines.length * lh;
      ctx.font = `${el.type === 'text' ? 500 : 600} ${fs}px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (labelPos.isConnectorLabel) {
        const boxW = Math.max(...lines.map(l => ctx.measureText(l).width)) + 10;
        ctx.fillStyle = paperColor;
        ctx.fillRect(labelPos.x - boxW / 2, labelPos.y - totalH / 2 - 2, boxW, totalH + 4);
      }

      ctx.fillStyle = el.type === 'text' ? strokeColor : '#252c29';
      lines.forEach((line, idx) => {
        ctx.fillText(line, labelPos.x, labelPos.y - totalH / 2 + lh * (idx + 0.5));
      });
    }
    ctx.restore();
  }

  function hitTestElement(el, wx, wy, mapById, pad = 10) {
    if (el.type === 'line' || el.type === 'arrow') {
      const { x1, y1, x2, y2 } = resolveArrowEndpoints(el, mapById);
      return distToSegment(wx, wy, x1, y1, x2, y2) <= pad + (el.strokeWidth || 2);
    }
    if (el.type === 'pen') {
      const pts = el.points || [];
      for (let i = 0; i < pts.length - 1; i++) {
        if (distToSegment(wx, wy, el.x + pts[i][0], el.y + pts[i][1], el.x + pts[i + 1][0], el.y + pts[i + 1][1]) <= pad + (el.strokeWidth || 2)) {
          return true;
        }
      }
      if (pts.length === 1) {
        return Math.hypot(wx - (el.x + pts[0][0]), wy - (el.y + pts[0][1])) <= pad + 4;
      }
      return false;
    }
    const b = getShapeBounds(el);
    return wx >= b.x - pad && wx <= b.x + b.w + pad && wy >= b.y - pad && wy <= b.y + b.h + pad;
  }

  function computeBoardBounds(elements, mapById, padding = 36) {
    if (!elements.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const el of elements) {
      if (el.type === 'line' || el.type === 'arrow') {
        const { x1, y1, x2, y2 } = resolveArrowEndpoints(el, mapById);
        minX = Math.min(minX, x1, x2);
        minY = Math.min(minY, y1, y2);
        maxX = Math.max(maxX, x1, x2);
        maxY = Math.max(maxY, y1, y2);
      } else {
        const b = getShapeBounds(el);
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.w);
        maxY = Math.max(maxY, b.y + b.h);
      }
    }
    return {
      x: minX - padding,
      y: minY - padding,
      w: Math.max(120, maxX - minX + padding * 2),
      h: Math.max(90, maxY - minY + padding * 2)
    };
  }

  function escapeXml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
  }

  function exportSvgString(elements, { transparent = true, paperColor = '#f7f5ef', padding = 36 } = {}) {
    const mapById = new Map(elements.map(e => [e.id, e]));
    const bounds = computeBoardBounds(elements, mapById, padding);
    if (!bounds) return null;
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds.x.toFixed(1)} ${bounds.y.toFixed(1)} ${bounds.w.toFixed(1)} ${bounds.h.toFixed(1)}" width="${Math.ceil(bounds.w)}" height="${Math.ceil(bounds.h)}">`
    ];
    if (!transparent) {
      parts.push(`  <rect x="${bounds.x.toFixed(1)}" y="${bounds.y.toFixed(1)}" width="${bounds.w.toFixed(1)}" height="${bounds.h.toFixed(1)}" fill="${escapeXml(paperColor)}"/>`);
    }
    for (const el of elements) {
      const { fillOps, strokeOps, labelPos } = buildElementGeometry(el, mapById);
      const sw = el.strokeWidth || 2;
      const strokeColor = el.stroke || STROKE_PALETTE[0];
      const dashAttr = el.strokeStyle === 'dashed' ? ` stroke-dasharray="${(sw * 3.4).toFixed(1)} ${(sw * 2.6).toFixed(1)}"` : '';
      if (fillOps) {
        parts.push(`  <path d="${opsToSvgPath(fillOps)}" fill="${escapeXml(el.fill)}" stroke="none"/>`);
      }
      if (strokeOps.length) {
        const effW = el.type === 'pen' ? (sw * 1.15).toFixed(1) : sw.toFixed(1);
        parts.push(`  <path d="${opsToSvgPath(strokeOps)}" fill="none" stroke="${escapeXml(strokeColor)}" stroke-width="${effW}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}/>`);
      }
      if (el.text && el.text.trim() && labelPos) {
        const fs = el.fontSize || 18;
        const lines = wrapLabel(el.text, labelPos.maxW, fs);
        const lh = fs * 1.3;
        const totalH = lines.length * lh;
        if (labelPos.isConnectorLabel && !transparent) {
          const maxLineW = Math.max(...lines.map(l => measureTextApprox(l, fs))) + 10;
          parts.push(`  <rect x="${(labelPos.x - maxLineW / 2).toFixed(1)}" y="${(labelPos.y - totalH / 2 - 2).toFixed(1)}" width="${maxLineW.toFixed(1)}" height="${(totalH + 4).toFixed(1)}" fill="${escapeXml(paperColor)}"/>`);
        }
        const weight = el.type === 'text' ? 500 : 600;
        const fill = el.type === 'text' ? strokeColor : '#252c29';
        const tspans = lines.map((line, idx) => {
          const ly = labelPos.y - totalH / 2 + lh * (idx + 0.5);
          return `<tspan x="${labelPos.x.toFixed(1)}" y="${ly.toFixed(1)}">${escapeXml(line)}</tspan>`;
        }).join('');
        parts.push(`  <text font-family='${escapeXml(FONT_FAMILY)}' font-size="${fs}" font-weight="${weight}" fill="${escapeXml(fill)}" text-anchor="middle" dominant-baseline="central">${tspans}</text>`);
      }
    }
    parts.push('</svg>');
    return parts.join('\n');
  }

  function exportPngBlob(elements, { transparent = true, paperColor = '#f7f5ef', padding = 36, scale = 2 } = {}) {
    const mapById = new Map(elements.map(e => [e.id, e]));
    const bounds = computeBoardBounds(elements, mapById, padding);
    if (!bounds) return Promise.resolve(null);
    // Cap pixel dimensions safely for iOS Safari canvas memory limits (<= 4096 edge, <= 12MP total).
    const maxEdge = 4096;
    const maxArea = 12000000;
    let effScale = scale;
    effScale = Math.min(effScale, maxEdge / bounds.w, maxEdge / bounds.h);
    if (bounds.w * effScale * bounds.h * effScale > maxArea) {
      effScale = Math.sqrt(maxArea / (bounds.w * bounds.h));
    }
    effScale = Math.max(0.5, effScale);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(bounds.w * effScale));
    canvas.height = Math.max(1, Math.ceil(bounds.h * effScale));
    const ctx = canvas.getContext('2d');
    if (!transparent) {
      ctx.fillStyle = paperColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(effScale, effScale);
    ctx.translate(-bounds.x, -bounds.y);
    for (const el of elements) {
      drawElementCanvas(ctx, el, mapById, transparent ? 'rgba(247,245,239,0)' : paperColor);
    }
    return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
  }

  function sanitizeColor(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const s = val.trim();
    if (s === 'transparent' || /^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
    return fallback;
  }

  function sanitizeElement(raw) {
    if (!raw || typeof raw !== 'object' || !VALID_TYPES.has(raw.type)) return null;
    const num = (v, fb = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-50000, Math.min(50000, v)) : fb);
    const clean = {
      id: typeof raw.id === 'string' && raw.id.length <= 64 ? raw.id : 'el_' + Math.random().toString(36).slice(2, 10),
      type: raw.type,
      x: num(raw.x, 0),
      y: num(raw.y, 0),
      w: num(raw.w, raw.type === 'line' || raw.type === 'arrow' ? 80 : 120),
      h: num(raw.h, raw.type === 'line' || raw.type === 'arrow' ? 0 : 60),
      stroke: sanitizeColor(raw.stroke, STROKE_PALETTE[0]),
      fill: sanitizeColor(raw.fill, 'transparent'),
      strokeWidth: [2, 3.5, 5.5].includes(Number(raw.strokeWidth)) ? Number(raw.strokeWidth) : 2,
      strokeStyle: raw.strokeStyle === 'dashed' ? 'dashed' : 'solid',
      roughness: [0, 1, 2].includes(Number(raw.roughness)) ? Number(raw.roughness) : 1,
      fontSize: [16, 20, 28].includes(Number(raw.fontSize)) ? Number(raw.fontSize) : 18,
      text: typeof raw.text === 'string' ? raw.text.slice(0, 600) : '',
      seed: Number.isFinite(Number(raw.seed)) ? (Number(raw.seed) >>> 0) : hashStr(raw.id)
    };
    if (typeof raw.startBinding === 'string' && raw.startBinding.length <= 64) clean.startBinding = raw.startBinding;
    if (typeof raw.endBinding === 'string' && raw.endBinding.length <= 64) clean.endBinding = raw.endBinding;
    if (raw.type === 'pen' && Array.isArray(raw.points)) {
      clean.points = raw.points.slice(0, 2000)
        .filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
        .map(p => [Math.max(-20000, Math.min(20000, p[0])), Math.max(-20000, Math.min(20000, p[1]))]);
      if (!clean.points.length) return null;
    }
    return clean;
  }

  function sanitizeBoardPayload(parsed) {
    if (!parsed || typeof parsed !== 'object') return null;
    const rawList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.elements) ? parsed.elements : null);
    if (!rawList) return null;
    const elements = rawList.slice(0, 800).map(sanitizeElement).filter(Boolean);
    const idSet = new Set(elements.map(e => e.id));
    for (const el of elements) {
      if (el.startBinding && !idSet.has(el.startBinding)) delete el.startBinding;
      if (el.endBinding && !idSet.has(el.endBinding)) delete el.endBinding;
    }
    return {
      elements,
      grid: typeof parsed.grid === 'boolean' ? parsed.grid : true,
      snap: typeof parsed.snap === 'boolean' ? parsed.snap : false,
      isSample: parsed.isSample === true
    };
  }

  return {
    STROKE_PALETTE,
    FILL_PALETTE,
    FONT_FAMILY,
    hashStr,
    getShapeBounds,
    shapeAnchorPoint,
    resolveArrowEndpoints,
    findSnapTarget,
    hitTestElement,
    computeBoardBounds,
    drawElementCanvas,
    exportSvgString,
    exportPngBlob,
    sanitizeElement,
    sanitizeBoardPayload
  };
})();

if (typeof module !== 'undefined') module.exports = { Sketch };
