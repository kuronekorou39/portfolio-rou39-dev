import { describe, expect, it } from 'vitest';
import { compareRecommended } from './projectOrder';

describe('compareRecommended', () => {
  it('priority の小さい順に並べ、未指定は後ろで id 順、公開前と終了したものは最後に送る', () => {
    const projects = [
      { id: 'ended', status: 'archived', priority: 1 },
      { id: 'b-none', status: 'active' },
      { id: 'soon', status: 'coming-soon', priority: 2 },
      { id: 'second', status: 'development', priority: 5 },
      { id: 'a-none', status: 'active' },
      { id: 'first', status: 'active', priority: 3 },
    ] as const;
    expect([...projects].sort(compareRecommended).map((p) => p.id)).toEqual(['first', 'second', 'a-none', 'b-none', 'soon', 'ended']);
  });
});
