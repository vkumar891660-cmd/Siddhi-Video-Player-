import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  RefreshCw,
  Play,
  Heart,
  Sparkles,
  Loader2,
  X,
  Radio,
  Flame,
  Download,
} from 'lucide-react';
import type {
  OnlineCategory,
  OnlineContinuation,
  OnlineVideoItem,
} from '../types/player';
import { TactileButton } from './TactileButton';

interface OnlineVideosScreenProps {
  initialCategory?: OnlineCategory;
  favouriteIds: Set<string>;
  favourites: OnlineVideoItem[];
  onPlayOnline: (video: OnlineVideoItem, queue: OnlineVideoItem[]) => void;
  onToggleFavourite: (video: OnlineVideoItem) => void;
  onDownloadOnline: (video: OnlineVideoItem) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const CATEGORIES: Array<{
  id: OnlineCategory;
  label: string;
  native: string;
  gradient: string;
}> = [
  { id: 'hindi', label: 'Hindi', native: 'हिन्दी', gradient: 'from-rose-500 to-orange-500' },
  { id: 'bhojpuri', label: 'Bhojpuri', native: 'भोजपुरी', gradient: 'from-amber-500 to-pink-500' },
  { id: 'punjabi', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', gradient: 'from-sky-500 to-indigo-600' },
  { id: 'haryanvi', label: 'Haryanvi', native: 'हरियाणवी', gradient: 'from-emerald-500 to-teal-600' },
  { id: 'bhakti', label: 'Bhakti', native: 'भक्ति', gradient: 'from-orange-500 via-amber-500 to-red-600' },
  { id: 'hits90s', label: '90s Hits', native: '1990 के हिट्स', gradient: 'from-fuchsia-600 via-purple-600 to-indigo-700' },
];

const ALL_CATEGORY_IDS: OnlineCategory[] = [
  'hindi',
  'bhojpuri',
  'punjabi',
  'haryanvi',
  'bhakti',
  'hits90s',
];

const QUICK_SEARCHES = [
  'Arijit Singh',
  'Pawan Singh',
  'Khesari Lal Yadav',
  'Diljit Dosanjh',
  'Karan Aujla',
  'Sapna Choudhary',
  'Kumar Sanu 90s',
  '90s Bollywood',
  'Shiv Bhajan',
  'Bhojpuri Bhakti',
  'Punjabi Shabad',
  'New Bollywood 2026',
];

const PAGE_SIZE = 48;
const MAX_VIDEO_SECONDS = 9 * 60;
const MIN_VIDEO_SECONDS = 50;
const BLOCKED_TITLE_RE =
  /\b(jukebox|non[\s-]*stop|full\s*album|playlist|mashup|mega\s*mix|megamix|compilation|back\s*to\s*back|all\s+songs|all\s+viral|top\s*0?\d{1,3}|year\s*end\s*mix|party\s*mix|dj\s*mix|house\s*party\s*mix|official\s*audio|full\s*audio|audio\s*only|audio\s*song|audio\s*jukebox|audio\s*track|audio\s*version|\baudio\b|lyrical|lyric\s*video|lyrics\s*video|lyrics?|lofi|lo-fi|slowed|reverb|8d\s*audio|karaoke|instrumental|ringtone|mp3|full\s*movie|podcast|interview|reaction|live\s*concert|full\s*concert|mind\s*relaxing|\d+\s*hours?|\d+\s*hr\b|video\s*jukebox|songs\s*collection|trailer|teaser|promo)\b/i;
const BLOCKED_CHANNEL_RE = /(-\s*topic$|\bjukebox\b|\blofi\b|\bplaylist\b|\blyrical\b|\baudio\b)/i;

const PUNJABI_MARKERS_RE =
  /(\bpunjabi\b|\bgurmukhi\b|[\u0A00-\u0A7F]|\bdiljit\s*dosanjh\b|\bsidhu\s*moose\b|\bkaran\s*aujla\b|\bap\s*dhillon\b|\bshubh\b|\bmankirt\s*aulakh\b|\bgurlej\s*akhtar\b|\bgurlez\s*akhtar\b|\bparmish\s*verma\b|\bgippy\s*grewal\b|\bammy\s*virk\b|\bjass\s*manak\b|\bnimrat\s*khaira\b|\bgarry\s*sandhu\b|\barjan\s*dhillon\b|\bprem\s*dhillon\b|\btalwiinder\b|\bspeed\s*records\b|\bwhite\s*hill\s*music\b|\bjass\s*records\b|\bapna\s*punjab\b|\bamrinder\s*gill\b|\bb\s*praak\b|\bguru\s*randhawa\b|\bsunanda\s*sharma\b|\bamrit\s*maan\b|\bjordan\s*sandhu\b|\bjassi\s*gill\b|\bkulwinder\s*billa\b|\bbhangra\b|\bgurbani\b|\bshabad\b|\bwaheguru\b)/i;
const HARYANVI_MARKERS_RE =
  /(\bharyanvi\b|\bsapna\s*choudhary\b|\brenuka\s*panwar\b|\bmasoom\s*sharma\b|\bgulzaar\s*chhaniwala\b|\bajay\s*hooda\b|\bdhanda\s*nyoliwala\b|\bsonotek\s*haryanvi\b|\bbintu\s*pabra\b|\braju\s*punjabi\b|\bkhasa\s*aala\s*chahar\b|\bpranjal\s*dahiya\b|\bwhite\s*hill\s*dhaakad\b|\bnav\s*haryanvi\b)/i;
const BHOJPURI_NEGATIVE_RE =
  /(\bpunjabi\b|\bgurmukhi\b|[\u0A00-\u0A7F]|\bharyanvi\b|\bdiljit\s*dosanjh\b|\bsidhu\s*moose\b|\bkaran\s*aujla\b|\bap\s*dhillon\b|\bshubh\b|\bmankirt\b|\bgurlej\b|\bgurlez\b|\bparmish\b|\bgippy\s*grewal\b|\bammy\s*virk\b|\bjass\s*manak\b|\bnimrat\s*khaira\b|\bgarry\s*sandhu\b|\barjan\s*dhillon\b|\bprem\s*dhillon\b|\btalwiinder\b|\bspeed\s*records\b|\bwhite\s*hill\s*music\b|\bjass\s*records\b|\bapna\s*punjab\b|\bamrinder\s*gill\b|\bb\s*praak\b|\bguru\s*randhawa\b|\bsunanda\s*sharma\b|\bamrit\s*maan\b|\bjordan\s*sandhu\b|\bsapna\s*choudhary\b|\brenuka\s*panwar\b|\bmasoom\s*sharma\b|\bgulzaar\s*chhaniwala\b|\bajay\s*hooda\b|\bdhanda\s*nyoliwala\b|\bsonotek\b|\bbintu\s*pabra\b|\braju\s*punjabi\b|\bkhasa\s*aala\b|\bbollywood\b)/i;
const BHOJPURI_POSITIVE_RE =
  /(\bbhojpuri\b|\bbhojpuriya\b|\bpawan\s*singh\b|\bkhesari\b|\bshilpi\s*raj\b|\bneelkamal\b|\bnirahua\b|\bdinesh\s*lal\b|\barvind\s*akela\b|\bkallu\b|\britesh\s*pandey\b|\bsamar\s*singh\b|\bpramod\s*premi\b|\bankush\s*raja\b|\bgunjan\s*singh\b|\btuntun\b|\bakanksha\s*dubey\b|\bakanksha\s*puri\b|\bamrapali\b|\bkajal\s*raghwani\b|\bnamrata\s*malla\b|\brakesh\s*mishra\b|\bchhath\b|\bbol\s*bam\b|\bdevi\s*geet\b|\bsaregama\s*hum\s*bhojpuri\b|\bwave\s*music\b|\bglobal\s*music\s*junction\b|\bhamaar\s*bhojpuri\b|\bhamar\s*bhojpuri\b|\bworldwide\s*records\s*bhojpuri\b|\bteam\s*films\b|\badi\s*shakti\b|\braja\s*ji\b|\bkamariya\b|\bbalam\b|\bsaiya\b|\bsaaiya\b|\bcholiya\b|\blehenga\b|\bbhauji\b|\bdevar\b|\bbhatar\b|\bmarad\b|\bkhushi\s*kakkar\b|\bkarishma\s*kakkar\b|\bshivani\s*singh\b|\bantara\s*singh\b|\bdimpal\s*singh\b|\bsapna\s*chauhan\b|\bshweta\s*mahara\b|\bmahi\s*srivastav\b|\bastha\s*singh\b|\bgolu\s*gold\b|\bmagahi\b|\bmaithili\b|\bbihari\b|\bpurvanchal\b|\bchokha\s*music\b|\bmeera\s*music\b|\baraddhya\s*music\b)/i;

function matchesCategoryClient(item: OnlineVideoItem, cat: OnlineCategory | 'search' | 'saved'): boolean {
  if (cat === 'search' || cat === 'saved' || cat === 'bhakti') return true;
  const text = `${item.title} ${item.channel}`;
  if (cat === 'bhojpuri') {
    if (BHOJPURI_NEGATIVE_RE.test(text)) return false;
    return BHOJPURI_POSITIVE_RE.test(text);
  }
  if (cat === 'punjabi') {
    return !BHOJPURI_POSITIVE_RE.test(text) && !HARYANVI_MARKERS_RE.test(text);
  }
  if (cat === 'haryanvi') {
    return (
      !BHOJPURI_POSITIVE_RE.test(text) &&
      !/[\u0A00-\u0A7F]|\bpunjabi\s*song\b|\bspeed\s*records\b|\bdiljit\s*dosanjh\b|\bkaran\s*aujla\b|\bsidhu\s*moose\b/i.test(text)
    );
  }
  if (cat === 'hindi' || cat === 'hits90s') {
    return !BHOJPURI_POSITIVE_RE.test(text) && !HARYANVI_MARKERS_RE.test(text) && !PUNJABI_MARKERS_RE.test(text);
  }
  return true;
}

function isVideoSongOnly(item: OnlineVideoItem): boolean {
  if (item.sourceType === 'itunes') return true;
  const clean = (item.duration || '').trim();
  if (!/^\d{1,2}(:\d{2}){1,2}$/.test(clean)) return false;
  const parts = clean.split(':').map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return false;
  const secs =
    parts.length === 2
      ? parts[0] * 60 + parts[1]
      : parts.length === 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : 0;
  if (secs < MIN_VIDEO_SECONDS || secs > MAX_VIDEO_SECONDS) return false;
  if (BLOCKED_TITLE_RE.test(item.title)) return false;
  if (BLOCKED_CHANNEL_RE.test((item.channel || '').trim())) return false;
  return true;
}

const SONG_NOISE_RE =
  /\b(official|full|video|videos|song|songs|music|audio|4k|8k|hd|uhd|fhd|remastered|new|latest|20\d{2}|19\d{2}|version|special|trending|viral|superhit|super|hit|hits|best|evergreen|timeless|classics|classic|original|sub|english|subtitle|subtitles|español|espanol|with|title|track|movie|film|ft|feat|featuring|starring|by|from|the|and|bhojpuri|hindi|punjabi|haryanvi|haryanavi|bollywood|bhakti|geet|devotional|dharmik|t\s*series|saregama|yrf|sony|zee|tips|venus|wave|speed|records|gmj|global|junction|bhushan|kumar|world|ent|entertainment|films|production|live|performance|sad|romantic|party|dj|dance|power\s*star|का|पॉवरफुल|नया|गाना|सोंग|वीडियो|सुपरहिट|भोजपुरी|हिंदी|पंजाबी|हरियाणवी|भक्ति|देवी|गीत)\b/gi;
const ARTIST_SEG_RE =
  /^(pawan\s*singh|khesari\s*lal\s*yadav|khesari\s*lal|khesari|shilpi\s*raj|neelkamal\s*singh|neelkamal|arvind\s*akela\s*kallu|kallu|ritesh\s*pandey|samar\s*singh|pramod\s*premi(\s*yadav)?|ankush\s*raja|gunjan\s*singh|dinesh\s*lal(\s*yadav)?|nirahua|akanksha\s*puri|akanksha\s*dubey|amrapali(\s*dubey)?|kajal\s*raghwani|namrata\s*malla|khushi\s*kakkar|karishma\s*kakkar|shivani\s*singh|antara\s*singh|dimpal\s*singh|sapna\s*chauhan|shweta\s*mahara|mahi\s*srivastav|astha\s*singh|aavya\s*dubey|diljit\s*dosanjh|karan\s*aujla|sidhu\s*moose\s*wala|ap\s*dhillon|shubh|yo\s*yo\s*honey\s*singh|honey\s*singh|guru\s*randhawa|b\s*praak|badshah|mankirt\s*aulakh|gurlej\s*akhtar|gurlez\s*akhtar|parmish\s*verma|gippy\s*grewal|ammy\s*virk|jass\s*manak|nimrat\s*khaira|garry\s*sandhu|amrinder\s*gill|sunanda\s*sharma|amrit\s*maan|sapna\s*choudhary|renuka\s*panwar|masoom\s*sharma|khasa\s*aala\s*chahar|gulzaar\s*chhaniwala|ajay\s*hooda|dhanda\s*nyoliwala|raju\s*punjabi|bintu\s*pabra|pranjal\s*dahiya|shah\s*rukh\s*khan|salman\s*khan|aamir\s*khan|akshay\s*kumar|ajay\s*devgn|hrithik\s*roshan|govinda|kajol|rani\s*mukerji|madhuri\s*dixit|karisma\s*kapoor|raveena\s*tandon|kumar\s*sanu|udit\s*narayan|alka\s*yagnik|lata\s*mangeshkar|sonu\s*nigam|asha\s*bhosle|anuradha\s*paudwal|kavita\s*krishnamurthy|abhijeet(\s*bhattacharya)?|arijit\s*singh|shreya\s*ghoshal|jubin\s*nautiyal|vishal\s*mishra|hansraj\s*raghuwanshi|sachet\s*tandon|parampara\s*tandon|sachet\s*parampara|lakhbir\s*singh\s*lakha|t\s*series|sony\s*music(\s*india)?|zee\s*music|saregama|tips\s*official|wave\s*music|pammy\s*records|speed\s*records|white\s*hill|jass\s*records|yrf|bhushan\s*kumar|neha\s*kakkar|atif\s*aslam)$/i;
const DEVA_RE = /[\u0900-\u097F]/;

function parseSecsClient(duration: string): number | null {
  const clean = (duration || '').trim();
  if (!/^\d{1,2}(:\d{2}){1,2}$/.test(clean)) return null;
  const p = clean.split(':').map((n) => Number.parseInt(n, 10));
  if (p.some((n) => Number.isNaN(n))) return null;
  return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : null;
}

function dedupeOnlineItems(items: OnlineVideoItem[]): OnlineVideoItem[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const seenShort = new Map<string, number[]>();
  const out: OnlineVideoItem[] = [];

  for (const item of items) {
    if (seenIds.has(item.id)) continue;
    const secs = parseSecsClient(item.duration);
    const rawSegs = item.title
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]+/gu, ' | ')
      .split(/[|\-–—:]+/);
    const cands: Array<{ compact: string; isDeva: boolean }> = [];
    for (const raw of rawSegs) {
      const clean = raw
        .replace(/[#@()[\]{}.,!?"'~_+/\\*•&]+/g, ' ')
        .replace(SONG_NOISE_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clean || clean.length < 3 || ARTIST_SEG_RE.test(clean)) continue;
      const parts = clean.split(/[,&]/).map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0 && parts.every((s) => ARTIST_SEG_RE.test(s))) continue;
      const compact = clean
        .toLowerCase()
        .replace(/[\s\-–—:,;'"!?().#]+/g, '')
        .replace(/(.)\1+/g, '$1');
      if (compact.length < 3) continue;
      cands.push({ compact, isDeva: DEVA_RE.test(clean) });
      if (cands.length >= 2) break;
    }

    const picked: Array<{ compact: string }> = [];
    if (cands.length > 0) {
      picked.push(cands[0]);
      if (cands.length > 1 && cands[0].isDeva !== cands[1].isDeva) picked.push(cands[1]);
    }

    const strongKeys: string[] = [];
    let shortKey: string | null = null;
    for (const pk of picked) {
      if (pk.compact.length >= 7) strongKeys.push(pk.compact);
      else if (pk.compact.length >= 4 && !shortKey) shortKey = pk.compact;
    }

    let isDup = strongKeys.some((k) => seenKeys.has(k));
    if (!isDup && shortKey && secs !== null) {
      const prev = seenShort.get(shortKey);
      if (prev && prev.some((s) => Math.abs(s - secs) <= 40)) isDup = true;
    }
    if (isDup) continue;

    seenIds.add(item.id);
    for (const k of strongKeys) seenKeys.add(k);
    if (shortKey && secs !== null) {
      const arr = seenShort.get(shortKey);
      if (arr) arr.push(secs);
      else seenShort.set(shortKey, [secs]);
    }
    out.push(item);
  }
  return out;
}

// Fast module-level + sessionStorage cache so reopening Online Songs & switching tabs is instantaneous (0ms)
const SESSION_CACHE_KEY = 'siddhi_online_cache_v3';
type CategoryMeta = { totalLoaded: number; hasMore: boolean; filling: boolean };

const EMPTY_ITEMS: Record<OnlineCategory, OnlineVideoItem[]> = {
  hindi: [],
  bhojpuri: [],
  punjabi: [],
  haryanvi: [],
  bhakti: [],
  hits90s: [],
};

const EMPTY_META: Record<OnlineCategory, CategoryMeta> = {
  hindi: { totalLoaded: 0, hasMore: true, filling: false },
  bhojpuri: { totalLoaded: 0, hasMore: true, filling: false },
  punjabi: { totalLoaded: 0, hasMore: true, filling: false },
  haryanvi: { totalLoaded: 0, hasMore: true, filling: false },
  bhakti: { totalLoaded: 0, hasMore: true, filling: false },
  hits90s: { totalLoaded: 0, hasMore: true, filling: false },
};

let memoryItems: Record<OnlineCategory, OnlineVideoItem[]> | null = null;
let memoryMeta: Record<OnlineCategory, CategoryMeta> | null = null;

function readInitialCache(): {
  items: Record<OnlineCategory, OnlineVideoItem[]>;
  meta: Record<OnlineCategory, CategoryMeta>;
} {
  if (memoryItems && memoryMeta) return { items: memoryItems, meta: memoryMeta };
  const items: Record<OnlineCategory, OnlineVideoItem[]> = { ...EMPTY_ITEMS };
  const meta: Record<OnlineCategory, CategoryMeta> = {
    hindi: { ...EMPTY_META.hindi },
    bhojpuri: { ...EMPTY_META.bhojpuri },
    punjabi: { ...EMPTY_META.punjabi },
    haryanvi: { ...EMPTY_META.haryanvi },
    bhakti: { ...EMPTY_META.bhakti },
    hits90s: { ...EMPTY_META.hits90s },
  };
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        items?: Partial<Record<OnlineCategory, OnlineVideoItem[]>>;
        meta?: Partial<Record<OnlineCategory, CategoryMeta>>;
      };
      for (const cat of ALL_CATEGORY_IDS) {
        const list = parsed.items?.[cat];
        if (Array.isArray(list) && list.length > 0) {
          items[cat] = list.filter((x) => isVideoSongOnly(x) && matchesCategoryClient(x, cat));
        }
        if (parsed.meta?.[cat]) {
          // Never hydrate a stale "filling: true" spinner from a previous tab session
          meta[cat] = { ...parsed.meta[cat]!, filling: false };
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  memoryItems = items;
  memoryMeta = meta;
  return { items, meta };
}

let persistTimer: number | null = null;
function persistClientCache(
  items: Record<OnlineCategory, OnlineVideoItem[]>,
  meta: Record<OnlineCategory, CategoryMeta>
) {
  memoryItems = items;
  memoryMeta = meta;
  if (persistTimer) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const slimItems: Partial<Record<OnlineCategory, OnlineVideoItem[]>> = {};
      for (const cat of ALL_CATEGORY_IDS) {
        if (items[cat].length > 0) slimItems[cat] = items[cat].slice(0, PAGE_SIZE);
      }
      sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ items: slimItems, meta }));
    } catch {
      // ignore quota errors
    }
  }, 400);
}

