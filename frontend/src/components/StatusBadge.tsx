import { statusLabel } from '@/data/mockProjects';
import type { Project } from '../../../shared/src/types';

/** 名前の後ろに付ける状態の札。公開中(active)がふつうなので、それ以外のときだけ出す */
export default function StatusBadge({ status }: { status: Project['status'] }) {
  if (status === 'active') return null;
  const { text, color } = statusLabel[status];
  return (
    <span
      className="inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold uppercase leading-normal tracking-wider"
      style={{ color, background: `${color}26` }}
    >
      {text}
    </span>
  );
}
