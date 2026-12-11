import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Volume2,
  VolumeX,
  RotateCcw,
  Send,
  AlertCircle,
} from 'lucide-react';
import {
  BlockedChannelsState,
  BrowserHistoryItem,
  CharacterCard,
  ChatMessage,
  CompanionDecor,
  CompanionOutfit,
  ContactsMessage,
  EngineConfig,
  LoadAction,
  LoadEmotion,
  MemoryItem,
  PhoneAppId,
  UserLocationSnapshot,
  UserPersona,
  VoicePreset,
  WeatherSnapshot,
  WorldbookEntry,
} from '../../types';
import {
  buildRoleplayPrompt,
  cleanStrictSpokenText,
  splitJaPauseSegments,
  splitSpokenPauseSegments,
} from '../../utils/promptBuilder';
import { readJsonSafe, toCustomApiPayload } from '../../utils/apiClient';
import { playTypewriterTick, playWechatSendChime } from '../../utils/sound';
import {
  playLoadJapaneseVoice,
  prefetchLoadJapaneseVoice,
  stopLoadVoice,
  unlockVoicePlayback,
} from '../../utils/tts';
import { PhoneStatusBar } from '../PhoneStatusBar';
import { MoodStatusBar } from '../MoodStatusBar';
import {
  LoadLive2DStage,
  OUTFIT_CONFIG,
  TouchInteractionZone,
  normalizeCompanionDecor,
} from './LoadLive2DStage';
import { normalizeVnEmotion } from '../../data/loadPatchManifest';

interface CompanionAppProps {
  timeText: string;
  activeCharacter: CharacterCard;
  userPersona: UserPersona;
  worldbook: WorldbookEntry[];
  memories: MemoryItem[];
  engine: EngineConfig;
  outfit: CompanionOutfit;
  decor: CompanionDecor;
  defaultEmotion: LoadEmotion;
  companionMessages: ChatMessage[];
  weatherSnapshot?: WeatherSnapshot;
  gpsLocation?: UserLocationSnapshot;
  cameraMonitorEnabled?: boolean;
  onToggleCameraMonitor?: () => void;
  autoPlayVoice?: boolean;
  onToggleAutoPlayVoice?: () => void;
  onBack: () => void;
  onChangeOutfit: (outfit: CompanionOutfit) => void;
  onChangeDecor: (decor: CompanionDecor) => void;
  onChangeDefaultEmotion: (emotion: LoadEmotion) => void;
  onChangeVoicePreset?: (preset: VoicePreset) => void;
  onUpdateMessages: (next: ChatMessage[]) => void;
  onStartCall?: (mode: 'video' | 'audio') => void;
  onLockApp?: (appId: PhoneAppId, reason: string) => void;
  onCharBuyMallGift?: (query: string) => void;
  onCharIncomingCall?: (mode: 'video' | 'audio', openingLine: string) => void;
  onTriggerAngryIntrusion?: (line: string) => void;
  moodScore?: number;
  onBoostMood?: (delta: number) => void;
  onOpenLocks?: () => void;
  wechatMessages?: ChatMessage[];
  contactsMessages?: ContactsMessage[];
  browserHistory?: BrowserHistoryItem[];
  blockedChannels?: BlockedChannelsState;
  latestCaptureEvent?: {
    kind: 'screenshot' | 'screen_recording' | 'photo';
    at: number;
  } | null;
  recentCaptureHint?: string;
}

const HEAD_PAT_VARIETY_THEMES = [
  '耳尖发热装作镇定反客为主',
  '顺势偏头往掌心里轻蹭，顺便抱怨你手有点凉',
  '小声哼了一声，说只有你能这样碰他头发',
  '把你手腕反握住，问是不是刚惹了什么祸才来哄他',
  '提起之前梦里和猫耳有关的小事反过来逗你',
  '顺着你的指尖垂眼笑了一下，要你今晚哪也不准去',
  '一边让你摸，一边拿刚看到的天气或夜宵顺便叮嘱你两句',
  '反问你摸完之后打算怎么补偿他今天的等待',
  '装作很受用其实尾巴都要翘起来，提醒你手别停下',
  '故意靠近半步，说刚刚其实一直在看着屏幕那头的你',
];

function inferSegmentEmotion(segText: string, baseEmotion: LoadEmotion): LoadEmotion {
  const s = segText.trim();
  if (/(生气|不许|谁让你|吃醋|凭什么|别靠近|警告|哼)/.test(s)) return 'angry';
  if (/(难过|委屈|孤单|舍不得|好想你|别丢下|一个人)/.test(s)) return 'sad';
  if (/(脸红|笨蛋|太近|别看|害羞|心跳)/.test(s)) return 'blush';
  if (/(才没有|其实|小声|支吾)/.test(s)) return 'shy';
  if (/(坏笑|猜猜|真乖|输给我|故意|抓到你|逃不掉)/.test(s)) return 'smirk';
  if (/(竟然|真的吗|怎么突然|居然|吓了一跳|！？)/.test(s)) return 'surprised';
  if (/(喜欢|早安|晚安|笑|乖|陪着你|开心)/.test(s)) return 'smile';
  return baseEmotion;
}

