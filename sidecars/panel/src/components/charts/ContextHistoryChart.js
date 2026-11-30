/**
 * @fileoverview Compact Context Window History & Compaction Sparkline (`ContextHistoryChart.js`).
 * Renders per-step context token usage as an SVG area line chart, highlights automatic
 * compaction events (`isCompactionStep`), and surfaces total compaction count + peak usage.
 */

import { defineComponent } from '../../core/component.js';
import { h, patchAttr, patchClasses, patchText } from '../../core/domPatch.js';
import { formatTokens } from '../../core/formatters.js';
import { SVG_NS } from '../../icons/SvgIcon.js';
import { t } from '../../i18n/index.js';

const MAX_HISTORY_POINTS = 64;
const DEFAULT_VB_W = 320;
const VB_H = 58;
const PAD = { top: 8, right: 8, bottom: 8, left: 6 };

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

/**
 * Extract chronological context-usage points and compaction count from conversation steps.
 * Preserves all compaction points and their immediate pre-compaction peaks during downsampling.
 * Uses post-compaction context level for compaction steps so pre-compaction request prompts do not inflate peaks.
 * @param {Array<object>} rawSteps
 * @param {number} [currentTokens=0]
 * @returns {{ points: Array<{stepIndex:number, used:number, isCompaction:boolean}>, compactionCount: number, peakTokens: number }}
 */
export function extractContextHistory(rawSteps, currentTokens = 0) {
  const steps = Array.isArray(rawSteps) ? rawSteps.slice() : [];
  if (steps.length === 0) {
    return { points: [], compactionCount: 0, peakTokens: 0 };
  }

  steps.sort((a, b) => Number(a?.stepIndex || 0) - Number(b?.stepIndex || 0));

  let compactionCount = 0;
  let peakTokens = 0;
  const fullPoints = [];

  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i];
    if (!st || st.isImageGenStep) continue;
    const isCompaction = Boolean(st.isCompactionStep);
    if (isCompaction) compactionCount += 1;

    const rawUsed = Math.max(0, Number(st.contextTokens || 0));
    if (!isCompaction && rawUsed <= 0) continue;

    if (!isCompaction && rawUsed > peakTokens) {
      peakTokens = rawUsed;
    }

    fullPoints.push({
      stepIndex: Number(st.stepIndex ?? i),
      used: rawUsed,
      summaryTokens:
        Math.max(0, Number(st.responseTokens || 0)) || Math.max(0, Number(st.outputTokens || 0)),
      isCompaction,
    });
  }

  // Calibrate compaction step y-values to post-compaction context level without causing upward spikes
  for (let i = 0; i < fullPoints.length; i += 1) {
    if (!fullPoints[i].isCompaction) continue;
    let prevBaseline = null;
    for (let k = i - 1; k >= 0; k -= 1) {
      if (fullPoints[k].used > 0 || !fullPoints[k].isCompaction) {
        prevBaseline = fullPoints[k].used;
        break;
      }
    }
    let nextNormalUsed = null;
    for (let j = i + 1; j < fullPoints.length; j += 1) {
      if (!fullPoints[j].isCompaction && fullPoints[j].used > 0) {
        nextNormalUsed = fullPoints[j].used;
        break;
      }
    }
    const summaryFallback = fullPoints[i].summaryTokens;
    const clampToPrev = (val) =>
      prevBaseline !== null && prevBaseline > 0 ? Math.min(val, prevBaseline) : val;

    if (nextNormalUsed !== null) {
      if (prevBaseline === null || nextNormalUsed < prevBaseline) {
        fullPoints[i].used = nextNormalUsed;
      } else {
        fullPoints[i].used = clampToPrev(summaryFallback);
      }
    } else if (Number(currentTokens) > 0) {
      const cur = Math.max(0, Number(currentTokens));
      fullPoints[i].used =
        prevBaseline === null || cur < prevBaseline ? cur : clampToPrev(summaryFallback);
    } else {
      fullPoints[i].used = clampToPrev(summaryFallback);
    }
    if (fullPoints[i].used > peakTokens) {
      peakTokens = fullPoints[i].used;
    }
  }

  const normalizedPoints = fullPoints.map(({ stepIndex, used, isCompaction }) => ({
    stepIndex,
    used,
    isCompaction,
  }));

  if (normalizedPoints.length <= MAX_HISTORY_POINTS) {
    return { points: normalizedPoints, compactionCount, peakTokens };
  }

  // Downsample while pinning first, last, global peak (preferring non-compaction on tie), all compaction points, and their preceding peak
  let peakIdx = 0;
  let maxPointUsed = -1;
  let peakIsCompaction = true;
  for (let i = 0; i < normalizedPoints.length; i += 1) {
    const pt = normalizedPoints[i];
    if (
      pt.used > maxPointUsed ||
      (pt.used === maxPointUsed && peakIsCompaction && !pt.isCompaction)
    ) {
      maxPointUsed = pt.used;
      peakIdx = i;
      peakIsCompaction = pt.isCompaction;
    }
  }

  const pinned = new Set([0, normalizedPoints.length - 1, peakIdx]);
  for (let i = 0; i < normalizedPoints.length; i += 1) {
    if (normalizedPoints[i].isCompaction) {
      pinned.add(i);
      if (i > 0) pinned.add(i - 1);
    }
  }

  let selectedIndices = Array.from(pinned).sort((a, b) => a - b);
  if (selectedIndices.length > MAX_HISTORY_POINTS) {
    // Enforce hard cap while keeping first, last, and global peak
    const mustKeep = new Set([0, normalizedPoints.length - 1, peakIdx]);
    const pool = selectedIndices.filter((idx) => !mustKeep.has(idx));
    const budget = Math.max(0, MAX_HISTORY_POINTS - mustKeep.size);
    const step = pool.length / Math.max(1, budget);
    const capped = new Set(mustKeep);
    for (let k = 0; k < budget; k += 1) {
      capped.add(pool[Math.min(pool.length - 1, Math.floor(k * step))]);
    }
    selectedIndices = Array.from(capped).sort((a, b) => a - b);
  } else {
    const remainingSlots = MAX_HISTORY_POINTS - selectedIndices.length;
    if (remainingSlots > 0) {
      const step = (normalizedPoints.length - 1) / (remainingSlots + 1);
      for (let k = 1; k <= remainingSlots; k += 1) {
        pinned.add(Math.round(k * step));
      }
      selectedIndices = Array.from(pinned).sort((a, b) => a - b);
    }
  }

  const sampled = selectedIndices.map((idx) => normalizedPoints[idx]);

  return { points: sampled, compactionCount, peakTokens };
}

