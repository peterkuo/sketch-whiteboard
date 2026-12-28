'use strict';

const el = id => document.getElementById(id);
const STORAGE_LANG_KEY = 'sketch-whiteboard.language';
const STORAGE_BOARD_KEY = 'sketch-whiteboard.board.v1';
const GRID_SIZE = 24;
const MAX_HISTORY = 60;
const PAPER_COLOR = '#f7f5ef';

// Global flag read by site.js canApplyUpdate() so updates never discard active work.
let boardDirty = false;

const languageSelect = el('language');
const helpDialog = el('helpDialog');
const exportDialog = el('exportDialog');
const stylePanel = el('stylePanel');
const stage = el('stage');
const canvas = el('board');
const ctx = canvas.getContext('2d');
const inlineEditor = el('inlineEditor');
const toast = el('toast');

let toastTimer = 0;
function showToast(message, durationMs = 2000) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = String(message ?? '');
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, durationMs);
}

// Language setup (follows webapp-kit priority: ?lang > saved > primary browser > en)
let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(STORAGE_LANG_KEY)); } catch {}
el('version').textContent = RELEASE + ' · Beta';
languageSelect.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) {
  languageSelect.add(new Option(text.name, code));
}

function activeLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function ui() {
  return getUI(activeLang());
}

// Core board state
const state = {
  elements: [],
  selectedIds: new Set(),
  tool: 'select',
  grid: true,
  snap: false,
  isSample: true,
  view: { x: 0, y: 0, zoom: 1 },
  style: {
    stroke: Sketch.STROKE_PALETTE[0],
    fill: 'transparent',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    fontSize: 20
  }
};

let undoStack = [];
let redoStack = [];
let saveTimer = 0;
let rafId = 0;
let stageW = 1000;
let stageH = 600;
let dpr = 1;
let idCounter = 1;

// Interaction state
let interaction = null; // { mode, ... }
let spaceHeld = false;
let snapHoverTarget = null;
let editingId = null;
let lastTapTime = 0;
let lastTapPos = { x: 0, y: 0 };
const activePointers = new Map();
let pinchState = null;

function nextId() {
  idCounter += 1;
  return 's' + Date.now().toString(36) + '_' + idCounter.toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

function cloneElements(list = state.elements) {
  return list.map(item => ({
    ...item,
    points: item.points ? item.points.map(p => [p[0], p[1]]) : undefined
  }));
}

function snapVal(v) {
  return state.snap ? Math.round(v / GRID_SIZE) * GRID_SIZE : v;
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - state.view.x) / state.view.zoom,
    y: (sy - state.view.y) / state.view.zoom
  };
}

function worldToScreen(wx, wy) {
  return {
    x: wx * state.view.zoom + state.view.x,
    y: wy * state.view.zoom + state.view.y
  };
}

function elementMap() {
  return new Map(state.elements.map(e => [e.id, e]));
}

function buildSampleElements(t, vertical = false) {
  if (vertical) {
    return [
      {
        id: 'sample_idea', type: 'rect', x: 96, y: 20, w: 156, h: 66,
        stroke: '#252c29', fill: '#f5efe0', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 20, text: t.sampleIdea, seed: 101
      },
      {
        id: 'sample_sketch', type: 'rect', x: 88, y: 132, w: 172, h: 66,
        stroke: '#2f5646', fill: '#e7f0ea', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 20, text: t.sampleSketch, seed: 202
      },
      {
        id: 'sample_decision', type: 'diamond', x: 98, y: 244, w: 152, h: 106,
        stroke: '#2d567c', fill: '#e6eff6', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 20, text: t.sampleDecision, seed: 303
      },
      {
        id: 'sample_ship', type: 'ellipse', x: 100, y: 398, w: 148, h: 68,
        stroke: '#2f5646', fill: '#e7f0ea', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 20, text: t.sampleShip, seed: 404
      },
      {
        id: 'sample_a1', type: 'arrow', x: 174, y: 86, w: 0, h: 46,
        stroke: '#252c29', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 16, text: '', seed: 501,
        startBinding: 'sample_idea', endBinding: 'sample_sketch'
      },
      {
        id: 'sample_a2', type: 'arrow', x: 174, y: 198, w: 0, h: 46,
        stroke: '#252c29', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 16, text: '', seed: 502,
        startBinding: 'sample_sketch', endBinding: 'sample_decision'
      },
      {
        id: 'sample_a3', type: 'arrow', x: 174, y: 350, w: 0, h: 48,
        stroke: '#2f5646', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, fontSize: 16, text: t.sampleYes, seed: 503,
        startBinding: 'sample_decision', endBinding: 'sample_ship'
      },
      {
        id: 'sample_loop_line', type: 'line', x: 250, y: 297, w: 46, h: 0,
        stroke: '#b84a39', fill: 'transparent', strokeWidth: 2, strokeStyle: 'dashed',
        roughness: 1, fontSize: 16, text: '', seed: 601
      },
      {
        id: 'sample_loop_horiz', type: 'line', x: 296, y: 297, w: 0, h: -132,
        stroke: '#b84a39', fill: 'transparent', strokeWidth: 2, strokeStyle: 'dashed',
        roughness: 1, fontSize: 16, text: t.sampleLoop, seed: 602
      },
      {
        id: 'sample_loop_up', type: 'arrow', x: 296, y: 165, w: -36, h: 0,
        stroke: '#b84a39', fill: 'transparent', strokeWidth: 2, strokeStyle: 'dashed',
        roughness: 1, fontSize: 16, text: '', seed: 603,
        endBinding: 'sample_sketch'
      },
      {
        id: 'sample_note', type: 'text', x: 24, y: 492, w: 300, h: 36,
        stroke: '#5a645f', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 0, fontSize: 16, text: t.sampleNote, seed: 701
      }
    ];
  }
  return [
    {
      id: 'sample_idea', type: 'rect', x: 60, y: 120, w: 144, h: 72,
      stroke: '#252c29', fill: '#f5efe0', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 20, text: t.sampleIdea, seed: 101
    },
    {
      id: 'sample_sketch', type: 'rect', x: 268, y: 120, w: 164, h: 72,
      stroke: '#2f5646', fill: '#e7f0ea', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 20, text: t.sampleSketch, seed: 202
    },
    {
      id: 'sample_decision', type: 'diamond', x: 498, y: 98, w: 148, h: 116,
      stroke: '#2d567c', fill: '#e6eff6', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 20, text: t.sampleDecision, seed: 303
    },
    {
      id: 'sample_ship', type: 'ellipse', x: 716, y: 118, w: 146, h: 76,
      stroke: '#2f5646', fill: '#e7f0ea', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 20, text: t.sampleShip, seed: 404
    },
    {
      id: 'sample_a1', type: 'arrow', x: 204, y: 156, w: 64, h: 0,
      stroke: '#252c29', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 16, text: '', seed: 501,
      startBinding: 'sample_idea', endBinding: 'sample_sketch'
    },
    {
      id: 'sample_a2', type: 'arrow', x: 432, y: 156, w: 66, h: 0,
      stroke: '#252c29', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 16, text: '', seed: 502,
      startBinding: 'sample_sketch', endBinding: 'sample_decision'
    },
    {
      id: 'sample_a3', type: 'arrow', x: 646, y: 156, w: 70, h: 0,
      stroke: '#2f5646', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 1, fontSize: 16, text: t.sampleYes, seed: 503,
      startBinding: 'sample_decision', endBinding: 'sample_ship'
    },
    {
      id: 'sample_loop_line', type: 'line', x: 572, y: 214, w: 0, h: 66,
      stroke: '#b84a39', fill: 'transparent', strokeWidth: 2, strokeStyle: 'dashed',
      roughness: 1, fontSize: 16, text: '', seed: 601
    },
    {
      id: 'sample_loop_horiz', type: 'line', x: 572, y: 280, w: -222, h: 0,
      stroke: '#b84a39', fill: 'transparent', strokeWidth: 2, strokeStyle: 'dashed',
      roughness: 1, fontSize: 16, text: t.sampleLoop, seed: 602
    },
    {
      id: 'sample_loop_up', type: 'arrow', x: 350, y: 280, w: 0, h: -88,
      stroke: '#b84a39', fill: 'transparent', strokeWidth: 2, strokeStyle: 'dashed',
      roughness: 1, fontSize: 16, text: '', seed: 603,
      endBinding: 'sample_sketch'
    },
    {
      id: 'sample_note', type: 'text', x: 260, y: 318, w: 400, h: 36,
      stroke: '#5a645f', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 0, fontSize: 16, text: t.sampleNote, seed: 701
    }
  ];
}

