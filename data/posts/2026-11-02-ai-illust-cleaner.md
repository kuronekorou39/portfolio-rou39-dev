---
title: 名前を改め、メタデータの確認を主にする
summary: 名前を ai-illust-cleaner に改め、AI 判定を外した。メタデータを種類別に表示し、選んで消せる
projects: [ai-illust-cleaner]
---

名前を ai-illust-cleaner に改め、AI 判定とそのモデルを外した。代わりにメタデータの確認を主にした。

- 生成情報・EXIF・XMP・C2PA を種類別に出し、選んだ種類だけ消せる。消しても画素と形式は変わらない
- 生成情報は A1111 / Forge・ComfyUI・NovelAI・InvokeAI に対応
- ノイズの抽出を 4 方式から選べる。メディアンフィルタを OpenCV にして約 1.7 秒→0.3 秒
- 確認と調整を 1 画面にまとめた
