import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import type { Construct } from 'constructs';
import * as path from 'path';
import { LAMBDA_RUNTIME } from '../lambda-runtime';

interface NotesApiStackProps extends cdk.StackProps {
  usersTable: dynamodb.ITable;
  memosTable: dynamodb.ITable;
  tabsTable: dynamodb.ITable;
  tokensTable: dynamodb.ITable;
  accessLogsTable: dynamodb.ITable;
  ipHashSecret: secretsmanager.ISecret; // アクセスログの ip_hash 日次salt導出用
  originVerifySecret: secretsmanager.ISecret; // execute-api 直叩き遮断の共有秘密
  userPool: cognito.IUserPool;
  siteUrl: string; // https://notes.rou39.com
}

/**
 * execute-api 直叩き遮断のロールアウト制御(本番を止めないための2段階)。
 * NotesApi は NotesFrontend より先にデプロイされるため、単発で有効化すると
 * CloudFront がヘッダ配信を始めるまでの数分間、全 /m/* が 403 になる。
 *
 * Phase 1: 'false' … ヘッダ検証はするが遮断しない(無停止で導入)。CloudFront が
 *          x-origin-verify を実配信できているかを CloudWatch ログ(値は出さない)で確認する。
 * Phase 2: 'true'  … CloudFront 経由でないリクエストを 403。ログ確認後にここを 'true' にして再デプロイ。
 *
 * 2026-07-20 Phase 1 実測で確認済み: CloudFront 経由=present/match=true・gotLen=48
 * (動的参照は解決)、execute-api 直叩き=present=false。よって Phase 2 を有効化。
 */
const ORIGIN_VERIFY_ENFORCE = 'true';

/**
 * Stash Notes の API。認可モデルは2系統:
 * - /admin/* : API Gateway の Cognito オーソライザー必須(管理画面。claims.sub で所有者スコープ)
 * - /m/*     : オーソライザー無し。POST body の秘密URLトークンを Lambda 側で強整合解決
 *
 * 未認証の /m/* が濫用の主面なので、WAF(IP)ではなくアプリ層で防御する:
 * per-token スロットル・サーバ側クォータ(lib/notes)+ ここでの予約同時実行上限。
 */
export class NotesApiStack extends cdk.Stack {
  public readonly api: apigateway.RestApi;
  // 監視スタックからアラームを張れるよう公開
  public readonly issueMemoFn: lambda.Function;
  public readonly getMemoFn: lambda.Function;
  public readonly saveTabFn: lambda.Function;
  public readonly flushFn: lambda.Function;

  constructor(scope: Construct, id: string, props: NotesApiStackProps) {
    super(scope, id, props);

    this.api = new apigateway.RestApi(this, 'NotesApi', {
      restApiName: 'notes-api',
      defaultCorsPreflightOptions: {
        allowOrigins: [props.siteUrl],
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'Authorization'],
      },
      deployOptions: {
        throttlingRateLimit: 50,
        throttlingBurstLimit: 100,
      },
    });

    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(this, 'CognitoAuthorizer', {
      cognitoUserPools: [props.userPool],
    });

    const commonEnv = {
      USERS_TABLE: props.usersTable.tableName,
      MEMOS_TABLE: props.memosTable.tableName,
      TABS_TABLE: props.tabsTable.tableName,
      TOKENS_TABLE: props.tokensTable.tableName,
      ACCESS_LOGS_TABLE: props.accessLogsTable.tableName,
      IP_HASH_SECRET: props.ipHashSecret.secretName,
      NOTES_SITE_URL: props.siteUrl,
      // execute-api 直叩き遮断。SECRET 名を渡し、公開系 Lambda が実行時に照合する。
      // ENFORCE は上記2段階ロールアウトのフラグ(Phase 1='false' で無停止導入)。
      ORIGIN_VERIFY_SECRET: props.originVerifySecret.secretName,
      ORIGIN_VERIFY_ENFORCE,
    };

    const bundling = { externalModules: ['@aws-sdk/*'] };
    const runtime = LAMBDA_RUNTIME;
    const handlerDir = path.join(__dirname, '../../../backend/src/handlers/notes');

