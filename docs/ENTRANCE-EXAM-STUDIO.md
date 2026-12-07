# 難関大学入試英文 — Exam Studio v1

既存 Annotated Shorts Studio v2 の任意プロファイル。旧思想ショートを変えない。入試の出題原典を活用し、視聴者が自力で解く→根拠と比較する→別の英文にも応用できる構成。大学の改変問題・公式解答の無断転載は行わない。現在実装しているのは出題原典に基づく独自練習問題（original-practice）である。

## 画面・音響
720×1280、24fps、既存の安全域・金／暗色／紙色、英日対応ハイライト、独自BGMを継承。大学・年度・設問番号を問・解答・原典・採点画面に表示し、問題本文・英語解答・原典を視覚的に区別。出題は全文固定、音声の後に約3秒の思考時間（一時停止推奨）。解答は英語または日本語の編者作成例。英文は最大4行、字幕の意味句で分割し、原典も同様。人物画像は必須としない。出題文、解答、根拠を重複する画面に同時表示しない。

## 固定の6ステップ
1. CONTEXT / exam-question: 独自問題を提示。答え・ヒントは出さない。holdMs=3000。
2. CONTEXT / sequence・contrast等: 意味や構造のヒントだけ。解答の丸読みは禁止。
3. MODEL / exam-answer: 一つの自然な解答例。原典・大学公式解答と区別。英日対応、または日本語答案。
4. ANNOTATION / exam-rubric: 2〜3個の自己採点条件を段階開示。公式採点基準ではない。
5. QUOTE / exam-original: 実際の出題原典の関連箇所を逐語引用し、教材blobと発話IDに固定。
6. ANNOTATION / closing: 他の問題にも使える読み方・表現を一つ残す。

## 設問タイプごとの編集方針
| type | 問い | 解答 | 自己採点条件の例 |
|---|---|---|---|
| composition | 和文→英文 | 現代英語・別解許容 | 意味保持、文法、自然な表現 |
| translation | 英文の和訳 | 日本語 | 主節、修飾範囲、文脈 |
| reading | 主張・指示語・因果 | 日本語または英語 | 根拠箇所、論理、誤読排除 |
| grammar | 文の構造・語法 | 英語または日本語 | 構文、適用理由 |
| vocabulary | 文脈上の語義 | 日本語または英語 | 語義、文脈、誤選択の理由 |
| summary | 指定範囲の要旨 | 日本語または英語 | 核心、因果、情報選別 |

英作文以外は編集設計の対応表であり、個別の完成教材・実音声検証はまだない。出題の選択肢・英語問題文等の追加UIが必要なら実例から拡張する。

## 正本・再利用
実装済みの完全な例: [aw-exam-001-addison/brief.json](../productions/aw-exam-001-addison/brief.json)。Studio v2 schemaに editorial.exam を追加:
version=1, university, year, questionId, questionType, relation=original-practice, question, answerLanguage=en|ja, criteria=[{label,text},...]。
既存サイト教材の format=大学入試原典、series=難関大学入試英文、articleReviewを必須とする。
hooksは単一のchallenge、bodyは上記順序。MODELにsourceRefを付けない。QUOTEは原典照合を省略しない。
公式問題そのものを掲載する場合は権利・原本照合を別途設計する（このプロファイルでは不可）。
問題文・答え・自己採点基準の教育的妥当性は人間のレビュー対象。技術テストで公式採点・学習効果を証明しない。

```sh
npm run short:studio:check -- productions/aw-exam-001-addison/brief.json
npm run short:script:export -- productions/aw-exam-001-addison/brief.json
npm run short:script:verify
npm run short:studio:verify
```

既存 Kokoro 合成・Studioレンダラーを利用。プレビューの実MP4、全場面のcontact sheet、音声・出典・発音審査を確認してから本人の個別公開許可を得る。公開を自動化しない。
