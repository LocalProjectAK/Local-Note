export type ChartType = 'bar' | 'line' | 'pie';

export interface ChartDataRow {
  id: string;
  label: string;
  value: string;
}

export interface ChartParsedRow {
  label: string;
  value: number;
}

export interface ChartSpec {
  version: 1;
  type: ChartType;
  title: string;
  unit: string;
  rows: ChartParsedRow[];
}

// Color-blind-friendly Okabe-Ito inspired palette with strong contrast on white (#ffffff)
export const CHART_PALETTE = [
  '#0072b2', // blue
  '#e69f00', // amber-orange
  '#009e73', // bluish green
  '#cc79a7', // reddish purple
  '#d55e00', // vermilion
  '#0284c7', // sky cyan
  '#6d28d9', // deep violet
  '#475569', // slate
] as const;

export function createDefaultChartRows(): ChartDataRow[] {
  return [
    {id: 'row_1', label: 'Sample A', value: '42'},
    {id: 'row_2', label: 'Sample B', value: '68'},
    {id: 'row_3', label: 'Sample C', value: '55'},
  ];
}

export function parseNumericValue(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '').replace(/^[$€£]\s*/, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return num;
}

export function normalizeChartRows(
  rows: ChartDataRow[],
): {validRows: ChartParsedRow[]; invalidRowIds: string[]} {
  const validRows: ChartParsedRow[] = [];
  const invalidRowIds: string[] = [];

  rows.forEach((row, index) => {
    const parsed = parseNumericValue(row.value);
    if (parsed === null) {
      invalidRowIds.push(row.id);
      return;
    }
    const label = row.label.trim() || `Item ${index + 1}`;
    validRows.push({label, value: parsed});
  });

  return {validRows, invalidRowIds};
}

export function formatChartNumber(value: number): string {
  if (Object.is(value, -0) || value === 0) return '0';
  const rounded = Number(value.toFixed(4));
  return rounded.toLocaleString('en-US', {maximumFractionDigits: 4});
}

export function formatChartValue(value: number, unit = ''): string {
  const numStr = formatChartNumber(value);
  const trimmedUnit = unit.trim();
  if (!trimmedUnit) return numStr;
  if (trimmedUnit === '$' || trimmedUnit === '€' || trimmedUnit === '£') {
    return value < 0
      ? `-${trimmedUnit}${formatChartNumber(Math.abs(value))}`
      : `${trimmedUnit}${numStr}`;
  }
  if (
    trimmedUnit.startsWith('%') ||
    trimmedUnit.startsWith('°') ||
    trimmedUnit.startsWith('‰')
  ) {
    return `${numStr}${trimmedUnit}`;
  }
  return `${numStr} ${trimmedUnit}`;
}

