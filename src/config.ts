// Configuration-driven measurement registry
export interface MeasurementConfig {
  id: string;
  label: string;
  unit: string;
  precision: number;
  color: string;
  aggregation: 'mean' | 'min' | 'max' | 'sum' | 'latest';
  chartType?: 'line' | 'bar' | 'area';
}

export interface SensorConfig {
  id: string;
  name: string;
  channelId: number;
  fields: Record<string, number>; // measurementId -> fieldNumber
}

export const MEASUREMENTS: Record<string, MeasurementConfig> = {
  temperature: {
    id: 'temperature',
    label: 'Temperature',
    unit: '°C',
    precision: 1,
    color: '#f59e0b', // Warm amber
    aggregation: 'mean',
    chartType: 'line',
  },
  humidity: {
    id: 'humidity',
    label: 'Relative Humidity',
    unit: '%',
    precision: 0,
    color: '#3b82f6', // Cool blue
    aggregation: 'mean',
    chartType: 'line',
  },
  batteryLow: {
    id: 'batteryLow',
    label: 'Battery Low',
    unit: '',
    precision: 0,
    color: '#ef4444',
    aggregation: 'latest',
  },
  sensorId: {
    id: 'sensorId',
    label: 'Sensor ID',
    unit: '',
    precision: 0,
    color: '#6b7280',
    aggregation: 'latest',
  },
};

// Default sensor configuration - will be overridden by user configuration
export const DEFAULT_SENSOR: SensorConfig = {
  id: 'default',
  name: 'Default Sensor',
  channelId: 0,
  fields: {
    temperature: 1,
    humidity: 2,
    batteryLow: 3,
    sensorId: 4,
  },
};

export const TIMEZONE = 'America/Sao_Paulo';

export const AUTO_REFRESH_INTERVAL = 5 * 60 * 1000; // 5 minutes
