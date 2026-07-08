// Minimal dependency-free SVG chart helpers. No external chart library is
// used — MV3's CSP blocks remote/CDN scripts, and bundling one felt like
// more moving parts than a handful of small hand-rolled renderers.

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// Wires hover on legend rows (elements with [data-legend-label] inside
// legendContainer) to highlight the matching donut segment, and dims the
// rest — ties the two together as one visual unit instead of two separate
// pieces that happen to sit side by side.
export function linkDonutLegend(chartContainer, legendContainer) {
  const segments = Array.from(chartContainer.querySelectorAll('.chart-donut-segment'));
  const rows = Array.from(legendContainer.querySelectorAll('[data-legend-label]'));
  if (segments.length === 0 || rows.length === 0) return;

  const setActive = (label) => {
    for (const seg of segments) {
      const isMatch = seg.dataset.label === label;
      seg.classList.toggle('highlighted', isMatch);
      seg.style.opacity = !label || isMatch ? '1' : '0.35';
    }
  };

  for (const row of rows) {
    row.addEventListener('mouseenter', () => setActive(row.dataset.legendLabel));
    row.addEventListener('mouseleave', () => setActive(null));
  }
  for (const seg of segments) {
    seg.addEventListener('mouseenter', () => setActive(seg.dataset.label));
    seg.addEventListener('mouseleave', () => setActive(null));
  }
}

// segments: [{ label, value, color }]
export function renderDonutChart(container, segments, { size = 160, thickness = 26, centerLabel = '' } = {}) {
  container.innerHTML = '';
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
  const radius = (size - thickness) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;

  const wrap = document.createElement('div');
  wrap.className = 'chart-donut-wrap';
  wrap.style.width = `${size}px`;
  wrap.style.height = `${size}px`;

  const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'chart-donut' });

  if (total <= 0) {
    svg.appendChild(svgEl('circle', {
      cx, cy, r: radius, fill: 'none', stroke: 'var(--border)', 'stroke-width': thickness,
    }));
  } else {
    let offset = 0;
    for (const seg of segments) {
      const value = Math.max(seg.value, 0);
      if (value <= 0) continue;
      const fraction = value / total;
      const dash = fraction * circumference;
      const circle = svgEl('circle', {
        cx, cy, r: radius, fill: 'none', stroke: seg.color, 'stroke-width': thickness,
        'stroke-dasharray': `${dash} ${circumference - dash}`,
        'stroke-dashoffset': -offset,
        transform: `rotate(-90 ${cx} ${cy})`,
        class: 'chart-donut-segment',
      });
      circle.dataset.label = seg.label;
      circle.dataset.value = String(value);
      svg.appendChild(circle);
      offset += dash;
    }
  }

  wrap.appendChild(svg);

  if (centerLabel) {
    const label = document.createElement('div');
    label.className = 'chart-donut-center';
    label.textContent = centerLabel;
    wrap.appendChild(label);
  }

  container.appendChild(wrap);
}

// bars: [{ label, value, color, target }]
export function renderBarChart(container, bars, { height = 160, formatValue = (v) => v } = {}) {
  container.innerHTML = '';
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.target || 0)));
  const wrap = document.createElement('div');
  wrap.className = 'chart-bars';
  wrap.style.height = `${height}px`;

  for (const bar of bars) {
    const col = document.createElement('div');
    col.className = 'chart-bar-col';

    const track = document.createElement('div');
    track.className = 'chart-bar-track';

    const fill = document.createElement('div');
    fill.className = 'chart-bar-fill';
    const pct = Math.min(100, (Math.max(bar.value, 0) / max) * 100);
    fill.style.height = '0%';
    fill.style.background = bar.color || 'var(--accent)';
    track.appendChild(fill);

    if (bar.target !== undefined && bar.target > 0) {
      const targetLine = document.createElement('div');
      targetLine.className = 'chart-bar-target';
      targetLine.style.bottom = `${Math.min(100, (bar.target / max) * 100)}%`;
      track.appendChild(targetLine);
    }

    const valueLabel = document.createElement('div');
    valueLabel.className = 'chart-bar-value';
    valueLabel.textContent = formatValue(bar.value);

    const label = document.createElement('div');
    label.className = 'chart-bar-label';
    label.textContent = bar.label;

    col.append(valueLabel, track, label);
    wrap.appendChild(col);

    requestAnimationFrame(() => { fill.style.height = `${pct}%`; });
  }

  container.appendChild(wrap);
}

