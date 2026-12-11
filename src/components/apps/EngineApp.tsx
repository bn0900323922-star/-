import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  Download,
  FileCode2,
  Upload,
  RotateCcw,
  Check,
  Link2,
  RefreshCw,
} from 'lucide-react';
import {
  ApiProtocol,
  AppState,
  CharacterCard,
  ChatMessage,
  EngineConfig,
  MemoryItem,
  RpStyle,
  ThinkingPreset,
  UserPersona,
  WeChatBridgeConfig,
  WorldbookEntry,
} from '../../types';
import { buildRoleplayPrompt } from '../../utils/promptBuilder';
import { readJsonSafe, toCustomApiPayload } from '../../utils/apiClient';
import { generateSingleFileHtml } from '../../utils/singleFileExporter';
import { saveProtectedProxyConfig } from '../../utils/storage';
import { AppHeader } from '../AppHeader';

interface DiagnosticCheckItem {
  key: 'url' | 'auth' | 'models' | 'chat' | 'streaming';
  label: string;
  status: 'pass' | 'fail' | 'warn';
  detail: string;
  latencyMs?: number;
}

interface HealthTestResult {
  ok: boolean;
  configured: boolean;
  mode: 'builtin' | 'custom';
  protocol?: string;
  model?: string;
  statusCode?: string;
  message: string;
  probeReply?: string;
  discoveredModels?: Array<{ id: string; label?: string }>;
  modelsSupported?: boolean;
  compatibility?: {
    chat: boolean;
    streaming: boolean;
    modelsApi: boolean;
  };
  checks?: DiagnosticCheckItem[];
}

const PROTOCOL_OPTIONS: Array<{ value: ApiProtocol; label: string; hint: string }> = [
  {
    value: 'auto',
    label: '自动识别协议（推荐）',
    hint: '按 Base URL 与模型特征自动匹配 OpenAI / Claude / Gemini 协议',
  },
  {
    value: 'openai',
    label: 'OpenAI Chat Completions',
    hint: '兼容 OpenAI、DeepSeek、Groq、OpenRouter、Qwen、Kimi、GLM、xAI、Ollama 等',
  },
  {
    value: 'anthropic',
    label: 'Anthropic Messages (Claude)',
    hint: '使用 x-api-key + anthropic-version 协议请求 /v1/messages',
  },
  {
    value: 'gemini',
    label: 'Google Gemini 原生 API',
    hint: '使用 generateContent 原生多模态格式（支持图片与音频直传）',
  },
  {
    value: 'custom',
    label: '自定义通用接口',
    hint: '保留完整自定义路径与 JSON 字段覆盖，兼容非标网关服务',
  },
];

const STATUS_BADGE_MAP: Record<string, string> = {
  connected: '连接成功',
  invalid_key: 'API Key 无效',
  model_not_found: '模型不存在',
  permission_denied: '权限不足 / 额度不够',
  rate_limited: '请求限流 (429)',
  format_incompatible: 'API 格式不兼容',
  invalid_params: '请求参数错误',
  network_error: '网络连接错误',
  server_error: '服务端异常',
};

interface EngineAppProps {
  timeText: string;
  state: AppState;
  engine: EngineConfig;
  activeCharacter: CharacterCard;
  userPersona: UserPersona;
  worldbook: WorldbookEntry[];
  memories: MemoryItem[];
  messages: ChatMessage[];
  onBack: () => void;
  onSaveEngine: (engine: EngineConfig) => void;
  wechatBridge?: WeChatBridgeConfig;
  onUpdateWechatBridge?: (next: WeChatBridgeConfig) => void;
  onImportState: (next: AppState) => void;
  onResetState: () => void;
}

