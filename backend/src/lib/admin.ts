import type { APIGatewayProxyEvent } from 'aws-lambda';

const ADMIN_USER_IDS = (process.env.ADMIN_USER_IDS ?? '').split(',').filter(Boolean);

/** サイトの管理者としてログインしているか。Cognito オーソライザーを付けたメソッドでしか使えない(claims が入らない) */
export function isAdmin(event: APIGatewayProxyEvent): boolean {
  const userId = event.requestContext.authorizer?.claims?.sub as string | undefined;
  return !!userId && ADMIN_USER_IDS.includes(userId);
}
