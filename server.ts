import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type OnlineCategory = 'hindi' | 'bhojpuri' | 'punjabi' | 'haryanvi' | 'bhakti' | 'hits90s';

interface OnlineVideoItem {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  published: string;
  thumbnailUrl: string;
  category: OnlineCategory | 'search';
  sourceType: 'youtube' | 'itunes';
  previewUrl?: string;
  album?: string;
}

interface ContinuationState {
  token: string;
  key: string;
  ver: string;
}

interface CategoryCache {
  items: OnlineVideoItem[];
  seenIds: Set<string>;
  seenKeys: Set<string>;
  seenShort: Map<string, number[]>;
  updatedAt: number;
  filling: boolean;
  targetCount: number;
  error?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const CACHE_TTL_MS = 20 * 60 * 1000; // Auto-refresh every 20 minutes
const TARGET_CATEGORY_COUNT = 540;
const DISK_CACHE_FILE = '/tmp/siddhi-online-cache-v3.json';
const FETCH_TIMEOUT_MS = 4500;
const REFRESH_SYNC_WAIT_MS = 2200;
const MAX_CONCURRENT_YT_FETCHES = 8;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Global semaphore so background sync never floods Node event loop with 40 simultaneous 1.7MB downloads
let activeFetches = 0;
const fetchWaiters: Array<() => void> = [];

async function withFetchSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeFetches >= MAX_CONCURRENT_YT_FETCHES) {
    await new Promise<void>((resolve) => fetchWaiters.push(resolve));
  }
  activeFetches++;
  try {
    return await task();
  } finally {
    activeFetches--;
    const next = fetchWaiters.shift();
    if (next) next();
  }
}

const MAX_VIDEO_SONG_SECONDS = 9 * 60; // 9 min max (drops 10m-3h audio jukeboxes & mixes)
const MIN_VIDEO_SONG_SECONDS = 50; // 50 sec min (drops short teasers/reels/ringtones)

