---
title: "Android CLI の LeakCanary を Gemini と使うなら、どこまで任せられるか"
description: "Android CLI に追加された LeakCanary で、破棄済みの Activity を保持する参照を調べます。Gemini に修正を頼むときに渡す情報と、修正前後の確認方法も整理しました。"
date: "2026-12-15"
tags: ["Android", "LeakCanary", "Gemini"]
---

こんにちは、わさびーふです。

12 月版の Android CLI に [`android profiler leakcanary`](https://developer.android.com/tools/agents/android-cli/release-notes) が追加されました。LeakCanary 自体は前からありますが、今回気になったのは、画面を往復して取ったリークのレポートを、そのまま Gemini に読ませられそうなことです。

たとえばマンガアプリで、作品一覧から読書画面を開いて戻る。これを繰り返すと、閉じたはずの画面がメモリに残ることがあります。Gemini にコードを直してもらうとして、何を渡せば原因までたどれるのか。修正後に同じ画面を何度か往復して、レポートを取り直すところまで考えてみます。

コマンドの手順は、12 月時点の [公式リファレンス](https://developer.android.com/tools/agents/android-cli/commands/profiler_leakcanary?hl=ja) と 12 月版のリリースノートをもとにしています。修正前後の計測は Pixel 7a（API 34）のエミュレータで実際に回しました。Gemini にはまだ実際に依頼していないので、後半の依頼文と分担の話は、計測結果を見たうえでの考えです。

## 閉じた画面を、誰がまだ持っているのか

`Activity` が破棄されても、どこかに強参照が残っていると GC では回収できません。たとえば、アプリの起動中ずっと生きているシングルトンに、`Activity` を捕まえたリスナーを登録して解除しなかった場合です。

LeakCanary は、回収されるはずなのに残っているオブジェクトを見つけると、ヒープダンプを解析して、どこから参照がつながっているかを出してくれます。Android CLI ではダンプを取ったあと、PC 側で Shark を使って解析します。 [LeakCanary の仕組み](https://square.github.io/leakcanary/fundamentals-how-leakcanary-works/)

画像をたくさん表示してメモリが増えた、というだけなら、まずリークかどうかを確かめます。画像キャッシュが大きいだけかもしれないし、C++ 側の割り当てが増えているかもしれません。その場合は [メモリの割り当てやヒープ全体](https://developer.android.com/topic/performance/issues/memory-usage) を見る方が切り分けやすいです。

## まず小さいアプリでリークを作る

セットアップは [Android CLI の配布ページ](https://developer.android.com/tools/agents/android-cli/download) から。ここでは 2026 年 12 月版 `1.1.17205650` を前提にします。Android 10（API 29）以上の実機かエミュレータを用意して、アプリモジュールの `build.gradle.kts` に足します。

```kotlin
dependencies {
    debugImplementation("com.android.tools.studio.leakcanary:leakcanary:1.1.0")
}
```

CLI が見るのは Studio LeakCanary の方です。これには Square 版の 2.14 が含まれています。すでに Square 版を直接入れているプロジェクトなら、両方をそのまま足す前に、デバッグ用の依存を確認した方がよさそうです。 [start のリファレンス](https://developer.android.com/tools/agents/android-cli/commands/profiler_leakcanary_start?hl=ja)

サンプルには一覧と読書画面だけ用意します。ページが変わったときのリスナーを、`ReaderActivity` から `ReadingEvents` に登録します。再現のため、ここではわざと登録解除を書いていません。

```kotlin
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            Button(onClick = { startActivity(Intent(this, ReaderActivity::class.java)) }) {
                Text("読書画面を開く")
            }
        }
    }
}

object ReadingEvents {
    private val listeners = mutableSetOf<(Int) -> Unit>()

    fun addListener(listener: (Int) -> Unit) {
        listeners += listener
    }

    fun removeListener(listener: (Int) -> Unit) {
        listeners -= listener
    }

    fun emit(page: Int) {
        listeners.toList().forEach { it(page) }
    }
}

class ReaderActivity : ComponentActivity() {
    private var currentPage by mutableIntStateOf(0)
    private val pageListener: (Int) -> Unit = { page -> currentPage = page }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ReadingEvents.addListener(pageListener)
        setContent {
            Button(onClick = { ReadingEvents.emit(currentPage + 1) }) {
                Text("次のページ（現在: ${currentPage + 1}）")
            }
        }
    }
    // 意図的に登録解除しない。
}
```

Compose の Empty Activity を土台にして、同じパッケージに置きます。`AndroidManifest.xml` の `<application>` に `<activity android:name=".ReaderActivity" android:exported="false" />` を追加してください。

この例だと、ページ送りをしなくても、一覧に戻ったあとに `ReadingEvents` がリスナーを持ち続けます。ホームボタンでアプリを背景に回すだけだと、画面が破棄されたか分かりません。一覧から読書画面を開いて「戻る」操作にそろえて、必要なら `onDestroy()` のログも見ます。

## `dump` が成功しても、リークなしとは限らない

プロジェクトのルートでモニタリングを開始します。以下は `:app` の `debug` を使う例です。`--variant` は省略しても `debug` ですが、product flavor があるモジュールでは `freeDebug` のように指定します。端末が複数ある場合は `--device` でそろえます。

```bash
mkdir -p artifacts/leakcanary
android profiler leakcanary start --project=. --module=:app --variant=debug \
  --session=reader-before --output=artifacts/leakcanary/before --no-auto-dump

# 一覧 → 読書画面 → 戻る、を同じ手順で数回繰り返す。
# 戻ったあと数秒待って、events で保持オブジェクト数が増えたのを見てから dump する。
android profiler leakcanary events --session=reader-before
android profiler leakcanary dump --session=reader-before
android profiler leakcanary stop --session=reader-before
```

`--project` ならビルド・インストール・起動までやってくれて、APK に Studio LeakCanary が入っているかも確認してくれます。すでに起動しているアプリに付けるだけなら `--package=<applicationId>` で大丈夫です。今回は画面操作の途中で自動ダンプが入らないように `--no-auto-dump` を指定して、往復のあとに `dump` しています。

ここで気をつけたいのが、**保持されたオブジェクトがない場合、`dump` はダンプをせずに終了コード 0 で戻る**ことです。コマンドが通っただけでは、リークを測れたのか分かりません。LeakCanary は画面が破棄されてから少し待って「保持されている」と判定するので、戻ってすぐ `dump` すると 0 件のまま終わることがあります。`events` で保持オブジェクト数やダンプの状況を見て、`stop` まで実行します。`stop` はレポートが不完全なとき（監視が途中で止まった、最後のダンプに失敗した、など）に終了コード 1 を返すので、ここも見ておきます。実行ごとのフォルダに `leaks.txt` と `traces/` が出るので、前後で出力先を分けておくと追いやすいです。 [events](https://developer.android.com/tools/agents/android-cli/commands/profiler_leakcanary_events?hl=ja) / [dump](https://developer.android.com/tools/agents/android-cli/commands/profiler_leakcanary_dump?hl=ja) / [stop](https://developer.android.com/tools/agents/android-cli/commands/profiler_leakcanary_stop?hl=ja)

### 実際に回してみた

Pixel 7a（API 34）のエミュレータで、読書画面を 3 回往復しました。`events` では 1 往復ごとに保持オブジェクトが 2 個ずつ増えています。

```text
16:01:03 [Retained] New retained objects: 2 (automatic heap dumps off)
16:01:07 [Retained] New retained objects: 4 (automatic heap dumps off)
16:01:11 [Retained] New retained objects: 6 (automatic heap dumps off)
reader-before monitoring: 6 retained object(s) (automatic heap dumps off), 0 leaking object(s) detected.
```

`dump` のあとに `stop` すると、`leaks.txt` にはこうまとまっていました。保持は 6 個でしたが、ヒープを解析した結果としてリークと判定されたのは、往復した回数と同じ 3 個の `ReaderActivity` です。

```text
Leaks: 1 group(s), 3 leaking object(s)

1. com.example.leakreader.ReaderActivity (App leak)
   Leaking objects: 3
   Retained size:   92311 bytes (92.3 kB) on average
   Description:     ReadingEvents.listeners
   Traces:          traces/leak_001.txt
```

`traces/leak_001.txt` の後半を抜粋すると、こうなっています（`Retaining …` の行は省いています）。

```text
├─ com.example.leakreader.ReadingEvents class
│    Leaking: NO (a class is never leaking)
│    ↓ static ReadingEvents.listeners
│                           ~~~~~~~~~
├─ java.util.LinkedHashSet instance
│    Leaking: UNKNOWN
│    ↓ LinkedHashSet[element()]
│                   ~~~~~~~~~~~
├─ com.example.leakreader.ReaderActivity$$ExternalSyntheticLambda3 instance
│    Leaking: UNKNOWN
│    f$0 instance of com.example.leakreader.ReaderActivity with mDestroyed = true
│    ↓ ReaderActivity$$ExternalSyntheticLambda3.f$0
│                                               ~~~
╰→ com.example.leakreader.ReaderActivity instance
     Leaking: YES (ObjectWatcher was watching this because com.example.leakreader.ReaderActivity received Activity#onDestroy() callback and Activity#mDestroyed is true)
```

## Gemini には、直す前に参照経路を説明してもらう

ここで気づいたのは、トレースに **`pageListener` というフィールド名が出てこない**ことです。ラムダは `ReaderActivity$$ExternalSyntheticLambda3` という合成クラスになっていて、その `f$0` が `ReaderActivity` を持っています。`ReadingEvents.listeners → LinkedHashSet → 合成ラムダ → ReaderActivity` まではトレースから読めますが、その合成ラムダがソースのどれなのかは、コードと突き合わせないと分かりません。トレースの `~~~` は疑わしい参照の目印ですが、そこが必ず直す行というわけではありません。たとえばコレクションの内部に下線が出ても、まず見たいのは誰がそこにリスナーを入れたかです。 [トレースの読み方](https://square.github.io/leakcanary/fundamentals-fixing-a-memory-leak/)

「このリークを直して」だけでも変更はできそうですが、今回はレポートとソースがどうつながるかを先に説明してもらいます。依頼文は、たとえば次のようにします。

```text
leaks.txt と traces/ を読んで、MainActivity.kt と突き合わせながら、
破棄された ReaderActivity を持っている合成ラムダがソースのどこにあたるか、
登録箇所と一緒に教えてください。

ページ更新の挙動は変えず、不要になったリスナーだけを解除してください。
修正後は同じ端末・同じ画面操作で再計測し、別のフォルダに結果を残してください。
操作や計測を実行できなかった場合は、未確認として報告してください。
```

この構成なら、まずは `onDestroy()` で登録時と同じリスナーを解除するのが素直です。

```kotlin
override fun onDestroy() {
    ReadingEvents.removeListener(pageListener)
    super.onDestroy()
}
```

実際の画面で、表示中にしかいらないリスナーなら `onStart()` / `onStop()` で管理する方が合う場合もあります。とりあえず `WeakReference` にするより、**どこまで必要な参照なのか**を説明できる修正にしたいです。

なお、Android Studio の Profiler にも LeakCanary の統合があり、10 月の Android Dev Summit では、Canary 版の Android Studio で使える [Fix with AI](https://developer.android.com/blog/posts/android-dev-summit-26-developer-tools-performance) が紹介されていました。今回はそのボタンがあるかどうかに関係なく、CLI のレポートを Gemini に渡すやり方です。実案件なら、ユーザーデータが入り得る生のヒープダンプはそのまま AI に渡さず、必要なトレースだけ扱います。

## 修正前と同じ操作を、もう一度やる

修正後は `--session=reader-after` と `--output=artifacts/leakcanary/after` に変えて再計測します。端末、ビルド、画面の往復回数、計測のタイミングは変えません。

- 修正前は、破棄された `ReaderActivity` がトレースに出る。
- 修正後は、同じ操作をしても、その参照経路が出ない。
- 読書画面を開いている間は、ページ送りが今まで通り動く。

`onDestroy()` の修正を入れて、同じエミュレータで 3 回往復しました。保持オブジェクトは 0 個のままで、`dump` はダンプせずに戻っています。前の節で書いた「`dump` が通ってもリークなしとは限らない」状態がまさにこれで、終了コードは 0 でした。

```text
16:12:33 [Retained] New retained objects: 0 (automatic heap dumps off)
Heap dump skipped: no objects are retained.
Session reader-after stopped: 0 leaking object(s) detected in total, in 0 distinct group(s).
```

なので、0 件を「直った」と読む前に、読書画面が本当に開いて閉じたかを別に確認しました。修正前の 3 往復は、リークした `ReaderActivity` が 3 個あったことで裏付けられています。logcat の `Displayed com.example.leakreader/.ReaderActivity` は前後合わせて 6 回出ていたので、修正後も同じく 3 回開けていたと見ています。ページ送りも「次のページ（現在: 1）」から 2 回押して「現在: 3」になることを確認しています。

最初からトレースが出ないと、修正後に 0 件でも比較になりません。モニタリングが起動できていない、アプリのプロセスが途中で終わった、といったケースも別扱いです。セッションはプロセスが終わるか、`leakcanary` コマンドを実行しないまま 30 分たつと切れるので、往復に時間をかけすぎないようにします。言えるのは「この操作で、同じリークが再現しなくなった」まで。アプリ全体にリークがないという話ではありません。

## あとがき

最初から CI で全画面を回すより、まずは戻る操作が多い画面を一つ選んで、同じ手順でレポートが取れるか確認してみようと思います。再現手順が決まれば、Gemini にどこまで任せるかも考えやすくなります。

まだ試していないので予想ですが、今のところは、レポートから参照経路を説明してもらうところと、修正後の再計測までは Gemini に任せて、どの参照を残すかは人が決める、という分担を考えています。個人的には、修正のコードより、**修正前のトレースと、同じ操作をしたあとの結果が一緒に返ってくること**の方が助かります。そこまであれば、レビューで「なぜこの差分なのか」をたどれます。

おしまい
