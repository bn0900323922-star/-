export type ApiProtocol = 'auto' | 'openai' | 'anthropic' | 'gemini' | 'custom';
export type ResolvedApiProtocol = 'openai' | 'anthropic' | 'gemini' | 'custom';

export type ApiErrorCode =
  | 'connected'
  | 'invalid_key'
  | 'model_not_found'
  | 'permission_denied'
  | 'rate_limited'
  | 'format_incompatible'
  | 'invalid_params'
  | 'network_error'
  | 'server_error';

export interface CustomApiConfig {
  apiMode?: 'builtin' | 'custom';
  apiUrl?: string;
  apiKey?: string;
  model?: string;
  protocol?: ApiProtocol;
  customParams?: string | Record<string, unknown>;
}

export interface NormalizedPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface NormalizedTurn {
  role: 'user' | 'model';
  parts: NormalizedPart[];
}

export interface ProviderModelItem {
  id: string;
  label?: string;
  ownedBy?: string;
}

export interface ConnectionCheckStep {
  key: 'url' | 'auth' | 'models' | 'chat' | 'streaming';
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'skipped';
  detail: string;
  latencyMs?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  configured: boolean;
  mode: 'builtin' | 'custom';
  protocol: ResolvedApiProtocol | 'builtin';
  model: string;
  statusCode: ApiErrorCode;
  message: string;
  probeReply?: string;
  discoveredModels: ProviderModelItem[];
  modelsSupported: boolean;
  compatibility: {
    chat: boolean;
    streaming: boolean;
    modelsApi: boolean;
    jsonMode?: boolean;
  };
  checks: ConnectionCheckStep[];
  timestamp: string;
}

export class ApiAdapterError extends Error {
  status: number;
  code: ApiErrorCode;
  detail?: string;

