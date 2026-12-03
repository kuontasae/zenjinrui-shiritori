# 全人類しりとり

人類全員で「1本だけ」のしりとりを繋いでいくサイトゲームです。
誰かが繋いだ言葉は全員にリアルタイムで届き、記録として残ります。
シーズン制もリセットもありません。詰まったら、そこで人類の記録は終わりです。

## ルール（確定仕様）

- いまの言葉の最後のかなから始まる言葉だけが繋げられます
- 入力は「かな」だけです。カタカナは自動でひらがなに直します。漢字や英字は使えません
- 表示はすべて「かな」です。りんごとリンゴは同じ言葉として扱います
- 「ん」で終わる言葉は使えません
- 一度使われた言葉は二度と使えません
- 同じ人が連続で繋げることはできません
- ほぼ同時に投稿された場合は、先にサーバーへ届いた1人だけが有効です。
  負けた人には「先に誰が・どの言葉で繋いだか」と「自分の言葉が新しい言葉にも使えるか」が返ります
- 言葉は辞書に載っているものだけが使えます

### 文字の扱い

- 長音「ー」で終わる言葉は、ーの直前のかなで判定します（こーひー → 次は「ひ」）
- 小さい「ゃ・ゅ・ょ」などは大きい文字として判定します（でんしゃ → 次は「や」）
- 濁点・半濁点はそのままです（りんご → 次は「ご」）

### 辞書の方針（できるだけ緩く）

どこかの辞書に載っている言葉なら、俗語・方言・古語・外来語・ネット用語・
固有名詞（人名・地名・組織名・作品名）まで全部OKです。
品詞も問いません（辞書の見出し語だけを収録するので、活用形は自然に入りません）。
弾かれるのは「どの辞書にも載っていない＝本当に個人が作った造語」だけです。

使う辞書は次の4つを合体させたものです。

- SudachiDict（Apache License 2.0）
- NEologd（Apache License 2.0）
- JMdict（CC BY-SA 4.0、EDRDG）
- JMnedict（CC BY-SA 4.0、EDRDG、固有名詞辞書）

これとは別に、差別的・性的な一部の言葉だけは表示モデレーションとして
使えないようにしています（辞書の判定とは別扱い）。
対象は data/ng-words.txt に最小限だけ入れてあり、このファイルを編集すれば調整できます。

辞書に載っていなくて弾かれた言葉はログ（本番は rejected_words テーブル、
デモはサーバー内メモリ）に残ります。実在が確認できた言葉は、
辞書を再生成するときに追加していきます。辞書はソースから何度でも作り直せる設計です。

## 共有（シェア）

- 繋いだ直後は実績シェア（「#N『○○』を繋ぎました！」）のボタン群が目立つ位置に出ます。
  常設の「このしりとりをシェア」は現在の状態（「今 #N『○○』まで続いてる。次は『○』から」）を共有します
- ボタンは X（ハッシュタグ #全人類しりとり 付き）／LINE／リンクコピー／
  端末の共有シート（Web Share API、対応端末のみ表示）の4種類です（components/ShareButtons.tsx）
- OGP画像は動的生成です（app/opengraph-image.tsx、app/twitter-image.tsx）。
  現在の回数・いまの言葉・「次は『○』から」を描くので、XやLINEにリンクを貼ると
  その時点のライブ状態がカードに表示されます。日本語フォントは Noto Sans JP の
  サブセットを Google Fonts から取得して使います（lib/og-font.ts、プロセス内キャッシュ）
- 共有URLの基準は環境変数 NEXT_PUBLIC_SITE_URL です（未設定時は localhost にフォールバック）

## 動かし方

### 1. ローカルデモモード（すぐ遊べる）

依存を入れて開発サーバーを起動するだけです。Supabase の設定がなければ
自動でデモモードになり、判定ロジックは本番とまったく同じものが
サーバー側のメモリストアで動きます（辞書は生成済みの data/dictionary.csv、
約331万語を使います。なければ data/starter-dictionary.txt の約360語に
フォールバックします。再起動するとチェーンは初期状態に戻ります）。

    npm install
    npm run dev

ブラウザで http://localhost:3000 を開いてください。

### 2. 本番モード（Supabase）

1. Supabase でプロジェクトを新規作成します（無料プランで十分です）
2. SQL Editor で supabase/migrations/0001_init.sql を実行します
3. 続けて supabase/seed.sql を実行します（スターター辞書とNGリストの投入）
4. 辞書を本番版に入れ替えます（下記「3. 辞書の本番生成」で生成した
   supabase/dictionary-import.sql を実行）。約331万行・約165MBあるので、
   SQL Editor への貼り付けではなく psql や Supabase CLI での実行を推奨します
5. プロジェクトの URL と anon key とサイトURL を .env.local に書きます（.env.example 参照）
6. npm run dev し直すと Supabase モードで動き、投稿は submit_word 関数（RPC）経由、
   更新は Realtime で全員に届きます

### 3. 辞書の本番生成

    mkdir -p data/sources
    （各ソースを data/sources/ 以下に配置）
    node scripts/build-dictionary.mjs

