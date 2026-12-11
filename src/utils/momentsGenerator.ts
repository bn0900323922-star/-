import {
  CharacterCard,
  ChatMessage,
  CompanionOutfit,
  EngineConfig,
  MemoryItem,
  MomentsPost,
  UserLocationSnapshot,
  UserPersona,
  WeatherSnapshot,
  WishItem,
} from '../types';
import { readJsonSafe, toCustomApiPayload } from './apiClient';

interface PhotoPlanPayload {
  visualMode: 'load_scene' | 'still_life';
  sceneTitle: string;
  scenePromptEn: string;
  sceneDetailsZh: string;
  backdropKey: string;
  cameraAngle: string;
  timeMood: 'morning' | 'day' | 'dusk' | 'night' | 'rain';
  props: string[];
  stickyNoteText?: string;
}

const ALL_MOMENT_SCENES = [
  'cafe_window',
  'seaside_pier',
  'night_street',
  'rainy_window',
  'morning_desk',
  'park_bench',
  'convenience_store',
  'bookstore_corner',
  'rooftop_dusk',
] as const;

type MomentSceneKey = (typeof ALL_MOMENT_SCENES)[number];

interface ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  accent: string;
  glow: string;
  dark: string;
}

function resolvePalette(timeMood: PhotoPlanPayload['timeMood'], seed: number): ScenePalette {
  const shift = seed % 3;
  if (timeMood === 'night') {
    return {
      skyTop: shift === 0 ? '#0b1224' : shift === 1 ? '#11162a' : '#080e1c',
      skyMid: '#1a233a',
      skyBot: '#29324d',
      accent: shift === 0 ? '#ffd89c' : '#b8d7ff',
      glow: 'rgba(255, 224, 160, 0.32)',
      dark: '#0a0e18',
    };
  }
  if (timeMood === 'dusk') {
    return {
      skyTop: shift === 0 ? '#384673' : '#4a3d6e',
      skyMid: shift === 0 ? '#b9697b' : '#c97864',
      skyBot: '#f3b78b',
      accent: '#ffe3b3',
      glow: 'rgba(255, 198, 138, 0.4)',
      dark: '#1c1828',
    };
  }
  if (timeMood === 'rain') {
    return {
      skyTop: '#3e4d5e',
      skyMid: '#64768a',
      skyBot: '#94a6b8',
      accent: '#d6ecff',
      glow: 'rgba(186, 224, 255, 0.28)',
      dark: '#1f2732',
    };
  }
  if (timeMood === 'morning') {
    return {
      skyTop: '#7bb5e8',
      skyMid: '#bddcf2',
      skyBot: '#f8ead4',
      accent: '#fff6de',
      glow: 'rgba(255, 246, 210, 0.45)',
      dark: '#312c2a',
    };
  }
  return {
    skyTop: shift === 0 ? '#5c9cd9' : '#6ea8dc',
    skyMid: '#9ac8eb',
    skyBot: '#dfeffa',
    accent: '#ffffff',
    glow: 'rgba(255, 255, 255, 0.35)',
    dark: '#262b34',
  };
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const SCENE_FILM_POOL: Record<MomentSceneKey, string[]> = {
  cafe_window: [
    '/src/assets/images/moment_vn_cafe_window_1796817838263.jpg',
    '/src/assets/images/cafe_window_bg_1796875814943.jpg',
    '/src/assets/images/emptybox_bg_window_cafe_1796737256130.jpg',
    '/src/assets/images/icon_still_porcelain_cup_1796446951279.jpg',
  ],
  seaside_pier: [
    '/src/assets/images/moment_vn_seaside_pier_1796817837665.jpg',
    '/src/assets/images/emptybox_checkin_sky_1796631041346.jpg',
    '/src/assets/images/icon_photo_night_sky_1796446275993.jpg',
  ],
  night_street: [
    '/src/assets/images/emptybox_bg_twilight_room_1796737252323.jpg',
    '/src/assets/images/secret_bg_overpass_vn_1796817835702.jpg',
    '/src/assets/images/secret_bg_slope_vn_1796817835892.jpg',
    '/src/assets/images/emptybox_street_dusk_1796621336324.jpg',
  ],
  rainy_window: [
    '/src/assets/images/emptybox_bg_rainy_corridor_1796737253975.jpg',
    '/src/assets/images/secret_bg_rainy_corridor_1796766038087.jpg',
    '/src/assets/images/emptybox_pov_rain_street_1796632756135.jpg',
    '/src/assets/images/shop_clear_long_umbrella_1796701217484.jpg',
  ],
  morning_desk: [
    '/src/assets/images/bedroom_interior_bg_1796875815184.jpg',
    '/src/assets/images/painterly_night_study_1796838321131.jpg',
    '/src/assets/images/icon_still_film_camera_1796446950888.jpg',
    '/src/assets/images/shop_warm_bedside_lamp_1796701217247.jpg',
  ],
  park_bench: [
    '/src/assets/images/checkin_vn_park_bench_1796817836759.jpg',
    '/src/assets/images/painterly_park_road_v2_1796841156122.jpg',
    '/src/assets/images/emptybox_checkin_cat_1796631040757.jpg',
  ],
  convenience_store: [
    '/src/assets/images/checkin_vn_arcade_alley_1796817837588.jpg',
    '/src/assets/images/painterly_sunset_street_1796838319920.jpg',
    '/src/assets/images/shop_photo_drinks_1796444923584.jpg',
    '/assets/shop/shop_oden_bowl.jpg',
  ],
  bookstore_corner: [
    '/src/assets/images/icon_still_clover_book_1796446949643.jpg',
    '/src/assets/images/icon_ins_cream_diary_1796634932314.jpg',
    '/src/assets/images/icon_still_glass_bottle_1796446950069.jpg',
    '/src/assets/images/secret_bg_midnight_study_1796816888772.jpg',
  ],
  rooftop_dusk: [
    '/src/assets/images/emptybox_bg_rooftop_dusk_1796737255888.jpg',
    '/src/assets/images/secret_bg_rooftop_twilight_1796766037309.jpg',
    '/src/assets/images/secret_bg_moonlit_balcony_1796816891342.jpg',
    '/src/assets/images/secret_bg_window_dusk_1796766036839.jpg',
  ],
};

function loadSceneImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export async function renderRealtimeMomentPhotoCanvas(opts: {
  photoPlan: PhotoPlanPayload;
  outfit: CompanionOutfit;
  weather?: WeatherSnapshot;
  userName: string;
}): Promise<string> {
  const { photoPlan, weather } = opts;
  const W = 800;
  const H = 600;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const seed = Math.floor(Math.random() * 999983) + 17;
  const rand = seededRand(seed);
  const sceneKey: MomentSceneKey = ALL_MOMENT_SCENES.includes(
    photoPlan.backdropKey as MomentSceneKey
  )
    ? (photoPlan.backdropKey as MomentSceneKey)
    : 'night_street';
  const mood: PhotoPlanPayload['timeMood'] =
    weather?.isRainy && Math.random() < 0.5 ? 'rain' : photoPlan.timeMood || 'day';
  const pal = resolvePalette(mood, seed);

  // Pick a varied real photographic / still-life asset matching the scene instead of flat vector sketches
  const pool = SCENE_FILM_POOL[sceneKey] || SCENE_FILM_POOL.night_street;
  const chosenUrl = pool[Math.floor(rand() * pool.length)];

  let loadedImg: HTMLImageElement | null = null;
  try {
    loadedImg = await loadSceneImage(chosenUrl);
  } catch {
    loadedImg = null;
  }

  if (loadedImg && loadedImg.naturalWidth > 0 && loadedImg.naturalHeight > 0) {
    // 35mm candid crop with slight randomized focal framing & gentle zoom
    const zoom = 1.05 + rand() * 0.14;
    const scale = Math.max(W / loadedImg.naturalWidth, H / loadedImg.naturalHeight) * zoom;
    const drawW = loadedImg.naturalWidth * scale;
    const drawH = loadedImg.naturalHeight * scale;
    const maxOffsetX = Math.max(0, drawW - W);
    const maxOffsetY = Math.max(0, drawH - H);
    const dx = -maxOffsetX * (0.2 + rand() * 0.6);
    const dy = -maxOffsetY * (0.2 + rand() * 0.6);

    ctx.save();
    ctx.filter =
      mood === 'night'
        ? 'contrast(1.07) saturate(0.88) brightness(0.86)'
        : mood === 'dusk'
        ? 'contrast(1.06) sepia(0.14) saturate(1.08) brightness(0.95)'
        : mood === 'rain'
        ? 'contrast(1.04) saturate(0.82) brightness(0.92)'
        : 'contrast(1.05) saturate(0.96) brightness(0.98)';
    ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
    ctx.restore();
  } else {
    // Out-of-focus 35mm optical bokeh & depth-of-field ambient backdrop if asset unavailable
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, pal.skyTop);
    bg.addColorStop(0.55, pal.skyMid);
    bg.addColorStop(1, pal.dark);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 28; i++) {
      const bx = rand() * W;
      const by = rand() * H;
      const br = 28 + rand() * 88;
      const bokeh = ctx.createRadialGradient(bx, by, 2, bx, by, br);
      bokeh.addColorStop(0, pal.glow);
      bokeh.addColorStop(0.6, 'rgba(255,255,255,0.08)');
      bokeh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bokeh;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 35mm Leica Film Light Leak / Color Grade Overlay
  const leakX = rand() < 0.5 ? W * 0.12 : W * 0.88;
  const leakY = H * (0.18 + rand() * 0.35);
  const leak = ctx.createRadialGradient(leakX, leakY, 10, leakX, leakY, W * 0.65);
  leak.addColorStop(
    0,
    mood === 'night' || mood === 'rain' ? 'rgba(130, 175, 225, 0.16)' : 'rgba(255, 206, 148, 0.18)'
  );
  leak.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leak;
  ctx.fillRect(0, 0, W, H);

  // Optical lens vignette
  const vignette = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.24, W * 0.5, H * 0.5, W * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(8,10,14,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // Subtle fine 35mm silver-halide film grain pass (pure texture, zero text or stamp)
  try {
    const imgData = ctx.getImageData(0, 0, W, H);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const grain = (rand() - 0.5) * 14;
      data[i] = Math.min(255, Math.max(0, data[i] + grain));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + grain));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + grain));
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore CORS-tainted pixel grain if external host ever interferes
  }

  return canvas.toDataURL('image/jpeg', 0.9);
}