  constructor(code: ApiErrorCode, message: string, status = 500, detail?: string) {
    super(message);
    this.name = 'ApiAdapterError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

export function redactSecrets(input: string, extraSecrets: string[] = []): string {
  let out = String(input || '');
  for (const s of extraSecrets) {
    const trimmed = String(s || '').trim();
    if (trimmed.length >= 6) {
      out = out.split(trimmed).join('[REDACTED_KEY]');
    }
  }
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [REDACTED_KEY]')
    .replace(/\b(?:sk|rk|pk|ak)-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_KEY]')
    .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, '[REDACTED_KEY]')
    .replace(/([?&](?:api_?key|key|token)=)[^&\s]+/gi, '$1[REDACTED_KEY]');
  return out;
}

export function sanitizeApiKey(raw?: string): string {
  const cleaned = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();
  if (!cleaned) {
    throw new ApiAdapterError(
      'invalid_key',
      'API Key 为空，请先在接口设定中填写 API Key。',
      401
    );
  }
  if (/[^\x21-\x7E]/.test(cleaned)) {
    throw new ApiAdapterError(
      'invalid_key',
      'API Key 包含空格、换行或非英文字符，请检查是否误复制了多余符号。',
      400
    );
  }
  return cleaned;
}

export function normalizeBaseUrl(raw?: string): { url: URL; normalized: string } {
  let cleaned = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();

  if (!cleaned) {
    throw new ApiAdapterError(
      'invalid_params',
      '请先填写 API 接口地址（或将协议设为 Gemini 官方模式）。',
      400
    );
  }

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(cleaned)) {
    const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(cleaned);
    cleaned = `${isLocal ? 'http' : 'https'}://${cleaned}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new ApiAdapterError(
      'invalid_params',
      'API Base URL 格式无效，请检查是否包含合法域名（例如 https://ai.hzfzlz.com/v1）。',
      400
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ApiAdapterError(
      'invalid_params',
      'API Base URL 仅支持 http:// 或 https:// 协议。',
      400
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.startsWith('169.254.')
  ) {
    throw new ApiAdapterError('invalid_params', '不支持访问内部元数据地址。', 400);
  }

  return { url: parsed, normalized: parsed.toString() };
}

export function isOfficialGeminiUrl(rawUrl?: string): boolean {
  const trimmed = String(rawUrl || '').trim().toLowerCase();
  if (!trimmed) return true;
  if (trimmed.includes('/openai')) return false;
  return trimmed.includes('generativelanguage.googleapis.com');
}

export function detectProtocol(config?: CustomApiConfig): ResolvedApiProtocol {
  const explicit = config?.protocol;
  if (
    explicit === 'openai' ||
    explicit === 'anthropic' ||
    explicit === 'gemini' ||
    explicit === 'custom'
  ) {
    return explicit;
  }

  const rawUrl = String(config?.apiUrl || '').trim();
  if (!rawUrl) {
    return 'gemini';
  }

  const lowerUrl = rawUrl.toLowerCase();
  if (lowerUrl.includes('/openai') || lowerUrl.includes('/compatible-mode')) {
    return 'openai';
  }
  if (
    lowerUrl.includes('generativelanguage.googleapis.com') ||
    lowerUrl.includes(':generatecontent') ||
    lowerUrl.includes(':streamgeneratecontent') ||
    /\/v1(?:beta|alpha)(?:\/models)?\/?$/i.test(lowerUrl)
  ) {
    return 'gemini';
  }
  if (
    lowerUrl.includes('api.anthropic.com') ||
    /\/messages\/?$/i.test(lowerUrl.split('?')[0])
  ) {
    return 'anthropic';
  }

  return 'openai';
}

function stripTrailingSlashes(p: string): string {
  return p.replace(/\/+$/, '');
}

export function resolveOpenAiEndpoints(rawUrl: string): {
  chatUrl: string;
  modelsUrl: string;
  modelsFallbackUrl: string;
  imagesUrl: string;
} {
  const { url } = normalizeBaseUrl(rawUrl);
  const origin = url.origin;
  const search = url.search || '';
  const pathClean = stripTrailingSlashes(url.pathname || '');

  // Extract base prefix without terminal endpoint segments
  let basePrefix = pathClean
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/completions$/i, '')
    .replace(/\/messages$/i, '')
    .replace(/\/models$/i, '');
  basePrefix = stripTrailingSlashes(basePrefix);

  const hasVersionSegment =
    /\/v\d+(?:alpha|beta)?$/i.test(basePrefix) ||
    /\/v\d+(?:alpha|beta)?\/openai$/i.test(basePrefix) ||
    /\/openai\/v\d+$/i.test(basePrefix) ||
    /\/openai$/i.test(basePrefix) ||
    /\/api\/v\d+$/i.test(basePrefix) ||
    /\/compatible-mode\/v\d+$/i.test(basePrefix);

  let chatPath: string;
  if (/\/chat\/completions$/i.test(pathClean)) {
    chatPath = pathClean;
  } else if (hasVersionSegment) {
    chatPath = `${basePrefix}/chat/completions`;
  } else if (!basePrefix || basePrefix === '/') {
    chatPath = '/v1/chat/completions';
  } else {
    // e.g., https://api.deepseek.com or https://proxy.example.com/openai -> append /v1/chat/completions
    chatPath = `${basePrefix}/v1/chat/completions`;
  }

  let modelsPath: string;
  let modelsFallbackPath: string;
  if (hasVersionSegment) {
    modelsPath = `${basePrefix}/models`;
    modelsFallbackPath = `${basePrefix.replace(/\/v\d+(?:alpha|beta)?$/i, '')}/v1/models`;
  } else if (!basePrefix || basePrefix === '/') {
    modelsPath = '/v1/models';
    modelsFallbackPath = '/models';
  } else {
    modelsPath = `${basePrefix}/v1/models`;
    modelsFallbackPath = `${basePrefix}/models`;
  }

  const imagesPath = hasVersionSegment
    ? `${basePrefix}/images/generations`
    : !basePrefix || basePrefix === '/'
    ? '/v1/images/generations'
    : `${basePrefix}/v1/images/generations`;

  return {
    chatUrl: `${origin}${chatPath}${search}`,
    modelsUrl: `${origin}${modelsPath}${search}`,
    modelsFallbackUrl: `${origin}${modelsFallbackPath}${search}`,
    imagesUrl: `${origin}${imagesPath}${search}`,
  };
}

export function resolveAnthropicEndpoints(rawUrl: string): {
  chatUrl: string;
  modelsUrl: string;
} {
  const { url } = normalizeBaseUrl(rawUrl || 'https://api.anthropic.com/v1');
  const origin = url.origin;
  const search = url.search || '';
  const pathClean = stripTrailingSlashes(url.pathname || '');

  const basePrefix = stripTrailingSlashes(
    pathClean.replace(/\/messages$/i, '').replace(/\/models$/i, '')
  );

  const hasVersionSegment = /\/v\d+(?:alpha|beta)?$/i.test(basePrefix);
  const chatPath = /\/messages$/i.test(pathClean)
    ? pathClean
    : hasVersionSegment
    ? `${basePrefix}/messages`
    : `${basePrefix}/v1/messages`;

  const modelsPath = hasVersionSegment ? `${basePrefix}/models` : `${basePrefix}/v1/models`;

  return {
    chatUrl: `${origin}${chatPath}${search}`,
    modelsUrl: `${origin}${modelsPath}${search}`,
  };
}

export function resolveGeminiEndpoints(rawUrl: string, model: string): {
  baseUrlForSdk?: string;
  modelsUrl: string;
  chatUrl: string;
  streamUrl: string;
  cleanModel: string;
} {
  const cleanModel = String(model || 'gemini-2.5-flash')
    .trim()
    .replace(/^models\//i, '');
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return {
      baseUrlForSdk: undefined,
      modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
      chatUrl: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`,
      streamUrl: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`,
      cleanModel,
    };
  }

  const { url } = normalizeBaseUrl(trimmed);
  const origin = url.origin;
  const search = url.search || '';
  let basePath = stripTrailingSlashes(url.pathname || '')
    .replace(/:(?:stream)?generateContent$/i, '')
    .replace(/\/models\/[^/]+$/i, '')
    .replace(/\/models$/i, '');
  const versionMatch = basePath.match(/\/(v1(?:beta|alpha)?)$/i);
  const apiVer = versionMatch ? versionMatch[1] : 'v1beta';
  basePath = stripTrailingSlashes(basePath.replace(/\/v1(?:beta|alpha)?$/i, ''));

  const root = `${origin}${basePath}`;
  return {
    baseUrlForSdk: root,
    modelsUrl: `${root}/${apiVer}/models${search}`,
    chatUrl: `${root}/${apiVer}/models/${encodeURIComponent(cleanModel)}:generateContent${search}`,
    streamUrl: `${root}/${apiVer}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent${search ? `${search}&alt=sse` : '?alt=sse'}`,
    cleanModel,
  };
}

export function resolveCustomEndpoints(rawUrl: string): {
  chatUrl: string;
  modelsUrl: string;
} {
  const { url } = normalizeBaseUrl(rawUrl);
  const origin = url.origin;
  const search = url.search || '';
  const pathClean = stripTrailingSlashes(url.pathname || '');

  // In custom mode, preserve full custom path if provided, only auto-append /chat/completions if it ends at /v1 or root
  if (!pathClean || pathClean === '/') {
    return {
      chatUrl: `${origin}/v1/chat/completions${search}`,
      modelsUrl: `${origin}/v1/models${search}`,
    };
  }
  if (/\/v\d+(?:alpha|beta)?$/i.test(pathClean)) {
    return {
      chatUrl: `${origin}${pathClean}/chat/completions${search}`,
      modelsUrl: `${origin}${pathClean}/models${search}`,
    };
  }
  const basePrefix = stripTrailingSlashes(
    pathClean.replace(/\/chat\/completions$/i, '').replace(/\/messages$/i, '')
  );
  return {
    chatUrl: `${origin}${pathClean}${search}`,
    modelsUrl: `${origin}${basePrefix}/models${search}`,
  };
}

export function parseCustomParams(raw?: string | Record<string, unknown>): {
  headers: Record<string, string>;
  body: Record<string, unknown>;
} {
  if (!raw) return { headers: {}, body: {} };
  let obj: Record<string, unknown>;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { headers: {}, body: {} };
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Must be JSON object');
      }
      obj = parsed as Record<string, unknown>;
    } catch {
      throw new ApiAdapterError(
        'invalid_params',
        '自定义请求参数（JSON）格式不正确，请检查大括号、引号与逗号语法。',
        400
      );
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw;
  } else {
    return { headers: {}, body: {} };
  }

  const headers: Record<string, string> = {};
  const body: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(obj)) {
    if (k === 'headers' && v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [hk, hv] of Object.entries(v as Record<string, unknown>)) {
        const cleanKey = hk.replace(/[\r\n]/g, '').trim();
        const cleanVal = String(hv ?? '').replace(/[\r\n]/g, '').trim();
        if (cleanKey && cleanVal && !/[^\x20-\x7E]/.test(cleanVal)) {
          headers[cleanKey] = cleanVal;
        }
      }
    } else if (k !== 'model' && k !== 'messages' && k !== 'contents') {
      body[k] = v;
    }
  }

  return { headers, body };
}

export function classifyUpstreamError(
  status: number,
  rawBody: string,
  secretsToRedact: string[] = []
): ApiAdapterError {
  const safeBody = redactSecrets(rawBody || '', secretsToRedact).trim();
  const lower = safeBody.toLowerCase();

  if (
    status === 401 ||
    lower.includes('invalid_api_key') ||
    lower.includes('incorrect api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('authentication_error') ||
    lower.includes('invalid x-api-key') ||
    lower.includes('unauthorized')
  ) {
    return new ApiAdapterError(
      'invalid_key',
      `API Key 无效或认证失败 (${status})${safeBody ? `：${safeBody.slice(0, 140)}` : ''}`,
      401,
      safeBody
    );
  }

  if (
    status === 403 ||
    status === 402 ||
    lower.includes('insufficient_quota') ||
    lower.includes('insufficient_balance') ||
    lower.includes('permission_denied') ||
    lower.includes('billing') ||
    lower.includes('quota exceeded')
  ) {
    return new ApiAdapterError(
      'permission_denied',
      `账号权限不足或额度已耗尽 (${status})${safeBody ? `：${safeBody.slice(0, 140)}` : ''}`,
      status === 402 ? 402 : 403,
      safeBody
    );
  }

  if (status === 429 || lower.includes('rate_limit') || lower.includes('resource_exhausted')) {
    return new ApiAdapterError(
      'rate_limited',
      `服务商触发限流 (429)，请稍后再试${safeBody ? `：${safeBody.slice(0, 120)}` : ''}`,
      429,
      safeBody
    );
  }

  if (
    lower.includes('model_not_found') ||
    lower.includes('does not exist') ||
    lower.includes('unknown model') ||
    lower.includes('no such model') ||
    lower.includes('model not found') ||
    (status === 404 && lower.includes('model'))
  ) {
    return new ApiAdapterError(
      'model_not_found',
      `模型不存在或当前密钥无权访问该模型 (${status})${safeBody ? `：${safeBody.slice(0, 140)}` : ''}`,
      404,
      safeBody
    );
  }

  if (status === 404 || status === 405 || /<!doctype html|<html/i.test(safeBody)) {
    return new ApiAdapterError(
      'format_incompatible',
      `接口路径或协议格式不匹配 (${status})，请检查 Base URL 是否有多余或缺失路径，或切换 API 协议类型。`,
      status || 404,
      safeBody
    );
  }

  if (status === 400 || status === 422) {
    return new ApiAdapterError(
      'invalid_params',
      `请求参数或格式被服务商拒绝 (${status})${safeBody ? `：${safeBody.slice(0, 160)}` : ''}`,
      status,
      safeBody
    );
  }

  if (status >= 500) {
    return new ApiAdapterError(
      'server_error',
      `服务商服务器暂时异常 (${status})${safeBody ? `：${safeBody.slice(0, 120)}` : ''}`,
      status,
      safeBody
    );
  }

  return new ApiAdapterError(
    'server_error',
    `接口调用失败 (${status})${safeBody ? `：${safeBody.slice(0, 140)}` : ''}`,
    status || 500,
    safeBody
  );
}

export function classifyNetworkError(err: unknown, secretsToRedact: string[] = []): ApiAdapterError {
  if (err instanceof ApiAdapterError) return err;
  const raw = err instanceof Error ? err.message : String(err || '网络请求失败');
  const safe = redactSecrets(raw, secretsToRedact);
  if (err instanceof Error && err.name === 'AbortError') {
    return new ApiAdapterError('network_error', '连接上游 API 超时，请检查网址可用性或网络状态。', 504, safe);
  }
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|ETIMEDOUT|ECONNRESET|CERT_/i.test(safe)) {
    return new ApiAdapterError(
      'network_error',
      `无法连接到目标 API 地址（${safe.slice(0, 120)}），请确认域名、端口或网络连通性。`,
      502,
      safe
    );
  }
  return new ApiAdapterError('network_error', `网络或解析异常：${safe.slice(0, 150)}`, 502, safe);
}

function extractOpenAiContent(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const d = data as Record<string, unknown>;

  if (Array.isArray(d.choices) && d.choices.length > 0) {
    const c0 = d.choices[0] as Record<string, unknown>;
    const msg = c0.message as Record<string, unknown> | undefined;
    if (msg) {
      if (typeof msg.content === 'string' && msg.content.trim()) {
        return msg.content.trim();
      }
      if (Array.isArray(msg.content)) {
        const joined = msg.content
          .map((part) => {
            if (typeof part === 'string') return part;
            if (part && typeof part === 'object' && typeof (part as { text?: string }).text === 'string') {
              return (part as { text: string }).text;
            }
            return '';
          })
          .join('')
          .trim();
        if (joined) return joined;
      }
    }
    if (typeof c0.text === 'string' && c0.text.trim()) {
      return c0.text.trim();
    }
    const delta = c0.delta as Record<string, unknown> | undefined;
    if (delta && typeof delta.content === 'string' && delta.content.trim()) {
      return delta.content.trim();
    }
  }

  // Anthropic fallback shape
  if (Array.isArray(d.content)) {
    const text = d.content
      .map((item) =>
        item && typeof item === 'object' && (item as { type?: string }).type === 'text'
          ? String((item as { text?: string }).text || '')
          : typeof (item as { text?: string })?.text === 'string'
          ? String((item as { text: string }).text)
          : ''
      )
      .join('')
      .trim();
    if (text) return text;
  }

  // Gemini fallback shape
  if (Array.isArray(d.candidates)) {
    const parts = (d.candidates[0] as { content?: { parts?: Array<{ text?: string }> } })?.content?.parts;
    if (Array.isArray(parts)) {
      const text = parts.map((p) => p.text || '').join('').trim();
      if (text) return text;
    }
  }

  // Generic custom response shapes
  for (const key of ['output_text', 'reply', 'text', 'response', 'result', 'output']) {
    if (typeof d[key] === 'string' && (d[key] as string).trim()) {
      return (d[key] as string).trim();
    }
  }

  return '';
}

function parseSseTextToFullContent(rawSse: string): string {
  const chunks: string[] = [];
  for (const line of rawSse.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload) as Record<string, unknown>;
      // OpenAI delta
      const choices = parsed.choices as Array<{ delta?: { content?: string }; text?: string }> | undefined;
      if (Array.isArray(choices) && choices[0]) {
        if (typeof choices[0].delta?.content === 'string') {
          chunks.push(choices[0].delta.content);
          continue;
        }
        if (typeof choices[0].text === 'string') {
          chunks.push(choices[0].text);
          continue;
        }
      }
      // Anthropic SSE delta
      const delta = parsed.delta as { type?: string; text?: string } | undefined;
      if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
        chunks.push(delta.text);
        continue;
      }
      // Gemini SSE candidate
      const cands = parsed.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
      if (Array.isArray(cands) && cands[0]?.content?.parts) {
        chunks.push(cands[0].content.parts.map((p) => p.text || '').join(''));
      }
    } catch {
      // ignore non-json SSE comment/keepalive
    }
  }
  return chunks.join('').trim();
}

function buildOpenAiMessages(
  contents: unknown,
  systemInstruction?: string,
  responseMimeType?: string,
  jsonSchemaHint?: string
): Array<{
  role: 'system' | 'user' | 'assistant';
  content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
}> {
  const messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
  }> = [];

  const systemParts = [systemInstruction || ''];
  if (responseMimeType === 'application/json') {
    systemParts.push(
      `请严格只输出合法 JSON，不要包含 Markdown 代码块或任何额外解释。${
        jsonSchemaHint ? `格式要求：${jsonSchemaHint}` : ''
      }`
    );
  }
  const sysText = systemParts.filter(Boolean).join('\n\n').trim();
  if (sysText) {
    messages.push({ role: 'system', content: sysText });
  }

  if (typeof contents === 'string') {
    messages.push({ role: 'user', content: contents });
  } else if (Array.isArray(contents)) {
    for (const turn of contents as NormalizedTurn[]) {
      const role = turn.role === 'model' ? 'assistant' : 'user';
      const hasImage = Array.isArray(turn.parts) && turn.parts.some((p) => Boolean(p.inlineData));
      if (!hasImage) {
        const text = (turn.parts || [])
          .map((p) => p.text || '')
          .filter(Boolean)
          .join('\n');
        if (text) messages.push({ role, content: text });
      } else {
        const contentArr: Array<{ type: string; text?: string; image_url?: { url: string } }> = [];
        for (const p of turn.parts) {
          if (p.text) {
            contentArr.push({ type: 'text', text: p.text });
          } else if (p.inlineData) {
            contentArr.push({
              type: 'image_url',
              image_url: {
                url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}`,
              },
            });
          }
        }
        messages.push({ role, content: contentArr });
      }
    }
  } else if (contents && typeof contents === 'object' && Array.isArray((contents as { parts?: unknown[] }).parts)) {
    const parts = (contents as { parts: NormalizedPart[] }).parts;
    const contentArr: Array<{ type: string; text?: string; image_url?: { url: string } }> = [];
    for (const p of parts) {
      if (p.text) contentArr.push({ type: 'text', text: p.text });
      else if (p.inlineData) {
        contentArr.push({
          type: 'image_url',
          image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` },
        });
      }
    }
    if (contentArr.length > 0) messages.push({ role: 'user', content: contentArr });
  }

  return messages;
}

function buildAnthropicMessages(
  contents: unknown
): Array<{
  role: 'user' | 'assistant';
  content: string | Array<Record<string, unknown>>;
}> {
  const rawTurns: Array<{ role: 'user' | 'assistant'; parts: NormalizedPart[] }> = [];
  if (typeof contents === 'string') {
    rawTurns.push({ role: 'user', parts: [{ text: contents }] });
  } else if (Array.isArray(contents)) {
    for (const t of contents as NormalizedTurn[]) {
      rawTurns.push({
        role: t.role === 'model' ? 'assistant' : 'user',
        parts: Array.isArray(t.parts) ? t.parts : [],
      });
    }
  } else if (contents && typeof contents === 'object' && Array.isArray((contents as { parts?: unknown[] }).parts)) {
    rawTurns.push({ role: 'user', parts: (contents as { parts: NormalizedPart[] }).parts });
  }

  const out: Array<{ role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> }> = [];
  for (const t of rawTurns) {
    const blocks: Array<Record<string, unknown>> = [];
    for (const p of t.parts) {
      if (p.text?.trim()) {
        blocks.push({ type: 'text', text: p.text });
      } else if (p.inlineData?.data) {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: p.inlineData.mimeType || 'image/jpeg',
            data: p.inlineData.data,
          },
        });
      }
    }
    if (blocks.length === 0) continue;

    const last = out[out.length - 1];
    if (last && last.role === t.role) {
      const prevBlocks = Array.isArray(last.content)
        ? last.content
        : [{ type: 'text', text: last.content }];
      last.content = [...prevBlocks, ...blocks];
    } else {
      out.push({
        role: t.role,
        content: blocks.length === 1 && blocks[0].type === 'text' ? String(blocks[0].text) : blocks,
      });
    }
  }

  if (out.length === 0 || out[0].role !== 'user') {
    out.unshift({ role: 'user', content: '你好' });
  }
  return out;
}

export async function fetchProviderModels(
  config: CustomApiConfig,
  timeoutMs = 10000
): Promise<{
  supported: boolean;
  protocol: ResolvedApiProtocol;
  models: ProviderModelItem[];
  endpointTried: string;
  warning?: string;
  errorCode?: ApiErrorCode;
}> {
  const apiKey = sanitizeApiKey(config.apiKey);
  const protocol = detectProtocol(config);
  const { headers: extraHeaders } = parseCustomParams(config.customParams);

  let candidateUrls: string[] = [];
  let reqHeaders: Record<string, string> = { ...extraHeaders };

  if (protocol === 'anthropic') {
    const ep = resolveAnthropicEndpoints(config.apiUrl || 'https://api.anthropic.com/v1');
    candidateUrls = [ep.modelsUrl];
    reqHeaders = {
      ...(apiKey ? { 'x-api-key': apiKey } : {}),
      'anthropic-version': '2023-06-01',
      ...extraHeaders,
    };
  } else if (protocol === 'gemini') {
    const ep = resolveGeminiEndpoints(config.apiUrl || '', config.model || '');
    candidateUrls = [ep.modelsUrl];
    reqHeaders = {
      ...(apiKey ? { 'x-goog-api-key': apiKey } : {}),
      ...extraHeaders,
    };
  } else if (protocol === 'custom') {
    const ep = resolveCustomEndpoints(config.apiUrl || '');
    candidateUrls = [ep.modelsUrl];
    reqHeaders = {
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...extraHeaders,
    };
  } else {
    const ep = resolveOpenAiEndpoints(config.apiUrl || '');
    candidateUrls = Array.from(new Set([ep.modelsUrl, ep.modelsFallbackUrl]));
    reqHeaders = {
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...extraHeaders,
    };
  }

  let lastWarning = '';
  let lastErrorCode: ApiErrorCode | undefined;

  for (const endpoint of candidateUrls) {
    try {
      const resp = await fetch(endpoint, {
        method: 'GET',
        headers: reqHeaders,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const rawText = await resp.text().catch(() => '');

      if (!resp.ok) {
        const classified = classifyUpstreamError(resp.status, rawText, [apiKey]);
        if (classified.code === 'invalid_key' || classified.code === 'permission_denied') {
          throw classified;
        }
        lastWarning = classified.message;
        lastErrorCode = classified.code;
        continue;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        lastWarning = '模型列表接口返回了非 JSON 数据，请手动输入模型名称。';
        lastErrorCode = 'format_incompatible';
        continue;
      }

      const rawList = Array.isArray((parsed as { data?: unknown[] })?.data)
        ? (parsed as { data: unknown[] }).data
        : Array.isArray((parsed as { models?: unknown[] })?.models)
        ? (parsed as { models: unknown[] }).models
        : Array.isArray(parsed)
        ? parsed
        : [];

      const seen = new Set<string>();
      const models: ProviderModelItem[] = [];
      for (const entry of rawList) {
        if (typeof entry === 'string') {
          const id = entry.replace(/^models\//i, '').trim();
          if (id && !seen.has(id)) {
            seen.add(id);
            models.push({ id });
          }
          continue;
        }
        if (entry && typeof entry === 'object') {
          const e = entry as { id?: string; name?: string; displayName?: string; owned_by?: string };
          const rawId = String(e.id || e.name || '').trim();
          const id = rawId.replace(/^models\//i, '');
          if (id && !seen.has(id)) {
            seen.add(id);
            models.push({
              id,
              label: e.displayName && e.displayName !== id ? `${id} (${e.displayName})` : id,
              ownedBy: e.owned_by,
            });
          }
        }
      }

      models.sort((a, b) => a.id.localeCompare(b.id));
      return {
        supported: true,
        protocol,
        models,
        endpointTried: endpoint,
      };
    } catch (err) {
      if (err instanceof ApiAdapterError && (err.code === 'invalid_key' || err.code === 'permission_denied')) {
        throw err;
      }
      const netErr = classifyNetworkError(err, [apiKey]);
      lastWarning = netErr.message;
      lastErrorCode = netErr.code;
    }
  }

  return {
    supported: false,
    protocol,
    models: [],
    endpointTried: candidateUrls[0] || '',
    warning: lastWarning || '此服务商未提供 /models 模型列表接口，请直接手动填写模型名称。',
    errorCode: lastErrorCode,
  };
}

export async function generateViaCustomAdapter(params: {
  config: CustomApiConfig;
  contents: unknown;
  systemInstruction?: string;
  responseMimeType?: string;
  responseSchema?: unknown;
  jsonSchemaHint?: string;
  timeoutMs?: number;
}): Promise<{ text: string; protocol: ResolvedApiProtocol }> {
  const apiKey = sanitizeApiKey(params.config.apiKey);
  const protocol = detectProtocol(params.config);
  const model = String(params.config.model || '').trim();
  const { headers: extraHeaders, body: extraBody } = parseCustomParams(params.config.customParams);
  const timeoutMs = params.timeoutMs ?? 45000;

  if (!model && protocol !== 'gemini') {
    throw new ApiAdapterError(
      'model_not_found',
      '请先填写模型名称（例如 deepseek-v4-pro / gpt-4o-mini / claude-3-5-sonnet）。',
      400
    );
  }

  if (protocol === 'gemini') {
    const chosenModel = model || 'gemini-3.1-flash-lite';
    const ep = resolveGeminiEndpoints(params.config.apiUrl || '', chosenModel);
    const contentsArr = Array.isArray(params.contents)
      ? params.contents
      : [{ role: 'user', parts: [{ text: String(params.contents || '') }] }];

    const genCfg: Record<string, unknown> = { ...extraBody };
    if (params.responseMimeType) genCfg.responseMimeType = params.responseMimeType;
    if (params.responseSchema) genCfg.responseSchema = params.responseSchema;

    const sendGemini = async (withJsonSchema: boolean) => {
      const cfgCopy = { ...genCfg };
      if (!withJsonSchema) {
        delete cfgCopy.responseMimeType;
        delete cfgCopy.responseSchema;
      }
      const sysText = [
        params.systemInstruction || '',
        !withJsonSchema && params.responseMimeType === 'application/json'
          ? `请只输出严格合法的 JSON。${params.jsonSchemaHint ? `格式要求：${params.jsonSchemaHint}` : ''}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .trim();

      const bodyPayload: Record<string, unknown> = {
        contents: contentsArr,
        ...(sysText ? { systemInstruction: { parts: [{ text: sysText }] } } : {}),
        ...(Object.keys(cfgCopy).length > 0 ? { generationConfig: cfgCopy } : {}),
      };

      const resp = await fetch(ep.chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-goog-api-key': apiKey } : {}),
          ...extraHeaders,
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const raw = await resp.text().catch(() => '');
      if (!resp.ok) {
        throw classifyUpstreamError(resp.status, raw, [apiKey]);
      }

      if (raw.trimStart().startsWith('data:')) {
        const sseText = parseSseTextToFullContent(raw);
        if (sseText) return { text: sseText, protocol };
      }

      try {
        const data = JSON.parse(raw);
        const text = extractOpenAiContent(data);
        if (!text) {
          throw new ApiAdapterError('format_incompatible', 'Gemini 接口未返回有效文本内容。', 502, raw);
        }
        return { text, protocol };
      } catch (err) {
        if (err instanceof ApiAdapterError) throw err;
        throw new ApiAdapterError('format_incompatible', 'Gemini 接口返回了非 JSON 响应。', 502, raw);
      }
    };

    try {
      return await sendGemini(true);
    } catch (err) {
      if (
        err instanceof ApiAdapterError &&
        err.code === 'invalid_params' &&
        (params.responseMimeType || params.responseSchema)
      ) {
        return await sendGemini(false);
      }
      if (err instanceof ApiAdapterError) throw err;
      throw classifyNetworkError(err, [apiKey]);
    }
  }

  if (protocol === 'anthropic') {
    const ep = resolveAnthropicEndpoints(params.config.apiUrl || 'https://api.anthropic.com/v1');
    const anthropicMessages = buildAnthropicMessages(params.contents);
    const sysText = [
      params.systemInstruction || '',
      params.responseMimeType === 'application/json'
        ? `请严格只输出合法 JSON，不要包含 Markdown 代码块或任何额外解释。${
            params.jsonSchemaHint ? `格式要求：${params.jsonSchemaHint}` : ''
          }`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .trim();

    const payload: Record<string, unknown> = {
      max_tokens: 2048,
      ...extraBody,
      model,
      messages: anthropicMessages,
      ...(sysText ? { system: sysText } : {}),
    };

    try {
      const resp = await fetch(ep.chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          ...extraHeaders,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const rawText = await resp.text().catch(() => '');
      if (!resp.ok) {
        throw classifyUpstreamError(resp.status, rawText, [apiKey]);
      }

      if (rawText.trim().startsWith('event:') || rawText.trim().startsWith('data:')) {
        const sseText = parseSseTextToFullContent(rawText);
        if (sseText) return { text: sseText, protocol };
      }

      let data: unknown;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new ApiAdapterError(
          'format_incompatible',
          'Anthropic 接口返回了非 JSON 格式响应，请确认接口地址是否支持 /v1/messages。',
          502,
          redactSecrets(rawText.slice(0, 120), [apiKey])
        );
      }
      const text = extractOpenAiContent(data);
      if (!text) {
        throw new ApiAdapterError('format_incompatible', 'Anthropic 接口未返回有效文本字段。', 502);
      }
      return { text, protocol };
    } catch (err) {
      if (err instanceof ApiAdapterError) throw err;
      throw classifyNetworkError(err, [apiKey]);
    }
  }

  // OpenAI Chat Completions or Custom Adapter
  const chatUrl =
    protocol === 'custom'
      ? resolveCustomEndpoints(params.config.apiUrl || '').chatUrl
      : resolveOpenAiEndpoints(params.config.apiUrl || '').chatUrl;

  const messages = buildOpenAiMessages(
    params.contents,
    params.systemInstruction,
    params.responseMimeType,
    params.jsonSchemaHint
  );

  const sendRequest = async (withJsonFormat: boolean): Promise<{ text: string }> => {
    const bodyPayload: Record<string, unknown> = {
      temperature: 0.85,
      ...extraBody,
      model,
      messages,
      stream: false,
    };
    if (withJsonFormat && !('response_format' in extraBody)) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const resp = await fetch(chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const rawText = await resp.text().catch(() => '');
    if (!resp.ok) {
      throw classifyUpstreamError(resp.status, rawText, [apiKey]);
    }

    const trimmed = rawText.trim();
    if (trimmed.startsWith('data:')) {
      const sseText = parseSseTextToFullContent(trimmed);
      if (sseText) return { text: sseText };
    }

    let data: unknown;
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new ApiAdapterError(
        'format_incompatible',
        `接口返回了非 JSON 格式内容（前 80 字：${redactSecrets(trimmed.slice(0, 80), [apiKey])}），请确认接口 URL 与协议类型。`,
        502
      );
    }

    const content = extractOpenAiContent(data);
    if (!content) {
      throw new ApiAdapterError('format_incompatible', '上游 API 响应缺少可识别的文本内容字段。', 502);
    }
    return { text: content };
  };

  try {
    const wantsJsonFormat = params.responseMimeType === 'application/json';
    try {
      const res = await sendRequest(wantsJsonFormat);
      return { text: res.text, protocol };
    } catch (err) {
      // Auto-retry without response_format if upstream rejected json_object mode (very common on relays/Claude/DeepSeek clones)
      if (
        wantsJsonFormat &&
        err instanceof ApiAdapterError &&
        (err.code === 'invalid_params' || err.code === 'format_incompatible')
      ) {
        const res = await sendRequest(false);
        return { text: res.text, protocol };
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof ApiAdapterError) throw err;
    throw classifyNetworkError(err, [apiKey]);
  }
}

export async function streamViaCustomAdapter(
  params: {
    config: CustomApiConfig;
    contents: unknown;
    systemInstruction?: string;
    timeoutMs?: number;
  },
  onDelta: (chunk: string) => void
): Promise<{ text: string; streamed: boolean; protocol: ResolvedApiProtocol; fallbackReason?: string }> {
  const apiKey = sanitizeApiKey(params.config.apiKey);
  const protocol = detectProtocol(params.config);
  const model = String(params.config.model || '').trim();
  const { headers: extraHeaders, body: extraBody } = parseCustomParams(params.config.customParams);
  const timeoutMs = params.timeoutMs ?? 45000;

  if (!model && protocol !== 'gemini') {
    throw new ApiAdapterError('model_not_found', '请先填写模型名称。', 400);
  }

  try {
    let endpoint = '';
    let reqHeaders: Record<string, string> = {};
    let reqBody: Record<string, unknown> = {};

    if (protocol === 'gemini') {
      const ep = resolveGeminiEndpoints(params.config.apiUrl || '', model || 'gemini-3.1-flash-lite');
      endpoint = ep.streamUrl;
      reqHeaders = {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        ...extraHeaders,
      };
      const contentsArr = Array.isArray(params.contents)
        ? params.contents
        : [{ role: 'user', parts: [{ text: String(params.contents || '') }] }];
      reqBody = {
        contents: contentsArr,
        ...(params.systemInstruction
          ? { systemInstruction: { parts: [{ text: params.systemInstruction }] } }
          : {}),
        ...(Object.keys(extraBody).length > 0 ? { generationConfig: extraBody } : {}),
      };
    } else if (protocol === 'anthropic') {
      const ep = resolveAnthropicEndpoints(params.config.apiUrl || 'https://api.anthropic.com/v1');
      endpoint = ep.chatUrl;
      reqHeaders = {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        ...extraHeaders,
      };
      reqBody = {
        max_tokens: 2048,
        ...extraBody,
        model,
        messages: buildAnthropicMessages(params.contents),
        ...(params.systemInstruction ? { system: params.systemInstruction } : {}),
        stream: true,
      };
    } else {
      endpoint =
        protocol === 'custom'
          ? resolveCustomEndpoints(params.config.apiUrl || '').chatUrl
          : resolveOpenAiEndpoints(params.config.apiUrl || '').chatUrl;
      reqHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      };
      reqBody = {
        temperature: 0.85,
        ...extraBody,
        model,
        messages: buildOpenAiMessages(params.contents, params.systemInstruction),
        stream: true,
      };
    }

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify(reqBody),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!resp.ok) {
      const errRaw = await resp.text().catch(() => '');
      const classified = classifyUpstreamError(resp.status, errRaw, [apiKey]);
      if (classified.code === 'invalid_params' || classified.code === 'format_incompatible') {
        const fallback = await generateViaCustomAdapter({
          config: params.config,
          contents: params.contents,
          systemInstruction: params.systemInstruction,
          timeoutMs,
        });
        if (fallback.text) onDelta(fallback.text);
        return {
          text: fallback.text,
          streamed: false,
          protocol,
          fallbackReason: '服务商不支持 Streaming 串流，已自动降级为普通请求',
        };
      }
      throw classified;
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.body || contentType.includes('application/json')) {
      const rawJson = await resp.text().catch(() => '');
      try {
        const parsed = JSON.parse(rawJson);
        const text = extractOpenAiContent(parsed);
        if (text) {
          onDelta(text);
          return {
            text,
            streamed: false,
            protocol,
            fallbackReason: '服务商直接返回了完整 JSON（未开启 SSE 串流），已自动兼容解析',
          };
        }
      } catch {
        // fall through
      }
    }

    const reader = resp.body!.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':') || trimmed.startsWith('event:')) continue;
        const payload = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as Record<string, unknown>;
          let deltaText = '';
          const choices = parsed.choices as Array<{ delta?: { content?: string }; text?: string; message?: { content?: string } }> | undefined;
          if (Array.isArray(choices) && choices[0]) {
            deltaText =
              choices[0].delta?.content ||
              choices[0].text ||
              choices[0].message?.content ||
              '';
          } else {
            const delta = parsed.delta as { type?: string; text?: string } | undefined;
            if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
              deltaText = delta.text;
            } else {
              const cands = parsed.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
              if (Array.isArray(cands) && cands[0]?.content?.parts) {
                deltaText = cands[0].content.parts.map((p) => p.text || '').join('');
              }
            }
          }
          if (deltaText) {
            fullText += deltaText;
            onDelta(deltaText);
          }
        } catch {
          // ignore non-json line
        }
      }
    }

    if (!fullText.trim()) {
      const fallback = await generateViaCustomAdapter({
        config: params.config,
        contents: params.contents,
        systemInstruction: params.systemInstruction,
        timeoutMs,
      });
      if (fallback.text) onDelta(fallback.text);
      return {
        text: fallback.text,
        streamed: false,
        protocol,
        fallbackReason: 'Streaming 未产生文本分片，已自动回退普通请求',
      };
    }

    return { text: fullText.trim(), streamed: true, protocol };
  } catch (err) {
    if (err instanceof ApiAdapterError) throw err;
    throw classifyNetworkError(err, [apiKey]);
  }
}