function updateSampleTextsIfUntouched() {
  if (!state.isSample) return;
  const t = ui();
  const map = {
    sample_idea: t.sampleIdea,
    sample_sketch: t.sampleSketch,
    sample_decision: t.sampleDecision,
    sample_ship: t.sampleShip,
    sample_a3: t.sampleYes,
    sample_loop_horiz: t.sampleLoop,
    sample_note: t.sampleNote
  };
  for (const item of state.elements) {
    if (Object.hasOwn(map, item.id)) item.text = map[item.id];
  }
}

function pushUndoSnapshot(snapshotElements = null) {
  const snap = snapshotElements || cloneElements();
  undoStack.push(snap);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack = [];
  updateActionButtons();
}

function markDirtyAndSave(markUserEdit = true) {
  if (markUserEdit) {
    state.isSample = false;
    boardDirty = true;
  }
  scheduleSave();
}

let baseRaw = null;
let baseline;
const boardData = () => ({version:1, elements:cloneElements(), grid:state.grid, snap:state.snap, isSample:state.isSample});
let pending = false;
let saving = false;
let removed = false;
let lastWrite = null;
const settle = () => new Promise(resolve => setTimeout(resolve, 15));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function reconcileRows(base, local, remote) {
  const original = new Map(base.map(row => [row.id, row]));
  const output = new Map(remote.map(row => [row.id, row]));
  const localIds = new Set(local.map(row => row.id));
  const common = base.filter(row => localIds.has(row.id) && output.has(row.id)).map(row => row.id);
  const shared = new Set(common);
  const order = rows => rows.map(row => row.id).filter(id => shared.has(id));
  const reordered = !same(common, order(local));
  if (reordered && !same(common, order(remote))) throw Error('Order conflict');
  for (const item of local) {
    const old = original.get(item.id);
    const current = output.get(item.id);
    original.delete(item.id);
    if (same(item, old) || same(item, current)) continue;
    if (!same(old, current)) throw Error('Edit conflict');
    output.set(item.id, item);
  }
  for (const [id, old] of original) {
    if (output.has(id) && !same(old, output.get(id))) throw Error('Delete conflict');
    output.delete(id);
  }
  if (!reordered) return [...output.values()];
  const ids = new Set([...localIds, ...output.keys()]);
  return [...ids].filter(id => output.has(id)).map(id => output.get(id));
}



function mergeBoard(raw) {
  const local = boardData();
  if (!raw) return local;
  const disk = Sketch.sanitizeBoardPayload(JSON.parse(raw));
  if (!disk) throw Error('Invalid board');
  const current = Sketch.sanitizeBoardPayload(local);
  const original = Sketch.sanitizeBoardPayload(baseline);
  const elements = reconcileRows(original.elements, current.elements, disk.elements);
  if (elements.length > 800) throw Error('Board full');
  return {version: 1, elements, grid: baseline.grid === local.grid ? disk.grid : local.grid,
    snap: baseline.snap === local.snap ? disk.snap : local.snap, isSample: disk.isSample && local.isSample};
}

async function persistBoard() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  pending = true;
  if (saving) return;
  saving = true;
  try {
    while (pending && !saveTimer) {
      await navigator.locks.request(STORAGE_BOARD_KEY, async () => {
        await settle();
        const raw = localStorage.getItem(STORAGE_BOARD_KEY);
        if (removed || (!raw && baseRaw)) throw Error('Board storage cleared');
        const next = mergeBoard(raw);
        const revision = crypto.randomUUID();
        let parent = '';
        try { parent = raw ? JSON.parse(raw).revision || '' : ''; } catch { if (raw !== baseRaw) throw Error('Changed'); }
        const data = JSON.stringify({ ...next, revision, parent });
        localStorage.setItem(STORAGE_BOARD_KEY, data);
        lastWrite = { revision, parent, baseline, baseRaw };
        baseline = boardData();
        baseRaw = data;
        pending = false;
        await settle();
      });
    }
  } catch {
    showToast(ui().toastSavedFail, 5000);
  } finally { saving = false; }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  pending = true;
  saveTimer = setTimeout(persistBoard, 220);
}

window.addEventListener('storage', event => {
  if (event.key !== STORAGE_BOARD_KEY && event.key !== null) return;
  try {
    if (event.newValue !== localStorage.getItem(STORAGE_BOARD_KEY) || event.newValue === baseRaw) return;
    const own = lastWrite;
    lastWrite = null;
    if (!event.newValue) {
      removed = true;
      return;
    }
    const incoming = JSON.parse(event.newValue);
    if (own && incoming.revision && own.revision !== incoming.revision && own.parent === incoming.parent) {
      baseline = own.baseline;
      baseRaw = own.baseRaw;
      scheduleSave();
    }
  } catch { showToast(ui().toastSavedFail, 5000); }
});
window.addEventListener('beforeunload', event => {
  if (!pending) return;
  event.preventDefault();
  event.returnValue = true;
});

function loadBoardFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_BOARD_KEY);
    baseRaw = raw;
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const clean = Sketch.sanitizeBoardPayload(parsed);
    if (!clean) return false;
    state.elements = clean.elements;
    state.grid = clean.grid;
    state.snap = clean.snap;
    state.isSample = clean.isSample;
    boardDirty = !state.isSample && state.elements.length > 0;
    return true;
  } catch {
    // Self-heal silently on corrupt saved state so the app always boots cleanly.
    // Do not clear a concurrent write during recovery.
    return false;
  }
}