const CATEGORY_QUERIES: Record<OnlineCategory, string[]> = {
  hindi: [
    'latest hindi official video song 2026',
    'new bollywood video song 2026',
    'new bollywood official music video 2025',
    'trending hindi video song t-series',
    'arijit singh official video song',
    'bollywood romantic official video song',
    'new hindi movie full video song',
    'hindi party dance full video song',
    'shreya ghoshal official video song',
    'vishal mishra official video song',
    'jubin nautiyal official video song',
    'atif aslam official video song',
    'neha kakkar official video song',
    'badshah official music video',
    '90s bollywood full video song',
    '2000s bollywood full video song',
    'hindi sad song official video',
    'shah rukh khan movie video song',
    'salman khan movie video song',
    'ranbir kapoor movie video song',
    'armaan malik official video song',
    'sonu nigam full video song',
    'kumar sanu full video song',
    'udit narayan full video song',
    'bollywood item song full video',
    'sachin jigar movie full video song',
    'pritam bollywood full video song',
    'ar rahman hindi full video song',
    'b praak official video song',
    'darshan raval official video song',
    'stebin ben official video song',
    'sunidhi chauhan full video song',
    'hrithik roshan dance video song',
    'akshay kumar movie video song',
    'deepika padukone movie video song',
    'shraddha kapoor movie video song',
    'varun dhawan movie video song',
    'katrina kaif dance video song',
    'sony music india official video song',
    'zee music company official video song',
    'tips official hindi full video song',
    'saregama music official video song',
    'yrf hindi full video song',
    't-series new hindi full video song',
    'hindi romantic movie video song 2025',
  ],
  bhojpuri: [
    'latest bhojpuri official video song 2026',
    'new bhojpuri full video song 2025 2026',
    'pawan singh new official video song',
    'khesari lal yadav new video song',
    'shilpi raj new official video song',
    'neelkamal singh new video song',
    'samar singh official video song',
    'arvind akela kallu new video song',
    'ritesh pandey official video song',
    'dinesh lal yadav nirahua video song',
    'bhojpuri dj full video song',
    'bhojpuri romantic full video song',
    'bhojpuri movie full video song',
    'pramod premi official video song',
    'ankush raja official video song',
    'gunjan singh official video song',
    'tuntun yadav official video song',
    'bhojpuri chhath geet official video',
    'bhojpuri holi official video song',
    'bhojpuri bol bam video song',
    'bhojpuri vivah geet video song',
    'akanksha dubey video song',
    'amrapali dubey full video song',
    'antara singh priyanka video song',
    'karishma kakkar video song',
    'shivani singh official video song',
    'bhojpuri party full video song',
    'bhojpuri superhit official video song',
    'khesari lal hit video song',
    'pawan singh hit video song',
    'akanksha puri bhojpuri video song',
    'namrata malla bhojpuri video song',
    'shweta mahara bhojpuri video song',
    'kajal raghwani bhojpuri video song',
    'akansha dubey bhojpuri dance video',
    'wave music bhojpuri video song',
    'saregama hum bhojpuri video song',
    'global music junction bhojpuri video',
    'drj records bhojpuri video song',
    't-series hamar bhojpuri video song',
  ],
  punjabi: [
    'latest punjabi official music video 2026',
    'new punjabi full video song 2025 2026',
    'diljit dosanjh official music video',
    'karan aujla official music video',
    'ap dhillon official music video',
    'sidhu moose wala official music video',
    'shubh official music video',
    'yo yo honey singh official video song',
    'guru randhawa official video song',
    'harrdy sandhu official music video',
    'amrinder gill official video song',
    'b praak punjabi official video song',
    'punjabi romantic official video song',
    'punjabi party official music video',
    'punjabi movie full video song',
    'parmish verma official video song',
    'ammy virk official video song',
    'jass manak official video song',
    'gippy grewal official video song',
    'badshah punjabi official video song',
    'jordan sandhu official video song',
    'nimrat khaira official video song',
    'sunanda sharma official video song',
    'amrit maan official video song',
    'garry sandhu official video song',
    'mankirt aulakh official video song',
    'arjan dhillon official video song',
    'prem dhillon official video song',
    'talwiinder official music video',
    'trending punjabi music video',
    'speed records punjabi official video',
    't-series apna punjab video song',
    'white hill music official video song',
    'jass records punjabi video song',
    'saregama punjabi official video song',
    'neeru bajwa punjabi video song',
    'sonam bajwa punjabi video song',
    'sargun mehta punjabi video song',
    'jassi gill official video song',
    'kulwinder billa official video song',
  ],
  haryanvi: [
    'latest haryanvi official video song 2026',
    'new haryanvi full video song 2025 2026',
    'sapna choudhary official video song',
    'renuka panwar official video song',
    'masoom sharma official video song',
    'khasa aala chahar official video song',
    'dhanda nyoliwala official music video',
    'raju punjabi official video song',
    'gulzaar chhaniwala official video song',
    'ajay hooda official video song',
    'md kd official video song',
    'haryanvi dj hit official video song',
    'haryanvi romantic official video song',
    'bintu pabra official video song',
    'kp kundu official video song',
    'diler kharkiya official video song',
    'aman jaji official video song',
    'amit dhull official video song',
    'sumit goswami official video song',
    'pranjal dahiya official video song',
    'anjali raghav official video song',
    'komal choudhary official video song',
    'haryanvi wedding dj video song',
    'haryanvi trending full video song',
    'devender ahlawat official video song',
    'pardeep boora official video song',
    'surender romio official video song',
    'superhit haryanvi official video song',
    'sonotek haryanvi official video song',
    'white hill dhaakad video song',
    'desire haryanvi official video song',
    'naveen naru official video song',
    'k d official video song haryanvi',
    'shiva choudhary haryanvi video song',
    'kay d haryanvi official video song',
    'vijay varma haryanvi video song',
    'anjali 99 haryanvi video song',
    'khatri haryanvi official video song',
    'ruhanika haryanvi video song',
    'diler kharkiya new video 2025',
  ],
  bhakti: [
    // Interleaved Hindi, Bhojpuri & Punjabi latest official Bhakti video songs
    'latest hindi bhakti official video song 2026',
    'latest bhojpuri bhakti official video song 2026',
    'latest punjabi bhakti dharmik official video song 2026',
    'new shiv bhajan official video song t-series',
    'pawan singh bhakti devi geet official video song',
    'new punjabi shabad gurbani official video 2026',
    'jubin nautiyal bhakti official video song',
    'khesari lal yadav bhakti official video song',
    'diljit dosanjh dharmik punjabi video song',
    'b praak shiv bhajan official video song',
    'bhojpuri bol bam official video song 2026',
    'punjabi mata bhajan official video song',
    'hansraj raghuwanshi official video song',
    'bhojpuri chhath geet official video song',
    'b praak punjabi dharmik video song',
    'hindi hanuman bhajan official video song',
    'shilpi raj bhakti official video song',
    'gurdas maan punjabi dharmik video song',
    'hindi krishna bhajan official video song',
    'neelkamal singh bhakti official video song',
    'satinder sartaaj dharmik punjabi video song',
    'hindi ram bhajan official video song',
    'arvind akela kallu bhakti video song',
    'kanwar grewal punjabi sufi dharmik video',
    'hindi mata rani bhajan official video song',
    'ritesh pandey bhakti official video song',
    'nooran sisters punjabi dharmik video song',
    'sachet parampara bhakti official video song',
    'pramod premi bhakti official video song',
    'kulwinder billa dharmik video song',
    'vishal mishra bhakti official video song',
    'ankush raja bhakti official video song',
    'master saleem mata bhajan official video',
    'sonu nigam bhakti official video song',
    'dinesh lal nirahua bhakti video song',
    'lakhwinder wadali dharmik video song',
    'anuradha paudwal bhakti official video song',
    'samar singh bhakti official video song',
    'punjabi shiv bhajan official video song',
    'lakhbir singh lakha official video song',
    'bhojpuri devi geet full video song',
    'punjabi waheguru simran official video',
    'shreya ghoshal bhakti official video song',
    'bhojpuri shiv bhajan official video song',
    'punjabi hanuman bhajan official video',
    'hindi ganesh bhajan official video song',
    'gunjan singh bhakti official video song',
    'punjabi krishna bhajan official video',
    'hindi navratri garba bhakti video song',
    'bhojpuri ram bhajan official video song',
    't-series bhakti sagar official video song',
    'hindi sai baba bhajan official video song',
    't-series hamaar bhojpuri bhakti video song',
    't-series shabad gurbani official video',
  ],
  hits90s: [
    '90s bollywood hindi movie full video song',
    'dilwale dulhania le jayenge full video song',
    'kuch kuch hota hai full video song',
    'hum aapke hain koun full video song',
    'dil to pagal hai full video song',
    'raja hindustani full video song',
    'mohra movie full video song',
    'aashiqui 1990 full video song',
    'saajan movie full video song',
    'deewana 1992 movie full video song',
    'baazigar movie full video song',
    'darr movie full video song',
    'karan arjun movie full video song',
    'rangeela 1995 movie full video song',
    'taal movie full video song',
    'hum dil de chuke sanam full video song',
    'judwaa 1997 full video song',
    'coolie no 1 1995 full video song',
    'hero no 1 1997 full video song',
    'biwi no 1 1999 full video song',
    'khalnayak movie full video song',
    'hum 1991 movie full video song',
    'beta 1992 movie full video song',
    'damini movie full video song',
    'andaz apna apna full video song',
    'gupt 1997 movie full video song',
    'pardes 1997 movie full video song',
    'ishq 1997 movie full video song',
    'border 1997 movie full video song',
    'sarfarosh 1999 full video song',
    'ghulam 1998 movie full video song',
    'dil se 1998 movie full video song',
    'jo jeeta wohi sikandar full video song',
    'main khiladi tu anari full video song',
    'chalte chalte 90s hindi full video song',
    'phool aur kaante full video song',
    'diljale movie full video song',
    'dil 1990 aamir madhuri full video song',
    'sadak 1991 movie full video song',
    'hum hai rahi pyar ke full video song',
    'yes boss 1997 full video song',
    'duet 90s kumar sanu alka yagnik full video',
    'udit narayan 90s hindi full video song',
    'kumar sanu 90s hit full video song',
    'alka yagnik 90s hit full video song',
    'kavita krishnamurthy 90s full video song',
    'anuradha paudwal 90s full video song',
    'abhijeet bhattacharya 90s full video song',
    'sonu nigam 90s hindi full video song',
    'govinda karisma 90s full video song',
    'shah rukh khan 90s full video song',
    'salman khan 90s movie full video song',
    'aamir khan 90s movie full video song',
    'madhuri dixit 90s hit full video song',
    'raveena tandon 90s full video song',
    'ajay devgn 90s movie full video song',
  ],
};