function normalizeBigrams(s: string): Set<string> {
  const clean = s.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
  const out = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    out.add(clean.slice(i, i + 2));
  }
  return out;
}

function isCaptionTooSimilar(candidate: string, historyCaptions: string[]): boolean {
  const cClean = candidate.replace(/\s+/g, '');
  if (!cClean) return true;
  if (cClean.includes('刚切好苹果') || cClean.includes('窗外有点凉')) return true;
  const cGrams = normalizeBigrams(cClean);
  for (const old of historyCaptions) {
    const oClean = old.replace(/\s+/g, '');
    if (!oClean) continue;
    if (cClean === oClean) return true;
    const oGrams = normalizeBigrams(oClean);
    if (cGrams.size < 3 || oGrams.size < 3) continue;
    let shared = 0;
    cGrams.forEach((g) => {
      if (oGrams.has(g)) shared += 1;
    });
    const ratio = shared / Math.min(cGrams.size, oGrams.size);
    if (ratio >= 0.55) return true;
  }
  return false;
}

export async function generateRealtimeMomentPost(opts: {
  character: CharacterCard;
  userPersona: UserPersona;
  weather?: WeatherSnapshot;
  gpsLocation?: UserLocationSnapshot;
  outfit: CompanionOutfit;
  recentMessages: ChatMessage[];
  memories: MemoryItem[];
  wishes: WishItem[];
  recentMoments: MomentsPost[];
  engine: EngineConfig;
  mode?: 'auto' | 'text' | 'photo';
  topicFocus?: 'auto' | 'daily' | 'about_user';
  excludeCheckinKeys?: string[];
  usedMomentKeys?: string[];
}): Promise<MomentsPost & { photoKey?: string }> {
  const {
    character,
    userPersona,
    weather,
    outfit,
    recentMessages,
    memories,
    wishes,
    recentMoments,
    engine,
    mode = 'auto',
    topicFocus = 'auto',
    excludeCheckinKeys = [],
    usedMomentKeys = [],
  } = opts;

  const customConfig = toCustomApiPayload(engine);
  const recentChatSummary = recentMessages
    .filter((m) => m.characterId === character.id && m.sender !== 'system_event')
    .slice(-8)
    .map((m) => `${m.sender === 'user' ? userPersona.name : character.name}: ${m.text.slice(0, 80)}`)
    .join('\n');

  const avoidCaptions = recentMoments
    .slice(0, 15)
    .map((p) => p.text.trim())
    .filter(Boolean);

  const recentMomentsSummaries = recentMoments
    .slice(0, 8)
    .map((p) => `- ${p.text.slice(0, 56)}`)
    .join('\n');

  const avoidPhotoThemes = Array.from(
    new Set([...excludeCheckinKeys, ...usedMomentKeys])
  ).slice(-14);

  const planRes = await fetch('/api/moments/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      characterName: character.name,
      characterPersona: character.persona,
      userName: userPersona.name,
      userDesc: userPersona.description,
      weatherText: weather ? `${weather.conditionText} ${weather.tempC}°C` : undefined,
      outfit,
      recentChatSummary,
      recentMemories: memories
        .filter((m) => m.enabled && m.characterId === character.id)
        .slice(0, 5)
        .map((m) => `${m.title}: ${m.content.slice(0, 60)}`)
        .join('\n'),
      recentWishes: wishes
        .slice(0, 3)
        .map((w) => w.text)
        .join('；'),
      recentMomentsSummaries,
      avoidCaptions,
      avoidPhotoThemes,
      mode,
      topicFocus,
      customConfig,
    }),
  });

  const parsedPlan = await readJsonSafe<Record<string, unknown> & { error?: string }>(planRes);
  if (!parsedPlan.ok) {
    throw new Error(parsedPlan.data?.error || parsedPlan.parseError || '生成朋友圈内容失败');
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const planData = parsedPlan.data as any;

  const topicKind: 'daily' | 'about_user' =
    planData.topicKind === 'about_user' ? 'about_user' : 'daily';

  if (!planData.hasPhoto) {
    let textOnly = String(planData.text || '').trim();
    if (!textOnly || isCaptionTooSimilar(textOnly, avoidCaptions)) {
      textOnly =
        topicKind === 'about_user'
          ? `路过车站那排自动贩卖机的时候多看了两眼，下次见你给你捎两罐热饮。`
          : `刚刚把书架最上面一层清理出来，外面的光线比中午暗了一点。`;
    }
    return {
      id: `mom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      characterId: character.id,
      authorType: 'character',
      authorName: character.remark || character.nickname || character.name,
      authorAvatar: character.avatar,
      text: textOnly,
      topicKind,
      likedByUser: false,
      likedByChar: false,
      comments: [],
      createdAt: Date.now(),
    };
  }

  let imageUrl = planData.customImageUrl ? String(planData.customImageUrl) : '';
  const photoPlan: PhotoPlanPayload = planData.photoPlan;

  // Ensure scene never repeats the most recent photo scenes
  const recentSceneKeys = usedMomentKeys.slice(-ALL_MOMENT_SCENES.length + 1);
  if (photoPlan) {
    const isValid = ALL_MOMENT_SCENES.includes(photoPlan.backdropKey as MomentSceneKey);
    const recentlyUsed = recentSceneKeys.some((k) => k.includes(photoPlan.backdropKey));
    if (!isValid || recentlyUsed) {
      const fresh = ALL_MOMENT_SCENES.filter((s) => !recentSceneKeys.some((k) => k.includes(s)));
      const pool = fresh.length > 0 ? fresh : [...ALL_MOMENT_SCENES];
      photoPlan.backdropKey = pool[Math.floor(Math.random() * pool.length)];
    }
    photoPlan.visualMode = 'still_life';
    photoPlan.stickyNoteText = undefined;
  }

  const resolvedPhotoKey = photoPlan
    ? `moment_vn_${photoPlan.backdropKey}_${photoPlan.timeMood}_${Date.now()}`
    : `moment_rt_${Date.now()}`;

  if (!imageUrl && photoPlan) {
    imageUrl = await renderRealtimeMomentPhotoCanvas({
      photoPlan,
      outfit,
      weather,
      userName: userPersona.name,
    });
  }

  let finalText = String(planData.textDraft || '').trim();
  const base64Idx = imageUrl.indexOf(',');
  const imageBase64 = imageUrl.startsWith('data:image/') && base64Idx > 0 ? imageUrl.slice(base64Idx + 1) : '';
  const imageMimeType = imageUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';

  try {
    const capRes = await fetch('/api/moments/caption', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        characterName: character.name,
        characterPersona: character.persona,
        userName: userPersona.name,
        topicKind,
        weatherText: weather ? `${weather.conditionText} ${weather.tempC}°C` : undefined,
        sceneDetailsZh: photoPlan?.sceneDetailsZh || photoPlan?.sceneTitle || '',
        avoidCaptions,
        imageBase64: imageBase64 || undefined,
        imageMimeType,
        customConfig,
      }),
    });
    const parsedCap = await readJsonSafe<{ text?: string }>(capRes);
    if (parsedCap.ok && parsedCap.data?.text) {
      finalText = String(parsedCap.data.text).trim();
    }
  } catch {
    // Keep textDraft if caption refinement fails
  }

  if (!finalText || isCaptionTooSimilar(finalText, avoidCaptions)) {
    const fallbackNote = photoPlan?.sceneDetailsZh || photoPlan?.sceneTitle || '此刻的光影';
    finalText =
      topicKind === 'about_user'
        ? `看「${fallbackNote}」的时候走了下神，顺手拍下来发给你看看。`
        : `刚好停在「${fallbackNote}」这一幕，光线挺舒服的，留一张。`;
  }

  return {
    id: `mom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    characterId: character.id,
    authorType: 'character',
    authorName: character.remark || character.nickname || character.name,
    authorAvatar: character.avatar,
    text: finalText,
    imageUrl: imageUrl || undefined,
    imageDescription: photoPlan?.sceneDetailsZh || photoPlan?.sceneTitle,
    topicKind,
    likedByUser: false,
    likedByChar: false,
    comments: [],
    createdAt: Date.now(),
    photoKey: resolvedPhotoKey,
  };
}

export async function generateMomentCommentReply(opts: {
  character: CharacterCard;
  userPersona: UserPersona;
  post: MomentsPost;
  engine: EngineConfig;
}): Promise<string> {
  const res = await fetch('/api/moments/comment-reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      characterName: opts.character.name,
      characterPersona: opts.character.persona,
      userName: opts.userPersona.name,
      postAuthorType: opts.post.authorType,
      postText: opts.post.text,
      postImageDescription: opts.post.imageDescription,
      comments: opts.post.comments.map((c) => ({ authorName: c.authorName, text: c.text })),
      customConfig: toCustomApiPayload(opts.engine),
    }),
  });
  const parsed = await readJsonSafe<{ reply?: string; error?: string }>(res);
  if (!parsed.ok) {
    throw new Error(parsed.data?.error || parsed.parseError || '回复评论失败');
  }
  return String(parsed.data?.reply || '').trim() || '看见你的评论了。';
}