    // --- issue memo (管理: メモURL 発行) ---
    const issueMemoFn = new nodejs.NodejsFunction(this, 'IssueMemoFn', {
      runtime,
      entry: path.join(handlerDir, 'issue-memo.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      // 管理系は低頻度。暴走・濫用時の同時実行を絞る(コスト暴走の上限)
      reservedConcurrentExecutions: 5,
    });
    // 発行は users(カウンタ)+ memos + tokens + tabs を1つの TransactWrite で書く。
    // 上限はプラン(users.plan)で決まるので、発行前に users を読む
    props.usersTable.grantReadWriteData(issueMemoFn);
    props.memosTable.grantWriteData(issueMemoFn);
    props.tokensTable.grantWriteData(issueMemoFn);
    props.tabsTable.grantWriteData(issueMemoFn);
    for (const t of [props.usersTable, props.memosTable, props.tokensTable, props.tabsTable]) {
      t.grant(issueMemoFn, 'dynamodb:TransactWriteItems');
    }

    // --- list memos (管理: 自分のメモ一覧) ---
    const listMemosFn = new nodejs.NodejsFunction(this, 'ListMemosFn', {
      runtime,
      entry: path.join(handlerDir, 'list-memos.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      reservedConcurrentExecutions: 5,
    });
    props.usersTable.grantReadData(listMemosFn); // プラン(users.plan)の表示と上限計算
    // GSI by_owner の Query に加え、プラン変更後に memos.tab_limit を刻み直す(所有者条件付き)
    props.memosTable.grantReadWriteData(listMemosFn);
    props.tokensTable.grantReadData(listMemosFn); // 有効期限(url_expires_at)の join 用

    // --- get memo (公開: 秘密URLトークンでメモ+タブ取得) ---
    // 未認証エンドポイント。users テーブルには一切アクセスさせない(最小権限)。
    const getMemoFn = new nodejs.NodejsFunction(this, 'GetMemoFn', {
      runtime,
      entry: path.join(handlerDir, 'get-memo.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      // notes で最も重い読み取りパス(秘密2件 + DynamoDB 最大6回)。デフォルトの 3秒/128MB では
      // p99=2.8s がタイムアウトに接触し、散発的に失敗していた(2026-08-06)。Lambda の CPU は
      // メモリに比例するため、512MB は実行時間が縮むぶん GB秒課金がほぼ相殺される。
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      reservedConcurrentExecutions: 20,
    });
    // tokens は RW(アクセスログの coalesce マーク last_view_log_ms を条件付き更新するため)
    props.tokensTable.grantReadWriteData(getMemoFn);
    props.memosTable.grantReadData(getMemoFn);
    props.tabsTable.grantReadData(getMemoFn);
    props.accessLogsTable.grantReadWriteData(getMemoFn); // 閲覧記録の Put + 表示用 Query
    props.ipHashSecret.grantRead(getMemoFn);
    props.originVerifySecret.grantRead(getMemoFn); // x-origin-verify 照合用

    // --- 管理系(再発行/失効/削除/リネーム) ---
    const adminFn = (id: string, entry: string) =>
      new nodejs.NodejsFunction(this, id, {
        runtime,
        entry: path.join(handlerDir, entry),
        handler: 'handler',
        environment: commonEnv,
        bundling,
        reservedConcurrentExecutions: 5,
      });

    const reissueFn = adminFn('ReissueFn', 'admin-reissue.ts');
    props.memosTable.grantReadWriteData(reissueFn);
    props.tokensTable.grantReadWriteData(reissueFn);
    props.memosTable.grant(reissueFn, 'dynamodb:TransactWriteItems');
    props.tokensTable.grant(reissueFn, 'dynamodb:TransactWriteItems');

    const revokeFn = adminFn('RevokeFn', 'admin-revoke.ts');
    props.memosTable.grantReadWriteData(revokeFn);
    props.tokensTable.grantReadWriteData(revokeFn);
    props.memosTable.grant(revokeFn, 'dynamodb:TransactWriteItems');
    props.tokensTable.grant(revokeFn, 'dynamodb:TransactWriteItems');

    const deleteMemoFn = adminFn('DeleteMemoFn', 'admin-delete-memo.ts');
    props.memosTable.grantReadWriteData(deleteMemoFn);
    props.tokensTable.grantReadWriteData(deleteMemoFn);
    props.tabsTable.grantReadWriteData(deleteMemoFn); // タブのカスケード削除
    props.usersTable.grantWriteData(deleteMemoFn); // 無料枠カウンタの返却
    props.memosTable.grant(deleteMemoFn, 'dynamodb:TransactWriteItems');
    props.tokensTable.grant(deleteMemoFn, 'dynamodb:TransactWriteItems');

    const renameFn = adminFn('RenameFn', 'admin-rename.ts');
    props.memosTable.grantReadWriteData(renameFn);

    const accessLogFn = adminFn('AccessLogFn', 'admin-access-log.ts');
    props.memosTable.grantReadData(accessLogFn); // 所有者チェック
    props.accessLogsTable.grantReadData(accessLogFn);

    // PIN の設定/解除(所有者のみ)
    const setPinFn = adminFn('SetPinFn', 'admin-set-pin.ts');
    props.memosTable.grantReadWriteData(setPinFn);

    // 読み取り専用URL の発行/再発行・失効(reissue/revoke と同じ TransactWrite 権限)
    const readonlyFn = adminFn('ReadonlyFn', 'admin-readonly.ts');
    props.memosTable.grantReadWriteData(readonlyFn);
    props.tokensTable.grantReadWriteData(readonlyFn);
    props.memosTable.grant(readonlyFn, 'dynamodb:TransactWriteItems');
    props.tokensTable.grant(readonlyFn, 'dynamodb:TransactWriteItems');

    const readonlyRevokeFn = adminFn('ReadonlyRevokeFn', 'admin-readonly-revoke.ts');
    props.memosTable.grantReadWriteData(readonlyRevokeFn);
    props.tokensTable.grantReadWriteData(readonlyRevokeFn);
    props.memosTable.grant(readonlyRevokeFn, 'dynamodb:TransactWriteItems');
    props.tokensTable.grant(readonlyRevokeFn, 'dynamodb:TransactWriteItems');

    // 秘密URLの有効期限 設定/延長/クリア(可逆)。単一アイテム更新なので TransactWrite 不要。
    const setExpiryFn = adminFn('SetExpiryFn', 'admin-set-expiry.ts');
    props.memosTable.grantReadData(setExpiryFn); // 所有者チェック
    props.tokensTable.grantReadWriteData(setExpiryFn); // url_expires_at の更新

    // --- 書き込み系(公開: 保存/タブ追加/タブ削除/離脱時フラッシュ) ---
    // いずれも未認証。resolveTokenThrottled がトークンアイテムへの条件付き Update で
    // 有効性検証とレート制御を同時に行うため tokens は RW。users には一切アクセスさせない。
    const writeGrants = (fn: nodejs.NodejsFunction, transact: boolean) => {
      props.originVerifySecret.grantRead(fn); // x-origin-verify 照合用
      props.ipHashSecret.grantRead(fn); // 本文暗号化のサーバ鍵の派生元(lib/notes/transport.ts)
      props.tokensTable.grantReadWriteData(fn);
      props.tabsTable.grantReadWriteData(fn);
      props.memosTable.grantReadWriteData(fn); // tab_count カウンタ / updated_at
      if (transact) {
        props.memosTable.grant(fn, 'dynamodb:TransactWriteItems');
        props.tabsTable.grant(fn, 'dynamodb:TransactWriteItems');
      }
    };

    // 書き込み系は get-memo と同じ理由で 512MB / 10秒。128MB/3秒では保存が p50 1.1s・p90 2.9s で
    // タイムアウトに接触し、書けたのに応答が失われた保存の再送が偽の競合(409)になっていた(2026-12)。
    const writeFnSizing = { memorySize: 512, timeout: cdk.Duration.seconds(10) };

    const saveTabFn = new nodejs.NodejsFunction(this, 'SaveTabFn', {
      runtime,
      entry: path.join(handlerDir, 'save-tab.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      ...writeFnSizing,
      reservedConcurrentExecutions: 20,
    });
    writeGrants(saveTabFn, false);

    const createTabFn = new nodejs.NodejsFunction(this, 'CreateTabFn', {
      runtime,
      entry: path.join(handlerDir, 'create-tab.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      ...writeFnSizing,
      reservedConcurrentExecutions: 10,
    });
    writeGrants(createTabFn, true);

    const deleteTabFn = new nodejs.NodejsFunction(this, 'DeleteTabFn', {
      runtime,
      entry: path.join(handlerDir, 'delete-tab.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      ...writeFnSizing,
      reservedConcurrentExecutions: 10,
    });
    writeGrants(deleteTabFn, true);

    const reorderTabsFn = new nodejs.NodejsFunction(this, 'ReorderTabsFn', {
      runtime,
      entry: path.join(handlerDir, 'reorder-tabs.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      ...writeFnSizing,
      reservedConcurrentExecutions: 10,
    });
    writeGrants(reorderTabsFn, true); // position の一括更新に TransactWrite を使う

    const flushFn = new nodejs.NodejsFunction(this, 'FlushFn', {
      runtime,
      entry: path.join(handlerDir, 'flush.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      memorySize: writeFnSizing.memorySize,
      timeout: cdk.Duration.seconds(20), // 最大40タブ(premium)の逐次保存
      reservedConcurrentExecutions: 10,
    });
    writeGrants(flushFn, false);

    // --- 本文暗号化のサーバ公開鍵(公開: GET /m/key) ---
    // 公開鍵を返すだけ。鍵は notes/ip-hash-secret から派生する(lib/notes/transport.ts)
    const transportKeyFn = new nodejs.NodejsFunction(this, 'TransportKeyFn', {
      runtime,
      entry: path.join(handlerDir, 'transport-key.ts'),
      handler: 'handler',
      environment: commonEnv,
      bundling,
      memorySize: 256,
      reservedConcurrentExecutions: 10,
    });
    props.ipHashSecret.grantRead(transportKeyFn);

    this.issueMemoFn = issueMemoFn;
    this.getMemoFn = getMemoFn;
    this.saveTabFn = saveTabFn;
    this.flushFn = flushFn;

    // ---- ルーティング ----
    // CloudFront の /api/* ビヘイビアが /api プレフィックスを剥がして origin に渡すため、
    // ここでは /admin/... /m/... で定義する(uraneko と同じ構成)。
    const admin = this.api.root.addResource('admin');
    const adminMemos = admin.addResource('memos');
    adminMemos.addMethod('GET', new apigateway.LambdaIntegration(listMemosFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
    });
    adminMemos.addMethod('POST', new apigateway.LambdaIntegration(issueMemoFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
    });
    const adminMemoById = adminMemos.addResource('{memo_id}');
    const adminAuth = {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
    };
    adminMemoById.addMethod('PATCH', new apigateway.LambdaIntegration(renameFn), adminAuth);
    adminMemoById.addMethod('DELETE', new apigateway.LambdaIntegration(deleteMemoFn), adminAuth);
    adminMemoById
      .addResource('reissue')
      .addMethod('POST', new apigateway.LambdaIntegration(reissueFn), adminAuth);
    adminMemoById
      .addResource('revoke')
      .addMethod('POST', new apigateway.LambdaIntegration(revokeFn), adminAuth);
    adminMemoById
      .addResource('access-log')
      .addMethod('GET', new apigateway.LambdaIntegration(accessLogFn), adminAuth);
    const adminReadonly = adminMemoById.addResource('readonly');
    adminReadonly.addMethod('POST', new apigateway.LambdaIntegration(readonlyFn), adminAuth);
    adminReadonly
      .addResource('revoke')
      .addMethod('POST', new apigateway.LambdaIntegration(readonlyRevokeFn), adminAuth);
    adminMemoById
      .addResource('pin')
      .addMethod('PUT', new apigateway.LambdaIntegration(setPinFn), adminAuth);
    adminMemoById
      .addResource('expiry')
      .addMethod('PUT', new apigateway.LambdaIntegration(setExpiryFn), adminAuth);

    const m = this.api.root.addResource('m');
    m.addResource('get').addMethod('POST', new apigateway.LambdaIntegration(getMemoFn));
    const mTabs = m.addResource('tabs');
    mTabs.addResource('save').addMethod('POST', new apigateway.LambdaIntegration(saveTabFn));
    mTabs.addResource('create').addMethod('POST', new apigateway.LambdaIntegration(createTabFn));
    mTabs.addResource('delete').addMethod('POST', new apigateway.LambdaIntegration(deleteTabFn));
    mTabs.addResource('reorder').addMethod('POST', new apigateway.LambdaIntegration(reorderTabsFn));
    m.addResource('flush').addMethod('POST', new apigateway.LambdaIntegration(flushFn));
    m.addResource('key').addMethod('GET', new apigateway.LambdaIntegration(transportKeyFn));

    new cdk.CfnOutput(this, 'NotesApiUrl', { value: this.api.url });
  }
}
