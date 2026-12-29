# rd-flow

[![CI](https://github.com/KKuze/rd-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/KKuze/rd-flow/actions/workflows/ci.yml)

[English](README.md) | **日本語**

rd-flow(Refinement-Driven Flow)は、機能のルールの誤りを、コードを書く前に見つけるためのツールです。要望に何通りかの読み方があるときは、誰かが決めるまで質問として残します。機能を「状態」と「操作」の小さなモデルとして書くと、実績のある2つのツールで検査します。

1. **TLA+** は、決めた範囲の中で操作のあらゆる順番を試します。「残高は0を下回らない」のようなルールが破れると、そこに至る手順を示します。
2. **Dafny** は、各操作のアルゴリズムがTLA+のモデルどおりに動くことを証明します。

rd-flowは、この2つをつなぐコマンドラインツールです。両方のツールを導入し、TLA+のモデルを「Dafnyで証明すべきこと」に変換します。検査に失敗しているとき、結果が古くなっているとき、答えの出ていない質問があるときは、先へ進めません。完了した後にコードや仕様が変わると、それも知らせます。Claude Code向けの手順書(スキル)も入るので、エージェントと一緒に作業できます。

現在は試作段階です。コマンドやファイル形式は変わることがあります。

## 向いている機能

| 向いている | 向いていない |
| ---------- | ------------ |
| 残高、在庫、予約、利用枠 | 画面やレイアウト |
| 承認の流れ、注文やジョブの状態 | 特別なルールのない登録・参照・更新・削除 |
| ロック、キュー、再試行など、起きる順番が問題になるもの | 性能や、外部サービスの挙動 |

rd-flowは、あえて厳密に作っています。答えの出ていない質問や失敗した検査が1つでもあれば、どんなに小さなものでも、片付くまで先へ進めません。そこまでの厳密さが要らない機能には、rd-flowを使わないでください。

TLA+とDafnyを少し読み書きする必要があります。エージェントに書かせて、結果を確認する使い方もできます。変換できるのは[TLA+の一部](docs/contract.md#supported-tla)だけで、それ以外の書き方はエラーで止まります。

## 導入

必要なもの:

- macOS(AppleシリコンまたはIntel)か、x64のLinux。ツールの自動導入は、WindowsとARM版Linuxに対応していません。
- [Node.js](https://nodejs.org/) 20以降、`git`、`unzip`
- Java(TLA+に必要。CIではバージョン21を使用)

npmには公開していないので、このリポジトリから導入します。

```bash
git clone https://github.com/KKuze/rd-flow.git
cd rd-flow
npm install
npm link        # `rd-flow`コマンドを使えるようにする
```

権限の都合で`npm link`が失敗する場合は、代わりに別名を設定してください。
`alias rd-flow="node /path/to/rd-flow/bin/rd-flow.js"`

次に、rd-flowを使いたいプロジェクトで準備をします。

```bash
cd /path/to/your/project
rd-flow init                              # .formal/ と .claude/skills/ を作る
rd-flow tools install                     # TLA+とDafnyを .formal/tools/ に入れる
echo ".formal/tools/" >> .gitignore       # 入れたツールをgitの対象から外す
```

ダウンロードしたファイルは、既知のSHA-256チェックサムと照合します。プロジェクトの外には何も入れません。`dotnet`が見つからないという警告は、下の例で`dafny verify`が動けば無視してかまいません。

## 例: 口座の残高

口座には0から`Limit`までの金額が入り、入金と出金ができます。準備したプロジェクトで実行します。

```bash
rd-flow spec new account --title "Account balance"
rd-flow tla scaffold account
```

### 1. ルールを書き、TLA+に誤りを探させる

`.formal/specs/account/tla/model.tla`の中身を、次の内容に置き換えます。

```tla
---- MODULE model ----
EXTENDS Integers

CONSTANT Limit              \* the most one account may hold
ASSUME Limit \in Nat

VARIABLE balance

Init == balance = 0

Deposit(amount) ==
    /\ balance + amount <= Limit
    /\ balance' = balance + amount

Withdraw(amount) ==
    /\ balance' = balance - amount

Next == \E amount \in 1..Limit : Deposit(amount) \/ Withdraw(amount)

Spec == Init /\ [][Next]_balance

Inv == balance \in 0..Limit
====
```

`balance'`は操作の後の残高、`Inv`は常に成り立つべきルールです。

調べる範囲を決める`.formal/specs/account/tla/model.cfg`は、次の内容に置き換えます。

```
SPECIFICATION Spec
CONSTANT Limit = 5
INVARIANT Inv
```

検査します。

```console
$ rd-flow tla check account
[rd-flow] TLA+ check status: failed — safety property violated: Invariant Inv is violated. (3 states generated, 3 distinct)
[rd-flow] report: .formal/specs/account/tla/check-report.md
```

レポートには、ルールが破れるまでの手順が出ます。

```
State 1: <Initial predicate>
balance = 0

State 2: <Withdraw line 16, col 5 to line 16, col 34 of module model>
balance = -1
```

`Withdraw`が、残高が足りるかを確かめていませんでした。`model.tla`に条件を足します。

```tla
Withdraw(amount) ==
    /\ amount <= balance
    /\ balance' = balance - amount
```

```console
$ rd-flow tla check account
[rd-flow] TLA+ check status: passed — no error found (31 states generated, 6 distinct)
[rd-flow] report: .formal/specs/account/tla/check-report.md
```

### 2. Dafnyで各操作を証明する

```bash
rd-flow dafny scaffold account
```

モデルが変換され、操作ごとに空のメソッドが入った`.formal/specs/account/dafny/spec.dfy`ができます。3か所の`// TODO`を、上から順に置き換えます。

```dafny
// Start
post := State(0);

// Deposit
if amount < 1 || pre.balance + amount > consts.Limit { return TLA.Refused; }
return TLA.Done(State(pre.balance + amount));

// Withdraw
if amount < 1 || amount > pre.balance { return TLA.Refused; }
return TLA.Done(State(pre.balance - amount));
```

各操作は、新しい状態(`Done`)か、「今はできない」(`Refused`)のどちらかを返します。

```console
$ rd-flow dafny verify account
[rd-flow] Dafny verify status: verified — 21 verified, 0 errors; contract agrees with TLC on 6 states and 30 steps
[rd-flow] report: .formal/specs/account/dafny/proof-report.md
```

試しに間違えてみてください。`amount > pre.balance`を消すと残高を超えて出金でき、`amount >= pre.balance`にすると全額の出金を断ります。どちらも`failed`になり、レポートが該当のメソッドを示します。元に戻し、もう一度検証してから次へ進んでください。

### 3. コードを書き、仕様と結び付ける

使いたい言語で機能を書きます。ここでは`src/account.js`とします。

```js
export const openAccount = () => 0;

export function deposit(balance, amount, limit) {
  if (amount < 1 || balance + amount > limit) throw new Error('not possible');
  return balance + amount;
}

export function withdraw(balance, amount) {
  if (amount < 1 || amount > balance) throw new Error('not possible');
  return balance - amount;
}
```

```bash
rd-flow impl scaffold account
```

`.formal/specs/account/implementation/mapping.md`の`(file:lineno)`を置き換え、仕様のどの部分がどのコードに当たるかを書きます。

```
| `tla/model.tla::Inv`         | src/account.js::deposit     |       |
| `dafny/spec.dfy::Start`      | src/account.js::openAccount |       |
| `dafny/spec.dfy::Deposit`    | src/account.js::deposit     |       |
| `dafny/spec.dfy::Withdraw`   | src/account.js::withdraw    |       |
```

`src/account.js:3`のように、行番号でも指定できます。

`validate`は、目的・要件・計画が文章で書かれ、テンプレートの行が残っていないことも確かめます。短くてかまいません。

```bash
cd .formal/specs/account
echo "口座の残高不足と上限超過を防ぐ。" > brief.md
cat > requirements.md <<'EOF'
- F1. 入金で残高が増え、出金で残高が減る。
- F2. INV1を破る操作は断る。
- INV1. 残高は0から上限までに収まる。
EOF
echo "src/account.jsに操作ごとの関数を1つずつ作り、ルールごとにテストする。" > implementation/plan.md
cd -
```

```console
$ rd-flow validate account
[rd-flow] validation status: passed — see .formal/specs/account/validation-report.md
```

これで仕様は完了です。後で`src/account.js`が変わると、コードと仕様がまだ合っていることを人が確認するまで、`validate`は失敗します。

```console
$ rd-flow validate account
[rd-flow] validation status: blocked — see .formal/specs/account/validation-report.md
[rd-flow] ERROR src/account.js changed since the spec was closed (mapping.md:5, 6, 7, 8) — check that spec and code still belong together, then run `rd-flow validate account --accept-code`
```

### この例で確かめたこと、確かめていないこと

| 確かめたこと | 範囲 |
| ------------ | ---- |
| 残高が0から`Limit`に収まる | `Limit = 5`でモデルが取りうる全状態を、TLA+で確認。ほかの上限については証明していません。 |
| Dafnyの各メソッドがモデルどおりに動く | すべての`Limit`と金額、0から`Limit`までのすべての残高について証明。モデルが許すときは実行し、許さないときだけ断ります。 |
| 対応表に漏れがなく、その後の変更もない | すべての操作に、コード内の実在する場所を指す行があり、ファイルは確認したときのまま。対応が正しいかどうかは、人が判断します。 |

確かめていないこと:

- **`src/account.js`の正しさ。** 手で書いたコードなので、rd-flowは「仕様と突き合わせて確認した」ことを記録するだけです。いつもどおりテストするか、`rd-flow dafny build`で証明済みのメソッドからコードを生成してください。
- **モデルが意図どおりであること。** 書かなかったルールは検査されません。[質問](#要望があいまいなとき)で防げるのも、誰かが気づいて質問にしたことだけです。
- **TLA+からDafnyへの変換そのもの。** `dafny verify`のたびにTLA+の実行結果と突き合わせますが、これはテストであり、証明ではありません。

詳しくは[docs/contract.md](docs/contract.md)(英語)にあります。

## 要望があいまいなとき

「出金は取り消せる」だけでは、同じ出金を2回取り消したときにどうなるかが分かりません。推測で決めずに、質問として記録します。質問には、読み方によって結果が変わる操作の例が必要です。

```console
$ rd-flow question add account --ask "同じ出金を2回取り消すとどうなりますか?" --example "残高100で30を出金し、取り消し、もう一度取り消す" --option "2回目は断る。残高は100" --option "2回とも有効。残高は130" --recommend 1
[rd-flow] Q1 recorded; gates from dafny-refine on stay closed until it is settled
```

TLA+のモデルを書いて検査するところまでは進めますが、その先へは、要件を決める人が答えるまで進めません。

```console
$ rd-flow question answer account Q1 --text "2回目の取り消しは断る" --by 経理
[rd-flow] Q1 answered
```

モデルを検査したのは答えが出る前なので、TLA+の結果は無効になります。答えに合わせて必要ならモデルを直し、`tla check`をもう一度実行してください。`validate`は、`requirements.md`に`Q1`と書かれていることも確かめます。同梱のスキルは、こうした質問を探し、あなたに見せて、答えを待つようエージェントに指示します。ただし、rd-flowは誰も気づかなかった質問を見つけられません。答えが本当に人のものかどうかも判定できません。

## よく使うコマンド

```bash
rd-flow status account      # 仕様の現在の状況をJSONで表示
rd-flow question list account   # 質問と、決まったことの一覧
rd-flow gate account        # 実装に進める状態でなければ終了コード1
rd-flow dafny build account --target py   # コードを生成(cs, java, go, js, py, cpp, rs)
rd-flow help                # そのほかのコマンド
```

- `tla check`は、ルールが破られたときだけでなく、モデルの中に一度も起きない操作があるときも不合格になります。その操作については何も検査できていないためです。
- 各段階には、その前の検査に合格し、すべての質問が片付かないと進めません。検査済みのファイル、rd-flow、ツールのどれかが変わるか、質問に答えると、検査し直すまで結果は古いものとして扱われます。
- `--force`を付けると、そのコマンドに限って検査の合格を待たずに進めます。進めたことは記録に残ります。未回答の質問は`--force`でも飛ばせません。
- 検査と`validate`は、成功しなければ終了コード1を返すので、CIで使えます。ツールが入っていない場合は`skipped`となり、成功とは見なしません。
- 生成したコードは、`mapping.md`の行が指しているときだけ検査の対象になります。その場合は、最新のビルドで作られたものでなければ`validate`が失敗します。JavaScriptの出力を動かすには、プロジェクトにnpmパッケージの`bignumber.js`が必要です。

各段階の説明は[docs/workflow.md](docs/workflow.md)(英語)にあります。

## AIエージェントから使う

`rd-flow init`は、段階ごとのスキルを`.claude/skills/`に入れます。Claude Codeはこれを自動で読み込みます。シェルのコマンドではなくツールとしてrd-flowを呼び出せるようにするには、プロジェクトでMCPサーバーを追加します。

```bash
claude mcp add rd-flow -- node /path/to/rd-flow/bin/rd-flow.js mcp
```

ツールの一覧と、ほかのクライアントでの設定は[docs/mcp-boundaries.md](docs/mcp-boundaries.md)(英語)にあります。

## 以前の版から更新する

まず、rd-flow本体を更新します。

```bash
cd /path/to/rd-flow
git pull
npm install
```

次に、rd-flowを使っている各プロジェクトで実行します。

```bash
rd-flow init --force
rd-flow tools install --tool tla --force
```

`init --force`は、`.formal/settings/`と`.claude/skills/`にコピーされたファイルを置き換えます。編集している場合は、後で変更を戻せるように、先にコミットしてください。`--force`を付けない`init`は、これらのファイルを残し、新しい版と異なるものを一覧で示します。作成した仕様には影響しません。

検査の方法が変わる更新をすると、更新前の結果は無効になります。どれが無効かは`rd-flow status`で分かります。検査をやり直し、仕様をもう一度完了させてください。以前の版にはなかった点を指摘されることもあります。

```bash
rd-flow tla check <name>
rd-flow dafny verify <name>
rd-flow validate <name>
```

**`dafny/spec.dfy`に`TLA.Done`と`TLA.Refused`がない仕様がある場合**、以前の証明は無効になります。契約をTLA+のモデルから作り、操作できるかどうかも各操作が判定するようになったためです。古いファイルを別名で残し、中身を新しいファイルに移してください。操作の`requires`に書いていた条件は、`TLA.Refused`を返す判定に書き換えます。

```bash
rd-flow tla check <name>
mv .formal/specs/<name>/dafny/spec.dfy .formal/specs/<name>/dafny/spec.dfy.old
rd-flow dafny scaffold <name>
# 必要なメソッドの中身と補題を、新しいspec.dfyに写す
rd-flow dafny verify <name>
```

## プロジェクトに作られるもの

```
.formal/
  config.json          制限時間などの設定
  settings/            新しいファイルのテンプレートと、ルール(編集できます)
  specs/<name>/        仕様ごとのフォルダ。要件、tla/、dafny/、
                       implementation/、レポート、状況
  steering/            プロジェクト全体のメモ(任意)
  tools/               TLA+とDafny(コミットしません)
.claude/skills/        Claude Code向けの手順書
```

## rd-flow自体を開発する

実行時に使うパッケージは3つです。`manifest.yaml`を扱う[`yaml`](https://www.npmjs.com/package/yaml)、`rd-flow mcp`に使う[`@modelcontextprotocol/server`](https://www.npmjs.com/package/@modelcontextprotocol/server)、契約をTLA+と突き合わせるときにDafnyの出力が必要とする[`bignumber.js`](https://www.npmjs.com/package/bignumber.js)です。

```bash
npm test                  # 単体・結合テスト。TLA+とDafnyは不要
npm run smoke:all         # コマンドラインツールを通しで確認
npm run test:conformance  # 証明済みのDafnyの仕様と実際のコードが、同じ答えを返すか確認
npm run test:formal       # 契約の変換を、本物のTLA+とDafnyで確認
npm run verify:formal     # コミット済みの仕様を、一時的なコピーで検証し直す
```

`test:formal`と`verify:formal`には、Javaのほかに、このリポジトリに導入したTLA+とDafnyが必要です(`node bin/rd-flow.js tools install`)。CIは、すべてのプルリクエストと`main`へのプッシュで、これらをすべて実行します。

rd-flowは、自分自身のルールもrd-flowで検査しています。対象は、どの段階にいつ進めるか、結果がいつ古くなるかです。仕様は[`.formal/specs/phase-gates`](.formal/specs/phase-gates)にあります。その`mapping.md`に載っているファイル(`src/services/`の大半)を編集するプルリクエストは、CIが失敗します。対応がまだ正しいことを確かめ、`rd-flow validate phase-gates --accept-code`を実行し、結果をコミットしてください。

コードの構成は[docs/architecture.md](docs/architecture.md)(英語)で説明しています。

## ライセンス

[MIT](LICENSE)
