import { TIMEZONE } from './config.js';
import { type TimeInterval } from './types.js';

export type IntervalType = 'today' | 'yesterday' | 'last24h' | 'last7d' | 'last30d' | 'custom' | 'all';

// Offset (ms) of TIMEZONE from UTC at a given instant
function tzOffsetMs(date: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(date).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// Real UTC instant of local midnight (in TIMEZONE) for the day containing `date`
export function getLocalMidnight(date: Date): Date {
  const local = new Date(date.getTime() + tzOffsetMs(date));
  const utcGuess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(utcGuess - tzOffsetMs(new Date(utcGuess - tzOffsetMs(date))));
}

export function getInterval(type: IntervalType, customStart?: Date, customEnd?: Date): TimeInterval {
  const now = new Date();

  switch (type) {
    case 'today':
      return {
        start: getLocalMidnight(now),
        end: now,
        label: 'Today',
        isLive: true,
      };

    case 'yesterday': {
      const end = new Date(getLocalMidnight(now).getTime() - 1);
      const start = getLocalMidnight(end);
      return {
        start,
        end,
        label: 'Yesterday',
        isLive: false,
      };
    }

    case 'last24h': {
      const start = new Date(now);
      start.setTime(start.getTime() - 24 * 3600 * 1000);
      return {
        start,
        end: now,
        label: 'Last 24 Hours',
        isLive: true,
      };
    }

    case 'last7d': {
      const start = new Date(now);
      start.setTime(start.getTime() - 7 * 24 * 3600 * 1000);
      return {
        start,
        end: now,
        label: 'Last 7 Days',
        isLive: true,
      };
    }

    case 'last30d': {
      const start = new Date(now);
      start.setTime(start.getTime() - 30 * 24 * 3600 * 1000);
      return {
        start,
        end: now,
        label: 'Last 30 Days',
        isLive: true,
      };
    }

    case 'custom':
      if (customStart && customEnd) {
        return {
          start: customStart,
          end: customEnd,
          label: 'Custom',
          isLive: false,
        };
      }
      return {
        start: new Date('2020-01-01'),
        end: now,
        label: 'All Time',
        isLive: true,
      };

    case 'all':
    default:
      return {
        start: new Date('2020-01-01'), // Or earliest data point
        end: now,
        label: 'All Time',
        isLive: true,
      };
  }
}

export function formatDateTime(date: Date): string {
  return date.toLocaleString('en-US', {
    timeZone: TIMEZONE,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(date: Date): string {
  return date.toLocaleString('en-US', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(date: Date): string {
  return date.toLocaleString('en-US', {
    timeZone: TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isStale(timestamp: Date, maxAgeMinutes: number = 10): boolean {
  const now = new Date();
  const age = now.getTime() - timestamp.getTime();
  return age > maxAgeMinutes * 60 * 1000;
}