const ALL_CATEGORIES: OnlineCategory[] = [
  'hindi',
  'bhojpuri',
  'punjabi',
  'haryanvi',
  'bhakti',
  'hits90s',
];

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

const categoryCaches = new Map<OnlineCategory, CategoryCache>();

function getOrCreateCache(cat: OnlineCategory): CategoryCache {
  let cache = categoryCaches.get(cat);
  if (!cache) {
    cache = {
      items: [],
      seenIds: new Set<string>(),
      seenKeys: new Set<string>(),
      seenShort: new Map<string, number[]>(),
      updatedAt: 0,
      filling: false,
      targetCount: TARGET_CATEGORY_COUNT,
    };
    categoryCaches.set(cat, cache);
  }
  return cache;
}

// Known artist/label/filler prefixes so dedupe focuses strictly on the actual song name
const SONG_NOISE_WORDS_RE =
  /\b(official|full|video|videos|song|songs|music|audio|4k|8k|hd|uhd|fhd|remastered|new|latest|20\d{2}|19\d{2}|version|special|trending|viral|superhit|super|hit|hits|best|evergreen|timeless|classics|classic|original|sub|english|subtitle|subtitles|español|espanol|with|title|track|movie|film|ft|feat|featuring|starring|by|from|the|and|bhojpuri|hindi|punjabi|haryanvi|haryanavi|bollywood|bhakti|geet|devotional|dharmik|t\s*series|saregama|yrf|sony|zee|tips|venus|wave|speed|records|gmj|global|junction|bhushan|kumar|world|ent|entertainment|films|production|live|performance|sad|romantic|party|dj|dance|power\s*star|का|पॉवरफुल|का\s+नया|नया|गाना|सोंग|वीडियो|सुपरहिट|भोजपुरी|हिंदी|पंजाबी|हरियाणवी|भक्ति|देवी|गीत)\b/gi;

const ARTIST_ONLY_SEG_RE =
  /^(pawan\s*singh|khesari\s*lal\s*yadav|khesari\s*lal|khesari|shilpi\s*raj|neelkamal\s*singh|neelkamal|arvind\s*akela\s*kallu|kallu|ritesh\s*pandey|samar\s*singh|pramod\s*premi(\s*yadav)?|ankush\s*raja|gunjan\s*singh|dinesh\s*lal(\s*yadav)?|nirahua|akanksha\s*puri|akanksha\s*dubey|amrapali(\s*dubey)?|kajal\s*raghwani|namrata\s*malla|khushi\s*kakkar|karishma\s*kakkar|shivani\s*singh|antara\s*singh|dimpal\s*singh|sapna\s*chauhan|shweta\s*mahara|mahi\s*srivastav|astha\s*singh|aavya\s*dubey|diljit\s*dosanjh|karan\s*aujla|sidhu\s*moose\s*wala|ap\s*dhillon|shubh|yo\s*yo\s*honey\s*singh|honey\s*singh|guru\s*randhawa|b\s*praak|badshah|mankirt\s*aulakh|gurlej\s*akhtar|gurlez\s*akhtar|parmish\s*verma|gippy\s*grewal|ammy\s*virk|jass\s*manak|nimrat\s*khaira|garry\s*sandhu|amrinder\s*gill|sunanda\s*sharma|amrit\s*maan|sapna\s*choudhary|renuka\s*panwar|masoom\s*sharma|khasa\s*aala\s*chahar|gulzaar\s*chhaniwala|ajay\s*hooda|dhanda\s*nyoliwala|raju\s*punjabi|bintu\s*pabra|pranjal\s*dahiya|shah\s*rukh\s*khan|salman\s*khan|aamir\s*khan|akshay\s*kumar|ajay\s*devgn|hrithik\s*roshan|govinda|kajol|rani\s*mukerji|madhuri\s*dixit|karisma\s*kapoor|raveena\s*tandon|kumar\s*sanu|udit\s*narayan|alka\s*yagnik|lata\s*mangeshkar|sonu\s*nigam|asha\s*bhosle|anuradha\s*paudwal|kavita\s*krishnamurthy|abhijeet(\s*bhattacharya)?|arijit\s*singh|shreya\s*ghoshal|jubin\s*nautiyal|vishal\s*mishra|hansraj\s*raghuwanshi|sachet\s*tandon|parampara\s*tandon|sachet\s*parampara|lakhbir\s*singh\s*lakha|t\s*series|sony\s*music(\s*india)?|zee\s*music|saregama|tips\s*official|wave\s*music|pammy\s*records|speed\s*records|white\s*hill|jass\s*records|yrf|bhushan\s*kumar|neha\s*kakkar|atif\s*aslam)$/i;

const HAS_DEVANAGARI_RE = /[\u0900-\u097F]/;

