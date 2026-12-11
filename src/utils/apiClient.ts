import { ApiProtocol, EngineConfig } from '../types';

export interface CustomApiPayload {
  apiMode: 'builtin' | 'custom';
  apiUrl?: string;
  apiKey?: string;
  model?: string;
  protocol?: ApiProtocol;
  customParams?: string;
}

export function toCustomApiPayload(engine?: EngineConfig): CustomApiPayload | undefined {
  if (!engine || engine.apiMode !== 'custom') return undefined;
  return {
    apiMode: 'custom',
    apiUrl: (engine.customApiUrl || '').trim(),
    apiKey: (engine.customApiKey || '').trim(),
    model: (engine.customModel || '').trim(),
    protocol: engine.apiProtocol || 'auto',
    customParams: (engine.customApiParams || '').trim(),
  };
}

export async function readJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<{ ok: boolean; status: number; data: T; rawText: string; parseError?: string }> {
  const rawText = await res.text().catch(() => '');
  if (!rawText.trim()) {
    return {
      ok: res.ok,
      status: res.status,
      data: {} as T,
      rawText,
      parseError: res.ok ? undefined : `服务器返回空响应 (${res.status})`,
    };
  }
  try {
    const parsed = JSON.parse(rawText) as T;
    return { ok: res.ok, status: res.status, data: parsed, rawText };
  } catch {
    const looksLikeHtml = /<!doctype html|<html/i.test(rawText);
    return {
      ok: false,
      status: res.status || 502,
      data: {} as T,
      rawText,
      parseError: looksLikeHtml
        ? `接口路径未命中 JSON 服务 (${res.status})，请确认后端 API 服务或 Vercel /api 路由正常运行。`
        : `接口返回了非 JSON 内容 (${res.status})：${rawText.slice(0, 100)}`,
    };
  }
}

export async function postChatWithStreamFallback(
  bodyPayload: Record<string, unknown>,
  options?: {
    signal?: AbortSignal;
    onDelta?: (delta: string, fullText: string) => void;
  }
): Promise<{
  reply: string;
  emotion?: string;
  action?: string;
  jaReply?: string;
  streamed?: boolean;
}> {
  const canStream =
    !bodyPayload.structuredEmotion &&
    !bodyPayload.structuredCall &&
    !bodyPayload.bilingualWechat;

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options?.signal,
    body: JSON.stringify({
      ...bodyPayload,
      ...(canStream ? { stream: true } : {}),
    }),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.ok && contentType.includes('text/event-stream') && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let accumulated = '';
    let finalPayload: Record<string, unknown> | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
          if (typeof parsed.error === 'string' && parsed.error) {
            throw new Error(parsed.error);
          }
          if (typeof parsed.delta === 'string' && parsed.delta) {
            accumulated += parsed.delta;
            options?.onDelta?.(parsed.delta, accumulated);
          }
          if (parsed.done) {
            finalPayload = parsed;
          }
        } catch (innerErr) {
          if (innerErr instanceof Error && innerErr.message && !innerErr.message.includes('JSON')) {
            throw innerErr;
          }
        }
      }
    }

    const finalReply = String(finalPayload?.reply || accumulated || '').trim();
    if (!finalReply) {
      throw new Error('对方暂时没有返回有效文字，请点击重试');
    }
    return {
      reply: finalReply,
      emotion: typeof finalPayload?.emotion === 'string' ? finalPayload.emotion : 'neutral',
      action: typeof finalPayload?.action === 'string' ? finalPayload.action : 'none',
      streamed: Boolean(finalPayload?.streamed ?? true),
    };
  }

  const parsed = await readJsonSafe<{
    reply?: string;
    emotion?: string;
    action?: string;
    jaReply?: string;
    error?: string;
  }>(res);
  if (!parsed.ok) {
    throw new Error(parsed.data?.error || parsed.parseError || '连接暂时中断，请点击重试');
  }
  return {
    reply: String(parsed.data?.reply || ''),
    emotion: parsed.data?.emotion,
    action: parsed.data?.action,
    jaReply: parsed.data?.jaReply,
    streamed: false,
  };
}
