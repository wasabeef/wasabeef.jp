---
title: "targetSdk 37 で縦固定が効かなくなる前に、マンガの読書画面で確認したいこと"
description: "Android 17（API 37）では、大画面の縦固定を維持するための opt-out が使えなくなります。マンガの読書画面を例に、Compose と Flutter それぞれで、レイアウトと読書位置がどう変わるかを整理しました。"
date: "2026-07-07"
tags: ["Android", "Jetpack Compose", "Flutter"]
---

こんにちは、わさびーふです。

Android 17 が正式版になったので、そろそろ targetSdk 37 のことを考え始める時期です。今回気になっているのは、タブレットや折りたたみ端末で、アプリ側の縦固定が効かなくなる話です。

たとえばマンガアプリの読書画面。スマホの縦持ちを前提に `portrait` で固定していると、折りたたみを開いたときの横に広い画面は、そもそも想定していないかもしれません。見た目が崩れるのも困りますが、開いた瞬間に読んでいたページを見失う方がつらいです。

この記事では Android の仕様を確認したあと、Compose と Flutter で同じ読書画面を作るなら、どこを見ておくとよさそうかを書いてみます。

※ Android の挙動は公式ドキュメントをもとにしていて、API 37 の実機やエミュレータではまだ動かしていません。`adb` のコマンドと Compose のコードも、実行した結果ではなく例として載せています。Flutter の読書位置の話は、Flutter 3.44.1 の Widget test で確認しました。

## 実は、挙動が変わるのは targetSdk 36 から

