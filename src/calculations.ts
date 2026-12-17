import { type SensorReading, type IntervalStats } from './types.js';

// Calculate dew point from temperature and humidity
// Using the Magnus formula
export function calculateDewPoint(temperature: number, humidity: number): number {
  const a = 17.27;
  const b = 237.7;
  const alpha = ((a * temperature) / (b + temperature)) + Math.log(humidity / 100);
  const dewPoint = (b * alpha) / (a - alpha);
  return Math.round(dewPoint * 10) / 10;
}

// Calculate statistics for a measurement over an interval
export function calculateIntervalStats(
  readings: SensorReading[],
  measurementId: string,
): IntervalStats {
  const values = readings
    .map((r) => r.measurements[measurementId])
    .filter((v): v is number => v !== null && !isNaN(v));

  if (values.length === 0) {
    return {
      current: null,
      min: null,
      max: null,
      avg: null,
      minTime: null,
      maxTime: null,
    };
  }

  const current = values[values.length - 1]; // readings are sorted ascending

  const min = Math.min(...values);
  const max = Math.max(...values);
  const avg = values.reduce((sum, v) => sum + v, 0) / values.length;

  const minReading = readings.find((r) => r.measurements[measurementId] === min);
  const maxReading = readings.find((r) => r.measurements[measurementId] === max);

  return {
    current: current ?? null,
    min,
    max,
    avg: Math.round(avg * 10) / 10,
    minTime: minReading?.timestamp ?? null,
    maxTime: maxReading?.timestamp ?? null,
  };
}

// Calculate derived statistics
export function calculateDerivedStats(
  readings: SensorReading[],
): { dewPoint: IntervalStats } {
  const dewPoints = readings
    .map((r) => {
      const temp = r.measurements.temperature;
      const hum = r.measurements.humidity;
      if (temp !== null && hum !== null && !isNaN(temp) && !isNaN(hum)) {
        return calculateDewPoint(temp, hum);
      }
      return null;
    })
    .filter((v): v is number => v !== null);

  if (dewPoints.length === 0) {
    return {
      dewPoint: {
        current: null,
        min: null,
        max: null,
        avg: null,
        minTime: null,
        maxTime: null,
      },
    };
  }

  const latestReading = readings[readings.length - 1];
  const latestTemp = latestReading.measurements.temperature;
  const latestHum = latestReading.measurements.humidity;
  const current = latestTemp !== null && latestHum !== null
    ? calculateDewPoint(latestTemp, latestHum)
    : null;

  const min = Math.min(...dewPoints);
  const max = Math.max(...dewPoints);
  const avg = dewPoints.reduce((sum, v) => sum + v, 0) / dewPoints.length;

  return {
    dewPoint: {
      current,
      min,
      max,
      avg: Math.round(avg * 10) / 10,
      minTime: null, // Would need to track which reading produced each value
      maxTime: null,
    },
  };
}
