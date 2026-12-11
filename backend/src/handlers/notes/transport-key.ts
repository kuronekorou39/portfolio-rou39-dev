import type { APIGatewayProxyResult } from 'aws-lambda';
import { ok, serverError } from '../../lib/response';
import { transportPublicKey } from '../../lib/notes/transport';

/**
 * GET /m/key — メモ API の本文暗号化に使うサーバ公開鍵(lib/notes/transport.ts)。
 * 公開鍵なので誰に見られても困らない。端末は localStorage に覚え、unknown_kid で取り直す。
 */
export async function handler(): Promise<APIGatewayProxyResult> {
  try {
    const res = ok(await transportPublicKey());
    return { ...res, headers: { ...res.headers, 'Cache-Control': 'no-cache' } };
  } catch (err) {
    console.error('transport-key error:', (err as Error)?.name);
    return serverError();
  }
}
