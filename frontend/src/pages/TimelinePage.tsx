import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProjects } from '@/lib/api';
import {
  addDays,
  assignLanes,
  dateRange,
  dayDiff,
  fetchActivity,
  goalStatus,
  toStreaks,
  type Activity,
  type GoalState,
} from '@/lib/activity';
import { localToday } from '@/lib/devlogActivity';
import { fetchPostIndex, type PostMeta } from '@/lib/posts';
import { categoryEmoji } from '@/data/mockProjects';
import type { Project } from '../../../shared/src/types';
import PageBackground from '@/components/PageBackground';

// 表の左端(コミットを集め始めた日)。右は今日から FUTURE_DAYS 日先まで。未来は目標を置くための余白
const START = '2025-01-01';
const FUTURE_DAYS = 45;
// 1 日の幅(px)。日付の数字と曜日が入る
const CELL = 34;
// 左のアプリの列。狭い画面ではアイコンだけにして、日付の側に幅を回す
const LEFT_WIDTH = 224;
const LEFT_WIDTH_NARROW = 60;
const NARROW_QUERY = '(max-width: 639px)';
// 目標のバー 1 段と、コミットの行の高さ。コミットの行は、上に注目の札を載せる余白を取る
const PLAN_LANE = 40;
const ACTUAL_ROW = 64;
const BAR_HEIGHT = 28;
const ACTUAL_BAR_TOP = 26;
const HIGHLIGHT_TAG_HEIGHT = 20;
const HIGHLIGHT_TAG_MAX = 240;
// 注目(リリース・大きな機能)の色。青(コミット)と赤(遅れ)のどちらとも混ざらない色にする
const HIGHLIGHT = '#fbbf24';
const HIGHLIGHT_BG = 'rgba(251,191,36,0.16)';
// 作業の空きがこの日数までなら、ひと続きのバーにまとめる(土日を挟んでも切らない)
const STREAK_MAX_GAP = 2;
// 開いたとき、今日の列を表の幅のどのあたりに置くか(右に目標が見える位置)
const TODAY_POSITION = 0.7;
// 日付の見出しを止める位置(サイト上部のナビの高さ)
const SITE_HEADER_HEIGHT = 57;
// 見えている範囲の外にも記録がある行の、左右の端に出す淡い光
const EDGE_WIDTH = 36;
const EDGE_COLOR = 'rgba(147,197,253,0.26)';

const PANEL_BG = '#0b0c10';
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

// コミット: 1 色の濃淡で量を表す。段の境目はコミット件数
const LEVELS = [
  { min: 10, color: 'rgb(96,165,250)', label: '10+' },
  { min: 6, color: 'rgba(96,165,250,0.78)', label: '6〜9' },
  { min: 3, color: 'rgba(96,165,250,0.55)', label: '3〜5' },
  { min: 1, color: 'rgba(96,165,250,0.34)', label: '1〜2' },
];
const levelColor = (count: number) => LEVELS.find((l) => count >= l.min)?.color;

// 目標: 状態ごとの見た目。赤は期限を過ぎたものにだけ使う
const GOAL_STYLE: Record<GoalState, { border: string; background: string; dashed?: boolean }> = {
  planned: { border: 'rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.05)', dashed: true },
  active: { border: 'rgba(255,255,255,0.9)', background: 'rgba(255,255,255,0.14)' },
  overdue: { border: '#f87171', background: 'rgba(248,113,113,0.16)' },
  done: { border: 'rgba(255,255,255,0.45)', background: 'rgba(255,255,255,0.1)' },
  'done-late': { border: 'rgba(255,255,255,0.45)', background: 'rgba(255,255,255,0.1)' },
};
// 目標の文を、バーの左右の端からどれだけ離すか(左の余白 8px と右の余白の合計)
const GOAL_LABEL_INSET = 24;
const LATE_TAIL ='repeating-linear-gradient(135deg, rgba(248,113,113,0.5) 0 4px, rgba(248,113,113,0.15) 4px 8px)';

const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** 作業のあった日を押したときに出す吹き出し。どのアプリのどの日か、と出す位置(画面座標) */
interface Pick {
  project: Project;
  date: string;
  count: number;
  logs: PostMeta[];
  x: number;
  y: number;
}

function useIsNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