function cleanSongSegment(seg: string): string {
  return seg
    .replace(/[#@()[\]{}.,!?"'~_+/\\*•&]+/g, ' ')
    .replace(SONG_NOISE_WORDS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-–—:,;'"!?().#]+/g, '')
    .replace(/(.)\1+/g, '$1');
}

function extractSongDedupeInfo(item: { title: string; duration: string }): {
  strongKeys: string[];
  shortKey: string | null;
  secs: number | null;
} {
  const secs = parseDurationSeconds(item.duration);
  // Split on pipes, dashes, colons, and emojis so song title is isolated cleanly from actor/movie tags
  const rawSegments = item.title
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]+/gu, ' | ')
    .split(/[|\-–—:]+/);

  const candidates: Array<{ clean: string; compact: string; isDeva: boolean }> = [];
  for (const raw of rawSegments) {
    const clean = cleanSongSegment(raw);
    if (!clean || clean.length < 3) continue;
    // Drop pure hashtags/artist/actor/label segments
    if (ARTIST_ONLY_SEG_RE.test(clean)) continue;
    // Drop segments that are strictly "Singer1, Singer2"
    const parts = clean.split(/[,&]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0 && parts.every((p) => ARTIST_ONLY_SEG_RE.test(p))) continue;

    const compact = compactKey(clean);
    if (compact.length < 3) continue;
    candidates.push({ clean, compact, isDeva: HAS_DEVANAGARI_RE.test(clean) });
    if (candidates.length >= 2) break;
  }

  // Only keep the primary song segment, plus the 2nd segment ONLY when it's a script translation (Devanagari <-> Latin)
  const picked: Array<{ compact: string }> = [];
  if (candidates.length > 0) {
    picked.push(candidates[0]);
    if (candidates.length > 1 && candidates[0].isDeva !== candidates[1].isDeva) {
      picked.push(candidates[1]);
    }
  }

  const strongKeys: string[] = [];
  let shortKey: string | null = null;
  for (const p of picked) {
    if (p.compact.length >= 7) {
      strongKeys.push(p.compact);
    } else if (p.compact.length >= 4 && !shortKey) {
      shortKey = p.compact;
    }
  }
  return { strongKeys, shortKey, secs };
}

function isDuplicateAndMark(
  item: OnlineVideoItem,
  seenIds: Set<string>,
  seenKeys: Set<string>,
  seenShort: Map<string, number[]>
): boolean {
  if (seenIds.has(item.id)) return true;
  const info = extractSongDedupeInfo(item);
  for (const k of info.strongKeys) {
    if (seenKeys.has(k)) return true;
  }
  if (info.shortKey && info.secs !== null) {
    const existingSecs = seenShort.get(info.shortKey);
    if (existingSecs && existingSecs.some((s) => Math.abs(s - info.secs!) <= 40)) {
      return true;
    }
  }
  // Not a duplicate — mark all identifiers
  seenIds.add(item.id);
  for (const k of info.strongKeys) {
    seenKeys.add(k);
  }
  if (info.shortKey && info.secs !== null) {
    const list = seenShort.get(info.shortKey);
    if (list) list.push(info.secs);
    else seenShort.set(info.shortKey, [info.secs]);
  }
  return false;
}

function dedupeOnlineList(items: OnlineVideoItem[]): OnlineVideoItem[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const seenShort = new Map<string, number[]>();
  const out: OnlineVideoItem[] = [];
  for (const item of items) {
    if (!isDuplicateAndMark(item, seenIds, seenKeys, seenShort)) {
      out.push(item);
    }
  }
  return out;
}

const BLOCKED_TITLE_REGEX =
  /\b(jukebox|non[\s-]*stop|full\s*album|playlist|mashup|mega\s*mix|megamix|compilation|back\s*to\s*back|all\s+songs|all\s+viral|top\s*0?\d{1,3}|year\s*end\s*mix|party\s*mix|dj\s*mix|house\s*party\s*mix|official\s*audio|full\s*audio|audio\s*only|audio\s*song|audio\s*jukebox|audio\s*track|audio\s*version|\baudio\b|lyrical|lyric\s*video|lyrics\s*video|lyrics?|lofi|lo-fi|slowed|reverb|8d\s*audio|karaoke|instrumental|ringtone|mp3|full\s*movie|podcast|interview|reaction|live\s*concert|full\s*concert|mind\s*relaxing|\d+\s*hours?|\d+\s*hr\b|video\s*jukebox|songs\s*collection|trailer|teaser|promo)\b/i;

const BLOCKED_CHANNEL_REGEX = /(-\s*topic$|\bjukebox\b|\blofi\b|\bplaylist\b|\blyrical\b|\baudio\b)/i;

// Strict category purity rules so Punjabi/Haryanvi/Hindi never leak into Bhojpuri (and vice versa)
const PUNJABI_MARKERS_RE =
  /(\bpunjabi\b|\bgurmukhi\b|[\u0A00-\u0A7F]|\bdiljit\s*dosanjh\b|\bsidhu\s*moose\b|\bkaran\s*aujla\b|\bap\s*dhillon\b|\bshubh\b|\bmankirt\s*aulakh\b|\bgurlej\s*akhtar\b|\bgurlez\s*akhtar\b|\bparmish\s*verma\b|\bgippy\s*grewal\b|\bammy\s*virk\b|\bjass\s*manak\b|\bnimrat\s*khaira\b|\bgarry\s*sandhu\b|\barjan\s*dhillon\b|\bprem\s*dhillon\b|\btalwiinder\b|\bspeed\s*records\b|\bwhite\s*hill\s*music\b|\bjass\s*records\b|\bapna\s*punjab\b|\bamrinder\s*gill\b|\bb\s*praak\b|\bguru\s*randhawa\b|\bsunanda\s*sharma\b|\bamrit\s*maan\b|\bjordan\s*sandhu\b|\bjassi\s*gill\b|\bkulwinder\s*billa\b|\bbhangra\b|\bgurbani\b|\bshabad\b|\bwaheguru\b)/i;

const HARYANVI_MARKERS_RE =
  /(\bharyanvi\b|\bsapna\s*choudhary\b|\brenuka\s*panwar\b|\bmasoom\s*sharma\b|\bgulzaar\s*chhaniwala\b|\bajay\s*hooda\b|\bdhanda\s*nyoliwala\b|\bsonotek\s*haryanvi\b|\bbintu\s*pabra\b|\braju\s*punjabi\b|\bkhasa\s*aala\s*chahar\b|\bpranjal\s*dahiya\b|\bwhite\s*hill\s*dhaakad\b|\bnav\s*haryanvi\b)/i;

const BHOJPURI_NEGATIVE_RE =
  /(\bpunjabi\b|\bgurmukhi\b|[\u0A00-\u0A7F]|\bharyanvi\b|\bdiljit\s*dosanjh\b|\bsidhu\s*moose\b|\bkaran\s*aujla\b|\bap\s*dhillon\b|\bshubh\b|\bmankirt\b|\bgurlej\b|\bgurlez\b|\bparmish\b|\bgippy\s*grewal\b|\bammy\s*virk\b|\bjass\s*manak\b|\bnimrat\s*khaira\b|\bgarry\s*sandhu\b|\barjan\s*dhillon\b|\bprem\s*dhillon\b|\btalwiinder\b|\bspeed\s*records\b|\bwhite\s*hill\s*music\b|\bjass\s*records\b|\bapna\s*punjab\b|\bamrinder\s*gill\b|\bb\s*praak\b|\bguru\s*randhawa\b|\bsunanda\s*sharma\b|\bamrit\s*maan\b|\bjordan\s*sandhu\b|\bsapna\s*choudhary\b|\brenuka\s*panwar\b|\bmasoom\s*sharma\b|\bgulzaar\s*chhaniwala\b|\bajay\s*hooda\b|\bdhanda\s*nyoliwala\b|\bsonotek\b|\bbintu\s*pabra\b|\braju\s*punjabi\b|\bkhasa\s*aala\b|\bbollywood\b)/i;

const BHOJPURI_POSITIVE_RE =
  /(\bbhojpuri\b|\bbhojpuriya\b|\bpawan\s*singh\b|\bkhesari\b|\bshilpi\s*raj\b|\bneelkamal\b|\bnirahua\b|\bdinesh\s*lal\b|\barvind\s*akela\b|\bkallu\b|\britesh\s*pandey\b|\bsamar\s*singh\b|\bpramod\s*premi\b|\bankush\s*raja\b|\bgunjan\s*singh\b|\btuntun\b|\bakanksha\s*dubey\b|\bakanksha\s*puri\b|\bamrapali\b|\bkajal\s*raghwani\b|\bnamrata\s*malla\b|\brakesh\s*mishra\b|\bchhath\b|\bbol\s*bam\b|\bdevi\s*geet\b|\bsaregama\s*hum\s*bhojpuri\b|\bwave\s*music\b|\bglobal\s*music\s*junction\b|\bhamaar\s*bhojpuri\b|\bhamar\s*bhojpuri\b|\bworldwide\s*records\s*bhojpuri\b|\bteam\s*films\b|\badi\s*shakti\b|\braja\s*ji\b|\bkamariya\b|\bbalam\b|\bsaiya\b|\bsaaiya\b|\bcholiya\b|\blehenga\b|\bbhauji\b|\bdevar\b|\bbhatar\b|\bmarad\b|\bkhushi\s*kakkar\b|\bkarishma\s*kakkar\b|\bshivani\s*singh\b|\bantara\s*singh\b|\bdimpal\s*singh\b|\bsapna\s*chauhan\b|\bshweta\s*mahara\b|\bmahi\s*srivastav\b|\bastha\s*singh\b|\bgolu\s*gold\b|\bmagahi\b|\bmaithili\b|\bbihari\b|\bpurvanchal\b|\bchokha\s*music\b|\bmeera\s*music\b|\baraddhya\s*music\b)/i;

function matchesCategory(
  item: { title: string; channel: string },
  category: OnlineCategory | 'search'
): boolean {
  if (category === 'search' || category === 'bhakti') return true;
  const text = `${item.title} ${item.channel}`;
  if (category === 'bhojpuri') {
    if (BHOJPURI_NEGATIVE_RE.test(text)) return false;
    return BHOJPURI_POSITIVE_RE.test(text);
  }
  if (category === 'punjabi') {
    if (BHOJPURI_POSITIVE_RE.test(text) || HARYANVI_MARKERS_RE.test(text)) return false;
    return true;
  }
  if (category === 'haryanvi') {
    if (BHOJPURI_POSITIVE_RE.test(text) || /[\u0A00-\u0A7F]|\bpunjabi\s*song\b|\bspeed\s*records\b|\bdiljit\s*dosanjh\b|\bkaran\s*aujla\b|\bsidhu\s*moose\b/i.test(text)) {
      return false;
    }
    return true;
  }
  if (category === 'hindi' || category === 'hits90s') {
    if (BHOJPURI_POSITIVE_RE.test(text) || HARYANVI_MARKERS_RE.test(text) || PUNJABI_MARKERS_RE.test(text)) {
      return false;
    }
    return true;
  }
  return true;
}

function parseDurationSeconds(duration: string): number | null {
  const clean = duration.trim();
  if (!/^\d{1,2}(:\d{2}){1,2}$/.test(clean)) return null;
  const parts = clean.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function isSingleVideoSong(
  item: {
    title: string;
    channel: string;
    duration: string;
    sourceType?: 'youtube' | 'itunes';
  },
  category: OnlineCategory | 'search' = 'search'
): boolean {
  if (item.sourceType === 'itunes') {
    // iTunes results are fetched strictly with media=musicVideo
    return matchesCategory(item, category);
  }
  const secs = parseDurationSeconds(item.duration);
  if (secs === null) return false; // Exclude live streams, mixes & missing lengths
  if (secs < MIN_VIDEO_SONG_SECONDS || secs > MAX_VIDEO_SONG_SECONDS) return false;
  if (BLOCKED_TITLE_REGEX.test(item.title)) return false;
  if (BLOCKED_CHANNEL_REGEX.test(item.channel.trim())) return false;
  if (!matchesCategory(item, category)) return false;
  return true;
}

let saveDiskTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSaveDiskCache() {
  if (saveDiskTimer) return;
  saveDiskTimer = setTimeout(() => {
    saveDiskTimer = null;
    const payload: Record<string, { items: OnlineVideoItem[]; updatedAt: number }> = {};
    for (const [cat, cache] of categoryCaches.entries()) {
      if (cache.items.length > 0) {
        payload[cat] = { items: cache.items, updatedAt: cache.updatedAt };
      }
    }
    void fs.promises.writeFile(DISK_CACHE_FILE, JSON.stringify(payload), 'utf8').catch(() => {
      // ignore disk write errors
    });
  }, 1500);
}

function loadDiskCache() {
  try {
    if (!fs.existsSync(DISK_CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DISK_CACHE_FILE, 'utf8')) as Record<
      string,
      { items?: OnlineVideoItem[]; updatedAt?: number }
    >;
    for (const cat of ALL_CATEGORIES) {
      const entry = raw[cat];
      if (!entry?.items?.length) continue;
      const cache = getOrCreateCache(cat);
      for (const item of entry.items) {
        if (!isSingleVideoSong(item, cat)) continue;
        if (!isDuplicateAndMark(item, cache.seenIds, cache.seenKeys, cache.seenShort)) {
          cache.items.push(item);
        }
      }
      cache.updatedAt = entry.updatedAt ?? Date.now();
    }
  } catch {
    // ignore corrupted cache
  }
}

function parseYouTubeItems(
  sections: unknown[],
  category: OnlineCategory | 'search'
): { items: OnlineVideoItem[]; contToken: string | null } {
  const items: OnlineVideoItem[] = [];
  let contToken: string | null = null;

  for (const secRaw of sections) {
    const sec = secRaw as {
      continuationItemRenderer?: {
        continuationEndpoint?: { continuationCommand?: { token?: string } };
      };
      itemSectionRenderer?: { contents?: unknown[] };
    };
    if (sec?.continuationItemRenderer) {
      const tok = sec.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token;
      if (tok) contToken = tok;
    }
    const contents = sec?.itemSectionRenderer?.contents ?? [];
    for (const entryRaw of contents) {
      const vr = (entryRaw as { videoRenderer?: Record<string, unknown> })?.videoRenderer;
      if (!vr || typeof vr.videoId !== 'string') continue;
      const videoId = vr.videoId;
      const titleObj = vr.title as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
      const title =
        titleObj?.runs?.map((x) => x.text ?? '').join('') ||
        titleObj?.simpleText ||
        'Untitled Video';
      const ownerObj = vr.ownerText as { runs?: Array<{ text?: string }> } | undefined;
      const channel = ownerObj?.runs?.[0]?.text || 'Music Channel';
      const lengthObj = vr.lengthText as { simpleText?: string } | undefined;
      const duration = lengthObj?.simpleText || '';

      // Filter strictly to single video songs matching this category
      if (!isSingleVideoSong({ title, channel, duration, sourceType: 'youtube' }, category)) {
        continue;
      }

      const viewsObj = vr.shortViewCountText as
        | { simpleText?: string; runs?: Array<{ text?: string }> }
        | undefined;
      const views =
        viewsObj?.simpleText ||
        viewsObj?.runs?.map((x) => x.text ?? '').join('') ||
        '';
      const pubObj = vr.publishedTimeText as { simpleText?: string } | undefined;
      const published = pubObj?.simpleText || '';

      items.push({
        id: `yt-${videoId}`,
        videoId,
        title,
        channel,
        duration,
        views,
        published,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        category,
        sourceType: 'youtube',
      });
    }
  }
  return { items, contToken };
}

function extractJsonStringField(html: string, fieldName: string): string | null {
  const marker = `"${fieldName}":"`;
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const valStart = start + marker.length;
  const end = html.indexOf('"', valStart);
  if (end === -1) return null;
  return html.slice(valStart, end);
}

function extractYtInitialData(html: string): string | null {
  const marker = 'var ytInitialData = ';
  const sIdx = html.indexOf(marker);
  if (sIdx === -1) return null;
  const jsonStart = sIdx + marker.length;
  const eIdx = html.indexOf(';</script>', jsonStart);
  if (eIdx === -1) return null;
  return html.slice(jsonStart, eIdx);
}

async function fetchYouTubeSearchPage(
  query: string,
  category: OnlineCategory | 'search',
  continuation?: ContinuationState,
  highPriority = false
): Promise<{ items: OnlineVideoItem[]; continuation: ContinuationState | null }> {
  const run = async (): Promise<{ items: OnlineVideoItem[]; continuation: ContinuationState | null }> => {
    try {
      if (continuation?.token && continuation?.key) {
        const resp = await fetch(
          `https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(continuation.key)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': USER_AGENT,
              'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8',
            },
            body: JSON.stringify({
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion: continuation.ver || '2.20250101.00.00',
                  hl: 'en',
                  gl: 'IN',
                },
              },
              continuation: continuation.token,
            }),
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          }
        );
        if (!resp.ok) return { items: [], continuation: null };
        const data = (await resp.json()) as {
          onResponseReceivedCommands?: Array<{
            appendContinuationItemsAction?: { continuationItems?: unknown[] };
          }>;
        };
        const sections =
          data.onResponseReceivedCommands?.[0]?.appendContinuationItemsAction?.continuationItems ??
          [];
        const parsed = parseYouTubeItems(sections, category);
        return {
          items: parsed.items,
          continuation: parsed.contToken
            ? { token: parsed.contToken, key: continuation.key, ver: continuation.ver }
            : null,
        };
      }

      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
        query
      )}&hl=en&gl=IN`;
      const resp = await fetch(searchUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) return { items: [], continuation: null };
      const html = await resp.text();
      const rawJson = extractYtInitialData(html);
      if (!rawJson) return { items: [], continuation: null };
      const apiKey = extractJsonStringField(html, 'INNERTUBE_API_KEY');
      const clientVer = extractJsonStringField(html, 'INNERTUBE_CLIENT_VERSION');
      const data = JSON.parse(rawJson) as {
        contents?: {
          twoColumnSearchResultsRenderer?: {
            primaryContents?: {
              sectionListRenderer?: { contents?: unknown[] };
            };
          };
        };
      };
      const sections =
        data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents ?? [];
      const parsed = parseYouTubeItems(sections, category);
      const nextCont =
        parsed.contToken && apiKey
          ? {
              token: parsed.contToken,
              key: apiKey,
              ver: clientVer || '2.20250101.00.00',
            }
          : null;
      return { items: parsed.items, continuation: nextCont };
    } catch {
      return { items: [], continuation: null };
    }
  };

  // User-triggered searches/refreshes bypass the background queue for instant response
  return highPriority ? run() : withFetchSlot(run);
}

async function fetchItunesFallback(
  query: string,
  category: OnlineCategory | 'search',
  limit = 40
): Promise<OnlineVideoItem[]> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      query
    )}&media=musicVideo&country=IN&limit=${limit}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        artworkUrl100?: string;
        previewUrl?: string;
        trackTimeMillis?: number;
        releaseDate?: string;
      }>;
    };
    return (data.results ?? [])
      .filter((r) => r.trackId && r.previewUrl)
      .map((r) => {
        const secs = Math.round((r.trackTimeMillis ?? 0) / 1000);
        const mins = Math.floor(secs / 60);
        const rem = secs % 60;
        const duration = secs > 0 ? `${mins}:${String(rem).padStart(2, '0')}` : 'HD';
        const year = r.releaseDate ? r.releaseDate.slice(0, 4) : '';
        return {
          id: `it-${r.trackId}`,
          videoId: String(r.trackId),
          title: r.trackName || 'Music Video',
          channel: r.artistName || 'Artist',
          album: r.collectionName || '',
          duration,
          views: 'HD Preview',
          published: year,
          thumbnailUrl: (r.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
          category,
          sourceType: 'itunes' as const,
          previewUrl: r.previewUrl,
        };
      });
  } catch {
    return [];
  }
}

