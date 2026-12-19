import ApexCharts from 'apexcharts';
import { MEASUREMENTS } from './config.js';
import { getResolvedTheme } from './theme.js';
import { type SensorReading } from './types.js';

interface RangeSelection {
  min: number;
  max: number;
  fullMin: number;
  fullMax: number;
  followingLatest: boolean;
}

export class ChartManager {
  private charts: Map<string, ApexCharts> = new Map();
  private selections: Map<string, RangeSelection> = new Map();
  private navUpdaters: Map<string, (min: number, max: number) => void> = new Map();

  renderChart(
    containerId: string,
    readings: SensorReading[],
    measurementIds: string[],
  ): void {
    const container = document.getElementById(containerId);
    if (!container) return;

    const prevSelection = this.selections.get(containerId);

    // Destroy existing chart instance
    const existing = this.charts.get(containerId);
    if (existing) {
      existing.destroy();
      this.charts.delete(containerId);
    }

    const series = measurementIds.map((id) => {
      const config = MEASUREMENTS[id];
      return {
        name: config.label,
        data: this.toPoints(readings, id),
        color: config.color,
      };
    });

    const timestamps = series.flatMap((s) => s.data.map((p) => p.x));
    const minX = timestamps.length ? Math.min(...timestamps) : undefined;
    const maxX = timestamps.length ? Math.max(...timestamps) : undefined;

    let selMin = minX;
    let selMax = maxX;
    let followingLatest = true;

    if (minX !== undefined && maxX !== undefined && maxX > minX) {
      if (prevSelection) {
        if (prevSelection.followingLatest) {
          const wasFull = prevSelection.min <= prevSelection.fullMin + 1000;
          if (wasFull) {
            selMin = minX;
            selMax = maxX;
          } else {
            const span = prevSelection.max - prevSelection.min;
            selMax = maxX;
            selMin = Math.max(minX, maxX - span);
          }
          followingLatest = true;
        } else {
          selMin = Math.max(minX, Math.min(prevSelection.min, maxX));
          selMax = Math.max(selMin, Math.min(prevSelection.max, maxX));
          followingLatest = this.isNearEnd(selMax, minX, maxX);
        }
      }
      this.selections.set(containerId, {
        min: selMin!,
        max: selMax!,
        fullMin: minX,
        fullMax: maxX,
        followingLatest,
      });
    }

    const options: ApexCharts.ApexOptions = {
      series,
      chart: {
        id: containerId,
        type: 'area',
        height: 350,
        zoom: {
          enabled: false,
        },
        toolbar: {
          show: false,
        },
        animations: {
          enabled: false, // Disable for performance with large datasets
        },
      },
      dataLabels: {
        enabled: false,
      },
      legend: {
        show: false,
      },
      fill: {
        type: 'gradient',
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.36,
          opacityTo: 0.05,
          stops: [0, 95, 100],
        },
      },
      xaxis: {
        type: 'datetime',
        ...(selMin !== undefined && selMax !== undefined ? { min: selMin, max: selMax } : {}),
        labels: {
          datetimeUTC: false,
        },
      },
      yaxis: measurementIds.map((id, idx) => ({
        seriesName: MEASUREMENTS[id].label,
        opposite: idx === 1,
        title: {
          text: `${MEASUREMENTS[id].label} (${MEASUREMENTS[id].unit})`,
          style: { color: MEASUREMENTS[id].color },
        },
        axisBorder: { show: true, color: MEASUREMENTS[id].color },
        axisTicks: { show: true, color: MEASUREMENTS[id].color },
        labels: {
          style: { colors: [MEASUREMENTS[id].color] },
          formatter: (value: number) => value.toFixed(MEASUREMENTS[id].precision),
        },
      })),
      tooltip: {
        x: {
          format: 'MMM dd, HH:mm',
        },
        y: {
          formatter: (value: number) => {
            return value.toFixed(1);
          },
        },
      },
      stroke: {
        curve: 'straight',
        width: 2,
      },
      markers: {
        size: 0,
        hover: {
          size: 6,
        },
      },
      theme: {
        mode: this.getThemeMode(),
      },
      grid: {
        borderColor: this.getGridColor(),
        padding: {
          top: 14,
          right: 10,
          left: 10,
        },
      },
    };

    const chart = new ApexCharts(container, options);
    chart.render();
    this.charts.set(containerId, chart);