export default function TimelinePage() {
  const narrow = useIsNarrow();
  const leftWidth = narrow ? LEFT_WIDTH_NARROW : LEFT_WIDTH;
  const [projects, setProjects] = useState<Project[]>([]);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [posts, setPosts] = useState<PostMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const edgeFrame = useRef(0);
  const [pick, setPick] = useState<Pick | null>(null);

  // 端の光は、横スクロールのたびに表全体を描き直さないよう DOM を直接切り替える
  const updateEdges = useCallback(() => {
    cancelAnimationFrame(edgeFrame.current);
    edgeFrame.current = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      const viewLeft = el.scrollLeft;
      const viewRight = viewLeft + el.clientWidth - leftWidth;
      el.querySelectorAll<HTMLElement>('[data-edge]').forEach((edge) => {
        const beyond =
          edge.dataset.edge === 'left' ? Number(edge.dataset.first) < viewLeft - 1 : Number(edge.dataset.last) > viewRight + 1;
        edge.style.opacity = beyond ? '1' : '0';
      });
      // 目標の文は、バーの見えている残りに収まる幅で切る(収まらないと sticky が文の頭を押し戻して欠ける)
      el.querySelectorAll<HTMLElement>('[data-goal-label]').forEach((label) => {
        const start = Math.max(Number(label.dataset.start), viewLeft);
        label.style.maxWidth = `${Math.max(0, Number(label.dataset.end) - start - GOAL_LABEL_INSET)}px`;
      });
    });
  }, [leftWidth]);

  // 見出しと本体は別のスクロール領域なので、横の位置を揃える
  const syncScroll = (source: HTMLDivElement, target: HTMLDivElement | null) => {
    if (target && target.scrollLeft !== source.scrollLeft) target.scrollLeft = source.scrollLeft;
    updateEdges();
  };

  useEffect(() => {
    window.addEventListener('resize', updateEdges);
    return () => {
      window.removeEventListener('resize', updateEdges);
      cancelAnimationFrame(edgeFrame.current);
    };
  }, [updateEdges]);

  // 吹き出しは、外を押す・Esc・スクロールで閉じる
  useEffect(() => {
    if (!pick) return;
    const close = () => setPick(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-popover]')) close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pick]);

  useEffect(() => {
    // どれかが取れなくても、残りで出せるところまで出す
    Promise.allSettled([fetchProjects(), fetchActivity(), fetchPostIndex()])
      .then(([p, a, l]) => {
        if (p.status === 'fulfilled') setProjects(p.value);
        if (a.status === 'fulfilled') setActivity(a.value);
        if (l.status === 'fulfilled') setPosts(l.value);
      })
      .finally(() => setLoading(false));
  }, []);

  const today = localToday();
  const from = START;
  const to = addDays(today, FUTURE_DAYS);
  const dates = useMemo(() => dateRange(from, to), [from, to]);
  const lastIndex = dates.length - 1;
  const gridWidth = dates.length * CELL;
  const todayIndex = dayDiff(from, today);

  /** 期間 [start, end] を、表の中の左端と幅(px)に直す。表の外なら null */
  function span(start: string, end: string): { left: number; width: number } | null {
    const a = Math.max(0, dayDiff(from, start));
    const b = Math.min(lastIndex, dayDiff(from, end));
    return a > b ? null : { left: a * CELL, width: (b - a + 1) * CELL };
  }

  // 月の見出し。月ごとに、表の中での幅を持つ
  const months = useMemo(() => {
    const list: { key: string; label: string; days: number }[] = [];
    for (const date of dates) {
      const key = date.slice(0, 7);
      const last = list.at(-1);
      if (last?.key === key) last.days += 1;
      else list.push({ key, label: `${key.slice(0, 4)}年${Number(key.slice(5))}月`, days: 1 });
    }
    return list;
  }, [dates]);

  const rows = useMemo(() => {
    const goals = activity?.goals ?? [];
    return projects
      .map((project) => {
        const days = activity?.apps[project.id] ?? {};
        const own = goals.filter((g) => g.project === project.id);
        // 遅れている目標は、終えた日か今日までバーが伸びる。段はその伸びた先まで含めて分ける
        const lanes = assignLanes(
          own.map((g) => ({ start: g.start, end: [g.due, g.done ?? (today > g.due ? today : g.due)].sort().at(-1)! })),
        );
        const logs = posts.filter((post) => post.projects.includes(project.id));
        const logsByDate = new Map<string, PostMeta[]>();
        for (const log of logs) logsByDate.set(log.date, [...(logsByDate.get(log.date) ?? []), log]);
        const last = Object.keys(days).sort().at(-1) ?? '';
        // 目標とコミットを合わせた、この行の最初と最後の日
        const points = [
          ...Object.keys(days),
          ...own.flatMap((g) => [g.start, g.due, g.done ?? (today > g.due ? today : g.due)]),
        ].sort();
        const extent = points.length > 0 ? { first: points[0], last: points[points.length - 1] } : null;
        // 注目の印の付いたログ。古い順(札の幅を、次の札の手前までに収めるため)
        const highlights = logs.filter((log) => log.highlight).sort((a, b) => a.date.localeCompare(b.date));
        return { project, days, goals: own, lanes, laneCount: Math.max(1, ...lanes.map((l) => l + 1)), logs, logsByDate, highlights, last, extent };
      })
      // 目標のあるアプリ、次に最近動いたアプリを上に
      .sort((a, b) => b.goals.length - a.goals.length || b.last.localeCompare(a.last) || a.project.title.localeCompare(b.project.title));
  }, [projects, activity, posts, today]);

  // 開いたときは今日のあたりを見せる
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollLeft = leftWidth + todayIndex * CELL - el.clientWidth * TODAY_POSITION;
    if (headRef.current) headRef.current.scrollLeft = el.scrollLeft;
    updateEdges();
  }, [rows, loading, todayIndex, leftWidth, updateEdges]);

  return (
    <div className="relative isolate min-h-screen bg-[#060608] text-white">
      <PageBackground />
      <div className={`mx-auto max-w-6xl ${narrow ? 'px-3 py-12' : 'px-6 py-20'}`}>
        <h1 className={`font-black tracking-tight ${narrow ? 'mb-6 px-1 text-4xl' : 'mb-10 text-5xl md:text-6xl'}`}>Timeline</h1>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white/60" />
          </div>
        ) : rows.length === 0 || !activity ? (
          <p className="py-20 text-center text-white/40">準備中</p>
        ) : (
          <>
            <div
              className="rounded-2xl border border-white/[0.12] backdrop-blur-md"
              style={{ background: 'rgba(11,12,16,0.8)' }}
            >
              {/* 見出し: 月 / 曜日と日。縦に長くなっても日付が見えるよう、ナビの下に止める */}
              <div
                ref={headRef}
                onScroll={(e) => syncScroll(e.currentTarget, scrollRef.current)}
                className="sticky z-30 overflow-x-auto rounded-t-2xl border-b border-white/[0.12] [&::-webkit-scrollbar]:hidden"
                style={{ top: SITE_HEADER_HEIGHT, background: PANEL_BG, scrollbarWidth: 'none' }}
              >
                <div className="flex" style={{ width: leftWidth + gridWidth }}>
                  <div className="sticky left-0 z-20 shrink-0 border-r border-white/[0.12]" style={{ width: leftWidth, background: PANEL_BG }} />
                  <div>
                    <div className="flex border-b border-white/[0.08]">
                      {months.map((month) => (
                        <div
                          key={month.key}
                          className="shrink-0 whitespace-nowrap border-l border-white/25 py-2 pl-2.5 text-sm font-semibold text-white/80 first:border-l-0"
                          style={{ width: month.days * CELL }}
                        >
                          {/* 月の頭が左の列に隠れても、月の名前は見えるところに留める */}
                          {month.days >= 3 && (
                            <span className="sticky inline-block" style={{ left: leftWidth + 10 }}>
                              {month.label}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="flex">
                      {dates.map((date) => {
                        const dow = dayOfWeek(date);
                        const isToday = date === today;
                        const tone = isToday ? 'text-[#0b0c10]' : dow === 0 ? 'text-red-300/70' : dow === 6 ? 'text-sky-300/70' : 'text-white/45';
                        return (
                          <div
                            key={date}
                            className={`shrink-0 py-1.5 text-center text-[11px] leading-[1.35] ${tone} ${isToday ? 'rounded-md bg-white font-bold' : ''}`}
                            style={{ width: CELL }}
                          >
                            <div>{WEEKDAYS[dow]}</div>
                            <div className="text-sm font-medium">{Number(date.slice(8, 10))}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div
                ref={scrollRef}
                onScroll={(e) => syncScroll(e.currentTarget, headRef.current)}
                className="overflow-x-auto rounded-b-2xl"
              >
              <div style={{ width: leftWidth + gridWidth }}>
                {/* 本体 */}
                <div className="relative">
                  {/* 列の地: 土日・月の境・今日 */}
                  <div className="pointer-events-none absolute inset-y-0 flex" style={{ left: leftWidth, width: gridWidth }} aria-hidden>
                    {dates.map((date) => {
                      const dow = dayOfWeek(date);
                      const background =
                        date === today ? 'rgba(255,255,255,0.1)' : dow === 0 || dow === 6 ? 'rgba(255,255,255,0.03)' : undefined;
                      return (
                        <div
                          key={date}
                          className={`shrink-0 border-l ${date.endsWith('-01') ? 'border-white/25' : 'border-white/[0.04]'}`}
                          style={{ width: CELL, background }}
                        />
                      );
                    })}
                  </div>

                  {rows.map(({ project, days, goals, lanes, laneCount, logsByDate, highlights, extent }) => {
                    // 目標の無いアプリには、目標の段を作らない
                    const planHeight = goals.length > 0 ? laneCount * PLAN_LANE + 6 : 0;
                    return (
                      <div key={project.id} className="flex border-b border-white/[0.08] last:border-b-0">
                        {/* 左: アプリのアイコンと名前。狭い画面ではアイコンだけ */}
                        <div
                          className="sticky left-0 z-20 flex shrink-0 border-r border-white/[0.12]"
                          style={{ width: leftWidth, background: PANEL_BG }}
                        >
                          <Link
                            to={`/apps/${project.id}`}
                            aria-label={narrow ? project.title : undefined}
                            className={`flex min-w-0 flex-1 items-center text-white/85 transition-colors hover:text-white ${narrow ? 'justify-center' : 'gap-3 pl-4 pr-3'}`}
                          >
                            {project.icon ? (
                              <img
                                src={project.icon}
                                alt=""
                                className={`shrink-0 rounded-[22%] object-cover ${narrow ? 'h-9 w-9' : 'h-11 w-11'}`}
                                loading="lazy"
                              />
                            ) : (
                              <span className={`shrink-0 ${narrow ? 'text-2xl' : 'text-3xl'}`}>{categoryEmoji[project.category]}</span>
                            )}
                            {!narrow && <span className="truncate text-sm font-semibold">{project.title}</span>}
                          </Link>
                        </div>

                        <div className="relative" style={{ width: gridWidth }}>
                          {/* 見えている範囲の外にも記録があれば、その側の端を淡く光らせる */}
                          {extent && (
                            <div className="pointer-events-none absolute inset-0 z-10 flex justify-between" aria-hidden>
                              <div
                                data-edge="left"
                                data-first={Math.max(0, dayDiff(from, extent.first)) * CELL}
                                className="sticky h-full transition-opacity duration-200"
                                style={{ left: leftWidth, width: EDGE_WIDTH, opacity: 0, background: `linear-gradient(to right, ${EDGE_COLOR}, transparent)` }}
                              />
                              <div
                                data-edge="right"
                                data-last={(Math.min(lastIndex, dayDiff(from, extent.last)) + 1) * CELL}
                                className="sticky h-full transition-opacity duration-200"
                                style={{ right: 0, width: EDGE_WIDTH, opacity: 0, background: `linear-gradient(to left, ${EDGE_COLOR}, transparent)` }}
                              />
                            </div>
                          )}

                          {/* 目標: 着手日から期限までの枠のバー。中に目標の文を書く */}
                          {goals.length > 0 && (
                          <div className="relative border-b border-dashed border-white/[0.06]" style={{ height: planHeight }}>
                            {goals.map((goal, i) => {
                              const status = goalStatus(goal, today);
                              const look = GOAL_STYLE[status.state];
                              const bar = span(goal.start, goal.due);
                              // 期限を過ぎたぶんは、赤い斜線で後ろに伸ばす
                              const tail = status.lateDays > 0 ? span(addDays(goal.due, 1), goal.done ?? today) : null;
                              const whole = status.lateDays > 0 ? span(goal.start, goal.done ?? today) : bar;
                              const top = 3 + lanes[i] * PLAN_LANE + (PLAN_LANE - BAR_HEIGHT) / 2;
                              const label = `${goal.title}(${shortDate(goal.start)}〜${shortDate(goal.due)} / ${status.text})`;
                              return (
                                <div key={`${goal.start}-${goal.title}`}>
                                  {bar && (
                                    <div
                                      title={label}
                                      className="absolute rounded-md"
                                      style={{
                                        ...bar,
                                        top,
                                        height: BAR_HEIGHT,
                                        border: `1.5px ${look.dashed ? 'dashed' : 'solid'} ${look.border}`,
                                        background: look.background,
                                      }}
                                    />
                                  )}
                                  {tail && (
                                    <div
                                      title={label}
                                      className="absolute rounded-r-md"
                                      style={{ ...tail, top: top + 3, height: BAR_HEIGHT - 6, background: LATE_TAIL }}
                                    />
                                  )}
                                  {whole && (
                                    // 目標の文は、遅れた分まで含めたバー全体に載せ、頭が左に隠れても左端に留める。
                                    // overflow: clip は(hidden と違って)スクロール領域を作らないので、sticky が表に効く
                                    <div
                                      className="pointer-events-none absolute flex items-center px-2"
                                      style={{ ...whole, top, height: BAR_HEIGHT, overflow: 'clip' }}
                                    >
                                      <span
                                        data-goal-label
                                        data-start={whole.left}
                                        data-end={whole.left + whole.width}
                                        className="sticky truncate rounded px-1 text-[11px] font-medium text-white/90"
                                        style={{ left: leftWidth + 8, background: 'rgba(11,12,16,0.7)' }}
                                      >
                                        {goal.title}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          )}

                          {/* コミット: ひと続きの作業を 1 本のバーにし、中を日ごとの件数で塗る */}
                          <div className="relative" style={{ height: ACTUAL_ROW }}>
                            {/* 注目(リリース・大きな機能): その日の上に札を立てる。押すとその日の吹き出し */}
                            {highlights.map((log, i) => {
                              const index = dayDiff(from, log.date);
                              if (index < 0 || index > lastIndex) return null;
                              const next = highlights[i + 1];
                              const room = next ? (dayDiff(log.date, next.date)) * CELL - 4 : HIGHLIGHT_TAG_MAX;
                              return (
                                <button
                                  key={log.slug}
                                  type="button"
                                  title={`${shortDate(log.date)} ${log.highlight}`}
                                  onClick={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const dayLogs = logsByDate.get(log.date) ?? [];
                                    setPick({ project, date: log.date, count: days[log.date] ?? 0, logs: dayLogs, x: rect.left + CELL / 2, y: rect.bottom + BAR_HEIGHT });
                                  }}
                                  className="absolute flex items-center gap-1 overflow-hidden whitespace-nowrap rounded-[5px] px-1.5 text-[11px] font-semibold outline-none transition-[filter] hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white/70"
                                  style={{
                                    left: index * CELL + 2,
                                    top: 3,
                                    height: HIGHLIGHT_TAG_HEIGHT,
                                    maxWidth: Math.min(room, HIGHLIGHT_TAG_MAX),
                                    color: HIGHLIGHT,
                                    background: HIGHLIGHT_BG,
                                    boxShadow: `inset 0 0 0 1px ${HIGHLIGHT}80`,
                                  }}
                                >
                                  <span aria-hidden>★</span>
                                  <span className="truncate">{log.highlight}</span>
                                </button>
                              );
                            })}
                            {toStreaks(days, STREAK_MAX_GAP).map((streak) => {
                              const bar = span(streak.start, streak.end);
                              if (!bar) return null;
                              const first = Math.max(0, dayDiff(from, streak.start));
                              const title = `${shortDate(streak.start)}〜${shortDate(streak.end)}: 作業 ${streak.workDays} 日 / ${streak.commits} コミット`;
                              return (
                                <div
                                  key={streak.start}
                                  title={title}
                                  className="absolute flex overflow-hidden rounded-md"
                                  style={{
                                    ...bar,
                                    top: ACTUAL_BAR_TOP,
                                    height: BAR_HEIGHT,
                                    background: 'rgba(96,165,250,0.14)',
                                    boxShadow: 'inset 0 0 0 1px rgba(96,165,250,0.35)',
                                  }}
                                >
                                  {Array.from({ length: bar.width / CELL }, (_, i) => {
                                    const date = dates[first + i];
                                    const count = days[date] ?? 0;
                                    const dayLogs = logsByDate.get(date) ?? [];
                                    if (count === 0 && dayLogs.length === 0) {
                                      return <div key={date} title={title} className="shrink-0" style={{ width: CELL }} />;
                                    }
                                    // 作業のあった日は押せる。その日にやったことを吹き出しで出す
                                    const highlighted = dayLogs.some((log) => log.highlight);
                                    return (
                                      <button
                                        key={date}
                                        type="button"
                                        aria-label={`${shortDate(date)} にやったこと`}
                                        onClick={(e) => {
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          setPick({ project, date, count, logs: dayLogs, x: rect.left + rect.width / 2, y: rect.bottom });
                                        }}
                                        className="relative flex shrink-0 items-center justify-center outline-none transition-[filter] hover:brightness-150 focus-visible:ring-2 focus-visible:ring-white/70"
                                        style={{
                                          width: CELL,
                                          background: levelColor(count),
                                          boxShadow: highlighted ? `inset 0 0 0 2px ${HIGHLIGHT}` : undefined,
                                        }}
                                      >
                                        {/* ログのある日は白い点。注目の日は札と同じ色の星 */}
                                        {highlighted ? (
                                          <span className="text-[13px] leading-none" style={{ color: HIGHLIGHT }} aria-hidden>★</span>
                                        ) : (
                                          dayLogs.length > 0 && <span className="h-2 w-2 rounded-full bg-white/90" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              </div>
            </div>

            {/* 凡例 */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/55">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-6 rounded-[4px] border-[1.5px] border-white/90 bg-white/15" />
                目標(着手〜期限)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-6 rounded-[4px]" style={{ background: LATE_TAIL }} />
                期限を過ぎた分
              </span>
              <span className="flex items-center gap-1.5">
                コミット数
                {[...LEVELS].reverse().map((level) => (
                  <span key={level.label} className="flex items-center gap-1">
                    <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: level.color }} />
                    {level.label}
                  </span>
                ))}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-white" />
                ログあり(日を押すと、その日にやったことが出る)
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-flex h-4 items-center rounded-[4px] px-1 text-[10px] font-semibold"
                  style={{ color: HIGHLIGHT, background: HIGHLIGHT_BG, boxShadow: `inset 0 0 0 1px ${HIGHLIGHT}80` }}
                >
                  ★
                </span>
                リリース・大きな機能
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-6 rounded-[3px]" style={{ background: `linear-gradient(to right, ${EDGE_COLOR}, transparent)` }} />
                端の光: その先にも記録あり
              </span>
              {activity.updatedAt && <span className="ml-auto text-white/35">{shortDate(activity.updatedAt)} 時点</span>}
            </div>

            {pick && <DayPopover pick={pick} />}
          </>
        )}
      </div>
    </div>
  );
}

const POPOVER_WIDTH = 300;

/** 押した日の下に出す吹き出し。ログのタイトルを押すと、その日のログを開く */
function DayPopover({ pick }: { pick: Pick }) {
  // 画面の端からはみ出さないよう、左右を詰める
  const left = Math.min(Math.max(12, pick.x - POPOVER_WIDTH / 2), window.innerWidth - POPOVER_WIDTH - 12);
  const weekday = WEEKDAYS[dayOfWeek(pick.date)];
  return (
    <div
      data-popover
      role="dialog"
      aria-label={`${pick.project.title} ${shortDate(pick.date)}`}
      className="fixed z-50 rounded-xl border border-white/15 bg-[#12141a]/95 p-4 shadow-2xl backdrop-blur-md"
      style={{ left, top: pick.y + 8, width: POPOVER_WIDTH }}
    >
      <div className="mb-3 flex items-center gap-2.5">
        {pick.project.icon && <img src={pick.project.icon} alt="" className="h-7 w-7 rounded-[22%] object-cover" />}
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white/90">{pick.project.title}</div>
          <div className="text-xs text-white/50">
            {pick.date.slice(0, 4)}/{shortDate(pick.date)}({weekday}){pick.count > 0 && ` · ${pick.count} コミット`}
          </div>
        </div>
      </div>
      {pick.logs.length > 0 ? (
        <ul className="space-y-1.5">
          {pick.logs.map((log) => (
            <li key={log.slug}>
              <Link
                to={`/devlog/${log.slug}`}
                className="group flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 transition-colors hover:border-white/30 hover:bg-white/[0.08]"
              >
                <span className="min-w-0 flex-1">
                  {log.highlight && (
                    <span className="mb-1 block text-[11px] font-semibold" style={{ color: HIGHLIGHT }}>
                      ★ {log.highlight}
                    </span>
                  )}
                  <span className="block text-sm font-medium leading-snug text-white/90">{log.title}</span>
                </span>
                <span className="shrink-0 text-white/40 transition-colors group-hover:text-white/80">→</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-white/45">この日のログはまだありません</p>
      )}
    </div>
  );
}
