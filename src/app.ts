import { DEFAULT_SENSOR, AUTO_REFRESH_INTERVAL } from './config.js';
import { createAPI } from './api.js';
import {
  getStoredCredentials,
  storeCredentials,
  clearCredentials,
  getStoredChannels,
  addChannel,
  updateChannel,
  deleteChannel,
} from './auth.js';
import { calculateDewPoint, calculateIntervalStats, calculateDerivedStats } from './calculations.js';
import { getInterval, formatDateTime, formatTime, isStale, type IntervalType } from './time.js';
import { ChartManager } from './charts.js';
import { applyTheme, getThemePreference, setThemePreference, watchSystemTheme, type ThemePreference } from './theme.js';
import { type SensorReading, type IntervalStats } from './types.js';

class WeatherDashboard {
  private api = createAPI();
  private chartManager = new ChartManager();
  private currentSensor = DEFAULT_SENSOR;
  private currentInterval: IntervalType = 'today';
  private readings: SensorReading[] = [];
  private lastRefresh: Date | null = null;
  private refreshTimer: number | null = null;
  private customStart: Date | undefined;
  private customEnd: Date | undefined;
  private isAuthenticated = false;
  private loadRequestId = 0;

  constructor() {
    this.initialize();
  }

  private initialize(): void {
    applyTheme(getThemePreference());
    watchSystemTheme(() => {
      this.chartManager.updateTheme();
    });

    const credentials = getStoredCredentials();
    this.isAuthenticated = credentials !== null;

    if (this.isAuthenticated) {
      this.loadChannelsFromStorage();
      this.renderDashboard();
      this.setupEventListeners();
      this.startAutoRefresh();
      this.loadData();
    } else {
      this.renderConnectionScreen();
    }
  }

  private loadChannelsFromStorage(): void {
    const channels = getStoredChannels();
    if (channels.length > 0) {
      const defaultChannel = channels[0];
      this.currentSensor = {
        id: defaultChannel.id,
        name: defaultChannel.name,
        channelId: Number(defaultChannel.channelId),
        fields: {
          temperature: 1,
          humidity: 2,
          batteryOk: 3,
          sensorId: 4,
        },
      };
    }
  }

