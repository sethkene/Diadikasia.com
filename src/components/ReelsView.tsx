import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  Heart,
  Image as ImageIcon,
  MessageSquare,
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
import {
  formatCount,
  getInitials,
  getProcedureGradient,
} from '../utils/format';

interface ReelsViewProps {
  posts: ReelPost[];
  reasonsByPostId: Record<number, string>;
  topInterests: string[];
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
  onOpenProfile: (author: string) => void;
  onOpenNewPost: () => void;
  onTryProcedure: (videoId: number, fromPostId: number) => void;
  isScreenActive?: boolean;
  onRecordView: (postId: number) => void;
  onRecordDwell: (post: ReelPost, dwellMs: number) => void;
  onResetPreferences: () => void;
}

export const ReelsView: React.FC<ReelsViewProps> = ({
  posts,
  reasonsByPostId,
  topInterests,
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
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map());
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
  const [isPageVisible, setIsPageVisible] = useState(
    () => (typeof document !== 'undefined' ? !document.hidden : true),
  );
  const [isMuted, setIsMuted] = useState(true);
  const [autoplayBlockedId, setAutoplayBlockedId] = useState<number | null>(
    null,
  );

  const [floatingMilestone, setFloatingMilestone] = useState<{
    postId: number;
    milestone: PracticeMilestone;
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

  // Auto-dismiss double-tap heart animation
  useEffect(() => {
    if (!heartBurst) return;
    const t = window.setTimeout(() => {
      setHeartBurst(null);
    }, 850);
    return () => window.clearTimeout(t);
  }, [heartBurst]);

  // Pause immediately when page/app goes to background (Android browser & Capacitor WebView)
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

      // Prefer a milestone matching this Reel's procedure or category, else newest unshown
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

    // Scroll fallback for Android snap-scroll settling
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

  const jumpToPost = (postId: number) => {
    const target = scrollRef.current?.querySelector(
      `[data-post-id="${postId}"]`,
    );
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const hasCustomHidden =
    signals.notInterestedPostIds.length > 0 ||
    Object.keys(signals.notInterestedGenres).length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main vertical snap-scroll reels player */}
      <div className="lg:col-span-7 xl:col-span-6">
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <div
            role="tablist"
            aria-label="Reels feed mode"
            className="grid grid-cols-2 bg-slate-200/80 rounded-xl p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'for_you'}
              onClick={() => onChangeFeedTab('for_you')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] transition-colors ${
                feedTab === 'for_you'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              For You
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'friends'}
              onClick={() => onChangeFeedTab('friends')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] transition-colors ${
                feedTab === 'friends'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Friends
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenNewPost}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[40px] transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Post</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-2.5">
          {feedTab === 'for_you'
            ? 'Double-tap to like. Ranked by your clinical study focus and practice conversions.'
            : 'Posts from your connected study friends and your own uploads.'}
        </p>

        {loading && posts.length === 0 ? (
          <div className="h-[420px] rounded-2xl border border-slate-200 bg-white p-6 flex flex-col items-center justify-center text-center animate-pulse">
            <div className="w-12 h-12 rounded-full bg-slate-200 mb-3" />
            <div className="h-4 w-40 bg-slate-200 rounded mb-2" />
            <div className="h-3 w-56 bg-slate-200 rounded" />
          </div>
        ) : error && posts.length === 0 ? (
          <div className="h-[420px] rounded-2xl border border-red-200 bg-white p-6 flex flex-col items-center justify-center text-center">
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
          <div className="h-[420px] rounded-2xl border border-slate-200 bg-white p-6 flex flex-col items-center justify-center text-center">
            <div className="font-display font-bold text-base text-slate-900">
              {feedTab === 'friends'
                ? 'No posts from friends yet'
                : hasCustomHidden
                ? 'No posts left in this feed'
                : 'No community Reels yet'}
            </div>
            <p className="text-sm text-slate-500 mt-1.5 max-w-xs">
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
            className="h-[calc(100dvh-250px)] min-h-[440px] max-h-[680px] overflow-y-auto snap-y snap-mandatory rounded-2xl bg-slate-950 no-scrollbar"
          >
            {(() => {
              const activeIdx = posts.findIndex(
                (p) => p.id === effectiveActivePostId,
              );
              return posts.map((post, idx) => {
                const liked = likedIds.has(`p${post.id}`);
                const linkedVideo = post.vid
                  ? videos.find((v) => v.id === post.vid)
                  : undefined;
                const reason = reasonsByPostId[post.id];
                const showMilestone =
                  shareEnabled &&
                  floatingMilestone &&
                  floatingMilestone.postId === post.id;
                const isActive = post.id === effectiveActivePostId;
                const isVideo =
                  Boolean(post.url) &&
                  !failedMediaIds.has(post.id) &&
                  !post.isImage;
                const preloadMode: 'auto' | 'metadata' | 'none' = isActive
                  ? 'auto'
                  : activeIdx >= 0 && Math.abs(idx - activeIdx) <= 1
                  ? 'metadata'
                  : 'none';

                return (
                  <section
                    key={post.id}
                    data-post-id={post.id}
                    onDoubleClick={(e) => handleDoubleTapLike(e, post.id)}
                    className="relative h-full w-full snap-start overflow-hidden text-white flex flex-col justify-end select-none"
                    style={{ background: getProcedureGradient(post.hue || 215) }}
                  >
                    {post.url &&
                      !failedMediaIds.has(post.id) &&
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
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      ) : (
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
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      ))}

                    {isVideo && (
                      <button
                        type="button"
                        onClick={(e) => toggleMute(e, post.id)}
                        aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                        title={isMuted ? 'Tap to unmute' : 'Mute audio'}
                        className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-xs text-white flex items-center justify-center transition-colors"
                      >
                        {isMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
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
                        className="absolute inset-0 z-[15] flex items-center justify-center bg-black/20"
                      >
                        <span className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-xs flex items-center justify-center text-white">
                          <Play className="w-7 h-7 ml-0.5 fill-current" />
                        </span>
                      </button>
                    )}

                    {(!post.url || failedMediaIds.has(post.id)) && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-16 h-16 rounded-full bg-white/15 backdrop-blur-xs flex items-center justify-center">
                          {post.kind === 'photo' ? (
                            <ImageIcon className="w-7 h-7 text-white/90" />
                          ) : (
                            <Play className="w-7 h-7 text-white/90 ml-0.5 fill-current" />
                          )}
                        </div>
                      </div>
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

                  {/* Ephemeral non-blocking Practice Score Pop-up (fades out automatically) */}
                  {showMilestone && floatingMilestone && (
                    <div
                      key={floatingMilestone.key}
                      className="pointer-events-none absolute top-13 left-3 right-16 z-20 animate-float-fade"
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

                  {/* Top quiet recommendation context */}
                  {reason && (
                    <div className="absolute top-3 left-3 right-16 z-10 pointer-events-none">
                      <span className="inline-block text-[11px] font-medium text-white/90 bg-black/45 backdrop-blur-xs px-2.5 py-1 rounded-lg">
                        {reason}
                      </span>
                    </div>
                  )}

                  {/* Bottom Scrim & Metadata */}
                  <div className="relative z-10 p-4 pr-20 pt-16 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(post.by)}
                        className="font-display font-bold text-sm hover:underline"
                      >
                        {post.by}
                      </button>
                      {post.verified && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-white/80 mt-0.5">
                      {post.role} · {post.ago}
                      {post.category ? ` · ${post.category}` : ''}
                    </div>
                    {post.caption && (
                      <p className="text-sm text-white mt-2 leading-snug">
                        {post.caption}
                      </p>
                    )}
                    <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-1.5">
                      {post.genre && (
                        <span className="text-xs text-teal-300 font-medium">
                          {post.genre}
                        </span>
                      )}
                      {linkedVideo && (
                        <button
                          type="button"
                          onClick={() =>
                            onTryProcedure(linkedVideo.id, post.id)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-teal-600/90 hover:bg-teal-500 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          <span>Practice: {linkedVideo.title}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      {currentUserId &&
                        post.authorId === currentUserId &&
                        onEditPost && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onEditPost(post);
                            }}
                            className="text-xs font-medium text-white/85 hover:text-white underline"
                          >
                            Edit
                          </button>
                        )}
                      {((currentUserId && post.authorId === currentUserId) ||
                        canModerate) &&
                        onDeletePost &&
                        (confirmDeleteId === post.id ? (
                          <span className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDeletePost(post);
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
                            className="text-xs font-medium text-rose-300/90 hover:text-rose-200 underline"
                          >
                            Delete
                          </button>
                        ))}
                    </div>
                    <div className="text-[11px] text-white/70 mt-1.5">
                      Community post, not reviewed. Not clinical guidance.
                    </div>
                  </div>

                  {/* Right Action Column */}
                  <div className="absolute right-3 bottom-4 z-10 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(post.by)}
                      aria-label="Open author profile"
                      className="w-11 h-11 rounded-full bg-teal-600 border-2 border-white font-display font-bold text-xs flex items-center justify-center shadow-sm"
                    >
                      {getInitials(post.by)}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleLike(post.id)}
                      aria-pressed={liked}
                      aria-label="Like"
                      className="flex flex-col items-center gap-0.5 text-[11px] font-semibold min-w-[44px]"
                    >
                      <Heart
                        className={`w-6 h-6 drop-shadow ${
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
                      className="flex flex-col items-center gap-0.5 text-[11px] font-semibold min-w-[44px]"
                    >
                      <MessageSquare className="w-6 h-6 drop-shadow" />
                      <span className="tabular-nums">
                        {post.comments.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenShare(post.id)}
                      aria-label="Share with a friend"
                      className="flex flex-col items-center gap-0.5 text-[11px] font-semibold min-w-[44px]"
                    >
                      <Share2 className="w-6 h-6 drop-shadow" />
                      <span>Share</span>
                    </button>

                    <div className="flex flex-col items-center gap-0.5 text-[11px] font-semibold opacity-90">
                      <Eye className="w-5 h-5" />
                      <span className="tabular-nums">
                        {formatCount(post.views)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNotInterested(post)}
                      aria-label="Not interested"
                      title="Not interested"
                      className="flex flex-col items-center gap-0.5 text-[10px] font-semibold min-w-[44px] opacity-85 hover:opacity-100"
                    >
                      <EyeOff className="w-4 h-4" />
                      <span>Hide</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenReport(post.id)}
                      aria-label="Report"
                      className="flex flex-col items-center gap-0.5 text-[10px] font-semibold min-w-[44px] opacity-85 hover:opacity-100"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Report</span>
                    </button>
                  </div>
                </section>
                );
              });
            })()}
          </div>
        )}
        {hasMore && onLoadMore && (
          <div className="mt-3 text-center">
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

      {/* Desktop Context Column */}
      <aside className="hidden lg:block lg:col-span-5 xl:col-span-6 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base text-slate-900">
              How your feed adapts
            </h3>
            {hasCustomHidden && (
              <button
                type="button"
                onClick={onResetPreferences}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset hidden</span>
              </button>
            )}
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Diadikasia ranks Reels using educational relevance rather than pure
            watch time—balancing verified instructors, procedures you save or
            practice, and new community uploads. Practice scores appear briefly
            as non-blocking pop-ups while videos keep playing.
          </p>
          <div className="pt-2 border-t border-slate-100 text-xs space-y-1.5">
            <div className="text-slate-500">
              <span className="font-semibold text-slate-700">
                Top study signals:
              </span>{' '}
              {topInterests.join(' · ')}
            </div>
            <div className="text-slate-500 tabular-nums">
              <span className="font-semibold text-slate-700">
                Practice conversions:
              </span>{' '}
              {signals.practiceConversions.length} ·{' '}
              <span className="font-semibold text-slate-700">
                Practice pop-ups:
              </span>{' '}
              {shareEnabled ? 'On' : 'Off'}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-bold text-sm text-slate-900">
              Queue order ({posts.length})
            </h3>
            <span className="text-xs text-slate-400">Click to jump</span>
          </div>
          <div className="divide-y divide-slate-100">
            {posts.map((p, idx) => {
              const linked = p.vid
                ? videos.find((v) => v.id === p.vid)
                : undefined;
              return (
                <div
                  key={p.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => jumpToPost(p.id)}
                    className="min-w-0 text-left group"
                  >
                    <div className="text-sm font-semibold text-slate-900 truncate group-hover:text-teal-700">
                      <span className="font-mono tabular-nums text-xs text-slate-400 mr-1.5">
                        {idx + 1}.
                      </span>
                      {p.caption || p.genre}
                    </div>
                    <div className="text-xs text-slate-500">
                      {p.by} · {reasonsByPostId[p.id] || p.ago}
                    </div>
                  </button>
                  {linked && (
                    <button
                      type="button"
                      onClick={() => onTryProcedure(linked.id, p.id)}
                      className="text-xs font-semibold text-teal-600 hover:text-teal-700 shrink-0"
                    >
                      Practice
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
};
