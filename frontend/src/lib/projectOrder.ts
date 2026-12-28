import type { Project } from '../../../shared/src/types';

// coming-soon と archived は、どの並びでも後ろへ送る
const STATUS_RANK: Record<string, number> = {
  active: 0,
  development: 0,
  'coming-soon': 1,
  archived: 2,
};

export function compareStatus(a: Pick<Project, 'status'>, b: Pick<Project, 'status'>): number {
  return (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
}

/** おすすめ順。data/projects.json の priority が小さいほど上で、未指定は後ろ。Apps とタイムラインで使う */
export function compareRecommended(
  a: Pick<Project, 'id' | 'status' | 'priority'>,
  b: Pick<Project, 'id' | 'status' | 'priority'>,
): number {
  // 両方とも未指定だと Infinity - Infinity が NaN になるので、|| で id の比較へ落とす
  return compareStatus(a, b) || (a.priority ?? Infinity) - (b.priority ?? Infinity) || a.id.localeCompare(b.id);
}
