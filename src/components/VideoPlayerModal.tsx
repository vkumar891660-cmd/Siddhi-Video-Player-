import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Heart,
  Volume2,
  VolumeX,
  Sun,
  Subtitles,
  SlidersHorizontal,
  X,
  Moon,
  Gauge,
  Upload,
  Lock,
  Unlock,
  Download,
  ListVideo,
  Check,
  Smartphone,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  Languages,
  RefreshCw,
  Music,
  Loader2,
} from 'lucide-react';
import type {
  AppSettings,
  AspectRatioMode,
  AudioTrackOption,
  EqualizerPreset,
  EqualizerSettings,
  SubtitleStyle,
  SubtitleTrack,
  VideoItem,
} from '../types/player';
import { checkBrowserCodecSupport, formatDuration, parseSrtOrVtt } from '../utils/formatters';
import { audioEngine, EQ_LABELS, EQ_PRESETS } from '../utils/audioEngine';
import { getVideoBlob, saveVideoBlob } from '../utils/mediaDb';

interface VideoPlayerModalProps {
  video: VideoItem | null;
  queue: VideoItem[];
  settings: AppSettings;
  onClose: () => void;
  onSelectVideo: (video: VideoItem) => void;
  onProgress: (videoId: string, position: number, duration?: number) => void;
  onToggleFavourite: (videoId: string) => void;
  onUpdateEqualizer: (eq: EqualizerSettings) => void;
  onUpdateSubtitleStyle: (style: SubtitleStyle) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddSubtitleTrack: (videoId: string, track: SubtitleTrack) => void;
  onAddAudioTrack: (videoId: string, track: AudioTrackOption) => void;
  onDownload: (video: VideoItem) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

type DrawerTab = 'none' | 'speed' | 'display' | 'language' | 'subtitles' | 'audio' | 'sleep' | 'queue';

interface NativeAudioTrackLike {
  id?: string;
  label?: string;
  language?: string;
  enabled: boolean;
}

interface NativeAudioTrackListLike {
  length: number;
  [index: number]: NativeAudioTrackLike;
}

interface NativeAudioTrackItem extends AudioTrackOption {
  nativeIndex: number;
}

const VIDEO_LANGUAGE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'bn', label: 'Bengali (বাংলা)' },
  { code: 'mr', label: 'Marathi (मराठी)' },
  { code: 'pa', label: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'other', label: 'Other Language' },
];

const QUICK_PREFERRED_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'auto', label: 'Auto' },
  { code: 'hi', label: 'Hindi' },
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
];

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const ASPECT_OPTIONS: Array<{ id: AspectRatioMode; label: string }> = [
  { id: 'fit', label: 'Fit' },
  { id: 'fill', label: 'Fill' },
  { id: 'stretch', label: 'Stretch' },
  { id: 'crop', label: 'Crop' },
  { id: '16:9', label: '16:9' },
  { id: '4:3', label: '4:3' },
];
const SLEEP_OPTIONS = [0, 5, 15, 30, 45, 60];
const SUB_COLORS = ['#ffffff', '#fde047', '#38bdf8', '#4ade80', '#fda4af'];

