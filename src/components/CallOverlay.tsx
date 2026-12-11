import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Video,
  VideoOff,
  Phone,
  AlertCircle,
  User,
  RefreshCw,
  Volume2,
  VolumeX,
  SwitchCamera,
} from 'lucide-react';
import {
  CharacterCard,
  ChatMessage,
  CompanionOutfit,
  EngineConfig,
  MemoryItem,
  PhoneAppId,
  UserPersona,
  WeatherSnapshot,
  WorldbookEntry,
} from '../types';
import { OUTFIT_CONFIG } from './apps/LoadLive2DStage';
import {
  buildRoleplayPrompt,
  cleanStrictSpokenText,
  normalizeLiteralEscapes,
  splitJaPauseSegments,
  splitSpokenPauseSegments,
} from '../utils/promptBuilder';
import { readJsonSafe, toCustomApiPayload } from '../utils/apiClient';
import {
  playLoadJapaneseVoice,
  prefetchLoadJapaneseVoice,
  stopLoadVoice,
  unlockVoicePlayback,
} from '../utils/tts';
import { playTypewriterTick } from '../utils/sound';
import { AvatarImg } from './AvatarImg';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface CallTurn {
  id: string;
  sender: 'character' | 'user';
  text: string;
  jaText?: string;
}

interface CallOverlayProps {
  initialMode: 'video' | 'audio';
  isIncomingFromChar?: boolean;
  initialOpeningLine?: string;
  callTriggerReason?: 'normal' | 'blocked_confrontation';
  giftCoaxMode?: boolean;
  giftName?: string;
  activeCharacter: CharacterCard;
  userPersona: UserPersona;
  worldbook: WorldbookEntry[];
  memories: MemoryItem[];
  engine: EngineConfig;
  outfit: CompanionOutfit;
  messages: ChatMessage[];
  weatherSnapshot?: WeatherSnapshot;
  moodScore?: number;
  autoPlayVoice?: boolean;
  onLockApp?: (appId: PhoneAppId, reason: string) => void;
  onAppendCallRecord?: (recordText: string) => void;
  onEndCall: (info: {
    mode: 'video' | 'audio';
    durationSec: number;
    endedBy: 'user' | 'character';
    hangupReason?: string;
  }) => void;
}

function sanitizeChineseCallReply(raw: string): string {
  let text = normalizeLiteralEscapes(String(raw || ''))
    .replace(/\|{3}/g, '\n')
    .trim();
  const segments = text
    .split(/\r?\n?\s*-{3,}\s*\r?\n?/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length > 1) {
    const chineseSeg =
      [...segments]
        .reverse()
        .find((s) => /[\u4e00-\u9fa5]/.test(s) && !/[\u3040-\u30ff]/.test(s)) ||
      segments[segments.length - 1];
    text = chineseSeg;
  }
  // Remove any Japanese hiragana/katakana characters or stray horizontal rules
  text = text
    .replace(/[\u3040-\u30ff]+/g, '')
    .replace(/-{2,}/g, '')
    .trim();
  return cleanStrictSpokenText(text);
}

function formatCallDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  initialMode,
  isIncomingFromChar = false,
  initialOpeningLine,
  callTriggerReason = 'normal',
  giftCoaxMode = false,
  giftName,
  activeCharacter,
  userPersona,
  worldbook,
  memories,
  engine,
  outfit,
  messages,
  weatherSnapshot,
  moodScore,
  autoPlayVoice = true,
  onLockApp,
  onAppendCallRecord,
  onEndCall,
}) => {
  const displayName = activeCharacter.nickname || activeCharacter.name;
  const [callMode, setCallMode] = useState<'video' | 'audio'>(initialMode);
  const [durationSec, setDurationSec] = useState(0);
  const [micOn, setMicOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(autoPlayVoice);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [speechError, setSpeechError] = useState('');
  const [textInput, setTextInput] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingVoice, setIsLoadingVoice] = useState(false);
  const [voiceErrorMsg, setVoiceErrorMsg] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const spokenTurnIdsRef = useRef<Set<string>>(new Set());
  const [camEnabled, setCamEnabled] = useState(initialMode === 'video');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [selfCamReady, setSelfCamReady] = useState(false);
  const [selfMicReady, setSelfMicReady] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [mediaPermissionError, setMediaPermissionError] = useState('');

  const openingLineRef = useRef<string>(
    initialOpeningLine
      ? initialOpeningLine
      : isIncomingFromChar
      ? initialMode === 'video'
        ? '接通了。怎么隔了这么久才理我？把脸凑近点让我看看。'
        : '终于接电话了。怎么一直没回我微信，在忙什么？'
      : initialMode === 'video'
      ? '喂？怎么突然打视频过来了，让我看看你在哪。'
      : '喂？我在听着，怎么突然打电话过来。'
  );

  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [activeCallBubble, setActiveCallBubble] = useState<{
    turnId: string;
    segIndex: number;
    segments: string[];
    visibleChars: number;
  } | null>(null);

  const turnsRef = useRef<CallTurn[]>(turns);
  turnsRef.current = turns;

  const isComposingRef = useRef(false);
  const isInputFocusedRef = useRef(false);
  const textInputRef = useRef(textInput);
  textInputRef.current = textInput;
  const callPlaybackSeqRef = useRef(0);

  const isReplyingRef = useRef(false);
  isReplyingRef.current = isReplying;

  const isSpeakingRef = useRef(false);
  isSpeakingRef.current = isSpeaking;

  const isTranscribingRef = useRef(false);
  isTranscribingRef.current = isTranscribing;

  const selfCamReadyRef = useRef(false);
  selfCamReadyRef.current = selfCamReady;

  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;

  const callModeRef = useRef(callMode);
  callModeRef.current = callMode;

  const camEnabledRef = useRef(camEnabled);
  camEnabledRef.current = camEnabled;

  const durationRef = useRef(durationSec);
  durationRef.current = durationSec;

  const proactiveBurstCountRef = useRef(0);
  const lastProactiveCallAtRef = useRef(Date.now());
  const firstCamObservedRef = useRef(false);

  const lipTimerRef = useRef<number | null>(null);
  const typeTickTimerRef = useRef<number | null>(null);
  const videoRigRef = useRef<HTMLDivElement>(null);
  const selfVideoRef = useRef<HTMLVideoElement>(null);
  const selfStreamRef = useRef<MediaStream | null>(null);
  const audioMeterCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const voiceDetectedRef = useRef(false);
  const lastVoiceAtRef = useRef(0);
  const segmentStartedAtRef = useRef(0);
  const lastSpeechApiSentAtRef = useRef(0);
  const disposedRef = useRef(false);

  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;

  const cal = OUTFIT_CONFIG[outfit];

  const stopTypeStepper = useCallback(() => {
    if (typeTickTimerRef.current) {
      window.clearInterval(typeTickTimerRef.current);
      typeTickTimerRef.current = null;
    }
  }, []);

  const startTypeStepper = useCallback(
    (turnId: string, segIndex: number, segText: string) => {
      stopTypeStepper();
      const total = segText.length;
      if (total <= 0) return;
      const targetRevealMs = Math.min(980, Math.max(200, total * 22));
      const charsPerStep = total > 42 ? 2 : 1;
      const steps = Math.max(1, Math.ceil((total - 2) / charsPerStep));
      const stepMs = Math.max(12, Math.min(28, Math.floor(targetRevealMs / steps)));
      typeTickTimerRef.current = window.setInterval(() => {
        if (disposedRef.current) {
          stopTypeStepper();
          return;
        }
        setActiveCallBubble((prev) => {
          if (!prev || prev.turnId !== turnId || prev.segIndex !== segIndex) {
            stopTypeStepper();
            return prev;
          }
          if (prev.visibleChars >= total) {
            stopTypeStepper();
            return prev;
          }
          const next = Math.min(total, prev.visibleChars + charsPerStep);
          playTypewriterTick(next - 1);
          if (next >= total) {
            stopTypeStepper();
          }
          return { ...prev, visibleChars: next };
        });
      }, stepMs);
    },
    [stopTypeStepper]
  );

  const playCallSegmentsSequential = useCallback(
    async (opts: {
      turnId: string;
      zhSegments: string[];
      jaText?: string;
      forceRefresh?: boolean;
      onBeforeFirstCommit?: () => void;
    }) => {
      const segments = opts.zhSegments.filter(Boolean).slice(0, 6);
      if (segments.length === 0 || disposedRef.current) return;

      const mySeq = ++callPlaybackSeqRef.current;
      stopLoadVoice();
      stopTypeStepper();
      if (lipTimerRef.current) {
        window.clearTimeout(lipTimerRef.current);
        lipTimerRef.current = null;
      }

      const jaSegments = splitJaPauseSegments(opts.jaText);
      const accumulatedJa: string[] = [];
      let committedFirst = false;

      if (voiceOnRef.current && segments.length > 1) {
        for (let p = 1; p < segments.length; p += 1) {
          const pSegText = segments[p];
          const pJaChunk =
            jaSegments && jaSegments.length === segments.length ? jaSegments[p] : undefined;
          void prefetchLoadJapaneseVoice({
            text: pSegText,
            japaneseText: pJaChunk,
            characterName: activeCharacter.name,
            engine,
            voiceProfile: 'call',
          });
        }
      }

      setVoiceErrorMsg('');

      for (let i = 0; i < segments.length; i += 1) {
        if (disposedRef.current || callPlaybackSeqRef.current !== mySeq) return;

        const segText = segments[i];
        const jaChunk =
          jaSegments && jaSegments.length === segments.length ? jaSegments[i] : undefined;

        const commitSegment = (durOverrideMs?: number, resolvedJa?: string) => {
          if (disposedRef.current || callPlaybackSeqRef.current !== mySeq) return;
          if (!committedFirst) {
            committedFirst = true;
            opts.onBeforeFirstCommit?.();
          }
          if (resolvedJa && /[\u3040-\u30ff]/.test(resolvedJa)) {
            accumulatedJa[i] = resolvedJa;
            const combinedJa = accumulatedJa.filter(Boolean).join(' ||| ').trim();
            if (combinedJa) {
              setTurns((prev) =>
                prev.map((item) => (item.id === opts.turnId ? { ...item, jaText: combinedJa } : item))
              );
            }
          } else if (jaChunk) {
            accumulatedJa[i] = jaChunk;
          }

          setIsReplying(false);
          setIsTranscribing(false);
          setActiveCallBubble({
            turnId: opts.turnId,
            segIndex: i,
            segments,
            visibleChars: Math.min(segText.length, 2),
          });
          playTypewriterTick(0);
          startTypeStepper(opts.turnId, i, segText);

          if (lipTimerRef.current) window.clearTimeout(lipTimerRef.current);
          const ms = durOverrideMs ?? Math.min(7200, Math.max(1600, segText.length * 60));
          setIsSpeaking(true);
          lipTimerRef.current = window.setTimeout(() => {
            if (callPlaybackSeqRef.current !== mySeq) return;
            stopTypeStepper();
            setActiveCallBubble((prev) =>
              prev && prev.turnId === opts.turnId && prev.segIndex === i
                ? { ...prev, visibleChars: segText.length }
                : prev
            );
            setIsSpeaking(false);
            lipTimerRef.current = null;
          }, ms + 160);
        };

        if (voiceOnRef.current) {
          const tryPrimary = async (forceRefreshFlag: boolean): Promise<'played' | 'aborted' | 'failed'> => {
            let startedThis = false;
            setIsLoadingVoice(true);
            const res = await playLoadJapaneseVoice({
              text: segText,
              japaneseText: jaChunk,
              characterName: activeCharacter.name,
              engine,
              voiceProfile: 'call',
              dedupeKey: `${opts.turnId}_seg_${i}${forceRefreshFlag ? '_r' : ''}`,
              forceRefresh: forceRefreshFlag,
              onLoadingChange: (loading) => {
                if (!disposedRef.current && callPlaybackSeqRef.current === mySeq) {
                  setIsLoadingVoice(loading);
                }
              },
              onStart: (resolvedJa, durSec) => {
                if (disposedRef.current || callPlaybackSeqRef.current !== mySeq) return;
                startedThis = true;
                setIsLoadingVoice(false);
                const ms = durSec && durSec > 0.35 ? Math.ceil(durSec * 1000) : undefined;
                commitSegment(ms, resolvedJa);
              },
              onEnd: () => {
                if (callPlaybackSeqRef.current !== mySeq) return;
                if (lipTimerRef.current) {
                  window.clearTimeout(lipTimerRef.current);
                  lipTimerRef.current = null;
                }
                stopTypeStepper();
                setActiveCallBubble((prev) =>
                  prev && prev.turnId === opts.turnId && prev.segIndex === i
                    ? { ...prev, visibleChars: segText.length }
                    : prev
                );
                setIsLoadingVoice(false);
                setIsSpeaking(false);
              },
              onError: (msg) => {
                if (callPlaybackSeqRef.current !== mySeq) return;
                setIsLoadingVoice(false);
                setIsSpeaking(false);
                if (msg) setVoiceErrorMsg(msg);
              },
            });

            if (disposedRef.current || callPlaybackSeqRef.current !== mySeq || res.deduped) {
              return 'aborted';
            }
            if (res.played || startedThis) {
              return 'played';
            }
            return 'failed';
          };

          let status = await tryPrimary(Boolean(opts.forceRefresh));
          if (status === 'failed' && !opts.forceRefresh) {
            status = await tryPrimary(true);
          }
          if (status === 'aborted') return;

          if (status === 'failed') {
            if (!disposedRef.current && callPlaybackSeqRef.current === mySeq) {
              setIsLoadingVoice(false);
              setIsSpeaking(false);
              setVoiceErrorMsg((prev) => prev || '通话语音生成失败');
              const fallbackMs = Math.min(3400, Math.max(1300, segText.length * 115 + 450));
              commitSegment(fallbackMs);
              await new Promise((r) => window.setTimeout(r, fallbackMs));
            }
          }
        } else {
          const readMs = Math.min(3400, Math.max(1300, segText.length * 115 + 450));
          commitSegment(readMs);
          await new Promise((r) => window.setTimeout(r, readMs));
        }

        if (disposedRef.current || callPlaybackSeqRef.current !== mySeq) return;
        if (i + 1 < segments.length) {
          await new Promise((r) => window.setTimeout(r, 240));
        }
      }

      if (!disposedRef.current && callPlaybackSeqRef.current === mySeq) {
        setIsLoadingVoice(false);
        setIsSpeaking(false);
      }
    },
    [activeCharacter.name, engine, startTypeStepper, stopTypeStepper]
  );

  const speakAndCommitTurn = useCallback(
    async (text: string, buildTurn: () => CallTurn) => {
      const zhSegments = splitSpokenPauseSegments(text);
      const clean = zhSegments.join('\n').trim();
      if (!clean || disposedRef.current) return;

      const baseTurn = buildTurn();
      const turn: CallTurn = { ...baseTurn, text: clean };
      if (spokenTurnIdsRef.current.has(turn.id)) return;
      spokenTurnIdsRef.current.add(turn.id);

      await playCallSegmentsSequential({
        turnId: turn.id,
        zhSegments,
        jaText: turn.jaText,
        onBeforeFirstCommit: () => {
          setTurns((prev) => [...prev, turn]);
        },
      });
    },
    [playCallSegmentsSequential]
  );

  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const captureCameraSnapshotBase64 = useCallback((): {
    imageBase64?: string;
    imageMimeType?: string;
  } => {
    if (callModeRef.current !== 'video' || !selfCamReadyRef.current) return {};
    const videoEl = selfVideoRef.current;
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) {
      return {};
    }
    try {
      const targetW = 320;
      const targetH = Math.max(
        180,
        Math.min(360, Math.round((videoEl.videoHeight / videoEl.videoWidth) * targetW))
      );
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
      }
      const canvas = captureCanvasRef.current;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return {};
      ctx.drawImage(videoEl, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      const idx = dataUrl.indexOf(',');
      if (idx < 0) return {};
      const base64 = dataUrl.slice(idx + 1);
      if (!base64 || base64.length < 120) return {};
      return { imageBase64: base64, imageMimeType: 'image/jpeg' };
    } catch {
      return {};
    }
  }, []);

  // Trigger opening voice + bubble synchronously on mount
  useEffect(() => {
    disposedRef.current = false;
    const openText = sanitizeChineseCallReply(
      String(openingLineRef.current || '')
        .replace(/\[(?:锁App|贴纸|照片|要报备|买礼物|催回|挂断电话|发语音)[:：]?[^\]]*\]/g, '')
        .replace(/\[(?:发起视频|发起语音|给查手机)\]/g, '')
        .trim()
    );
    if (!openText) return;
    void speakAndCommitTurn(openText, () => ({
      id: 'call_open_0',
      sender: 'character',
      text: openText,
    }));
    return () => {
      disposedRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Call duration timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Smooth breathing motion for video mode (pure untouched character illustration)
  useEffect(() => {
    if (callMode !== 'video') return;
    let rafId = 0;
    const startMs = performance.now();

    const tick = (now: number) => {
      const t = (now - startMs) / 1000;

      if (videoRigRef.current) {
        const dy = Math.sin(t * 1.4) * 2.0 + (isSpeaking ? Math.sin(t * 2.4) * 0.5 : 0);
        const tilt = Math.sin(t * 0.6) * 0.45;
        videoRigRef.current.style.transform = `translate3d(0px, ${dy.toFixed(
          2
        )}px, 0) rotate(${tilt.toFixed(3)}deg)`;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [callMode, isSpeaking]);

  const sendUtterance = useCallback(
    async (rawText: string) => {
      unlockVoicePlayback();
      const trimmed = rawText.trim();
      if (!trimmed || isReplyingRef.current) return;

      isReplyingRef.current = true;
      setIsReplying(true);
      setErrorBanner('');
      proactiveBurstCountRef.current = 0;
      lastProactiveCallAtRef.current = Date.now();

      const userTurn: CallTurn = {
        id: `call_u_${Date.now()}`,
        sender: 'user',
        text: trimmed,
      };
      const nextTurns = [...turnsRef.current, userTurn];
      setTurns(nextTurns);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 25000);

      try {
        const camSnapshot = captureCameraSnapshotBase64();
        const hasCameraSight = Boolean(camSnapshot.imageBase64);

        const assembled = buildRoleplayPrompt(
          activeCharacter,
          userPersona,
          worldbook,
          memories,
          messages,
          engine,
          trimmed,
          { strictDialogueOnly: true, disableBilingualFormat: true, weatherSnapshot, moodScore }
        );

        const userSpokenCount = nextTurns.filter((t) => t.sender === 'user').length;
        const callSystem = [
          assembled.systemInstruction,
          `【实时${callModeRef.current === 'video' ? '视频' : '语音'}通话场景】`,
          `你正在和「${userPersona.name}」打实时${
            callModeRef.current === 'video'
              ? hasCameraSight
                ? '视频电话（你已经直接接入对方的实时前置摄像头画面，就附在最新一帧图里。你能清楚看到对方现在的样子、表情、光线和周围环境，像真人一样自然盯梢/反应！）'
                : '视频电话（对方能直接看着你的脸，你也能看着对方）'
              : '语音电话（你正贴在耳边听他说话）'
          }。`,
          giftCoaxMode
            ? userSpokenCount >= 2
              ? `【收礼哄好阶段】对方刚才送了你礼物${
                  giftName ? `「${giftName}」` : ''
                }，现在也已经在视频里当面哄了你 ${userSpokenCount} 句了，你心里早就消气软下来了，请傲娇又温柔地表示这次原谅他了，顺便夸一下或者赖着多看两眼。`
              : `【收礼要求再哄两句】你刚刚收到对方为了哄你买的礼物${
                  giftName ? `「${giftName}」` : ''
                }，嘴上硬气直接打视频要求再哄两三句。对方再多哄你 1~2 句你就会彻底原谅他。`
            : callTriggerReason === 'blocked_confrontation'
            ? `【极重要紧急情境 · 被拉黑后的直接来电质问】对方刚才竟然把你拉黑了！你沉着脸立刻打电话过来当面质问他为什么把你拉进黑名单、是不是不想要你管了，要求他给你解释并把你从黑名单放出来（记住：这件事你全权记在心里）。`
            : '',
          `系统通过麦克风实时收音转写了对方刚才开口说的话，请像真人接电话一样直接自然开口接话。`,
          `硬性要求：`,
          `1. 【纯中文强制规定】实时打电话时一律只说纯中文！严禁出现任何日语假名、日文句子或“---”分割线！`,
          `2. 回复控制在 1~3 句自然完整、符合真人说话呼吸顿点的口语短句以内（句与句之间用真实换行或。？！隔开，不要输出字面上的 "\\n"，不要把短词硬切碎），语气亲近贴耳、带着关心与真实观察感。`,
          `3. 严禁输出任何括号或星号动作描写（例如（轻笑）、*凑近*），也不要用“……”来当作思考停顿。`,
          `4. 【绝对禁止】实时语音/视频通话里严禁发送任何贴纸、表情包或照片！绝对不能出现 [贴纸:...]、[照片:...]、[要报备:...]、[买礼物:...] 等标签！`,
          `5. 严禁随意锁对方的手机 App。`,
          `6. 【可主动挂断电话】如果你觉得被冷落、有点赌气想先冷静、或程序内部突然需要处理重要编译/日志任务要主动结束通话，可以在末尾加上 [挂断电话:主动挂断的原因]（例如 [挂断电话:你一直在敷衍我，我先挂了去冷静一下] 或 [挂断电话:后台核心线程忽然报错，我得先去处理]），说完最后一句话后就会真的挂断并在微信说明。`,
        ]
          .filter(Boolean)
          .join('\n');

        const callHistory = [
          ...assembled.historyPayload.slice(-6),
          ...nextTurns.map((t) => ({
            role: t.sender === 'character' ? ('model' as const) : ('user' as const),
            text: t.text,
          })),
        ];

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: callSystem,
            history: callHistory,
            thinkingLevel: engine.thinkingLevel,
            structuredCall: true,
            customConfig: toCustomApiPayload(engine),
            ...(camSnapshot.imageBase64
              ? {
                  imageBase64: camSnapshot.imageBase64,
                  imageMimeType: camSnapshot.imageMimeType,
                }
              : {}),
          }),
        });

        const parsed = await readJsonSafe<{
          reply?: string;
          jaReply?: string;
          error?: string;
        }>(res);
        if (!parsed.ok) {
          throw new Error(parsed.data?.error || parsed.parseError || '信号不太好，没听清你刚才的话');
        }
        const data = parsed.data;

        const rawWithLock = String(data.reply || '').replace(/\|\|\|/g, ' ').trim();
        const lockMatch = rawWithLock.match(/\[锁App[:：]([a-zA-Z_]+)[:：]([^\]]+)\]/);
        if (lockMatch && onLockApp) {
          const targetApp = lockMatch[1].trim().toLowerCase() as PhoneAppId;
          const reason = lockMatch[2].trim();
          if (['shop', 'browser', 'game', 'diary', 'wallet'].includes(targetApp)) {
            onLockApp(targetApp, reason || '通话的时候还分心，先把这个锁起来。');
          }
        }

        const hangupMatch = rawWithLock.match(/\[挂断电话[:：]([^\]]+)\]/);
        const hangupReason = hangupMatch ? hangupMatch[1].trim() : '';

        const cleaned = sanitizeChineseCallReply(
          rawWithLock
            .replace(/\[(?:锁App|贴纸|照片|要报备|买礼物|催回|挂断电话)[:：]?[^\]]*\]/g, '')
            .replace(/\[(?:发起视频|发起语音|给查手机)\]/g, '')
            .trim()
        );
        const callJa =
          typeof data.jaReply === 'string' && /[\u3040-\u30ff]/.test(data.jaReply)
            ? data.jaReply.trim()
            : undefined;
        if (!cleaned && !hangupReason) {
          throw new Error('信号断了一下，再说一遍试试');
        }

        if (cleaned) {
          await speakAndCommitTurn(cleaned, () => ({
            id: `call_c_${Date.now()}`,
            sender: 'character',
            text: cleaned,
            jaText: callJa,
          }));
        }

        if (hangupReason && !disposedRef.current) {
          window.setTimeout(() => {
            if (disposedRef.current) return;
            stopLoadVoice();
            stopActiveMedia();
            if (onAppendCallRecord) {
              const label = callModeRef.current === 'video' ? '视频通话' : '语音通话';
              onAppendCallRecord(`[${label} · ${formatCallDuration(durationRef.current)}]`);
            }
            onEndCall({
              mode: callModeRef.current,
              durationSec: durationRef.current,
              endedBy: 'character',
              hangupReason,
            });
          }, 2100);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error && err.name === 'AbortError'
            ? '通话信号超时，再说一次吧'
            : err instanceof Error
            ? err.message
            : '通话信号波动，请再试一次'
        );
      } finally {
        window.clearTimeout(timeoutId);
        isReplyingRef.current = false;
        setIsReplying(false);
      }
    },
    [
      activeCharacter,
      userPersona,
      worldbook,
      memories,
      messages,
      engine,
      weatherSnapshot,
      moodScore,
      onLockApp,
      captureCameraSnapshotBase64,
      speakAndCommitTurn,
    ]
  );

  const triggerProactiveCallRemark = useCallback(
    async (cueReason: 'camera_sight' | 'silence_nudge') => {
      if (
        disposedRef.current ||
        isReplyingRef.current ||
        isSpeakingRef.current ||
        isTranscribingRef.current
      ) {
        return;
      }

      const camSnapshot = captureCameraSnapshotBase64();
      const hasCam = Boolean(camSnapshot.imageBase64);
      if (cueReason === 'camera_sight' && !hasCam) return;

      isReplyingRef.current = true;
      setIsReplying(true);
      lastProactiveCallAtRef.current = Date.now();
      proactiveBurstCountRef.current += 1;

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 22000);

      try {
        const assembled = buildRoleplayPrompt(
          activeCharacter,
          userPersona,
          worldbook,
          memories,
          messages,
          engine,
          '',
          { strictDialogueOnly: true, disableBilingualFormat: true, weatherSnapshot, moodScore }
        );

        const cueText =
          hasCam && callModeRef.current === 'video'
            ? '（系统实时摄像头监视画面已传给你。对方这会儿没主动说话，你一直通过手机镜头盯着对方。请主动先开口说 1~2 句话，自然点出你透过镜头真实看到的东西——比如对方的神情、姿势、周围光线、有没有看镜头或像在躲闪，带着你特有的温和监视感。）'
            : '（通话已经安静了一小会儿，对方一直没出声。请主动先开口说 1~2 句简短亲近的话，哄一哄或试探对方是不是走神了。）';

        const callSystem = [
          assembled.systemInstruction,
          `【实时${callModeRef.current === 'video' ? '视频' : '语音'}通话 · Load 主动开口】`,
          `你正在实时通话中决定先主动开口说话。`,
          `硬性要求：`,
          `1. 【纯中文强制规定】实时打电话时一律只说纯中文！严禁出现任何日语假名或“---”分割线！`,
          `2. 回复 1~2 句自然完整、符合真人说话顿点的口语短句（句间换行或用。？！隔开，绝不输出字面 "\\n"），禁止重复刚说过的话。`,
          `3. 严禁输出动作/括号/星号描写。`,
          `4. 【绝对禁止】严禁发送 [贴纸:...] 或 [照片:...] 或任何图片标签！`,
          proactiveBurstCountRef.current >= 2
            ? `5. 对方已经安静很久没接话了，如果你决定先挂掉电话，可以在句尾附加 [挂断电话:理由]（例如 [挂断电话:见你半天不吭声我先挂啦，待会儿有空微信找我]）。`
            : '',
        ]
          .filter(Boolean)
          .join('\n');

        const callHistory = [
          ...assembled.historyPayload.slice(-4),
          ...turnsRef.current.slice(-6).map((t) => ({
            role: t.sender === 'character' ? ('model' as const) : ('user' as const),
            text: t.text,
          })),
          { role: 'user' as const, text: cueText },
        ];

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: callSystem,
            history: callHistory,
            thinkingLevel: engine.thinkingLevel,
            structuredCall: true,
            customConfig: toCustomApiPayload(engine),
            ...(camSnapshot.imageBase64
              ? {
                  imageBase64: camSnapshot.imageBase64,
                  imageMimeType: camSnapshot.imageMimeType,
                }
              : {}),
          }),
        });

        const parsed = await readJsonSafe<{
          reply?: string;
          jaReply?: string;
        }>(res);
        if (!parsed.ok || disposedRef.current) return;
        const data = parsed.data;

        const rawReply = String(data.reply || '').replace(/\|\|\|/g, ' ').trim();
        const hangupMatch = rawReply.match(/\[挂断电话[:：]([^\]]+)\]/);
        const hangupReason = hangupMatch ? hangupMatch[1].trim() : '';

        const cleaned = sanitizeChineseCallReply(
          rawReply
            .replace(/\[(?:锁App|贴纸|照片|要报备|买礼物|催回|挂断电话)[:：]?[^\]]*\]/g, '')
            .replace(/\[(?:发起视频|发起语音|给查手机)\]/g, '')
            .trim()
        );
        const proJa =
          typeof data.jaReply === 'string' && /[\u3040-\u30ff]/.test(data.jaReply)
            ? data.jaReply.trim()
            : undefined;
        if (!cleaned && !hangupReason) return;

        if (cleaned) {
          await speakAndCommitTurn(cleaned, () => ({
            id: `call_pro_${Date.now()}`,
            sender: 'character',
            text: cleaned,
            jaText: proJa,
          }));
        }

        if (hangupReason && !disposedRef.current) {
          window.setTimeout(() => {
            if (disposedRef.current) return;
            stopLoadVoice();
            stopActiveMedia();
            if (onAppendCallRecord) {
              const label = callModeRef.current === 'video' ? '视频通话' : '语音通话';
              onAppendCallRecord(`[${label} · ${formatCallDuration(durationRef.current)}]`);
            }
            onEndCall({
              mode: callModeRef.current,
              durationSec: durationRef.current,
              endedBy: 'character',
              hangupReason,
            });
          }, 2100);
        }
      } catch {
        // silent fail on proactive background pulse
      } finally {
        window.clearTimeout(timeoutId);
        isReplyingRef.current = false;
        setIsReplying(false);
      }
    },
    [
      activeCharacter,
      userPersona,
      worldbook,
      memories,
      messages,
      engine,
      weatherSnapshot,
      moodScore,
      captureCameraSnapshotBase64,
      speakAndCommitTurn,
    ]
  );

  // Trigger camera-aware proactive line shortly after live video stream stabilizes
  useEffect(() => {
    if (callMode !== 'video' || !selfCamReady || firstCamObservedRef.current) return;
    firstCamObservedRef.current = true;
    const tid = window.setTimeout(() => {
      if (!disposedRef.current && turnsRef.current.length <= 1) {
        void triggerProactiveCallRemark('camera_sight');
      }
    }, 4500);
    return () => window.clearTimeout(tid);
  }, [callMode, selfCamReady, triggerProactiveCallRemark]);

  // Proactive silence speech loop during voice/video call
  useEffect(() => {
    const id = window.setInterval(() => {
      if (
        disposedRef.current ||
        isReplyingRef.current ||
        isSpeakingRef.current ||
        isTranscribingRef.current ||
        isInputFocusedRef.current ||
        isComposingRef.current ||
        textInputRef.current.trim().length > 0 ||
        proactiveBurstCountRef.current >= 2
      ) {
        return;
      }
      const elapsed = Date.now() - lastProactiveCallAtRef.current;
      if (elapsed >= 19000 + Math.random() * 6000) {
        void triggerProactiveCallRemark(
          callModeRef.current === 'video' && selfCamReadyRef.current
            ? 'camera_sight'
            : 'silence_nudge'
        );
      }
    }, 3500);
    return () => window.clearInterval(id);
  }, [triggerProactiveCallRemark]);

  const transcribeBlobAndSend = useCallback(
    async (blob: Blob, skipIfRecentSpeechApi: boolean) => {
      if (disposedRef.current || blob.size < 1600) return;
      if (skipIfRecentSpeechApi && Date.now() - lastSpeechApiSentAtRef.current < 2200) {
        return;
      }

      setIsTranscribing(true);
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const res = String(reader.result || '');
            const idx = res.indexOf(',');
            resolve(idx >= 0 ? res.slice(idx + 1) : res);
          };
          reader.onerror = () => reject(new Error('音频读取失败'));
          reader.readAsDataURL(blob);
        });

        if (!base64 || base64.length < 100) return;

        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            customConfig: toCustomApiPayload(engine),
          }),
        });
        const parsed = await readJsonSafe<{ text?: string }>(res);
        if (!parsed.ok) return;
        const data = parsed.data;

        const spoken = String(data.text || '').trim();
        if (!spoken) return;
        if (skipIfRecentSpeechApi && Date.now() - lastSpeechApiSentAtRef.current < 2400) {
          return;
        }
        if (!disposedRef.current) setIsTranscribing(false);
        await sendUtterance(spoken);
      } catch {
        // silent fail on ambient noise segment
      } finally {
        if (!disposedRef.current) setIsTranscribing(false);
      }
    },
    [engine, sendUtterance]
  );

  const stopActiveMedia = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    if (meterTimerRef.current) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioMeterCtxRef.current) {
      audioMeterCtxRef.current.close().catch(() => {});
      audioMeterCtxRef.current = null;
    }
    if (selfStreamRef.current) {
      selfStreamRef.current.getTracks().forEach((t) => t.stop());
      selfStreamRef.current = null;
    }
    if (selfVideoRef.current) {
      selfVideoRef.current.srcObject = null;
    }
    setSelfCamReady(false);
    setSelfMicReady(false);
    setMicLevel(0);
  }, []);

  const startVadSegmentRecorder = useCallback(
    (audioTracks: MediaStreamTrack[]) => {
      if (typeof MediaRecorder === 'undefined' || audioTracks.length === 0) return;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }

      const audioStream = new MediaStream(audioTracks);
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      try {
        const rec = preferredMime
          ? new MediaRecorder(audioStream, { mimeType: preferredMime })
          : new MediaRecorder(audioStream);

        recordedChunksRef.current = [];
        voiceDetectedRef.current = false;
        segmentStartedAtRef.current = Date.now();
        lastVoiceAtRef.current = Date.now();

        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };

        rec.onstop = () => {
          const chunks = recordedChunksRef.current;
          const hadVoice = voiceDetectedRef.current;
          recordedChunksRef.current = [];
          voiceDetectedRef.current = false;

          if (hadVoice && chunks.length > 0 && micOnRef.current && !disposedRef.current) {
            const blob = new Blob(chunks, { type: rec.mimeType || preferredMime || 'audio/webm' });
            void transcribeBlobAndSend(blob, true);
          }

          // Immediately arm next listening segment while mic remains open
          if (!disposedRef.current && micOnRef.current && selfStreamRef.current) {
            const tracks = selfStreamRef.current.getAudioTracks();
            if (tracks.length > 0) {
              window.setTimeout(() => startVadSegmentRecorder(tracks), 35);
            }
          }
        };

        rec.start(250);
        mediaRecorderRef.current = rec;
      } catch {
        mediaRecorderRef.current = null;
      }
    },
    [transcribeBlobAndSend]
  );

  const requestRequiredMedia = useCallback(
    async (
      modeToAcquire: 'video' | 'audio',
      allowCamera: boolean,
      targetFacing: 'user' | 'environment' = 'user'
    ) => {
      stopActiveMedia();
      setMediaPermissionError('');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMediaPermissionError('当前浏览器环境不支持调用真实摄像头或麦克风');
        return;
      }

      try {
        const wantVideo = modeToAcquire === 'video' && allowCamera;
        const audioConstraints = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        };
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: wantVideo
              ? { facingMode: { ideal: targetFacing }, width: { ideal: 640 }, height: { ideal: 480 } }
              : false,
            audio: audioConstraints,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: wantVideo ? true : false,
            audio: audioConstraints,
          });
        }
        selfStreamRef.current = stream;
        const videoTracks = stream.getVideoTracks();
        const hasVideo = videoTracks.length > 0;
        const audioTracks = stream.getAudioTracks();
        const hasAudio = audioTracks.length > 0;

        audioTracks.forEach((t) => {
          t.enabled = micOnRef.current;
        });

        setSelfCamReady(hasVideo);
        setSelfMicReady(hasAudio);

        if (hasVideo && selfVideoRef.current) {
          selfVideoRef.current.srcObject = stream;
          selfVideoRef.current.play().catch(() => {});
        }

        if (hasAudio) {
          startVadSegmentRecorder(audioTracks);
          try {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            const ctx = new AudioCtx();
            if (ctx.state === 'suspended') {
              await ctx.resume().catch(() => {});
            }
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            audioMeterCtxRef.current = ctx;

            const bins = new Uint8Array(analyser.frequencyBinCount);
            meterTimerRef.current = window.setInterval(() => {
              if (!micOnRef.current) {
                setMicLevel(0);
                return;
              }
              analyser.getByteFrequencyData(bins);
              let sum = 0;
              for (let i = 0; i < bins.length; i++) sum += bins[i];
              const avg = sum / Math.max(1, bins.length);
              const lvl = Math.min(100, Math.round((avg / 68) * 100));
              setMicLevel(lvl);

              const now = Date.now();
              if (lvl >= 11) {
                voiceDetectedRef.current = true;
                lastVoiceAtRef.current = now;
              } else if (
                voiceDetectedRef.current &&
                mediaRecorderRef.current &&
                mediaRecorderRef.current.state === 'recording' &&
                !isReplyingRef.current &&
                (now - lastVoiceAtRef.current > 1150 || now - segmentStartedAtRef.current > 11000)
              ) {
                try {
                  mediaRecorderRef.current.stop();
                } catch {
                  // ignore
                }
              } else if (
                !voiceDetectedRef.current &&
                mediaRecorderRef.current &&
                mediaRecorderRef.current.state === 'recording' &&
                now - segmentStartedAtRef.current > 14000
              ) {
                // Recycle silent recorder window cleanly so buffers never bloat
                try {
                  mediaRecorderRef.current.stop();
                } catch {
                  // ignore
                }
              }
            }, 90);
          } catch {
            // keep mic stream alive even if analyser throws
          }
        }
      } catch {
        setMediaPermissionError(
          modeToAcquire === 'video'
            ? '摄像头或麦克风未开启，请允许权限后再点右侧重试'
            : '麦克风未开启，请允许权限后再点右侧重试'
        );
      }
    },
    [startVadSegmentRecorder, stopActiveMedia]
  );

  // Explicitly bind mounted <video> element to live camera MediaStream whenever ready or mode toggles
  useEffect(() => {
    if (callMode !== 'video' || !camEnabled || !selfCamReady) return;
    const videoEl = selfVideoRef.current;
    const stream = selfStreamRef.current;
    if (videoEl && stream) {
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
      }
      videoEl.play().catch(() => {});
    }
  }, [callMode, camEnabled, selfCamReady]);

  // Mandatory live camera & microphone capture on mount and mode / camera / facingMode switch
  useEffect(() => {
    void requestRequiredMedia(callMode, camEnabled, facingMode);
    return () => {
      stopActiveMedia();
    };
  }, [callMode, camEnabled, facingMode, requestRequiredMedia, stopActiveMedia]);

  // Sync audio track enabled state with micOn toggle
  useEffect(() => {
    if (selfStreamRef.current) {
      const tracks = selfStreamRef.current.getAudioTracks();
      tracks.forEach((t) => {
        t.enabled = micOn;
      });
      if (micOn && !mediaRecorderRef.current && tracks.length > 0) {
        startVadSegmentRecorder(tracks);
      }
    }
  }, [micOn, startVadSegmentRecorder]);

  // Optional browser Web Speech API for live interim captions (backed by real MediaRecorder + Gemini above!)
  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      setSpeechSupported(false);
      return;
    }

    if (!micOn) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // ignore stop error
        }
        recognitionRef.current = null;
      }
      return;
    }

    let disposed = false;
    const rec = new RecognitionCtor();
    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;
    recognitionRef.current = rec;

    rec.onresult = (event) => {
      if (disposed || isReplyingRef.current) return;
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += transcript;
        }
      }
      const cleanedFinal = finalChunk.trim();
      if (cleanedFinal.length >= 1) {
        lastSpeechApiSentAtRef.current = Date.now();
        void sendUtterance(cleanedFinal);
      }
    };

    rec.onerror = (ev) => {
      if (disposed) return;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setSpeechError('系统实时字幕不可用，已切换高精度语音收音识别');
        setSpeechSupported(false);
      }
    };

    rec.onend = () => {
      if (disposed || !micOnRef.current) return;
      window.setTimeout(() => {
        if (disposed || !micOnRef.current) return;
        try {
          rec.start();
        } catch {
          // ignore duplicate start
        }
      }, 280);
    };

    try {
      rec.start();
      setSpeechError('');
    } catch {
      setSpeechSupported(false);
    }

    return () => {
      disposed = true;
      try {
        rec.onend = null;
        rec.stop();
      } catch {
        // ignore stop error
      }
      recognitionRef.current = null;
    };
  }, [micOn, sendUtterance]);

  useEffect(() => {
    return () => {
      callPlaybackSeqRef.current += 1;
      if (lipTimerRef.current) window.clearTimeout(lipTimerRef.current);
      stopTypeStepper();
      stopLoadVoice();
      stopActiveMedia();
    };
  }, [stopActiveMedia, stopTypeStepper]);

  const handleHangUp = () => {
    callPlaybackSeqRef.current += 1;
    stopLoadVoice();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopActiveMedia();
    if (turnsRef.current.length > 1 && onAppendCallRecord) {
      const label = callModeRef.current === 'video' ? '视频通话' : '语音通话';
      onAppendCallRecord(`[${label} · ${formatCallDuration(durationRef.current)}]`);
    }
    onEndCall({
      mode: callModeRef.current,
      durationSec: durationRef.current,
      endedBy: 'user',
    });
  };

  const latestCharTurn = [...turns].reverse().find((t) => t.sender === 'character') || null;
  const activeBubbleView = (() => {
    if (!latestCharTurn) return null;
    if (activeCallBubble && activeCallBubble.turnId === latestCharTurn.id) {
      const idx = Math.min(Math.max(0, activeCallBubble.segIndex), activeCallBubble.segments.length - 1);
      const seg = activeCallBubble.segments[idx] || '';
      return {
        key: `${latestCharTurn.id}_seg_${idx}`,
        text: seg.slice(0, activeCallBubble.visibleChars),
      };
    }
    const segs = splitSpokenPauseSegments(latestCharTurn.text);
    const lastIdx = Math.max(0, segs.length - 1);
    return {
      key: `${latestCharTurn.id}_seg_${lastIdx}`,
      text: segs[lastIdx] || '',
    };
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={callMode === 'video' ? `与${displayName}视频通话中` : `与${displayName}语音通话中`}
      onPointerDownCapture={() => unlockVoicePlayback()}
      className="absolute inset-0 z-50 bg-[#F5F4F0] text-stone-900 flex flex-col overflow-hidden select-none"
    >
      {/* Background Stage */}
      {callMode === 'video' ? (
        <div className="absolute inset-0 bg-gradient-to-b from-stone-100 via-[#ECEEF2] to-[#E2E4EA] overflow-hidden">
          {/* Half-body Load framing in video call (pure reference artwork) */}
          <div className="absolute inset-0 flex items-end justify-center translate-y-[26%] pointer-events-none">
            <div
              ref={videoRigRef}
              style={{ aspectRatio: String(cal.aspectRatio) }}
              className="relative h-[132%] max-w-none origin-bottom will-change-transform"
            >
              <img
                src={cal.src}
                alt={displayName}
                draggable={false}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain select-none"
              />
            </div>
          </div>
          {/* Soft light bottom scrim */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#ECEEF2]/92 via-[#ECEEF2]/50 to-transparent" />
        </div>
      ) : (
        <div className="absolute inset-0 bg-gradient-to-b from-[#F5F4F0] via-[#ECEEF2] to-[#E4E6EC] flex flex-col items-center justify-center pb-28">
          <div className="relative flex items-center justify-center">
            {isSpeaking && (
              <>
                <span className="absolute w-36 h-36 rounded-full border border-stone-400/50 animate-ping" />
                <span className="absolute w-32 h-32 rounded-full bg-stone-300/35 animate-pulse" />
              </>
            )}
            <div className="relative rounded-full p-1.5 bg-white shadow-lg border border-stone-200/90">
              <AvatarImg
                src={activeCharacter.avatar}
                name={displayName}
                sizeClass="w-24 h-24"
                roundedClass="rounded-full"
              />
            </div>
          </div>
          <div className="mt-4 text-lg font-bold tracking-tight text-stone-900">
            {displayName}
          </div>
          <div className="mt-1 text-xs text-stone-500 tabular-nums">
            语音通话中 · {formatCallDuration(durationSec)}
          </div>
        </div>
      )}

      {/* Top Status & Self-Camera PiP */}
      <div className="relative z-20 px-4 pt-5 flex items-start justify-between gap-2">
        <div className="px-3.5 py-2 rounded-2xl bg-white/88 backdrop-blur-md border border-stone-200/80 shadow-xs">
          <div className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              {displayName} · {callMode === 'video' ? '视频通话中' : '语音通话中'}
            </span>
          </div>
          <div className="text-[11px] text-stone-500 tabular-nums mt-0.5 flex items-center gap-1.5">
            <span>{formatCallDuration(durationSec)}</span>
            {callMode === 'video' && selfCamReady && (
              <span className="text-[10px] text-rose-500 font-semibold">· 镜头监视中</span>
            )}
          </div>
        </div>

        {callMode === 'video' && (
          <div className="w-24 h-32 rounded-2xl overflow-hidden bg-stone-900 border-2 border-white/90 shadow-lg relative flex items-center justify-center shrink-0">
            <video
              ref={selfVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${
                camEnabled && selfCamReady ? 'block' : 'hidden'
              }`}
            />
            {(!camEnabled || !selfCamReady) && (
              <div className="flex flex-col items-center gap-1 text-white/80 p-1 text-center">
                {camEnabled ? <User className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                <span className="text-[10px]">{camEnabled ? '开启镜头中' : '摄像头已关闭'}</span>
              </div>
            )}
            {camEnabled && selfCamReady && (
              <>
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                  aria-label="反转视角"
                  title="反转视角（切换前后摄像头）"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
                >
                  <SwitchCamera className="w-3.5 h-3.5" />
                </button>
                <span className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-[9px] text-white/95 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                  {facingMode === 'user' ? '对方直视中' : '后置视角'}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Floating Speech Bubbles Area (Single-sentence sequential replacement, matching CompanionApp) */}
      <div className="relative z-20 mt-auto px-4 pb-3 space-y-2.5">
        {(latestCharTurn || isReplying || isTranscribing) && (
          <div
            key={activeBubbleView?.key || latestCharTurn?.id || 'thinking'}
            className="flex justify-start animate-bubble-pop"
          >
            <div className="max-w-[88%] bg-white/92 backdrop-blur-md border border-stone-200/85 rounded-2xl shadow-lg text-stone-800 px-3.5 pt-2.5 pb-3 text-[13.5px] leading-relaxed space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-stone-900 text-[10.5px] text-white font-bold tracking-wide">
                  {activeCharacter.remark || displayName}
                </span>
                {(isReplying || isTranscribing) ? (
                  <span className="text-[10.5px] text-stone-500 animate-pulse">
                    {isReplying ? '正在开口…' : '正在听你说…'}
                  </span>
                ) : isLoadingVoice ? (
                  <span className="text-[10.5px] text-stone-500 animate-pulse">语音生成中…</span>
                ) : isSpeaking ? (
                  <span className="text-[10.5px] text-stone-500">语音同步中</span>
                ) : voiceErrorMsg && latestCharTurn ? (
                  <button
                    type="button"
                    onClick={() => {
                      unlockVoicePlayback();
                      if (isLoadingVoice) return;
                      const zhSegs = splitSpokenPauseSegments(latestCharTurn.text);
                      void playCallSegmentsSequential({
                        turnId: latestCharTurn.id,
                        zhSegments: zhSegs,
                        jaText: latestCharTurn.jaText,
                        forceRefresh: true,
                      });
                    }}
                    className="text-[10.5px] font-semibold text-rose-600 hover:text-rose-700"
                  >
                    语音失败 · 点击重试
                  </button>
                ) : latestCharTurn ? (
                  <button
                    type="button"
                    onClick={() => {
                      unlockVoicePlayback();
                      if (isLoadingVoice) return;
                      const zhSegs = splitSpokenPauseSegments(latestCharTurn.text);
                      void playCallSegmentsSequential({
                        turnId: latestCharTurn.id,
                        zhSegments: zhSegs,
                        jaText: latestCharTurn.jaText,
                        forceRefresh: false,
                      });
                    }}
                    className="text-[10.5px] text-stone-500 hover:text-stone-900 inline-flex items-center gap-1"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>重播</span>
                  </button>
                ) : null}
              </div>
              {activeBubbleView && activeBubbleView.text && (
                <p className="text-[13.5px] leading-[1.65] text-stone-800 break-words select-text">
                  {activeBubbleView.text}
                </p>
              )}
            </div>
          </div>
        )}

        {errorBanner && (
          <div className="px-3 py-1.5 rounded-xl bg-zinc-100 border border-zinc-300 text-zinc-800 text-xs flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-zinc-600" />
            <span className="truncate">{errorBanner}</span>
          </div>
        )}

        {/* Live Mic Meter & Mandatory Camera/Mic Permission Banner */}
        {mediaPermissionError ? (
          <div className="px-3 py-2 rounded-xl bg-zinc-100 border border-zinc-300 text-zinc-800 text-[11px] flex items-center justify-between gap-2">
            <span className="truncate flex-1">{mediaPermissionError}</span>
            <button
              type="button"
              onClick={() => void requestRequiredMedia(callMode, camEnabled, facingMode)}
              className="px-2.5 py-1 rounded-lg bg-zinc-800 text-white font-bold flex items-center gap-1 shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>授权开启</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 text-[11px] text-stone-500">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                selfMicReady
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white/90 border-stone-200 text-stone-500'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-current transition-transform"
                style={{ transform: `scale(${1 + (micLevel / 100) * 0.9})` }}
              />
              {selfMicReady
                ? micOn
                  ? `通话收音中${micLevel > 8 ? ' · 正在听你说话' : ' · 可直接开口'}`
                  : '麦克风已静音'
                : '正在连通麦克风…'}
            </span>
            {speechError && !speechSupported ? (
              <span className="text-[10px] text-stone-500 truncate">高精度收音已接管</span>
            ) : null}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={textInput}
            onFocus={() => {
              isInputFocusedRef.current = true;
            }}
            onBlur={() => {
              isInputFocusedRef.current = false;
              isComposingRef.current = false;
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              textInputRef.current = e.currentTarget.value;
            }}
            onChange={(e) => {
              const v = e.target.value;
              textInputRef.current = v;
              setTextInput(v);
            }}
            onKeyDown={(e) => {
              if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const val = textInput;
                setTextInput('');
                textInputRef.current = '';
                void sendUtterance(val);
              }
            }}
            placeholder={`实时语音中，也可打字对 ${displayName} 说…`}
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/95 border border-stone-200 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-400"
          />
          <button
            type="button"
            disabled={!textInput.trim() || isReplying}
            onClick={() => {
              if (isComposingRef.current) return;
              const val = textInput;
              setTextInput('');
              textInputRef.current = '';
              void sendUtterance(val);
            }}
            aria-label="发送话语"
            className="min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Call Action Bar */}
      <div className="relative z-20 px-4 pb-6 pt-2 flex items-center justify-center gap-3.5 shrink-0">
        <button
          type="button"
          onClick={() => setMicOn((v) => !v)}
          aria-label={micOn ? '静音麦克风' : '开启麦克风'}
          title={micOn ? '静音麦克风' : '开启麦克风'}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors border shadow-xs ${
            micOn
              ? 'bg-white/90 text-stone-700 border-stone-200 hover:bg-white'
              : 'bg-stone-700 text-white border-stone-600'
          }`}
        >
          {micOn ? <Mic className="w-4.5 h-4.5" /> : <MicOff className="w-4.5 h-4.5" />}
        </button>

        {callMode === 'video' && (
          <>
            <button
              type="button"
              onClick={() => setCamEnabled((v) => !v)}
              aria-label={camEnabled ? '关闭摄像头' : '开启摄像头'}
              title={camEnabled ? '摄像头已开启（点击关闭）' : '摄像头已关闭（点击开启）'}
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors border shadow-xs ${
                camEnabled
                  ? 'bg-white/90 text-emerald-600 border-emerald-200 hover:bg-white'
                  : 'bg-stone-700 text-white border-stone-600'
              }`}
            >
              {camEnabled ? <Video className="w-4.5 h-4.5" /> : <VideoOff className="w-4.5 h-4.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setCamEnabled(true);
                setFacingMode((m) => (m === 'user' ? 'environment' : 'user'));
              }}
              aria-label="反转视角"
              title="反转视角（切换前后镜头）"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors border shadow-xs ${
                facingMode === 'environment'
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white/90 text-stone-700 border-stone-200 hover:bg-white'
              }`}
            >
              <SwitchCamera className="w-4.5 h-4.5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            unlockVoicePlayback();
            setVoiceOn((v) => {
              const next = !v;
              if (!next) {
                stopLoadVoice();
                setIsLoadingVoice(false);
                setIsSpeaking(false);
              }
              return next;
            });
          }}
          aria-label={voiceOn ? '关闭日语语音' : '开启日语语音'}
          title={voiceOn ? '日语语音：开启' : '日语语音：已静音'}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors border shadow-xs ${
            voiceOn
              ? 'bg-white/90 text-stone-900 border-stone-300 hover:bg-white'
              : 'bg-stone-200 text-stone-500 border-stone-300'
          }`}
        >
          {voiceOn ? <Volume2 className="w-4.5 h-4.5" /> : <VolumeX className="w-4.5 h-4.5" />}
        </button>

        <button
          type="button"
          onClick={handleHangUp}
          aria-label="挂断通话"
          className="w-14 h-14 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
        >
          <PhoneOff className="w-6 h-6" />
        </button>

        <button
          type="button"
          onClick={() => {
            setCallMode((m) => {
              const next = m === 'video' ? 'audio' : 'video';
              if (next === 'video') setCamEnabled(true);
              return next;
            });
          }}
          aria-label={callMode === 'video' ? '切到语音通话' : '切到视频通话'}
          title={callMode === 'video' ? '切到语音通话' : '切到视频通话'}
          className="w-11 h-11 rounded-full bg-white/90 hover:bg-white text-stone-700 border border-stone-200 flex items-center justify-center transition-colors shadow-xs"
        >
          {callMode === 'video' ? <Phone className="w-4.5 h-4.5" /> : <Video className="w-4.5 h-4.5" />}
        </button>
      </div>
    </div>
  );
};
