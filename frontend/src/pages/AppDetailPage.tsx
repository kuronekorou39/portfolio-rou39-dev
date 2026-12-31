import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useOutletContext } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import Markdown from 'react-markdown';
import { categoryEmoji, isVideo, kindLabel, statusLabel } from '@/data/mockProjects';
import { fetchProject, fetchReviews, createReview, updateReview, deleteReview, incrementPageView, fetchPageView, fetchInterest, addInterest, removeInterest, fetchComments, createComment, deleteComment, fetchReplies, createReply } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import type { PageViewStats } from '@/lib/api';
import { getAvatarEmoji } from '@/lib/avatars';
import type { Project, Review, Comment as ProjectComment } from '../../../shared/src/types';
import PageBackground from '@/components/PageBackground';

type Tab = 'about' | 'howto' | 'reviews' | 'feedback';

const PRIMARY = 'flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02] lg:flex-none';

const GitHubIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z"/></svg>
);

const ExternalLinkIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
);

const DownloadIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
);

const AppleIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.08zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>
);

const PlayStoreIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M3.61 1.84 13.8 12 3.61 22.16a1.7 1.7 0 0 1-.6-1.3V3.14c0-.52.24-.99.6-1.3zm11.4 11.32 2.53 2.53-11.2 6.4 8.67-8.93zM20.6 10.4c.86.48.86 1.72 0 2.2l-2.72 1.55L15.1 12l2.78-2.15 2.72 1.55zM6.34 1.11l11.2 6.4-2.53 2.53L6.34 1.1z"/></svg>
);

const AndroidIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M18.44 5.56c-.68 1.17-1.35 2.33-2.03 3.5l-.11-.05a12.2 12.2 0 0 0-8.68.04L5.6 5.56a1.15 1.15 0 0 0-1.52-.4c-.48.29-.71.94-.39 1.5l1.95 3.37C2.9 11.55.45 14.77 0 18.99h24c-.45-4.2-2.88-7.4-5.62-8.94l1.97-3.38c.2-.36.18-.8-.01-1.12a1.1 1.1 0 0 0-1.9.01zM7.05 15.7a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2zm9.9 0a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2z"/></svg>
);

function detectOS(): string {
  const ua = navigator.userAgent.toLowerCase();
  // Android の UA は linux を、iPhone の UA は mac を含むので、スマホを先に見る
  if (ua.includes('android')) return 'android';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'ios';
  if (ua.includes('win')) return 'windows';
  // iPad は Mac と同じ UA を名乗る。タッチできる Mac は無いので、それで見分ける
  if (ua.includes('mac')) return navigator.maxTouchPoints > 1 ? 'ios' : 'mac';
  if (ua.includes('linux')) return 'linux';
  return 'other';
}

import type { DownloadEntry } from '../../../shared/src/types';

function dlUrl(projectId: string, os?: string): string {
  return `/api/downloads/${projectId}${os ? `?os=${os}` : ''}`;
}