function appendUniqueItems(
  cache: CategoryCache,
  cat: OnlineCategory,
  incoming: OnlineVideoItem[],
  prepend = false
): number {
  let added = 0;
  const fresh: OnlineVideoItem[] = [];
  for (const item of incoming) {
    if (!isSingleVideoSong(item, cat)) continue;
    if (!isDuplicateAndMark(item, cache.seenIds, cache.seenKeys, cache.seenShort)) {
      fresh.push(item);
      added++;
    }
  }
  if (fresh.length > 0) {
    if (prepend) {
      cache.items = [...fresh, ...cache.items];
    } else {
      cache.items = [...cache.items, ...fresh];
    }
    scheduleSaveDiskCache();
  }
  return added;
}

async function fillCategoryPool(cat: OnlineCategory, forceRefresh = false): Promise<void> {
  const cache = getOrCreateCache(cat);
  if (cache.filling) return;
  cache.filling = true;
  cache.error = undefined;

  try {
    const queries = CATEGORY_QUERIES[cat];

    // On refresh, pull the latest top queries and prepend newly released songs
    if (forceRefresh) {
      const latestResults = await Promise.all(
        queries.slice(0, 4).map((q) => fetchYouTubeSearchPage(q, cat))
      );
      for (const res of latestResults) {
        appendUniqueItems(cache, cat, res.items, true);
      }
      // If pool already holds 500+ songs, finish immediately after syncing fresh releases
      if (cache.items.length >= cache.targetCount) {
        cache.updatedAt = Date.now();
        scheduleSaveDiskCache();
        return;
      }
    }

    // Controlled parallel batches of 6 (throttled cleanly by global semaphore) until 520+ unique videos are cached
    const batchSize = 6;
    for (let i = 0; i < queries.length && cache.items.length < cache.targetCount; i += batchSize) {
      const batch = queries.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (q) => ({ q, res: await fetchYouTubeSearchPage(q, cat) }))
      );
      const contJobs: Array<Promise<{ items: OnlineVideoItem[] }>> = [];
      for (const { q, res } of results) {
        appendUniqueItems(cache, cat, res.items, false);
        if (cache.items.length < cache.targetCount && res.continuation) {
          contJobs.push(fetchYouTubeSearchPage(q, cat, res.continuation));
        }
      }
      if (contJobs.length > 0 && cache.items.length < cache.targetCount) {
        const page2Results = await Promise.all(contJobs);
        for (const p2 of page2Results) {
          appendUniqueItems(cache, cat, p2.items, false);
        }
      }
    }

    // Guarantee fallback results via iTunes API strictly filtered by category
    if (cache.items.length < 30) {
      const fallbackItems = await fetchItunesFallback(`${cat} latest song`, cat, 50);
      appendUniqueItems(cache, cat, fallbackItems, false);
    }

    cache.updatedAt = Date.now();
    scheduleSaveDiskCache();
  } catch (err) {
    cache.error = err instanceof Error ? err.message : 'Failed to fetch songs';
  } finally {
    cache.filling = false;
  }
}

