import { type SensorConfig } from './config.js';
import { type SensorReading, type ThingSpeakDataPoint } from './types.js';
import { getStoredCredentials } from './auth.js';

const THINGSPEAK_API_BASE = 'https://api.thingspeak.com';

function parseValue(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export class ThingSpeakAPI {
  private channelNames: Map<number, string> = new Map();

  getChannelName(channelId: number): string | null {
    return this.channelNames.get(channelId) ?? null;
  }

  private getCredentials(): { channelId: string; readApiKey: string } | null {
    return getStoredCredentials() ?? (window as any).sessionCredentials ?? null;
  }

  async fetchChannelData(
    channelId: number,
    startDate: Date,
    endDate: Date | null,
    fields: number[],
    apiKey: string,
  ): Promise<ThingSpeakDataPoint[]> {
    const start = startDate.toISOString();
    const endParam = endDate ? `&end=${endDate.toISOString()}` : '';
    const fieldList = fields.join(',');

    const url = `${THINGSPEAK_API_BASE}/channels/${channelId}/feeds.json?start=${start}${endParam}&fields=${fieldList}&api_key=${apiKey}`;

    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('Invalid API key or unauthorized access');
      }
      if (response.status === 404) {
        throw new Error('Channel not found');
      }
      throw new Error(`Failed to fetch data: ${response.statusText}`);
    }

    const data = await response.json();
    if (data?.channel?.name && typeof data.channel.name === 'string') {
      const trimmed = data.channel.name.trim();
      if (trimmed) this.channelNames.set(channelId, trimmed);
    }
    return data.feeds || [];
  }

  async fetchAllChannelData(
    sensor: SensorConfig,
    startDate: Date,
    endDate: Date,
    openEnded = false,
  ): Promise<SensorReading[]> {
    const credentials = this.getCredentials();
    if (!credentials) {
      throw new Error('No credentials stored');
    }

    const fieldNumbers = Object.values(sensor.fields);
    const allData: ThingSpeakDataPoint[] = [];

    // ThingSpeak limits responses to 8000 records; fetch in 5-day chunks
    const chunk = 5 * 24 * 3600 * 1000;
    const endMs = openEnded ? Math.max(endDate.getTime(), startDate.getTime() + 1) : endDate.getTime();
    for (let t = startDate.getTime(); t < endMs; t += chunk) {
      const nextT = t + chunk;
      const isFinalChunk = nextT >= endMs;
      const chunkEnd = openEnded && isFinalChunk ? null : new Date(Math.min(nextT, endMs));
      allData.push(
        ...(await this.fetchChannelData(
          sensor.channelId,
          new Date(t),
          chunkEnd,
          fieldNumbers,
          credentials.readApiKey,
        )),
      );
    }

    const seen = new Set<number>();
    const readings: SensorReading[] = [];
    for (const feed of allData) {
      if (seen.has(feed.entry_id)) continue;
      seen.add(feed.entry_id);
      const timestamp = new Date(feed.created_at); // ISO 8601 UTC ("...Z")
      if (isNaN(timestamp.getTime())) continue;
      const measurements: Record<string, number | null> = {};
      for (const [id, n] of Object.entries(sensor.fields)) {
        measurements[id] = parseValue(feed[`field${n}`]);
      }
      readings.push({ timestamp, measurements });
    }

    return readings.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  }

  async fetchLatestReading(sensor: SensorConfig): Promise<SensorReading | null> {
    const credentials = this.getCredentials();
    if (!credentials) {
      throw new Error('No credentials stored');
    }

    const fieldNumbers = Object.values(sensor.fields);
    const url = `${THINGSPEAK_API_BASE}/channels/${sensor.channelId}/feeds/last.json?fields=${fieldNumbers.join(',')}&api_key=${credentials.readApiKey}`;

    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('Invalid API key or unauthorized access');
      }
      if (response.status === 404) {
        throw new Error('Channel not found');
      }
      throw new Error(`Failed to fetch latest data: ${response.statusText}`);
    }

    const feed = await response.json();
    if (!feed || feed === -1 || !feed.created_at) return null;

    const reading: SensorReading = {
      timestamp: new Date(feed.created_at),
      measurements: {} as Record<string, number | null>,
    };

    for (const [measurementId, fieldNum] of Object.entries(sensor.fields)) {
      const value = feed[`field${fieldNum}`];
      reading.measurements[measurementId] = parseValue(value);
    }

    return reading;
  }

  async validateCredentials(channelId: string, readApiKey: string): Promise<boolean> {
    try {
      const url = `${THINGSPEAK_API_BASE}/channels/${channelId}/feeds.json?results=1&api_key=${readApiKey}`;
      const response = await fetch(url, { cache: 'no-store' });
      return response.ok;
    } catch {
      return false;
    }
  }
}

export function createAPI(): ThingSpeakAPI {
  return new ThingSpeakAPI();
}