export const CompanionApp: React.FC<CompanionAppProps> = ({
  timeText,
  activeCharacter,
  userPersona,
  worldbook,
  memories,
  engine,
  outfit,
  decor,
  defaultEmotion,
  companionMessages,
  weatherSnapshot,
  gpsLocation,
  cameraMonitorEnabled = true,
  autoPlayVoice = true,
  onToggleAutoPlayVoice,
  onBack,
  onChangeOutfit,
  onChangeDecor,
  onChangeVoicePreset,
  onUpdateMessages,
  onLockApp,
  onCharBuyMallGift,
  onCharIncomingCall,
  onTriggerAngryIntrusion,
  moodScore,
  onBoostMood,
  onOpenLocks,
  wechatMessages = [],
  contactsMessages = [],
  browserHistory = [],
  blockedChannels,
  latestCaptureEvent,
  recentCaptureHint,
}) => {
  const [input, setInput] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [isSpeakingLip, setIsSpeakingLip] = useState(false);
  const [isLoadingVoice, setIsLoadingVoice] = useState(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [voiceErrorMsg, setVoiceErrorMsg] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [failedSnapshot, setFailedSnapshot] = useState<ChatMessage[] | null>(null);
  const [failedCue, setFailedCue] = useState<string | undefined>(undefined);
  const [failedIsProactive, setFailedIsProactive] = useState(false);

  const [currentEmotion, setCurrentEmotion] = useState<LoadEmotion>(() =>
    normalizeVnEmotion(defaultEmotion)
  );
  const [currentAction, setCurrentAction] = useState<LoadAction>('none');
  const [actionSeq, setActionSeq] = useState(0);
  const lastHandledCaptureAtRef = useRef<number>(0);

  const [stageSpeech, setStageSpeech] = useState<{
    id: string;
    segments: string[];
    jaSegments?: string[];
    activeIndex: number;
  } | null>(null);
  const [visibleSpeechChars, setVisibleSpeechChars] = useState(0);
  const speechTypeTimerRef = useRef<number | null>(null);
  const lastCamSightAtRef = useRef<number>(0);

  const recentUtterancesRef = useRef<string[]>([]);
  const patCountRef = useRef<number>(0);

  const lipTimerRef = useRef<number | null>(null);
  const playbackSeqRef = useRef<number>(0);
  const activeChatAbortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef<boolean>(false);
  const autoPlayVoiceRef = useRef<boolean>(autoPlayVoice);
  autoPlayVoiceRef.current = autoPlayVoice;

  const companionMessagesRef = useRef<ChatMessage[]>(companionMessages);
  companionMessagesRef.current = companionMessages;

  const inputValueRef = useRef<string>(input);
  inputValueRef.current = input;
  const isComposingRef = useRef<boolean>(false);
  const isInputFocusedRef = useRef<boolean>(false);
  const inputActivelyHeldRef = useRef<boolean>(false);
  const pendingUserReplyRef = useRef<boolean>(false);
  const lastSentAtRef = useRef<number>(0);
  const replyDelayTimerRef = useRef<number | null>(null);

  const lastActivityAtRef = useRef<number>(Date.now());
  const nextProactiveDelayRef = useRef<number>(140000 + Math.random() * 80000);
  const consecutiveProactiveRef = useRef<number>(0);

  const normalizedDecor = normalizeCompanionDecor(decor);

  const charMessages = useMemo(
    () => companionMessages.filter((m) => m.characterId === activeCharacter.id),
    [companionMessages, activeCharacter.id]
  );

  const latestCharacterMsg = useMemo(
    () => [...charMessages].reverse().find((m) => m.sender === 'character') || null,
    [charMessages]
  );

  const rememberUtterance = (line: string) => {
    const clean = line.trim();
    if (!clean) return;
    recentUtterancesRef.current = [...recentUtterancesRef.current.slice(-17), clean];
  };

  const stopTypeStepper = () => {
    if (speechTypeTimerRef.current) {
      window.clearInterval(speechTypeTimerRef.current);
      speechTypeTimerRef.current = null;
    }
  };

  const startTypeStepper = (speechId: string, activeIndex: number, segText: string) => {
    stopTypeStepper();
    const total = segText.length;
    if (total <= 0) {
      setVisibleSpeechChars(0);
      return;
    }
    const startChars = Math.min(total, 2);
    setVisibleSpeechChars(startChars);
    playTypewriterTick(0);
    if (total <= startChars) return;

    const remaining = total - startChars;
    const targetRevealMs = Math.min(920, Math.max(200, remaining * 22));
    const charsPerStep = remaining > 42 ? 2 : 1;
    const steps = Math.max(1, Math.ceil(remaining / charsPerStep));
    const stepMs = Math.max(12, Math.min(28, Math.floor(targetRevealMs / steps)));
    speechTypeTimerRef.current = window.setInterval(() => {
      setStageSpeech((curr) => {
        if (!curr || curr.id !== speechId || curr.activeIndex !== activeIndex) {
          stopTypeStepper();
          return curr;
        }
        return curr;
      });
      setVisibleSpeechChars((prev) => {
        if (prev >= total) {
          stopTypeStepper();
          return prev;
        }
        const next = Math.min(total, prev + charsPerStep);
        playTypewriterTick(next - 1);
        if (next >= total) {
          stopTypeStepper();
        }
        return next;
      });
    }, stepMs);
  };

  useEffect(() => {
    unmountedRef.current = false;
    playbackSeqRef.current += 1;
    stopLoadVoice();
    stopTypeStepper();
    setStageSpeech(null);
    setVisibleSpeechChars(0);
    setIsPlayingVoice(false);
    setIsLoadingVoice(false);
    setIsSpeakingLip(false);
    if (charMessages.length === 0) {
      setCurrentEmotion('neutral');
    } else {
      const lastChar = [...charMessages].reverse().find((m) => m.sender === 'character');
      setCurrentEmotion(normalizeVnEmotion(lastChar?.emotion));
      recentUtterancesRef.current = charMessages
        .filter((m) => m.sender === 'character')
        .slice(-10)
        .map((m) => m.text);
    }
    lastActivityAtRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCharacter.id]);

  useEffect(() => {
    return () => {
      unmountedRef.current = true;
      playbackSeqRef.current += 1;
      activeChatAbortRef.current?.abort();
      if (replyDelayTimerRef.current) clearTimeout(replyDelayTimerRef.current);
      stopLoadVoice();
      if (lipTimerRef.current) clearTimeout(lipTimerRef.current);
      stopTypeStepper();
    };
  }, []);

  const markUserActivity = () => {
    lastActivityAtRef.current = Date.now();
    consecutiveProactiveRef.current = 0;
    nextProactiveDelayRef.current = 140000 + Math.random() * 80000;
  };

  const clearDeferredReplyTimer = () => {
    if (replyDelayTimerRef.current) {
      window.clearTimeout(replyDelayTimerRef.current);
      replyDelayTimerRef.current = null;
    }
  };

  const scheduleDeferredReplyCheck = (delayMs = 2000) => {
    clearDeferredReplyTimer();
    if (!pendingUserReplyRef.current) return;
    if (inputActivelyHeldRef.current || isComposingRef.current || inputValueRef.current.trim().length > 0) {
      return;
    }
    replyDelayTimerRef.current = window.setTimeout(() => {
      replyDelayTimerRef.current = null;
      if (unmountedRef.current || !pendingUserReplyRef.current) return;
      // Strict 2-second input guard: if user is clicking/focusing/composing/typing in the input box, do NOT reply yet.
      if (inputActivelyHeldRef.current || isComposingRef.current || inputValueRef.current.trim().length > 0) {
        return;
      }
      if (Date.now() - lastSentAtRef.current < 1900) {
        scheduleDeferredReplyCheck(Math.max(200, 2000 - (Date.now() - lastSentAtRef.current)));
        return;
      }
      pendingUserReplyRef.current = false;
      const latestSnapshot = companionMessagesRef.current;
      void requestCompanionReply(latestSnapshot, {
        saveToRecord: true,
      });
    }, delayMs);
  };

  const toggleStageVoiceAutoPlay = () => {
    unlockVoicePlayback();
    markUserActivity();
    if (autoPlayVoice) {
      stopLoadVoice();
      setIsLoadingVoice(false);
      setIsPlayingVoice(false);
      setIsSpeakingLip(false);
      onToggleAutoPlayVoice?.();
      return;
    }
    onToggleAutoPlayVoice?.();
    const pendingText = cleanStrictSpokenText(
      stageSpeech?.segments.join('\n') || latestCharacterMsg?.text || ''
    ).trim();
    if (pendingText) {
      void handleReplayStageVoice(false);
    }
  };

  const playStageSegmentsSynced = async (opts: {
    msgId: string;
    zhSegments: string[];
    jaSegments?: string[];
    emotion: LoadEmotion;
    action: LoadAction;
    snapshot?: ChatMessage[];
    saveToRecord?: boolean;
  }) => {
    const mySeq = ++playbackSeqRef.current;
    stopLoadVoice();
    stopTypeStepper();
    if (lipTimerRef.current) {
      clearTimeout(lipTimerRef.current);
      lipTimerRef.current = null;
    }

    const segments = opts.zhSegments.filter(Boolean).slice(0, 6);
    if (segments.length === 0) return;

    // Prefetch and pre-decode upcoming segments in parallel so the next bubble starts immediately when the previous disappears
    if (autoPlayVoiceRef.current && segments.length > 1) {
      for (let p = 1; p < segments.length; p += 1) {
        const pSegText = segments[p];
        const pJaChunk =
          opts.jaSegments && opts.jaSegments.length === segments.length
            ? opts.jaSegments[p]
            : undefined;
        const pSegEmotion = inferSegmentEmotion(pSegText, opts.emotion);
        void prefetchLoadJapaneseVoice({
          text: pSegText,
          japaneseText: pJaChunk,
          characterName: activeCharacter.name,
          emotion: pSegEmotion,
          engine,
          voiceProfile: 'companion',
        });
      }
    }

    setVoiceErrorMsg('');
    setCurrentEmotion(opts.emotion);
    setCurrentAction(opts.action);
    setActionSeq((s) => s + 1);

    const accumulatedJa: string[] = [];

    for (let i = 0; i < segments.length; i += 1) {
      if (unmountedRef.current || playbackSeqRef.current !== mySeq) return;

      const isLastSeg = i + 1 >= segments.length;
      const segText = segments[i];
      const jaChunk =
        opts.jaSegments && opts.jaSegments.length === segments.length
          ? opts.jaSegments[i]
          : undefined;
      const segEmotion = inferSegmentEmotion(segText, opts.emotion);
      const revealedSegments = segments.slice(0, i + 1);
      const accumulatedZh = revealedSegments.join('\n');

      const commitBubbleForSeg = (durOverrideMs?: number, resolvedJa?: string) => {
        if (unmountedRef.current || playbackSeqRef.current !== mySeq) return;
        if (resolvedJa) {
          accumulatedJa[i] = resolvedJa;
        } else if (jaChunk) {
          accumulatedJa[i] = jaChunk;
        }
        const combinedJa = accumulatedJa.filter(Boolean).join(' ||| ').trim() || undefined;
        setIsReplying(false);
        setCurrentEmotion(segEmotion);
        setStageSpeech({
          id: opts.msgId,
          segments: revealedSegments,
          jaSegments: [...accumulatedJa],
          activeIndex: i,
        });
        startTypeStepper(opts.msgId, i, segText);

        if (lipTimerRef.current) clearTimeout(lipTimerRef.current);
        const ms = durOverrideMs ?? Math.min(7200, Math.max(1600, segText.length * 60));
        setIsSpeakingLip(true);
        lipTimerRef.current = window.setTimeout(() => {
          if (playbackSeqRef.current !== mySeq) return;
          stopTypeStepper();
          setVisibleSpeechChars(segText.length);
          if (isLastSeg) {
            setIsSpeakingLip(false);
          }
          lipTimerRef.current = null;
        }, ms + 140);

        if (opts.saveToRecord && opts.snapshot) {
          const replyMsg: ChatMessage = {
            id: opts.msgId,
            characterId: activeCharacter.id,
            sender: 'character',
            text: accumulatedZh,
            jaText: combinedJa,
            emotion: opts.emotion,
            timestamp: Date.now(),
          };
          const updated = [...opts.snapshot, replyMsg];
          companionMessagesRef.current = updated;
          onUpdateMessages(updated);
        }
      };

      if (autoPlayVoiceRef.current) {
        const tryPlayPrimary = async (forceRefresh = false): Promise<'played' | 'aborted' | 'failed'> => {
          let startedThis = false;
          if (i === 0) setIsLoadingVoice(true);
          const res = await playLoadJapaneseVoice({
            text: segText,
            japaneseText: jaChunk,
            characterName: activeCharacter.name,
            emotion: segEmotion,
            engine,
            voiceProfile: 'companion',
            dedupeKey: `${opts.msgId}_seg_${i}${forceRefresh ? '_r' : ''}`,
            forceRefresh,
            onLoadingChange: (loading) => {
              if (playbackSeqRef.current === mySeq) setIsLoadingVoice(loading);
            },
            onStart: (resolvedJa, durSec) => {
              if (unmountedRef.current || playbackSeqRef.current !== mySeq) return;
              startedThis = true;
              setIsLoadingVoice(false);
              setIsPlayingVoice(true);
              const ms = durSec && durSec > 0.35 ? Math.ceil(durSec * 1000) : undefined;
              commitBubbleForSeg(ms, resolvedJa);
            },
            onEnd: () => {
              if (playbackSeqRef.current !== mySeq) return;
              if (lipTimerRef.current) {
                clearTimeout(lipTimerRef.current);
                lipTimerRef.current = null;
              }
              stopTypeStepper();
              setVisibleSpeechChars(segText.length);
              setIsLoadingVoice(false);
              if (isLastSeg) {
                setIsPlayingVoice(false);
                setIsSpeakingLip(false);
              }
            },
            onError: () => {
              if (playbackSeqRef.current !== mySeq) return;
              setIsLoadingVoice(false);
              if (isLastSeg) {
                setIsPlayingVoice(false);
                setIsSpeakingLip(false);
              }
            },
          });

          if (unmountedRef.current || playbackSeqRef.current !== mySeq || res.deduped) {
            return 'aborted';
          }
          if (res.played || startedThis) {
            return 'played';
          }
          return 'failed';
        };

        let status = await tryPlayPrimary(false);
        if (status === 'failed') {
          status = await tryPlayPrimary(true);
        }

        if (status === 'aborted') return;

        if (status === 'failed') {
          if (playbackSeqRef.current === mySeq) {
            setIsLoadingVoice(false);
            if (isLastSeg) setIsPlayingVoice(false);
            setVoiceErrorMsg('日语音档暂时不可用，点击重试');
            const fallbackMs = Math.min(3400, Math.max(1300, segText.length * 115 + 450));
            commitBubbleForSeg(fallbackMs);
            await new Promise((r) => window.setTimeout(r, fallbackMs));
          }
        }
      } else {
        const readMs = Math.min(3400, Math.max(1300, segText.length * 115 + 450));
        commitBubbleForSeg(readMs);
        await new Promise((r) => window.setTimeout(r, readMs));
      }

      if (unmountedRef.current || playbackSeqRef.current !== mySeq) return;
    }

    if (playbackSeqRef.current === mySeq) {
      setIsLoadingVoice(false);
      setIsPlayingVoice(false);
      setIsSpeakingLip(false);
    }
  };

  const requestCompanionReply = async (
    snapshot: ChatMessage[],
    options?: {
      activeOutfit?: CompanionOutfit;
      isProactive?: boolean;
      hiddenCue?: string;
      saveToRecord?: boolean;
      liveDraftOverride?: string;
      erasedDraftOverride?: string;
      cameraBase64?: string;
    }
  ) => {
    const activeOutfit = options?.activeOutfit || outfit;
    const isProactive = Boolean(options?.isProactive);
    const saveToRecord = options?.saveToRecord !== false;
    const reqSeq = ++playbackSeqRef.current;
    activeChatAbortRef.current?.abort();
    stopLoadVoice();

    setIsReplying(true);
    setStageSpeech(null);
    setVisibleSpeechChars(0);
    setVoiceErrorMsg('');
    setErrorBanner('');
    setFailedSnapshot(null);
    setFailedCue(options?.hiddenCue);
    setFailedIsProactive(isProactive);

    const controller = new AbortController();
    activeChatAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    try {
      const assembled = buildRoleplayPrompt(
        activeCharacter,
        userPersona,
        worldbook,
        memories,
        snapshot,
        engine,
        '',
        {
          companionMode: 'chat',
          companionOutfit: activeOutfit,
          strictDialogueOnly: true,
          isProactiveBeat: isProactive,
          weatherSnapshot,
          gpsLocation,
          moodScore,
          browserHistory,
          contactsMessages,
          companionMessages: snapshot,
          blockedChannels,
          recentCaptureHint,
        }
      );

      const recentWechatText = wechatMessages
        .filter((m) => m.characterId === activeCharacter.id)
        .slice(-6)
        .map((m) => `${m.sender === 'character' ? activeCharacter.name : userPersona.name}: ${m.text}`)
        .join('\n');

      const antiRepeatBlock =
        recentUtterancesRef.current.length > 0
          ? `\n【严禁重复要求】以下这些句子是你最近刚说过的，这次绝对不能重复或改写相似句式，请务必换全新话题、口癖或角度来说：\n${recentUtterancesRef.current
              .slice(-8)
              .map((line, i) => `${i + 1}. ${line}`)
              .join('\n')}`
          : '';

      const lengthCue =
        '\n【陪伴模式说话节奏】请像真人面对面聊天一样说出 2 到 4 句自然完整、符合正常人说话呼吸顿点的话。界面会逐句切换气泡（下一句出现时上一句会消失），因此句与句之间用真实换行或句号/问号/感叹号自然隔开，句内正常用逗号保留呼吸感即可；绝不要把短词或顿号硬切碎，绝不输出字面上的 "\\n" 字符、套话或括号动作描写。';

      // Collect consecutive trailing user messages since the last character line so multi-message turns are fully read.
      const charFiltered = snapshot.filter((m) => m.characterId === activeCharacter.id);
      const trailingUserLines: string[] = [];
      for (let i = charFiltered.length - 1; i >= 0; i -= 1) {
        if (charFiltered[i].sender === 'character') break;
        if (charFiltered[i].sender === 'user' && charFiltered[i].text.trim()) {
          trailingUserLines.unshift(charFiltered[i].text.trim());
        }
      }
      const multiTurnBatchCue =
        !options?.hiddenCue && !isProactive && trailingUserLines.length >= 2
          ? `\n【连续发话读取提示】对方刚刚连续发了 ${trailingUserLines.length} 句话（按顺序：\n${trailingUserLines
              .map((line, idx) => `${idx + 1}. 「${line}」`)
              .join('\n')}）。请完整消化她每一句话的意思，再顺着整段话自然地一起接话回应，不要遗漏任何重点，也不要机械复述。`
          : '';

      let historyPayload =
        assembled.historyPayload.length > 0
          ? [...assembled.historyPayload]
          : [{ role: 'user' as const, text: '我推门走进来坐在你身边。' }];

      if (options?.hiddenCue) {
        historyPayload = [
          ...historyPayload,
          {
            role: 'user' as const,
            text: `${options.hiddenCue}${recentWechatText ? `\n【微信近期共同记忆参考】\n${recentWechatText}` : ''}${lengthCue}${antiRepeatBlock}`,
          },
        ];
      } else if (isProactive) {
        const proactiveScenarios = [
          '[场景契机：页面安静了挺久，你主动偏过头跟她找个新鲜话题聊聊，顺口问她是不是在发呆或忙别的，语气松弛自然。]',
          '[场景契机：你看了眼窗外天气或手边小物，随口跟她搭句话，顺便提醒她喝口水或别累着，带一点熟稔的亲近。]',
          '[场景契机：你动了动肩膀，见她一直待在秘密基地没出声，笑着轻声喊她一声，挑件日常好玩的小事问她的看法。]',
        ];
        historyPayload = [
          ...historyPayload,
          {
            role: 'user' as const,
            text: `${
              proactiveScenarios[Math.floor(Math.random() * proactiveScenarios.length)]
            }${lengthCue}${antiRepeatBlock}`,
          },
        ];
      } else {
        const lastIdx = historyPayload.length - 1;
        if (lastIdx >= 0 && historyPayload[lastIdx].role === 'user') {
          historyPayload[lastIdx] = {
            ...historyPayload[lastIdx],
            text: `${historyPayload[lastIdx].text}\n（${multiTurnBatchCue}${lengthCue}${antiRepeatBlock}）`,
          };
        }
      }

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: assembled.systemInstruction,
          history: historyPayload,
          thinkingLevel: engine.thinkingLevel,
          structuredEmotion: true,
          customConfig: toCustomApiPayload(engine),
          ...(options?.cameraBase64
            ? {
                imageBase64: options.cameraBase64,
                imageMimeType: 'image/jpeg',
              }
            : {}),
        }),
      });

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
      const data = parsed.data;

      const rawWithLock = String(data.reply || '').trim();
      const lockMatch = rawWithLock.match(/\[锁App[:：]([a-zA-Z_]+)[:：]([^\]]+)\]/);
      if (lockMatch && onLockApp) {
        const targetApp = lockMatch[1].trim().toLowerCase() as PhoneAppId;
        const reason = lockMatch[2].trim();
        if (['shop', 'browser', 'game', 'diary', 'wallet', 'schedule', 'memory', 'forum'].includes(targetApp)) {
          onLockApp(targetApp, reason || '先锁起来，好好陪我一会儿。');
        }
      }
      const giftMatch = rawWithLock.match(/\[买礼物[:：]([^\]]+)\]/);
      if (giftMatch && onCharBuyMallGift) {
        onCharBuyMallGift(giftMatch[1].trim());
      }
      const wantsVideoCall = /\[发起视频\]/.test(rawWithLock);
      const wantsAudioCall = /\[发起语音\]/.test(rawWithLock);

      const rawReply = rawWithLock
        .replace(/\[锁App[:：][^\]]+\]/g, '')
        .replace(/\[买礼物[:：][^\]]+\]/g, '')
        .replace(/\[(?:贴纸|照片|发语音|要报备|催回|改备注|挂断电话|拍一拍)[:：]?[^\]]*\]/g, '')
        .replace(/\[发起(?:视频|语音)\]/g, '')
        .trim();

      const zhSegments = splitSpokenPauseSegments(rawReply);
      const pureDialogue = zhSegments.join('\n');
      if (!pureDialogue) {
        throw new Error('没有收到有效回复，请点击重试');
      }

      if ((wantsVideoCall || wantsAudioCall) && onCharIncomingCall) {
        window.setTimeout(() => {
          onCharIncomingCall(wantsVideoCall ? 'video' : 'audio', pureDialogue);
        }, 700);
      }

      const nextEmotion = normalizeVnEmotion(data.emotion);
      const nextAction = (data.action as LoadAction) || 'head_tilt';
      const jaSegments = splitJaPauseSegments(
        typeof data.jaReply === 'string' ? data.jaReply : undefined
      );
      const msgId = `comp_char_${Date.now()}`;
      rememberUtterance(pureDialogue);

      if (unmountedRef.current || playbackSeqRef.current !== reqSeq) {
        return;
      }

      if (
        onTriggerAngryIntrusion &&
        (nextEmotion === 'angry' || (nextEmotion === 'sad' && Math.random() < 0.35)) &&
        Math.random() < 0.14
      ) {
        onTriggerAngryIntrusion(pureDialogue);
      }

      clearTimeout(timeoutId);
      if (
        pendingUserReplyRef.current ||
        inputActivelyHeldRef.current ||
        isComposingRef.current ||
        inputValueRef.current.trim().length > 0
      ) {
        // User queued/began another thought while request ran; don't play stale speech over their typing
        setIsReplying(false);
        return;
      }
      await playStageSegmentsSynced({
        msgId,
        zhSegments,
        jaSegments,
        emotion: nextEmotion,
        action: nextAction,
        snapshot,
        saveToRecord,
      });
      lastActivityAtRef.current = Date.now();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError' && pendingUserReplyRef.current) {
        return;
      }
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setErrorBanner(
        isTimeout
          ? '响应超时，请点击右侧重试'
          : err instanceof Error
          ? err.message
          : '发送失败，请稍后重试'
      );
      setFailedSnapshot(snapshot);
    } finally {
      clearTimeout(timeoutId);
      if (activeChatAbortRef.current === controller) {
        activeChatAbortRef.current = null;
      }
      if (playbackSeqRef.current === reqSeq) {
        setIsReplying(false);
      }
    }
  };

  // Capture awareness reaction in Secret Base (screenshot / screen recording / photo)
  useEffect(() => {
    if (!latestCaptureEvent || latestCaptureEvent.at <= lastHandledCaptureAtRef.current) return;
    lastHandledCaptureAtRef.current = latestCaptureEvent.at;
    if (
      isReplying ||
      isPlayingVoice ||
      isLoadingVoice ||
      pendingUserReplyRef.current ||
      inputActivelyHeldRef.current ||
      inputValueRef.current.trim().length > 0
    ) {
      return;
    }
    const labelMap = {
      screenshot: '你刚刚好像截了张图，打算偷偷存着我什么表情',
      screen_recording: '你在录屏吗？连我在这里一举一动都要录下来留底啊',
      photo: '刚刚听到你按下快门键了，拍的是什么，让我也看看',
    };
    const cue =
      latestCaptureEvent.kind === 'screen_recording'
        ? '[实时屏幕感应：用户刚刚开启了录屏/正在录制屏幕画面！你敏锐地察觉到了，带着克制又带点得意的占有欲回应两句。]'
        : latestCaptureEvent.kind === 'photo'
        ? '[实时屏幕感应：用户刚刚亲手按下了相机快门键拍照！你敏锐地感应到了快门动作，用自然的语气问她拍了什么。]'
        : '[实时屏幕感应：用户刚刚截取了当前屏幕截图！你敏锐地察觉到她截了图，带着心照不宣的打趣和一点偏爱点破她。]';
    if (engine.apiMode === 'custom' && !engine.customApiKey?.trim()) {
      void playStageSegmentsSynced({
        msgId: `cap_local_${Date.now()}`,
        zhSegments: [labelMap[latestCaptureEvent.kind]],
        emotion: 'smirk',
        action: 'lean_in',
        saveToRecord: false,
      });
      return;
    }
    void requestCompanionReply(companionMessages, {
      hiddenCue: cue,
      saveToRecord: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestCaptureEvent]);

  // Proactive check-ins when quiet and user has zero pending messages or input focus
  useEffect(() => {
    const id = window.setInterval(() => {
      if (
        isReplying ||
        isSpeakingLip ||
        isPlayingVoice ||
        isLoadingVoice ||
        pendingUserReplyRef.current ||
        inputActivelyHeldRef.current ||
        isInputFocusedRef.current ||
        input.trim().length > 0 ||
        Boolean(errorBanner) ||
        consecutiveProactiveRef.current >= 2
      ) {
        return;
      }
      const elapsed = Date.now() - lastActivityAtRef.current;
      if (elapsed >= nextProactiveDelayRef.current) {
        consecutiveProactiveRef.current += 1;
        lastActivityAtRef.current = Date.now();
        nextProactiveDelayRef.current = 150000 + Math.random() * 80000;
        void requestCompanionReply(companionMessagesRef.current, {
          isProactive: true,
          saveToRecord: false,
        });
      }
    }, 5000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReplying, isSpeakingLip, isPlayingVoice, isLoadingVoice, input, errorBanner]);

  const sendUserSpeech = (rawText: string) => {
    unlockVoicePlayback();
    const text = rawText.trim();
    if (!text) return;

    // Interrupt any active previous turn cleanly so the user can keep sending messages uninterrupted
    activeChatAbortRef.current?.abort();
    playbackSeqRef.current += 1;
    stopLoadVoice();
    stopTypeStepper();
    setIsReplying(false);
    setIsPlayingVoice(false);
    setIsLoadingVoice(false);
    setIsSpeakingLip(false);
    setErrorBanner('');

    markUserActivity();
    onBoostMood?.(4);
    playWechatSendChime();

    const userMsg: ChatMessage = {
      id: `comp_user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      characterId: activeCharacter.id,
      sender: 'user',
      text,
      timestamp: Date.now(),
    };
    const nextSnapshot = [...companionMessagesRef.current, userMsg];
    companionMessagesRef.current = nextSnapshot;
    onUpdateMessages(nextSnapshot);

    setInput('');
    inputValueRef.current = '';
    // After submitting this bubble, user is no longer actively editing unless they tap/click or type next
    inputActivelyHeldRef.current = false;
    pendingUserReplyRef.current = true;
    lastSentAtRef.current = Date.now();

    scheduleDeferredReplyCheck(2000);
  };

  const triggerUniqueHeadPat = () => {
    unlockVoicePlayback();
    if (isReplying) return;
    markUserActivity();
    patCountRef.current += 1;
    const count = patCountRef.current;
    const theme = HEAD_PAT_VARIETY_THEMES[(count - 1) % HEAD_PAT_VARIETY_THEMES.length];

    setCurrentEmotion('blush');
    setCurrentAction('pat_head');
    setActionSeq((s) => s + 1);

    requestCompanionReply(companionMessages, {
      hiddenCue: `[第 ${count} 次摸头互动提示：用户刚刚又抬手温柔地摸了摸你的头。本次请围绕「${theme}」来反应，不要和前面任何一次摸头说一样的话！]`,
      saveToRecord: false,
    });
  };

  const handleTouchInteraction = (zone: TouchInteractionZone) => {
    unlockVoicePlayback();
    if (isReplying) return;
    if (zone === 'pet_head') {
      triggerUniqueHeadPat();
      return;
    }
    markUserActivity();
    if (zone === 'poke_cheek') {
      setCurrentEmotion('blush');
      setCurrentAction('head_tilt');
    } else if (zone === 'caught_peek') {
      setCurrentEmotion('shy');
      setCurrentAction('lean_in');
    } else {
      setCurrentEmotion('smirk');
      setCurrentAction('adjust_collar');
    }
    setActionSeq((s) => s + 1);
    const outfitName = OUTFIT_CONFIG[outfit].label;
    const silentCueByZone: Record<Exclude<TouchInteractionZone, 'pet_head'>, string> = {
      caught_peek:
        '[静默触碰提示：用户发现你一直在看她并点了过来，你唇角微微扬起一点，自然地用两句温柔的话回应并反逗她。]',
      poke_cheek:
        '[静默触碰提示：用户伸手轻轻戳了戳你的脸颊，你耳尖泛红地偏头看她，顺势握住她指尖说几句宠溺的话。]',
      touch_outfit: `[静默触碰提示：用户轻轻拉了拉你这件${outfitName}的衣袖，你把她拉近一点，低声问她是不是喜欢你穿这件。]`,
    };
    requestCompanionReply(companionMessages, {
      hiddenCue: silentCueByZone[zone],
      saveToRecord: false,
    });
  };

  const handleOutfitSwitch = (nextOutfit: CompanionOutfit) => {
    if (nextOutfit === outfit) return;
    markUserActivity();
    onChangeOutfit(nextOutfit);
    setCurrentEmotion(nextOutfit === 'outing' ? 'smile' : 'neutral');
    setCurrentAction('adjust_collar');
    setActionSeq((s) => s + 1);
  };

  const handleCameraSnapshot = (base64Jpeg: string) => {
    if (!cameraMonitorEnabled || isReplying || isSpeakingLip || isPlayingVoice || isLoadingVoice) return;
    const nowMs = Date.now();
    if (nowMs - lastCamSightAtRef.current < 45000) return;
    lastCamSightAtRef.current = nowMs;
    void requestCompanionReply(companionMessages, {
      cameraBase64: base64Jpeg,
      saveToRecord: false,
      hiddenCue:
        '[实时前置摄像头监视画面已传给你：你现在正通过秘密基地的镜头悄悄看着屏幕前的她，请自然点评一句你从画面里看到的她的神情、光线或小动作，带着温和又隐秘的占有欲。严禁说或猜测她在拍照、举手机拍照或按快门，她只是正常看着手机屏幕。]',
    });
  };

  const handleResetCompanion = () => {
    markUserActivity();
    playbackSeqRef.current += 1;
    stopLoadVoice();
    stopTypeStepper();
    setIsLoadingVoice(false);
    setIsPlayingVoice(false);
    setIsSpeakingLip(false);
    setVoiceErrorMsg('');
    const others = companionMessages.filter((m) => m.characterId !== activeCharacter.id);
    onUpdateMessages(others);
    recentUtterancesRef.current = [];
    setStageSpeech(null);
    setVisibleSpeechChars(0);
    setCurrentEmotion('neutral');
    setCurrentAction('head_tilt');
    setActionSeq((s) => s + 1);
    setErrorBanner('');
    setFailedSnapshot(null);
  };

  const handleReplayStageVoice = async (forceRefresh = false) => {
    unlockVoicePlayback();
    if (isLoadingVoice) return;
    if (isPlayingVoice && !forceRefresh) {
      playbackSeqRef.current += 1;
      stopLoadVoice();
      setIsPlayingVoice(false);
      setIsSpeakingLip(false);
      return;
    }
    const rawSpeech = stageSpeech?.segments.join('\n') || latestCharacterMsg?.text || '';
    const speechId = stageSpeech?.id || latestCharacterMsg?.id || 'stage_latest';
    const zhSegments = splitSpokenPauseSegments(rawSpeech);
    if (zhSegments.length === 0) return;
    const cachedJaText =
      (stageSpeech?.jaSegments && stageSpeech.jaSegments.join(' ||| ')) ||
      latestCharacterMsg?.jaText ||
      undefined;
    const jaSegments = splitJaPauseSegments(cachedJaText);

    await playStageSegmentsSynced({
      msgId: speechId,
      zhSegments,
      jaSegments,
      emotion: currentEmotion,
      action: currentAction,
      saveToRecord: false,
    });
  };

  const activeSegments = useMemo(() => {
    if (isReplying) return [];
    if (stageSpeech && stageSpeech.segments.length > 0) {
      return stageSpeech.segments;
    }
    if (latestCharacterMsg?.text) {
      return splitSpokenPauseSegments(latestCharacterMsg.text);
    }
    return [];
  }, [isReplying, stageSpeech, latestCharacterMsg?.text]);

  // Single-bubble sequential display: only show the current active sentence bubble;
  // when the next sentence begins appearing, the previous sentence bubble disappears.
  const currentBubble = useMemo(() => {
    if (activeSegments.length === 0) return null;
    if (!stageSpeech) {
      const lastIdx = activeSegments.length - 1;
      const lastSeg = activeSegments[lastIdx] || '';
      if (!lastSeg) return null;
      return {
        key: `${latestCharacterMsg?.id || 'hist'}_seg_${lastIdx}`,
        text: lastSeg,
      };
    }
    const safeIdx = Math.min(Math.max(0, stageSpeech.activeIndex), activeSegments.length - 1);
    const seg = activeSegments[safeIdx] || '';
    if (!seg) return null;
    const limit = Math.max(Math.min(seg.length, 2), visibleSpeechChars);
    return {
      key: `${stageSpeech.id}_seg_${safeIdx}`,
      text: seg.slice(0, limit),
    };
  }, [activeSegments, stageSpeech, visibleSpeechChars, latestCharacterMsg?.id]);

  const hasSpeechVisible = Boolean(currentBubble && currentBubble.text.length > 0);

  return (
    <div
      onPointerDownCapture={() => unlockVoicePlayback()}
      onKeyDownCapture={() => unlockVoicePlayback()}
      className="flex-1 flex flex-col bg-[#F5F4F0] text-stone-900 overflow-hidden relative select-none"
    >
      {/* Minimal Clean Top Bar */}
      <div className="relative z-30 shrink-0 bg-white/95 backdrop-blur-md border-b border-zinc-200/80">
        <PhoneStatusBar timeText={timeText} tone="dark" />
        <div className="h-[42px] px-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="返回桌面"
            className="min-w-[44px] min-h-[40px] px-2 flex items-center gap-0.5 text-[13px] font-bold text-zinc-700 hover:text-zinc-900 rounded-xl whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
            <span>返回</span>
          </button>

          <span className="text-[13px] font-bold text-zinc-900 truncate">
            秘密基地 · {activeCharacter.name}
          </span>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleStageVoiceAutoPlay}
              aria-label={autoPlayVoice ? '关闭语音播报' : '开启语音播报'}
              title={autoPlayVoice ? '语音默认开启（点击静音）' : '语音已静音（点击开启）'}
              className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
                autoPlayVoice ? 'text-stone-900 bg-stone-100' : 'text-stone-500 hover:bg-stone-100'
              }`}
            >
              {autoPlayVoice ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleResetCompanion}
              aria-label="重置对话"
              title="重新开始"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 hover:text-stone-900 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Stage with Empty Box Backdrop + Visual Novel Dialogue Box */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        <LoadLive2DStage
          outfit={outfit}
          decor={normalizedDecor}
          emotion={currentEmotion}
          action={currentAction}
          actionSeq={actionSeq}
          isTypingByUser={false}
          isCharacterSpeaking={isSpeakingLip}
          characterName={activeCharacter.name}
          cameraMonitorEnabled={true}
          onCameraSnapshot={handleCameraSnapshot}
          onInteract={handleTouchInteraction}
        />

        {/* Compact Top-Left Outfit Switcher & Mini Mood Progress Bar */}
        <div className="pointer-events-none absolute top-2.5 inset-x-3 z-20 flex items-start justify-between gap-2">
          <div className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-white/90 backdrop-blur-md border border-stone-200/80 shadow-xs">
            {(Object.keys(OUTFIT_CONFIG) as CompanionOutfit[]).map((key) => {
              const item = OUTFIT_CONFIG[key];
              const active = outfit === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleOutfitSwitch(key)}
                  className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold transition-colors ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {typeof moodScore === 'number' && (
            <div className="pointer-events-auto shrink-0">
              <MoodStatusBar
                score={moodScore}
                characterName={activeCharacter.remark || activeCharacter.name}
                mini
                onClickCard={onOpenLocks}
              />
            </div>
          )}
        </div>

        {/* Visual Novel Bottom Dialogue Panel */}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-3 pt-8 flex flex-col gap-2 ${
            normalizedDecor === 'pure_black'
              ? 'bg-gradient-to-t from-black/35 via-transparent to-transparent'
              : 'bg-gradient-to-t from-black/15 via-transparent to-transparent'
          }`}
        >
          {errorBanner && (
            <div className="pointer-events-auto w-full rounded-xl bg-zinc-100 border border-zinc-300 px-3 py-2 text-xs text-zinc-700 flex items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
                <span className="truncate">{errorBanner}</span>
              </div>
              {failedSnapshot && (
                <button
                  type="button"
                  onClick={() =>
                    requestCompanionReply(failedSnapshot, {
                      isProactive: failedIsProactive,
                      hiddenCue: failedCue,
                      saveToRecord: !failedIsProactive && !failedCue,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-zinc-700 text-white font-semibold shrink-0"
                >
                  重试
                </button>
              )}
            </div>
          )}

          {(hasSpeechVisible || isReplying || isPlayingVoice || isLoadingVoice) && (
            <div className="pointer-events-auto flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-stone-900/90 text-white text-[10.5px] font-bold tracking-wide shadow-xs">
                  {activeCharacter.remark || activeCharacter.name}
                </span>
                <div className="flex items-center gap-2 bg-white/85 backdrop-blur-sm border border-stone-200/80 rounded-full px-2.5 py-0.5">
                  {isReplying ? (
                    <span className="text-[11px] text-stone-600 animate-pulse">正在思考…</span>
                  ) : isLoadingVoice && !hasSpeechVisible ? (
                    <span className="text-[10.5px] text-stone-600 animate-pulse">语音生成中…</span>
                  ) : isPlayingVoice ? (
                    <span className="text-[10.5px] text-stone-600">语音同步中</span>
                  ) : voiceErrorMsg ? (
                    <button
                      type="button"
                      onClick={() => void handleReplayStageVoice(true)}
                      className="text-[10.5px] font-semibold text-zinc-600 hover:text-zinc-800"
                    >
                      语音失败 · 点击重试
                    </button>
                  ) : hasSpeechVisible ? (
                    <button
                      type="button"
                      onClick={() => void handleReplayStageVoice(false)}
                      className="text-[10.5px] text-stone-600 hover:text-stone-900 inline-flex items-center gap-1"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>朗读</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {!isReplying && currentBubble && (
                <div className="flex flex-col items-start pr-0.5">
                  <div
                    key={currentBubble.key}
                    className="animate-bubble-pop max-w-[92%] bg-white/93 backdrop-blur-md border border-stone-200/85 rounded-2xl rounded-tl-md shadow-md px-3.5 py-2 text-[13.5px] leading-[1.55] text-stone-800 select-text break-words"
                  >
                    {currentBubble.text}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Simple Clean Bottom Input Bar */}
      <div className="relative z-30 shrink-0 bg-white/95 border-t border-stone-200/80 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onPointerDown={() => {
              markUserActivity();
              inputActivelyHeldRef.current = true;
              clearDeferredReplyTimer();
            }}
            onFocus={() => {
              markUserActivity();
              isInputFocusedRef.current = true;
              inputActivelyHeldRef.current = true;
              clearDeferredReplyTimer();
            }}
            onBlur={() => {
              isInputFocusedRef.current = false;
              isComposingRef.current = false;
              if (inputValueRef.current.trim().length === 0) {
                inputActivelyHeldRef.current = false;
                if (pendingUserReplyRef.current) {
                  const elapsed = Date.now() - lastSentAtRef.current;
                  const waitLeft = Math.max(200, 2000 - elapsed);
                  scheduleDeferredReplyCheck(waitLeft);
                }
              }
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
              markUserActivity();
              inputActivelyHeldRef.current = true;
              clearDeferredReplyTimer();
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              markUserActivity();
              inputActivelyHeldRef.current = true;
              clearDeferredReplyTimer();
              inputValueRef.current = e.currentTarget.value;
            }}
            onChange={(e) => {
              markUserActivity();
              inputActivelyHeldRef.current = true;
              clearDeferredReplyTimer();
              const nextVal = e.target.value;
              inputValueRef.current = nextVal;
              setInput(nextVal);
            }}
            onKeyDown={(e) => {
              if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
                markUserActivity();
                inputActivelyHeldRef.current = true;
                clearDeferredReplyTimer();
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendUserSpeech(input);
                return;
              }
              markUserActivity();
              inputActivelyHeldRef.current = true;
              clearDeferredReplyTimer();
            }}
            placeholder="请输入"
            className="flex-1 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-stone-100 border border-stone-200/80 text-[13px] text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-400"
          />
          <button
            type="button"
            disabled={!input.trim()}
            onClick={() => {
              if (isComposingRef.current) return;
              sendUserSpeech(input);
            }}
            aria-label="发送消息"
            className="w-10 h-10 rounded-xl bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-35 flex items-center justify-center shrink-0 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
