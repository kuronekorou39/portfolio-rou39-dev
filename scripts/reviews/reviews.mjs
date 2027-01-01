/**
 * アプリのレビューを運営側から消すための道具。サイトへのログインは要らない。
 *
 *   npm run reviews                      # 全アプリのレビューを一覧にする
 *   npm run reviews -- delete <id...>    # 一覧に出た id のレビューを消す(元に戻せない)
 *
 * 一覧は公開 API から読む。手元の AWS 権限はレビューのテーブルに届かないので、
 * 削除は GitHub Actions(.github/workflows/delete-reviews.yml)に頼む。前提は gh でログイン済みであること。
 * Actions の中では `apply` で呼ばれ、DynamoDB から実際に消す。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const API = 'https://rou39.com/api';
const TABLE_NAME = 'portfolio-reviews';
const REGION = 'ap-northeast-1';
const WORKFLOW = 'delete-reviews.yml';
// アプリの id / レビューの id
const TARGET = /^([a-z0-9-]+)\/([0-9a-f-]{36})$/;

async function listReviews() {
  const projects = JSON.parse(readFileSync(new URL('../../data/projects.json', import.meta.url), 'utf8'));
  const lists = await Promise.all(
    projects.map(async ({ id }) => {
      const res = await fetch(`${API}/reviews/${id}`);
      if (!res.ok) throw new Error(`${id} のレビューを読めない (${res.status})`);
      return res.json();
    }),
  );
  return lists.flat();
}

function print(reviews) {
  for (const r of reviews) {
    const text = r.content.replace(/\s+/g, ' ');
    console.log(`${r.id}  ${r.projectId}  ★${r.rating}  ${r.createdAt.slice(0, 10)}  ${text.length > 40 ? `${text.slice(0, 40)}…` : text}`);
  }
}

/** 手元から: id が実在することを確かめて、Actions に削除を頼む */
async function requestDelete(ids) {
  const reviews = await listReviews();
  const targets = ids.map((id) => {
    const review = reviews.find((r) => r.id === id);
    if (!review) throw new Error(`そのレビューは無い: ${id}`);
    return review;
  });
  print(targets);
  const value = targets.map((r) => `${r.projectId}/${r.id}`).join(' ');
  execFileSync('gh', ['workflow', 'run', WORKFLOW, '--ref', 'main', '-f', `reviews=${value}`], { stdio: 'inherit' });
  console.log(`${targets.length} 件の削除を頼んだ。進み具合: gh run list --workflow ${WORKFLOW}`);
}

/** Actions から: DynamoDB から消す */
async function apply(args) {
  // 1 つでも形がおかしければ、何も消さずに止める
  const keys = args.flatMap((a) => a.split(/\s+/)).filter(Boolean).map((t) => {
    const m = TARGET.exec(t);
    if (!m) throw new Error(`「アプリの id/レビューの id」の形ではない: ${t}`);
    return { projectId: m[1], id: m[2] };
  });

  const require = createRequire(new URL('../../backend/', import.meta.url).href);
  const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, DeleteCommand } = require('@aws-sdk/lib-dynamodb');
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));

  for (const Key of keys) {
    await client.send(new DeleteCommand({ TableName: TABLE_NAME, Key }));
    console.log(`[OK] ${Key.projectId}/${Key.id}`);
  }
}

const [command = 'list', ...args] = process.argv.slice(2);
try {
  if (command === 'list') {
    const reviews = await listReviews();
    print(reviews);
    console.log(`${reviews.length} 件`);
  } else if ((command === 'delete' || command === 'apply') && args.length > 0) {
    await (command === 'delete' ? requestDelete(args) : apply(args));
  } else {
    throw new Error('使い方: npm run reviews / npm run reviews -- delete <id...>');
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
