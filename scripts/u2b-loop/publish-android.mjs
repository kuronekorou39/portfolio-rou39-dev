/**
 * U2B Loop の Android 版を配信する
 *
 * リポジトリはビルドのときだけ public にし、ふだんは private に戻す。private の間は
 * GitHub Release の APK が訪問者に 404 になるので、サイト側に置いて配る。
 * アプリ内の更新確認も、ここで書き出す update.json(テスト版は update-beta.json)を見る。
 *
 * Usage:
 *   node scripts/u2b-loop/publish-android.mjs --notes "軽微な修正"
 *   node scripts/u2b-loop/publish-android.mjs --version 1.162.0 --notes "..."
 *   node scripts/u2b-loop/publish-android.mjs --notes "..." --dry-run
 *   node scripts/u2b-loop/publish-android.mjs --notes "..." --no-push
 *   node scripts/u2b-loop/publish-android.mjs --beta --version 1.163.0-beta.1 --notes "テスト版"
 *
 * 何をするかは scripts/lib/publish-android.mjs を参照。
 */

import { publishAndroid } from '../lib/publish-android.mjs';

await publishAndroid({
  name: 'U2B Loop',
  repo: 'kuronekorou39/u2b-loop-app',
  prefix: 'u2b-loop',
  apkName: (version) => `u2b-loop-v${version}.apk`,
  projectId: 'u2b-loop',
});
