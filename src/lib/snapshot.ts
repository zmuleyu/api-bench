import type { LabSnapshot } from './types';

export type MemoryProvider = 'diary' | 'memo' | 'favorites' | 'affinity';

export function parseSnapshot(json: unknown): LabSnapshot {
  const s = json as Record<string, unknown>;
  if (s['version'] !== 1) throw new Error('snapshot: version must be 1');
  if (!s['character'] || typeof s['character'] !== 'object') throw new Error('snapshot: missing character');
  if (!s['memory'] || typeof s['memory'] !== 'object') throw new Error('snapshot: missing memory');
  if (!Array.isArray(s['apiSlots'])) throw new Error('snapshot: missing apiSlots');
  return json as LabSnapshot;
}

export async function loadSnapshotFromUrl(url: string): Promise<LabSnapshot> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load snapshot: ${res.status}`);
  return parseSnapshot(await res.json());
}

export function buildSystemPromptWithMemory(
  snap: LabSnapshot,
  providers: MemoryProvider[],
  tokenBudget = 5000
): string {
  const parts: string[] = [`${snap.character.systemPrompt}\n${snap.character.persona}`];
  let budget = tokenBudget;

  if (providers.includes('affinity')) {
    const line = `[Relationship: ${snap.memory.affinity.level} (${snap.memory.affinity.score}/100)]`;
    parts.push(line);
    budget -= line.length;
  }

  if (providers.includes('memo') && snap.memory.memo.length > 0) {
    const lines = snap.memory.memo.map(m => `- ${m.content}`);
    const block = `[Notes about user]\n${lines.join('\n')}`;
    if (block.length <= budget) { parts.push(block); budget -= block.length; }
  }

  if (providers.includes('favorites') && snap.memory.favorites.length > 0) {
    const lines = snap.memory.favorites.slice(0, 10).map(f => `- ${f.messageContent}`);
    const block = `[Favorite moments]\n${lines.join('\n')}`;
    if (block.length <= budget) { parts.push(block); budget -= block.length; }
  }

  if (providers.includes('diary') && snap.memory.diary.length > 0) {
    const diaryLines: string[] = [];
    for (const entry of [...snap.memory.diary].reverse()) {
      const line = `${entry.date}: ${entry.content}`;
      if (budget - line.length < 0) break;
      diaryLines.unshift(line);
      budget -= line.length;
    }
    if (diaryLines.length > 0) parts.push(`[Recent diary]\n${diaryLines.join('\n')}`);
  }

  return parts.join('\n\n');
}