export function computeNiceAxisBounds(
  values: number[],
  targetTickCount = 5,
): {min: number; max: number; step: number; ticks: number[]} {
  const finite = values.filter((v) => Number.isFinite(v));
  const rawMin = finite.length > 0 ? Math.min(0, ...finite) : 0;
  const rawMax = finite.length > 0 ? Math.max(0, ...finite) : 10;

  let span = rawMax - rawMin;
  if (span === 0) {
    span = rawMax === 0 ? 10 : Math.abs(rawMax);
  }

  const rawStep = span / Math.max(1, targetTickCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const fraction = rawStep / magnitude;

  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const step = niceFraction * magnitude;
  const min = rawMin < 0 ? Math.floor(rawMin / step) * step : 0;
  let max = Math.ceil(rawMax / step) * step;
  if (max === min) {
    max = min + step;
  }

  const ticks: number[] = [];
  const count = Math.round((max - min) / step);
  for (let i = 0; i <= count; i++) {
    const val = Number((min + i * step).toPrecision(10));
    ticks.push(Object.is(val, -0) ? 0 : val);
  }

  return {min, max, step, ticks};
}

export interface PieSlice {
  label: string;
  value: number;
  percent: number;
  startAngle: number;
  endAngle: number;
  color: string;
}

export function computePieSlices(rows: ChartParsedRow[]): PieSlice[] {
  const positiveRows = rows.map((r) => ({
    label: r.label,
    value: Math.max(0, r.value),
  }));
  const total = positiveRows.reduce((acc, r) => acc + r.value, 0);
  if (total <= 0) return [];

  let currentAngle = -Math.PI / 2;
  return positiveRows.map((row, idx) => {
    const ratio = row.value / total;
    const sweep = ratio * Math.PI * 2;
    const slice: PieSlice = {
      label: row.label,
      value: row.value,
      percent: ratio * 100,
      startAngle: currentAngle,
      endAngle: currentAngle + sweep,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    };
    currentAngle += sweep;
    return slice;
  });
}

export function serializeChartSpec(spec: ChartSpec): string {
  return JSON.stringify({
    version: 1,
    type: spec.type,
    title: spec.title.trim(),
    unit: spec.unit.trim(),
    rows: spec.rows.map((r) => ({
      label: r.label.trim() || 'Item',
      value: Number(r.value),
    })),
  });
}

export function parseChartSpec(raw: string | null | undefined): ChartSpec | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ChartSpec>;
    if (
      !parsed ||
      (parsed.type !== 'bar' && parsed.type !== 'line' && parsed.type !== 'pie') ||
      !Array.isArray(parsed.rows) ||
      parsed.rows.length === 0
    ) {
      return null;
    }
    const rows: ChartParsedRow[] = [];
    for (const r of parsed.rows) {
      if (
        !r ||
        typeof r.label !== 'string' ||
        typeof r.value !== 'number' ||
        !Number.isFinite(r.value)
      ) {
        return null;
      }
      rows.push({label: r.label, value: r.value});
    }
    return {
      version: 1,
      type: parsed.type,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      unit: typeof parsed.unit === 'string' ? parsed.unit : '',
      rows,
    };
  } catch {
    return null;
  }
}

const FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", "Noto Sans", sans-serif';

function fitTextWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 8) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  negative: boolean,
) {
  const r = Math.min(radius, w / 2, Math.abs(h));
  ctx.beginPath();
  if (!negative) {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h - r);
    ctx.quadraticCurveTo(x, y + h, x + r, y + h);
    ctx.lineTo(x + w - r, y + h);
    ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - r);
    ctx.lineTo(x + w, y);
  }
  ctx.closePath();
  ctx.fill();
}

