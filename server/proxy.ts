import { Hono } from 'hono';
import type { LlmProxyRequest } from '../src/lib/types';

export const proxyRouter = new Hono();

proxyRouter.post('/llm', async (c) => {
  const body = (await c.req.json()) as LlmProxyRequest;
  const { slot, messages, params } = body;

  if (slot.provider === 'gemini') {
    return streamGemini(c, slot, messages, params);
  }
  return streamOpenAI(c, slot, messages, params);
});

async function streamOpenAI(c: any, slot: any, messages: any[], params: any) {
  const reqBody: Record<string, unknown> = {
    model: slot.model,
    messages,
    stream: true,
  };
  if (params?.temperature !== undefined) reqBody.temperature = params.temperature;
  if (params?.maxTokens !== undefined) reqBody.max_tokens = params.maxTokens;

  const upstream = await fetch(`${slot.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${slot.apiKey}`,
    },
    body: JSON.stringify(reqBody),
  });

  if (!upstream.ok) {
    const text = await upstream.text();
    return c.json({ error: text }, upstream.status);
  }

  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}

async function streamGemini(c: any, slot: any, messages: any[], params: any) {
  const systemMsg = messages.find((m: any) => m.role === 'system');
  const turns = messages
    .filter((m: any) => m.role !== 'system')
    .map((m: any) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const reqBody: Record<string, unknown> = { contents: turns };
  if (systemMsg) reqBody.systemInstruction = { parts: [{ text: systemMsg.content }] };
  if (params?.temperature !== undefined || params?.maxTokens !== undefined) {
    reqBody.generationConfig = {
      ...(params?.temperature !== undefined && { temperature: params.temperature }),
      ...(params?.maxTokens !== undefined && { maxOutputTokens: params.maxTokens }),
    };
  }

  const url = `${slot.baseUrl}/v1beta/models/${slot.model}:streamGenerateContent?alt=sse&key=${slot.apiKey}`;
  const upstream = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody),
  });

  if (!upstream.ok) {
    const text = await upstream.text();
    return c.json({ error: text }, upstream.status);
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      const reader = upstream.body!.getReader();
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
          if (data === '[DONE]') {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            continue;
          }
          try {
            const parsed = JSON.parse(data);
            const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
            if (text) {
              const chunk = JSON.stringify({ choices: [{ delta: { content: text } }] });
              controller.enqueue(encoder.encode(`data: ${chunk}\n\n`));
            }
            if (parsed.candidates?.[0]?.finishReason) {
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            }
          } catch {
            /* skip parse errors */
          }
        }
      }
      controller.close();
    },
  });

  return new Response(readable, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
  });
}