最初に整理しておきたいのが、37 で新しい制限が増えるわけではないことです。大画面で縦固定やリサイズの制限が無視されるのは、 [Android 16 / targetSdk 36 の変更](https://developer.android.com/about/versions/16/behavior-changes-16) からです。37 では、それを一時的に避けるための opt-out がなくなります。

| targetSdk | 大画面での縦固定 | opt-out  |
| --------- | ---------------- | -------- |
| 36        | 無視される       | できる   |
| 37        | 無視される       | できない |

対象になるのは、Android 16 以降の端末で、最小幅がおよそ 600dp 以上の画面です。タブレットや、折りたたみの内側の画面が当てはまります。普通のスマホの縦固定は、これまで通り使えます。`android:appCategory` でゲームに分類しているアプリも対象外です。 [Android 17 での変更](https://developer.android.com/about/versions/17/changes/ff-restrictions-ignored)

無視されるのは `android:screenOrientation` だけではありません。

- `android:resizeableActivity`
- `android:minAspectRatio` / `android:maxAspectRatio`
- `setRequestedOrientation()` で指定した `portrait` や `landscape` など

マニフェストを直しただけだと、コードから向きを固定している画面を見落としそうです。両方を検索しておきます。

### opt-out を入れたままになっていないか

targetSdk 36 に上げたとき、`AndroidManifest.xml` にこれを足したプロジェクトもあると思います。

```xml
<property
    android:name="android.window.PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY"
    android:value="true" />
```

これが残っていると、36 の間は今まで通り動きます。そのまま 37 に上げたところで、初めて横に広い画面が出てくることになります。**36 で問題が出ていないから 37 も大丈夫、とは言えない**ので、まずはこの指定があるかを見ておきたいです。

targetSdk を上げる前に試すなら、 [互換性フレームワーク](https://developer.android.com/guide/app-compatibility/test-debug) の `UNIVERSAL_RESIZABLE_BY_DEFAULT` を使えます。

```bash
adb shell am compat enable UNIVERSAL_RESIZABLE_BY_DEFAULT com.example.reader

# 元に戻す
adb shell am compat reset UNIVERSAL_RESIZABLE_BY_DEFAULT com.example.reader
```

## 幅いっぱいに広げると、1 ページが画面に入らない

縦持ちだけを考えると、マンガのページは「幅いっぱいに表示」で困りません。縦横比が 2:3 のページなら、幅 400dp に対して高さは 600dp です。

これを幅 1024dp、高さ 768dp の画面で同じように表示すると、高さは 1536dp になります。画面に入るのはページの半分だけです。

1 ページずつめくる画面なら、幅だけでなく高さにも収まるようにします。Compose なら `ContentScale.Fit` です。

```kotlin
Image(
    painter = painter,
    contentDescription = "${page + 1} ページ",
    contentScale = ContentScale.Fit,
    modifier = Modifier.fillMaxSize(),
)
```

縦スクロールの作品や、作品紹介のような文章の画面なら、`Modifier.widthIn(max = 600.dp)` のように最大幅を決める方が合いそうです。横が余ったから見開きにする、というのは便利そうですが、それは別の機能として考えます。まずは今の画面が普通に読めるところまでにします。

## Compose では、読書位置をレイアウトの分岐より上に置く

横に広い画面なら、左に目次を出したくなります。幅で分けるとこんな感じです。

```kotlin
@Composable
fun ReaderScreen(pageCount: Int) {
    val pagerState = rememberPagerState { pageCount }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (maxWidth < 600.dp) {
            ReaderPager(pagerState, Modifier.fillMaxSize())
        } else {
            Row(Modifier.fillMaxSize()) {
                TableOfContents(Modifier.width(280.dp))
                ReaderPager(pagerState, Modifier.weight(1f))
            }
        }
    }
}
```

`TableOfContents` は目次、`ReaderPager` は受け取った `pagerState` を `HorizontalPager` に渡すだけの Composable です。

見ておきたいのは `rememberPagerState` の位置です。`if` の中でそれぞれ作ってしまうと、幅が変わって分岐が切り替わったときに別の状態になります。分岐の外に置いておけば、どちらのレイアウトでも同じ状態を使えます。

もうひとつ、Android では回転や折りたたみの開閉でウィンドウサイズが変わると、標準では `Activity` が作り直されます。`rememberPagerState` は現在のページを保存してくれますが、自分で持っている値が `remember` だけだと消えます。メニューの開閉や選択中の章など、残したいものは `rememberSaveable` か `ViewModel` の `SavedStateHandle` に置きます。 [UI の状態を保存する](https://developer.android.com/topic/libraries/architecture/saving-states)

## Flutter も対象になる

Flutter で作っていても、Android アプリなので同じ制限を受けます。 [`SystemChrome.setPreferredOrientations`](https://api.flutter.dev/flutter/services/SystemChrome/setPreferredOrientations.html) のドキュメントにも、targetSdk 36 以上で幅 600dp 以上の端末では、向きを設定できないと書かれています。

しかも、Flutter 3.44.1 の `flutter.targetSdkVersion` は 36 です。`android/app/build.gradle.kts` がテンプレートのままなら、targetSdk を上げた覚えがなくても、Flutter を更新したタイミングで 36 になっているかもしれません。opt-out を入れていなければ、大画面ではもう縦固定が効いていないことになります。

```kotlin
defaultConfig {
    targetSdk = flutter.targetSdkVersion
}
```

一方で、状態の消え方は Android と少し違います。Flutter のテンプレートは `android:configChanges` に `orientation` や `screenSize` などを指定しているので、回転や開閉で `Activity` が作り直されず、Dart 側の状態もそのまま残ります。

なので安心、と思ったのですが、レイアウトを切り替えると読書位置は普通に消えました。

### `PageController` を持っていても、先頭に戻る

さっきの Compose と同じように、広い画面だけ目次を出す Widget です。

```dart
class Reader extends StatelessWidget {
  const Reader({super.key, required this.controller, this.pagerKey});

  final PageController controller;
  final Key? pagerKey;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final pager = PageView.builder(
          key: pagerKey,
          controller: controller,
          itemCount: 40,
          itemBuilder: (_, index) => Center(child: Text('${index + 1} ページ')),
        );
        if (constraints.maxWidth < 600) return pager;

        return Row(
          children: [
            const SizedBox(width: 280, child: Text('目次')),
            Expanded(child: pager),
          ],
        );
      },
    );
  }
}
```

`PageController` は `LayoutBuilder` の外から渡しています。同じ controller を使っているので、位置も残りそうに見えます。

幅 400 × 高さ 800 で `jumpToPage(12)` をしてから、1024 × 768 に広げてみました。数字は 0 始まりです。

| `PageView` の key | 広げた後のページ |
| ----------------- | ---------------- |
| なし              | 0                |
| `PageStorageKey`  | 12               |

key がないと、先頭に戻ります。`PageView` の親が `Row` に変わると、Flutter からは別の場所の Widget に見えるので、中の状態が作り直されます。スクロール位置を持っているのは controller そのものではなく、`PageView` とつながっている `ScrollPosition` の方です。

[`PageStorageKey`](https://api.flutter.dev/flutter/widgets/PageStorageKey-class.html) を付けておくと、作り直されたときに前の位置を復元してくれます。複数の作品を開くなら、作品 ID などを含めて、作品ごとに違う値にしておきます。

```dart
Reader(
  controller: controller,
  pagerKey: PageStorageKey('reader-$bookId'),
)
```

これは Widget test でも確認できます。実機を開いたり閉じたりしなくて済むので、地味に助かります。

```dart
const phone = Size(400, 800);
const tablet = Size(1024, 768);

void main() {
  Future<double?> pageAfterUnfold(WidgetTester tester, Key? pagerKey) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = phone;
    addTearDown(tester.view.reset);

    final controller = PageController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: Reader(controller: controller, pagerKey: pagerKey),
      ),
    );
    controller.jumpToPage(12);
    await tester.pumpAndSettle();

    tester.view.physicalSize = tablet;
    await tester.pumpAndSettle();
    return controller.page;
  }

  testWidgets('Key がないと先頭に戻る', (tester) async {
    expect(await pageAfterUnfold(tester, null), 0);
  });

  testWidgets('PageStorageKey があれば読書位置が残る', (tester) async {
    expect(await pageAfterUnfold(tester, const PageStorageKey('reader')), 12);
  });
}
```

### 縦スクロールは、位置が残っていてもページがずれる

縦スクロールの作品だと、また別のずれ方をします。`ListView` が覚えているのは「何ページ目か」ではなく、先頭からのピクセル数だからです。

2:3 のページを幅いっぱいに並べて、`itemExtent` で高さを指定した `ListView.builder` を同じように広げてみました。

| 開いていたページ | 広げた後 | 元の幅に戻した後 |
| ---------------- | -------- | ---------------- |
| 5                | 1        | 5                |
| 12               | 4        | 12               |
| 30               | 11       | 30               |

スクロール位置のピクセル数は変わっていないのに、1 ページの高さが 600 から 1536 になったので、かなり前のページまで戻っています。閉じれば元に戻るので、バグ報告をもらっても気づきにくそうです。

`itemExtent` を指定しない場合は、1 ページ前にずれるだけで済みました。ただ、これは表示中の要素を基準に並べ直された結果なので、位置が保証されているとは考えない方がよさそうです。

対応としては、最大幅を決めて 1 ページの高さが変わらないようにするか、読書中のページ番号を別に持っておいて、幅が変わったらそのページへ移動します。サーバーに読書位置を送っているアプリなら、送る値もピクセル数ではなくページ番号にしておきたいです。

ちなみに Compose の `LazyColumn` は、先頭に見えている要素の番号と、そこからのずれで位置を持っています。同じ縦スクロールでも、Flutter とは確認するところが少し違います。

## まず見るところ

全画面をタブレット向けに作り直そうとすると、なかなか始められません。targetSdk を上げる前に、このくらいから見ていくのがよさそうです。

- `PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY` が残っていないか
- `screenOrientation` と `setRequestedOrientation()`、Flutter なら `setPreferredOrientations` を使っている画面はどこか
- その画面を広げたとき、操作に必要なボタンが画面の外に出ないか
- 途中まで読む、途中まで入力する。その状態で広げて、また戻しても続きから使えるか

個人的には、最後のひとつを先に見たいです。余白が広いのは見れば分かりますが、読書位置が消えるのは、途中まで読んでから開かないと気づけません。

## あとがき

縦固定は、画面のパターンを減らすための割り切りでもありました。それが大画面では使えなくなるので、正直ちょっと面倒です。

ただ、Flutter の読書位置のように、試してみると「そこで消えるのか」というのが見つかります。まずは一番長く使われる画面をひとつ選んで、開いて閉じるところから試してみるのがよさそうです。

おしまい
