import type { ApiSlot, ChatMessage, GenerationParams, StreamChunk } from './types';

/** Stream LLM response via server proxy. The proxy normalizes Gemini→OpenAI SSE format. */
export async function* streamViaProxy(
  slot: ApiSlot,
  messages: ChatMessage[],
  params?: GenerationParams
): AsyncGenerator<StreamChunk> {
  const res = await fetch('/api/llm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot, messages, params }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Proxy error ${res.status}: ${err}`);
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop()!;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data: ')) continue;
      const data = trimmed.slice(6);
      if (data === '[DONE]') { yield { content: '', done: true }; return; }
      try {
        const parsed = JSON.parse(data);
        const content = parsed.choices?.[0]?.delta?.content ?? '';
        if (content) yield { content, done: false };
      } catch { /* skip */ }
    }
  }
  yield { content: '', done: true };
}

/** Collect full response string and timing from streamViaProxy. */
export async function runBench(
  slot: ApiSlot,
  messages: ChatMessage[],
  params?: GenerationParams
): Promise<{ response: string; firstTokenMs: number; totalMs: number }> {
  const start = Date.now();
  let firstTokenMs = -1;
  let response = '';

  for await (const chunk of streamViaProxy(slot, messages, params)) {
    if (chunk.done) break;
    if (firstTokenMs === -1) firstTokenMs = Date.now() - start;
    response += chunk.content;
  }

  return { response, firstTokenMs, totalMs: Date.now() - start };
}