export async function testProviderConnection(config: CustomApiConfig): Promise<ConnectionTestResult> {
  const checks: ConnectionCheckStep[] = [];
  let protocol: ResolvedApiProtocol = 'openai';
  let discoveredModels: ProviderModelItem[] = [];
  let modelsSupported = false;
  const modelInput = String(config.model || '').trim();

  // Step 1: Validate URL & Params & Key syntax
  try {
    protocol = detectProtocol(config);
    sanitizeApiKey(config.apiKey);
    if (protocol !== 'gemini' || config.apiUrl?.trim()) {
      normalizeBaseUrl(config.apiUrl || 'https://generativelanguage.googleapis.com');
    }
    parseCustomParams(config.customParams);
    checks.push({
      key: 'url',
      label: '接口格式与参数解析',
      status: 'pass',
      detail: `已识别协议：${protocol.toUpperCase()}`,
    });
  } catch (err) {
    const adapterErr = classifyNetworkError(err, [config.apiKey || '']);
    checks.push({
      key: 'url',
      label: '接口格式与参数解析',
      status: 'fail',
      detail: adapterErr.message,
    });
    return {
      ok: false,
      configured: false,
      mode: 'custom',
      protocol,
      model: modelInput,
      statusCode: adapterErr.code,
      message: adapterErr.message,
      discoveredModels: [],
      modelsSupported: false,
      compatibility: { chat: false, streaming: false, modelsApi: false },
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  // Step 2: Check Auth & Model discovery via GET /models
  const tModelsStart = Date.now();
  try {
    const mRes = await fetchProviderModels(config, 6000);
    const ms = Date.now() - tModelsStart;
    discoveredModels = mRes.models;
    modelsSupported = mRes.supported;

    if (mRes.supported) {
      checks.push({
        key: 'auth',
        label: 'API Key 鉴权与网络连通',
        status: 'pass',
        detail: `鉴权通过（${ms}ms）`,
        latencyMs: ms,
      });
      const matched = modelInput
        ? mRes.models.some((m) => m.id === modelInput)
        : false;
      checks.push({
        key: 'models',
        label: '模型列表接口 (GET /models)',
        status: 'pass',
        detail:
          mRes.models.length > 0
            ? modelInput
              ? matched
                ? `已获取 ${mRes.models.length} 个模型，目标模型「${modelInput}」在列表中`
                : `已获取 ${mRes.models.length} 个模型（「${modelInput}」未出现在列表中，将继续实测对话接口）`
              : `已获取 ${mRes.models.length} 个可用模型`
            : '接口连通成功，但未返回模型条目',
      });
    } else {
      checks.push({
        key: 'auth',
        label: '网络与模型列表探测',
        status: 'warn',
        detail: mRes.warning || '模型列表接口不可用，改用对话接口验证鉴权',
        latencyMs: ms,
      });
      checks.push({
        key: 'models',
        label: '模型列表接口 (GET /models)',
        status: 'warn',
        detail: '服务商未提供标准 /models 接口（不影响手动填写模型对话）',
      });
    }
  } catch (err) {
    const adapterErr = classifyNetworkError(err, [config.apiKey || '']);
    checks.push({
      key: 'auth',
      label: 'API Key 鉴权校验',
      status: 'fail',
      detail: adapterErr.message,
      latencyMs: Date.now() - tModelsStart,
    });
    return {
      ok: false,
      configured: false,
      mode: 'custom',
      protocol,
      model: modelInput,
      statusCode: adapterErr.code,
      message: adapterErr.message,
      discoveredModels: [],
      modelsSupported: false,
      compatibility: { chat: false, streaming: false, modelsApi: false },
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  const effectiveModel = modelInput || discoveredModels[0]?.id || '';
  if (!effectiveModel) {
    return {
      ok: false,
      configured: false,
      mode: 'custom',
      protocol,
      model: '',
      statusCode: 'model_not_found',
      message: '已成功获取模型列表或连上接口，请先填写或选择一个模型名称后再测试对话。',
      discoveredModels,
      modelsSupported,
      compatibility: { chat: false, streaming: false, modelsApi: modelsSupported },
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  // Step 3: Real Chat Completion test
  const tChatStart = Date.now();
  let probeReply = '';
  try {
    const chatRes = await generateViaCustomAdapter({
      config: { ...config, model: effectiveModel },
      contents: 'Reply with OK',
      systemInstruction: 'Connectivity test. Reply with OK.',
      timeoutMs: 9500,
    });
    probeReply = chatRes.text.slice(0, 60);
    checks.push({
      key: 'chat',
      label: '对话生成接口 (Chat Completions)',
      status: 'pass',
      detail: `模型 ${effectiveModel} 响应正常（${Date.now() - tChatStart}ms）`,
      latencyMs: Date.now() - tChatStart,
    });
  } catch (err) {
    const adapterErr = classifyNetworkError(err, [config.apiKey || '']);
    checks.push({
      key: 'chat',
      label: '对话生成接口 (Chat Completions)',
      status: 'fail',
      detail: adapterErr.message,
      latencyMs: Date.now() - tChatStart,
    });
    return {
      ok: false,
      configured: false,
      mode: 'custom',
      protocol,
      model: effectiveModel,
      statusCode: adapterErr.code,
      message: adapterErr.message,
      discoveredModels,
      modelsSupported,
      compatibility: { chat: false, streaming: false, modelsApi: modelsSupported },
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  // Step 4: Real Streaming test
  const tStreamStart = Date.now();
  let streamOk = false;
  try {
    let chunks = 0;
    const streamRes = await streamViaCustomAdapter(
      {
        config: { ...config, model: effectiveModel },
        contents: 'Say OK',
        systemInstruction: 'Streaming test. Reply with OK.',
        timeoutMs: 6500,
      },
      () => {
        chunks += 1;
      }
    );
    streamOk = streamRes.streamed && chunks > 0;
    checks.push({
      key: 'streaming',
      label: 'Streaming 串流输出',
      status: streamOk ? 'pass' : 'warn',
      detail: streamOk
        ? `SSE 串流正常（收到 ${chunks} 个分片，${Date.now() - tStreamStart}ms）`
        : streamRes.fallbackReason || '未返回标准 SSE 串流，已验证非串流自动降级可用',
      latencyMs: Date.now() - tStreamStart,
    });
  } catch (err) {
    const sErr = classifyNetworkError(err, [config.apiKey || '']);
    checks.push({
      key: 'streaming',
      label: 'Streaming 串流输出',
      status: 'warn',
      detail: `串流探测未通过（将自动降级为普通请求）：${sErr.message}`,
      latencyMs: Date.now() - tStreamStart,
    });
  }

  return {
    ok: true,
    configured: true,
    mode: 'custom',
    protocol,
    model: effectiveModel,
    statusCode: 'connected',
    message: streamOk
      ? `连接成功（${protocol.toUpperCase()}）· 模型 ${effectiveModel} 支持对话与 Streaming 串流`
      : `连接成功（${protocol.toUpperCase()}）· 模型 ${effectiveModel} 对话可用（串流将自动降级兼容）`,
    probeReply,
    discoveredModels,
    modelsSupported,
    compatibility: {
      chat: true,
      streaming: streamOk,
      modelsApi: modelsSupported,
    },
    checks,
    timestamp: new Date().toISOString(),
  };
}
