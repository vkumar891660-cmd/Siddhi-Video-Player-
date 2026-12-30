import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Volume2,
  VolumeX,
  Sun,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Maximize2,
  Minimize2,
  ListVideo,
  Hand,
  Gauge,
  RefreshCw,
  Download,
  Loader2,
} from 'lucide-react';
import type { OnlineVideoItem } from '../types/player';
import { formatDuration } from '../utils/formatters';

function parseDurationLabel(label?: string): number {
  if (!label) return 0;
  const parts = label
    .trim()
    .split(':')
    .map((p) => Number(p.replace(/[^\d]/g, '')));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

interface OnlinePlayerModalProps {
  video: OnlineVideoItem | null;
  queue: OnlineVideoItem[];
  isFavourite: boolean;
  autoRotate: boolean;
  onClose: () => void;
  onSelectVideo: (video: OnlineVideoItem) => void;
  onToggleFavourite: (video: OnlineVideoItem) => void;
  onDownload: (video: OnlineVideoItem) => void;
  onToggleAutoRotate: () => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function OnlinePlayerModal({
  video,
  queue,
  isFavourite,
  autoRotate,
  onClose,
  onSelectVideo,
  onToggleFavourite,
  onDownload,
  onToggleAutoRotate,
  onNotify,
}: OnlinePlayerModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    side: 'left' | 'right' | 'center';
    isEdgeZone: boolean;
    axis: 'none' | 'vertical' | 'horizontal' | 'pan';
    startX: number;
    startY: number;
    startValue: number;
    startTime: number;
    targetTime: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialZoom: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center',
  });
  const latestTimeRef = useRef<number>(0);
  const latestDurationRef = useRef<number>(0);
  const seekRippleTimerRef = useRef<number | null>(null);
  const seekHoldUntilRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [brightness, setBrightness] = useState(1.0);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isInteractingZoom, setIsInteractingZoom] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [sensorRotation, setSensorRotation] = useState(0);
  const [screenOrientationMode, setScreenOrientationMode] = useState<'portrait' | 'landscape'>(() => {
    if (typeof window === 'undefined') return 'landscape';
    const oriType = screen.orientation?.type;
    if (oriType) return oriType.startsWith('landscape') ? 'landscape' : 'portrait';
    return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
  });
  const [needsMotionPermission, setNeedsMotionPermission] = useState(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;
    return (
      typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
        .requestPermission === 'function'
    );
  });
  const [controlsVisible, setControlsVisible] = useState(true);
  const [gestureLayerEnabled, setGestureLayerEnabled] = useState(true);
  const [showQueue, setShowQueue] = useState(false);
  const [showSliders, setShowSliders] = useState(false);
  const [showSpeed, setShowSpeed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [seekRipple, setSeekRipple] = useState<{
    side: 'left' | 'right';
    label: string;
    key: number;
  } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [hud, setHud] = useState<
    | { kind: 'brightness'; value: number }
    | { kind: 'volume'; value: number }
    | { kind: 'zoom'; value: number }
    | { kind: 'seek'; targetTime: number; deltaSeconds: number }
    | null
  >(null);

  const currentIndex = useMemo(() => {
    if (!video) return -1;
    return queue.findIndex((item) => item.id === video.id);
  }, [queue, video]);

  const canPrev = currentIndex > 0;
  const canNext = currentIndex >= 0 && currentIndex < queue.length - 1;

  const postYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // ignore cross-origin restrictions
    }
  }, []);

  const clearHudSoon = useCallback((delay = 700) => {
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      setHud(null);
      hudTimerRef.current = null;
    }, delay);
  }, []);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (video?.sourceType === 'youtube') {
      postYtCommand('getCurrentTime');
      postYtCommand('getDuration');
    } else if (nativeVideoRef.current) {
      const t = nativeVideoRef.current.currentTime;
      const d = nativeVideoRef.current.duration;
      if (Number.isFinite(t)) {
        latestTimeRef.current = t;
        setCurrentTime(t);
      }
      if (Number.isFinite(d) && d > 0) {
        latestDurationRef.current = d;
        setDuration(d);
      }
    }
    setControlsVisible(true);
    if (isPlaying && !showQueue && !showSliders && !showSpeed) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        hideTimerRef.current = null;
      }, 2800);
    }
  }, [video, isPlaying, showQueue, showSliders, showSpeed, postYtCommand]);

  const seekTo = useCallback(
    (target: number) => {
      const maxDur = latestDurationRef.current || duration;
      const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, target) : target);
      seekHoldUntilRef.current = Date.now() + 900;
      latestTimeRef.current = clamped;
      setCurrentTime(clamped);
      if (video?.sourceType === 'youtube') {
        postYtCommand('seekTo', [clamped, true]);
      } else if (nativeVideoRef.current) {
        nativeVideoRef.current.currentTime = clamped;
      }
      scheduleHideControls();
    },
    [video, duration, postYtCommand, scheduleHideControls]
  );

  const seekBy = useCallback(
    (delta: number) => {
      const base = latestTimeRef.current || currentTime;
      const maxDur = latestDurationRef.current || duration;
      const target = Math.max(0, maxDur > 0 ? Math.min(maxDur, base + delta) : base + delta);
      seekTo(target);
      if (seekRippleTimerRef.current) window.clearTimeout(seekRippleTimerRef.current);
      setSeekRipple({
        side: delta < 0 ? 'left' : 'right',
        label: delta < 0 ? `${delta}s` : `+${delta}s`,
        key: Date.now(),
      });
      seekRippleTimerRef.current = window.setTimeout(() => {
        setSeekRipple(null);
        seekRippleTimerRef.current = null;
      }, 650);
    },
    [currentTime, duration, seekTo]
  );

  // Reset per-video state when changing tracks
  useEffect(() => {
    if (!video) return;
    const parsedDur = parseDurationLabel(video.duration);
    latestTimeRef.current = 0;
    latestDurationRef.current = parsedDur;
    setCurrentTime(0);
    setDuration(parsedDur);
    setIsBuffering(false);
    setSeekRipple(null);
    setIsPlaying(true);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsInteractingZoom(false);
    pinchRef.current = null;
    activePointersRef.current.clear();
    dragRef.current = null;
    setSpeed(1);
    setShowQueue(false);
    setShowSpeed(false);
    scheduleHideControls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  // Auto-hide controls after playback/drawer changes
  useEffect(() => {
    if (!video) return;
    scheduleHideControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [video, isPlaying, showQueue, showSliders, showSpeed, scheduleHideControls]);

  // Fullscreen, dark status bar, & screen orientation auto-rotate management
  useEffect(() => {
    if (!video) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const themeMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    const prevColor = themeMeta?.getAttribute('content') ?? '#dcebff';
    if (themeMeta) themeMeta.setAttribute('content', '#000000');

    const updateOrientation = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportSize({ w, h });
      const oriType = screen.orientation?.type;
      const isLandscape = oriType ? oriType.startsWith('landscape') : w > h;
      setScreenOrientationMode(isLandscape ? 'landscape' : 'portrait');
      if (autoRotate) {
        setRotation(0);
        if (isLandscape) {
          setSensorRotation(0);
        }
        setPan({ x: 0, y: 0 });
      }
    };
    const onFsChange = () => {
      const fsDoc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || fsDoc.webkitFullscreenElement));
    };

    updateOrientation();
    const mq = window.matchMedia?.('(orientation: landscape)');
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    screen.orientation?.addEventListener?.('change', updateOrientation);
    mq?.addEventListener?.('change', updateOrientation);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    onFsChange();

    return () => {
      document.body.style.overflow = prevOverflow;
      if (themeMeta) themeMeta.setAttribute('content', prevColor);
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      screen.orientation?.removeEventListener?.('change', updateOrientation);
      mq?.removeEventListener?.('change', updateOrientation);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      if (seekRippleTimerRef.current) window.clearTimeout(seekRippleTimerRef.current);
    };
  }, [video, autoRotate]);

  // Auto-rotate tilt sensor fallback (works even when phone OS rotation lock is ON,
  // and never double-rotates when OS already switched to landscape)
  useEffect(() => {
    if (!video || !autoRotate || screenOrientationMode === 'landscape') {
      setSensorRotation(0);
      return;
    }
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;

    const handleDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      // Ignore near-flat device resting on table/bed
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
  }, [video, autoRotate, screenOrientationMode]);

  // Sync play/pause independently so volume/speed tweaks don't restart playback
  useEffect(() => {
    if (!video) return;
    if (video.sourceType === 'youtube') {
      postYtCommand(isPlaying ? 'playVideo' : 'pauseVideo');
    } else if (nativeVideoRef.current) {
      const el = nativeVideoRef.current;
      if (isPlaying) {
        if (el.paused) el.play().catch(() => setIsPlaying(false));
      } else if (!el.paused) {
        el.pause();
      }
    }
  }, [video, isPlaying, postYtCommand]);

  // Sync volume, mute, and speed independently
  useEffect(() => {
    if (!video) return;
    if (video.sourceType === 'youtube') {
      postYtCommand(isMuted ? 'mute' : 'unMute');
      postYtCommand('setVolume', [Math.round(volume * 100)]);
      postYtCommand('setPlaybackRate', [speed]);
    } else if (nativeVideoRef.current) {
      const el = nativeVideoRef.current;
      el.volume = Math.min(1, volume);
      el.muted = isMuted;
      if (Math.abs(el.playbackRate - speed) > 0.01) el.playbackRate = speed;
    }
  }, [video, volume, isMuted, speed, postYtCommand]);

  // Listen for YouTube iframe state, currentTime, duration & poll gently while playing
  useEffect(() => {
    if (!video || video.sourceType !== 'youtube') return;
    const onMessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
      try {
        const payload = JSON.parse(e.data) as {
          event?: string;
          info?: {
            playerState?: number;
            currentTime?: number;
            duration?: number;
          };
        };
        const info = payload?.info;
        if (!info) return;
        if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
          latestDurationRef.current = info.duration;
          setDuration(info.duration);
        }
        if (
          typeof info.currentTime === 'number' &&
          Number.isFinite(info.currentTime) &&
          Date.now() > seekHoldUntilRef.current &&
          dragRef.current?.axis !== 'horizontal'
        ) {
          latestTimeRef.current = info.currentTime;
          setCurrentTime(info.currentTime);
        }
        if (typeof info.playerState === 'number') {
          if (info.playerState === 3) {
            setIsBuffering(true);
          } else {
            setIsBuffering(false);
          }
          if (info.playerState === 0) {
            if (canNext) {
              onSelectVideo(queue[currentIndex + 1]);
            } else {
              setIsPlaying(false);
            }
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    const pollId = window.setInterval(() => {
      if (isPlaying) {
        postYtCommand('getCurrentTime');
        postYtCommand('getDuration');
      }
    }, 1000);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollId);
    };
  }, [video, isPlaying, canNext, currentIndex, queue, onSelectVideo, postYtCommand]);

  const handleClose = useCallback(() => {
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
  }, [onClose]);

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
        onNotify('Fullscreen is unavailable in this browser frame', 'warning');
      }
    } catch {
      onNotify('Fullscreen is unavailable in this browser frame', 'warning');
    }
  }, [onNotify]);

  const handleToggleAutoRotate = useCallback(async () => {
    const nextAuto = !autoRotate;
    onToggleAutoRotate();
    if (nextAuto) {
      setRotation(0);
      const orientation = screen.orientation as unknown as { unlock?: () => void };
      try {
        orientation?.unlock?.();
      } catch {
        // ignore unsupported unlock
      }
      // On iOS 13+, request motion sensor permission inside user gesture if needed
      const req = (
        DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      ).requestPermission;
      if (typeof req === 'function' && needsMotionPermission) {
        try {
          const res = await req();
          if (res === 'granted') {
            setNeedsMotionPermission(false);
          }
        } catch {
          // ignore declined/blocked
        }
      }
      onNotify('Auto-Rotate ON — phone rotate karne par video & menu ghumega', 'success');
    } else {
      setSensorRotation(0);
      onNotify('Auto-Rotate OFF — manual Rotate button use karein', 'info');
    }
  }, [autoRotate, needsMotionPermission, onToggleAutoRotate, onNotify]);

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

  const visualRotation =
    rotation + (autoRotate && screenOrientationMode === 'portrait' ? sensorRotation : 0);
  const effectiveRotation = ((visualRotation % 360) + 360) % 360;
  const isQuarterTurn = effectiveRotation === 90 || effectiveRotation === 270;
  const stageWidth = isQuarterTurn ? viewportSize.h : viewportSize.w;
  const stageHeight = isQuarterTurn ? viewportSize.w : viewportSize.h;
  const isCompactLandscape = stageHeight < 520;

  const clampPan = useCallback((x: number, y: number, targetZoom: number, width: number, height: number) => {
    if (targetZoom <= 1.01) return { x: 0, y: 0 };
    const maxX = Math.max(0, ((targetZoom - 1) * width) / 2);
    const maxY = Math.max(0, ((targetZoom - 1) * height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }, []);

  // Keep zoomed pan safely inside the visible stage after rotation/resize
  useEffect(() => {
    setPan((prev) => clampPan(prev.x, prev.y, zoom, stageWidth, stageHeight));
  }, [stageWidth, stageHeight, zoom, effectiveRotation, clampPan]);

  const applyZoom = (next: number, showHud = true) => {
    const clamped = Math.round(Math.max(1, Math.min(4, next)) * 100) / 100;
    setZoom(clamped);
    if (clamped <= 1.01) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPan(prev.x, prev.y, clamped, stageWidth, stageHeight));
    }
    if (showHud) {
      setHud({ kind: 'zoom', value: Math.round(clamped * 100) });
      clearHudSoon(750);
    }
  };

  const getPinchDistance = (pointers: Map<number, { x: number; y: number }>) => {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  const toLocalVector = (sx: number, sy: number) => {
    if (effectiveRotation === 90) return { x: sy, y: -sx };
    if (effectiveRotation === 180) return { x: -sx, y: -sy };
    if (effectiveRotation === 270) return { x: -sy, y: sx };
    return { x: sx, y: sy };
  };

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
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
      setHud({ kind: 'volume', value: Math.round(nextVol * 100) });
      clearHudSoon(750);
    }
    scheduleHideControls();
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    // Two-finger pinch-to-zoom takes priority over pan/volume/brightness
    if (activePointersRef.current.size === 2) {
      const dist = getPinchDistance(activePointersRef.current);
      if (dist > 8) {
        dragRef.current = null;
        pinchRef.current = { active: true, initialDist: dist, initialZoom: zoom };
        setIsInteractingZoom(true);
      }
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const localPt = toLocalVector(e.clientX - cx, e.clientY - cy);
    const ratioX = localPt.x / Math.max(1, stageWidth) + 0.5;
    const side: 'left' | 'right' | 'center' =
      ratioX < 0.28 ? 'left' : ratioX > 0.72 ? 'right' : 'center';
    const isEdgeZone = ratioX < 0.24 || ratioX > 0.76;

    dragRef.current = {
      pointerId: e.pointerId,
      side,
      isEdgeZone,
      axis: 'none',
      startX: e.clientX,
      startY: e.clientY,
      startValue: side === 'left' ? brightness : isMuted ? 0 : volume,
      startTime: latestTimeRef.current || currentTime,
      targetTime: latestTimeRef.current || currentTime,
      startPanX: pan.x,
      startPanY: pan.y,
      moved: false,
    };
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Active 2-finger pinch-to-zoom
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
        setHud({ kind: 'zoom', value: Math.round(clamped * 100) });
      }
      return;
    }

    const g = dragRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const delta = toLocalVector(e.clientX - g.startX, e.clientY - g.startY);
    const dy = -delta.y;

    if (g.axis === 'none') {
      if (Math.abs(delta.x) < 12 && Math.abs(dy) < 12) return;
      g.moved = true;
      if (zoom > 1.05 && g.isEdgeZone && Math.abs(dy) >= Math.abs(delta.x)) {
        // Outer left/right strips keep Brightness & Volume working even while zoomed in
        g.axis = 'vertical';
      } else if (zoom > 1.05) {
        g.axis = 'pan';
        setIsInteractingZoom(true);
      } else if (Math.abs(delta.x) > Math.abs(dy) * 1.15) {
        g.axis = 'horizontal';
      } else {
        g.axis = 'vertical';
      }
    }

    if (g.axis === 'pan') {
      setPan(clampPan(g.startPanX + delta.x, g.startPanY + delta.y, zoom, stageWidth, stageHeight));
      return;
    }

    if (g.axis === 'horizontal') {
      const spanSeconds = Math.min(180, Math.max(60, (latestDurationRef.current || duration || 180) * 0.45));
      const deltaSeconds = (delta.x / Math.max(180, stageWidth * 0.7)) * spanSeconds;
      const maxDur = latestDurationRef.current || duration;
      const nextTarget = Math.max(0, maxDur > 0 ? Math.min(maxDur, g.startTime + deltaSeconds) : g.startTime + deltaSeconds);
      g.targetTime = nextTarget;
      setHud({
        kind: 'seek',
        targetTime: nextTarget,
        deltaSeconds: Math.round(nextTarget - g.startTime),
      });
      return;
    }

    const range = Math.min(260, Math.max(140, stageHeight * 0.55));
    const step = dy / range;
    if (g.side === 'left') {
      const nextB = Math.max(0.3, Math.min(1.5, g.startValue + step));
      setBrightness(+nextB.toFixed(2));
      setHud({ kind: 'brightness', value: Math.round(nextB * 100) });
    } else {
      const nextV = Math.max(0, Math.min(1, g.startValue + step));
      setVolume(+nextV.toFixed(2));
      setIsMuted(nextV === 0);
      setHud({ kind: 'volume', value: Math.round(nextV * 100) });
    }
  };

  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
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
        clearHudSoon(700);
      }
      return;
    }

    const g = dragRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (!g.moved) {
      const now = Date.now();
      const prev = lastTapRef.current;
      if (now - prev.time < 280 && prev.side === g.side) {
        lastTapRef.current = { time: 0, side: 'center' };
        if (g.side === 'left') {
          seekBy(-10);
        } else if (g.side === 'right') {
          seekBy(10);
        } else {
          applyZoom(zoom > 1.05 ? 1 : 2, true);
        }
      } else {
        lastTapRef.current = { time: now, side: g.side };
        scheduleHideControls();
      }
    } else if (g.axis === 'horizontal') {
      seekTo(g.targetTime);
      clearHudSoon(650);
    } else if (g.axis === 'pan') {
      setIsInteractingZoom(false);
    } else {
      clearHudSoon(700);
    }
  };

  if (!video) return null;

  const ytSrc =
    video.sourceType === 'youtube'
      ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
          video.videoId
        )}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&iv_load_policy=3`
      : '';

  return (
    <div
      className="fixed inset-0 w-screen h-dvh z-[75] bg-black select-none overflow-hidden animate-view-enter"
      onMouseMove={scheduleHideControls}
    >
      {/* Unified Rotated Stage */}
      <div
        className="flex flex-col overflow-hidden bg-black"
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: `${stageWidth}px`,
          height: `${stageHeight}px`,
          transform: `translate(-50%, -50%) rotate(${visualRotation}deg)`,
          transformOrigin: 'center center',
          transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Video Viewport (isolated so zoom never overlaps or breaks controls) */}
        <div
          className="relative flex-1 min-h-0 min-w-0 overflow-hidden isolate z-0 flex items-center justify-center bg-black"
          style={{ contain: 'layout paint' }}
          onWheel={handleViewportWheel}
        >
          <div
            className="w-full h-full flex items-center justify-center"
            style={{
              transform:
                zoom > 1.005 || Math.abs(pan.x) > 0.5 || Math.abs(pan.y) > 0.5
                  ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
                  : undefined,
              filter: Math.abs(brightness - 1) > 0.01 ? `brightness(${brightness})` : undefined,
              willChange: isInteractingZoom || zoom > 1.005 ? 'transform' : 'auto',
              transition: isInteractingZoom || zoom <= 1.005 ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {video.sourceType === 'youtube' ? (
              <iframe
                ref={iframeRef}
                key={video.id}
                src={ytSrc}
                title={video.title}
                loading="eager"
                className="w-full h-full border-0 bg-black"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                onLoad={() => {
                  const win = iframeRef.current?.contentWindow;
                  if (win) {
                    try {
                      win.postMessage(
                        JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                        '*'
                      );
                    } catch {
                      // ignore
                    }
                  }
                  postYtCommand('addEventListener', ['onStateChange']);
                  postYtCommand('setVolume', [Math.round(volume * 100)]);
                  postYtCommand(isMuted ? 'mute' : 'unMute');
                  postYtCommand('getDuration');
                  postYtCommand('getCurrentTime');
                }}
              />
            ) : (
              <video
                ref={nativeVideoRef}
                key={video.id}
                src={video.previewUrl}
                playsInline
                autoPlay
                preload="auto"
                className="w-full h-full object-contain bg-black"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    latestDurationRef.current = d;
                    setDuration(d);
                  }
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  if (Number.isFinite(t) && dragRef.current?.axis !== 'horizontal') {
                    latestTimeRef.current = t;
                    setCurrentTime(t);
                  }
                }}
                onWaiting={() => setIsBuffering(true)}
                onStalled={(e) => {
                  const el = e.currentTarget;
                  setIsBuffering(true);
                  if (isPlaying && el.paused) el.play().catch(() => {});
                }}
                onPlaying={() => setIsBuffering(false)}
                onCanPlay={() => setIsBuffering(false)}
                onSeeked={() => setIsBuffering(false)}
                onEnded={() => {
                  setIsBuffering(false);
                  if (canNext) onSelectVideo(queue[currentIndex + 1]);
                  else setIsPlaying(false);
                }}
              />
            )}
          </div>

          {/* Touch Gesture Overlay (always active on native video; toggled ON for YouTube pinch/pan/swipe) */}
          {(gestureLayerEnabled || video.sourceType !== 'youtube') && (
            <div
              className="absolute inset-0 z-10 touch-none bg-transparent"
              onPointerDown={handleOverlayPointerDown}
              onPointerMove={handleOverlayPointerMove}
              onPointerUp={handleOverlayPointerUp}
              onPointerCancel={handleOverlayPointerUp}
            />
          )}

          {/* Live HUD (Brightness / Volume / Zoom) */}
          {hud && hud.kind === 'brightness' && (
            <div className="absolute top-1/2 left-6 -translate-y-1/2 z-20 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-3.5 py-3 flex flex-col items-center gap-2 text-white shadow-xl">
              <Sun className="w-5 h-5 text-amber-300" />
              <div className={`w-2 rounded-full bg-white/20 overflow-hidden flex flex-col justify-end ${isCompactLandscape ? 'h-16' : 'h-24'}`}>
                <div
                  className="w-full rounded-full"
                  style={{
                    height: `${Math.min(100, Math.max(0, (hud.value / 150) * 100))}%`,
                    background: 'linear-gradient(180deg, #fde047, #f59e0b)',
                  }}
                />
              </div>
              <span className="font-mono-tabular text-xs font-semibold">{hud.value}%</span>
            </div>
          )}

          {hud && hud.kind === 'volume' && (
            <div className="absolute top-1/2 right-6 -translate-y-1/2 z-20 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-3.5 py-3 flex flex-col items-center gap-2 text-white shadow-xl">
              {hud.value === 0 ? (
                <VolumeX className="w-5 h-5 text-rose-400" />
              ) : (
                <Volume2 className="w-5 h-5 text-sky-400" />
              )}
              <div className={`w-2 rounded-full bg-white/20 overflow-hidden flex flex-col justify-end ${isCompactLandscape ? 'h-16' : 'h-24'}`}>
                <div
                  className="w-full rounded-full"
                  style={{
                    height: `${Math.min(100, Math.max(0, hud.value))}%`,
                    background: 'linear-gradient(180deg, var(--app-btn-start), var(--app-accent))',
                  }}
                />
              </div>
              <span className="font-mono-tabular text-xs font-semibold">{hud.value}%</span>
            </div>
          )}

          {hud && hud.kind === 'zoom' && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-5 py-3.5 flex flex-col items-center gap-1.5 text-white shadow-xl">
              <div className="flex items-center gap-2">
                {hud.value > 100 ? (
                  <ZoomIn className="w-5 h-5 text-sky-400" />
                ) : (
                  <ZoomOut className="w-5 h-5 text-sky-400" />
                )}
                <span className="font-mono-tabular text-base font-bold">{hud.value}%</span>
              </div>
              <span className="text-[10px] text-white/75">
                {hud.value > 100 ? 'Drag to pan · Pinch to resize' : 'Original size'}
              </span>
            </div>
          )}

          {hud && hud.kind === 'seek' && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none rounded-2xl bg-black/90 border border-white/20 px-5 py-3 flex flex-col items-center gap-1 text-white shadow-xl">
              <span className="font-display font-bold text-base text-sky-300">
                {hud.deltaSeconds >= 0 ? `+${hud.deltaSeconds}s` : `${hud.deltaSeconds}s`}
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-white">
                {formatDuration(hud.targetTime)}
                {duration > 0 ? ` / ${formatDuration(duration)}` : ''}
              </span>
              {duration > 0 && (
                <span className="font-mono-tabular text-[10px] text-white/70">
                  -{formatDuration(Math.max(0, duration - hud.targetTime))} left
                </span>
              )}
            </div>
          )}

          {seekRipple && (
            <div
              key={seekRipple.key}
              className={`absolute top-1/2 -translate-y-1/2 z-20 pointer-events-none rounded-full bg-black/75 border border-white/25 px-4 py-2.5 text-white flex items-center gap-1.5 shadow-lg ${
                seekRipple.side === 'left' ? 'left-8 sm:left-16' : 'right-8 sm:right-16'
              }`}
            >
              {seekRipple.side === 'left' ? (
                <RotateCcw className="w-4 h-4 text-sky-300" />
              ) : (
                <RotateCw className="w-4 h-4 text-sky-300" />
              )}
              <span className="font-mono-tabular text-xs font-bold">{seekRipple.label}</span>
            </div>
          )}

          {isBuffering && isPlaying && (
            <div className="pointer-events-none absolute inset-0 z-15 flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-black/75 border border-white/20 flex items-center justify-center shadow-lg">
                <Loader2 className="w-6 h-6 text-white animate-spin" />
              </div>
            </div>
          )}

          {/* Small unobtrusive tap target to wake hidden menus even when iframe has focus */}
          {!controlsVisible && (
            <button
              type="button"
              onClick={scheduleHideControls}
              aria-label="Show player controls"
              className="absolute top-3 left-3 z-20 w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 text-white/85 flex items-center justify-center cursor-pointer transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Top Overlay Bar */}
        <div
          onPointerDown={scheduleHideControls}
          className={`absolute top-0 left-0 right-0 z-20 px-4 sm:px-6 ${
            isCompactLandscape
              ? 'pt-[max(0.6rem,env(safe-area-inset-top))] pb-5'
              : 'pt-[max(1rem,env(safe-area-inset-top))] pb-8'
          } bg-gradient-to-b from-black/90 via-black/48 to-transparent flex items-center justify-between gap-3 transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close online player"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-black/65 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-white truncate">
                {video.title}
              </h2>
              <p className="text-[11px] text-white/75 truncate">
                {video.channel} {video.views ? `· ${video.views}` : ''} {video.duration ? `· ${video.duration}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(video)}
              aria-label="Download / save song to personal file"
              title="Download / Save"
              className="w-9 h-9 rounded-xl bg-white/12 hover:bg-white/22 border border-white/15 flex items-center justify-center cursor-pointer text-white"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleFavourite(video)}
              aria-label="Save favourite song"
              className="w-9 h-9 rounded-xl bg-white/12 hover:bg-white/22 border border-white/15 flex items-center justify-center cursor-pointer"
            >
              <Heart
                className="w-4 h-4"
                style={{
                  color: isFavourite ? '#fb7185' : '#ffffff',
                  fill: isFavourite ? '#fb7185' : 'none',
                }}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                setGestureLayerEnabled((v) => !v);
                onNotify(
                  !gestureLayerEnabled
                    ? 'Pinch & Swipe ON — Double-tap ±10s · Swipe left/right to seek · Left: Brightness · Right: Volume'
                    : 'Direct video touch active',
                  'info'
                );
              }}
              aria-label="Toggle pinch zoom and swipe gestures"
              title="Pinch zoom, pan, brightness & volume touch layer"
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                gestureLayerEnabled
                  ? 'btn-3d-primary'
                  : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Pinch/Swipe</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowQueue((q) => !q);
                setShowSliders(false);
                setShowSpeed(false);
              }}
              aria-label="Up next songs"
              className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                showQueue
                  ? 'btn-3d-primary'
                  : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
              }`}
            >
              <ListVideo className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bottom Controls Bar */}
        <div
          onPointerDown={scheduleHideControls}
          className={`absolute bottom-0 left-0 right-0 z-20 px-3 sm:px-5 ${
            isCompactLandscape
              ? 'pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-6'
              : 'pb-[max(1rem,env(safe-area-inset-bottom))] pt-10'
          } bg-gradient-to-t from-black/92 via-black/62 to-transparent transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Online Seek / Progress Bar (shows played, remaining, and total duration on touch) */}
          <div className={`flex items-center gap-2.5 ${isCompactLandscape ? 'mb-2' : 'mb-2.5'}`}>
            <span className="font-mono-tabular text-[11px] sm:text-xs text-white/95 whitespace-nowrap shrink-0 min-w-[2.9rem] text-right">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              step={1}
              value={Math.min(currentTime, Math.max(1, duration))}
              onChange={(e) => seekTo(Number(e.target.value))}
              onPointerDown={(e) => {
                if (effectiveRotation === 0) return;
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio =
                  effectiveRotation === 90
                    ? (e.clientY - rect.top) / Math.max(1, rect.height)
                    : effectiveRotation === 270
                    ? (rect.bottom - e.clientY) / Math.max(1, rect.height)
                    : (rect.right - e.clientX) / Math.max(1, rect.width);
                const clamped = Math.max(0, Math.min(1, ratio));
                seekTo(clamped * Math.max(1, latestDurationRef.current || duration));
              }}
              onPointerMove={(e) => {
                if (effectiveRotation === 0 || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio =
                  effectiveRotation === 90
                    ? (e.clientY - rect.top) / Math.max(1, rect.height)
                    : effectiveRotation === 270
                    ? (rect.bottom - e.clientY) / Math.max(1, rect.height)
                    : (rect.right - e.clientX) / Math.max(1, rect.width);
                const clamped = Math.max(0, Math.min(1, ratio));
                seekTo(clamped * Math.max(1, latestDurationRef.current || duration));
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              aria-label="Seek online video"
              className="siddhi-slider flex-1 touch-none"
              style={{
                background: `linear-gradient(90deg, var(--app-btn-start) ${
                  duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
                }%, rgba(255,255,255,0.24) ${
                  duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
                }%)`,
              }}
            />
            <span className="font-mono-tabular text-[11px] sm:text-xs text-white/95 whitespace-nowrap shrink-0">
              {duration > 0 ? `-${formatDuration(Math.max(0, duration - currentTime))}` : '--:--'}
              {duration > 0 && (
                <span className="text-white/55 ml-1">/ {formatDuration(duration)}</span>
              )}
            </span>
          </div>

          <div
            className={`flex items-center justify-between gap-2 ${
              isCompactLandscape
                ? 'flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                : 'flex-wrap'
            }`}
          >
            {/* Playback Transport + -10s / +10s Forward/Backward */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                disabled={!canPrev}
                onClick={() => canPrev && onSelectVideo(queue[currentIndex - 1])}
                aria-label="Previous song"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full btn-3d-secondary flex items-center justify-center disabled:opacity-35 cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="Back 10 seconds"
                title="Back 10s"
                className="h-8 sm:h-9 px-2 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 text-white flex items-center gap-0.5 text-[10px] font-mono-tabular font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>10</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full btn-3d-primary flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="Forward 10 seconds"
                title="Forward 10s"
                className="h-8 sm:h-9 px-2 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 text-white flex items-center gap-0.5 text-[10px] font-mono-tabular font-semibold cursor-pointer"
              >
                <span>10</span>
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canNext}
                onClick={() => canNext && onSelectVideo(queue[currentIndex + 1])}
                aria-label="Next song"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full btn-3d-secondary flex items-center justify-center disabled:opacity-35 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>

            {/* Right Controls: Brightness/Volume + Speed + Auto-Rotate + Rotate + Fullscreen */}
            <div className="flex items-center gap-1.5 flex-nowrap">
              <button
                type="button"
                onClick={() => {
                  setShowSliders((s) => !s);
                  setShowSpeed(false);
                  setShowQueue(false);
                }}
                aria-label="Volume and Brightness"
                title="Volume & Brightness controls"
                className={`h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  showSliders
                    ? 'btn-3d-primary'
                    : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-amber-300" />
                <Volume2 className="w-3.5 h-3.5 text-sky-300" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSpeed((s) => !s);
                  setShowSliders(false);
                  setShowQueue(false);
                }}
                aria-label="Playback speed"
                className={`h-8 px-2 rounded-xl border text-[11px] font-mono-tabular font-semibold flex items-center gap-1 cursor-pointer ${
                  showSpeed
                    ? 'btn-3d-primary'
                    : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" />
                {speed}x
              </button>

              <button
                type="button"
                onClick={handleToggleAutoRotate}
                aria-label={autoRotate ? 'Disable auto rotate' : 'Enable auto rotate'}
                title={`Auto-Rotate ${autoRotate ? 'ON' : 'OFF'}`}
                className={`h-8 px-2 rounded-xl border text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                  autoRotate
                    ? 'btn-3d-primary'
                    : 'bg-white/12 hover:bg-white/22 border-white/15 text-white/85'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Auto</span>
              </button>

              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                aria-label="Rotate screen"
                title="Rotate video & menu"
                className="w-8 h-8 rounded-xl bg-white/12 hover:bg-white/22 border border-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Toggle fullscreen"
                className="w-8 h-8 rounded-xl btn-3d-secondary flex items-center justify-center cursor-pointer shrink-0"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Volume & Brightness Floating Panel */}
        {showSliders && (
          <div
            onPointerDown={scheduleHideControls}
            className="absolute right-3 sm:right-6 bottom-20 z-30 w-68 max-h-[calc(100%-5.5rem)] overflow-y-auto rounded-2xl p-4 border border-white/20 shadow-xl text-white space-y-3"
            style={{ backgroundColor: 'rgba(8, 16, 38, 0.96)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Volume &amp; Brightness</span>
              <button
                type="button"
                onClick={() => setShowSliders(false)}
                className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px] text-white/80 mb-1">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-sky-400" /> Volume
                </span>
                <span className="font-mono-tabular">{isMuted ? 0 : Math.round(volume * 100)}%</span>
              </div>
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
                className="siddhi-slider w-full"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px] text-white/80 mb-1">
                <span className="flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-amber-300" /> Brightness
                </span>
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
            <p className="text-[10.5px] text-white/65 leading-snug bg-white/5 rounded-xl px-2.5 py-2 border border-white/10">
              2-finger pinch se zoom · scroll / right swipe up-down se volume · left swipe se brightness.
            </p>
            <div className="space-y-1.5 pt-0.5">
              <button
                type="button"
                onClick={handleToggleAutoRotate}
                className={`w-full py-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  autoRotate ? 'btn-3d-primary' : 'bg-white/10 hover:bg-white/20 text-white/90'
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                Auto-Rotate: {autoRotate ? 'ON' : 'OFF'}
              </button>
              {needsMotionPermission && autoRotate && (
                <button
                  type="button"
                  onClick={requestMotionPermission}
                  className="w-full py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-200 text-[11px] font-semibold cursor-pointer"
                >
                  Enable Phone Tilt Sensor
                </button>
              )}
            </div>
          </div>
        )}

        {/* Speed Selector Panel */}
        {showSpeed && (
          <div
            onPointerDown={scheduleHideControls}
            className="absolute right-3 sm:right-6 bottom-20 z-30 w-56 rounded-2xl p-3.5 border border-white/20 shadow-xl text-white"
            style={{ backgroundColor: 'rgba(8, 16, 38, 0.96)' }}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold">Playback Speed</span>
              <button
                type="button"
                onClick={() => setShowSpeed(false)}
                className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`py-1.5 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer ${
                    speed === sp ? 'btn-3d-primary' : 'bg-white/10 hover:bg-white/20 text-white/85'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Up Next Queue Drawer */}
        {showQueue && (
          <div
            onPointerDown={scheduleHideControls}
            className={`absolute right-3 sm:right-6 z-30 rounded-3xl border border-white/20 shadow-xl overflow-y-auto text-white ${
              isCompactLandscape
                ? 'bottom-16 w-[min(22rem,calc(100%-2rem))] max-h-[calc(100%-5rem)] p-3.5'
                : 'bottom-20 w-[calc(100%-1.5rem)] max-w-sm max-h-[60vh] p-4'
            }`}
            style={{ backgroundColor: 'rgba(8, 16, 38, 0.96)' }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-sm">Up Next ({queue.length})</h3>
              <button
                type="button"
                onClick={() => setShowQueue(false)}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {queue.slice(0, 60).map((item) => {
                const active = item.id === video.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectVideo(item)}
                    className={`w-full flex items-center gap-2.5 p-2 rounded-xl text-left cursor-pointer ${
                      active ? 'bg-sky-500/25 border border-sky-400/50' : 'hover:bg-white/10'
                    }`}
                  >
                    <img
                      src={item.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      className="w-16 h-10 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold line-clamp-1">{item.title}</p>
                      <p className="text-[10px] text-white/60 truncate">
                        {item.channel} · {item.duration}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
