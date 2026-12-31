import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ScanCommand, GetCommand, BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { docClient } from '../lib/dynamo';
import { ok, notFound, serverError } from '../lib/response';

const TABLE = process.env.PROJECTS_TABLE!;
const PAGE_VIEWS_TABLE = process.env.PAGE_VIEWS_TABLE!;

/**
 * 閲覧数・DL数を埋め込む。公開してよいのは showStats を付けたアプリだけで、ほかは数を返さない
 * (管理者は GET /page-views/{projectId} で見る)。
 * 「人気順」の並べ替えには数の代わりに順位(popularRank)を渡す。
 * BatchGetItem は 1 回 100 件までだが、プロジェクト数が当面それを超えることはない。
 * 件数はあくまで付加情報なので、取得に失敗しても 0 として一覧自体は返す。
 */
async function withStats(items: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
  if (!items.length) return items;

  let counts = new Map<string, { count?: number; downloadCount?: number }>();
  try {
    const result = await docClient.send(
      new BatchGetCommand({
        RequestItems: {
          [PAGE_VIEWS_TABLE]: {
            Keys: items.map((item) => ({ projectId: item.id })),
          },
        },
      })
    );
    counts = new Map(
      (result.Responses?.[PAGE_VIEWS_TABLE] ?? []).map((row) => [row.projectId as string, row])
    );
  } catch (error) {
    console.error('Failed to load page view counts:', error);
  }

  const viewsOf = (item: Record<string, unknown>) => counts.get(item.id as string)?.count ?? 0;
  const ranking = [...items]
    .sort((a, b) => viewsOf(b) - viewsOf(a) || String(a.id).localeCompare(String(b.id)))
    .map((item) => item.id);

  return items.map((item) => ({
    ...item,
    popularRank: ranking.indexOf(item.id) + 1,
    ...(item.showStats === true && {
      viewCount: viewsOf(item),
      downloadCount: counts.get(item.id as string)?.downloadCount ?? 0,
    }),
  }));
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const projectId = event.pathParameters?.id;

    if (projectId) {
      // GET /projects/{id}
      const result = await docClient.send(
        new GetCommand({ TableName: TABLE, Key: { id: projectId } })
      );
      if (!result.Item || result.Item.published !== true) return notFound('Project not found');
      if (result.Item.showStats !== true) return ok(result.Item);
      const [{ popularRank: _, ...project }] = await withStats([result.Item]);
      return ok(project);
    }

    // GET /projects
    const result = await docClient.send(new ScanCommand({ TableName: TABLE }));
    const items = (result.Items ?? []).filter((item) => item.published === true);
    return ok(await withStats(items));
  } catch (error) {
    console.error('Projects handler error:', error);
    return serverError();
  }
}