async function ensureCategoryWarm(cat: OnlineCategory, forceRefresh = false): Promise<CategoryCache> {
  const cache = getOrCreateCache(cat);
  const isStale = Date.now() - cache.updatedAt > CACHE_TTL_MS;

  if (cache.items.length === 0) {
    // High-priority initial burst bypassing background queue so UI renders instantly
    const initialQueries = CATEGORY_QUERIES[cat].slice(0, 4);
    const results = await Promise.all(
      initialQueries.map((q) => fetchYouTubeSearchPage(q, cat, undefined, true))
    );
    for (const res of results) {
      appendUniqueItems(cache, cat, res.items, false);
    }
    if (cache.items.length === 0) {
      const fallback = await fetchItunesFallback(`${cat} song`, cat, 40);
      appendUniqueItems(cache, cat, fallback, false);
    }
    cache.updatedAt = Date.now();
    // Continue filling up to 520+ unique latest songs asynchronously in background
    void fillCategoryPool(cat, false);
  } else if (forceRefresh) {
    // Fast high-priority refresh capped at 2.2s so Latest Refresh never stalls the UI
    const refreshWork = Promise.all(
      CATEGORY_QUERIES[cat].slice(0, 3).map((q) => fetchYouTubeSearchPage(q, cat, undefined, true))
    ).then((latestResults) => {
      for (const res of latestResults) {
        appendUniqueItems(cache, cat, res.items, true);
      }
      cache.updatedAt = Date.now();
    });
    await Promise.race([
      refreshWork,
      new Promise<void>((resolve) => setTimeout(resolve, REFRESH_SYNC_WAIT_MS)),
    ]);
    if (cache.items.length < cache.targetCount && !cache.filling) {
      void fillCategoryPool(cat, false);
    }
  } else if (isStale) {
    void fillCategoryPool(cat, true);
  } else if (cache.items.length < cache.targetCount && !cache.filling) {
    void fillCategoryPool(cat, false);
  }

  return cache;
}

