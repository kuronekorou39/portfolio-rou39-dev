/**
 * アプリのレビューとコメントを運営側から消すための道具。サイトへのログインは要らない。
 *
 *   npm run reviews                      # 全アプリのレビューとコメントを一覧にする
 *   npm run reviews -- delete <id...>    # 一覧に出た id のものを消す(元に戻せない)。コメントは返信ごと消す
 *
 * 一覧は公開 API から読む。手元の AWS 権限は 2 つのテーブルに届かないので、
 * 削除は GitHub Actions(.github/workflows/delete-reviews.yml)に頼む。前提は gh でログイン済みであること。
 * Actions の中では `apply` で呼ばれ、DynamoDB から実際に消す。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const API = 'https://rou39.com/api';
const REGION = 'ap-northeast-1';
const WORKFLOW = 'delete-reviews.yml';
const TABLES = { review: 'portfolio-reviews', comment: 'portfolio-comments' };
// 種類 / アプリの id / レビューかコメントの id
const TARGET = /^(review|comment)\/([a-z0-9-]+)\/([0-9a-f-]{36})$/;

async function get(path) {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`${path} を読めない (${res.status})`);
  return res.json();
}

/** レビューとコメントを 1 つの配列で返す。コメントには返信を replies として付ける */
async function listAll() {
  const projects = JSON.parse(readFileSync(new URL('../../data/projects.json', import.meta.url), 'utf8'));
  const lists = await Promise.all(
    projects.map(async ({ id }) => {
      const [reviews, comments] = await Promise.all([get(`/reviews/${id}`), get(`/comments/${id}`)]);
      const withReplies = await Promise.all(
        comments.map(async (c) => ({ ...c, kind: 'comment', replies: await get(`/comments/${id}/${c.id}/replies`) })),
      );
      return [...reviews.map((r) => ({ ...r, kind: 'review', replies: [] })), ...withReplies];
    }),
  );
  return lists.flat();
}

function printLine(item, label) {
  const text = item.content.replace(/\s+/g, ' ');
  console.log(`${item.id}  ${item.projectId}  ${label}  ${item.createdAt.slice(0, 10)}  ${text.length > 40 ? `${text.slice(0, 40)}…` : text}`);
}

function print(items) {
  for (const item of items) {
    printLine(item, item.kind === 'review' ? `レビュー ★${item.rating}` : 'コメント');
    for (const reply of item.replies) printLine(reply, '└ 返信');
  }
}

/** 手元から: id が実在することを確かめて、Actions に削除を頼む */
async function requestDelete(ids) {
  const items = await listAll();
  const targets = ids.map((id) => {
    const item = items.find((i) => i.id === id);
    if (item) return item;
    // 返信だけを消すと、元のコメントが持つ返信の数と合わなくなる
    if (items.some((i) => i.replies.some((r) => r.id === id))) throw new Error(`返信だけは消せない。元のコメントの id を渡す: ${id}`);
    throw new Error(`そのレビューやコメントは無い: ${id}`);
  });
  print(targets);
  // 途中で失敗しても返信だけが残らないよう、返信を先に消す
  const keys = targets.flatMap((t) => [...t.replies, t].map(({ id }) => `${t.kind}/${t.projectId}/${id}`));
  execFileSync('gh', ['workflow', 'run', WORKFLOW, '--ref', 'main', '-f', `targets=${keys.join(' ')}`], { stdio: 'inherit' });
  console.log(`${keys.length} 件の削除を頼んだ。進み具合: gh run list --workflow ${WORKFLOW}`);
}

/** Actions から: DynamoDB から消す */
async function apply(args) {
  // 1 つでも形がおかしければ、何も消さずに止める
  const targets = args.flatMap((a) => a.split(/\s+/)).filter(Boolean).map((t) => {
    const m = TARGET.exec(t);
    if (!m) throw new Error(`「種類/アプリの id/id」の形ではない: ${t}`);
    return { TableName: TABLES[m[1]], Key: { projectId: m[2], id: m[3] } };
  });

  const require = createRequire(new URL('../../backend/', import.meta.url).href);
  const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, DeleteCommand } = require('@aws-sdk/lib-dynamodb');
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));

  for (const target of targets) {
    await client.send(new DeleteCommand(target));
    console.log(`[OK] ${target.TableName} ${target.Key.projectId}/${target.Key.id}`);
  }
}

const [command = 'list', ...args] = process.argv.slice(2);
try {
  if (command === 'list') {
    const items = await listAll();
    print(items);
    const count = (kind) => items.filter((i) => i.kind === kind).length;
    console.log(`レビュー ${count('review')} 件 / コメント ${count('comment')} 件`);
  } else if ((command === 'delete' || command === 'apply') && args.length > 0) {
    await (command === 'delete' ? requestDelete(args) : apply(args));
  } else {
    throw new Error('使い方: npm run reviews / npm run reviews -- delete <id...>');
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