export function renderChartToCanvas(
  canvas: HTMLCanvasElement,
  spec: ChartSpec,
  logicalWidth = 720,
  logicalHeight = 440,
  dpr = 2,
): void {
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  // Clean #ffffff card surface
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  // Subtle crisp card outline so chart stays cleanly framed on both light & dark notes
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, logicalWidth - 1, logicalHeight - 1);

  const title = spec.title.trim();
  const unit = spec.unit.trim();
  const hasTitle = title.length > 0;
  const hasUnit = unit.length > 0;

  let topPad = 24;
  if (hasTitle || hasUnit) {
    if (hasTitle) {
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const maxTitleW = hasUnit ? logicalWidth - 180 : logicalWidth - 56;
      ctx.fillText(fitTextWithEllipsis(ctx, title, maxTitleW), 28, 22);
    }
    if (hasUnit) {
      ctx.font = `600 12px ${FONT_STACK}`;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = hasTitle ? 'right' : 'left';
      ctx.textBaseline = 'top';
      const unitLabel = `Unit: ${unit}`;
      ctx.fillText(unitLabel, hasTitle ? logicalWidth - 28 : 28, hasTitle ? 26 : 22);
    }
    topPad = 60;
  }

  if (spec.rows.length === 0) {
    ctx.font = `500 14px ${FONT_STACK}`;
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      'Enter at least one numeric value to preview your chart',
      logicalWidth / 2,
      logicalHeight / 2,
    );
    ctx.restore();
    return;
  }

  if (spec.type === 'pie') {
    const slices = computePieSlices(spec.rows);
    if (slices.length === 0) {
      ctx.font = `500 14px ${FONT_STACK}`;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        'Enter positive values above 0 to draw Pie chart slices',
        logicalWidth / 2,
        logicalHeight / 2,
      );
      ctx.restore();
      return;
    }

    const bodyTop = topPad + 8;
    const bodyBottom = logicalHeight - 24;
    const bodyHeight = bodyBottom - bodyTop;

    const legendWidth = Math.min(310, logicalWidth * 0.45);
    const pieAreaWidth = logicalWidth - 48 - legendWidth - 16;
    const radius = Math.max(
      48,
      Math.min(pieAreaWidth / 2 - 8, bodyHeight / 2 - 8, 146),
    );
    const cx = 28 + pieAreaWidth / 2;
    const cy = bodyTop + bodyHeight / 2;

    for (const slice of slices) {
      if (slice.value <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, slice.startAngle, slice.endAngle);
      ctx.closePath();
      ctx.fillStyle = slice.color;
      ctx.fill();
      if (slices.filter((s) => s.value > 0).length > 1) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (slice.percent >= 7) {
        const midAngle = (slice.startAngle + slice.endAngle) / 2;
        const labelRadius = radius * 0.64;
        const lx = cx + Math.cos(midAngle) * labelRadius;
        const ly = cy + Math.sin(midAngle) * labelRadius;
        ctx.font = `700 13px ${FONT_STACK}`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(slice.percent)}%`, lx, ly);
      }
    }

    // Legend on the right
    const legendX = logicalWidth - legendWidth - 22;
    const maxLegendRows = Math.min(slices.length, 10);
    const rowHeight = Math.min(34, Math.max(24, bodyHeight / Math.max(1, maxLegendRows)));
    const legendStartY = Math.max(
      bodyTop,
      cy - (maxLegendRows * rowHeight) / 2,
    );

    for (let i = 0; i < maxLegendRows; i++) {
      const slice = slices[i];
      const ry = legendStartY + i * rowHeight + rowHeight / 2;

      ctx.fillStyle = slice.color;
      ctx.beginPath();
      ctx.roundRect(legendX, ry - 6.5, 13, 13, 3);
      ctx.fill();

      const valText = `${formatChartValue(slice.value, unit)} (${slice.percent.toFixed(1)}%)`;
      ctx.font = `600 13px ${FONT_STACK}`;
      const valWidth = ctx.measureText(valText).width;
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(valText, logicalWidth - 24, ry);

      ctx.font = `500 13px ${FONT_STACK}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      const maxLabelW = Math.max(40, legendWidth - valWidth - 30);
      ctx.fillText(
        fitTextWithEllipsis(ctx, slice.label, maxLabelW),
        legendX + 20,
        ry,
      );
    }

    if (slices.length > maxLegendRows) {
      ctx.font = `500 11px ${FONT_STACK}`;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(
        `+${slices.length - maxLegendRows} more items`,
        legendX + 18,
        legendStartY + maxLegendRows * rowHeight + 8,
      );
    }

    ctx.restore();
    return;
  }

  // Bar & Line cartesian plot area
  const bounds = computeNiceAxisBounds(
    spec.rows.map((r) => r.value),
    5,
  );
  ctx.font = `500 11px ${FONT_STACK}`;
  const maxTickWidth = Math.max(
    36,
    ...bounds.ticks.map((t) => ctx.measureText(formatChartNumber(t)).width),
  );

  const plotLeft = Math.min(96, 26 + maxTickWidth + 12);
  const plotRight = logicalWidth - 28;
  const plotTop = topPad + 14;
  const xLabelBand = spec.rows.length > 6 ? 56 : 42;
  const plotBottom = logicalHeight - xLabelBand - 12;
  const plotWidth = Math.max(40, plotRight - plotLeft);
  const plotHeight = Math.max(40, plotBottom - plotTop);

  const yForValue = (val: number) => {
    const ratio = (val - bounds.min) / (bounds.max - bounds.min);
    return plotBottom - ratio * plotHeight;
  };

  // Gridlines + Y-axis labels
  for (const tick of bounds.ticks) {
    const ty = yForValue(tick);
    const isZero = tick === 0;
    ctx.strokeStyle = isZero ? '#94a3b8' : '#e2e8f0';
    ctx.lineWidth = isZero ? 1.25 : 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, ty);
    ctx.lineTo(plotRight, ty);
    ctx.stroke();

    ctx.font = `500 11px ${FONT_STACK}`;
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatChartNumber(tick), plotLeft - 10, ty);
  }

  const zeroY = yForValue(0);
  const count = spec.rows.length;
  const slotWidth = plotWidth / count;

  if (spec.type === 'bar') {
    const barWidth = Math.min(68, Math.max(14, slotWidth * 0.56));
    spec.rows.forEach((row, idx) => {
      const centerX = plotLeft + slotWidth * idx + slotWidth / 2;
      const barX = centerX - barWidth / 2;
      const valY = yForValue(row.value);
      const isNegative = row.value < 0;
      const topY = isNegative ? zeroY : valY;
      const barHeight = Math.max(isNegative || row.value > 0 ? 2 : 0, Math.abs(valY - zeroY));

      ctx.fillStyle = CHART_PALETTE[idx % CHART_PALETTE.length];
      if (barHeight > 0) {
        drawRoundedBar(ctx, barX, topY, barWidth, barHeight, 6, isNegative);
      }

      // Value label
      const valueText = formatChartValue(row.value, unit);
      ctx.font = `600 11px ${FONT_STACK}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = isNegative ? 'top' : 'bottom';
      const labelY = isNegative
        ? Math.min(plotBottom + 2, valY + 5)
        : Math.max(plotTop - 2, valY - 5);
      ctx.fillText(valueText, centerX, labelY);
    });
  } else {
    // Line Graph
    const points = spec.rows.map((row, idx) => {
      const x =
        count === 1
          ? plotLeft + plotWidth / 2
          : plotLeft + slotWidth * idx + slotWidth / 2;
      const y = yForValue(row.value);
      return {x, y, row};
    });

    // Subtle vertical guides
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (const pt of points) {
      ctx.beginPath();
      ctx.moveTo(pt.x, plotTop);
      ctx.lineTo(pt.x, plotBottom);
      ctx.stroke();
    }

    // Soft area fill when non-negative or multi-point
    if (points.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, zeroY);
      for (const pt of points) {
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(points[points.length - 1].x, zeroY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 114, 178, 0.09)';
      ctx.fill();
    }

    // Crisp connecting line
    if (points.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.strokeStyle = CHART_PALETTE[0];
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Data points + value labels
    for (const pt of points) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = CHART_PALETTE[0];
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const valueText = formatChartValue(pt.row.value, unit);
      ctx.font = `600 11px ${FONT_STACK}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = pt.row.value < 0 ? 'top' : 'bottom';
      const labelY =
        pt.row.value < 0
          ? Math.min(plotBottom + 2, pt.y + 9)
          : Math.max(plotTop - 2, pt.y - 9);
      ctx.fillText(valueText, pt.x, labelY);
    }
  }

  // X-axis category labels
  const needsAngle = count > 6 || slotWidth < 72;
  spec.rows.forEach((row, idx) => {
    const centerX = plotLeft + slotWidth * idx + slotWidth / 2;
    ctx.font = `500 12px ${FONT_STACK}`;
    ctx.fillStyle = '#334155';
    if (needsAngle) {
      ctx.save();
      ctx.translate(centerX, plotBottom + 10);
      ctx.rotate(-Math.PI / 7);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitTextWithEllipsis(ctx, row.label, 84), 0, 0);
      ctx.restore();
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(
        fitTextWithEllipsis(ctx, row.label, Math.max(36, slotWidth - 10)),
        centerX,
        plotBottom + 10,
      );
    }
  });

  ctx.restore();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function renderChartSpecToPngPayload(spec: ChartSpec): Promise<{
  mimeType: string;
  dataBase64: string;
  width: number;
  height: number;
}> {
  const logicalWidth = 720;
  const logicalHeight = 440;
  const canvas = document.createElement('canvas');
  try {
    renderChartToCanvas(canvas, spec, logicalWidth, logicalHeight, 2);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!pngBlob) {
      throw new Error('Could not export chart image.');
    }
    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    return {
      mimeType: 'image/png',
      dataBase64: bytesToBase64(bytes),
      width: logicalWidth,
      height: logicalHeight,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