    const navContainer = document.getElementById('temp-hum-nav');
    if (navContainer) {
      if (minX !== undefined && maxX !== undefined && maxX > minX && selMin !== undefined && selMax !== undefined) {
        this.renderRangeNavigator(containerId, navContainer, series, minX, maxX, selMin, selMax);
      } else {
        navContainer.innerHTML = '';
        this.navUpdaters.delete(containerId);
      }
    }
  }

  private isNearEnd(selMax: number, minX: number, maxX: number): boolean {
    const tolerance = Math.max((maxX - minX) * 0.015, 60_000);
    return maxX - selMax <= tolerance;
  }

  private buildNormalizedSegments(
    points: { x: number; y: number | null }[],
    minX: number,
    maxX: number,
  ): string[] {
    const validYs = points.map((p) => p.y).filter((y): y is number => y !== null);
    if (validYs.length === 0) return [];
    const minY = Math.min(...validYs);
    const maxY = Math.max(...validYs);
    const spanY = maxY - minY || 1;
    const spanX = maxX - minX || 1;

    const segments: string[] = [];
    let current: string[] = [];
    for (const p of points) {
      if (p.y === null) {
        if (current.length > 0) {
          segments.push(current.join(' '));
          current = [];
        }
        continue;
      }
      const nx = ((p.x - minX) / spanX) * 1000;
      // Map normalized [0,1] into SVG y [60..8] so trends have breathing room
      const ny = 60 - ((p.y - minY) / spanY) * 52;
      current.push(`${nx.toFixed(1)},${ny.toFixed(1)}`);
    }
    if (current.length > 0) {
      segments.push(current.join(' '));
    }
    return segments;
  }

  private renderRangeNavigator(
    containerId: string,
    navContainer: HTMLElement,
    series: { name: string; data: { x: number; y: number | null }[]; color: string }[],
    minX: number,
    maxX: number,
    initialMin: number,
    initialMax: number,
  ): void {
    const polylines = series
      .map((s) =>
        this.buildNormalizedSegments(s.data, minX, maxX)
          .map(
            (pts) =>
              `<polyline fill="none" stroke="${s.color}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />`,
          )
          .join(''),
      )
      .join('');

    navContainer.innerHTML = `
      <div class="nav-track">
        <svg class="nav-svg" viewBox="0 0 1000 68" preserveAspectRatio="none" aria-hidden="true">
          ${polylines}
        </svg>
        <div class="nav-dim nav-dim-left"></div>
        <div class="nav-dim nav-dim-right"></div>
        <div class="nav-window" role="slider" aria-label="Selected time window">
          <div class="nav-handle nav-handle-left" aria-label="Adjust start time"></div>
          <div class="nav-handle nav-handle-right" aria-label="Adjust end time"></div>
        </div>
      </div>
    `;

    const track = navContainer.querySelector('.nav-track') as HTMLElement;
    const dimLeft = navContainer.querySelector('.nav-dim-left') as HTMLElement;
    const dimRight = navContainer.querySelector('.nav-dim-right') as HTMLElement;
    const winEl = navContainer.querySelector('.nav-window') as HTMLElement;
    const handleLeft = navContainer.querySelector('.nav-handle-left') as HTMLElement;
    const handleRight = navContainer.querySelector('.nav-handle-right') as HTMLElement;

    const spanX = maxX - minX;
    const minSpan = Math.max(spanX * 0.02, 60_000);

    const applyVisual = (selMin: number, selMax: number) => {
      const leftPct = Math.max(0, Math.min(100, ((selMin - minX) / spanX) * 100));
      const rightPct = Math.max(0, Math.min(100, ((maxX - selMax) / spanX) * 100));
      dimLeft.style.width = `${leftPct}%`;
      dimRight.style.width = `${rightPct}%`;
      winEl.style.left = `${leftPct}%`;
      winEl.style.right = `${rightPct}%`;
    };

    let rafId: number | null = null;
    const syncMainChart = (selMin: number, selMax: number) => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const chart = this.charts.get(containerId);
        if (chart) {
          chart.updateOptions({ xaxis: { min: selMin, max: selMax } }, false, false);
        }
      });
    };

    const updateSelection = (selMin: number, selMax: number, syncChart: boolean) => {
      const clampedMin = Math.max(minX, Math.min(selMin, maxX - minSpan));
      const clampedMax = Math.min(maxX, Math.max(selMax, clampedMin + minSpan));
      this.selections.set(containerId, {
        min: clampedMin,
        max: clampedMax,
        fullMin: minX,
        fullMax: maxX,
        followingLatest: this.isNearEnd(clampedMax, minX, maxX),
      });
      applyVisual(clampedMin, clampedMax);
      if (syncChart) {
        syncMainChart(clampedMin, clampedMax);
      }
    };

    this.navUpdaters.set(containerId, (min, max) => updateSelection(min, max, true));
    applyVisual(initialMin, initialMax);

    type DragMode = 'left' | 'right' | 'window';
    let dragMode: DragMode | null = null;
    let startClientX = 0;
    let startMin = initialMin;
    let startMax = initialMax;

    const onPointerDown = (mode: DragMode) => (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const sel = this.selections.get(containerId);
      if (!sel) return;
      dragMode = mode;
      startClientX = e.clientX;
      startMin = sel.min;
      startMax = sel.max;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragMode) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaT = ((e.clientX - startClientX) / rect.width) * spanX;

      if (dragMode === 'left') {
        const nextMin = Math.max(minX, Math.min(startMin + deltaT, startMax - minSpan));
        updateSelection(nextMin, startMax, true);
      } else if (dragMode === 'right') {
        const nextMax = Math.min(maxX, Math.max(startMax + deltaT, startMin + minSpan));
        updateSelection(startMin, nextMax, true);
      } else if (dragMode === 'window') {
        const width = startMax - startMin;
        let nextMin = startMin + deltaT;
        let nextMax = nextMin + width;
        if (nextMin < minX) {
          nextMin = minX;
          nextMax = minX + width;
        }
        if (nextMax > maxX) {
          nextMax = maxX;
          nextMin = maxX - width;
        }
        updateSelection(nextMin, nextMax, true);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragMode) return;
      dragMode = null;
      const target = e.currentTarget as HTMLElement;
      if (target.hasPointerCapture(e.pointerId)) {
        target.releasePointerCapture(e.pointerId);
      }
    };

    handleLeft.addEventListener('pointerdown', onPointerDown('left'));
    handleRight.addEventListener('pointerdown', onPointerDown('right'));
    winEl.addEventListener('pointerdown', onPointerDown('window'));

    for (const el of [handleLeft, handleRight, winEl]) {
      el.addEventListener('pointermove', onPointerMove);
      el.addEventListener('pointerup', onPointerUp);
      el.addEventListener('pointercancel', onPointerUp);
    }
  }

  // Real points only; a null point is inserted where data is missing so gaps stay gaps
  private toPoints(readings: SensorReading[], id: string): { x: number; y: number | null }[] {
    const valid = readings.filter((r) => r.measurements[id] != null);
    const diffs = valid.slice(1).map((r, i) => r.timestamp.getTime() - valid[i].timestamp.getTime()).sort((a, b) => a - b);
    const gap = diffs.length ? Math.max(diffs[Math.floor(diffs.length / 2)] * 3, 10 * 60 * 1000) : Infinity;
    const pts: { x: number; y: number | null }[] = [];
    valid.forEach((r, i) => {
      const x = r.timestamp.getTime();
      if (i > 0 && x - valid[i - 1].timestamp.getTime() > gap) {
        pts.push({ x: valid[i - 1].timestamp.getTime() + 1, y: null });
      }
      pts.push({ x, y: r.measurements[id] as number });
    });
    return pts;
  }

  updateChart(containerId: string, readings: SensorReading[], measurementIds: string[]): void {
    this.renderChart(containerId, readings, measurementIds);
  }

  resetZoom(containerId: string): void {
    const sel = this.selections.get(containerId);
    const updater = this.navUpdaters.get(containerId);
    if (sel && updater) {
      updater(sel.fullMin, sel.fullMax);
    }
  }

  destroyChart(containerId: string): void {
    const chart = this.charts.get(containerId);
    if (chart) {
      chart.destroy();
      this.charts.delete(containerId);
    }
    this.selections.delete(containerId);
    this.navUpdaters.delete(containerId);
  }

  destroyAll(): void {
    this.charts.forEach((chart) => chart.destroy());
    this.charts.clear();
    this.selections.clear();
    this.navUpdaters.clear();
  }

  updateTheme(): void {
    const mode = this.getThemeMode();
    const borderColor = this.getGridColor();
    this.charts.forEach((chart) => {
      chart.updateOptions(
        {
          theme: { mode },
          grid: { borderColor },
        },
        false,
        false,
      );
    });
  }

  private getThemeMode(): 'light' | 'dark' {
    return getResolvedTheme();
  }

  private getGridColor(): string {
    return this.getThemeMode() === 'dark' ? '#374151' : '#e5e7eb';
  }
}