export function VideoPlayerModal({
  video,
  queue,
  settings,
  onClose,
  onSelectVideo,
  onProgress,
  onToggleFavourite,
  onUpdateEqualizer,
  onUpdateSubtitleStyle,
  onUpdateSettings,
  onAddSubtitleTrack,
  onAddAudioTrack,
  onDownload,
  onNotify,
}: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const externalAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const showcaseImgRef = useRef<HTMLImageElement | null>(null);
  const subFileInputRef = useRef<HTMLInputElement | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialZoom: number;
  } | null>(null);
  const dragGestureRef = useRef<{
    active: boolean;
    pointerId: number;
    side: 'left' | 'right';
    isEdgeZone: boolean;
    axis: 'none' | 'vertical' | 'horizontal' | 'pan';
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    width: number;
    height: number;
    startValue: number;
    startTime: number;
    targetTime: number;
    moved: boolean;
  } | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const latestTimeRef = useRef<number>(0);
  const latestDurationRef = useRef<number>(0);
  const lastUiTimeUpdateRef = useRef<number>(0);

  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [codecWarning, setCodecWarning] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [brightness, setBrightness] = useState(1.0);
  const [speed, setSpeed] = useState(settings.defaultSpeed);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioMode>('fit');
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isInteractingZoom, setIsInteractingZoom] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [orientationLocked, setOrientationLocked] = useState(false);
  const [screenOrientationMode, setScreenOrientationMode] = useState<'portrait' | 'landscape'>(() =>
    typeof window !== 'undefined' && window.innerWidth > window.innerHeight ? 'landscape' : 'portrait'
  );
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [sensorRotation, setSensorRotation] = useState(0);
  const [needsMotionPermission, setNeedsMotionPermission] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;
    return (
      typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
        .requestPermission === 'function'
    );
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>('none');
  const [activeSubTrackId, setActiveSubTrackId] = useState<string | null>(null);
  const [activeAudioTrackId, setActiveAudioTrackId] = useState<string | null>(null);
  const [nativeAudioTracks, setNativeAudioTracks] = useState<NativeAudioTrackItem[]>([]);
  const [externalAudioUrl, setExternalAudioUrl] = useState<string | null>(null);
  const [newAudioLang, setNewAudioLang] = useState<string>('hi');
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepRemaining, setSleepRemaining] = useState(0);
  const [seekRipple, setSeekRipple] = useState<{ side: 'left' | 'right'; label: string; key: number } | null>(null);
  const [gestureHud, setGestureHud] = useState<
    | { kind: 'brightness'; value: number }
    | { kind: 'volume'; value: number }
    | { kind: 'seek'; targetTime: number; deltaSeconds: number }
    | { kind: 'zoom'; value: number }
    | null
  >(null);

  const autoRotate = settings.autoRotate ?? true;
  const isLocal = video?.source === 'local';
  const currentIndex = useMemo(() => {
    if (!video) return -1;
    return queue.findIndex((v) => v.id === video.id);
  }, [queue, video]);

  const availableAudioTracks = useMemo<AudioTrackOption[]>(() => {
    if (!video) return [];
    const merged: AudioTrackOption[] = [...nativeAudioTracks];
    for (const tr of video.audioTracks) {
      if (!merged.some((m) => m.id === tr.id)) {
        merged.push(tr);
      }
    }
    return merged;
  }, [video, nativeAudioTracks]);

  const activeAudioTrack = useMemo(
    () => availableAudioTracks.find((t) => t.id === activeAudioTrackId) ?? null,
    [availableAudioTracks, activeAudioTrackId]
  );

  const isUsingExternalAudio = Boolean(activeAudioTrack?.external && externalAudioUrl);

  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (isLocal && videoRef.current) {
      const t = videoRef.current.currentTime;
      if (Number.isFinite(t)) {
        latestTimeRef.current = t;
        setCurrentTime(t);
      }
      const d = videoRef.current.duration;
      if (Number.isFinite(d) && d > 0) {
        latestDurationRef.current = d;
        setDuration(d);
      }
    }
    setControlsVisible(true);
    if (isPlaying && activeDrawer === 'none') {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        hideControlsTimerRef.current = null;
      }, 2400);
    }
  }, [isLocal, isPlaying, activeDrawer]);

  // Auto-hide player menus 2 seconds after playback starts, resumes, or drawer closes
  useEffect(() => {
    if (!video) return;
    scheduleHideControls();
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
    };
  }, [video, isPlaying, activeDrawer, scheduleHideControls]);

  // Load local blob OR prepare showcase image when video changes
  useEffect(() => {
    if (!video) return;
    setCodecWarning(null);
    setIsBuffering(false);
    setActiveDrawer('none');
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsInteractingZoom(false);
    activePointersRef.current.clear();
    pinchRef.current = null;
    setRotation(0);
    setSensorRotation(0);
    setNativeAudioTracks([]);
    setExternalAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setSpeed(settings.defaultSpeed);
    const startPos =
      settings.autoResume && video.lastPosition > 3 && video.lastPosition < video.duration - 4
        ? video.lastPosition
        : 0;
    setCurrentTime(startPos);
    setDuration(video.duration || 120);

    const prefLang = (settings.defaultVideoLanguage ?? 'auto').toLowerCase();
    const matchedSub =
      prefLang !== 'auto'
        ? video.subtitleTracks.find(
            (t) =>
              t.language.toLowerCase().startsWith(prefLang) ||
              t.label.toLowerCase().includes(prefLang)
          )
        : undefined;
    setActiveSubTrackId(matchedSub?.id ?? video.subtitleTracks[0]?.id ?? null);

    const matchedAudio =
      prefLang !== 'auto'
        ? video.audioTracks.find(
            (t) =>
              t.language.toLowerCase().startsWith(prefLang) ||
              t.label.toLowerCase().includes(prefLang)
          )
        : undefined;
    setActiveAudioTrackId(matchedAudio?.id ?? video.audioTracks[0]?.id ?? null);
    setIsPlaying(true);

    let activeUrl: string | null = null;
    if (video.source === 'local') {
      getVideoBlob(video.id)
        .then((blob) => {
          if (!blob) {
            setCodecWarning('Local file handle expired after reload. Re-import the video to play natively.');
            setObjectUrl(null);
            return;
          }
          activeUrl = URL.createObjectURL(blob);
          setObjectUrl(activeUrl);
          const support = checkBrowserCodecSupport(video.format);
          if (support === 'limited') {
            setCodecWarning(
              `${video.format} playback depends on your browser's native decoder. If playback stalls, convert or use an MP4/WEBM copy.`
            );
          }
        })
        .catch(() => {
          setCodecWarning('Could not open local video cache.');
        });
    } else {
      setObjectUrl(null);
      if (video.thumbnailUrl) {
        const img = new Image();
        img.src = video.thumbnailUrl;
        img.onload = () => {
          showcaseImgRef.current = img;
        };
      } else {
        showcaseImgRef.current = null;
      }
    }

    return () => {
      audioEngine.stopShowcaseAmbience();
      if (hudTimerRef.current) {
        window.clearTimeout(hudTimerRef.current);
        hudTimerRef.current = null;
      }
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  // Revoke external audio blob URL on change/unmount
  useEffect(() => {
    return () => {
      if (externalAudioUrl) {
        URL.revokeObjectURL(externalAudioUrl);
      }
    };
  }, [externalAudioUrl]);

  // Load external dubbed audio blob if selected track is external
  useEffect(() => {
    if (!activeAudioTrack?.external || !activeAudioTrack.blobKey) {
      setExternalAudioUrl(null);
      return;
    }
    let cancelled = false;
    getVideoBlob(activeAudioTrack.blobKey)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          onNotify('External audio track file was cleared from local storage', 'warning');
          setExternalAudioUrl(null);
          return;
        }
        const url = URL.createObjectURL(blob);
        setExternalAudioUrl(url);
      })
      .catch(() => {
        if (!cancelled) setExternalAudioUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAudioTrack, onNotify]);

  // Play / pause lifecycle (only calls play() when paused so volume/speed/EQ tweaks never stall decoding)
  useEffect(() => {
    if (!video || !isLocal || !objectUrl) return;
    const el = videoRef.current;
    if (!el) return;
    if (isPlaying) {
      if (el.paused) {
        el.play().catch(() => {
          setIsPlaying(false);
        });
      }
    } else if (!el.paused) {
      el.pause();
      onProgress(video.id, latestTimeRef.current, latestDurationRef.current);
    }
  }, [video, isLocal, objectUrl, isPlaying, onProgress]);

  // Sync playback speed independently without interrupting playback
  useEffect(() => {
    if (!video || !isLocal || !objectUrl) return;
    const el = videoRef.current;
    if (!el) return;
    if (Math.abs(el.playbackRate - speed) > 0.01) {
      el.playbackRate = speed;
    }
  }, [video, isLocal, objectUrl, speed]);

  // Sync volume, mute, and optional Web Audio EQ without restarting playback
  useEffect(() => {
    if (!video || !isLocal || !objectUrl) return;
    const el = videoRef.current;
    if (!el) return;
    el.volume = Math.min(1, volume);
    el.muted = isUsingExternalAudio ? true : isMuted;
    if (settings.equalizer.enabled) {
      audioEngine.attachVideoElement(el);
      audioEngine.applySettings(settings.equalizer, volume, isUsingExternalAudio ? true : isMuted);
    }
  }, [video, isLocal, objectUrl, volume, isMuted, isUsingExternalAudio, settings.equalizer]);

  // Keep external dubbed <audio> track synchronized without re-running on every time tick
  useEffect(() => {
    const aud = externalAudioRef.current;
    if (!aud || !externalAudioUrl || !isUsingExternalAudio) return;
    aud.playbackRate = speed;
    aud.volume = Math.min(1, volume);
    aud.muted = isMuted;
    const targetTime = videoRef.current?.currentTime ?? latestTimeRef.current;
    if (Math.abs(aud.currentTime - targetTime) > 0.75) {
      try {
        aud.currentTime = targetTime;
      } catch {
        // ignore if metadata not loaded
      }
    }
    if (isPlaying) {
      if (aud.paused) aud.play().catch(() => {});
    } else if (!aud.paused) {
      aud.pause();
    }
  }, [externalAudioUrl, isUsingExternalAudio, isPlaying, speed, volume, isMuted]);

  // Showcase mode Web Audio ambient sound
  useEffect(() => {
    if (!video || isLocal) {
      audioEngine.stopShowcaseAmbience();
      return;
    }
    if (isPlaying) {
      audioEngine.startShowcaseAmbience(
        video.showcaseScene ?? 'ocean',
        volume,
        isMuted,
        settings.equalizer
      );
    } else {
      audioEngine.stopShowcaseAmbience();
    }
    return () => {
      audioEngine.stopShowcaseAmbience();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id, isLocal, isPlaying]);

  useEffect(() => {
    audioEngine.applySettings(settings.equalizer, volume, isMuted);
  }, [settings.equalizer, volume, isMuted]);

  // Showcase playback timer & 60fps canvas cinema renderer
  useEffect(() => {
    if (!video || isLocal) return;
    let rafId = 0;
    let lastTick = performance.now();

    const particles = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1.5 + (i % 4),
      sp: 0.008 + (i % 5) * 0.004,
      a: 0.16 + (i % 3) * 0.12,
    }));

    const renderFrame = (now: number) => {
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;

      if (isPlaying && dragGestureRef.current?.axis !== 'horizontal') {
        setCurrentTime((prev) => {
          const next = prev + dt * speed;
          if (next >= duration) {
            if (settings.autoPlayNext && currentIndex >= 0 && currentIndex < queue.length - 1) {
              const nextVid = queue[currentIndex + 1];
              window.setTimeout(() => onSelectVideo(nextVid), 50);
              return 0;
            }
            setIsPlaying(false);
            return duration;
          }
          return next;
        });
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const t = now / 1000;

          ctx.clearRect(0, 0, w, h);

          // Draw cinema image with smooth Ken Burns drift OR procedural gradient scene
          const img = showcaseImgRef.current;
          if (img && img.complete && img.naturalWidth > 0 && video.thumbnailUrl) {
            const panScale = 1.08 + Math.sin(t * 0.18) * 0.04;
            const dw = w * panScale;
            const dh = h * panScale;
            const dx = (w - dw) / 2 + Math.sin(t * 0.13) * (w * 0.025);
            const dy = (h - dh) / 2 + Math.cos(t * 0.1) * (h * 0.015);
            ctx.drawImage(img, dx, dy, dw, dh);

            // Subtle cinema vignette
            const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
            vig.addColorStop(0, 'rgba(5,10,24,0)');
            vig.addColorStop(1, 'rgba(5,10,24,0.48)');
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, w, h);
          } else {
            const grad = ctx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, '#071029');
            grad.addColorStop(0.5, video.accentColor ?? '#1e90ff');
            grad.addColorStop(1, '#050a18');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);
          }

          // Floating atmospheric dust / bioluminescent particles
          ctx.save();
          for (const p of particles) {
            const px = ((p.x + t * p.sp * (isPlaying ? speed : 0.15)) % 1) * w;
            const py = ((p.y - t * p.sp * 0.55 * (isPlaying ? speed : 0.15) + 10) % 1) * h;
            ctx.beginPath();
            ctx.arc(px, py, p.r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(147, 217, 255, ${p.a})`;
            ctx.fill();
          }
          ctx.restore();

          // Live acoustic equalizer wave on audio calibration clip or subtle shimmer bar
          const freqData = audioEngine.getFrequencyData();
          if (video.showcaseScene === 'pulse' || isPlaying) {
            const bars = 32;
            const barZoneW = w * 0.44;
            const startX = (w - barZoneW) / 2;
            const barGap = 4;
            const barW = barZoneW / bars - barGap;
            const baseH = video.showcaseScene === 'pulse' ? h * 0.62 : h * 0.88;
            ctx.save();
            for (let i = 0; i < bars; i++) {
              const raw = freqData ? freqData[i % freqData.length] / 255 : 0;
              const fallbackWave = isPlaying
                ? (Math.sin(t * 4.2 * speed + i * 0.42) * 0.5 + 0.5) * (video.showcaseScene === 'pulse' ? 1 : 0.25)
                : 0.06;
              const mag = Math.max(raw, fallbackWave);
              const bh = Math.max(3, mag * (video.showcaseScene === 'pulse' ? 130 : 22));
              const x = startX + i * (barW + barGap);
              ctx.fillStyle =
                video.showcaseScene === 'pulse'
                  ? `rgba(96, 195, 255, ${0.45 + mag * 0.5})`
                  : `rgba(125, 211, 252, ${0.14 + mag * 0.22})`;
              ctx.fillRect(x, baseH - bh, barW, bh);
            }
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [video, isLocal, isPlaying, speed, duration, settings.autoPlayNext, currentIndex, queue, onSelectVideo]);

  // Keep refs synced so the progress interval never restarts on every timeupdate tick
  useEffect(() => {
    latestTimeRef.current = currentTime;
    latestDurationRef.current = duration;
  }, [currentTime, duration]);

  // Persist last playback position periodically (every 10s so long videos play smoothly)
  useEffect(() => {
    if (!video) return;
    const interval = window.setInterval(() => {
      onProgress(video.id, latestTimeRef.current, latestDurationRef.current);
    }, 10000);
    return () => {
      window.clearInterval(interval);
      onProgress(video.id, latestTimeRef.current, latestDurationRef.current);
    };
  }, [video, onProgress]);

  // Sleep timer countdown
  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepRemaining(0);
      return;
    }
    setSleepRemaining(sleepMinutes * 60);
    const id = window.setInterval(() => {
      setSleepRemaining((prev) => {
        if (prev <= 1) {
          setIsPlaying(false);
          setSleepMinutes(0);
          onNotify('Sleep timer finished — playback paused', 'info');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMinutes, onNotify]);

  // Auto-rotate: track screen orientation & viewport dimensions
  useEffect(() => {
    if (!video) return;
    const updateOrientation = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportSize({ w, h });
      const oriType = screen.orientation?.type;
      const isLandscape = oriType ? oriType.startsWith('landscape') : w > h;
      setScreenOrientationMode(isLandscape ? 'landscape' : 'portrait');
      if (autoRotate && !orientationLocked) {
        // Clear manual rotation override when screen physically rotates so video stays upright
        setRotation(0);
        if (isLandscape) {
          setSensorRotation(0);
        }
        setPan({ x: 0, y: 0 });
      }
    };

    updateOrientation();
    const mq = window.matchMedia?.('(orientation: landscape)');
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    screen.orientation?.addEventListener?.('change', updateOrientation);
    mq?.addEventListener?.('change', updateOrientation);

    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      screen.orientation?.removeEventListener?.('change', updateOrientation);
      mq?.removeEventListener?.('change', updateOrientation);
    };
  }, [video, autoRotate, orientationLocked]);

  // Auto-rotate sensor fallback: rotates video sideways smoothly when device tilts
  // even if OS rotation lock is enabled (never double-rotates if OS already switched to landscape)
  useEffect(() => {
    if (!video || !autoRotate || orientationLocked || screenOrientationMode === 'landscape') {
      setSensorRotation(0);
      return;
    }
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;

    const handleDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      // Ignore near-flat device resting on table/bed to prevent accidental flip
      if (Math.abs(e.beta) > 135 || (Math.abs(e.beta) < 18 && Math.abs(e.gamma) < 28)) return;
      setSensorRotation((prev) => {
        if (e.gamma! > 52) return -90;
        if (e.gamma! < -52) return 90;
        if (Math.abs(e.gamma!) < 22) return 0;
        return prev;
      });
    };

    window.addEventListener('deviceorientation', handleDeviceOrientation);
    return () => window.removeEventListener('deviceorientation', handleDeviceOrientation);
  }, [video, autoRotate, orientationLocked, screenOrientationMode]);

  // Full-viewport theater mode & dark status bar while video player is open
  // (No automatic OS requestFullscreen so Chrome never pops up the "swipe to exit full screen" notice)
  useEffect(() => {
    if (!video) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const themeMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    const prevThemeColor = themeMeta?.getAttribute('content') ?? '#dcebff';
    if (themeMeta) {
      themeMeta.setAttribute('content', '#000000');
    }

    const onFsChange = () => {
      const fsDoc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || fsDoc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      if (themeMeta) {
        themeMeta.setAttribute('content', prevThemeColor);
      }
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [video]);

  const seekBy = useCallback(
    (delta: number) => {
      const target = Math.max(0, Math.min(duration || 0, currentTime + delta));
      setCurrentTime(target);
      if (isLocal && videoRef.current) {
        videoRef.current.currentTime = target;
      }
      if (externalAudioRef.current && isUsingExternalAudio) {
        externalAudioRef.current.currentTime = target;
      }
      setSeekRipple({
        side: delta < 0 ? 'left' : 'right',
        label: delta < 0 ? `${delta}s` : `+${delta}s`,
        key: Date.now(),
      });
      scheduleHideControls();
    },
    [currentTime, duration, isLocal, isUsingExternalAudio, scheduleHideControls]
  );

  const handleClose = useCallback(() => {
    if (video) {
      onProgress(video.id, currentTime, duration);
    }
    audioEngine.stopShowcaseAmbience();
    const fsDoc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (fsDoc.webkitFullscreenElement && fsDoc.webkitExitFullscreen) {
      try {
        fsDoc.webkitExitFullscreen();
      } catch {
        // ignore
      }
    }
    onClose();
  }, [video, currentTime, duration, onProgress, onClose]);

  const toggleFullscreen = useCallback(async () => {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: (options?: { navigationUI?: string }) => Promise<void> | void;
    };
    const fsDoc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (fsDoc.webkitFullscreenElement && fsDoc.webkitExitFullscreen) {
        await fsDoc.webkitExitFullscreen();
      } else if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: 'hide' });
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen({ navigationUI: 'hide' });
      } else {
        onNotify('Fullscreen is not supported in this frame', 'warning');
      }
    } catch {
      onNotify('Fullscreen is not supported in this frame', 'warning');
    }
  }, [onNotify]);

  const togglePiP = useCallback(async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      if (isLocal && videoRef.current && 'requestPictureInPicture' in videoRef.current) {
        await videoRef.current.requestPictureInPicture();
        return;
      }
      if (!isLocal && canvasRef.current && 'captureStream' in canvasRef.current) {
        const stream = canvasRef.current.captureStream(30);
        const pipVideo = document.createElement('video');
        pipVideo.muted = true;
        pipVideo.srcObject = stream;
        await pipVideo.play();
        if ('requestPictureInPicture' in pipVideo) {
          await pipVideo.requestPictureInPicture();
          return;
        }
      }
      onNotify('Picture-in-Picture is unavailable on this browser', 'warning');
    } catch {
      onNotify('Could not enter Picture-in-Picture mode', 'warning');
    }
  }, [isLocal, onNotify]);

  const toggleOrientationLock = useCallback(async () => {
    const next = !orientationLocked;
    setOrientationLocked(next);
    const orientation = screen.orientation as unknown as {
      lock?: (mode: string) => Promise<void>;
      unlock?: () => void;
    };
    try {
      if (next && orientation?.lock) {
        await orientation.lock('landscape');
        onNotify('Screen orientation locked', 'success');
      } else if (!next && orientation?.unlock) {
        orientation.unlock();
        onNotify('Screen orientation unlocked — Auto-Rotate ready', 'info');
      } else {
        onNotify(next ? 'Orientation lock enabled' : 'Orientation lock disabled', 'info');
      }
    } catch {
      onNotify(next ? 'Rotation lock enabled (manual rotate button available)' : 'Orientation unlocked', 'info');
    }
  }, [orientationLocked, onNotify]);

  const toggleAutoRotate = useCallback(async () => {
    const next = !autoRotate;
    onUpdateSettings({ autoRotate: next });
    if (next) {
      setOrientationLocked(false);
      setRotation(0);
      const orientation = screen.orientation as unknown as { unlock?: () => void };
      try {
        orientation?.unlock?.();
      } catch {
        // ignore
      }
      onNotify('Auto-Rotate ON — player rotates with your screen', 'success');
    } else {
      setSensorRotation(0);
      onNotify('Auto-Rotate OFF — manual rotation active', 'info');
    }
  }, [autoRotate, onUpdateSettings, onNotify]);

  const requestMotionPermission = useCallback(async () => {
    try {
      const req = (
        DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      ).requestPermission;
      if (typeof req === 'function') {
        const res = await req();
        if (res === 'granted') {
          setNeedsMotionPermission(false);
          onNotify('Tilt sensor enabled for Auto-Rotate', 'success');
        } else {
          onNotify('Motion sensor permission denied', 'warning');
        }
      }
    } catch {
      onNotify('Could not enable motion sensor', 'warning');
    }
  }, [onNotify]);

  const selectAudioTrack = useCallback(
    (track: AudioTrackOption) => {
      setActiveAudioTrackId(track.id);
      const el = videoRef.current as (HTMLVideoElement & { audioTracks?: NativeAudioTrackListLike }) | null;
      const nativeItem = track as Partial<NativeAudioTrackItem>;
      if (el?.audioTracks && typeof nativeItem.nativeIndex === 'number') {
        for (let i = 0; i < el.audioTracks.length; i++) {
          el.audioTracks[i].enabled = i === nativeItem.nativeIndex;
        }
      }
      if (!track.external) {
        setExternalAudioUrl(null);
      }
      onNotify(`Video language switched to ${track.label}`, 'success');
    },
    [onNotify]
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!video) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault();
          setIsPlaying((p) => !p);
          scheduleHideControls();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(-settings.doubleTapSeconds);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(settings.doubleTapSeconds);
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume((v) => Math.min(1, +(v + 0.08).toFixed(2)));
          setIsMuted(false);
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume((v) => Math.max(0, +(v - 0.08).toFixed(2)));
          break;
        case 'm':
        case 'M':
          setIsMuted((m) => !m);
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 'l':
        case 'L':
          setRotation((r) => (r + 90) % 360);
          break;
        case 'Escape':
          if (activeDrawer !== 'none') setActiveDrawer('none');
          else handleClose();
          break;
        case '[':
          setSpeed((s) => Math.max(0.25, +(s - 0.25).toFixed(2)));
          break;
        case ']':
          setSpeed((s) => Math.min(4, +(s + 0.25).toFixed(2)));
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [video, settings.doubleTapSeconds, seekBy, toggleFullscreen, handleClose, activeDrawer, scheduleHideControls]);

  if (!video) return null;

  // Subtitle lookup
  const activeSubTrack = video.subtitleTracks.find((t) => t.id === activeSubTrackId) ?? null;
  const activeCue = activeSubTrack?.cues.find(
    (c) => currentTime >= c.start && currentTime <= c.end
  );

  // Aspect ratio & transform styles
  const objectFitClass =
    aspectRatio === 'fill' || aspectRatio === 'crop'
      ? 'object-cover'
      : aspectRatio === 'stretch'
      ? 'object-fill'
      : 'object-contain';

  // Unified stage dimensions & rotation so BOTH video AND every menu/control/drawer rotate together
  const effectiveRotation =
    ((rotation + (autoRotate && !orientationLocked && screenOrientationMode === 'portrait' ? sensorRotation : 0)) %
      360 +
      360) %
    360;
  const isQuarterTurn = effectiveRotation === 90 || effectiveRotation === 270;
  const stageWidth = isQuarterTurn ? viewportSize.h : viewportSize.w;
  const stageHeight = isQuarterTurn ? viewportSize.w : viewportSize.h;
  const isCompactLandscape = stageHeight < 520;

  const stageStyle: React.CSSProperties = {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: `${stageWidth}px`,
    height: `${stageHeight}px`,
    transform: `translate(-50%, -50%) rotate(${effectiveRotation}deg)`,
    transformOrigin: 'center center',
    transition: isInteractingZoom
      ? 'none'
      : 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1), width 280ms cubic-bezier(0.16, 1, 0.3, 1), height 280ms cubic-bezier(0.16, 1, 0.3, 1)',
  };

  const hasZoomTransform =
    zoom > 1.005 || Math.abs(pan.x) > 0.5 || Math.abs(pan.y) > 0.5;
  const mediaFrameStyle: React.CSSProperties = {
    aspectRatio:
      aspectRatio === '16:9' ? '16 / 9' : aspectRatio === '4:3' ? '4 / 3' : undefined,
    width: aspectRatio === '4:3' || aspectRatio === '16:9' ? 'auto' : '100%',
    height: '100%',
    maxWidth: '100%',
    maxHeight: '100%',
    // Keep default 100% playback free of transform/filter layers for smooth zero-copy Full HD decode
    transform: hasZoomTransform
      ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
      : undefined,
    filter: Math.abs(brightness - 1) > 0.01 ? `brightness(${brightness})` : undefined,
    willChange: isInteractingZoom || zoom > 1.005 ? 'transform' : 'auto',
    transition:
      isInteractingZoom || !hasZoomTransform
        ? 'none'
        : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
  };

  // Safe-area padding helper mapped to the rotated stage edges
  const topBarSafeStyle: React.CSSProperties =
    effectiveRotation === 90
      ? {
          paddingLeft: 'max(1rem, env(safe-area-inset-top))',
          paddingRight: 'max(1rem, env(safe-area-inset-bottom))',
          paddingTop: isCompactLandscape ? '0.6rem' : '1rem',
        }
      : effectiveRotation === 270
      ? {
          paddingRight: 'max(1rem, env(safe-area-inset-top))',
          paddingLeft: 'max(1rem, env(safe-area-inset-bottom))',
          paddingTop: isCompactLandscape ? '0.6rem' : '1rem',
        }
      : {
          paddingTop: isCompactLandscape
            ? 'max(0.6rem, env(safe-area-inset-top))'
            : 'max(1rem, env(safe-area-inset-top))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        };

  const bottomBarSafeStyle: React.CSSProperties =
    effectiveRotation === 90
      ? {
          paddingLeft: 'max(1rem, env(safe-area-inset-top))',
          paddingRight: 'max(1rem, env(safe-area-inset-bottom))',
          paddingBottom: isCompactLandscape ? '0.65rem' : '1.25rem',
        }
      : effectiveRotation === 270
      ? {
          paddingRight: 'max(1rem, env(safe-area-inset-top))',
          paddingLeft: 'max(1rem, env(safe-area-inset-bottom))',
          paddingBottom: isCompactLandscape ? '0.65rem' : '1.25rem',
        }
      : {
          paddingBottom: isCompactLandscape
            ? 'max(0.65rem, env(safe-area-inset-bottom))'
            : 'max(1.25rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        };

  // Convert raw screen vector (sx, sy) into the rotated stage's local axes
  const toLocalVector = (sx: number, sy: number, deg: number) => {
    const r = ((deg % 360) + 360) % 360;
    if (r === 90) return { x: sy, y: -sx };
    if (r === 180) return { x: -sx, y: -sy };
    if (r === 270) return { x: -sy, y: sx };
    return { x: sx, y: sy };
  };

  // Convert a pointer coordinate into the rotated stage's centered local coordinates
  const getLocalOffset = (clientX: number, clientY: number, rect: DOMRect, deg: number) => {
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return toLocalVector(clientX - cx, clientY - cy, deg);
  };

  // Scrub timeline accurately even when the player stage is rotated 90°/180°/270°
  const scrubSeekFromPointer = (
    clientX: number,
    clientY: number,
    el: HTMLInputElement
  ) => {
    const rect = el.getBoundingClientRect();
    const len = isQuarterTurn ? rect.height : rect.width;
    if (len <= 0) return;
    const localOffset = getLocalOffset(clientX, clientY, rect, effectiveRotation);
    const ratio = Math.max(0, Math.min(1, localOffset.x / len + 0.5));
    const v = ratio * Math.max(1, duration);
    setCurrentTime(v);
    if (isLocal && videoRef.current) videoRef.current.currentTime = v;
    if (externalAudioRef.current && isUsingExternalAudio) {
      externalAudioRef.current.currentTime = v;
    }
  };

  // Surface pointer gesture handler:
  // - 2-finger pinch OR mouse wheel: Manual Zoom (100%–400%)
  // - Drag when zoomed (> 105%): Pan across the zoomed frame
  // - Vertical swipe on left half: Brightness down/up
  // - Vertical swipe on right half: Volume down/up
  // - Horizontal swipe anywhere: Seek backward/forward
  // - Double-tap left/right: Seek ±interval
  const clearHudSoon = (delay = 650) => {
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setGestureHud(null);
      hudTimerRef.current = null;
    }, delay);
  };

  const clampPan = (x: number, y: number, targetZoom: number, width: number, height: number) => {
    if (targetZoom <= 1.01) return { x: 0, y: 0 };
    const maxX = Math.max(0, ((targetZoom - 1) * width) / 2);
    const maxY = Math.max(0, ((targetZoom - 1) * height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const applyZoom = (nextZoom: number, showHud = true) => {
    const clamped = Math.round(Math.max(1, Math.min(4, nextZoom)) * 100) / 100;
    setZoom(clamped);
    if (clamped <= 1.01) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPan(prev.x, prev.y, clamped, stageWidth, stageHeight));
    }
    if (showHud) {
      setGestureHud({ kind: 'zoom', value: Math.round(clamped * 100) });
      clearHudSoon(750);
    }
  };

  const getPinchDistance = (pointers: Map<number, { x: number; y: number }>) => {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // pointer capture unsupported
    }

    // Two-finger pinch-to-zoom takes priority
    if (activePointersRef.current.size === 2) {
      const dist = getPinchDistance(activePointersRef.current);
      if (dist > 8) {
        dragGestureRef.current = null;
        pinchRef.current = { active: true, initialDist: dist, initialZoom: zoom };
        setIsInteractingZoom(true);
      }
      return;
    }

    if (!settings.gestureControls && zoom <= 1.05) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const localPt = getLocalOffset(e.clientX, e.clientY, rect, effectiveRotation);
    const ratioX = localPt.x / Math.max(1, stageWidth) + 0.5;
    const side: 'left' | 'right' = localPt.x < 0 ? 'left' : 'right';
    // Outer 24% left/right strips ALWAYS control Brightness / Volume even while zoomed in
    const isEdgeZone = ratioX < 0.24 || ratioX > 0.76;
    dragGestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      side,
      isEdgeZone,
      axis: 'none',
      startX: e.clientX,
      startY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      width: Math.max(1, stageWidth),
      height: Math.max(1, stageHeight),
      startValue: side === 'left' ? brightness : isMuted ? 0 : volume,
      startTime: currentTime,
      targetTime: currentTime,
      moved: false,
    };
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Active 2-finger pinch zoom
    if (pinchRef.current?.active && activePointersRef.current.size >= 2) {
      const dist = getPinchDistance(activePointersRef.current);
      if (pinchRef.current.initialDist > 8 && dist > 8) {
        const nextZoom = pinchRef.current.initialZoom * (dist / pinchRef.current.initialDist);
        const clamped = Math.round(Math.max(1, Math.min(4, nextZoom)) * 100) / 100;
        setZoom(clamped);
        if (clamped <= 1.01) {
          setPan({ x: 0, y: 0 });
        } else {
          setPan((prev) => clampPan(prev.x, prev.y, clamped, stageWidth, stageHeight));
        }
        setGestureHud({ kind: 'zoom', value: Math.round(clamped * 100) });
      }
      return;
    }

    const g = dragGestureRef.current;
    if (!g || !g.active || g.pointerId !== e.pointerId) return;
    // Transform pointer movement into the rotated screen's local axes
    const localDelta = toLocalVector(
      e.clientX - g.startX,
      e.clientY - g.startY,
      effectiveRotation
    );
    const dx = localDelta.x;
    const dy = -localDelta.y; // positive when dragging UP relative to the rotated screen

    if (g.axis === 'none') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (zoom > 1.05 && g.isEdgeZone && Math.abs(dy) >= Math.abs(dx) && settings.gestureControls) {
        // Keep left-edge brightness & right-edge volume working even while zoomed in
        g.axis = 'vertical';
        g.moved = true;
      } else if (zoom > 1.05) {
        g.axis = 'pan';
        g.moved = true;
        setIsInteractingZoom(true);
      } else if (settings.gestureControls) {
        g.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
        g.moved = true;
      } else {
        return;
      }
    }

    if (g.axis === 'pan') {
      const nextPan = clampPan(
        g.startPanX + localDelta.x,
        g.startPanY + localDelta.y,
        zoom,
        g.width,
        g.height
      );
      setPan(nextPan);
      return;
    }

    if (g.axis === 'horizontal') {
      const safeDuration = Math.max(1, duration);
      // Full-width horizontal swipe scrubs 50% of duration (clamped 60s..180s for long/short clips)
      const seekSpan = Math.min(safeDuration, Math.min(180, Math.max(60, safeDuration * 0.5)));
      const deltaSeconds = (dx / g.width) * seekSpan;
      const nextTime = Math.max(0, Math.min(safeDuration, g.startTime + deltaSeconds));
      g.targetTime = nextTime;
      setCurrentTime(nextTime);
      setGestureHud({
        kind: 'seek',
        targetTime: nextTime,
        deltaSeconds: Math.round(nextTime - g.startTime),
      });
      return;
    }

    // Vertical drag (aligned with rotated screen): left side = Brightness, right side = Volume
    const dragRange = Math.min(280, Math.max(140, g.height * 0.55));
    const delta = dy / dragRange;
    if (g.side === 'left') {
      const nextB = Math.max(0.3, Math.min(1.5, g.startValue + delta));
      setBrightness(+nextB.toFixed(2));
      setGestureHud({ kind: 'brightness', value: Math.round(nextB * 100) });
    } else {
      const nextV = Math.max(0, Math.min(1, g.startValue + delta));
      setVolume(+nextV.toFixed(2));
      setIsMuted(nextV === 0);
      setGestureHud({ kind: 'volume', value: Math.round(nextV * 100) });
    }
  };

  const finishPointerGesture = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (pinchRef.current?.active) {
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
        setIsInteractingZoom(false);
        clearHudSoon(650);
      }
      return;
    }

    const g = dragGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    dragGestureRef.current = null;

    if (g.moved) {
      if (g.axis === 'pan') {
        setIsInteractingZoom(false);
        return;
      }
      if (g.axis === 'horizontal' && !cancelled) {
        setCurrentTime(g.targetTime);
        if (isLocal && videoRef.current) {
          videoRef.current.currentTime = g.targetTime;
        }
        if (externalAudioRef.current && isUsingExternalAudio) {
          externalAudioRef.current.currentTime = g.targetTime;
        }
        onProgress(video.id, g.targetTime, duration);
      }
      clearHudSoon();
      return;
    }

    if (cancelled) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const localPt = getLocalOffset(e.clientX, e.clientY, rect, effectiveRotation);
    const side: 'left' | 'right' = localPt.x < 0 ? 'left' : 'right';
    const now = Date.now();
    if (
      lastTapRef.current &&
      lastTapRef.current.side === side &&
      now - lastTapRef.current.time < 300
    ) {
      lastTapRef.current = null;
      seekBy(side === 'left' ? -settings.doubleTapSeconds : settings.doubleTapSeconds);
    } else {
      lastTapRef.current = { time: now, side };
      if (!controlsVisible) {
        scheduleHideControls();
      } else {
        window.setTimeout(() => {
          if (lastTapRef.current && Date.now() - lastTapRef.current.time >= 290) {
            setIsPlaying((p) => !p);
            lastTapRef.current = null;
          }
        }, 300);
      }
    }
  };

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    finishPointerGesture(e, false);
  };

  const handleSurfacePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    finishPointerGesture(e, true);
  };

  const handleSurfaceWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 1) return;
    // Ctrl/Meta + scroll (laptop trackpad pinch) zooms; normal scroll adjusts Volume up/down
    if (e.ctrlKey || e.metaKey) {
      const step = e.deltaY < 0 ? 0.2 : -0.2;
      applyZoom(zoom + step, true);
    } else {
      const step = e.deltaY < 0 ? 0.05 : -0.05;
      const baseVol = isMuted ? 0 : volume;
      const nextVol = Math.round(Math.max(0, Math.min(1, baseVol + step)) * 100) / 100;
      setVolume(nextVol);
      setIsMuted(nextVol === 0);
      setGestureHud({ kind: 'volume', value: Math.round(nextVol * 100) });
      clearHudSoon(750);
    }
    scheduleHideControls();
  };

  const handleSubtitleUpload = async (file: File) => {
    const text = await file.text();
    const cues = parseSrtOrVtt(text);
    if (cues.length === 0) {
      onNotify('No valid SRT or VTT subtitle cues found in that file', 'warning');
      return;
    }
    const track: SubtitleTrack = {
      id: `sub-custom-${Date.now()}`,
      label: file.name,
      language: 'custom',
      cues,
    };
    onAddSubtitleTrack(video.id, track);
    setActiveSubTrackId(track.id);
    onNotify(`Loaded ${cues.length} subtitle lines from ${file.name}`, 'success');
  };

  const handleAudioTrackUpload = async (file: File) => {
    const langMeta =
      VIDEO_LANGUAGE_OPTIONS.find((opt) => opt.code === newAudioLang) ??
      VIDEO_LANGUAGE_OPTIONS[0];
    const trackId = `audio-ext-${video.id}-${Date.now()}`;
    try {
      await saveVideoBlob(trackId, file);
    } catch {
      onNotify('Could not cache audio file in local storage', 'error');
      return;
    }
    const cleanName = file.name.replace(/\.[^/.]+$/, '');
    const track: AudioTrackOption = {
      id: trackId,
      label: `${langMeta.label} (${cleanName})`,
      language: langMeta.code,
      channels: 'Dubbed Audio',
      external: true,
      blobKey: trackId,
    };
    onAddAudioTrack(video.id, track);
    setActiveAudioTrackId(track.id);
    onNotify(`Added & switched video language to ${langMeta.label}`, 'success');
  };

  const canPrev = currentIndex > 0;
  const canNext = currentIndex >= 0 && currentIndex < queue.length - 1;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-screen h-dvh z-[70] bg-black select-none overflow-hidden animate-view-enter"
      onMouseMove={scheduleHideControls}
    >
      {/* Unified Rotated Player Stage: Video + Menus + Drawers + Subtitles + HUD all rotate together */}
      <div style={stageStyle} className="flex flex-col overflow-hidden bg-black">
        {/* Main Media Viewport (isolated z-0 & clipped so zoomed video never covers menus) */}
        <div
          className={`relative z-0 isolate flex-1 min-h-0 min-w-0 flex items-center justify-center overflow-hidden touch-none ${
            zoom > 1.05 ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'
          }`}
          style={{ contain: 'layout paint' }}
          onPointerDown={handleSurfacePointerDown}
          onPointerMove={handleSurfacePointerMove}
          onPointerUp={handleSurfacePointerUp}
          onPointerCancel={handleSurfacePointerCancel}
          onWheel={handleSurfaceWheel}
        >
        {externalAudioUrl && isUsingExternalAudio && (
          <audio ref={externalAudioRef} src={externalAudioUrl} preload="auto" className="hidden" />
        )}
        {isLocal && objectUrl ? (
          <video
            ref={videoRef}
            src={objectUrl}
            playsInline
            preload="auto"
            style={mediaFrameStyle}
            className={`${objectFitClass} bg-black`}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget as HTMLVideoElement & {
                audioTracks?: NativeAudioTrackListLike;
              };
              const d = Number.isFinite(el.duration) ? el.duration : video.duration;
              setDuration(d);
              if (settings.autoResume && video.lastPosition > 3 && video.lastPosition < d - 4) {
                el.currentTime = video.lastPosition;
                setCurrentTime(video.lastPosition);
              }
              // Detect real embedded multi-language audio tracks if supported by browser
              if (el.audioTracks && el.audioTracks.length > 0) {
                const detected: NativeAudioTrackItem[] = [];
                const prefLang = (settings.defaultVideoLanguage ?? 'auto').toLowerCase();
                let preferredIdx = -1;
                for (let i = 0; i < el.audioTracks.length; i++) {
                  const t = el.audioTracks[i];
                  const lang = (t.language || 'und').toLowerCase();
                  const label =
                    t.label ||
                    VIDEO_LANGUAGE_OPTIONS.find((o) => lang.startsWith(o.code))?.label ||
                    `Track ${i + 1} (${lang.toUpperCase()})`;
                  detected.push({
                    id: `native-audio-${i}-${t.id || lang}`,
                    label,
                    language: lang,
                    channels: 'Embedded',
                    nativeIndex: i,
                  });
                  if (prefLang !== 'auto' && lang.startsWith(prefLang) && preferredIdx === -1) {
                    preferredIdx = i;
                  }
                }
                setNativeAudioTracks(detected);
                if (preferredIdx >= 0) {
                  for (let i = 0; i < el.audioTracks.length; i++) {
                    el.audioTracks[i].enabled = i === preferredIdx;
                  }
                  setActiveAudioTrackId(detected[preferredIdx].id);
                } else {
                  const enabledIdx = Math.max(
                    0,
                    Array.from({ length: el.audioTracks.length }).findIndex(
                      (_, i) => el.audioTracks![i].enabled
                    )
                  );
                  setActiveAudioTrackId(detected[enabledIdx].id);
                }
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              latestTimeRef.current = t;
              const now = performance.now();
              const shouldUpdate =
                dragGestureRef.current?.axis !== 'horizontal' &&
                (controlsVisible || Boolean(activeSubTrackId) || now - lastUiTimeUpdateRef.current >= 450);
              if (shouldUpdate) {
                lastUiTimeUpdateRef.current = now;
                setCurrentTime(t);
              }
              const aud = externalAudioRef.current;
              if (aud && isUsingExternalAudio && !aud.paused) {
                const drift = Math.abs(aud.currentTime - t);
                if (drift > 0.75) {
                  aud.currentTime = t;
                }
              }
            }}
            onWaiting={() => setIsBuffering(true)}
            onStalled={(e) => {
              const el = e.currentTarget;
              setIsBuffering(true);
              if (isPlaying && el.paused) {
                el.play().catch(() => {});
              }
            }}
            onPlaying={() => setIsBuffering(false)}
            onCanPlay={() => setIsBuffering(false)}
            onSeeked={() => setIsBuffering(false)}
            onEnded={() => {
              setIsBuffering(false);
              if (settings.autoPlayNext && canNext) {
                onSelectVideo(queue[currentIndex + 1]);
              } else {
                setIsPlaying(false);
              }
            }}
            onError={() => {
              setIsBuffering(false);
              setCodecWarning(
                `This browser cannot natively decode this ${video.format} stream. Try MP4 (H.264) or WEBM (VP9) for direct playback.`
              );
              setIsPlaying(false);
            }}
          />
        ) : (
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            style={mediaFrameStyle}
            className={objectFitClass}
          />
        )}

        {/* Buffering Spinner */}
        {isLocal && isBuffering && isPlaying && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-black/75 border border-white/20 flex items-center justify-center shadow-lg">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          </div>
        )}

        {/* Double-tap Seek Ripple Feedback */}
        {seekRipple && (
          <div
            key={seekRipple.key}
            className={`absolute top-1/2 -translate-y-1/2 pointer-events-none ${
              seekRipple.side === 'left' ? 'left-10 sm:left-20' : 'right-10 sm:right-20'
            }`}
          >
            <div className="w-24 h-24 rounded-full bg-black/70 border border-white/25 flex flex-col items-center justify-center text-white animate-ripple-seek">
              {seekRipple.side === 'left' ? (
                <RotateCcw className="w-7 h-7" />
              ) : (
                <RotateCw className="w-7 h-7" />
              )}
              <span className="font-mono-tabular text-xs font-bold mt-1">{seekRipple.label}</span>
            </div>
          </div>
        )}

        {/* Swipe Gesture HUD (Left Brightness / Right Volume / Horizontal Seek) */}
        {gestureHud && gestureHud.kind === 'seek' && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-6 py-4 flex flex-col items-center gap-2 text-white shadow-xl min-w-[210px]">
            <div className="flex items-center gap-2">
              {gestureHud.deltaSeconds >= 0 ? (
                <RotateCw className="w-5 h-5 text-sky-400" />
              ) : (
                <RotateCcw className="w-5 h-5 text-sky-400" />
              )}
              <span className="font-mono-tabular text-base font-bold">
                {gestureHud.deltaSeconds > 0 ? `+${gestureHud.deltaSeconds}s` : `${gestureHud.deltaSeconds}s`}
              </span>
            </div>
            <div className="w-40 h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${duration > 0 ? Math.min(100, Math.max(0, (gestureHud.targetTime / duration) * 100)) : 0}%`,
                  background: 'linear-gradient(90deg, var(--app-btn-start), var(--app-accent))',
                }}
              />
            </div>
            <span className="font-mono-tabular text-xs text-white/80">
              {formatDuration(gestureHud.targetTime)} / {formatDuration(duration)}
            </span>
          </div>
        )}

        {gestureHud && gestureHud.kind === 'brightness' && (
          <div className="absolute top-1/2 left-6 sm:left-12 -translate-y-1/2 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-3.5 py-3 flex flex-col items-center gap-2 text-white shadow-xl">
            <Sun className="w-5 h-5 text-amber-300" />
            <div className={`w-2 rounded-full bg-white/20 overflow-hidden flex flex-col justify-end ${isCompactLandscape ? 'h-16' : 'h-24'}`}>
              <div
                className="w-full rounded-full"
                style={{
                  height: `${Math.min(100, Math.max(0, (gestureHud.value / 150) * 100))}%`,
                  background: 'linear-gradient(180deg, #fde047, #f59e0b)',
                }}
              />
            </div>
            <span className="font-mono-tabular text-xs font-semibold">{gestureHud.value}%</span>
          </div>
        )}

        {gestureHud && gestureHud.kind === 'volume' && (
          <div className="absolute top-1/2 right-6 sm:right-12 -translate-y-1/2 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-3.5 py-3 flex flex-col items-center gap-2 text-white shadow-xl">
            {gestureHud.value === 0 ? (
              <VolumeX className="w-5 h-5 text-rose-400" />
            ) : (
              <Volume2 className="w-5 h-5 text-sky-400" />
            )}
            <div className={`w-2 rounded-full bg-white/20 overflow-hidden flex flex-col justify-end ${isCompactLandscape ? 'h-16' : 'h-24'}`}>
              <div
                className="w-full rounded-full"
                style={{
                  height: `${Math.min(100, Math.max(0, gestureHud.value))}%`,
                  background: 'linear-gradient(180deg, var(--app-btn-start), var(--app-accent))',
                }}
              />
            </div>
            <span className="font-mono-tabular text-xs font-semibold">{gestureHud.value}%</span>
          </div>
        )}

        {gestureHud && gestureHud.kind === 'zoom' && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-5 py-3.5 flex flex-col items-center gap-2 text-white shadow-xl min-w-[160px]">
            <div className="flex items-center gap-2">
              {gestureHud.value > 100 ? (
                <ZoomIn className="w-5 h-5 text-sky-400" />
              ) : (
                <ZoomOut className="w-5 h-5 text-sky-400" />
              )}
              <span className="font-mono-tabular text-base font-bold">
                {gestureHud.value}%
              </span>
            </div>
            <div className="w-32 h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, Math.max(0, ((gestureHud.value - 100) / 300) * 100))}%`,
                  background: 'linear-gradient(90deg, var(--app-btn-start), var(--app-accent))',
                }}
              />
            </div>
            <span className="text-[10px] text-white/75 tracking-wide">
              {gestureHud.value > 100 ? 'Drag to pan · Reset at 100%' : 'Original size'}
            </span>
          </div>
        )}

        {/* Codec compatibility notice */}
        {codecWarning && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 max-w-md w-[90%] rounded-2xl bg-amber-950/95 border border-amber-400/40 p-3.5 flex items-start gap-2.5 text-amber-100 text-xs shadow-xl pointer-events-auto">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>{codecWarning}</span>
          </div>
        )}

        {/* Subtitle Overlay */}
        {activeCue && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 max-w-[88%] text-center pointer-events-none transition-all duration-200 ${
              isCompactLandscape
                ? controlsVisible
                  ? 'bottom-24'
                  : 'bottom-5'
                : controlsVisible
                ? 'bottom-36 sm:bottom-32'
                : 'bottom-10'
            }`}
          >
            <p
              className="inline-block px-3.5 py-1.5 rounded-xl font-medium leading-snug whitespace-pre-line"
              style={{
                fontSize: `${settings.subtitleStyle.size}px`,
                color: settings.subtitleStyle.color,
                backgroundColor: `rgba(0, 0, 0, ${settings.subtitleStyle.backgroundOpacity})`,
                textShadow: '0 2px 6px rgba(0,0,0,0.85)',
              }}
            >
              {activeCue.text}
            </p>
          </div>
        )}
      </div>

      {/* Top Overlay Header */}
      <div
        onPointerDown={scheduleHideControls}
        style={topBarSafeStyle}
        className={`absolute top-0 left-0 right-0 z-20 ${
          isCompactLandscape ? 'pb-5' : 'pb-10'
        } bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center justify-between gap-4 transition-opacity duration-200 ${
          controlsVisible || activeDrawer !== 'none' ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close player"
            className="w-10 h-10 rounded-xl bg-black/65 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer transition active:scale-95 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm sm:text-base text-white truncate">
              {video.title}
            </h2>
            <p className="text-[11px] text-white/70 font-mono-tabular truncate">
              {video.format} · {video.resolution} · {speed}x
              {sleepRemaining > 0 && ` · Sleep ${formatDuration(sleepRemaining)}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFavourite(video.id)}
            aria-label="Toggle favourite"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center cursor-pointer transition active:scale-90"
          >
            <Heart
              className="w-4 h-4"
              style={{
                color: video.isFavourite ? '#fb7185' : '#ffffff',
                fill: video.isFavourite ? '#fb7185' : 'none',
              }}
            />
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'sleep' ? 'none' : 'sleep')}
            aria-label="Sleep timer"
            className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer transition active:scale-90 ${
              sleepRemaining > 0
                ? 'btn-3d-primary'
                : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
            }`}
          >
            <Moon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDownload(video)}
            aria-label="Save offline copy"
            className="hidden sm:flex w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 items-center justify-center text-white cursor-pointer transition active:scale-90"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'queue' ? 'none' : 'queue')}
            aria-label="Up next queue"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer transition active:scale-90"
          >
            <ListVideo className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom 3D Controls Bar */}
      <div
        onPointerDown={scheduleHideControls}
        style={bottomBarSafeStyle}
        className={`absolute bottom-0 left-0 right-0 z-20 ${
          isCompactLandscape ? 'pt-7' : 'pt-14'
        } bg-gradient-to-t from-black/92 via-black/60 to-transparent transition-opacity duration-200 ${
          controlsVisible || activeDrawer !== 'none' ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Seek bar (pointer-mapped so scrubbing works flawlessly in any rotation angle) */}
        <div className={`flex items-center gap-3 ${isCompactLandscape ? 'mb-2' : 'mb-3'}`}>
          <span className="font-mono-tabular text-xs text-white/90 whitespace-nowrap shrink-0 text-right min-w-[3.1rem]">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={0.5}
            value={Math.min(currentTime, Math.max(1, duration))}
            onChange={(e) => {
              const v = Number(e.target.value);
              setCurrentTime(v);
              latestTimeRef.current = v;
              if (isLocal && videoRef.current) videoRef.current.currentTime = v;
              if (externalAudioRef.current && isUsingExternalAudio) {
                externalAudioRef.current.currentTime = v;
              }
            }}
            onPointerDown={(e) => {
              if (effectiveRotation === 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubSeekFromPointer(e.clientX, e.clientY, e.currentTarget);
            }}
            onPointerMove={(e) => {
              if (effectiveRotation === 0 || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              scrubSeekFromPointer(e.clientX, e.clientY, e.currentTarget);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              if (video) {
                onProgress(video.id, latestTimeRef.current, latestDurationRef.current);
              }
            }}
            aria-label="Seek timeline"
            className="siddhi-slider flex-1 touch-none"
            style={{
              background: `linear-gradient(90deg, var(--app-btn-start) ${
                duration > 0 ? (currentTime / duration) * 100 : 0
              }%, rgba(255,255,255,0.22) ${duration > 0 ? (currentTime / duration) * 100 : 0}%)`,
            }}
          />
          <span className="font-mono-tabular text-xs text-white/90 whitespace-nowrap shrink-0">
            -{formatDuration(Math.max(0, duration - currentTime))}
            <span className="text-white/55 ml-1">/ {formatDuration(duration)}</span>
          </span>
        </div>

        {/* Transport buttons (single compact row when rotated sideways / landscape) */}
        <div
          className={`flex items-center justify-between gap-2 ${
            isCompactLandscape
              ? 'flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
              : 'flex-wrap'
          }`}
        >
          {/* Left: Volume + Quick info */}
          <div className="hidden md:flex items-center gap-2 w-48">
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                setIsMuted(v === 0);
              }}
              aria-label="Volume"
              className="siddhi-slider w-24"
            />
          </div>

          {/* Center: Signature 3D Playback Buttons */}
          <div className="flex items-center justify-center gap-2 sm:gap-3 mx-auto">
            <button
              type="button"
              disabled={!canPrev}
              onClick={() => canPrev && onSelectVideo(queue[currentIndex - 1])}
              aria-label="Previous video"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full btn-3d-secondary flex items-center justify-center disabled:opacity-35 cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => seekBy(-settings.doubleTapSeconds)}
              aria-label={`Backward ${settings.doubleTapSeconds} seconds`}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full btn-3d-secondary flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying((p) => !p);
                scheduleHideControls();
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full btn-3d-primary flex items-center justify-center cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => seekBy(settings.doubleTapSeconds)}
              aria-label={`Forward ${settings.doubleTapSeconds} seconds`}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full btn-3d-secondary flex items-center justify-center cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canNext}
              onClick={() => canNext && onSelectVideo(queue[currentIndex + 1])}
              aria-label="Next video"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full btn-3d-secondary flex items-center justify-center disabled:opacity-35 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Right: Feature Drawers & PiP / Fullscreen (Zoom is gesture-enabled via 2-finger pinch) */}
          <div
            className={`flex items-center gap-1.5 ${
              isCompactLandscape
                ? 'flex-nowrap w-auto justify-end mt-0 shrink-0'
                : 'flex-wrap w-full md:w-auto justify-center md:justify-end mt-2 md:mt-0'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveDrawer(activeDrawer === 'speed' ? 'none' : 'speed')}
              className={`h-9 px-2.5 rounded-xl border text-xs font-mono-tabular font-semibold flex items-center gap-1 cursor-pointer transition ${
                activeDrawer === 'speed'
                  ? 'btn-3d-primary'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
              title="Playback speed"
            >
              <Gauge className="w-3.5 h-3.5" />
              {speed}x
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer(activeDrawer === 'language' ? 'none' : 'language')}
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                activeDrawer === 'language' || isUsingExternalAudio
                  ? 'btn-3d-primary'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
              title="Video Language & Audio Tracks"
              aria-label="Video language"
            >
              <Languages className="w-4 h-4" />
              <span className="hidden sm:inline">
                {activeAudioTrack
                  ? activeAudioTrack.language.slice(0, 2).toUpperCase()
                  : 'Lang'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer(activeDrawer === 'subtitles' ? 'none' : 'subtitles')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition ${
                activeDrawer === 'subtitles' || activeSubTrackId
                  ? 'btn-3d-primary'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
              title="Subtitles"
              aria-label="Subtitles"
            >
              <Subtitles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer(activeDrawer === 'audio' ? 'none' : 'audio')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition ${
                activeDrawer === 'audio'
                  ? 'btn-3d-primary'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
              title="Audio & Equalizer"
              aria-label="Audio and Equalizer"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer(activeDrawer === 'display' ? 'none' : 'display')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition ${
                activeDrawer === 'display'
                  ? 'btn-3d-primary'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
              title="Aspect ratio, zoom & rotate"
              aria-label="Video display customization"
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePiP}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              title="Picture-in-Picture"
              aria-label="Picture-in-Picture"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-9 h-9 rounded-xl btn-3d-secondary flex items-center justify-center cursor-pointer"
              title="Fullscreen"
              aria-label="Toggle fullscreen"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Floating Side/Bottom Feature Drawer */}
      {activeDrawer !== 'none' && (
        <div
          className={`absolute z-30 rounded-3xl border border-white/18 shadow-xl overflow-y-auto animate-view-enter text-white ${
            isCompactLandscape
              ? 'right-4 bottom-20 w-[min(22rem,calc(100%-2rem))] max-h-[calc(100%-5.75rem)] p-3.5'
              : 'right-3 sm:right-6 bottom-28 sm:bottom-24 w-[calc(100%-1.5rem)] max-w-sm max-h-[60vh] p-5'
          }`}
          style={{ backgroundColor: 'rgba(8, 16, 38, 0.94)' }}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display font-bold text-sm capitalize">
              {activeDrawer === 'audio'
                ? 'Audio & 5-Band Equalizer'
                : activeDrawer === 'language'
                ? 'Video Language & Audio'
                : activeDrawer === 'display'
                ? 'Screen, Zoom & Auto-Rotate'
                : activeDrawer === 'sleep'
                ? 'Sleep Timer'
                : activeDrawer === 'queue'
                ? 'Up Next Queue'
                : activeDrawer}
            </h3>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              aria-label="Close drawer"
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {activeDrawer === 'speed' && (
            <div>
              <div className="grid grid-cols-4 gap-2 mb-4">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`py-2 rounded-xl text-xs font-mono-tabular font-semibold cursor-pointer transition ${
                      speed === sp
                        ? 'btn-3d-primary'
                        : 'bg-white/10 hover:bg-white/20 text-white/85'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between text-xs text-white/75 mb-1.5">
                <span>Custom speed</span>
                <span className="font-mono-tabular">{speed.toFixed(2)}x</span>
              </label>
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="siddhi-slider w-full"
              />
            </div>
          )}

          {activeDrawer === 'display' && (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-white/70 mb-2">Aspect Ratio</p>
                <div className="grid grid-cols-3 gap-2">
                  {ASPECT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAspectRatio(opt.id)}
                      className={`py-2 rounded-xl text-xs font-medium cursor-pointer ${
                        aspectRatio === opt.id
                          ? 'btn-3d-primary'
                          : 'bg-white/10 hover:bg-white/20 text-white/85'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-white/70 bg-white/5 rounded-xl px-3 py-2 border border-white/10 leading-snug">
                2-finger pinch se zoom · scroll / right swipe up-down se volume · left swipe se brightness · drag to pan while zoomed.
              </p>

              <div>
                <div className="flex justify-between text-xs text-white/75 mb-1.5">
                  <span>Brightness</span>
                  <span className="font-mono-tabular">{Math.round(brightness * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={1.5}
                  step={0.02}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="siddhi-slider w-full"
                />
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-white">Auto-Rotate</p>
                    <p className="text-[11px] text-white/60">
                      {orientationLocked
                        ? 'Locked'
                        : autoRotate
                        ? `Active · ${isQuarterTurn || screenOrientationMode === 'landscape' ? 'Landscape' : 'Portrait'}`
                        : 'Manual mode'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleAutoRotate}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      autoRotate && !orientationLocked ? 'btn-3d-primary' : 'bg-white/10 hover:bg-white/20 text-white/80'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {autoRotate && !orientationLocked ? 'On' : 'Off'}
                  </button>
                </div>

                {needsMotionPermission && autoRotate && !orientationLocked && (
                  <button
                    type="button"
                    onClick={requestMotionPermission}
                    className="w-full py-2 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold cursor-pointer hover:bg-sky-500/30"
                  >
                    Enable Phone Tilt Sensor (iPhone / iPad)
                  </button>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (autoRotate) {
                        onUpdateSettings({ autoRotate: false });
                      }
                      setSensorRotation(0);
                      setRotation((r) => (r + 90) % 360);
                    }}
                    className="flex-1 py-2.5 rounded-xl btn-3d-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Rotate ({effectiveRotation}°)
                  </button>
                  <button
                    type="button"
                    onClick={toggleOrientationLock}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      orientationLocked ? 'btn-3d-primary' : 'btn-3d-secondary'
                    }`}
                  >
                    {orientationLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    {orientationLocked ? 'Locked' : 'Lock'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeDrawer === 'language' && (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-white/70 mb-2">Audio Language Track</p>
                <div className="space-y-1">
                  {availableAudioTracks.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => selectAudioTrack(tr)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition ${
                        activeAudioTrackId === tr.id
                          ? 'bg-sky-500/25 border border-sky-400/50 text-white'
                          : 'bg-white/5 hover:bg-white/10 text-white/85 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Music className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <div className="text-left min-w-0">
                          <p className="font-semibold truncate">{tr.label}</p>
                          <p className="text-[10px] text-white/60">
                            {tr.language.toUpperCase()} · {tr.channels}
                          </p>
                        </div>
                      </div>
                      {activeAudioTrackId === tr.id && (
                        <Check className="w-4 h-4 text-sky-400 shrink-0" />
                      )}
                    </button>
                  ))}
                  {availableAudioTracks.length === 0 && (
                    <p className="text-xs text-white/55 px-2 py-2">
                      Original audio track active. Add a dubbed audio file below to switch languages.
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <p className="text-xs font-semibold text-white">Add Dubbed Audio Language</p>
                <div className="flex items-center gap-2">
                  <select
                    value={newAudioLang}
                    onChange={(e) => setNewAudioLang(e.target.value)}
                    aria-label="Select dubbed audio language"
                    className="flex-1 rounded-xl bg-white/10 border border-white/20 px-2.5 py-2 text-xs text-white outline-none"
                  >
                    {VIDEO_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code} className="bg-slate-900 text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => audioFileInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl btn-3d-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleAudioTrackUpload(file);
                    e.target.value = '';
                  }}
                />
                <p className="text-[11px] text-white/55 leading-relaxed">
                  Import a Hindi, English, or regional dubbed audio file (.mp3 / .m4a / .wav) to sync with this video offline.
                </p>
              </div>

              <div className="pt-3 border-t border-white/10">
                <p className="text-xs text-white/70 mb-2">Default Preferred Language</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PREFERRED_LANGUAGES.map((opt) => {
                    const active = (settings.defaultVideoLanguage ?? 'auto') === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ defaultVideoLanguage: opt.code });
                          onNotify(`Default video language set to ${opt.label}`, 'info');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          active ? 'btn-3d-primary' : 'bg-white/10 hover:bg-white/20 text-white/80'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 space-y-1.5">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs text-white/70">Subtitle Language</p>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer('subtitles')}
                    className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                  >
                    Customize / Load
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSubTrackId(null)}
                  className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs hover:bg-white/10 cursor-pointer"
                >
                  <span>Off</span>
                  {activeSubTrackId === null && <Check className="w-4 h-4 text-sky-400" />}
                </button>
                {video.subtitleTracks.map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => setActiveSubTrackId(track.id)}
                    className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs hover:bg-white/10 cursor-pointer"
                  >
                    <span className="truncate">{track.label}</span>
                    {activeSubTrackId === track.id && <Check className="w-4 h-4 text-sky-400" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeDrawer === 'subtitles' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSubTrackId(null)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-white/10 cursor-pointer"
                >
                  <span>Off</span>
                  {activeSubTrackId === null && <Check className="w-4 h-4 text-sky-400" />}
                </button>
                {video.subtitleTracks.map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => setActiveSubTrackId(track.id)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-white/10 cursor-pointer"
                  >
                    <span className="truncate">{track.label}</span>
                    {activeSubTrackId === track.id && <Check className="w-4 h-4 text-sky-400" />}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => subFileInputRef.current?.click()}
                className="w-full py-2.5 rounded-xl btn-3d-secondary text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Load .SRT / .VTT File
              </button>
              <input
                ref={subFileInputRef}
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleSubtitleUpload(file);
                  e.target.value = '';
                }}
              />

              <div className="pt-2 border-t border-white/10 space-y-3">
                <div>
                  <div className="flex justify-between text-xs text-white/75 mb-1">
                    <span>Size</span>
                    <span className="font-mono-tabular">{settings.subtitleStyle.size}px</span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={34}
                    value={settings.subtitleStyle.size}
                    onChange={(e) =>
                      onUpdateSubtitleStyle({ ...settings.subtitleStyle, size: Number(e.target.value) })
                    }
                    className="siddhi-slider w-full"
                  />
                </div>
                <div>
                  <p className="text-xs text-white/75 mb-1.5">Subtitle Color</p>
                  <div className="flex items-center gap-2">
                    {SUB_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSubtitleStyle({ ...settings.subtitleStyle, color: c })}
                        aria-label={`Subtitle color ${c}`}
                        className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                          settings.subtitleStyle.color === c ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs text-white/75 mb-1">
                    <span>Backdrop opacity</span>
                    <span className="font-mono-tabular">
                      {Math.round(settings.subtitleStyle.backgroundOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.9}
                    step={0.05}
                    value={settings.subtitleStyle.backgroundOpacity}
                    onChange={(e) =>
                      onUpdateSubtitleStyle({
                        ...settings.subtitleStyle,
                        backgroundOpacity: Number(e.target.value),
                      })
                    }
                    className="siddhi-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {activeDrawer === 'audio' && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <p className="text-xs text-white/70">Audio Language / Track</p>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer('language')}
                    className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                  >
                    + Add Dubbed
                  </button>
                </div>
                {availableAudioTracks.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => selectAudioTrack(tr)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-white/10 cursor-pointer"
                  >
                    <span className="truncate">
                      {tr.label} · {tr.channels}
                    </span>
                    {activeAudioTrackId === tr.id && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold">5-Band Equalizer</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateEqualizer({ ...settings.equalizer, enabled: !settings.equalizer.enabled })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      settings.equalizer.enabled ? 'btn-3d-primary' : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {settings.equalizer.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 mb-3">
                  {(Object.keys(EQ_PRESETS) as EqualizerPreset[]).map((presetKey) => (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() =>
                        onUpdateEqualizer({
                          ...settings.equalizer,
                          enabled: true,
                          preset: presetKey,
                          bands: [...EQ_PRESETS[presetKey].bands] as [number, number, number, number, number],
                        })
                      }
                      className={`py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                        settings.equalizer.preset === presetKey && settings.equalizer.enabled
                          ? 'bg-sky-500/35 border border-sky-400 text-white'
                          : 'bg-white/10 hover:bg-white/20 text-white/80'
                      }`}
                    >
                      {EQ_PRESETS[presetKey].label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5">
                  {EQ_LABELS.map((label, idx) => (
                    <div key={label} className="flex items-center gap-2.5">
                      <span className="w-11 text-[11px] font-mono-tabular text-white/70">{label}</span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={1}
                        value={settings.equalizer.bands[idx]}
                        onChange={(e) => {
                          const bands = [...settings.equalizer.bands] as [number, number, number, number, number];
                          bands[idx] = Number(e.target.value);
                          onUpdateEqualizer({
                            ...settings.equalizer,
                            enabled: true,
                            bands,
                          });
                        }}
                        className="siddhi-slider flex-1"
                      />
                      <span className="w-9 text-right text-[11px] font-mono-tabular text-white/85">
                        {settings.equalizer.bands[idx] > 0 ? '+' : ''}
                        {settings.equalizer.bands[idx]}dB
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-3 pt-2 border-t border-white/10">
                  <div className="flex justify-between text-xs text-white/75 mb-1">
                    <span>Volume Boost</span>
                    <span className="font-mono-tabular">
                      {Math.round(settings.equalizer.audioBoost * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2}
                    step={0.05}
                    value={settings.equalizer.audioBoost}
                    onChange={(e) =>
                      onUpdateEqualizer({
                        ...settings.equalizer,
                        enabled: true,
                        audioBoost: Number(e.target.value),
                      })
                    }
                    className="siddhi-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {activeDrawer === 'sleep' && (
            <div className="grid grid-cols-3 gap-2">
              {SLEEP_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setSleepMinutes(mins);
                    onNotify(mins === 0 ? 'Sleep timer turned off' : `Sleep timer set for ${mins} minutes`, 'info');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    sleepMinutes === mins
                      ? 'btn-3d-primary'
                      : 'bg-white/10 hover:bg-white/20 text-white/85'
                  }`}
                >
                  {mins === 0 ? 'Off' : `${mins} min`}
                </button>
              ))}
            </div>
          )}

          {activeDrawer === 'queue' && (
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {queue.map((item) => {
                const active = item.id === video.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectVideo(item)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer ${
                      active ? 'bg-sky-500/25 border border-sky-400/50' : 'hover:bg-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{item.title}</p>
                      <p className="text-[11px] text-white/60 font-mono-tabular">
                        {item.format} · {formatDuration(item.duration)}
                      </p>
                    </div>
                    {active && <Play className="w-3.5 h-3.5 text-sky-400 fill-sky-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
