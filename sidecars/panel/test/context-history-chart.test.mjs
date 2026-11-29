import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockDom } from './mock-dom.mjs';
import {
  ContextHistoryChart,
  extractContextHistory,
} from '../src/components/charts/ContextHistoryChart.js';
import { createFloatingChartTooltipController } from '../src/components/charts/chartMotion.js';
import { applyAppearanceToRoot } from '../src/core/appearance.js';

test('extractContextHistory counts compactions, tracks peak, and preserves compaction nodes on downsample', () => {
  const steps = [];
  for (let i = 0; i < 90; i += 1) {
    const isCompaction = i === 30 || i === 65;
    steps.push({
      stepIndex: i,
      contextTokens: isCompaction ? 18000 : 20000 + ((i % 30) * 5000),
      isCompactionStep: isCompaction,
    });
  }
  const reversed = steps.slice().reverse();
  const res = extractContextHistory(reversed);

  assert.equal(res.compactionCount, 2);
  assert.equal(res.peakTokens, 165000);
  assert.ok(res.points.length <= 64);
  assert.ok(res.points.some((p) => p.stepIndex === 30 && p.isCompaction));
  assert.ok(res.points.some((p) => p.stepIndex === 65 && p.isCompaction));
});

test('extractContextHistory calibrates compaction step y-value without inflating peakTokens', () => {
  const res = extractContextHistory(
    [
      { stepIndex: 0, contextTokens: 50000, isCompactionStep: false },
      { stepIndex: 1, contextTokens: 180000, isCompactionStep: false },
      { stepIndex: 2, contextTokens: 210000, outputTokens: 4000, isCompactionStep: true },
      { stepIndex: 3, contextTokens: 24000, isCompactionStep: false },
    ],
    24000
  );
  assert.equal(res.compactionCount, 1);
  assert.equal(res.peakTokens, 180000);
  const compPt = res.points.find((p) => p.stepIndex === 2);
  assert.equal(compPt.used, 24000);
});

test('extractContextHistory preserves global peak and caps points at 64 even with heavy compactions', () => {
  const steps = [];
  for (let i = 0; i < 130; i += 1) {
    const isCompaction = i % 2 === 1;
    steps.push({
      stepIndex: i,
      contextTokens: i === 50 ? 1_000_000 : isCompaction ? 18000 : 20000 + (i % 10) * 1000,
      outputTokens: 3000,
      isCompactionStep: isCompaction,
    });
  }
  const res = extractContextHistory(steps, 18000);
  assert.equal(res.compactionCount, 65);
  assert.equal(res.peakTokens, 1_000_000);
  assert.ok(res.points.length <= 64);
  assert.ok(res.points.some((p) => p.stepIndex === 50 && p.used === 1_000_000));
});

