export interface ThingSpeakDataPoint {
  created_at: string;
  entry_id: number;
  [key: string]: string | number | undefined;
}

export interface MeasurementData {
  timestamp: Date;
  value: number;
}

export interface SensorReading {
  timestamp: Date;
  measurements: Record<string, number | null>;
}

export interface IntervalStats {
  current: number | null;
  min: number | null;
  max: number | null;
  avg: number | null;
  minTime: Date | null;
  maxTime: Date | null;
}

export interface TimeInterval {
  start: Date;
  end: Date;
  label: string;
  isLive: boolean;
}