function updateActionButtons() {
  const hasSel = state.selectedIds.size > 0;
  el('undoBtn').disabled = undoStack.length === 0;
  el('redoBtn').disabled = redoStack.length === 0;
  el('deleteBtn').disabled = !hasSel;
  el('dupBtn').disabled = !hasSel;
  el('zoomResetBtn').textContent = Math.round(state.view.zoom * 100) + '%';
  el('gridBtn').setAttribute('aria-pressed', String(state.grid));
  el('snapToggle').checked = state.snap;
  syncStyleControls();
}

function currentStyleSource() {
  if (state.selectedIds.size > 0) {
    const first = state.elements.find(e => state.selectedIds.has(e.id));
    if (first) return first;
  }
  return state.style;
}

function syncStyleControls() {
  const activeStyle = currentStyleSource();
  for (const btn of el('strokeSwatches').querySelectorAll('button')) {
    btn.classList.toggle('selected', btn.dataset.color === activeStyle.stroke);
  }
  for (const btn of el('fillSwatches').querySelectorAll('button')) {
    btn.classList.toggle('selected', btn.dataset.color === activeStyle.fill);
  }
  for (const btn of el('widthRow').querySelectorAll('button')) {
    btn.classList.toggle('selected', Number(btn.dataset.width) === Number(activeStyle.strokeWidth));
  }
  for (const btn of el('dashRow').querySelectorAll('button')) {
    btn.classList.toggle('selected', btn.dataset.dash === activeStyle.strokeStyle);
  }
  for (const btn of el('roughRow').querySelectorAll('button')) {
    btn.classList.toggle('selected', Number(btn.dataset.rough) === Number(activeStyle.roughness));
  }
  for (const btn of el('fontRow').querySelectorAll('button')) {
    btn.classList.toggle('selected', Number(btn.dataset.font) === Number(activeStyle.fontSize));
  }
}

function buildSwatches() {
  const t = ui();
  const sWrap = el('strokeSwatches');
  const fWrap = el('fillSwatches');
  sWrap.replaceChildren();
  fWrap.replaceChildren();

  Sketch.STROKE_PALETTE.forEach((color, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn';
    btn.dataset.color = color;
    btn.style.background = color;
    btn.setAttribute('aria-label', t.strokeColors[idx] || color);
    btn.title = t.strokeColors[idx] || color;
    btn.onclick = () => applyStyle({ stroke: color });
    sWrap.append(btn);
  });

  Sketch.FILL_PALETTE.forEach((color, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn' + (color === 'transparent' ? ' swatch-none' : '');
    btn.dataset.color = color;
    if (color !== 'transparent') btn.style.background = color;
    btn.setAttribute('aria-label', t.fillColors[idx] || color);
    btn.title = t.fillColors[idx] || color;
    btn.onclick = () => applyStyle({ fill: color });
    fWrap.append(btn);
  });
  syncStyleControls();
}

function applyStyle(patch) {
  Object.assign(state.style, patch);
  if (state.selectedIds.size > 0) {
    pushUndoSnapshot();
    for (const item of state.elements) {
      if (state.selectedIds.has(item.id)) Object.assign(item, patch);
    }
    markDirtyAndSave(true);
  }
  syncStyleControls();
  requestRender();
}

function setTool(tool) {
  commitInlineEdit();
  state.tool = tool;
  for (const btn of el('toolDock').querySelectorAll('[data-tool]')) {
    const active = btn.dataset.tool === tool;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  updateCursor();
  requestRender();
}

function updateCursor(override = '') {
  canvas.className = '';
  if (override) {
    canvas.classList.add(override);
    return;
  }
  if (spaceHeld || state.tool === 'pan') canvas.classList.add('cursor-grab');
  else if (state.tool === 'text') canvas.classList.add('cursor-text');
  else if (state.tool !== 'select') canvas.classList.add('cursor-crosshair');
}

// Viewport sizing & DPR (capped at 2 to stay safe on iOS Safari memory)
function resizeCanvas() {
  const rect = stage.getBoundingClientRect();
  stageW = Math.max(100, Math.round(rect.width));
  stageH = Math.max(100, Math.round(rect.height));
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(stageW * dpr);
  canvas.height = Math.round(stageH * dpr);
  requestRender();
}

function fitToContent() {
  const mapById = elementMap();
  const bounds = Sketch.computeBoardBounds(state.elements, mapById, 48);
  if (!bounds) {
    state.view.zoom = 1;
    state.view.x = stageW / 2;
    state.view.y = stageH / 2;
    updateActionButtons();
    requestRender();
    return;
  }
  // Reserve comfortable clearance for floating toolbars on desktop and mobile.
  const topPad = stageW <= 430 ? 116 : 68;
  const bottomPad = stageW <= 680 ? 124 : 84;
  const availW = Math.max(160, stageW - 24);
  const availH = Math.max(140, stageH - topPad - bottomPad);
  const zoom = Math.max(0.25, Math.min(1.4, Math.min(availW / bounds.w, availH / bounds.h)));
  state.view.zoom = zoom;
  state.view.x = (stageW - bounds.w * zoom) / 2 - bounds.x * zoom;
  state.view.y = topPad + (availH - bounds.h * zoom) / 2 - bounds.y * zoom;
  updateActionButtons();
  requestRender();
}

function zoomAt(screenX, screenY, factor) {
  const oldZoom = state.view.zoom;
  const newZoom = Math.max(0.2, Math.min(4, oldZoom * factor));
  const wx = (screenX - state.view.x) / oldZoom;
  const wy = (screenY - state.view.y) / oldZoom;
  state.view.zoom = newZoom;
  state.view.x = screenX - wx * newZoom;
  state.view.y = screenY - wy * newZoom;
  updateActionButtons();
  positionInlineEditor();
  requestRender();
}

// Rendering loop
function requestRender() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    render();
  });
}