// values: [number], simple polyline sparkline
export function renderSparkline(container, values, { width = 240, height = 60, color = 'var(--accent)' } = {}) {
  container.innerHTML = '';
  if (!values || values.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'sparkline-empty';
    empty.textContent = 'No data yet';
    container.appendChild(empty);
    return;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = width / Math.max(1, values.length - 1);

  const points = values.map((v, i) => {
    const x = i * step;
    const y = height - ((v - min) / range) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height, preserveAspectRatio: 'none', class: 'chart-sparkline' });
  const path = svgEl('polyline', {
    points: points.join(' '),
    fill: 'none',
    stroke: color,
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  svg.appendChild(path);

  const lastPoint = points[points.length - 1].split(',');
  svg.appendChild(svgEl('circle', { cx: lastPoint[0], cy: lastPoint[1], r: 3, fill: color }));

  container.appendChild(svg);

  // Animate the line drawing in left-to-right on first render.
  const length = path.getTotalLength();
  path.style.strokeDasharray = `${length}`;
  path.style.strokeDashoffset = `${length}`;
  requestAnimationFrame(() => {
    path.style.transition = 'stroke-dashoffset 700ms cubic-bezier(0.4, 0, 0.2, 1)';
    path.style.strokeDashoffset = '0';
  });
}

// Single-source "money flow" ribbon diagram (a simplified Sankey): one
// source bar fans out into curved ribbons toward per-target bars, ribbon
// thickness proportional to value. Used for "income -> where it went".
export function renderMoneyFlow(container, { targets }, { width = 600, height = 240, gap = 6, minSegment = 24 } = {}) {
  container.innerHTML = '';
  const items = targets.filter((t) => t.value > 0).sort((a, b) => b.value - a.value);
  const total = items.reduce((sum, t) => sum + t.value, 0);

  if (total <= 0 || items.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🌊</div><div>Nothing to show yet</div></div>';
    return;
  }

  const barWidth = 6;
  const topPad = 6;
  const totalGap = gap * (items.length - 1);
  const usableHeight = Math.max(height - topPad * 2 - totalGap, 10);
  const midX = width / 2;

  // Highly skewed values (e.g. a large "Remaining" next to small categories)
  // would otherwise crush small segments to sub-pixel slivers with
  // unreadable, overlapping labels — so every item gets a height floor, and
  // only the space left over is distributed proportionally to value.
  const reserved = Math.min(minSegment * items.length, usableHeight);
  const extra = Math.max(usableHeight - reserved, 0);
  const flooredMin = usableHeight / items.length <= minSegment ? usableHeight / items.length : minSegment;
  const segmentHeights = items.map((item) => flooredMin + (item.value / total) * extra);

  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height, preserveAspectRatio: 'none', class: 'money-flow-svg' });

  const sourceHeight = height - topPad * 2;
  svg.appendChild(svgEl('rect', { x: 0, y: topPad, width: barWidth, height: sourceHeight, rx: 3, class: 'money-flow-source' }));

  const segments = [];
  let sourceCursor = topPad;
  let targetCursor = topPad;
  items.forEach((item, i) => {
    const segHeight = segmentHeights[i];
    segments.push({ item, sy0: sourceCursor, sy1: sourceCursor + segHeight, ty0: targetCursor, ty1: targetCursor + segHeight, segHeight });
    sourceCursor += segHeight + gap;
    targetCursor += segHeight + gap;
  });

  const linkGroup = svgEl('g', { class: 'money-flow-links' });
  const frontGroup = svgEl('g', { class: 'money-flow-front' });

  for (const seg of segments) {
    const { item, sy0, sy1, ty0, ty1, segHeight } = seg;
    const path = svgEl('path', {
      d: `M ${barWidth},${sy0} C ${midX},${sy0} ${midX},${ty0} ${width - barWidth},${ty0} L ${width - barWidth},${ty1} C ${midX},${ty1} ${midX},${sy1} ${barWidth},${sy1} Z`,
      fill: item.color,
      class: 'money-flow-link',
    });
    path.dataset.label = item.label;
    linkGroup.appendChild(path);

    const g = svgEl('g', { class: 'money-flow-item' });
    g.dataset.label = item.label;
    g.appendChild(svgEl('rect', { x: width - barWidth, y: ty0, width: barWidth, height: segHeight, rx: 3, fill: item.color }));

    const label = svgEl('text', { x: width - barWidth - 10, y: (ty0 + ty1) / 2 - 3, 'text-anchor': 'end', class: 'money-flow-label' });
    label.textContent = item.label;
    g.appendChild(label);

    const valueLabel = svgEl('text', { x: width - barWidth - 10, y: (ty0 + ty1) / 2 + 12, 'text-anchor': 'end', class: 'money-flow-value' });
    valueLabel.textContent = item.valueLabel || '';
    g.appendChild(valueLabel);

    frontGroup.appendChild(g);
  }

  svg.append(linkGroup, frontGroup);
  container.appendChild(svg);

  // Hover a target -> highlight its ribbon, dim the rest.
  const allLinks = Array.from(linkGroup.children);
  const allItems = Array.from(frontGroup.children);
  const setActive = (label) => {
    for (const link of allLinks) link.classList.toggle('dimmed', label && link.dataset.label !== label);
    for (const g of allItems) g.classList.toggle('dimmed', label && g.dataset.label !== label);
  };
  for (const g of allItems) {
    g.addEventListener('mouseenter', () => setActive(g.dataset.label));
    g.addEventListener('mouseleave', () => setActive(null));
  }

  // Ribbons grow in from the source on first render.
  linkGroup.style.transformOrigin = '0 50%';
  linkGroup.style.transform = 'scaleX(0)';
  requestAnimationFrame(() => {
    linkGroup.style.transition = 'transform 600ms cubic-bezier(0.4, 0, 0.2, 1)';
    linkGroup.style.transform = 'scaleX(1)';
  });
}
