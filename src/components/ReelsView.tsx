import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flag,
  Heart,
  Image as ImageIcon,
  Maximize,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  PracticeMilestone,
  ProcedureVideo,
  ReelPost,
  ReelSignals,
  ReelsFeedTab,
} from '../types';
import { formatCount, getProcedureGradient } from '../utils/format';
import { sanitizeReelRoleLabel } from '../utils/clinicalTitle';
import { getReelFilterClass } from '../utils/reelMedia';
import { UserAvatar } from './UserAvatar';

interface ReelsViewProps {
  posts: ReelPost[];
  reasonsByPostId: Record<number, string>;
  signals: ReelSignals;
  milestones: PracticeMilestone[];
  shareEnabled: boolean;
  feedTab: ReelsFeedTab;
  onChangeFeedTab: (tab: ReelsFeedTab) => void;
  videos: ProcedureVideo[];
  likedIds: Set<string>;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  currentUserId?: string;
  canModerate?: boolean;
  onEditPost?: (post: ReelPost) => void;
  onDeletePost?: (post: ReelPost) => void;
  onToggleLike: (postId: number) => void;
  onEnsureLike: (postId: number) => void;
  onOpenComments: (postId: number) => void;
  onOpenShare: (postId: number) => void;
  onOpenReport: (postId: number) => void;
  onNotInterested: (post: ReelPost) => void;
  onOpenProfile: (author: string, authorId?: string) => void;
  onOpenNewPost: () => void;
  onTryProcedure: (videoId: number, fromPostId: number) => void;
  isScreenActive?: boolean;
  onRecordView: (postId: number) => void;
  onRecordDwell: (post: ReelPost, dwellMs: number) => void;
  onResetPreferences: () => void;
  focusedReelRequest?: { postId: number; token: number } | null;
  onFocusedReelHandled?: () => void;
}