function drawDotGrid() {
  if (!state.grid) return;
  let step = GRID_SIZE * state.view.zoom;
  if (step < 1) return;
  while (step < 16) step *= 2;
  const offsetX = ((state.view.x % step) + step) % step;
  const offsetY = ((state.view.y % step) + step) % step;
  const dotR = Math.max(1.05, Math.min(1.6, state.view.zoom * 1.15));
  ctx.fillStyle = '#cfcbc0';
  for (let x = offsetX; x < stageW; x += step) {
    for (let y = offsetY; y < stageH; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function getResizeHandles(item, mapById) {
  const pad = 6;
  if (item.type === 'line' || item.type === 'arrow') {
    const pts = Sketch.resolveArrowEndpoints(item, mapById);
    return [
      { id: 'start', x: pts.x1, y: pts.y1, cursor: 'cursor-move' },
      { id: 'end', x: pts.x2, y: pts.y2, cursor: 'cursor-move' }
    ];
  }
  if (item.type === 'pen' || item.type === 'text') return [];
  const b = Sketch.getShapeBounds(item);
  return [
    { id: 'nw', x: b.x - pad, y: b.y - pad, cursor: 'cursor-nwse' },
    { id: 'ne', x: b.x + b.w + pad, y: b.y - pad, cursor: 'cursor-nesw' },
    { id: 'sw', x: b.x - pad, y: b.y + b.h + pad, cursor: 'cursor-nesw' },
    { id: 'se', x: b.x + b.w + pad, y: b.y + b.h + pad, cursor: 'cursor-nwse' }
  ];
}

function hitHandle(wx, wy, mapById) {
  if (state.selectedIds.size !== 1) return null;
  const onlyId = [...state.selectedIds][0];
  const item = mapById.get(onlyId);
  if (!item) return null;
  const hitR = 14 / state.view.zoom;
  for (const h of getResizeHandles(item, mapById)) {
    if (Math.hypot(wx - h.x, wy - h.y) <= hitR) {
      return { item, handle: h };
    }
  }
  return null;
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, stageW, stageH);
  drawDotGrid();

  const mapById = elementMap();
  ctx.save();
  ctx.translate(state.view.x, state.view.y);
  ctx.scale(state.view.zoom, state.view.zoom);

  for (const item of state.elements) {
    if (item.id === editingId) {
      // Draw box shell while textarea handles text editing
      const ghost = { ...item, text: '' };
      Sketch.drawElementCanvas(ctx, ghost, mapById, PAPER_COLOR);
    } else {
      Sketch.drawElementCanvas(ctx, item, mapById, PAPER_COLOR);
    }
  }

  // Snap ring feedback while dragging/creating connectors
  if (snapHoverTarget) {
    const b = Sketch.getShapeBounds(snapHoverTarget);
    ctx.save();
    ctx.strokeStyle = '#2f5646';
    ctx.lineWidth = 2.5 / state.view.zoom;
    ctx.setLineDash([6 / state.view.zoom, 4 / state.view.zoom]);
    ctx.strokeRect(b.x - 7, b.y - 7, b.w + 14, b.h + 14);
    ctx.restore();
  }

  // Selection outlines & handles
  const invZ = 1 / state.view.zoom;
  for (const id of state.selectedIds) {
    const item = mapById.get(id);
    if (!item) continue;
    ctx.save();
    ctx.strokeStyle = '#2f5646';
    ctx.lineWidth = 1.6 * invZ;
    ctx.setLineDash([5 * invZ, 4 * invZ]);
    if (item.type === 'line' || item.type === 'arrow') {
      const pts = Sketch.resolveArrowEndpoints(item, mapById);
      ctx.beginPath();
      ctx.moveTo(pts.x1, pts.y1);
      ctx.lineTo(pts.x2, pts.y2);
      ctx.stroke();
    } else {
      const b = Sketch.getShapeBounds(item);
      ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
    }
    ctx.restore();
  }

  if (state.selectedIds.size === 1) {
    const only = mapById.get([...state.selectedIds][0]);
    if (only) {
      const hs = getResizeHandles(only, mapById);
      const r = 5.5 * invZ;
      for (const h of hs) {
        ctx.save();
        ctx.fillStyle = '#fffef9';
        ctx.strokeStyle = '#2f5646';
        ctx.lineWidth = 2 * invZ;
        ctx.beginPath();
        if (only.type === 'line' || only.type === 'arrow') {
          ctx.arc(h.x, h.y, r * 1.15, 0, Math.PI * 2);
        } else {
          ctx.rect(h.x - r, h.y - r, r * 2, r * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Marquee box selection overlay
  if (interaction?.mode === 'marquee') {
    const x = Math.min(interaction.startX, interaction.currX);
    const y = Math.min(interaction.startY, interaction.currY);
    const w = Math.abs(interaction.currX - interaction.startX);
    const h = Math.abs(interaction.currY - interaction.startY);
    ctx.save();
    ctx.fillStyle = 'rgba(47, 86, 70, 0.1)';
    ctx.strokeStyle = '#2f5646';
    ctx.lineWidth = 1.2 * invZ;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  ctx.restore();
}

// Inline text editor
function openInlineEditor(item) {
  editingId = item.id;
  inlineEditor.value = item.text || '';
  inlineEditor.hidden = false;
  positionInlineEditor();
  requestRender();
  setTimeout(() => {
    inlineEditor.focus();
    inlineEditor.select();
  }, 0);
}

function positionInlineEditor() {
  if (!editingId) return;
  const mapById = elementMap();
  const item = mapById.get(editingId);
  if (!item) { closeInlineEditor(); return; }
  let cx, cy, boxW, boxH;
  if (item.type === 'line' || item.type === 'arrow') {
    const pts = Sketch.resolveArrowEndpoints(item, mapById);
    cx = (pts.x1 + pts.x2) / 2;
    cy = (pts.y1 + pts.y2) / 2 - 12;
    boxW = 140;
    boxH = 38;
  } else {
    const b = Sketch.getShapeBounds(item);
    cx = b.x + b.w / 2;
    cy = b.y + b.h / 2;
    boxW = Math.max(110, b.w - 12);
    boxH = Math.max(42, b.h - 12);
  }
  const sc = worldToScreen(cx, cy);
  const w = Math.max(96, boxW * state.view.zoom);
  const h = Math.max(38, boxH * state.view.zoom);
  inlineEditor.style.fontSize = Math.max(14, (item.fontSize || 18) * state.view.zoom) + 'px';
  inlineEditor.style.width = Math.min(stageW - 24, w) + 'px';
  inlineEditor.style.height = Math.min(stageH - 80, h) + 'px';
  inlineEditor.style.left = Math.max(8, Math.min(stageW - w - 8, sc.x - w / 2)) + 'px';
  inlineEditor.style.top = Math.max(8, Math.min(stageH - h - 8, sc.y - h / 2)) + 'px';
}

function closeInlineEditor() {
  editingId = null;
  inlineEditor.hidden = true;
  inlineEditor.value = '';
}

function commitInlineEdit() {
  if (!editingId) return;
  const item = state.elements.find(e => e.id === editingId);
  const nextText = inlineEditor.value.replace(/\r\n/g, '\n');
  const prevText = item?.text || '';
  closeInlineEditor();
  if (!item) return;
  if (item.type === 'text' && !nextText.trim()) {
    pushUndoSnapshot();
    state.elements = state.elements.filter(e => e.id !== item.id);
    state.selectedIds.delete(item.id);
    markDirtyAndSave(true);
    updateActionButtons();
    requestRender();
    return;
  }
  if (nextText !== prevText) {
    pushUndoSnapshot();
    item.text = nextText;
    markDirtyAndSave(true);
  }
  requestRender();
}

inlineEditor.addEventListener('blur', commitInlineEdit);
inlineEditor.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    e.preventDefault();
    const item = state.elements.find(x => x.id === editingId);
    const shouldDrop = item?.type === 'text' && !item.text;
    closeInlineEditor();
    if (shouldDrop) {
      state.elements = state.elements.filter(x => x.id !== item.id);
      state.selectedIds.delete(item.id);
      updateActionButtons();
    }
    requestRender();
  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && !inlineEditor.value.includes('\n')))) {
    // Ctrl/Cmd+Enter always commits; single-line Enter commits quickly; Shift+Enter inserts newline.
    e.preventDefault();
    commitInlineEdit();
  }
});

// Pointer & touch handling
function localCoords(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function topElementAt(wx, wy, mapById) {
  const pad = 10 / state.view.zoom;
  for (let i = state.elements.length - 1; i >= 0; i--) {
    if (Sketch.hitTestElement(state.elements[i], wx, wy, mapById, pad)) {
      return state.elements[i];
    }
  }
  return null;
}

canvas.addEventListener('pointerdown', e => {
  if (e.button === 2) return;
  commitInlineEdit();
  stylePanel.hidden = true;
  el('styleBtn').setAttribute('aria-expanded', 'false');
  canvas.focus({ preventScroll: true });

  const pt = localCoords(e);
  activePointers.set(e.pointerId, pt);
  try { canvas.setPointerCapture(e.pointerId); } catch {}

  // Two-finger pinch zoom & pan on touch screens
  if (activePointers.size === 2) {
    const [p1, p2] = [...activePointers.values()];
    pinchState = {
      dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
      midX: (p1.x + p2.x) / 2,
      midY: (p1.y + p2.y) / 2,
      startZoom: state.view.zoom,
      startViewX: state.view.x,
      startViewY: state.view.y
    };
    interaction = null;
    snapHoverTarget = null;
    return;
  }

  const world = screenToWorld(pt.x, pt.y);
  const mapById = elementMap();

  // Middle click, Space hold, or Pan tool
  if (e.button === 1 || spaceHeld || state.tool === 'pan') {
    interaction = {
      mode: 'pan',
      startSX: pt.x, startSY: pt.y,
      origX: state.view.x, origY: state.view.y
    };
    updateCursor('cursor-grabbing');
    return;
  }

  // Double-tap touch detection for editing labels
  const now = Date.now();
  const isDoubleTap = e.pointerType === 'touch' && now - lastTapTime < 330 &&
    Math.hypot(pt.x - lastTapPos.x, pt.y - lastTapPos.y) < 28;
  lastTapTime = now;
  lastTapPos = pt;

  if (state.tool === 'select') {
    if (isDoubleTap) {
      const hit = topElementAt(world.x, world.y, mapById);
      if (hit && hit.type !== 'pen') {
        state.selectedIds = new Set([hit.id]);
        updateActionButtons();
        openInlineEditor(hit);
        return;
      }
    }
    const handleHit = hitHandle(world.x, world.y, mapById);
    if (handleHit) {
      interaction = {
        mode: 'resize',
        itemId: handleHit.item.id,
        handleId: handleHit.handle.id,
        origItem: cloneElements([handleHit.item])[0],
        before: cloneElements(),
        moved: false
      };
      updateCursor(handleHit.handle.cursor);
      return;
    }

    const hit = topElementAt(world.x, world.y, mapById);
    if (hit) {
      if (e.shiftKey) {
        if (state.selectedIds.has(hit.id)) state.selectedIds.delete(hit.id);
        else state.selectedIds.add(hit.id);
      } else if (!state.selectedIds.has(hit.id)) {
        state.selectedIds = new Set([hit.id]);
      }
      updateActionButtons();
      interaction = {
        mode: 'move',
        startWX: world.x, startWY: world.y,
        origPositions: new Map([...state.selectedIds].map(id => {
          const item = mapById.get(id);
          return [id, { x: item.x, y: item.y, w: item.w, h: item.h, startBinding: item.startBinding, endBinding: item.endBinding }];
        })),
        before: cloneElements(),
        moved: false
      };
      updateCursor('cursor-move');
      requestRender();
    } else {
      if (!e.shiftKey) state.selectedIds.clear();
      updateActionButtons();
      interaction = {
        mode: 'marquee',
        startX: world.x, startY: world.y,
        currX: world.x, currY: world.y
      };
      requestRender();
    }
    return;
  }

  if (state.tool === 'text') {
    const item = {
      id: nextId(),
      type: 'text',
      x: snapVal(world.x - 50),
      y: snapVal(world.y - 16),
      w: 140,
      h: 36,
      stroke: state.style.stroke,
      fill: 'transparent',
      strokeWidth: state.style.strokeWidth,
      strokeStyle: 'solid',
      roughness: 0,
      fontSize: state.style.fontSize,
      text: '',
      seed: Sketch.hashStr(Date.now() + '_' + idCounter)
    };
    pushUndoSnapshot();
    state.elements.push(item);
    state.selectedIds = new Set([item.id]);
    markDirtyAndSave(true);
    updateActionButtons();
    setTool('select');
    openInlineEditor(item);
    return;
  }

  if (state.tool === 'pen') {
    const item = {
      id: nextId(),
      type: 'pen',
      x: world.x,
      y: world.y,
      w: 2,
      h: 2,
      points: [[0, 0]],
      stroke: state.style.stroke,
      fill: 'transparent',
      strokeWidth: state.style.strokeWidth,
      strokeStyle: state.style.strokeStyle,
      roughness: state.style.roughness,
      fontSize: state.style.fontSize,
      text: '',
      seed: Sketch.hashStr(Date.now() + '_' + idCounter)
    };
    interaction = {
      mode: 'draw-pen',
      item,
      before: cloneElements()
    };
    state.elements.push(item);
    state.selectedIds = new Set([item.id]);
    requestRender();
    return;
  }

  // Shapes, line, arrow
  const sx = snapVal(world.x);
  const sy = snapVal(world.y);
  const startBind = (state.tool === 'arrow') ? Sketch.findSnapTarget(state.elements, world.x, world.y, null, 28) : null;
  const item = {
    id: nextId(),
    type: state.tool,
    x: sx,
    y: sy,
    w: 2,
    h: 2,
    stroke: state.style.stroke,
    fill: ['rect', 'diamond', 'ellipse'].includes(state.tool) ? state.style.fill : 'transparent',
    strokeWidth: state.style.strokeWidth,
    strokeStyle: state.style.strokeStyle,
    roughness: state.style.roughness,
    fontSize: state.style.fontSize,
    text: '',
    seed: Sketch.hashStr(Date.now() + '_' + idCounter)
  };
  if (startBind) item.startBinding = startBind.id;

  interaction = {
    mode: 'draw-shape',
    item,
    startX: sx,
    startY: sy,
    before: cloneElements()
  };
  state.elements.push(item);
  state.selectedIds = new Set([item.id]);
  requestRender();
});

canvas.addEventListener('pointermove', e => {
  const pt = localCoords(e);
  if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, pt);

  if (pinchState && activePointers.size === 2) {
    const [p1, p2] = [...activePointers.values()];
    const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const newZoom = Math.max(0.2, Math.min(4, pinchState.startZoom * (dist / pinchState.dist)));
    const wx = (pinchState.midX - pinchState.startViewX) / pinchState.startZoom;
    const wy = (pinchState.midY - pinchState.startViewY) / pinchState.startZoom;
    state.view.zoom = newZoom;
    state.view.x = midX - wx * newZoom;
    state.view.y = midY - wy * newZoom;
    updateActionButtons();
    requestRender();
    return;
  }

  const world = screenToWorld(pt.x, pt.y);

  if (!interaction) {
    if (state.tool === 'arrow') {
      const target = Sketch.findSnapTarget(state.elements, world.x, world.y, null, 28);
      if (target !== snapHoverTarget) {
        snapHoverTarget = target;
        requestRender();
      }
    } else if (snapHoverTarget) {
      snapHoverTarget = null;
      requestRender();
    }
    if (state.tool === 'select' && !spaceHeld) {
      const mapById = elementMap();
      const hh = hitHandle(world.x, world.y, mapById);
      if (hh) updateCursor(hh.handle.cursor);
      else if (topElementAt(world.x, world.y, mapById)) updateCursor('cursor-move');
      else updateCursor();
    }
    return;
  }

  if (interaction.mode === 'pan') {
    state.view.x = interaction.origX + (pt.x - interaction.startSX);
    state.view.y = interaction.origY + (pt.y - interaction.startSY);
    requestRender();
    return;
  }

  if (interaction.mode === 'move') {
    const dx = world.x - interaction.startWX;
    const dy = world.y - interaction.startWY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) interaction.moved = true;
    for (const [id, orig] of interaction.origPositions.entries()) {
      const item = state.elements.find(el => el.id === id);
      if (!item) continue;
      item.x = snapVal(orig.x + dx);
      item.y = snapVal(orig.y + dy);
      if (item.type === 'line' || item.type === 'arrow') {
        if (!interaction.origPositions.has(item.startBinding)) delete item.startBinding;
        if (!interaction.origPositions.has(item.endBinding)) delete item.endBinding;
      }
    }
    requestRender();
    return;
  }

  if (interaction.mode === 'resize') {
    const item = state.elements.find(x => x.id === interaction.itemId);
    if (!item) return;
    interaction.moved = true;
    const orig = interaction.origItem;
    const wx = snapVal(world.x);
    const wy = snapVal(world.y);
    if (item.type === 'line' || item.type === 'arrow') {
      const origX2 = orig.x + orig.w;
      const origY2 = orig.y + orig.h;
      const snapTarget = item.type === 'arrow' ? Sketch.findSnapTarget(state.elements, world.x, world.y, item.id, 28) : null;
      snapHoverTarget = snapTarget;
      if (interaction.handleId === 'start') {
        item.x = wx; item.y = wy;
        item.w = origX2 - wx; item.h = origY2 - wy;
        if (snapTarget) item.startBinding = snapTarget.id;
        else delete item.startBinding;
      } else {
        item.w = wx - item.x; item.h = wy - item.y;
        if (snapTarget) item.endBinding = snapTarget.id;
        else delete item.endBinding;
      }
    } else {
      const ox = orig.w >= 0 ? orig.x : orig.x + orig.w;
      const oy = orig.h >= 0 ? orig.y : orig.y + orig.h;
      const ox2 = ox + Math.abs(orig.w);
      const oy2 = oy + Math.abs(orig.h);
      let nx1 = ox, ny1 = oy, nx2 = ox2, ny2 = oy2;
      if (interaction.handleId.includes('w')) nx1 = wx;
      if (interaction.handleId.includes('e')) nx2 = wx;
      if (interaction.handleId.includes('n')) ny1 = wy;
      if (interaction.handleId.includes('s')) ny2 = wy;
      const minSize = 24;
      if (nx2 - nx1 < minSize) {
        if (interaction.handleId.includes('w')) nx1 = nx2 - minSize;
        else nx2 = nx1 + minSize;
      }
      if (ny2 - ny1 < minSize) {
        if (interaction.handleId.includes('n')) ny1 = ny2 - minSize;
        else ny2 = ny1 + minSize;
      }
      item.x = nx1; item.y = ny1;
      item.w = nx2 - nx1; item.h = ny2 - ny1;
    }
    requestRender();
    return;
  }

  if (interaction.mode === 'marquee') {
    interaction.currX = world.x;
    interaction.currY = world.y;
    const minX = Math.min(interaction.startX, interaction.currX);
    const minY = Math.min(interaction.startY, interaction.currY);
    const maxX = Math.max(interaction.startX, interaction.currX);
    const maxY = Math.max(interaction.startY, interaction.currY);
    const nextSel = new Set();
    for (const item of state.elements) {
      const b = Sketch.getShapeBounds(item);
      if (b.x + b.w >= minX && b.x <= maxX && b.y + b.h >= minY && b.y <= maxY) {
        nextSel.add(item.id);
      }
    }
    state.selectedIds = nextSel;
    requestRender();
    return;
  }

  if (interaction.mode === 'draw-pen') {
    const dx = world.x - interaction.item.x;
    const dy = world.y - interaction.item.y;
    const last = interaction.item.points[interaction.item.points.length - 1];
    if (Math.hypot(dx - last[0], dy - last[1]) >= 2.2) {
      interaction.item.points.push([dx, dy]);
      requestRender();
    }
    return;
  }

  if (interaction.mode === 'draw-shape') {
    const wx = snapVal(world.x);
    const wy = snapVal(world.y);
    interaction.item.w = wx - interaction.startX;
    interaction.item.h = wy - interaction.startY;
    if (interaction.item.type === 'arrow') {
      const target = Sketch.findSnapTarget(state.elements, world.x, world.y, interaction.item.id, 28);
      snapHoverTarget = target;
      if (target && target.id !== interaction.item.startBinding) {
        interaction.item.endBinding = target.id;
      } else {
        delete interaction.item.endBinding;
      }
    }
    requestRender();
  }
});

function endPointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinchState = null;
  if (!interaction) return;
  const act = interaction;
  interaction = null;
  snapHoverTarget = null;
  updateCursor();

  if (act.mode === 'move' || act.mode === 'resize') {
    if (act.moved) {
      pushUndoSnapshot(act.before);
      markDirtyAndSave(true);
    }
  } else if (act.mode === 'draw-pen') {
    pushUndoSnapshot(act.before);
    markDirtyAndSave(true);
  } else if (act.mode === 'draw-shape') {
    const dist = Math.hypot(act.item.w, act.item.h);
    if (dist < 10) {
      // Single click creates a clean default-sized shape/arrow rather than vanishing.
      if (act.item.type === 'line' || act.item.type === 'arrow') {
        act.item.w = 120;
        act.item.h = 0;
      } else {
        act.item.w = 140;
        act.item.h = act.item.type === 'diamond' ? 104 : 74;
        act.item.x -= 70;
        act.item.y -= act.item.h / 2;
      }
    } else if (act.item.type !== 'line' && act.item.type !== 'arrow') {
      if (act.item.w < 0) { act.item.x += act.item.w; act.item.w = -act.item.w; }
      if (act.item.h < 0) { act.item.y += act.item.h; act.item.h = -act.item.h; }
    }
    pushUndoSnapshot(act.before);
    markDirtyAndSave(true);
    // Keep Pen active for sketching; switch shapes cleanly to Select for instant move/label!
    setTool('select');
  }

  updateActionButtons();
  requestRender();
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('dblclick', e => {
  if (state.tool !== 'select' && state.tool !== 'text') return;
  const pt = localCoords(e);
  const world = screenToWorld(pt.x, pt.y);
  const hit = topElementAt(world.x, world.y, elementMap());
  if (hit && hit.type !== 'pen') {
    state.selectedIds = new Set([hit.id]);
    updateActionButtons();
    openInlineEditor(hit);
  } else if (!hit) {
    const item = {
      id: nextId(), type: 'text',
      x: snapVal(world.x - 50), y: snapVal(world.y - 16), w: 140, h: 36,
      stroke: state.style.stroke, fill: 'transparent',
      strokeWidth: state.style.strokeWidth, strokeStyle: 'solid',
      roughness: 0, fontSize: state.style.fontSize, text: '',
      seed: Sketch.hashStr(Date.now() + '_' + idCounter)
    };
    pushUndoSnapshot();
    state.elements.push(item);
    state.selectedIds = new Set([item.id]);
    markDirtyAndSave(true);
    updateActionButtons();
    openInlineEditor(item);
  }
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const pt = localCoords(e);
  if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
    const factor = Math.exp(-e.deltaY * 0.0014);
    zoomAt(pt.x, pt.y, factor);
  } else {
    state.view.x -= e.deltaX;
    state.view.y -= e.deltaY;
    positionInlineEditor();
    requestRender();
  }
}, { passive: false });

// Undo / Redo / Delete / Duplicate / Layer order
function doUndo() {
  commitInlineEdit();
  if (!undoStack.length) return;
  redoStack.push(cloneElements());
  state.elements = undoStack.pop();
  const ids = new Set(state.elements.map(e => e.id));
  state.selectedIds = new Set([...state.selectedIds].filter(id => ids.has(id)));
  markDirtyAndSave(true);
  updateActionButtons();
  requestRender();
}

function doRedo() {
  commitInlineEdit();
  if (!redoStack.length) return;
  undoStack.push(cloneElements());
  state.elements = redoStack.pop();
  const ids = new Set(state.elements.map(e => e.id));
  state.selectedIds = new Set([...state.selectedIds].filter(id => ids.has(id)));
  markDirtyAndSave(true);
  updateActionButtons();
  requestRender();
}

function deleteSelected() {
  if (!state.selectedIds.size) return;
  pushUndoSnapshot();
  const removed = state.selectedIds;
  state.elements = state.elements.filter(e => !removed.has(e.id));
  for (const item of state.elements) {
    if (item.startBinding && removed.has(item.startBinding)) delete item.startBinding;
    if (item.endBinding && removed.has(item.endBinding)) delete item.endBinding;
  }
  state.selectedIds.clear();
  markDirtyAndSave(true);
  updateActionButtons();
  requestRender();
}

function duplicateSelected() {
  if (!state.selectedIds.size) return;
  pushUndoSnapshot();
  const remap = new Map();
  const copies = [];
  for (const item of state.elements) {
    if (!state.selectedIds.has(item.id)) continue;
    const newId = nextId();
    remap.set(item.id, newId);
    copies.push({
      ...item,
      id: newId,
      x: item.x + 28,
      y: item.y + 28,
      points: item.points ? item.points.map(p => [p[0], p[1]]) : undefined,
      seed: Sketch.hashStr(newId)
    });
  }
  for (const copy of copies) {
    if (copy.startBinding) {
      if (remap.has(copy.startBinding)) copy.startBinding = remap.get(copy.startBinding);
      else delete copy.startBinding;
    }
    if (copy.endBinding) {
      if (remap.has(copy.endBinding)) copy.endBinding = remap.get(copy.endBinding);
      else delete copy.endBinding;
    }
  }
  state.elements.push(...copies);
  state.selectedIds = new Set(copies.map(c => c.id));
  markDirtyAndSave(true);
  updateActionButtons();
  showToast(ui().toastDuplicated);
  requestRender();
}

// Toolbar wiring
el('undoBtn').onclick = doUndo;
el('redoBtn').onclick = doRedo;
el('deleteBtn').onclick = deleteSelected;
el('dupBtn').onclick = duplicateSelected;
el('zoomInBtn').onclick = () => zoomAt(stageW / 2, stageH / 2, 1.22);
el('zoomOutBtn').onclick = () => zoomAt(stageW / 2, stageH / 2, 1 / 1.22);
el('zoomResetBtn').onclick = fitToContent;

el('styleBtn').onclick = () => {
  const open = stylePanel.hidden;
  stylePanel.hidden = !open;
  el('styleBtn').setAttribute('aria-expanded', String(open));
  if (open) syncStyleControls();
};

for (const btn of el('widthRow').querySelectorAll('button')) {
  btn.onclick = () => applyStyle({ strokeWidth: Number(btn.dataset.width) });
}
for (const btn of el('dashRow').querySelectorAll('button')) {
  btn.onclick = () => applyStyle({ strokeStyle: btn.dataset.dash });
}
for (const btn of el('roughRow').querySelectorAll('button')) {
  btn.onclick = () => applyStyle({ roughness: Number(btn.dataset.rough) });
}
for (const btn of el('fontRow').querySelectorAll('button')) {
  btn.onclick = () => applyStyle({ fontSize: Number(btn.dataset.font) });
}

el('sendBackBtn').onclick = () => {
  if (!state.selectedIds.size) return;
  pushUndoSnapshot();
  const sel = state.elements.filter(e => state.selectedIds.has(e.id));
  const rest = state.elements.filter(e => !state.selectedIds.has(e.id));
  state.elements = [...sel, ...rest];
  markDirtyAndSave(true);
  requestRender();
};

el('bringFrontBtn').onclick = () => {
  if (!state.selectedIds.size) return;
  pushUndoSnapshot();
  const sel = state.elements.filter(e => state.selectedIds.has(e.id));
  const rest = state.elements.filter(e => !state.selectedIds.has(e.id));
  state.elements = [...rest, ...sel];
  markDirtyAndSave(true);
  requestRender();
};

for (const btn of el('toolDock').querySelectorAll('[data-tool]')) {
  btn.onclick = () => setTool(btn.dataset.tool);
}

el('gridBtn').onclick = () => {
  state.grid = !state.grid;
  updateActionButtons();
  markDirtyAndSave(false);
  showToast(state.grid ? ui().toastGridOn : ui().toastGridOff, 1400);
  requestRender();
};

el('snapToggle').onchange = () => {
  state.snap = el('snapToggle').checked;
  markDirtyAndSave(false);
  showToast(state.snap ? ui().toastSnapOn : ui().toastSnapOff, 1400);
};

// Dialogs
el('help').onclick = () => {
  stylePanel.hidden = true;
  el('styleBtn').setAttribute('aria-expanded', 'false');
  helpDialog.showModal();
};

el('exportBtn').onclick = () => {
  commitInlineEdit();
  stylePanel.hidden = true;
  el('styleBtn').setAttribute('aria-expanded', 'false');
  exportDialog.showModal();
};

// Helper for safe downloads
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

el('exportPngBtn').onclick = async () => {
  const transparent = el('exportTransparent').checked;
  const blob = await Sketch.exportPngBlob(state.elements, { transparent, paperColor: PAPER_COLOR, padding: 36, scale: 2 });
  if (!blob) { showToast(ui().toastNothingExport); return; }
  triggerDownload(blob, `sketch-board-${dateStamp()}.png`);
  showToast(ui().toastPng);
  exportDialog.close();
};

el('exportSvgBtn').onclick = () => {
  const transparent = el('exportTransparent').checked;
  const svg = Sketch.exportSvgString(state.elements, { transparent, paperColor: PAPER_COLOR, padding: 36 });
  if (!svg) { showToast(ui().toastNothingExport); return; }
  triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `sketch-board-${dateStamp()}.svg`);
  showToast(ui().toastSvg);
  exportDialog.close();
};