interface OnlineVideoCardProps {
  item: OnlineVideoItem;
  fav: boolean;
  priority?: boolean;
  onPlay: (item: OnlineVideoItem) => void;
  onToggleFav: (item: OnlineVideoItem) => void;
  onDownload: (item: OnlineVideoItem) => void;
}

const OnlineVideoCard = memo(function OnlineVideoCard({
  item,
  fav,
  priority,
  onPlay,
  onToggleFav,
  onDownload,
}: OnlineVideoCardProps) {
  return (
    <article
      className="group glass-card-3d rounded-3xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 will-change-transform"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '260px' }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onPlay(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPlay(item);
          }
        }}
        className="relative aspect-video overflow-hidden bg-slate-900 cursor-pointer"
      >
        <img
          src={item.thumbnailUrl}
          alt={item.title}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
        <span className="w-11 h-11 rounded-full btn-3d-primary flex items-center justify-center absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-90 group-hover:scale-110 transition-transform shadow-xl">
          <Play className="w-5 h-5 fill-current ml-0.5" />
        </span>
        {item.duration && (
          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-black/75 text-white text-[10px] font-mono-tabular font-semibold">
            {item.duration}
          </span>
        )}
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownload(item);
            }}
            aria-label="Download / save song to personal file"
            title="Download / Save"
            className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center cursor-pointer transition active:scale-90 text-white"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFav(item);
            }}
            aria-label={fav ? 'Remove from saved songs' : 'Save song'}
            className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center cursor-pointer transition active:scale-90"
          >
            <Heart
              className="w-4 h-4"
              style={{
                color: fav ? '#fb7185' : '#ffffff',
                fill: fav ? '#fb7185' : 'none',
              }}
            />
          </button>
        </div>
      </div>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-1.5">
        <button
          type="button"
          onClick={() => onPlay(item)}
          className="text-left cursor-pointer"
        >
          <h3 className="font-display font-bold text-sm leading-snug text-[var(--app-text)] line-clamp-2 group-hover:text-[var(--app-accent)] transition-colors">
            {item.title}
          </h3>
        </button>
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--app-text-muted)]">
          <span className="truncate font-medium">{item.channel}</span>
          <span className="shrink-0 font-mono-tabular">
            {[item.views, item.published].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>
    </article>
  );
});