test('ContextHistoryChart renders SVG path, matches stepIndex 1:1, preserves valid hover, and clears missing hover', () => {
  const prevDoc = globalThis.document;
  const { document } = createMockDom();
  globalThis.document = document;
  try {
    const chart = ContextHistoryChart();
    chart.refs.update({
      steps: [
        { stepIndex: 2, contextTokens: 15000, isCompactionStep: false },
        { stepIndex: 1, contextTokens: 120000, isCompactionStep: false },
        { stepIndex: 0, contextTokens: 40000, isCompactionStep: false },
        { stepIndex: 3, contextTokens: 185000, outputTokens: 3500, isCompactionStep: true },
        { stepIndex: 4, contextTokens: 32000, isCompactionStep: false },
      ],
      limitTokens: 256000,
      currentTokens: 32000,
    });

    assert.equal(chart.el.getAttribute('hidden'), null);
    const badge = chart.el.querySelector('.ctx-compaction-badge');
    assert.ok(badge);
    assert.ok(badge.classList.contains('has-compactions'));
    assert.ok(badge.textContent.includes('1'));

    const line = chart.el.querySelector('.ctx-history-line');
    assert.ok(line.getAttribute('d').startsWith('M'));
    const markers = chart.el.querySelectorAll('.ctx-history-compaction-dot');
    assert.equal(markers.length, 1);

    // Simulate hover on step 1 -> displays #1 (no +1 offset) and preserves on refresh while step 1 exists
    const svg = chart.el.querySelector('.ctx-history-svg');
    svg.getBoundingClientRect = () => ({ left: 0, width: 320, top: 0, height: 62 });
    svg.dispatchEvent({ type: 'pointermove', clientX: 80, clientY: 30 });
    const guide = chart.el.querySelector('.ctx-history-hover-line');
    const dot = chart.el.querySelector('.ctx-history-hover-dot');
    const meta = chart.el.querySelector('.ctx-history-meta');
    assert.equal(guide.getAttribute('visibility'), 'visible');
    assert.equal(dot.getAttribute('visibility'), 'visible');
    assert.match(meta.textContent, /^#1\b/);

    chart.refs.update({
      steps: [
        { stepIndex: 0, contextTokens: 40000, isCompactionStep: false },
        { stepIndex: 1, contextTokens: 120000, isCompactionStep: false },
        { stepIndex: 5, contextTokens: 50000, isCompactionStep: false },
      ],
      limitTokens: 256000,
      currentTokens: 50000,
    });
    assert.equal(guide.getAttribute('visibility'), 'visible');
    assert.match(meta.textContent, /^#1\b/);

    // Refresh without previously hovered step -> clears stale hover
    chart.refs.update({
      steps: [
        { stepIndex: 10, contextTokens: 40000, isCompactionStep: false },
        { stepIndex: 11, contextTokens: 60000, isCompactionStep: false },
      ],
      limitTokens: 256000,
      currentTokens: 60000,
    });
    assert.equal(guide.getAttribute('visibility'), 'hidden');
    assert.equal(dot.getAttribute('visibility'), 'hidden');

    chart.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('extractContextHistory skips image-generation calls so they neither create false drops nor skew compaction baselines', () => {
  const res = extractContextHistory([
    { stepIndex: 1, contextTokens: 120000, isCompactionStep: false },
    { stepIndex: 2, contextTokens: 4200, isCompactionStep: false, isImageGenStep: true },
    { stepIndex: 3, contextTokens: 160000, isCompactionStep: true },
    { stepIndex: 4, contextTokens: 3500, isCompactionStep: false, isImageGenStep: true },
    { stepIndex: 5, contextTokens: 48000, isCompactionStep: false },
  ]);

  assert.equal(res.compactionCount, 1);
  assert.equal(res.peakTokens, 120000);
  assert.deepEqual(
    res.points.map((p) => [p.stepIndex, p.used, p.isCompaction]),
    [
      [1, 120000, false],
      [3, 48000, true],
      [5, 48000, false],
    ]
  );
});

test('applyAppearanceToRoot fallback surface never latches dark mode across OS polarity changes', (t) => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  const { document } = createMockDom();
  let osDark = true;
  globalThis.document = document;
  globalThis.window = {
    matchMedia: () => ({ matches: osDark }),
    getComputedStyle: (el) => {
      if (el === document.body || el === document.documentElement) {
        // Simulate tokens.css fallback surface following media query unless locked by host attribute
        const hostLight = document.documentElement.getAttribute('data-host-color-scheme') === 'light';
        const darkActive = osDark && !hostLight;
        return {
          backgroundColor: darkActive ? 'rgb(21, 24, 30)' : 'rgb(255, 255, 255)',
          color: darkActive ? 'rgb(230, 234, 240)' : 'rgb(30, 36, 46)',
          getPropertyValue: (prop) => {
            if (prop === '--fallback-bg') return darkActive ? 'hsl(222 18% 10%)' : 'hsl(0 0% 100%)';
            if (prop === '--fallback-fg') return darkActive ? 'hsl(214 24% 92%)' : 'hsl(215 22% 15%)';
            return '';
          },
        };
      }
      return null;
    },
  };

  t.after(() => {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  });

  applyAppearanceToRoot(document.documentElement, {});
  assert.equal(document.documentElement.getAttribute('data-color-scheme'), 'dark');
  assert.equal(document.documentElement.hasAttribute('data-host-color-scheme'), false);

  // Switch OS to light mode -> fallback updates to light and data-color-scheme unlocks to 'light'
  osDark = false;
  applyAppearanceToRoot(document.documentElement, {});
  assert.equal(document.documentElement.getAttribute('data-color-scheme'), 'light');

  // Switch OS back to dark mode -> data-color-scheme returns to 'dark'
  osDark = true;
  applyAppearanceToRoot(document.documentElement, {});
  assert.equal(document.documentElement.getAttribute('data-color-scheme'), 'dark');
});

test('floating chart tooltip clamps against the visible scroll/viewport intersection rather than an oversized panel', (t) => {
  const prevWin = globalThis.window;
  const { document } = createMockDom();
  globalThis.window = { innerWidth: 420, innerHeight: 300 };

  t.after(() => {
    globalThis.window = prevWin;
  });

  const viewPane = document.createElement('div');
  viewPane.className = 'view-pane';
  viewPane.getBoundingClientRect = () => ({ left: 0, top: 40, right: 420, bottom: 300, width: 420, height: 260 });

  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.getBoundingClientRect = () => ({ left: 10, top: -180, right: 410, bottom: 520, width: 400, height: 700 });

  const wrap = document.createElement('div');
  wrap.className = 'step-trend-wrap';
  wrap.getBoundingClientRect = () => ({ left: 20, top: -20, right: 400, bottom: 160, width: 380, height: 180 });

  const tip = document.createElement('div');
  tip.setAttribute('hidden', '');
  wrap.appendChild(tip);
  panel.appendChild(wrap);
  viewPane.appendChild(panel);
  document.body.appendChild(viewPane);

  const ctrl = createFloatingChartTooltipController({
    containerEl: wrap,
    tooltipEl: tip,
    defaultTipWidth: 184,
    defaultTipHeight: 46,
    clipSelector: '.view-pane, .panel',
  });

  // Pointer is near the top of the visible viewport (y = 85 -> anchorY = 105 inside wrap which starts at top=-20)
  // `aboveY` = 105 - 46 - 14 = 45, whereas minY inside viewPane (top=40) is (40 - (-20) + 6) = 66.
  ctrl.show({
    fallbackX: 160,
    fallbackY: 105,
    pointer: { clientX: 180, clientY: 85 },
  });

  const topPx = parseInt(tip.style.getPropertyValue('--tip-y'), 10);
  assert.ok(topPx >= 66, `expected tooltip top (${topPx}px) to remain inside visible view-pane (>= 66px)`);
  ctrl.destroy();
});
