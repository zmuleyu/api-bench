import type { ApiSlot } from './types';

interface LocalConfig {
  slots: ApiSlot[];
}

let _config: LocalConfig | null = null;

export async function loadConfig(): Promise<LocalConfig> {
  if (_config) return _config;
  try {
    const res = await fetch('/data/config.json');
    if (!res.ok) throw new Error('not found');
    _config = await res.json() as LocalConfig;
  } catch {
    _config = { slots: [] };
  }
  return _config;
}