const app = express();
app.use(express.json());

// GET /api/online/category/:category?offset=0&limit=40&refresh=0
app.get('/api/online/category/:category', async (req, res) => {
  const catParam = String(req.params.category || '').toLowerCase();
  if (!VALID_CATEGORIES.has(catParam)) {
    res.status(400).json({ error: 'Invalid category' });
    return;
  }
  const cat = catParam as OnlineCategory;
  const offset = Math.max(0, Number.parseInt(String(req.query.offset ?? '0'), 10) || 0);
  const limit = Math.min(80, Math.max(12, Number.parseInt(String(req.query.limit ?? '40'), 10) || 40));
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

  const cache = await ensureCategoryWarm(cat, forceRefresh);
  const slice = cache.items.slice(offset, offset + limit);

  if (!forceRefresh && !cache.filling && cache.items.length >= 40) {
    res.setHeader('Cache-Control', 'private, max-age=120');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }

  res.json({
    category: cat,
    items: slice,
    offset,
    limit,
    totalLoaded: cache.items.length,
    targetCount: cache.targetCount,
    hasMore: offset + limit < cache.items.length || cache.filling,
    filling: cache.filling,
    updatedAt: cache.updatedAt,
  });
});

// GET /api/online/search?q=movie+or+song+name&token=&key=&ver=
app.get('/api/online/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  if (!q) {
    res.status(400).json({ error: 'Query is required' });
    return;
  }
  const token = String(req.query.token ?? '').trim();
  const key = String(req.query.key ?? '').trim();
  const ver = String(req.query.ver ?? '').trim();

  const continuation: ContinuationState | undefined =
    token && key ? { token, key, ver: ver || '2.20250101.00.00' } : undefined;

  const result = await fetchYouTubeSearchPage(`${q} official video song`, 'search', continuation, true);
  let items = dedupeOnlineList(result.items);
  let source = 'youtube';

  if (items.length === 0 && !continuation) {
    // Retry with music video phrasing (still strictly filtered to video songs only)
    const retry = await fetchYouTubeSearchPage(`${q} music video`, 'search', undefined, true);
    items = dedupeOnlineList(retry.items);
    if (items.length > 0) {
      res.json({
        query: q,
        items,
        continuation: retry.continuation,
        source: 'youtube',
      });
      return;
    }
    // Official iTunes Music Video fallback
    items = dedupeOnlineList(await fetchItunesFallback(q, 'search', 40));
    source = 'itunes';
  }

  res.json({
    query: q,
    items,
    continuation: result.continuation,
    source,
  });
});