export function OnlineVideosScreen({
  initialCategory = 'hindi',
  favouriteIds,
  favourites,
  onPlayOnline,
  onToggleFavourite,
  onDownloadOnline,
  onNotify,
}: OnlineVideosScreenProps) {
  const initCache = useMemo(() => readInitialCache(), []);
  const [activeTab, setActiveTab] = useState<OnlineCategory | 'search' | 'saved'>(initialCategory);
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  const [categoryItems, setCategoryItems] = useState<Record<OnlineCategory, OnlineVideoItem[]>>(
    initCache.items
  );
  const [categoryMeta, setCategoryMeta] = useState<Record<OnlineCategory, CategoryMeta>>(
    initCache.meta
  );

  const [searchResults, setSearchResults] = useState<OnlineVideoItem[]>([]);
  const [searchContinuation, setSearchContinuation] = useState<OnlineContinuation | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const categoryItemsRef = useRef(categoryItems);
  const categoryMetaRef = useRef(categoryMeta);
  const prefetchedRef = useRef<boolean>(false);

  useEffect(() => {
    categoryItemsRef.current = categoryItems;
    categoryMetaRef.current = categoryMeta;
    persistClientCache(categoryItems, categoryMeta);
  }, [categoryItems, categoryMeta]);

  useEffect(() => {
    setActiveTab(initialCategory);
  }, [initialCategory]);

  const fetchCategory = useCallback(
    async (
      cat: OnlineCategory,
      opts?: { offset?: number; refresh?: boolean; silent?: boolean; prefetch?: boolean }
    ) => {
      const offset = opts?.offset ?? 0;
      const refresh = opts?.refresh ?? false;
      const silent = opts?.silent ?? false;
      const prefetch = opts?.prefetch ?? false;

      if (!silent && !prefetch) {
        abortRef.current?.abort();
        abortRef.current = new AbortController();
        if (refresh) setRefreshing(true);
        else if (offset > 0) setLoadingMore(true);
        else setLoading(categoryItemsRef.current[cat].length === 0);
        setErrorMsg(null);
      }

      const signal = !silent && !prefetch ? abortRef.current?.signal : undefined;

      try {
        const res = await fetch(
          `/api/online/category/${cat}?offset=${offset}&limit=${PAGE_SIZE}&refresh=${refresh ? '1' : '0'}`,
          { signal }
        );
        if (!res.ok) throw new Error('Unable to load online songs');
        const data = (await res.json()) as {
          items: OnlineVideoItem[];
          totalLoaded: number;
          hasMore: boolean;
          filling: boolean;
        };

        const cleanItems = data.items.filter(
          (x) => isVideoSongOnly(x) && matchesCategoryClient(x, cat)
        );

        setCategoryItems((prev) => {
          const current = prev[cat];
          // During silent polling, avoid replacing already-loaded cards to prevent reload flicker
          if (silent && current.length >= PAGE_SIZE && !refresh) {
            return prev;
          }
          if (offset === 0) {
            if (prefetch && current.length > 0) return prev;
            if (
              !refresh &&
              current.length === cleanItems.length &&
              current[0]?.id === cleanItems[0]?.id
            ) {
              return prev;
            }
            return { ...prev, [cat]: cleanItems };
          }
          const existingIds = new Set(current.map((x) => x.id));
          const merged = [...current, ...cleanItems.filter((x) => !existingIds.has(x.id))];
          return { ...prev, [cat]: merged };
        });

        setCategoryMeta((prev) => {
          const cur = prev[cat];
          if (
            cur.totalLoaded === data.totalLoaded &&
            cur.hasMore === data.hasMore &&
            cur.filling === data.filling
          ) {
            return prev;
          }
          return {
            ...prev,
            [cat]: {
              totalLoaded: data.totalLoaded,
              hasMore: data.hasMore,
              filling: data.filling,
            },
          };
        });

        if (refresh) {
          onNotify(`Latest ${cat.toUpperCase()} songs refreshed (${data.totalLoaded}+ available)`, 'success');
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!silent && !prefetch) {
          setErrorMsg('Could not connect to online song feed. Check your internet connection.');
        }
      } finally {
        if (!silent && !prefetch) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [onNotify]
  );

  // Load active category immediately (0ms if cached, fast fetch if empty)
  useEffect(() => {
    if (activeTab === 'search' || activeTab === 'saved') return;
    if (categoryItemsRef.current[activeTab].length === 0) {
      void fetchCategory(activeTab, { offset: 0 });
    } else {
      setLoading(false);
    }
    // Prefetch all other categories once in background for instant 0ms tab switches
    if (!prefetchedRef.current) {
      prefetchedRef.current = true;
      const others = ALL_CATEGORY_IDS.filter(
        (c) => c !== activeTab && categoryItemsRef.current[c].length === 0
      );
      others.forEach((cat, idx) => {
        window.setTimeout(() => {
          void fetchCategory(cat, { offset: 0, prefetch: true });
        }, 500 + idx * 350);
      });
    }
  }, [activeTab, fetchCategory]);

  // Ultra-fast lightweight stats polling (~200 bytes, <2ms) so sync status updates immediately without re-downloading songs
  useEffect(() => {
    if (activeTab === 'search' || activeTab === 'saved') return;
    const meta = categoryMeta[activeTab];
    if (!meta.filling && meta.totalLoaded >= 500) return;

    const checkStats = async () => {
      try {
        const res = await fetch('/api/online/stats', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as {
          categories?: Partial<Record<OnlineCategory, { count: number; filling: boolean }>>;
        };
        const cats = json.categories;
        if (!cats) return;
        setCategoryMeta((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const cat of ALL_CATEGORY_IDS) {
            const info = cats[cat];
            if (!info) continue;
            const cur = prev[cat];
            const hasMore = info.count > PAGE_SIZE || info.filling;
            if (cur.totalLoaded !== info.count || cur.filling !== info.filling || cur.hasMore !== hasMore) {
              next[cat] = { totalLoaded: info.count, filling: info.filling, hasMore };
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      } catch {
        // ignore transient network glitches
      }
    };

    void checkStats();
    pollTimerRef.current = window.setInterval(() => {
      void checkStats();
    }, 1500);

    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeTab, categoryMeta]);

  const runSearch = useCallback(
    async (rawQuery: string, continuation?: OnlineContinuation | null) => {
      const q = rawQuery.trim();
      if (!q) return;

      if (continuation) setLoadingMore(true);
      else {
        setLoading(true);
        setActiveTab('search');
        setActiveQuery(q);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams({ q });
        if (continuation) {
          params.set('token', continuation.token);
          params.set('key', continuation.key);
          params.set('ver', continuation.ver);
        }
        const res = await fetch(`/api/online/search?${params.toString()}`);
        if (!res.ok) throw new Error('Search failed');
        const data = (await res.json()) as {
          items: OnlineVideoItem[];
          continuation: OnlineContinuation | null;
        };

        if (continuation) {
          setSearchResults((prev) => dedupeOnlineItems([...prev, ...data.items]));
        } else {
          setSearchResults(dedupeOnlineItems(data.items));
        }
        setSearchContinuation(data.continuation);
      } catch {
        setErrorMsg('Search failed — please check your internet connection and try again.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  const visibleItems: OnlineVideoItem[] = useMemo(() => {
    const raw =
      activeTab === 'search'
        ? searchResults
        : activeTab === 'saved'
        ? favourites
        : categoryItems[activeTab];
    return dedupeOnlineItems(
      raw.filter((item) => isVideoSongOnly(item) && matchesCategoryClient(item, activeTab))
    );
  }, [activeTab, searchResults, favourites, categoryItems]);

  const handlePlayCard = useCallback(
    (item: OnlineVideoItem) => {
      onPlayOnline(item, visibleItems);
    },
    [onPlayOnline, visibleItems]
  );

  const canLoadMore =
    activeTab === 'search'
      ? Boolean(searchContinuation)
      : activeTab === 'saved'
      ? false
      : categoryMeta[activeTab].hasMore;

  const handleLoadMore = useCallback(() => {
    if (loadingMore || loading) return;
    if (activeTab === 'search' && searchContinuation) {
      void runSearch(activeQuery, searchContinuation);
    } else if (activeTab !== 'search' && activeTab !== 'saved') {
      void fetchCategory(activeTab, { offset: categoryItems[activeTab].length });
    }
  }, [activeTab, activeQuery, categoryItems, fetchCategory, loading, loadingMore, runSearch, searchContinuation]);

  // Smooth infinite scroll trigger
  useEffect(() => {
    const node = loadMoreTriggerRef.current;
    if (!node || !canLoadMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          handleLoadMore();
        }
      },
      { rootMargin: '280px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [canLoadMore, handleLoadMore]);

  const activeCategoryMeta =
    activeTab !== 'search' && activeTab !== 'saved' ? categoryMeta[activeTab] : null;

  return (
    <div className="space-y-4 animate-view-enter">
      {/* Header Banner + Million+ Search Bar (scrolls away naturally so songs get the full screen) */}
      <section className="glass-card-3d rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl icon-cube-3d flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[var(--app-text)]">
                Online Video Songs
              </h1>
              <p className="text-xs sm:text-sm text-[var(--app-text-muted)]">
                500+ official HD video songs in Hindi, Bhojpuri, Punjabi, Haryanvi, Bhakti &amp; 90s Hits
              </p>
            </div>
          </div>

          {activeTab !== 'saved' && activeTab !== 'search' && (
            <TactileButton
              variant="secondary"
              size="sm"
              onClick={() => fetchCategory(activeTab, { offset: 0, refresh: true })}
              disabled={refreshing}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Updating…' : 'Latest Refresh'}
            </TactileButton>
          )}
        </div>

        {/* Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(searchInput);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--app-text-muted)] pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search any song name, movie name, or singer (1M+ songs)..."
              className="w-full h-11 pl-10 pr-10 rounded-2xl border border-[var(--app-border-strong)] bg-[var(--app-bg)]/75 text-sm text-[var(--app-text)] placeholder:text-[var(--app-text-muted)] outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  if (activeTab === 'search') setActiveTab('hindi');
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-black/10 flex items-center justify-center cursor-pointer text-[var(--app-text-muted)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <TactileButton type="submit" variant="primary" className="h-11 px-5 shrink-0">
            <Search className="w-4 h-4" />
            <span>Search</span>
          </TactileButton>
        </form>

        {/* Trending Quick Search Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0 mr-0.5" />
          {QUICK_SEARCHES.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setSearchInput(term);
                void runSearch(term);
              }}
              className="px-3 py-1 rounded-full text-xs font-medium border border-[var(--app-border)] bg-[var(--app-bg)]/60 hover:bg-[var(--app-accent-soft)] text-[var(--app-text)] whitespace-nowrap cursor-pointer transition"
            >
              {term}
            </button>
          ))}
        </div>
      </section>

      {/* ONLY Category Tabs stay frozen cleanly at the top while songs scroll full-height underneath */}
      <div
        className="sticky top-0 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2.5 border-b border-[var(--app-border)]"
        style={{ backgroundColor: 'var(--app-bg)' }}
      >
        <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {CATEGORIES.map((cat) => {
            const active = activeTab === cat.id;
            const count = categoryMeta[cat.id].totalLoaded;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveTab(cat.id)}
                className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shrink-0 ${
                  active
                    ? `bg-gradient-to-r ${cat.gradient} text-white shadow-md`
                    : 'glass-card-3d text-[var(--app-text)] hover:scale-[1.01]'
                }`}
              >
                <span>{cat.label}</span>
                <span className={`hidden xl:inline text-[10.5px] font-medium ${active ? 'text-white/85' : 'text-[var(--app-text-muted)]'}`}>
                  {cat.native}
                </span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular ${
                      active ? 'bg-white/25 text-white' : 'bg-[var(--app-accent-soft)] text-[var(--app-text)]'
                    }`}
                  >
                    {count >= 500 ? '500+' : count}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shrink-0 ${
              activeTab === 'saved'
                ? 'btn-3d-primary'
                : 'glass-card-3d text-[var(--app-text)]'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>Saved</span>
            {favourites.length > 0 && (
              <span className="text-[10.5px] font-mono-tabular opacity-85">{favourites.length}</span>
            )}
          </button>
        </div>
      </div>

      {/* Active feed status line */}
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--app-text-muted)] px-1">
        <span className="font-medium flex items-center gap-1.5">
          {activeTab === 'search' ? (
            <>
              <Sparkles className="w-3.5 h-3.5 text-[var(--app-accent)]" />
              Results for “{activeQuery}” · {searchResults.length} loaded (scroll for more)
            </>
          ) : activeTab === 'saved' ? (
            <>Saved online favourite songs ({favourites.length})</>
          ) : (
            <>
              Showing {visibleItems.length} of{' '}
              {activeCategoryMeta && activeCategoryMeta.totalLoaded > 0
                ? `${activeCategoryMeta.totalLoaded}${activeCategoryMeta.filling ? '+ (loading more latest…)' : ''}`
                : '500+'}{' '}
              {activeTab.toUpperCase()} songs
            </>
          )}
        </span>
        {activeCategoryMeta?.filling && activeCategoryMeta.totalLoaded < 500 && (
          <span className="inline-flex items-center gap-1 text-[var(--app-accent)] font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Syncing latest ({activeCategoryMeta.totalLoaded}/500+)
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-[var(--app-text)] flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <TactileButton
            variant="secondary"
            size="sm"
            onClick={() =>
              activeTab === 'search'
                ? runSearch(activeQuery)
                : activeTab !== 'saved' && fetchCategory(activeTab, { offset: 0, refresh: true })
            }
          >
            Retry
          </TactileButton>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && visibleItems.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="glass-card-3d rounded-3xl overflow-hidden animate-pulse">
              <div className="aspect-video bg-[var(--app-accent-soft)]" />
              <div className="p-3.5 space-y-2">
                <div className="h-3.5 rounded bg-[var(--app-accent-soft)] w-4/5" />
                <div className="h-3 rounded bg-[var(--app-accent-soft)] w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="glass-card-3d rounded-3xl p-10 text-center space-y-2">
          <p className="font-display font-bold text-lg text-[var(--app-text)]">
            {activeTab === 'saved'
              ? 'No saved online songs yet'
              : 'No songs found'}
          </p>
          <p className="text-sm text-[var(--app-text-muted)]">
            {activeTab === 'saved'
              ? 'Tap the heart icon on any online song to save it here for instant replay.'
              : 'Try searching another song name, movie name, or tap Latest Refresh.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleItems.map((item, idx) => (
            <OnlineVideoCard
              key={item.id}
              item={item}
              fav={favouriteIds.has(item.id)}
              priority={idx < 4}
              onPlay={handlePlayCard}
              onToggleFav={onToggleFavourite}
              onDownload={onDownloadOnline}
            />
          ))}
        </div>
      )}

      {/* Infinite Scroll + Load More */}
      {canLoadMore && (
        <div ref={loadMoreTriggerRef} className="flex justify-center pt-2 pb-6">
          <TactileButton variant="secondary" onClick={handleLoadMore} disabled={loadingMore}>
            {loadingMore ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading more songs…
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Load More Songs
              </>
            )}
          </TactileButton>
        </div>
      )}
    </div>
  );
}
