import { describe, it, expect } from 'vitest';
import { parseSnapshot, buildSystemPromptWithMemory } from '../src/lib/snapshot';
import type { LabSnapshot } from '../src/lib/types';

const validSnapshot: LabSnapshot = {
  version: 1,
  exportedAt: '2026-04-17T10:00:00.000Z',
  apiSlots: [
    { id: 'slot-1', name: 'GPT-4o Mini', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKeyPrefix: 'sk-ab', model: 'gpt-4o-mini' }
  ],
  character: { id: 1, name: 'Aria', systemPrompt: 'You are Aria.', persona: 'Warm and caring.' },
  memory: {
    diary: [{ id: 1, date: '2026-04-16', content: 'We talked about cats.' }],
    affinity: { score: 75, level: 'close' },
    memo: [{ id: 1, content: 'Likes coffee', createdAt: 1713000000000 }],
    favorites: []
  }
};

describe('parseSnapshot', () => {
  it('returns snapshot for valid input', () => {
    expect(parseSnapshot(validSnapshot)).toEqual(validSnapshot);
  });

  it('throws for missing version', () => {
    expect(() => parseSnapshot({ ...validSnapshot, version: 2 })).toThrow('version');
  });

  it('throws for missing character', () => {
    const { character: _, ...rest } = validSnapshot;
    expect(() => parseSnapshot(rest)).toThrow('character');
  });
});

describe('buildSystemPromptWithMemory', () => {
  it('returns base prompt when no providers selected', () => {
    const result = buildSystemPromptWithMemory(validSnapshot, []);
    expect(result).toBe('You are Aria.\nWarm and caring.');
  });

  it('includes diary when diary provider selected', () => {
    const result = buildSystemPromptWithMemory(validSnapshot, ['diary']);
    expect(result).toContain('We talked about cats.');
  });

  it('includes memo when memo provider selected', () => {
    const result = buildSystemPromptWithMemory(validSnapshot, ['memo']);
    expect(result).toContain('Likes coffee');
  });

  it('respects tokenBudget by truncating diary', () => {
    const snap = { ...validSnapshot, memory: { ...validSnapshot.memory, diary: Array.from({ length: 50 }, (_, i) => ({ id: i, date: '2026-01-01', content: 'x'.repeat(200) })) } };
    const result = buildSystemPromptWithMemory(snap, ['diary'], 500);
    expect(result.length).toBeLessThan(3000);
  });
});