export const ContextHistoryChart = defineComponent({
  name: 'ContextHistoryChart',
  setup({ onCleanup }) {
    const titleEl = h('span', { className: 'ctx-history-title', text: t('ctx.historyTitle') });
    const compactionBadgeEl = h('span', {
      className: 'ctx-compaction-badge text-mono',
      text: t('ctx.historyNoCompaction'),
    });
    const metaEl = h('span', { className: 'ctx-history-meta text-mono', text: '' });

    const headerEl = h('div', { className: 'ctx-history-header' }, [
      h('span', { className: 'ctx-history-left' }, [titleEl, compactionBadgeEl]),
      metaEl,
    ]);

    const gradId = `ctx-hist-grad-${Math.random().toString(36).slice(2, 9)}`;
    const svgEl = createSvgEl('svg', {
      class: 'ctx-history-svg',
      viewBox: `0 0 ${DEFAULT_VB_W} ${VB_H}`,
      'aria-hidden': 'true',
    });

    const defsEl = createSvgEl('defs');
    const gradEl = createSvgEl('linearGradient', {
      id: gradId,
      x1: '0',
      y1: '0',
      x2: '0',
      y2: '1',
    });
    gradEl.appendChild(
      createSvgEl('stop', {
        offset: '0%',
        'stop-color': 'var(--accent-primary)',
        'stop-opacity': '0.28',
      })
    );
    gradEl.appendChild(
      createSvgEl('stop', {
        offset: '100%',
        'stop-color': 'var(--accent-primary)',
        'stop-opacity': '0.02',
      })
    );
    defsEl.appendChild(gradEl);

    const gridLineTop = createSvgEl('line', {
      class: 'ctx-history-grid-line',
      x1: PAD.left,
      y1: PAD.top,
      x2: DEFAULT_VB_W - PAD.right,
      y2: PAD.top,
    });
    const gridLineBottom = createSvgEl('line', {
      class: 'ctx-history-grid-line',
      x1: PAD.left,
      y1: VB_H - PAD.bottom,
      x2: DEFAULT_VB_W - PAD.right,
      y2: VB_H - PAD.bottom,
    });
    const areaPathEl = createSvgEl('path', {
      class: 'ctx-history-area',
      fill: `url(#${gradId})`,
      d: '',
    });
    const linePathEl = createSvgEl('path', {
      class: 'ctx-history-line',
      fill: 'none',
      d: '',
    });
    const markersGroupEl = createSvgEl('g', { class: 'ctx-history-markers' });
    const hoverGuideEl = createSvgEl('line', {
      class: 'ctx-history-hover-line',
      x1: 0,
      y1: PAD.top,
      x2: 0,
      y2: VB_H - PAD.bottom,
      visibility: 'hidden',
    });
    const hoverDotEl = createSvgEl('circle', {
      class: 'ctx-history-hover-dot',
      cx: 0,
      cy: 0,
      r: 3.2,
      visibility: 'hidden',
    });
    const peakLabelEl = createSvgEl('text', {
      class: 'ctx-history-peak-label',
      x: DEFAULT_VB_W - PAD.right,
      y: PAD.top + 8,
      'text-anchor': 'end',
    });

    for (const child of [
      defsEl,
      gridLineTop,
      gridLineBottom,
      areaPathEl,
      linePathEl,
      markersGroupEl,
      hoverGuideEl,
      hoverDotEl,
      peakLabelEl,
    ]) {
      svgEl.appendChild(child);
    }

    const chartWrapEl = h('div', { className: 'ctx-history-chart-wrap' }, [svgEl]);
    const rootEl = h('div', { className: 'ctx-history-box', hidden: true }, [
      headerEl,
      chartWrapEl,
    ]);

    let currentState = {
      points: [],
      coords: [],
      compactionCount: 0,
      peakTokens: 0,
      limitTokens: 0,
      renderW: DEFAULT_VB_W,
    };
    let hoveredStepIndex = null;

    function resolveRenderWidth() {
      const cw = Number(chartWrapEl.clientWidth || 0);
      if (cw > 60) return Math.round(cw);
      const rect = chartWrapEl.getBoundingClientRect?.();
      if (rect && rect.width > 60) return Math.round(rect.width);
      return DEFAULT_VB_W;
    }

    function syncDefaultMeta() {
      const { compactionCount, peakTokens } = currentState;
      patchText(titleEl, t('ctx.historyTitle'));
      if (compactionCount > 0) {
        patchText(compactionBadgeEl, t('ctx.historyCompactions', { count: compactionCount }));
        patchClasses(compactionBadgeEl, { 'has-compactions': true });
      } else {
        patchText(compactionBadgeEl, t('ctx.historyNoCompaction'));
        patchClasses(compactionBadgeEl, { 'has-compactions': false });
      }
      patchText(
        metaEl,
        peakTokens > 0 ? t('ctx.historyPeak', { peak: formatTokens(peakTokens) }) : ''
      );
    }

    function applyHoverAt(idx) {
      const { points, coords } = currentState;
      const pt = points[idx];
      const coord = coords[idx];
      if (!pt || !coord) {
        clearHover();
        return;
      }
      hoveredStepIndex = pt.stepIndex;

      hoverGuideEl.setAttribute('x1', coord.x.toFixed(1));
      hoverGuideEl.setAttribute('x2', coord.x.toFixed(1));
      hoverGuideEl.setAttribute('visibility', 'visible');

      hoverDotEl.setAttribute('cx', coord.x.toFixed(1));
      hoverDotEl.setAttribute('cy', coord.y.toFixed(1));
      hoverDotEl.setAttribute(
        'class',
        pt.isCompaction ? 'ctx-history-hover-dot is-compaction' : 'ctx-history-hover-dot'
      );
      hoverDotEl.setAttribute('visibility', 'visible');

      const baseText = t('ctx.historyHoverStep', {
        step: pt.stepIndex,
        tokens: formatTokens(pt.used),
      });
      patchText(
        metaEl,
        pt.isCompaction ? `${baseText} · ${t('ctx.historyCompactedTag')}` : baseText
      );
    }

    function clearHover() {
      hoveredStepIndex = null;
      hoverGuideEl.setAttribute('visibility', 'hidden');
      hoverDotEl.setAttribute('visibility', 'hidden');
      syncDefaultMeta();
    }

    function onPointerMove(ev) {
      const { points, coords, renderW } = currentState;
      if (!points.length || !coords.length) return;
      const rect = svgEl.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const vbW = Number(renderW || DEFAULT_VB_W);
      const relX = ((ev.clientX - rect.left) / rect.width) * vbW;
      let nearestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < coords.length; i += 1) {
        const d = Math.abs(coords[i].x - relX);
        if (d < bestDist) {
          bestDist = d;
          nearestIdx = i;
        }
      }
      applyHoverAt(nearestIdx);
    }

    svgEl.addEventListener('pointermove', onPointerMove);
    svgEl.addEventListener('pointerleave', clearHover);

    function renderChartGeometry() {
      const { points, compactionCount, peakTokens, limitTokens } = currentState;
      const shouldShow = points.length >= 2 || compactionCount > 0;
      if (!shouldShow) return;

      const renderW = resolveRenderWidth();
      svgEl.setAttribute('viewBox', `0 0 ${renderW} ${VB_H}`);
      gridLineTop.setAttribute('x2', String(renderW - PAD.right));
      gridLineBottom.setAttribute('x2', String(renderW - PAD.right));
      peakLabelEl.setAttribute('x', String(renderW - PAD.right));

      const plotW = Math.max(20, renderW - PAD.left - PAD.right);
      const plotH = VB_H - PAD.top - PAD.bottom;
      const baseline = VB_H - PAD.bottom;
      const maxVal = Math.max(peakTokens, 1);

      const coords = points.map((pt, idx) => {
        const x =
          points.length === 1
            ? PAD.left + plotW / 2
            : PAD.left + (idx / (points.length - 1)) * plotW;
        const y = baseline - (Math.max(0, pt.used) / maxVal) * plotH;
        return { x, y };
      });

      const lineD = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        .join(' ');
      const areaD =
        coords.length >= 2
          ? `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${baseline.toFixed(1)} L${coords[0].x.toFixed(1)},${baseline.toFixed(1)} Z`
          : '';

      linePathEl.setAttribute('d', lineD);
      areaPathEl.setAttribute('d', areaD);
      peakLabelEl.textContent = formatTokens(peakTokens);

      while (markersGroupEl.firstChild) {
        markersGroupEl.removeChild(markersGroupEl.firstChild);
      }

      for (let i = 0; i < points.length; i += 1) {
        const pt = points[i];
        const c = coords[i];
        if (pt.isCompaction) {
          markersGroupEl.appendChild(
            createSvgEl('line', {
              class: 'ctx-history-compaction-line',
              x1: c.x.toFixed(1),
              y1: PAD.top,
              x2: c.x.toFixed(1),
              y2: baseline,
            })
          );
          markersGroupEl.appendChild(
            createSvgEl('circle', {
              class: 'ctx-history-compaction-dot',
              cx: c.x.toFixed(1),
              cy: c.y.toFixed(1),
              r: 2.8,
            })
          );
        }
      }

      if (coords.length > 0) {
        const lastC = coords[coords.length - 1];
        markersGroupEl.appendChild(
          createSvgEl('circle', {
            class: 'ctx-history-last-dot',
            cx: lastC.x.toFixed(1),
            cy: lastC.y.toFixed(1),
            r: 2.5,
          })
        );
      }

      currentState = { points, coords, compactionCount, peakTokens, limitTokens, renderW };
      if (hoveredStepIndex !== null) {
        const matchedIdx = points.findIndex((p) => p.stepIndex === hoveredStepIndex);
        if (matchedIdx >= 0) {
          applyHoverAt(matchedIdx);
        } else {
          clearHover();
        }
      } else {
        syncDefaultMeta();
      }
    }

    function update({ steps, limitTokens = 0, currentTokens = 0 } = {}) {
      const { points, compactionCount, peakTokens } = extractContextHistory(steps, currentTokens);
      const shouldShow = points.length >= 2 || compactionCount > 0;
      patchAttr(rootEl, 'hidden', !shouldShow);

      if (!shouldShow) {
        currentState = {
          points: [],
          coords: [],
          compactionCount,
          peakTokens,
          limitTokens,
          renderW: resolveRenderWidth(),
        };
        clearHover();
        return;
      }

      currentState = {
        points,
        coords: [],
        compactionCount,
        peakTokens,
        limitTokens,
        renderW: resolveRenderWidth(),
      };
      renderChartGeometry();
    }

    let resizeObs = null;
    let onWinResize = null;
    if (typeof ResizeObserver === 'function') {
      resizeObs = new ResizeObserver(() => {
        const nextW = resolveRenderWidth();
        if (nextW !== currentState.renderW) {
          renderChartGeometry();
        }
      });
      resizeObs.observe(chartWrapEl);
    } else if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      onWinResize = () => {
        const nextW = resolveRenderWidth();
        if (nextW !== currentState.renderW) {
          renderChartGeometry();
        }
      };
      window.addEventListener('resize', onWinResize);
    }

    onCleanup(() => {
      svgEl.removeEventListener('pointermove', onPointerMove);
      svgEl.removeEventListener('pointerleave', clearHover);
      resizeObs?.disconnect();
      resizeObs = null;
      if (onWinResize && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('resize', onWinResize);
        onWinResize = null;
      }
    });

    return {
      el: rootEl,
      refs: { update },
    };
  },
});