// Quick lightweight health & sync status check (no HTML parsing, <2ms)
app.get('/api/online/stats', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const summary: Record<string, { count: number; filling: boolean; updatedAt: number }> = {};
  for (const cat of ALL_CATEGORIES) {
    const c = categoryCaches.get(cat);
    summary[cat] = {
      count: c?.items.length ?? 0,
      filling: c?.filling ?? false,
      updatedAt: c?.updatedAt ?? 0,
    };
  }
  res.json({ categories: summary });
});

// GET /api/online/preview-file?title=...&channel=...
// Looks up an official downloadable Apple iTunes Music Video (.m4v) or Song (.m4a) preview clip
app.get('/api/online/preview-file', async (req, res) => {
  const rawTitle = String(req.query.title ?? '').trim().slice(0, 140);
  const rawChannel = String(req.query.channel ?? '').trim().slice(0, 80);
  if (!rawTitle) {
    res.json({ available: false });
    return;
  }

  const segments = rawTitle
    .split(/[|\-–—:•/]+/)
    .map((s) =>
      s
        .replace(/[#@()[\]{}.,!?"'~_+\\*]+/g, ' ')
        .replace(SONG_NOISE_WORDS_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => s.length >= 3 && !ARTIST_ONLY_SEG_RE.test(s));

  const primaryTitle = segments[0] || rawTitle.slice(0, 42);
  const cleanChannel =
    rawChannel && !/t-series|sony|zee|yrf|saregama|tips|wave|records|music|official|channel|films|entertainment/i.test(rawChannel)
      ? rawChannel.replace(/official|music|records|entertainment|channel/gi, '').trim()
      : '';

  const lookupItunes = async (term: string, entity: 'musicVideo' | 'song') => {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&country=IN&entity=${entity}&limit=3`;
      const resp = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(4000),
      });
      if (!resp.ok) return null;
      const json = (await resp.json()) as {
        results?: Array<{
          previewUrl?: string;
          trackName?: string;
          artistName?: string;
        }>;
      };
      const hit = json.results?.find((r) => typeof r.previewUrl === 'string' && r.previewUrl.startsWith('https://'));
      if (!hit?.previewUrl) return null;
      return {
        previewUrl: hit.previewUrl,
        trackName: hit.trackName || rawTitle,
        artistName: hit.artistName || rawChannel,
        mediaKind: entity === 'musicVideo' ? ('video' as const) : ('audio' as const),
        ext: entity === 'musicVideo' ? 'm4v' : 'm4a',
      };
    } catch {
      return null;
    }
  };

  const candidates = [
    cleanChannel ? `${primaryTitle} ${cleanChannel}` : '',
    primaryTitle,
    segments[1] || '',
  ].filter((t, idx, arr) => t.length >= 3 && arr.indexOf(t) === idx);

  // 1) Try official Music Video (.m4v) clip first
  for (const term of candidates) {
    const found = await lookupItunes(term, 'musicVideo');
    if (found) {
      res.json({ available: true, ...found });
      return;
    }
  }

  // 2) Fall back to official Apple Music Song (.m4a) clip
  for (const term of candidates) {
    const found = await lookupItunes(term, 'song');
    if (found) {
      res.json({ available: true, ...found });
      return;
    }
  }

  res.json({ available: false });
});

// GET /api/online/fetch-preview?url=...&name=...
// Strictly allows HTTPS downloads from *.apple.com (no SSRF risk) with attachment headers
app.get('/api/online/fetch-preview', async (req, res) => {
  const rawUrl = String(req.query.url ?? '').trim();
  const rawName = String(req.query.name ?? 'siddhi_video.m4v')
    .replace(/[^a-zA-Z0-9._\- ]+/g, '')
    .trim()
    .slice(0, 90) || 'siddhi_video.m4v';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: 'Invalid URL' });
    return;
  }
  if (parsed.protocol !== 'https:' || !/(^|\.)apple\.com$/i.test(parsed.hostname)) {
    res.status(403).json({ error: 'Unsupported download host' });
    return;
  }
  try {
    const upstream = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(20000),
    });
    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'Preview file unavailable' });
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'video/x-m4v';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${rawName}"`);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
  } catch {
    res.status(502).json({ error: 'Failed to fetch preview file' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Siddhi Video Player server running on http://localhost:${PORT}`);
    // Hydrate cached songs from disk immediately so all 5 categories load in 0ms
    loadDiskCache();
    // Pre-warm / top-up all 5 categories quickly in parallel
    setTimeout(() => {
      void fillCategoryPool('bhojpuri', false);
      setTimeout(() => void fillCategoryPool('hindi', false), 250);
      setTimeout(() => void fillCategoryPool('punjabi', false), 500);
      setTimeout(() => void fillCategoryPool('haryanvi', false), 750);
      setTimeout(() => void fillCategoryPool('bhakti', false), 1000);
      setTimeout(() => void fillCategoryPool('hits90s', false), 1250);
    }, 200);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
