import ApexCharts from 'apexcharts';
import { MEASUREMENTS } from './config.js';
import { type SensorReading } from './types.js';

export class ChartManager {
  private charts: Map<string, ApexCharts> = new Map();

  renderChart(
    containerId: string,
    readings: SensorReading[],
    measurementIds: string[],
  ): void {
    const container = document.getElementById(containerId);
    if (!container) return;

    // Destroy existing chart
    const existing = this.charts.get(containerId);
    if (existing) {
      existing.destroy();
    }

    const series = measurementIds.map((id) => {
      const config = MEASUREMENTS[id];
      return {
        name: config.label,
        data: this.toPoints(readings, id),
        color: config.color,
      };
    });

    const options: ApexCharts.ApexOptions = {
      series,
      chart: {
        type: 'line',
        height: 350,
        zoom: {
          enabled: true,
          type: 'x',
        },
        toolbar: {
          show: true,
          tools: {
            zoom: true,
            zoomin: true,
            zoomout: true,
            pan: true,
            reset: true,
          },
        },
        animations: {
          enabled: false, // Disable for performance with large datasets
        },
      },
      xaxis: {
        type: 'datetime',
        labels: {
          datetimeUTC: false,
        },
      },
      yaxis: measurementIds.map((id, idx) => ({
        seriesName: MEASUREMENTS[id].label,
        opposite: idx === 1,
        title: {
          text: MEASUREMENTS[id].unit,
          style: { color: MEASUREMENTS[id].color },
        },
        axisBorder: { show: true, color: MEASUREMENTS[id].color },
        axisTicks: { show: true, color: MEASUREMENTS[id].color },
        labels: {
          style: { colors: MEASUREMENTS[id].color },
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
      },
    };

    const chart = new ApexCharts(container, options);
    chart.render();
    this.charts.set(containerId, chart);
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
    const chart = this.charts.get(containerId);
    if (!chart) {
      this.renderChart(containerId, readings, measurementIds);
      return;
    }

    const series = measurementIds.map((id) => {
      const config = MEASUREMENTS[id];
      return {
        name: config.label,
        data: this.toPoints(readings, id),
      };
    });

    chart.updateOptions({
      series,
      theme: {
        mode: this.getThemeMode(),
      },
      grid: {
        borderColor: this.getGridColor(),
      },
    });
  }

  destroyChart(containerId: string): void {
    const chart = this.charts.get(containerId);
    if (chart) {
      chart.destroy();
      this.charts.delete(containerId);
    }
  }

  destroyAll(): void {
    this.charts.forEach((chart) => chart.destroy());
    this.charts.clear();
  }

  private getThemeMode(): 'light' | 'dark' {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  private getGridColor(): string {
    return this.getThemeMode() === 'dark' ? '#374151' : '#e5e7eb';
  }
}