export const EngineApp: React.FC<EngineAppProps> = ({
  timeText,
  state,
  engine,
  activeCharacter,
  userPersona,
  worldbook,
  memories,
  messages,
  onBack,
  onSaveEngine,
  wechatBridge,
  onUpdateWechatBridge,
  onImportState,
  onResetState,
}) => {
  const [activeTab, setActiveTab] = useState<'engine' | 'backup'>('engine');
  const [showInspector, setShowInspector] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [healthState, setHealthState] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');
  const [healthMessage, setHealthMessage] = useState('');
  const [healthResult, setHealthResult] = useState<HealthTestResult | null>(null);
  const [modelsFetching, setModelsFetching] = useState(false);
  const [modelsNotice, setModelsNotice] = useState<{
    tone: 'ok' | 'warn' | 'error';
    text: string;
  } | null>(null);
  const [backupNotice, setBackupNotice] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [bridgeDraft, setBridgeDraft] = useState<WeChatBridgeConfig>(() => ({
    enabled: Boolean(wechatBridge?.enabled),
    webhookUrl: wechatBridge?.webhookUrl || '',
    inboundSecret: wechatBridge?.inboundSecret || '',
    contactRemark: wechatBridge?.contactRemark || '',
    autoForward: wechatBridge?.autoForward ?? true,
  }));
  const [bridgeNotice, setBridgeNotice] = useState('');

  const apiMode = engine.apiMode === 'custom' ? 'custom' : 'builtin';
  const currentProtocol: ApiProtocol = engine.apiProtocol || 'auto';
  const availableModels = useMemo(() => {
    const list = Array.isArray(engine.customModelsCache) ? engine.customModelsCache : [];
    const cur = (engine.customModel || '').trim();
    if (cur && !list.includes(cur)) {
      return [cur, ...list];
    }
    return list;
  }, [engine.customModelsCache, engine.customModel]);

  const assembled = useMemo(
    () =>
      buildRoleplayPrompt(
        activeCharacter,
        userPersona,
        worldbook,
        memories,
        messages,
        engine
      ),
    [activeCharacter, userPersona, worldbook, memories, messages, engine]
  );

  const triggerBackupNotice = (msg: string) => {
    setBackupNotice(msg);
    window.setTimeout(() => setBackupNotice(''), 2600);
  };

  const updateEngineSafe = (next: EngineConfig) => {
    saveProtectedProxyConfig(next);
    onSaveEngine(next);
  };

  const handleFetchModels = async () => {
    if (apiMode !== 'custom') return;
    setModelsFetching(true);
    setModelsNotice(null);
    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customConfig: toCustomApiPayload(engine),
        }),
      });
      const parsed = await readJsonSafe<{
        ok?: boolean;
        supported?: boolean;
        protocol?: string;
        models?: Array<{ id: string; label?: string }>;
        warning?: string;
        error?: string;
      }>(res);

      if (!parsed.ok) {
        throw new Error(parsed.data?.error || parsed.parseError || '获取模型列表失败');
      }

      const list = Array.isArray(parsed.data.models)
        ? parsed.data.models.map((m) => String(m.id || '').trim()).filter(Boolean)
        : [];

      if (list.length > 0) {
        const nextModel = (engine.customModel || '').trim() || list[0];
        updateEngineSafe({
          ...engine,
          customModel: nextModel,
          customModelsCache: list,
        });
        setModelsNotice({
          tone: 'ok',
          text: `已自动获取 ${list.length} 个可用模型（可下拉选择，也可手动改写任意模型名）`,
        });
      } else if (parsed.data.supported === false) {
        setModelsNotice({
          tone: 'warn',
          text:
            parsed.data.warning ||
            '该服务商未提供标准 /models 列表接口，不影响直接使用上方输入框手动填写模型名称。',
        });
      } else {
        setModelsNotice({
          tone: 'warn',
          text: '接口连通成功，但未返回模型列表，请直接手动输入模型名称。',
        });
      }
    } catch (err) {
      setModelsNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : '无法拉取模型列表（仍可手动填写模型测试连通）',
      });
    } finally {
      setModelsFetching(false);
    }
  };

  const handleTestConnection = async () => {
    setHealthState('checking');
    setHealthMessage('');
    setHealthResult(null);
    try {
      const res = await fetch('/api/health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customConfig: toCustomApiPayload(engine),
        }),
      });
      const parsed = await readJsonSafe<HealthTestResult & { error?: string }>(res);
      const data = parsed.data;
      if (!data || typeof data !== 'object' || (!data.message && !data.error && parsed.parseError)) {
        throw new Error(parsed.parseError || '接口返回异常，无法解析检测结果');
      }

      const discoveredIds = Array.isArray(data.discoveredModels)
        ? data.discoveredModels.map((m) => String(m.id || '').trim()).filter(Boolean)
        : [];
      if (apiMode === 'custom' && discoveredIds.length > 0) {
        updateEngineSafe({
          ...engine,
          customModelsCache: discoveredIds,
          customModel: (engine.customModel || '').trim() || discoveredIds[0],
        });
      }

      const isOk = Boolean(parsed.ok && (data.ok ?? data.configured));
      setHealthResult({
        ok: isOk,
        configured: Boolean(data.configured),
        mode: data.mode || apiMode,
        protocol: data.protocol,
        model: data.model,
        statusCode: data.statusCode,
        message: data.message || data.error || (isOk ? '连接成功' : '连接检测未通过'),
        probeReply: data.probeReply,
        discoveredModels: data.discoveredModels,
        modelsSupported: data.modelsSupported,
        compatibility: data.compatibility,
        checks: Array.isArray(data.checks) ? data.checks : undefined,
      });
      setHealthState(isOk ? 'ok' : 'error');
      setHealthMessage(
        data.message ||
          data.error ||
          (isOk ? `已连通 · 模型 ${data.model || ''}` : '连接检测未通过，请查看详情')
      );
    } catch (err) {
      setHealthState('error');
      setHealthMessage(err instanceof Error ? err.message : '无法连接到接口服务');
    }
  };

  const handleDownloadSingleHtml = () => {
    const html = generateSingleFileHtml(state);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'xiaoshouji-offline.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerBackupNotice('已打包生成单文件 xiaoshouji-offline.html');
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiaoshouji-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerBackupNotice('已导出 JSON 完整存档');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as AppState;
        if (!Array.isArray(parsed.characters) || parsed.characters.length === 0) {
          throw new Error('存档格式不正确');
        }
        onImportState(parsed);
        triggerBackupNotice('存档导入成功，所有角色与记忆已恢复');
      } catch {
        triggerBackupNotice('导入失败：请确认选择的是正确的 JSON 备份文件');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#F7F8FA] text-zinc-900 overflow-hidden">
      <AppHeader timeText={timeText} title="设定" onBack={onBack} />

      <div className="px-4 pt-2.5 pb-2 bg-white border-b border-zinc-200 shrink-0">
        <div className="grid grid-cols-2 gap-1.5 bg-zinc-100 border border-zinc-200 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('engine')}
            className={`h-8 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'engine'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            核心设定
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`h-8 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'backup'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            导出与备份
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 phone-scroll pb-6 bg-[#F7F8FA]">
        {activeTab === 'engine' ? (
          <>
            {/* Connection & API Switcher */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-zinc-900">API 设定模式</p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    通用兼容 OpenAI / Claude / Gemini / DeepSeek / 本地 Ollama 与自定义网关
                  </p>
                </div>
                <button
                  type="button"
                  disabled={healthState === 'checking'}
                  onClick={handleTestConnection}
                  className="h-8 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-extrabold shrink-0 transition-colors"
                >
                  {healthState === 'checking' ? '实测中…' : '测试连通'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHealthState('idle');
                    setHealthMessage('');
                    setHealthResult(null);
                    updateEngineSafe({ ...engine, apiMode: 'builtin' });
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                    apiMode === 'builtin'
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-zinc-100 text-zinc-500 border-zinc-200 hover:bg-zinc-200'
                  }`}
                >
                  系统自带
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHealthState('idle');
                    setHealthMessage('');
                    setHealthResult(null);
                    updateEngineSafe({ ...engine, apiMode: 'custom' });
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                    apiMode === 'custom'
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-zinc-100 text-zinc-500 border-zinc-200 hover:bg-zinc-200'
                  }`}
                >
                  自定义 API
                </button>
              </div>

              {apiMode === 'custom' ? (
                <div className="space-y-3 pt-2 border-t border-zinc-200">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                      API 协议类型
                    </label>
                    <select
                      value={currentProtocol}
                      onChange={(e) =>
                        updateEngineSafe({
                          ...engine,
                          apiProtocol: e.target.value as ApiProtocol,
                        })
                      }
                      className="w-full px-3 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 font-semibold focus:outline-none"
                    >
                      {PROTOCOL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      {PROTOCOL_OPTIONS.find((o) => o.value === currentProtocol)?.hint}
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                      API Base URL（自由填写任意平台或自建接口地址）
                    </label>
                    <input
                      type="text"
                      value={engine.customApiUrl ?? ''}
                      onChange={(e) =>
                        updateEngineSafe({ ...engine, customApiUrl: e.target.value })
                      }
                      placeholder="https://ai.hzfzlz.com/v1（留空则仅 Gemini 原生模式直连官方）"
                      className="w-full px-3 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                      API Key（仅在服务端代理中携带，本地接口如 Ollama 可留空）
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={engine.customApiKey ?? ''}
                        onChange={(e) =>
                          updateEngineSafe({ ...engine, customApiKey: e.target.value })
                        }
                        placeholder="sk-... / AIza... / 任意服务商密钥"
                        className="w-full pl-3 pr-9 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        aria-label={showApiKey ? '隐藏密钥' : '显示密钥'}
                        className="absolute right-2.5 text-zinc-400 hover:text-zinc-700"
                      >
                        {showApiKey ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-bold text-zinc-500">
                        模型名称（Model · 支持任意模型名，无前缀限制）
                      </label>
                      <button
                        type="button"
                        disabled={modelsFetching}
                        onClick={handleFetchModels}
                        className="h-6 px-2 rounded-lg bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-[11px] font-bold text-zinc-700 flex items-center gap-1 disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${modelsFetching ? 'animate-spin' : ''}`}
                        />
                        <span>{modelsFetching ? '拉取中…' : '获取模型列表'}</span>
                      </button>
                    </div>

                    <input
                      type="text"
                      value={engine.customModel ?? ''}
                      onChange={(e) =>
                        updateEngineSafe({ ...engine, customModel: e.target.value })
                      }
                      placeholder="例如 deepseek-v4-pro / deepseek-v4.1-flash / claude / gemini / qwen 等"
                      className="w-full px-3 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />

                    {availableModels.length > 0 && (
                      <div className="space-y-1.5 pt-0.5">
                        <select
                          value={
                            availableModels.includes((engine.customModel || '').trim())
                              ? (engine.customModel || '').trim()
                              : ''
                          }
                          onChange={(e) => {
                            if (e.target.value) {
                              updateEngineSafe({ ...engine, customModel: e.target.value });
                            }
                          }}
                          className="w-full px-2.5 py-1.5 text-[11px] bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-700 focus:outline-none"
                        >
                          <option value="">快速从已识别模型中选择（共 {availableModels.length} 个）</option>
                          {availableModels.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {modelsNotice && (
                      <p
                        className={`text-[11px] rounded-lg px-2.5 py-1.5 border ${
                          modelsNotice.tone === 'ok'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : modelsNotice.tone === 'warn'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {modelsNotice.text}
                      </p>
                    )}
                  </div>

                  <p className="text-[11px] text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    已开启独立持久化保护：刷新、切页或重置存档均不会清除您填入的 API 地址、模型与密钥。
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  当前使用系统默认内置推理通道，开箱即用，支持语音转写与实时画面识别。
                </p>
              )}

              {(healthMessage || healthResult) && (
                <div
                  className={`text-xs px-3 py-2.5 rounded-xl border space-y-2 ${
                    healthState === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5">
                      {healthState === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      )}
                      <span className="font-semibold leading-snug">{healthMessage}</span>
                    </div>
                    {healthResult?.statusCode && (
                      <span
                        className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          healthResult.statusCode === 'connected'
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            : 'bg-white text-amber-800 border-amber-300'
                        }`}
                      >
                        {STATUS_BADGE_MAP[healthResult.statusCode] || healthResult.statusCode}
                      </span>
                    )}
                  </div>

                  {healthResult?.compatibility && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          healthResult.compatibility.chat
                            ? 'bg-white text-emerald-700 border-emerald-200'
                            : 'bg-white text-zinc-500 border-zinc-200'
                        }`}
                      >
                        对话生成：{healthResult.compatibility.chat ? '支持' : '未通过'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          healthResult.compatibility.streaming
                            ? 'bg-white text-emerald-700 border-emerald-200'
                            : 'bg-white text-amber-700 border-amber-200'
                        }`}
                      >
                        Streaming 串流：{healthResult.compatibility.streaming ? '支持' : '自动降级兼容'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          healthResult.compatibility.modelsApi
                            ? 'bg-white text-emerald-700 border-emerald-200'
                            : 'bg-white text-zinc-500 border-zinc-200'
                        }`}
                      >
                        模型列表：{healthResult.compatibility.modelsApi ? '支持' : '手动填写'}
                      </span>
                    </div>
                  )}

                  {Array.isArray(healthResult?.checks) && healthResult.checks.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-black/10">
                      {healthResult.checks.map((c) => (
                        <div key={c.key} className="flex items-start gap-1.5 text-[11px] leading-snug">
                          {c.status === 'pass' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                          ) : c.status === 'warn' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                          )}
                          <div>
                            <span className="font-bold">{c.label}：</span>
                            <span>{c.detail}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Link QQ Bridge Card ("链接QQ") */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0">
                    <Link2 className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-zinc-900">链接QQ</p>
                    <p className="text-[11px] text-zinc-500">
                      配置 QQ 机器人 / Webhook 后可双向同步聊天消息
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    bridgeDraft.enabled
                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                      : 'bg-zinc-100 text-zinc-500'
                  }`}
                >
                  {bridgeDraft.enabled ? '已连接' : '未开启'}
                </span>
              </div>

              <label className="flex items-center justify-between rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs font-bold cursor-pointer">
                <span>启用链接QQ同步</span>
                <input
                  type="checkbox"
                  checked={bridgeDraft.enabled}
                  onChange={(e) => {
                    const next = { ...bridgeDraft, enabled: e.target.checked };
                    setBridgeDraft(next);
                    onUpdateWechatBridge?.(next);
                  }}
                  className="accent-sky-600 w-4 h-4"
                />
              </label>

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                    QQ 机器人 / Webhook 推送地址
                  </label>
                  <input
                    type="text"
                    value={bridgeDraft.webhookUrl}
                    onChange={(e) => setBridgeDraft((p) => ({ ...p, webhookUrl: e.target.value }))}
                    placeholder="https://your-qq-bot/webhook"
                    className="w-full px-3 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                      目标 QQ 号 / 备注
                    </label>
                    <input
                      type="text"
                      value={bridgeDraft.contactRemark}
                      onChange={(e) =>
                        setBridgeDraft((p) => ({ ...p, contactRemark: e.target.value }))
                      }
                      placeholder="例如 123456789"
                      className="w-full px-2.5 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                      密钥 (可选)
                    </label>
                    <input
                      type="password"
                      value={bridgeDraft.inboundSecret}
                      onChange={(e) =>
                        setBridgeDraft((p) => ({ ...p, inboundSecret: e.target.value }))
                      }
                      placeholder="Token"
                      className="w-full px-2.5 py-2 text-xs bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {bridgeNotice && (
                <div className="px-3 py-1.5 rounded-xl bg-zinc-100 text-[11px] font-semibold text-zinc-700">
                  {bridgeNotice}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (!bridgeDraft.webhookUrl.trim()) {
                      setBridgeNotice('请先填写 QQ Webhook 地址');
                      return;
                    }
                    setBridgeNotice('发送测试消息中…');
                    try {
                      const r = await fetch('/api/wechat-bridge/send', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          webhookUrl: bridgeDraft.webhookUrl.trim(),
                          secret: bridgeDraft.inboundSecret.trim(),
                          wxid: bridgeDraft.contactRemark.trim(),
                          sender: activeCharacter.remark || activeCharacter.name,
                          message: `[${activeCharacter.remark || activeCharacter.name}] 链接QQ连接测试成功`,
                        }),
                      });
                      const parsed = await readJsonSafe<{ error?: string }>(r);
                      setBridgeNotice(
                        parsed.ok ? '测试推送成功' : parsed.data?.error || parsed.parseError || '推送失败'
                      );
                    } catch {
                      setBridgeNotice('无法连接网关地址');
                    }
                  }}
                  className="h-9 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold"
                >
                  测试连接
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateWechatBridge?.(bridgeDraft);
                    setBridgeNotice('已保存链接QQ配置');
                    window.setTimeout(() => setBridgeNotice(''), 2400);
                  }}
                  className="h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold"
                >
                  保存配置
                </button>
              </div>
            </div>

            {/* Context & RP Assembly Controls */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-500 mb-1.5">
                  思考深度（入戏细腻度）
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['LOW', 'MEDIUM', 'HIGH'] as ThinkingPreset[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => updateEngineSafe({ ...engine, thinkingLevel: lvl })}
                      className={`py-2 text-xs font-bold rounded-xl border transition-colors ${
                        engine.thinkingLevel === lvl
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-zinc-100 text-zinc-500 border-zinc-200 hover:bg-zinc-200'
                      }`}
                    >
                      {lvl === 'LOW' ? '快速响应' : lvl === 'MEDIUM' ? '均衡入戏' : '深度推演'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-500 mb-1.5">
                  语C 回复风格
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'wechat_casual', label: '纯对话无动作' },
                      { id: 'hybrid_action', label: '极简神态' },
                      { id: 'literary_rp', label: '文字RP描写' },
                    ] as Array<{ id: RpStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateEngineSafe({ ...engine, rpStyle: opt.id })}
                      className={`py-2 px-1 text-xs font-bold rounded-xl border transition-colors ${
                        engine.rpStyle === opt.id
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-zinc-100 text-zinc-500 border-zinc-200 hover:bg-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>


              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-zinc-500 mb-1">
                    携带历史消息条数
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={80}
                    value={engine.historyLimit}
                    onChange={(e) =>
                      updateEngineSafe({ ...engine, historyLimit: Number(e.target.value) || 20 })
                    }
                    className="w-full px-3 py-2 text-sm bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 tabular-nums focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-500 mb-1">
                    世界书扫描深度
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={engine.worldbookScanDepth}
                    onChange={(e) =>
                      updateEngineSafe({ ...engine, worldbookScanDepth: Number(e.target.value) || 6 })
                    }
                    className="w-full px-3 py-2 text-sm bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-500 mb-1">
                  附加全局指令（Prompt 末尾微调）
                </label>
                <textarea
                  rows={2}
                  value={engine.customSystemTail}
                  onChange={(e) => updateEngineSafe({ ...engine, customSystemTail: e.target.value })}
                  placeholder="可选：补充当前氛围或语言习惯要求…"
                  className="w-full px-3 py-2 text-sm bg-zinc-100 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Live Context Prompt Inspector */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-extrabold text-zinc-900">上下文装配预览</p>
                  <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                    命中世界书 {assembled.triggeredEntries.length} 条 · 激活记忆{' '}
                    {assembled.activeMemories.length} 条 · 约 {assembled.estimatedChars} 字
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInspector(!showInspector)}
                  className="h-9 px-3 rounded-xl border border-zinc-300 text-xs font-bold text-zinc-700 hover:bg-zinc-100 flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showInspector ? '收起' : '查看全文'}</span>
                </button>
              </div>

              {showInspector && (
                <pre className="mt-2 p-3 bg-zinc-100 border border-zinc-200 text-zinc-700 text-[11px] leading-relaxed rounded-xl overflow-x-auto whitespace-pre-wrap font-mono max-h-72 overflow-y-auto">
                  {assembled.systemInstruction}
                </pre>
              )}
            </div>
          </>
        ) : (
          <>
            {backupNotice && (
              <div className="text-xs font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{backupNotice}</span>
              </div>
            )}

            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-zinc-100 text-zinc-900 border border-zinc-200 flex items-center justify-center shrink-0">
                  <FileCode2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-zinc-900">
                    导出单文件小手机（.html）
                  </h2>
                  <p className="text-xs text-zinc-500 leading-relaxed mt-1">
                    把当前所有角色人设卡、世界书、长期记忆、聊天记录、壁纸和界面打包成单个 HTML 文件，存进手机本地即可离线打开。
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadSingleHtml}
                className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>下载单文件小手机 (.html)</span>
              </button>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-extrabold text-zinc-900">本地数据存档</h2>
              <p className="text-xs text-zinc-500 leading-relaxed">
                所有对话、事件、记忆都会持久保留在本机浏览器和 IndexedDB 中，刷新或关闭网页均不会丢失。建议更换设备前导出 JSON 备份。
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="h-10 rounded-xl border border-zinc-200 bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-zinc-800 flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出 JSON</span>
                </button>

                <label className="h-10 rounded-xl border border-zinc-200 bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-zinc-800 flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>导入存档</span>
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleImportJson}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2.5">
              <h2 className="text-sm font-extrabold text-zinc-900">恢复初始数据</h2>
              {confirmReset ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="flex-1 h-10 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-500"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetState();
                      setConfirmReset(false);
                      triggerBackupNotice('已恢复初始角色与预设数据');
                    }}
                    className="flex-1 h-10 rounded-xl bg-rose-600 text-white text-xs font-bold"
                  >
                    确认清空并重置
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full h-10 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-950/40 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>重置所有本地数据</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