配置先と形式は scripts/build-dictionary.mjs の冒頭コメントに書いてあります。
生成された supabase/dictionary-import.sql を実行すると、辞書テーブルが丸ごと入れ替わります。

【生成済み（2026-12-03）】data/dictionary.csv と supabase/dictionary-import.sql は
生成済みです。使った版と結果は次のとおりです。

- SudachiDict v20261015（sudachidict-raw v1 の small/core/notcore_lex.zip）
- NEologd seed 20200910（mecab-unidic / mecab-ipadic の user-dict-seed）
- JMdict / JMnedict（2026-12-03 時点の最新版、edrdg.org）
- 結果: ユニークな読み 3,309,990 件
  （内訳は最初に採用された出典別: SudachiDict 1,827,479 / NEologd 1,231,599 /
  JMdict 78,964 / JMnedict 171,934 / スターター 14）
- ファイルサイズ: data/dictionary.csv 約139MB、supabase/dictionary-import.sql 約165MB
- 読み列の位置は実ファイルのサンプル行で確認済みです。SudachiDict V1 は
  ヘッダー付きで読みは11列目（旧想定の13列目ではない）、NEologd unidic は
  10列目と13列目（長音表記が異なるため両方採用）、ipadic は11列目です。
  辞書の版を変えたら scripts/build-dictionary.mjs の COLUMN を再確認してください
- スポットチェック済み: 俗語（ぐぐる・ばずる・えもい）、固有名詞（あいみょん・
  しぶや・とうきょう）、古語（をかし・けふ）が収録され、造語
  （あばらかだぶら等）は収録されていないことを確認しています
- 生ソースは data/sources/ に約2.9GB あります。再生成しないなら削除して構いません

### 4. デプロイ（Cloudflare Pages）

想定構成は Cloudflare Pages（無料）＋ Supabase（無料）です。
Cloudflare Pages のプロジェクトにこのリポジトリを接続し、
ビルドコマンドは npm run build、出力は通常の Next.js 用設定を使います。
環境変数として NEXT_PUBLIC_SUPABASE_URL と NEXT_PUBLIC_SUPABASE_ANON_KEY と
NEXT_PUBLIC_SITE_URL（サイトの公開URL）を設定してください。
独自ドメイン代以外、固定費はかかりません。

## 構成

- app/ … 画面（トップ、履歴 /history、遊び方・出典 /about）と API、動的OG画像
- components/ShareButtons.tsx … X／LINE／コピー／Web Share の共有ボタン
- lib/kana.ts … かな正規化と最初・最後のかな判定
- lib/store.ts … デモモードのストア（本番RPCと同じ判定）
- lib/server.ts … デモ／Supabase の切り替え
- lib/og-image.tsx / lib/og-font.ts … 動的OG画像の生成と日本語フォント取得
- lib/site.ts … 公開URL（NEXT_PUBLIC_SITE_URL）の解決
- supabase/migrations/0001_init.sql … スキーマ、かな判定関数、submit_word RPC、RLS
- scripts/build-dictionary.mjs … 辞書生成パイプライン
- data/ … 生成済み本番辞書（dictionary.csv）、スターター辞書、NGリスト、辞書ソース

## 本番環境

- 公開URL: https://zenjinrui-shiritori.kota12202003.workers.dev （Cloudflare Workers、2026-12-03公開）
- デプロイ: `npx opennextjs-cloudflare build` のあと `python3 ~/workspace/custom-connectors/custom.cloudflare/bin/run_wrangler.py deploy`（認証は custom.cloudflare コネクタ経由）
- 注意: Next.js 16.5 の functions-config-manifest 読み込みが Workers で失敗するため、wrangler.jsonc の vars で `NEXT_MINIMAL=1` を設定して回避している。ビルドは `next build --webpack`（package.json の build スクリプト）。
の状態（2026-12-03 セットアップ済み）

- Supabase プロジェクト `zenjinrui-shiritori`（ref: ccjwxdzmmbiacdvdgngj、東京 ap-northeast-1、無料枠）を作成し、0001_init.sql → seed.sql → 0002_slim_dictionary.sql の順に適用済み。辞書は本番版 3,309,990 語を投入済み（行数突合済み）。
- 0002 は無料枠の DB 500MB 制限対策。reading の主キー索引（265MB）を hashtextextended のハッシュ索引（71MB）に置き換え、DB 全体を 509MB → 315MB に削減した。辞書の存在チェックは「ハッシュ一致＋文字列一致」で従来と等価。
- 本番 RPC の検証済み項目（実チェーンで実施し、検証用の2語目は削除して初期状態に復元済み）：正常登録（カタカナ正規化含む）、連続投稿禁止、先越され（stillUsable 判定含む）、最初のかな違い、「ん」終わり、辞書なし、既出。
- 接続情報は .env.local に設定済み（NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY）。残る作業は Cloudflare Pages へのデプロイと独自ドメイン設定。

## 広告について

広告枠は履歴の下に1か所だけ、プレースホルダーとして用意してあります。
ゲーム画面の中（入力まわり）には広告を置きません。

## 出典

辞書データの出典は /about ページにも明記しています。
SudachiDict と NEologd は Apache License 2.0、
JMdict と JMnedict は EDRDG の Creative Commons Attribution-ShareAlike 4.0 です。