function DownloadButton({ projectId, downloads, compact = false }: { projectId: string; downloads: DownloadEntry[]; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const userOS = detectOS();
  // os は `mac-arm` のようにサフィックスが付くことがある。同一OSに複数の配布形式が
  // あるときは先頭の1件だけを推奨として出す(ブラウザからCPUの種別までは判別できない)
  const recommendedIndex = downloads.findIndex(
    dl => dl.os === userOS || dl.os.startsWith(`${userOS}-`)
  );

  if (downloads.length === 1) {
    return (
      <a
        href={dlUrl(projectId, downloads[0].os)}
        className={`flex items-center justify-center gap-1.5 rounded-xl bg-white font-semibold text-black ${compact ? 'flex-1 py-2.5 text-xs' : 'py-2.5 text-sm'}`}
      >
        <DownloadIcon size={compact ? 12 : 14} /> Download
      </a>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={`flex w-full items-center justify-center gap-1.5 rounded-xl bg-white font-semibold text-black ${compact ? 'py-2.5 text-xs' : 'py-2.5 text-sm'}`}
      >
        <DownloadIcon size={compact ? 12 : 14} /> Download ▾
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-white/10 bg-[#161b22] shadow-xl">
            {downloads.map((dl, i) => {
              const isRecommended = i === recommendedIndex;
              return (
                <a
                  key={i}
                  href={dlUrl(projectId, dl.os)}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-white/10 ${
                    isRecommended ? 'bg-white/[0.04] text-white' : 'text-white/75'
                  }`}
                >
                  <DownloadIcon size={12} />
                  <span className="flex-1">{dl.label}</span>
                  {isRecommended && (
                    <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[9px] font-medium text-blue-400">推奨</span>
                  )}
                </a>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * スマホ版の入手ボタン。「どの端末向けか」を大きく、「押すと何が起きるか」を下に小さく書く。
 * スマホで見ているときは、その端末向けを先頭に出して目立たせ、もう一方は控えめにする。
 */
function MobileAppButtons({ project }: { project: Project }) {
  const userOS = detectOS();
  const { appStore, playStore } = project.links;
  const entries = [
    ...(appStore ? [{ os: 'ios', name: 'iPhone 版', how: 'App Store で開く', href: appStore, icon: <AppleIcon size={22} />, external: true }] : []),
    ...(playStore ? [{ os: 'android', name: 'Android 版', how: 'Google Play で開く', href: playStore, icon: <PlayStoreIcon size={20} />, external: true }] : []),
    ...(project.downloads?.some((dl) => dl.os === 'android')
      ? [{ os: 'android', name: 'Android 版', how: 'APK をダウンロード', href: dlUrl(project.id, 'android'), icon: <AndroidIcon size={24} />, external: false }]
      : []),
  ];
  const hasOwn = entries.some((e) => e.os === userOS);
  const sorted = [...entries].sort((a, b) => Number(b.os === userOS) - Number(a.os === userOS));

  return sorted.map((e) => (
    <a
      key={e.href}
      href={e.href}
      {...(e.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`flex flex-1 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border px-4 py-2 transition-transform hover:scale-[1.02] sm:px-5 lg:flex-none ${
        !hasOwn || e.os === userOS ? 'border-white bg-white text-black' : 'border-white/25 text-white/85'
      }`}
    >
      {e.icon}
      <span className="text-left leading-tight">
        <span className="block text-sm font-bold">{e.name}</span>
        <span className="block text-[11px] opacity-70">{e.how}</span>
      </span>
    </a>
  ));
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = rating >= star;
        const half = !filled && rating >= star - 0.5;
        if (half) {
          return (
            <span key={star} className="relative inline-block text-sm">
              <span className="text-white/20">★</span>
              <span
                className="absolute left-0 top-0 text-yellow-400"
                style={{ clipPath: 'inset(0 50% 0 0)' }}
              >★</span>
            </span>
          );
        }
        return (
          <span key={star} className={`text-sm ${filled ? 'text-yellow-400' : 'text-white/20'}`}>★</span>
        );
      })}
    </div>
  );
}

function InteractiveStarRating({
  rating,
  onChange,
}: {
  rating: number;
  onChange: (value: number) => void;
}) {
  const [hover, setHover] = useState(0);
  const active = hover || rating;
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <div
          key={star}
          className="relative cursor-pointer text-xl"
          onMouseLeave={() => setHover(0)}
        >
          <span className="text-white/20">★</span>
          {active >= star - 0.5 && (
            <span
              className="pointer-events-none absolute inset-0 overflow-hidden text-yellow-400"
              style={{ width: active >= star ? '100%' : '50%' }}
            >
              ★
            </span>
          )}
          {/* Left half → X.5 (min 1.0) */}
          <span
            className="absolute inset-0 w-1/2"
            onMouseEnter={() => setHover(Math.max(1, star - 0.5))}
            onClick={() => onChange(Math.max(1, star - 0.5))}
          />
          {/* Right half → X.0 */}
          <span
            className="absolute inset-0 left-1/2 w-1/2"
            onMouseEnter={() => setHover(star)}
            onClick={() => onChange(star)}
          />
        </div>
      ))}
      {active > 0 && (
        <span className="ml-1 self-center text-xs text-white/55">{active.toFixed(1)}</span>
      )}
    </div>
  );
}

export default function AppDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, token } = useAuth();
  const { openAuth } = useOutletContext<{ openAuth: () => void }>();
  const [activeTab, setActiveTab] = useState<Tab>('about');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  // 大きく出しているスクショの番号と、横に払ったかを見るための指の位置
  const [shot, setShot] = useState(0);
  const [touchX, setTouchX] = useState<number | null>(null);
  // 1 枚目が縦長か。読み込んで寸法が分かるまでは null
  const [firstIsPortrait, setFirstIsPortrait] = useState<boolean | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // 管理者でログインしているときだけ入る。どのアプリの数かは projectId で見分ける
  const [adminStats, setAdminStats] = useState<PageViewStats | null>(null);

  // Review form state
  const [newRating, setNewRating] = useState(0);
  const [newContent, setNewContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Review expand state
  const [expandedReviews, setExpandedReviews] = useState<Set<string>>(new Set());

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState(0);
  const [editContent, setEditContent] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Interest state (coming-soon)
  const [interestCount, setInterestCount] = useState(0);
  const [isInterested, setIsInterested] = useState(false);
  const [interestLoading, setInterestLoading] = useState(false);

  // Comment state
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  // Thread (reply) state
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(new Set());
  const [threadReplies, setThreadReplies] = useState<Record<string, ProjectComment[]>>({});
  const [threadLoading, setThreadLoading] = useState<Set<string>>(new Set());
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [replySubmitting, setReplySubmitting] = useState<Set<string>>(new Set());

  const reloadReviews = useCallback(() => {
    if (!id) return;
    fetchReviews(id).then(setReviews).catch(console.error);
  }, [id]);

  const reloadComments = useCallback(() => {
    if (!id) return;
    fetchComments(id).then(setComments).catch(console.error);
  }, [id]);

  const reloadInterest = useCallback(() => {
    if (!id) return;
    fetchInterest(id, token ?? undefined)
      .then((data) => {
        setInterestCount(data.count);
        setIsInterested(data.interested);
      })
      .catch(console.error);
  }, [id, token]);

  useEffect(() => {
    if (!id) return;
    fetchProject(id)
      .then((p) => {
        setProject(p);
        // Always load comments, interests & reviews
        reloadComments();
        reloadInterest();
        reloadReviews();
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
    incrementPageView(id).catch(console.error);
  }, [id, reloadReviews, reloadComments, reloadInterest]);

  // 閲覧数と DL 数は管理者にだけ返る。ほかのログインでは 403 になるので、そのときは何も出さない
  useEffect(() => {
    if (!id || !token) return;
    fetchPageView(id, token).then(setAdminStats).catch(() => {});
  }, [id, token]);

  const handleSubmitReview = async () => {
    if (!id || !token || newRating === 0 || !newContent.trim()) return;
    setSubmitting(true);
    try {
      await createReview(id, { rating: newRating, content: newContent.trim() }, token);
      setNewRating(0);
      setNewContent('');
      reloadReviews();
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (review: Review) => {
    setEditingId(review.id);
    setEditRating(review.rating);
    setEditContent(review.content);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditRating(0);
    setEditContent('');
  };

  const handleSaveEdit = async (reviewId: string) => {
    if (!id || !token || editRating === 0 || !editContent.trim()) return;
    setEditSubmitting(true);
    try {
      await updateReview(id, reviewId, { rating: editRating, content: editContent.trim() }, token);
      setEditingId(null);
      reloadReviews();
    } catch (err) {
      console.error(err);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!id || !token) return;
    try {
      await deleteReview(id, reviewId, token);
      reloadReviews();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleInterest = async () => {
    if (!id || !token) return;
    setInterestLoading(true);
    try {
      if (isInterested) {
        await removeInterest(id, token);
      } else {
        await addInterest(id, token);
      }
      reloadInterest();
    } catch (err) {
      console.error(err);
    } finally {
      setInterestLoading(false);
    }
  };

  const handleSubmitComment = async () => {
    if (!id || !token || !newComment.trim()) return;
    setCommentSubmitting(true);
    try {
      await createComment(id, { content: newComment.trim() }, token);
      setNewComment('');
      reloadComments();
    } catch (err) {
      console.error(err);
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!id || !token) return;
    try {
      await deleteComment(id, commentId, token);
      reloadComments();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleThread = async (commentId: string) => {
    if (expandedThreads.has(commentId)) {
      setExpandedThreads((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
      return;
    }
    // Expand and load replies
    setExpandedThreads((prev) => new Set(prev).add(commentId));
    if (!threadReplies[commentId]) {
      await loadReplies(commentId);
    }
  };

  const loadReplies = async (commentId: string) => {
    if (!id) return;
    setThreadLoading((prev) => new Set(prev).add(commentId));
    try {
      const replies = await fetchReplies(id, commentId);
      setThreadReplies((prev) => ({ ...prev, [commentId]: replies }));
    } catch (err) {
      console.error(err);
    } finally {
      setThreadLoading((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    }
  };

  const handleSubmitReply = async (commentId: string) => {
    if (!id || !token) return;
    const text = (replyTexts[commentId] ?? '').trim();
    if (!text) return;
    setReplySubmitting((prev) => new Set(prev).add(commentId));
    try {
      await createReply(id, commentId, { content: text }, token);
      setReplyTexts((prev) => ({ ...prev, [commentId]: '' }));
      await loadReplies(commentId);
      reloadComments(); // update replyCount
    } catch (err) {
      console.error(err);
    } finally {
      setReplySubmitting((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    }
  };

  const handleDeleteReply = async (commentId: string, replyId: string) => {
    if (!id || !token) return;
    try {
      await deleteComment(id, replyId, token);
      await loadReplies(commentId);
      reloadComments(); // update replyCount
    } catch (err) {
      console.error(err);
    }
  };

  // Lightbox keyboard navigation
  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      const total = project?.screenshots?.length ?? 0;
      if (e.key === 'Escape') setLightboxIndex(null);
      else if (e.key === 'ArrowRight') setLightboxIndex((prev) => (prev !== null && prev < total - 1 ? prev + 1 : prev));
      else if (e.key === 'ArrowLeft') setLightboxIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, project?.screenshots?.length]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060608]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white/60" />
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060608]">
        <div className="text-center">
          <p className="mb-4 text-6xl">🔍</p>
          <h1 className="mb-2 text-2xl font-bold text-white">Not Found</h1>
          <p className="mb-6 text-white/55">このプロダクトは見つかりませんでした</p>
          <Link to="/apps" className="text-sm text-white/75 underline hover:text-white">
            ← アプリ一覧に戻る
          </Link>
        </div>
      </div>
    );
  }

  const status = statusLabel[project.status];
  const avgRating = reviews.length > 0
    ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length
    : 0;

  const myReview = user ? reviews.find((r) => r.userId === user.userId) : null;

  // 数を出すのは、公開すると決めたアプリ(showStats)か、管理者が見ているときだけ
  const stats = token && adminStats?.projectId === project.id
    ? { views: adminStats.count, downloads: adminStats.downloadCount }
    : project.viewCount !== undefined
      ? { views: project.viewCount, downloads: project.downloadCount ?? 0 }
      : null;

  const isComingSoon = project.status === 'coming-soon';
  // Android は MobileAppButtons が出すので、残りだけを Download ボタンに回す
  const otherDownloads = (project.downloads ?? []).filter((dl) => dl.os !== 'android');
  const shots = project.screenshots ?? [];
  // 縦長の素材は説明の横に並べ、横長の素材は上に幅いっぱいで出す。配置は 1 枚目で決め、送っても変えない。
  // 寸法が分かるまでは、スマホアプリなら縦長とみなしておく(読み込み後に配置が動くのを減らす)
  const portrait = shots.length > 0 && (firstIsPortrait ?? project.category === 'mobile');
  const measureFirst = (width: number, height: number) => {
    if (shot === 0 && width > 0) setFirstIsPortrait(height > width);
  };
  const mediaSize = portrait ? 'aspect-[9/16] w-full' : 'h-[60vw] max-h-[560px] min-h-[220px] w-full';
  // 狭い窓の縦長では、画面に重ならないよう枠の外側の余白に置く
  const arrowClass = `absolute top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white/85 backdrop-blur transition hover:bg-black/80 hover:text-white ${
    portrait ? 'md:opacity-0 md:group-hover:opacity-100' : 'sm:opacity-0 sm:group-hover:opacity-100'
  }`;
  // 端まで行ったら反対の端へ回す
  const showShot = (i: number) => setShot((i + shots.length) % shots.length);

  const allTabs: { key: Tab; label: string }[] = isComingSoon
    ? [
        { key: 'about', label: 'About' },
        { key: 'feedback', label: 'Feedback' },
      ]
    : [
        { key: 'about', label: 'About' },
        { key: 'howto', label: 'How to Use' },
        { key: 'reviews', label: 'Reviews' },
        ...(comments.length > 0 ? [{ key: 'feedback' as Tab, label: 'Feedback' }] : []),
      ];
  // 説明や使い方を書いていないアプリでは、空のタブを出さない
  const tabs = allTabs.filter(
    ({ key }) => !(key === 'about' && !project.description) && !(key === 'howto' && !project.howToUse),
  );
  const currentTab = tabs.some(({ key }) => key === activeTab) ? activeTab : tabs[0].key;

  return (
    <div className="relative isolate min-h-screen bg-[#060608] text-white">
      <PageBackground />
      <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-12">
        {/* Back link */}
        <motion.div
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
        >
          <Link
            to="/apps"
            className="inline-flex items-center gap-2 text-sm text-white/55 transition-colors hover:text-white/80"
          >
            ← Apps
          </Link>
        </motion.div>

        {/* 見出し: アイコン・状態・名前。広い窓では右に導線のボタンを並べる */}
        <motion.header
          className="mt-6 flex flex-col gap-6 sm:mt-8 lg:flex-row lg:items-end lg:justify-between"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            {project.icon ? (
              <img src={project.icon} alt="" className="h-16 w-16 shrink-0 rounded-[22%] object-cover sm:h-20 sm:w-20" />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[22%] bg-white/[0.08] text-3xl sm:h-20 sm:w-20">
                {categoryEmoji[project.category]}
              </span>
            )}
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: status.color }}>
                  <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: status.color }} />
                  {status.text}
                </span>
                <span className="font-semibold tracking-[0.08em] text-white/60">{kindLabel(project)}</span>
              </div>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{project.title}</h1>
              <p className="mt-1 text-sm text-white/70 sm:text-base">{project.subtitle}</p>
            </div>
          </div>

          {!isComingSoon ? (
            <div className="flex flex-wrap gap-2 lg:shrink-0 lg:justify-end">
              {project.links.web && (
                <a href={project.links.web} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
                  <ExternalLinkIcon /> Open App
                </a>
              )}
              <MobileAppButtons project={project} />
              {otherDownloads.length > 0 && (
                <div className="min-w-[10rem] flex-1 lg:flex-none">
                  <DownloadButton projectId={project.id} downloads={otherDownloads} />
                </div>
              )}
              {!project.downloads?.length && project.links.download && (
                <a href={project.links.download} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
                  <DownloadIcon /> Download
                </a>
              )}
              {project.links.github && (
                <a
                  href={project.links.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/25 px-5 py-2.5 text-sm font-medium text-white/85 transition-colors hover:border-white/50 hover:text-white lg:flex-none"
                >
                  <GitHubIcon /> GitHub
                </a>
              )}
            </div>
          ) : (
            <button
              onClick={user && token ? handleToggleInterest : openAuth}
              disabled={interestLoading}
              className={`rounded-xl px-6 py-2.5 text-sm font-medium transition-all lg:shrink-0 ${
                isInterested
                  ? 'border border-blue-400/40 bg-blue-400/15 text-blue-300'
                  : 'border border-white/25 text-white/80 hover:border-white/50 hover:text-white'
              }`}
            >
              {isInterested ? '★' : '☆'} 興味あり {interestCount > 0 && `(${interestCount})`}
            </button>
          )}
        </motion.header>

        <motion.div
          className={`mt-8 grid gap-10 ${
            portrait
              ? 'md:grid-cols-[280px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-8 xl:grid-cols-[280px_minmax(0,1fr)_240px] xl:grid-rows-none'
              : 'lg:grid-cols-[minmax(0,1fr)_18rem]'
          }`}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
        >
          {/* ===== スクショ: 1 枚目を大きく。下に全部を小さく並べ、左右で切り替える ===== */}
          {shots.length > 0 && (
            <section className={portrait ? 'md:sticky md:top-20 md:row-span-2 md:self-start xl:row-span-1' : 'lg:col-span-2'}>
              <div
                className={`group relative ${portrait ? 'mx-auto w-[min(66vw,300px)] md:w-full' : ''}`}
                onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
                onTouchEnd={(e) => {
                  if (touchX === null) return;
                  const dx = e.changedTouches[0].clientX - touchX;
                  // 指で横に払ったら前後へ。小さな動きはタップとして扱う
                  if (Math.abs(dx) > 40) showShot(shot + (dx < 0 ? 1 : -1));
                  setTouchX(null);
                }}
              >
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d0f14]">
                {isVideo(shots[shot]) ? (
                  // 動画は音なしで自動再生。操作バーがあるので、押して拡大はしない
                  <video
                    key={shots[shot]}
                    src={shots[shot]}
                    autoPlay
                    muted
                    loop
                    playsInline
                    controls
                    onLoadedMetadata={(e) => measureFirst(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
                    className={`block object-contain ${mediaSize}`}
                  />
                ) : (
                <button
                  type="button"
                  onClick={() => setLightboxIndex(shot)}
                  className={`block cursor-zoom-in ${mediaSize}`}
                  aria-label="拡大して見る"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.img
                      key={shot}
                      src={shots[shot]}
                      alt={`${project.title} の画面 ${shot + 1}`}
                      onLoad={(e) => measureFirst(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
                      className="h-full w-full object-contain"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                    />
                  </AnimatePresence>
                </button>
                )}
                </div>
                {shots.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => showShot(shot - 1)}
                      aria-label="前の画像"
                      className={`${arrowClass} ${portrait ? '-left-12 md:left-3' : 'left-3'}`}
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => showShot(shot + 1)}
                      aria-label="次の画像"
                      className={`${arrowClass} ${portrait ? '-right-12 md:right-3' : 'right-3'}`}
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </button>
                    {/* 縦長では画面に重なるので出さない(位置は下の一覧で分かる) */}
                    {!portrait && (
                      <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs tabular-nums text-white/85 backdrop-blur">
                        {shot + 1} / {shots.length}
                      </span>
                    )}
                  </>
                )}
              </div>
              {shots.length > 1 && (
                <div className={`mt-3 flex gap-2 overflow-x-auto pb-1 ${portrait ? 'justify-center-safe' : ''}`}>
                  {shots.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => showShot(i)}
                      aria-label={`${i + 1} 枚目`}
                      aria-current={i === shot}
                      className={`relative h-16 shrink-0 overflow-hidden rounded-lg border-2 transition sm:h-20 ${
                        i === shot ? 'border-[#60a5fa]' : 'border-transparent opacity-55 hover:opacity-100'
                      }`}
                    >
                      {isVideo(src) ? (
                        <>
                          {/* 頭の 1 コマを小さく出す。中身は選ばれるまで読み込まない */}
                          <video src={`${src}#t=0.5`} muted playsInline preload="metadata" className="h-full w-auto object-cover" />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z" /></svg>
                          </span>
                        </>
                      ) : (
                        <img src={src} alt="" loading="lazy" className="h-full w-auto object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ===== 説明・使い方・レビュー ===== */}
          <div className="min-w-0">
            {/* Tabs */}
            <div className="mb-6 flex gap-1 overflow-x-auto border-b border-white/10">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative shrink-0 px-3 py-2.5 text-sm font-medium transition-all sm:px-4 ${
                    currentTab === tab.key
                      ? 'text-white'
                      : 'text-white/55 hover:text-white/85'
                  }`}
                >
                  {tab.label}
                  {currentTab === tab.key && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-blue-400" />
                  )}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <AnimatePresence mode="wait">
              <motion.div
                key={currentTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
            {currentTab === 'about' && (
              <div className="selectable md-content app-text">
                <Markdown>{project.description}</Markdown>
              </div>
            )}

            {currentTab === 'howto' && (
              <div className="selectable md-content app-text">
                <Markdown>{project.howToUse}</Markdown>
              </div>
            )}

            {currentTab === 'feedback' && (
              <div>
                {/* Comment form */}
                <div className="mb-8 rounded-xl border-l-2 border-blue-400/30 bg-white/[0.04] p-4 sm:p-6">
                  {user && token ? (
                    <div className="space-y-3">
                      <p className="text-sm text-white/65">
                        忌憚ない意見をお待ちしています。匿名なので、思ったことを自由にどうぞ。バグ報告、改善案、要望、感想、何でもOK。
                      </p>
                      <textarea
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        placeholder="期待してます！ / こんな機能がほしい / 気になる点..."
                        rows={3}
                        maxLength={500}
                        className="w-full resize-none rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-white/70 placeholder-white/35 outline-none transition-colors focus:border-white/20"
                      />
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-white/45">{newComment.length}/500</span>
                        <button
                          onClick={handleSubmitComment}
                          disabled={commentSubmitting || !newComment.trim()}
                          className="rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white/70 transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          {commentSubmitting ? '送信中...' : '投稿する'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={openAuth}
                      className="text-sm text-white/65 underline transition-colors hover:text-white/80"
                    >
                      ログインしてフィードバックを投稿
                    </button>
                  )}
                </div>

                {/* Comment list */}
                <div className="space-y-4">
                  {comments.length === 0 && (
                    <p className="py-8 text-center text-sm text-white/45">
                      まだフィードバックはありません。最初の一言を！
                    </p>
                  )}
                  {comments.map((comment, i) => {
                    const replyCount = comment.replyCount ?? 0;
                    const isThreadOpen = expandedThreads.has(comment.id);
                    const replies = threadReplies[comment.id] ?? [];
                    const isLoadingReplies = threadLoading.has(comment.id);
                    const replyText = replyTexts[comment.id] ?? '';
                    const isSubmittingReply = replySubmitting.has(comment.id);

                    return (
                      <motion.div
                        key={comment.id}
                        className="selectable rounded-xl border border-white/10 bg-white/[0.04] p-5"
                        initial={{ opacity: 0, y: 10 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: i * 0.08 }}
                      >
                        {/* Comment header */}
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-base">
                              {comment.userAvatar ? getAvatarEmoji(comment.userAvatar) : comment.userName[0].toUpperCase()}
                            </div>
                            <span className="text-sm font-medium text-white/80">{comment.userName}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            {user && user.userId === comment.userId && (
                              <button
                                onClick={() => handleDeleteComment(comment.id)}
                                className="text-red-400/40 transition-colors hover:text-red-400"
                                title="削除"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                              </button>
                            )}
                            <span className="text-xs text-white/40">{formatDateTime(comment.createdAt)}</span>
                          </div>
                        </div>

                        {/* Comment body */}
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/65">
                          {comment.content}
                        </p>

                        {/* Thread toggle button */}
                        <div className="mt-3">
                          <button
                            onClick={() => handleToggleThread(comment.id)}
                            className="inline-flex items-center gap-1.5 text-xs text-white/55 transition-colors hover:text-white/75"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                            {isThreadOpen ? '返信を閉じる' : `返信 ${replyCount}件`}
                          </button>
                        </div>

                        {/* Thread (replies) */}
                        <AnimatePresence>
                          {isThreadOpen && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2 }}
                              className="overflow-hidden"
                            >
                              <div className="mt-4 border-l-2 border-white/10 pl-4">
                                {/* Loading spinner */}
                                {isLoadingReplies && (
                                  <div className="flex justify-center py-4">
                                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-white/60" />
                                  </div>
                                )}

                                {/* Reply list */}
                                {!isLoadingReplies && replies.length === 0 && (
                                  <p className="py-3 text-xs text-white/45">まだ返信はありません</p>
                                )}
                                {!isLoadingReplies && replies.map((reply) => (
                                  <motion.div
                                    key={reply.id}
                                    className="mb-3 rounded-lg border border-white/[0.08] bg-white/[0.03] p-3"
                                    initial={{ opacity: 0, y: 5 }}
                                    animate={{ opacity: 1, y: 0 }}
                                  >
                                    <div className="mb-1.5 flex items-center justify-between">
                                      <div className="flex items-center gap-2">
                                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-xs">
                                          {reply.userAvatar ? getAvatarEmoji(reply.userAvatar) : reply.userName[0].toUpperCase()}
                                        </div>
                                        <span className="text-xs font-medium text-white/75">{reply.userName}</span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        {user && user.userId === reply.userId && (
                                          <button
                                            onClick={() => handleDeleteReply(comment.id, reply.id)}
                                            className="text-red-400/40 transition-colors hover:text-red-400"
                                            title="削除"
                                          >
                                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                                          </button>
                                        )}
                                        <span className="text-[10px] text-white/40">{formatDateTime(reply.createdAt)}</span>
                                      </div>
                                    </div>
                                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-white/65">
                                      {reply.content}
                                    </p>
                                  </motion.div>
                                ))}

                                {/* Reply input */}
                                {user && token ? (
                                  <div className="mt-3 flex gap-2">
                                    <input
                                      type="text"
                                      value={replyText}
                                      onChange={(e) =>
                                        setReplyTexts((prev) => ({ ...prev, [comment.id]: e.target.value }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                          e.preventDefault();
                                          handleSubmitReply(comment.id);
                                        }
                                      }}
                                      placeholder="返信を入力..."
                                      maxLength={500}
                                      className="flex-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-white/70 placeholder-white/35 outline-none transition-colors focus:border-white/20"
                                    />
                                    <button
                                      onClick={() => handleSubmitReply(comment.id)}
                                      disabled={isSubmittingReply || !replyText.trim()}
                                      className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-30"
                                    >
                                      {isSubmittingReply ? '...' : '送信'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={openAuth}
                                    className="mt-2 text-xs text-white/55 underline transition-colors hover:text-white/75"
                                  >
                                    ログインして返信
                                  </button>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {currentTab === 'reviews' && (
              <div>
                {/* Review summary */}
                <div className="mb-8 flex items-center gap-6 rounded-xl border-l-2 border-blue-400/30 bg-white/[0.04] p-4 sm:p-6">
                  {reviews.length > 0 && (
                    <>
                      <div className="text-center">
                        <div className="text-4xl font-black">{avgRating.toFixed(1)}</div>
                        <StarRating rating={avgRating} />
                        <div className="mt-1 text-xs text-white/45">{reviews.length} reviews</div>
                      </div>
                      <div className="h-16 w-px bg-white/[0.06]" />
                    </>
                  )}
                  {/* Review form or login prompt */}
                  <div className="flex-1">
                    {user && token ? (
                      myReview ? (
                        <p className="text-sm text-white/55">
                          レビュー投稿済みです（下の自分のレビューから編集できます）
                        </p>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <div className="mb-1 text-xs text-white/55">評価</div>
                            <InteractiveStarRating rating={newRating} onChange={setNewRating} />
                          </div>
                          <textarea
                            value={newContent}
                            onChange={(e) => setNewContent(e.target.value)}
                            placeholder="レビューを書く..."
                            rows={2}
                            maxLength={500}
                            className="w-full resize-none rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-white/70 placeholder-white/35 outline-none transition-colors focus:border-white/20"
                          />
                          <div className="text-right text-xs text-white/45">
                            {newContent.length}/500
                          </div>
                          <button
                            onClick={handleSubmitReview}
                            disabled={submitting || newRating === 0 || !newContent.trim()}
                            className="rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white/70 transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            {submitting ? '送信中...' : '投稿する'}
                          </button>
                        </div>
                      )
                    ) : (
                      <button
                        onClick={openAuth}
                        className="text-sm text-white/65 underline transition-colors hover:text-white/80"
                      >
                        ログインしてレビューを投稿
                      </button>
                    )}
                  </div>
                </div>

                {/* Review list */}
                <div className="space-y-4">
                  {reviews.map((review, i) => (
                    <motion.div
                      key={review.id}
                      className="selectable rounded-xl border border-white/10 bg-white/[0.04] p-5"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.08 }}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-base">
                            {review.userAvatar ? getAvatarEmoji(review.userAvatar) : review.userName[0].toUpperCase()}
                          </div>
                          <span className="text-sm font-medium text-white/80">{review.userName}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          {user && user.userId === review.userId && editingId !== review.id && (
                            <>
                              <button
                                onClick={() => handleStartEdit(review)}
                                className="text-blue-400/40 transition-colors hover:text-blue-400"
                                title="編集"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                              </button>
                              <button
                                onClick={() => handleDeleteReview(review.id)}
                                className="text-red-400/40 transition-colors hover:text-red-400"
                                title="削除"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                              </button>
                            </>
                          )}
                          <span className="text-xs text-white/40">{formatDateTime(review.createdAt)}</span>
                        </div>
                      </div>

                      {editingId === review.id ? (
                        <div className="space-y-3">
                          <InteractiveStarRating rating={editRating} onChange={setEditRating} />
                          <textarea
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                            rows={3}
                            maxLength={500}
                            className="w-full resize-none rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-white/70 placeholder-white/35 outline-none transition-colors focus:border-white/20"
                          />
                          <div className="text-right text-xs text-white/45">
                            {editContent.length}/500
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSaveEdit(review.id)}
                              disabled={editSubmitting || editRating === 0 || !editContent.trim()}
                              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              {editSubmitting ? '保存中...' : '保存'}
                            </button>
                            <button
                              onClick={handleCancelEdit}
                              className="rounded-lg px-3 py-1.5 text-xs text-white/55 transition-colors hover:text-white/75"
                            >
                              キャンセル
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <StarRating rating={review.rating} />
                          <div className="mt-3">
                            <p className={`text-sm leading-relaxed text-white/65 whitespace-pre-wrap ${
                              !expandedReviews.has(review.id) ? 'line-clamp-3' : ''
                            }`}>
                              {review.content}
                            </p>
                            {review.content.length > 100 && (
                              <button
                                onClick={() => setExpandedReviews(prev => {
                                  const next = new Set(prev);
                                  if (next.has(review.id)) next.delete(review.id);
                                  else next.add(review.id);
                                  return next;
                                })}
                                className="mt-1 text-xs text-white/55 hover:text-white/75"
                              >
                                {expandedReviews.has(review.id) ? '閉じる' : 'もっと見る'}
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
            </AnimatePresence>
          </div>

          {/* ===== 情報。広い窓では右端、狭い窓では本文の下に回る ===== */}
          <aside className={portrait ? 'md:col-start-2 xl:col-start-auto' : ''}>
            <div className="space-y-4 lg:sticky lg:top-20">
              <div className="rounded-xl border border-white/10 bg-[#0d0f14]/80 p-5 backdrop-blur-md">
                <dl className="space-y-3 text-sm">
                  {!isComingSoon && reviews.length > 0 && (
                    <div className="flex items-center justify-between">
                      <dt className="text-white/55">評価</dt>
                      <dd className="flex items-center gap-1.5">
                        <StarRating rating={avgRating} />
                        <span className="text-white/85">{avgRating.toFixed(1)}</span>
                      </dd>
                    </div>
                  )}
                  {interestCount > 0 && !isComingSoon && (
                    <div className="flex items-center justify-between">
                      <dt className="text-white/55">興味あり</dt>
                      <dd className="text-blue-300">{interestCount}人</dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <dt className="text-white/55">対応</dt>
                    <dd className="flex gap-1.5">
                      {project.platform.map((p) => (
                        <span key={p} className="rounded bg-white/[0.08] px-2 py-0.5 text-xs text-white/85">{p}</span>
                      ))}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-white/55">更新</dt>
                    <dd className="tabular-nums text-white/85">{project.updatedAt}</dd>
                  </div>
                  {stats && (
                    <>
                      <div className="flex items-center justify-between">
                        <dt className="text-white/55">閲覧</dt>
                        <dd className="tabular-nums text-white/85">{stats.views.toLocaleString()}</dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-white/55">ダウンロード</dt>
                        <dd className="tabular-nums text-white/85">{stats.downloads.toLocaleString()}</dd>
                      </div>
                      {!project.showStats && (
                        <p className="text-right text-[11px] text-white/45">🔒 閲覧とダウンロードは管理者だけに表示</p>
                      )}
                    </>
                  )}
                </dl>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0d0f14]/80 p-5 backdrop-blur-md">
                <div className="mb-3 text-xs font-semibold text-white/60">技術</div>
                <div className="flex flex-wrap gap-1.5">
                  {project.tags.map((tag) => (
                    <span key={tag} className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs text-white/80">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <Link
                to={`/devlog?app=${project.id}`}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0d0f14]/80 px-5 py-4 text-sm text-white/85 backdrop-blur-md transition-colors hover:border-white/30 hover:text-white"
              >
                開発ログを見る
                <span className="text-white/50">→</span>
              </Link>
            </div>
          </aside>
        </motion.div>
      </div>

      {/* Screenshot lightbox */}
      <AnimatePresence>
        {lightboxIndex !== null && project?.screenshots && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxIndex(null)}
          >
            {/* Close button */}
            <button
              className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-2 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
              onClick={() => setLightboxIndex(null)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>

            {/* Prev button */}
            {lightboxIndex > 0 && (
              <button
                className="absolute left-4 z-10 rounded-full bg-white/10 p-3 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
                onClick={(e) => { e.stopPropagation(); setLightboxIndex(lightboxIndex - 1); }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
              </button>
            )}

            {/* Image */}
            {isVideo(project.screenshots[lightboxIndex]) ? (
              <video
                key={lightboxIndex}
                src={project.screenshots[lightboxIndex]}
                autoPlay
                muted
                loop
                playsInline
                controls
                className="max-h-[85vh] max-w-[90vw] rounded-xl"
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
            <motion.img
              key={lightboxIndex}
              src={project.screenshots[lightboxIndex]}
              alt=""
              className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            />
            )}

            {/* Next button */}
            {lightboxIndex < project.screenshots.length - 1 && (
              <button
                className="absolute right-4 z-10 rounded-full bg-white/10 p-3 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
                onClick={(e) => { e.stopPropagation(); setLightboxIndex(lightboxIndex + 1); }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
              </button>
            )}

            {/* Counter */}
            <div className="absolute bottom-4 text-xs text-white/55">
              {lightboxIndex + 1} / {project.screenshots.length}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
