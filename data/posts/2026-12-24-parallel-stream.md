---
title: 別のページの YouTube が無音になるのを直す
summary: 1.0.24。同じ github.io にある別のページで、埋め込みの YouTube が無音になるのを直した
projects: [parallel-stream]
---

拡張機能を入れていると、U2B Loop の Web 版など、同じ github.io にある別のページに埋め込んだ YouTube まで無音になっていた。アドレスのドメインの部分だけを見て、自分の枠だと判断していたのが原因。タブの URL がマルチビューの画面かどうかを確かめ、違えば何もしないようにした。1.0.24。