  private renderConnectionScreen(): void {
    const app = document.getElementById('app');
    if (!app) return;

    app.innerHTML = `
      <div class="connection-screen">
        <div class="connection-card">
          <h1>Home Weather Observatory</h1>
          <p class="connection-subtitle">Connect to your ThingSpeak channel</p>

          <form id="connection-form" class="connection-form">
            <div class="form-group">
              <label for="channel-id">Channel ID</label>
              <input
                type="text"
                id="channel-id"
                name="channelId"
                placeholder="e.g., 123456"
                required
                pattern="[0-9]+"
              />
            </div>

            <div class="form-group">
              <label for="api-key">Read API Key</label>
              <input
                type="password"
                id="api-key"
                name="apiKey"
                placeholder="Your ThingSpeak Read API Key"
                required
              />
            </div>

            <div class="form-group checkbox-group">
              <label class="checkbox-label">
                <input type="checkbox" id="remember-device" name="remember" />
                <span>Remember this device</span>
              </label>
            </div>

            <button type="submit" class="btn btn-primary btn-large" id="connect-btn">
              Connect
            </button>
          </form>

          <div id="connection-error" class="error-message hidden"></div>
        </div>
      </div>
    `;

    document.getElementById('connection-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleConnection();
    });
  }

  private async handleConnection(): Promise<void> {
    const channelIdInput = document.getElementById('channel-id') as HTMLInputElement;
    const apiKeyInput = document.getElementById('api-key') as HTMLInputElement;
    const rememberInput = document.getElementById('remember-device') as HTMLInputElement;
    const connectBtn = document.getElementById('connect-btn') as HTMLButtonElement;

    const channelId = channelIdInput.value.trim();
    const apiKey = apiKeyInput.value.trim();
    const remember = rememberInput.checked;

    if (!channelId || !apiKey) {
      this.showConnectionError('Please fill in all fields');
      return;
    }

    connectBtn.disabled = true;
    connectBtn.textContent = 'Connecting...';

    try {
      // Validate credentials
      const validation = await this.api.validateCredentials(channelId, apiKey);
      if (!validation) {
        throw new Error('Invalid Channel ID or API Key');
      }

      // Store credentials if remember is checked
      if (remember) {
        storeCredentials({ channelId, readApiKey: apiKey });

        // Add to channels list
        addChannel({
          id: 'default',
          name: `Channel ${channelId}`,
          channelId,
          readApiKey: apiKey,
          remember: true,
        });
      } else {
        // Store in memory only (use a session variable)
        (window as any).sessionCredentials = { channelId, readApiKey: apiKey };
      }

      this.isAuthenticated = true;
      this.currentSensor = {
        id: 'default',
        name: `Channel ${channelId}`,
        channelId: Number(channelId),
        fields: {
          temperature: 1,
          humidity: 2,
          batteryOk: 3,
          sensorId: 4,
        },
      };

      this.renderDashboard();
      this.setupEventListeners();
      this.startAutoRefresh();
      this.loadData();
    } catch (error) {
      this.showConnectionError(error instanceof Error ? error.message : 'Connection failed');
    } finally {
      connectBtn.disabled = false;
      connectBtn.textContent = 'Connect';
    }
  }

  private showConnectionError(message: string): void {
    const errorEl = document.getElementById('connection-error');
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
    }
  }

  private renderDashboard(): void {
    const app = document.getElementById('app');
    if (!app) return;

    const channels = getStoredChannels();

    app.innerHTML = `
      <div class="dashboard">
        <header class="dashboard-header">
          <div class="header-left">
            <h1>Home Weather Observatory</h1>
            <div class="sensor-selector">
              <button class="sensor-btn active" data-sensor="default">${this.currentSensor.name}</button>
            </div>
          </div>
          <div class="header-right">
            <div id="last-refresh" class="last-refresh"></div>
            <button id="refresh-btn" class="btn btn-icon" title="Refresh" aria-label="Refresh">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
              </svg>
            </button>
            <button id="settings-btn" class="btn btn-icon" title="Settings" aria-label="Settings">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </button>
          </div>
        </header>

        <div class="interval-selector">
          <button class="interval-btn ${this.currentInterval === 'today' ? 'active' : ''}" data-interval="today">Today</button>
          <button class="interval-btn ${this.currentInterval === 'yesterday' ? 'active' : ''}" data-interval="yesterday">Yesterday</button>
          <button class="interval-btn ${this.currentInterval === 'last24h' ? 'active' : ''}" data-interval="last24h">Last 24h</button>
          <button class="interval-btn ${this.currentInterval === 'last7d' ? 'active' : ''}" data-interval="last7d">Last 7d</button>
          <button class="interval-btn ${this.currentInterval === 'last30d' ? 'active' : ''}" data-interval="last30d">Last 30d</button>
          <button class="interval-btn ${this.currentInterval === 'all' ? 'active' : ''}" data-interval="all">All Time</button>
          <div class="custom-interval">
            <input type="date" id="custom-start" class="date-input">
            <span>to</span>
            <input type="date" id="custom-end" class="date-input">
            <button id="apply-custom" class="btn btn-small">Apply</button>
          </div>
        </div>

        <div class="summary-cards">
          <div class="card card-temperature">
            <div class="card-header">
              <h3>Temperature</h3>
              <span class="card-unit">°C</span>
            </div>
            <div class="card-value-row">
              <div class="card-value" id="temp-current">--</div>
              <svg class="card-sparkline" id="temp-sparkline" viewBox="0 0 88 28" aria-hidden="true"></svg>
            </div>
            <div class="card-stats">
              <div class="stat">
                <span class="stat-label">Min</span>
                <span class="stat-value" id="temp-min">--</span>
                <span class="stat-time" id="temp-min-time"></span>
              </div>
              <div class="stat">
                <span class="stat-label">Max</span>
                <span class="stat-value" id="temp-max">--</span>
                <span class="stat-time" id="temp-max-time"></span>
              </div>
              <div class="stat">
                <span class="stat-label">Avg</span>
                <span class="stat-value" id="temp-avg">--</span>
              </div>
            </div>
          </div>

          <div class="card card-humidity">
            <div class="card-header">
              <h3>Humidity</h3>
              <span class="card-unit">%</span>
            </div>
            <div class="card-value-row">
              <div class="card-value" id="hum-current">--</div>
              <svg class="card-sparkline" id="hum-sparkline" viewBox="0 0 88 28" aria-hidden="true"></svg>
            </div>
            <div class="card-stats">
              <div class="stat">
                <span class="stat-label">Min</span>
                <span class="stat-value" id="hum-min">--</span>
              </div>
              <div class="stat">
                <span class="stat-label">Max</span>
                <span class="stat-value" id="hum-max">--</span>
              </div>
              <div class="stat">
                <span class="stat-label">Avg</span>
                <span class="stat-value" id="hum-avg">--</span>
              </div>
            </div>
          </div>

          <div class="card card-dewpoint">
            <div class="card-header">
              <h3>Dew Point</h3>
              <span class="card-unit">°C</span>
            </div>
            <div class="card-value-row">
              <div class="card-value" id="dp-current">--</div>
              <svg class="card-sparkline" id="dp-sparkline" viewBox="0 0 88 28" aria-hidden="true"></svg>
            </div>
            <div class="card-stats">
              <div class="stat">
                <span class="stat-label">Min</span>
                <span class="stat-value" id="dp-min">--</span>
              </div>
              <div class="stat">
                <span class="stat-label">Max</span>
                <span class="stat-value" id="dp-max">--</span>
              </div>
              <div class="stat">
                <span class="stat-label">Avg</span>
                <span class="stat-value" id="dp-avg">--</span>
              </div>
            </div>
          </div>

          <div class="card card-battery">
            <div class="card-header">
              <h3>Battery</h3>
            </div>
            <div class="card-value" id="battery-status">--</div>
          </div>
        </div>

        <div class="charts-container">
          <div class="chart-wrapper">
            <div class="chart-header">
              <h3>Temperature & Humidity</h3>
              <div class="chart-controls">
                <div class="chart-legend">
                  <span class="legend-item legend-temp"><span class="legend-dot"></span>Temperature (°C)</span>
                  <span class="legend-item legend-hum"><span class="legend-dot"></span>Relative Humidity (%)</span>
                </div>
                <button id="chart-reset-zoom" class="btn btn-icon btn-small" title="Reset zoom" aria-label="Reset zoom">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path>
                    <path d="M3 3v5h5"></path>
                  </svg>
                </button>
              </div>
            </div>
            <div id="temp-hum-chart" class="chart"></div>
            <div id="temp-hum-nav" class="chart-nav"></div>
          </div>
        </div>

        <div class="export-section">
          <button id="export-csv" class="btn btn-secondary">Export CSV</button>
        </div>
      </div>

      <div id="settings-modal" class="modal hidden">
        <div class="modal-content">
          <div class="modal-header">
            <h2>Settings</h2>
            <button id="close-settings" class="btn btn-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div class="modal-body">
            <div class="settings-section">
              <h3>Appearance</h3>
              <div class="theme-selector" role="group" aria-label="Theme preference">
                ${(['light', 'dark', 'system'] as ThemePreference[]).map((mode) => {
                  const active = getThemePreference() === mode;
                  const label = mode === 'light' ? 'Light' : mode === 'dark' ? 'Dark' : 'System';
                  return `<button type="button" class="theme-btn ${active ? 'active' : ''}" data-theme-choice="${mode}" aria-pressed="${active}">${label}</button>`;
                }).join('')}
              </div>
            </div>
            <div class="settings-section">
              <h3>Configured Channels</h3>
              <div id="channels-list" class="channels-list">
                ${channels.map((ch) => `
                  <div class="channel-item">
                    <div class="channel-info">
                      <strong>${ch.name}</strong>
                      <span>ID: ${ch.channelId}</span>
                    </div>
                    <button class="btn btn-small btn-danger" data-channel-id="${ch.id}">Remove</button>
                  </div>
                `).join('')}
                ${channels.length === 0 ? '<p class="no-channels">No channels configured</p>' : ''}
              </div>
            </div>
            <div class="modal-actions">
              <button id="add-channel-btn" class="btn btn-primary">Add Channel</button>
              <button id="logout-btn" class="btn btn-secondary">Logout</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private setupEventListeners(): void {
    // Logout
    document.getElementById('logout-btn')?.addEventListener('click', () => {
      this.handleLogout();
    });

    // Settings
    document.getElementById('settings-btn')?.addEventListener('click', () => {
      this.showSettings();
    });

    document.getElementById('close-settings')?.addEventListener('click', () => {
      this.hideSettings();
    });

    // Theme selector
    document.querySelectorAll<HTMLButtonElement>('.theme-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const choice = btn.dataset.themeChoice as ThemePreference | undefined;
        if (!choice) return;
        setThemePreference(choice);
        document.querySelectorAll<HTMLButtonElement>('.theme-btn').forEach((other) => {
          const isActive = other.dataset.themeChoice === choice;
          other.classList.toggle('active', isActive);
          other.setAttribute('aria-pressed', String(isActive));
        });
        this.chartManager.updateTheme();
      });
    });

    // Remove channel
    document.querySelectorAll('.btn-danger').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const channelId = (e.target as HTMLElement).dataset.channelId;
        if (channelId) {
          deleteChannel(channelId);
          this.renderDashboard();
          this.setupEventListeners();
        }
      });
    });

    // Refresh button
    document.getElementById('refresh-btn')?.addEventListener('click', () => {
      this.loadData();
    });

    // Reset chart zoom
    document.getElementById('chart-reset-zoom')?.addEventListener('click', () => {
      this.chartManager.resetZoom('temp-hum-chart');
    });

    // Interval selector
    document.querySelectorAll('.interval-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const interval = (e.target as HTMLElement).dataset.interval as IntervalType;
        if (interval) {
          this.currentInterval = interval;
          this.renderDashboard();
          this.setupEventListeners();
          this.loadData();
        }
      });
    });

    // Custom interval
    document.getElementById('apply-custom')?.addEventListener('click', () => {
      const startInput = document.getElementById('custom-start') as HTMLInputElement;
      const endInput = document.getElementById('custom-end') as HTMLInputElement;
      if (startInput.value && endInput.value) {
        this.currentInterval = 'custom';
        this.customStart = new Date(startInput.value);
        this.customEnd = new Date(endInput.value);
        this.customEnd.setHours(23, 59, 59, 999);
        this.renderDashboard();
        this.setupEventListeners();
        this.loadData();
      }
    });

    // Export CSV
    document.getElementById('export-csv')?.addEventListener('click', () => {
      this.exportCSV();
    });
  }

  private handleLogout(): void {
    this.loadRequestId++;
    clearCredentials();
    delete (window as any).sessionCredentials;
    this.isAuthenticated = false;
    this.chartManager.destroyAll();
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }
    this.renderConnectionScreen();
  }

  private showSettings(): void {
    document.getElementById('settings-modal')?.classList.remove('hidden');
  }

  private hideSettings(): void {
    document.getElementById('settings-modal')?.classList.add('hidden');
  }

  private async loadData(): Promise<void> {
    const requestId = ++this.loadRequestId;

    try {
      const interval = getInterval(this.currentInterval, this.customStart, this.customEnd);

      // Fetch historical data (omit upper bound for live intervals so clock skew cannot drop new readings)
      const readings = await this.api.fetchAllChannelData(
        this.currentSensor,
        interval.start,
        interval.end,
        interval.isLive,
      );
      if (requestId !== this.loadRequestId) return;

      // Fetch latest reading
      const latest = await this.api.fetchLatestReading(this.currentSensor);
      if (requestId !== this.loadRequestId) return;

      const withinEnd = interval.isLive || (latest !== null && latest.timestamp <= interval.end);
      if (
        latest &&
        withinEnd &&
        latest.timestamp >= interval.start &&
        (!readings.length || latest.timestamp > readings[readings.length - 1].timestamp)
      ) {
        readings.push(latest);
      }

      readings.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      this.readings = readings;

      const friendlyName = this.api.getChannelName(this.currentSensor.channelId);
      if (friendlyName && friendlyName !== this.currentSensor.name) {
        this.currentSensor = { ...this.currentSensor, name: friendlyName };
        const sensorBtn = document.querySelector('.sensor-btn');
        if (sensorBtn) sensorBtn.textContent = friendlyName;
        updateChannel(this.currentSensor.id, { name: friendlyName });
      }

      this.lastRefresh = new Date();
      this.updateSummaryCards();
      this.updateCharts();
      this.updateLastRefresh();
    } catch (error) {
      if (requestId !== this.loadRequestId) return;
      console.error('Failed to load data:', error);
      const message = error instanceof Error ? error.message : 'Failed to load data. Please try again.';
      this.showError(message);
    }
  }

  private updateSummaryCards(): void {
    const tempStats = calculateIntervalStats(this.readings, 'temperature');
    const humStats = calculateIntervalStats(this.readings, 'humidity');
    const batteryStats = calculateIntervalStats(this.readings, 'batteryOk');
    const derivedStats = calculateDerivedStats(this.readings);

    this.updateCard('temp', tempStats, 1);
    this.updateCard('hum', humStats, 0);
    this.updateCard('dp', derivedStats.dewPoint, 1);

    this.renderSparkline(
      'temp-sparkline',
      this.readings.map((r) => r.measurements.temperature).filter((v): v is number => v !== null && !isNaN(v)),
    );
    this.renderSparkline(
      'hum-sparkline',
      this.readings.map((r) => r.measurements.humidity).filter((v): v is number => v !== null && !isNaN(v)),
    );
    this.renderSparkline(
      'dp-sparkline',
      this.readings
        .map((r) => {
          const t = r.measurements.temperature;
          const h = r.measurements.humidity;
          return t !== null && h !== null && !isNaN(t) && !isNaN(h) ? calculateDewPoint(t, h) : null;
        })
        .filter((v): v is number => v !== null),
    );

    const batteryEl = document.getElementById('battery-status');
    if (batteryEl) {
      if (batteryStats.current === 1) {
        batteryEl.textContent = 'OK';
        batteryEl.className = 'card-value ok';
      } else if (batteryStats.current === 0) {
        batteryEl.textContent = 'LOW';
        batteryEl.className = 'card-value warning';
      } else {
        batteryEl.textContent = 'Unknown';
        batteryEl.className = 'card-value unknown';
      }
    }
  }

  private updateCard(prefix: string, stats: IntervalStats, precision: number): void {
    const currentEl = document.getElementById(`${prefix}-current`);
    const minEl = document.getElementById(`${prefix}-min`);
    const maxEl = document.getElementById(`${prefix}-max`);
    const avgEl = document.getElementById(`${prefix}-avg`);
    const minTimeEl = document.getElementById(`${prefix}-min-time`);
    const maxTimeEl = document.getElementById(`${prefix}-max-time`);

    if (currentEl) {
      currentEl.textContent = stats.current !== null ? stats.current.toFixed(precision) : '--';
    }
    if (minEl) {
      minEl.textContent = stats.min !== null ? stats.min.toFixed(precision) : '--';
    }
    if (maxEl) {
      maxEl.textContent = stats.max !== null ? stats.max.toFixed(precision) : '--';
    }
    if (avgEl) {
      avgEl.textContent = stats.avg !== null ? stats.avg.toFixed(precision) : '--';
    }
    if (minTimeEl) minTimeEl.textContent = stats.minTime ? formatTime(stats.minTime) : '';
    if (maxTimeEl) maxTimeEl.textContent = stats.maxTime ? formatTime(stats.maxTime) : '';
  }

  private updateCharts(): void {
    // The chart container is re-created by renderDashboard(); drop any chart bound to the old DOM node
    const el = document.getElementById('temp-hum-chart');
    if (!el || !el.hasChildNodes()) this.chartManager.destroyChart('temp-hum-chart');
    this.chartManager.updateChart('temp-hum-chart', this.readings, ['temperature', 'humidity']);
  }

  private updateLastRefresh(): void {
    const el = document.getElementById('last-refresh');
    if (!el || !this.lastRefresh) return;

    const latestTimestamp = this.readings.length > 0 ? this.readings[this.readings.length - 1].timestamp : this.lastRefresh;
    const stale = isStale(latestTimestamp, 10);

    el.innerHTML = `
      <span class="refresh-time">Last refresh: ${formatDateTime(this.lastRefresh)}</span>
      <span class="data-time">Latest reading: ${formatDateTime(latestTimestamp)}</span>
      ${stale ? '<span class="stale-indicator">Data may be stale</span>' : ''}
    `;
  }

  private renderSparkline(svgId: string, values: number[]): void {
    const svg = document.getElementById(svgId);
    if (!svg) return;
    if (values.length < 2) {
      svg.innerHTML = '';
      return;
    }

    // Downsample to <= 40 points while preserving first and last values
    const maxPts = 40;
    const sampled =
      values.length <= maxPts
        ? values
        : Array.from({ length: maxPts }, (_, i) => values[Math.round((i * (values.length - 1)) / (maxPts - 1))]);

    const min = Math.min(...sampled);
    const max = Math.max(...sampled);
    const span = max - min || 1;
    const w = 180;
    const h = 46;
    const padTop = 6;
    const padBottom = 4;

    const coords = sampled.map((v, i) => {
      const x = (i / (sampled.length - 1)) * w;
      const y = h - padBottom - ((v - min) / span) * (h - padTop - padBottom);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const linePts = coords.join(' ');
    const areaPts = `0,${h} ${linePts} ${w},${h}`;
    const gradId = `${svgId}-grad`;
    const maskGradId = `${svgId}-fade`;
    const maskId = `${svgId}-mask`;

    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = `
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--metric)" stop-opacity="0.32" />
          <stop offset="100%" stop-color="var(--metric)" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="${maskGradId}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="white" stop-opacity="0" />
          <stop offset="22%" stop-color="white" stop-opacity="1" />
          <stop offset="100%" stop-color="white" stop-opacity="1" />
        </linearGradient>
        <mask id="${maskId}">
          <rect x="0" y="0" width="${w}" height="${h}" fill="url(#${maskGradId})" />
        </mask>
      </defs>
      <g mask="url(#${maskId})">
        <polygon points="${areaPts}" fill="url(#${gradId})" />
        <polyline class="sparkline-line" points="${linePts}" />
      </g>
    `;
  }

  private startAutoRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }

    this.refreshTimer = window.setInterval(() => {
      this.loadData();
    }, AUTO_REFRESH_INTERVAL);
  }

  private exportCSV(): void {
    if (this.readings.length === 0) {
      alert('No data to export');
      return;
    }

    const headers = ['Timestamp', ...Object.keys(this.readings[0].measurements)];
    const rows = this.readings.map((r) => [
      r.timestamp.toISOString(),
      ...Object.values(r.measurements).map((v) => v ?? ''),
    ]);

    const csv = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `weather-data-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();

    URL.revokeObjectURL(url);
  }

  private showError(message: string): void {
    const app = document.getElementById('app');
    if (!app) return;

    const errorEl = document.createElement('div');
    errorEl.className = 'error-message';
    errorEl.textContent = message;
    app.insertBefore(errorEl, app.firstChild);

    setTimeout(() => errorEl.remove(), 30000);
  }
}

// Initialize the dashboard
new WeatherDashboard();