export const ReelsView: React.FC<ReelsViewProps> = ({
  posts,
  reasonsByPostId,
  signals,
  milestones,
  shareEnabled,
  feedTab,
  onChangeFeedTab,
  videos,
  likedIds,
  loading = false,
  error = null,
  onRetry,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  currentUserId,
  canModerate = false,
  onEditPost,
  onDeletePost,
  onToggleLike,
  onEnsureLike,
  onOpenComments,
  onOpenShare,
  onOpenReport,
  onNotInterested,
  onOpenProfile,
  onOpenNewPost,
  onTryProcedure,
  isScreenActive = true,
  onRecordView,
  onRecordDwell,
  onResetPreferences,
  focusedReelRequest = null,
  onFocusedReelHandled,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map());
  const stageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const programmaticPauseIdsRef = useRef<Set<number>>(new Set());
  const userPausedPostIdsRef = useRef<Set<number>>(new Set());
  const prevActivePostIdRef = useRef<number | null>(null);
  const activeEntryRef = useRef<{ post: ReelPost; startedAt: number } | null>(
    null,
  );
  const viewedInSessionRef = useRef<Set<number>>(new Set());
  const shownMilestonesRef = useRef<Set<number>>(new Set());

  const [activePostId, setActivePostId] = useState<number | null>(
    () => posts[0]?.id ?? null,
  );
  const [isContainerVisible, setIsContainerVisible] = useState(true);
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  );
  const [isMuted, setIsMuted] = useState(true);
  const [mediaFit, setMediaFit] = useState<'contain' | 'cover'>('contain');
  const [expandedCaptionIds, setExpandedCaptionIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [autoplayBlockedId, setAutoplayBlockedId] = useState<number | null>(
    null,
  );

  const [floatingMilestone, setFloatingMilestone] = useState<{
    postId: number;
    milestone: PracticeMilestone;
    key: number;
  } | null>(null);

  const [floatingReason, setFloatingReason] = useState<{
    postId: number;
    label: string;
    key: number;
  } | null>(null);

  const [heartBurst, setHeartBurst] = useState<{
    postId: number;
    x: number;
    y: number;
    key: number;
  } | null>(null);
  const [failedMediaIds, setFailedMediaIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const postsRef = useRef(posts);
  postsRef.current = posts;
  const milestonesRef = useRef(milestones);
  milestonesRef.current = milestones;
  const shareEnabledRef = useRef(shareEnabled);
  shareEnabledRef.current = shareEnabled;
  const onRecordViewRef = useRef(onRecordView);
  onRecordViewRef.current = onRecordView;
  const onRecordDwellRef = useRef(onRecordDwell);
  onRecordDwellRef.current = onRecordDwell;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  const effectiveActivePostId =
    activePostId !== null && posts.some((p) => p.id === activePostId)
      ? activePostId
      : posts[0]?.id ?? null;

  const activeIdx = posts.findIndex((p) => p.id === effectiveActivePostId);

  const shouldPlay = Boolean(
    isScreenActive &&
      isContainerVisible &&
      isPageVisible &&
      effectiveActivePostId !== null,
  );
  const shouldPlayRef = useRef(shouldPlay);
  shouldPlayRef.current = shouldPlay;
  const effectiveActivePostIdRef = useRef(effectiveActivePostId);
  effectiveActivePostIdRef.current = effectiveActivePostId;

  const scrollToReelByIndex = useCallback((targetIndex: number) => {
    const list = postsRef.current;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    const targetPost = list[targetIndex];
    const targetEl = scrollRef.current?.querySelector(
      `[data-post-id="${targetPost.id}"]`,
    );
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    if (!focusedReelRequest) return;
    const targetId = focusedReelRequest.postId;
    if (!posts.some((p) => p.id === targetId)) return;

    userPausedPostIdsRef.current.delete(targetId);
    setActivePostId(targetId);

    const frame = window.requestAnimationFrame(() => {
      const targetEl = scrollRef.current?.querySelector(
        `[data-post-id="${targetId}"]`,
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
      onFocusedReelHandled?.();
    });

    return () => window.cancelAnimationFrame(frame);
  }, [focusedReelRequest, posts, onFocusedReelHandled]);

  // Desktop keyboard navigation (ArrowUp / ArrowDown)
  useEffect(() => {
    if (!isScreenActive || posts.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowDown') {
        const currIdx = postsRef.current.findIndex(
          (p) => p.id === effectiveActivePostIdRef.current,
        );
        if (currIdx >= 0 && currIdx < postsRef.current.length - 1) {
          e.preventDefault();
          scrollToReelByIndex(currIdx + 1);
        }
      } else if (e.key === 'ArrowUp') {
        const currIdx = postsRef.current.findIndex(
          (p) => p.id === effectiveActivePostIdRef.current,
        );
        if (currIdx > 0) {
          e.preventDefault();
          scrollToReelByIndex(currIdx - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isScreenActive, posts.length, scrollToReelByIndex]);

  const attemptPlay = useCallback((postId: number, el: HTMLVideoElement) => {
    if (
      !shouldPlayRef.current ||
      effectiveActivePostIdRef.current !== postId ||
      userPausedPostIdsRef.current.has(postId)
    ) {
      return;
    }

    el.muted = isMutedRef.current;
    el.defaultMuted = isMutedRef.current;

    try {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            setAutoplayBlockedId((prev) => (prev === postId ? null : prev));
          })
          .catch((err: unknown) => {
            const errName =
              typeof err === 'object' &&
              err !== null &&
              'name' in err &&
              typeof (err as { name?: unknown }).name === 'string'
                ? (err as { name: string }).name
                : '';

            if (errName === 'AbortError') {
              return;
            }

            if (errName === 'NotAllowedError' && !el.muted) {
              el.muted = true;
              el.defaultMuted = true;
              isMutedRef.current = true;
              setIsMuted(true);
              el.play()
                .then(() => {
                  setAutoplayBlockedId((prev) =>
                    prev === postId ? null : prev,
                  );
                })
                .catch(() => {
                  setAutoplayBlockedId(postId);
                });
              return;
            }

            if (errName === 'NotAllowedError') {
              setAutoplayBlockedId(postId);
            }
          });
      }
    } catch {
      setAutoplayBlockedId(postId);
    }
  }, []);

  // Auto-dismiss ephemeral practice score pop-up without blocking playback
  useEffect(() => {
    if (!floatingMilestone) return;
    const t = window.setTimeout(() => {
      setFloatingMilestone(null);
    }, 2600);
    return () => window.clearTimeout(t);
  }, [floatingMilestone]);

  // Flash recommendation context briefly on reel change, then dismiss
  useEffect(() => {
    if (!isScreenActive || effectiveActivePostId === null) {
      setFloatingReason(null);
      return;
    }
    const label = reasonsByPostId[effectiveActivePostId];
    if (!label) {
      setFloatingReason(null);
      return;
    }
    setFloatingReason({
      postId: effectiveActivePostId,
      label,
      key: Date.now(),
    });
    const t = window.setTimeout(() => {
      setFloatingReason(null);
    }, 2600);
    return () => window.clearTimeout(t);
  }, [effectiveActivePostId, isScreenActive, feedTab, reasonsByPostId]);

  // Auto-dismiss double-tap heart animation
  useEffect(() => {
    if (!heartBurst) return;
    const t = window.setTimeout(() => {
      setHeartBurst(null);
    }, 850);
    return () => window.clearTimeout(t);
  }, [heartBurst]);

  // Pause immediately when page/app goes to background
  useEffect(() => {
    const syncVisibility = () => {
      setIsPageVisible(!document.hidden);
    };
    const handlePageHide = () => {
      setIsPageVisible(false);
    };
    const handlePageShow = () => {
      setIsPageVisible(!document.hidden);
    };

    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  // Pause if user scrolls the Reels player out of the browser viewport
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') {
      setIsContainerVisible(true);
      return;
    }

    const viewportObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsContainerVisible(
          entry.isIntersecting && entry.intersectionRatio >= 0.2,
        );
      },
      { threshold: [0, 0.2, 0.5] },
    );

    viewportObserver.observe(root);
    return () => viewportObserver.disconnect();
  }, [posts.length, feedTab]);

  // Reset scroll & active selection cleanly when switching between For You / Friends
  useEffect(() => {
    ratiosRef.current.clear();
    userPausedPostIdsRef.current.clear();
    setAutoplayBlockedId(null);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    setActivePostId(postsRef.current[0]?.id ?? null);
  }, [feedTab]);

  // Pause all video elements on unmount
  useEffect(() => {
    const map = videoRefs.current;
    return () => {
      map.forEach((el) => {
        try {
          el.pause();
        } catch {
          // ignore
        }
      });
      map.clear();
    };
  }, []);

  // Track which Reel card is active inside the snap-scroll viewport
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;

    ratiosRef.current.clear();

    const flushActive = () => {
      const current = activeEntryRef.current;
      if (!current) return;
      const elapsed = Date.now() - current.startedAt;
      if (elapsed >= 350) {
        onRecordDwellRef.current(current.post, elapsed);
      }
      activeEntryRef.current = null;
    };

    const maybeShowMilestoneForPost = (post: ReelPost) => {
      if (!shareEnabledRef.current) return;
      const pool = milestonesRef.current;
      if (pool.length === 0) return;

      const match =
        pool.find(
          (m) =>
            !shownMilestonesRef.current.has(m.id) &&
            ((post.vid && m.vid === post.vid) ||
              (post.category && m.category === post.category)),
        ) || pool.find((m) => !shownMilestonesRef.current.has(m.id));

      if (match) {
        shownMilestonesRef.current.add(match.id);
        setFloatingMilestone({
          postId: post.id,
          milestone: match,
          key: Date.now(),
        });
      }
    };

    const activatePost = (postId: number) => {
      const post = postsRef.current.find((p) => p.id === postId);
      if (!post) return;

      setActivePostId((prev) => (prev === post.id ? prev : post.id));

      if (activeEntryRef.current?.post.id !== post.id) {
        flushActive();
        activeEntryRef.current = { post, startedAt: Date.now() };
        if (!viewedInSessionRef.current.has(post.id)) {
          viewedInSessionRef.current.add(post.id);
          onRecordViewRef.current(post.id);
        }
        maybeShowMilestoneForPost(post);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const postId = Number((entry.target as HTMLElement).dataset.postId);
          if (!Number.isFinite(postId)) continue;
          ratiosRef.current.set(
            postId,
            entry.isIntersecting ? entry.intersectionRatio : 0,
          );
        }

        let bestId: number | null = null;
        let bestRatio = 0.54;
        ratiosRef.current.forEach((ratio, id) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestId = id;
          }
        });

        if (bestId !== null) {
          activatePost(bestId);
        }
      },
      { root, threshold: [0.25, 0.55, 0.75] },
    );

    const cards = root.querySelectorAll('[data-post-id]');
    cards.forEach((el) => observer.observe(el));

    // Scroll fallback for snap-scroll settling
    let rafId: number | null = null;
    const handleScrollSync = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const rootRect = root.getBoundingClientRect();
        if (rootRect.height <= 0) return;
        const centerY = rootRect.top + rootRect.height / 2;
        let closestId: number | null = null;
        let closestDist = Infinity;

        root.querySelectorAll('[data-post-id]').forEach((node) => {
          const el = node as HTMLElement;
          const rect = el.getBoundingClientRect();
          const cardCenter = rect.top + rect.height / 2;
          const dist = Math.abs(cardCenter - centerY);
          const id = Number(el.dataset.postId);
          if (Number.isFinite(id) && dist < closestDist) {
            closestDist = dist;
            closestId = id;
          }
        });

        if (closestId !== null && closestDist < rootRect.height * 0.45) {
          activatePost(closestId);
        }
      });
    };

    root.addEventListener('scroll', handleScrollSync, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      root.removeEventListener('scroll', handleScrollSync);
      flushActive();
      observer.disconnect();
    };
  }, [posts, feedTab]);

  // Enforce single active video playback & immediate pause of inactive/off-screen videos
  useEffect(() => {
    if (prevActivePostIdRef.current !== effectiveActivePostId) {
      if (prevActivePostIdRef.current !== null) {
        userPausedPostIdsRef.current.delete(prevActivePostIdRef.current);
      }
      setAutoplayBlockedId(null);
      prevActivePostIdRef.current = effectiveActivePostId;
    }

    videoRefs.current.forEach((el, postId) => {
      if (!shouldPlay || postId !== effectiveActivePostId) {
        if (!el.paused) {
          programmaticPauseIdsRef.current.add(postId);
          try {
            el.pause();
          } catch {
            // ignore
          }
        }
        return;
      }

      el.muted = isMuted;
      el.defaultMuted = isMuted;
      if (!userPausedPostIdsRef.current.has(postId) && el.paused) {
        attemptPlay(postId, el);
      }
    });
  }, [effectiveActivePostId, shouldPlay, isMuted, posts, attemptPlay]);

  const toggleMute = (e: React.MouseEvent, postId: number) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    const activeEl = videoRefs.current.get(postId);
    if (activeEl) {
      activeEl.muted = nextMuted;
      activeEl.defaultMuted = nextMuted;
      if (!nextMuted && activeEl.volume === 0) {
        activeEl.volume = 1;
      }
      if (activeEl.paused && shouldPlay && effectiveActivePostId === postId) {
        userPausedPostIdsRef.current.delete(postId);
        attemptPlay(postId, activeEl);
      }
    }
  };

  const handleOpenFullscreen = (e: React.MouseEvent, postId: number) => {
    e.stopPropagation();
    const videoEl = videoRefs.current.get(postId) as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | undefined;
    const stageEl = stageRefs.current.get(postId);

    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.();
        return;
      }
      if (videoEl && typeof videoEl.requestFullscreen === 'function') {
        void videoEl.requestFullscreen();
      } else if (
        videoEl &&
        typeof videoEl.webkitEnterFullscreen === 'function'
      ) {
        videoEl.webkitEnterFullscreen();
      } else if (stageEl && typeof stageEl.requestFullscreen === 'function') {
        void stageEl.requestFullscreen();
      }
    } catch {
      // ignore unsupported fullscreen requests
    }
  };

  const handleDoubleTapLike = (
    e: React.MouseEvent<HTMLElement>,
    postId: number,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setHeartBurst({ postId, x, y, key: Date.now() });
    onEnsureLike(postId);
  };

  const toggleExpandedCaption = (postId: number) => {
    setExpandedCaptionIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) {
        next.delete(postId);
      } else {
        next.add(postId);
      }
      return next;
    });
  };

  const hasCustomHidden =
    signals.notInterestedPostIds.length > 0 ||
    Object.keys(signals.notInterestedGenres).length > 0;

  return (
    <div className="w-full mx-auto max-w-[540px] lg:max-w-[1280px]">
      {/* Compact top toolbar so the Reels stage fills maximum screen height */}
      <div className="flex items-center justify-between gap-2.5 mb-2.5 flex-wrap">
        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label="Reels feed mode"
            className="grid grid-cols-2 bg-white/90 backdrop-blur-md border border-white/60 rounded-xl p-1 gap-1 shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'for_you'}
              onClick={() => onChangeFeedTab('for_you')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold min-h-[34px] transition-colors ${
                feedTab === 'for_you'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              For You
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'friends'}
              onClick={() => onChangeFeedTab('friends')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold min-h-[34px] transition-colors ${
                feedTab === 'friends'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Friends
            </button>
          </div>
          {posts.length > 0 && (
            <span className="hidden md:inline-block text-xs font-semibold text-white/90 auth-text-legible">
              {feedTab === 'for_you'
                ? 'Scroll or use ↑ ↓ keys for the next reel'
                : 'Posts from your study friends and your uploads'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasCustomHidden && (
            <button
              type="button"
              onClick={onResetPreferences}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/90 hover:bg-white text-xs font-semibold text-teal-700 min-h-[38px] shadow-xs transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset hidden</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewPost}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[38px] shadow-sm transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Post</span>
          </button>
        </div>
      </div>

      {loading && posts.length === 0 ? (
        <div className="h-[calc(100dvh-196px)] lg:h-[calc(100dvh-132px)] min-h-[460px] rounded-2xl border border-slate-200 bg-white p-6 flex flex-col items-center justify-center text-center animate-pulse">
          <div className="w-12 h-12 rounded-full bg-slate-200 mb-3" />
          <div className="h-4 w-40 bg-slate-200 rounded mb-2" />
          <div className="h-3 w-56 bg-slate-200 rounded" />
        </div>
      ) : error && posts.length === 0 ? (
        <div className="h-[calc(100dvh-196px)] lg:h-[calc(100dvh-132px)] min-h-[460px] rounded-2xl border border-red-200 bg-white p-6 flex flex-col items-center justify-center text-center">
          <div className="font-display font-bold text-base text-slate-900">
            Unable to load Reels
          </div>
          <p className="text-sm text-slate-600 mt-1.5 max-w-xs">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[40px]"
            >
              Retry
            </button>
          )}
        </div>
      ) : posts.length === 0 ? (
        <div className="h-[calc(100dvh-196px)] lg:h-[calc(100dvh-132px)] min-h-[460px] rounded-2xl border border-white/35 bg-slate-950/45 p-6 flex flex-col items-center justify-center text-center">
          <div className="font-display font-extrabold text-base text-white auth-text-legible">
            {feedTab === 'friends'
              ? 'No posts from friends yet'
              : hasCustomHidden
              ? 'No posts left in this feed'
              : 'No community Reels yet'}
          </div>
          <p className="text-sm font-semibold text-white/95 auth-text-legible mt-1.5 max-w-sm">
            {feedTab === 'friends'
              ? 'Switch to For You to explore clinical tips across the community, or add more study friends.'
              : hasCustomHidden
              ? 'You hid all available posts. Reset your feed preferences to restore them.'
              : 'Share a short clinical tip, skills-lab reflection, or procedure insight with the community.'}
          </p>
          <div className="mt-4 flex items-center gap-2">
            {feedTab === 'friends' ? (
              <button
                type="button"
                onClick={() => onChangeFeedTab('for_you')}
                className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[40px]"
              >
                Open For You feed
              </button>
            ) : hasCustomHidden ? (
              <button
                type="button"
                onClick={onResetPreferences}
                className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[40px]"
              >
                Reset preferences
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenNewPost}
                className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[40px]"
              >
                Create first Reel
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="h-[calc(100dvh-196px)] sm:h-[calc(100dvh-188px)] lg:h-[calc(100dvh-132px)] min-h-[460px] lg:min-h-[540px] overflow-y-auto snap-y snap-mandatory rounded-2xl bg-slate-950 border border-white/15 shadow-2xl no-scrollbar"
        >
          {posts.map((post, idx) => {
            const liked = likedIds.has(`p${post.id}`);
            const linkedVideo = post.vid
              ? videos.find((v) => v.id === post.vid)
              : undefined;
            const showReasonPopup = Boolean(
              floatingReason && floatingReason.postId === post.id,
            );
            const showMilestone =
              shareEnabled &&
              floatingMilestone &&
              floatingMilestone.postId === post.id;
            const isActive = post.id === effectiveActivePostId;
            const isVideo =
              Boolean(post.url) &&
              !failedMediaIds.has(post.id) &&
              !post.isImage;
            const hasMedia = Boolean(post.url) && !failedMediaIds.has(post.id);
            const shouldMountVideo =
              activeIdx < 0 ? idx <= 1 : Math.abs(idx - activeIdx) <= 1;
            const preloadMode: 'auto' | 'metadata' | 'none' = isActive
              ? 'auto'
              : activeIdx >= 0 && Math.abs(idx - activeIdx) <= 1
              ? 'metadata'
              : 'none';
            const metaParts = [
              sanitizeReelRoleLabel(post.role),
              post.ago,
              post.category,
            ].filter(Boolean);
            const isOwner = Boolean(currentUserId && post.authorId === currentUserId);
            const canDelete = Boolean((isOwner || canModerate) && onDeletePost);
            const isCaptionExpanded = expandedCaptionIds.has(post.id);

            return (
              <section
                key={post.id}
                data-post-id={post.id}
                className="relative h-full w-full snap-start overflow-hidden text-white flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_390px] bg-slate-950 select-none"
              >
                {/* Media Stage (100% unobstructed on desktop; cleanly separated from footer on mobile) */}
                <div
                  ref={(el) => {
                    if (el) {
                      stageRefs.current.set(post.id, el);
                    } else {
                      stageRefs.current.delete(post.id);
                    }
                  }}
                  onDoubleClick={(e) => handleDoubleTapLike(e, post.id)}
                  className="relative flex-1 lg:h-full min-h-0 w-full overflow-hidden flex items-center justify-center bg-black"
                  style={
                    hasMedia
                      ? undefined
                      : { background: getProcedureGradient(post.hue || 215) }
                  }
                >
                  {hasMedia &&
                    (post.isImage ? (
                      <img
                        src={post.url}
                        alt={post.caption || 'Community post'}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedMediaIds((prev) =>
                            new Set(prev).add(post.id),
                          )
                        }
                        className={`w-full h-full ${
                          mediaFit === 'cover' ? 'object-cover' : 'object-contain'
                        } ${getReelFilterClass(post.filterPreset)}`}
                      />
                    ) : shouldMountVideo ? (
                      <video
                        ref={(el) => {
                          if (el) {
                            videoRefs.current.set(post.id, el);
                          } else {
                            videoRefs.current.delete(post.id);
                          }
                        }}
                        src={post.url}
                        controls
                        playsInline
                        loop
                        muted={isMuted}
                        preload={preloadMode}
                        onCanPlay={(e) => {
                          if (
                            isActive &&
                            shouldPlay &&
                            !userPausedPostIdsRef.current.has(post.id) &&
                            e.currentTarget.paused
                          ) {
                            attemptPlay(post.id, e.currentTarget);
                          }
                        }}
                        onPlay={(e) => {
                          if (!shouldPlay || !isActive) {
                            programmaticPauseIdsRef.current.add(post.id);
                            e.currentTarget.pause();
                            return;
                          }
                          userPausedPostIdsRef.current.delete(post.id);
                          setAutoplayBlockedId((prev) =>
                            prev === post.id ? null : prev,
                          );
                        }}
                        onPause={() => {
                          if (programmaticPauseIdsRef.current.has(post.id)) {
                            programmaticPauseIdsRef.current.delete(post.id);
                            return;
                          }
                          if (shouldPlay && isActive) {
                            userPausedPostIdsRef.current.add(post.id);
                          }
                        }}
                        onVolumeChange={(e) => {
                          if (!isActive) return;
                          const nextMuted =
                            e.currentTarget.muted ||
                            e.currentTarget.volume === 0;
                          if (nextMuted !== isMutedRef.current) {
                            isMutedRef.current = nextMuted;
                            setIsMuted(nextMuted);
                          }
                        }}
                        onError={() =>
                          setFailedMediaIds((prev) =>
                            new Set(prev).add(post.id),
                          )
                        }
                        className={`w-full h-full bg-black ${
                          mediaFit === 'cover' ? 'object-cover' : 'object-contain'
                        } ${getReelFilterClass(post.filterPreset)}`}
                      />
                    ) : (
                      <div className="flex items-center justify-center pointer-events-none">
                        <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center">
                          <Play className="w-6 h-6 text-white/70 ml-0.5 fill-current" />
                        </div>
                      </div>
                    ))}

                  {!hasMedia && (
                    <div className="flex items-center justify-center pointer-events-none">
                      <div className="w-16 h-16 rounded-full bg-white/15 backdrop-blur-xs flex items-center justify-center">
                        {post.kind === 'photo' ? (
                          <ImageIcon className="w-7 h-7 text-white/90" />
                        ) : (
                          <Play className="w-7 h-7 text-white/90 ml-0.5 fill-current" />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Top-right compact stage controls (Fit/Fill, Fullscreen, Mute) */}
                  {hasMedia && (
                    <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMediaFit((prev) =>
                            prev === 'contain' ? 'cover' : 'contain',
                          );
                        }}
                        aria-label={
                          mediaFit === 'contain'
                            ? 'Fill frame'
                            : 'Show full video without cropping'
                        }
                        title={
                          mediaFit === 'contain'
                            ? 'Fill frame'
                            : 'Fit full video'
                        }
                        className="h-9 px-2.5 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-xs border border-white/15 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        {mediaFit === 'contain' ? (
                          <>
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Fill</span>
                          </>
                        ) : (
                          <>
                            <Minimize2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Fit full</span>
                          </>
                        )}
                      </button>

                      {isVideo && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => toggleMute(e, post.id)}
                            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                            title={isMuted ? 'Tap to unmute' : 'Mute audio'}
                            className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-xs border border-white/15 text-white flex items-center justify-center transition-colors"
                          >
                            {isMuted ? (
                              <VolumeX className="w-4 h-4" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => handleOpenFullscreen(e, post.id)}
                            aria-label="Open fullscreen"
                            title="Fullscreen"
                            className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-xs border border-white/15 text-white flex items-center justify-center transition-colors"
                          >
                            <Maximize className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {isVideo && isActive && autoplayBlockedId === post.id && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        userPausedPostIdsRef.current.delete(post.id);
                        const el = videoRefs.current.get(post.id);
                        if (el) attemptPlay(post.id, el);
                      }}
                      aria-label="Play Reel"
                      className="absolute inset-0 z-[15] flex items-center justify-center bg-black/25"
                    >
                      <span className="w-16 h-16 rounded-full bg-black/70 backdrop-blur-xs flex items-center justify-center text-white shadow-lg">
                        <Play className="w-7 h-7 ml-0.5 fill-current" />
                      </span>
                    </button>
                  )}

                  {/* Double-tap heart pop-up */}
                  {heartBurst && heartBurst.postId === post.id && (
                    <div
                      key={heartBurst.key}
                      style={{ left: heartBurst.x, top: heartBurst.y }}
                      className="pointer-events-none absolute z-30 animate-heart-pop"
                    >
                      <Heart className="w-16 h-16 fill-rose-500 text-rose-500 drop-shadow-xl" />
                    </div>
                  )}

                  {/* Ephemeral Practice Score Pop-up */}
                  {showMilestone && floatingMilestone && (
                    <div
                      key={floatingMilestone.key}
                      className={`pointer-events-none absolute left-3 right-36 z-20 animate-float-fade ${
                        showReasonPopup ? 'top-12' : 'top-3'
                      }`}
                    >
                      <div className="inline-flex items-center gap-2 bg-slate-950/80 backdrop-blur-md border border-amber-400/50 text-white rounded-full px-3 py-1.5 shadow-lg max-w-full">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-xs font-extrabold text-amber-300 shrink-0">
                          <Award className="w-3.5 h-3.5" />+
                          {floatingMilestone.milestone.points} pts
                        </span>
                        <span className="text-xs text-white/95 truncate">
                          {floatingMilestone.milestone.userName.split(' ')[0]}{' '}
                          practiced {floatingMilestone.milestone.procedureTitle}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Ephemeral discovery flash */}
                  {showReasonPopup && floatingReason && (
                    <div
                      key={floatingReason.key}
                      className="absolute top-3 left-3 right-36 z-20 pointer-events-none animate-float-fade"
                    >
                      <span className="inline-block text-[11px] font-semibold text-white bg-slate-950/75 backdrop-blur-xs border border-white/20 px-3 py-1 rounded-lg shadow-md">
                        {floatingReason.label}
                      </span>
                    </div>
                  )}

                  {/* Mobile-only floating right action rail (elevated clear of native video scrubber) */}
                  <div className="lg:hidden absolute right-2.5 bottom-14 z-20 flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(post.by, post.authorId)}
                      aria-label={`View ${post.by}'s profile`}
                      className="rounded-full hover:ring-2 hover:ring-teal-300 transition-shadow"
                    >
                      <UserAvatar
                        name={post.by}
                        userId={post.authorId}
                        sizeClass="w-10 h-10 text-xs"
                        className="border-2 border-white rounded-full shadow-sm"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleLike(post.id)}
                      aria-pressed={liked}
                      aria-label="Like"
                      className="flex flex-col items-center gap-0.5 text-[11px] font-semibold min-w-[40px] drop-shadow"
                    >
                      <Heart
                        className={`w-6 h-6 ${
                          liked ? 'fill-rose-400 text-rose-400' : 'text-white'
                        }`}
                      />
                      <span className="tabular-nums">
                        {formatCount(post.likes + (liked ? 1 : 0))}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenComments(post.id)}
                      aria-label="Comments"
                      className="flex flex-col items-center gap-0.5 text-[11px] font-semibold min-w-[40px] drop-shadow"
                    >
                      <MessageSquare className="w-6 h-6" />
                      <span className="tabular-nums">{post.comments.length}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenShare(post.id)}
                      aria-label="Share with a friend"
                      className="flex flex-col items-center gap-0.5 text-[11px] font-semibold min-w-[40px] drop-shadow"
                    >
                      <Share2 className="w-6 h-6" />
                      <span>Share</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNotInterested(post)}
                      aria-label="Not interested"
                      className="flex flex-col items-center gap-0.5 text-[10px] font-semibold min-w-[40px] opacity-90 drop-shadow"
                    >
                      <EyeOff className="w-4 h-4" />
                      <span>Hide</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenReport(post.id)}
                      aria-label="Report"
                      className="flex flex-col items-center gap-0.5 text-[10px] font-semibold min-w-[40px] opacity-90 drop-shadow"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Report</span>
                    </button>
                  </div>
                </div>

                {/* Mobile-only clean footer below media (never overlaps video playback bar) */}
                <div className="lg:hidden shrink-0 bg-slate-950/95 border-t border-white/10 px-3.5 py-2.5 select-text">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(post.by, post.authorId)}
                        className="font-display font-bold text-sm text-white hover:underline truncate"
                      >
                        {post.by}
                      </button>
                      {post.verified && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-300 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums shrink-0">
                      <Eye className="w-3.5 h-3.5" />
                      {formatCount(post.views)}
                    </span>
                  </div>

                  {metaParts.length > 0 && (
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {metaParts.join(' · ')}
                    </div>
                  )}

                  {post.caption && (
                    <button
                      type="button"
                      onClick={() => toggleExpandedCaption(post.id)}
                      className={`mt-1.5 text-left text-xs text-slate-100 leading-snug block w-full ${
                        isCaptionExpanded ? '' : 'line-clamp-2'
                      }`}
                    >
                      {post.caption}
                    </button>
                  )}

                  <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 mt-2">
                    {post.genre && (
                      <span className="text-[11px] text-teal-300 font-medium">
                        {post.genre}
                      </span>
                    )}
                    {linkedVideo && (
                      <button
                        type="button"
                        onClick={() => onTryProcedure(linkedVideo.id, post.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-white bg-teal-600 hover:bg-teal-500 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        <span>Practice: {linkedVideo.title}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                    {isOwner && onEditPost && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onEditPost(post);
                        }}
                        className="text-[11px] font-medium text-white/80 hover:text-white underline"
                      >
                        Edit
                      </button>
                    )}
                    {canDelete &&
                      (confirmDeleteId === post.id ? (
                        <span className="inline-flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeletePost?.(post);
                            }}
                            className="font-semibold text-rose-300 hover:text-rose-200 underline"
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-white/75 hover:text-white"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(post.id)}
                          className="text-[11px] font-medium text-rose-300/90 hover:text-rose-200 underline"
                        >
                          Delete
                        </button>
                      ))}
                  </div>
                </div>

                {/* Desktop/Laptop Dedicated Side Panel (info, full caption, nav arrows & actions) */}
                <aside className="hidden lg:flex flex-col h-full bg-slate-900/95 border-l border-white/10 text-white overflow-hidden select-text">
                  {/* Reel switcher header */}
                  <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      Reel {idx + 1} of {posts.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => scrollToReelByIndex(idx - 1)}
                        aria-label="Previous reel"
                        title="Previous reel (↑)"
                        className="w-8 h-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-white transition-colors"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx >= posts.length - 1}
                        onClick={() => scrollToReelByIndex(idx + 1)}
                        aria-label="Next reel"
                        title="Next reel (↓)"
                        className="w-8 h-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-white transition-colors"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Author + Caption scrollable body */}
                  <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(post.by, post.authorId)}
                      className="w-full flex items-center gap-3 text-left group"
                    >
                      <UserAvatar
                        name={post.by}
                        userId={post.authorId}
                        sizeClass="w-11 h-11 text-xs"
                        className="border-2 border-white/80 rounded-full shrink-0 group-hover:border-teal-300 transition-colors"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-display font-bold text-sm text-white group-hover:text-teal-300 transition-colors truncate">
                            {post.by}
                          </span>
                          {post.verified && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verified
                            </span>
                          )}
                        </div>
                        {metaParts.length > 0 && (
                          <div className="text-xs text-slate-400 mt-0.5 truncate">
                            {metaParts.join(' · ')}
                          </div>
                        )}
                      </div>
                    </button>

                    {post.caption && (
                      <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {post.caption}
                      </p>
                    )}

                    {post.genre && (
                      <div className="text-xs font-semibold text-teal-300">
                        {post.genre}
                      </div>
                    )}

                    {linkedVideo && (
                      <button
                        type="button"
                        onClick={() => onTryProcedure(linkedVideo.id, post.id)}
                        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors"
                      >
                        <span className="truncate">
                          Practice: {linkedVideo.title}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    )}

                    {(isOwner || canDelete) && (
                      <div className="flex items-center gap-3 pt-1">
                        {isOwner && onEditPost && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onEditPost(post);
                            }}
                            className="text-xs font-medium text-slate-300 hover:text-white underline"
                          >
                            Edit post
                          </button>
                        )}
                        {canDelete &&
                          (confirmDeleteId === post.id ? (
                            <span className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeletePost?.(post);
                                }}
                                className="font-semibold text-rose-300 hover:text-rose-200 underline"
                              >
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-400 hover:text-white"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(post.id)}
                              className="text-xs font-medium text-rose-300/90 hover:text-rose-200 underline"
                            >
                              Delete
                            </button>
                          ))}
                      </div>
                    )}

                    <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-white/10">
                      Community post, not clinically reviewed. Double-tap the
                      video to like.
                    </p>
                  </div>

                  {/* Action Footer */}
                  <div className="px-5 py-4 border-t border-white/10 bg-slate-950/60 space-y-2.5 shrink-0">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleLike(post.id)}
                        aria-pressed={liked}
                        className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                          liked
                            ? 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                            : 'border-white/10 bg-white/5 hover:bg-white/10 text-white'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            liked ? 'fill-rose-400 text-rose-400' : ''
                          }`}
                        />
                        <span className="tabular-nums">
                          {formatCount(post.likes + (liked ? 1 : 0))}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenComments(post.id)}
                        className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white text-xs font-semibold transition-colors"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span className="tabular-nums">
                          {post.comments.length}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenShare(post.id)}
                        className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white text-xs font-semibold transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-400 pt-0.5">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Eye className="w-3.5 h-3.5" />
                        {formatCount(post.views)} views
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onNotInterested(post)}
                          className="inline-flex items-center gap-1 hover:text-white transition-colors"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Hide</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenReport(post.id)}
                          className="inline-flex items-center gap-1 hover:text-rose-300 transition-colors"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>Report</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </aside>
              </section>
            );
          })}
        </div>
      )}

      {hasMore && onLoadMore && (
        <div className="mt-2.5 text-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold text-slate-800 min-h-[38px] transition-colors"
          >
            {loadingMore ? 'Loading more…' : 'Load more reels'}
          </button>
        </div>
      )}
    </div>
  );
};
