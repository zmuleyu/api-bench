// Adapted from TCF src/core/shared/types/api.types.ts

export type ApiProvider = 'openai' | 'gemini';

export interface ApiSlot {
  id: string;
  name: string;
  provider: ApiProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerationParams {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

export interface DiaryEntry {
  id: number;
  date: string;
  content: string;
}

export interface MemoEntry {
  id: number;
  content: string;
  createdAt: number;
}

export interface FavoriteEntry {
  id: number;
  messageContent: string;
  createdAt: number;
}

export interface LabMemory {
  diary: DiaryEntry[];
  affinity: { score: number; level: string };
  memo: MemoEntry[];
  favorites: FavoriteEntry[];
}

export interface LabCharacter {
  id: number;
  name: string;
  systemPrompt: string;
  persona: string;
}

export interface LabSnapshot {
  version: 1;
  exportedAt: string;
  apiSlots: Array<Omit<ApiSlot, 'apiKey'> & { apiKeyPrefix: string }>;
  character: LabCharacter;
  memory: LabMemory;
}

export interface LlmProxyRequest {
  slot: ApiSlot;
  messages: ChatMessage[];
  params?: GenerationParams;
}

export interface BenchResult {
  slotId: string;
  slotName: string;
  prompt: string;
  response: string;
  firstTokenMs: number;
  totalMs: number;
  error?: string;
}