el('copySvgBtn').onclick = async () => {
  const transparent = el('exportTransparent').checked;
  const svg = Sketch.exportSvgString(state.elements, { transparent, paperColor: PAPER_COLOR, padding: 36 });
  if (!svg) { showToast(ui().toastNothingExport); return; }
  try {
    await navigator.clipboard.writeText(svg);
    showToast(ui().toastSvgCopied);
    exportDialog.close();
  } catch {
    showToast(ui().toastCopyFail);
  }
};

el('saveJsonBtn').onclick = () => {
  const payload = JSON.stringify({
    app: 'sketch-whiteboard',
    version: 1,
    release: RELEASE,
    exportedAt: new Date().toISOString(),
    grid: state.grid,
    snap: state.snap,
    elements: state.elements
  }, null, 2);
  triggerDownload(new Blob([payload], { type: 'application/json;charset=utf-8' }), `sketch-board-${dateStamp()}.json`);
  showToast(ui().toastJsonSaved);
};

el('loadJsonBtn').onclick = () => {
  el('loadJsonInput').value = '';
  el('loadJsonInput').click();
};

el('loadJsonInput').onchange = async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const clean = Sketch.sanitizeBoardPayload(parsed);
    if (!clean) throw Error('Invalid board');
    pushUndoSnapshot();
    state.elements = clean.elements;
    state.grid = clean.grid;
    state.snap = clean.snap;
    state.isSample = false;
    state.selectedIds.clear();
    boardDirty = state.elements.length > 0;
    persistBoard();
    updateActionButtons();
    fitToContent();
    showToast(ui().toastJsonLoaded);
    exportDialog.close();
  } catch {
    showToast(ui().toastJsonInvalid, 2600);
  }
};

