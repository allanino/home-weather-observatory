export interface ThingSpeakCredentials {
  channelId: string;
  readApiKey: string;
}

export interface StoredChannel {
  id: string;
  name: string;
  channelId: string;
  readApiKey: string;
  remember: boolean;
}

const CREDENTIALS_KEY = 'thingspeak_credentials';
const CHANNELS_KEY = 'thingspeak_channels';

export function getStoredCredentials(): ThingSpeakCredentials | null {
  const stored = localStorage.getItem(CREDENTIALS_KEY);
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

export function storeCredentials(credentials: ThingSpeakCredentials): void {
  localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
}

export function clearCredentials(): void {
  localStorage.removeItem(CREDENTIALS_KEY);
}

export function getStoredChannels(): StoredChannel[] {
  const stored = localStorage.getItem(CHANNELS_KEY);
  if (!stored) return [];
  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

export function storeChannels(channels: StoredChannel[]): void {
  localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels));
}

export function addChannel(channel: StoredChannel): void {
  const channels = getStoredChannels();
  channels.push(channel);
  storeChannels(channels);
}

export function updateChannel(channelId: string, updates: Partial<StoredChannel>): void {
  const channels = getStoredChannels();
  const index = channels.findIndex((c) => c.id === channelId);
  if (index !== -1) {
    channels[index] = { ...channels[index], ...updates };
    storeChannels(channels);
  }
}

export function deleteChannel(channelId: string): void {
  const channels = getStoredChannels();
  const filtered = channels.filter((c) => c.id !== channelId);
  storeChannels(filtered);
}