el('loadSampleBtn').onclick = () => {
  pushUndoSnapshot();
  state.elements = buildSampleElements(ui(), stageW < 560);
  state.isSample = true;
  state.selectedIds.clear();
  boardDirty = false;
  persistBoard();
  updateActionButtons();
  fitToContent();
  showToast(ui().toastSampleLoaded);
  exportDialog.close();
};

el('clearBoardBtn').onclick = () => {
  if (!state.elements.length) { exportDialog.close(); return; }
  pushUndoSnapshot();
  state.elements = [];
  state.selectedIds.clear();
  markDirtyAndSave(true);
  updateActionButtons();
  requestRender();
  showToast(ui().toastCleared, 2600);
  exportDialog.close();
};

// Keyboard shortcuts
const toolShortcuts = {
  v: 'select', '1': 'select',
  h: 'pan', '2': 'pan',
  p: 'pen', '3': 'pen',
  r: 'rect', '4': 'rect',
  d: 'diamond', '5': 'diamond',
  o: 'ellipse', '6': 'ellipse',
  a: 'arrow', '7': 'arrow',
  l: 'line', '8': 'line',
  t: 'text', '9': 'text'
};

document.addEventListener('keydown', e => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || helpDialog.open || exportDialog.open) return;

  if (e.code === 'Space' && !spaceHeld) {
    spaceHeld = true;
    updateCursor('cursor-grab');
    return;
  }

  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
    if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); doRedo(); return; }
    if (key === 'd') { e.preventDefault(); duplicateSelected(); return; }
    if (key === 'a') {
      e.preventDefault();
      state.selectedIds = new Set(state.elements.map(x => x.id));
      updateActionButtons();
      requestRender();
      return;
    }
    if (key === '=' || key === '+') { e.preventDefault(); zoomAt(stageW / 2, stageH / 2, 1.2); return; }
    if (key === '-') { e.preventDefault(); zoomAt(stageW / 2, stageH / 2, 1 / 1.2); return; }
    if (key === '0') { e.preventDefault(); fitToContent(); return; }
    return;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    deleteSelected();
    return;
  }
  if (e.key === 'Escape') {
    state.selectedIds.clear();
    stylePanel.hidden = true;
    el('styleBtn').setAttribute('aria-expanded', 'false');
    setTool('select');
    updateActionButtons();
    requestRender();
    return;
  }
  if (Object.hasOwn(toolShortcuts, key)) {
    setTool(toolShortcuts[key]);
  }
});

document.addEventListener('keyup', e => {
  if (e.code === 'Space') {
    spaceHeld = false;
    updateCursor();
  }
});

// Translation wiring
function translate() {
  const code = activeLang();
  const t = messages[code];
  const u = ui();
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = u.appTitle;
  el('appTitle').textContent = u.appTitle;
  languageSelect.options[0].textContent = t.auto;
  languageSelect.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
  el('closeExport').setAttribute('aria-label', t.close);
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = t[node.dataset.text];
  }
  for (const node of document.querySelectorAll('[data-ui]')) {
    if (Object.hasOwn(u, node.dataset.ui)) node.textContent = u[node.dataset.ui];
  }
  const ariaMap = {
    undoBtn: u.undo, redoBtn: u.redo, styleBtn: u.style, dupBtn: u.duplicate,
    deleteBtn: u.delete, zoomOutBtn: u.zoomOut, zoomInBtn: u.zoomIn,
    zoomResetBtn: u.zoomReset, gridBtn: u.toggleGrid, board: u.canvasLabel,
    inlineEditor: u.editLabel
  };
  for (const [id, label] of Object.entries(ariaMap)) {
    el(id).setAttribute('aria-label', label);
    if (id !== 'board' && id !== 'inlineEditor') el(id).title = label;
  }
  const toolLabels = {
    select: u.toolSelect, pan: u.toolPan, pen: u.toolPen, rect: u.toolRect,
    diamond: u.toolDiamond, ellipse: u.toolEllipse, arrow: u.toolArrow,
    line: u.toolLine, text: u.toolText
  };
  for (const btn of el('toolDock').querySelectorAll('[data-tool]')) {
    const lbl = toolLabels[btn.dataset.tool];
    btn.setAttribute('aria-label', lbl);
    btn.title = lbl;
  }
  const fb = el('feedback');
  if (fb) {
    const params = new URLSearchParams({ app: 'sketch-whiteboard', v: RELEASE, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }
  buildSwatches();
  updateSampleTextsIfUntouched();
  requestRender();
}

languageSelect.onchange = () => {
  choice = matchLanguage(languageSelect.value);
  try {
    if (choice) localStorage.setItem(STORAGE_LANG_KEY, choice);
    else localStorage.removeItem(STORAGE_LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};

window.addEventListener('languagechange', () => {
  if (!choice) translate();
});
window.addEventListener('resize', () => {
  resizeCanvas();
  positionInlineEditor();
});

// Boot sequence
const loaded = loadBoardFromStorage();
resizeCanvas();
if (!loaded) {
  state.elements = buildSampleElements(ui(), stageW < 560);
  state.isSample = true;
}
translate();
baseline = boardData();
fitToContent();
updateActionButtons();
