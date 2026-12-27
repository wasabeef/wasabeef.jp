---
title: "Android エミュレータと iOS シミュレータをターミナルで管理する emu を作りました。"
description: "Android エミュレータと iOS シミュレータの一覧、起動、作成、削除を 1 つの画面で操作できる Rust 製の TUI ツール emu を紹介します。"
date: "2026-04-27"
tags: ["Android", "iOS", "Development Tools"]
---

こんにちは、わさびーふです。

今回は Android エミュレータと iOS シミュレータをターミナルから管理できる「[emu](https://github.com/wasabeef/emu)」を作ったので紹介しようと思います。

最初のリリースは去年の 6 月で、先日 v1.3.0 を出しました。v1.3.0 では、起動や一覧の更新、作成画面を開くところを速くしています。

※注意点として、Android Studio や Xcode の画面で困っていない方には、あまり参考にならないかもしれません。Flutter のように Android と iOS の両方を触る方や、ターミナルで過ごす時間が長い方向けの内容になります。

## emu とは

emu は、Android と iOS の仮想デバイスを 1 つの画面に並べて操作する TUI ツールです。 [lazygit](https://github.com/jesseduffield/lazygit) のような操作感を目指して、Rust と [Ratatui](https://ratatui.rs/) で書いています。

デバイスの操作はコマンドでもできますが、Android と iOS で使うものが違います。

```bash
# Android
avdmanager list avd
emulator -avd Pixel_9_API_36

# iOS
xcrun simctl list devices
xcrun simctl boot "iPhone 16"
```

emu は裏側でこれらのコマンドを呼んでいます。独自のエミュレータではないので、Android Studio や Xcode で作ったデバイスもそのまま一覧に出ますし、emu で作ったデバイスは Android Studio からも使えます。

画面はこんな感じです。実際の表示を簡略化しています。

```text
┌ Android (2) ─────┐┌ iOS (3) ─────────┐┌ Device Details ────────┐
│ ● Pixel 9 API 36 ││ ○ iPhone 16      ││ Pixel 9 API 36         │
│ ○ Pixel 8 API 35 ││ ○ iPhone 16 Pro  ││ ● Running              │
│                  ││ ○ iPad Pro       ││ RAM: 2048 MB           │
│                  ││                  ││ Storage: 8192 MB       │
└──────────────────┘└──────────────────┘└────────────────────────┘
┌ Logs ──────────────────────────────────────────────────────────┐
│ 起動中のデバイスのログ                                         │
└────────────────────────────────────────────────────────────────┘
```

左から Android、iOS、選択中のデバイスの詳細、下がログです。`●` が起動中、`○` が停止中になります。

動いているところは [README のデモ動画](https://github.com/wasabeef/emu#readme) で確認できます。

## 使い方

### Step 1: インストール

Homebrew で入ります。macOS と Linux に対応しています。

```bash
brew install wasabeef/emu-tap/emu
```

ソースからビルドする場合はこちらです。

```bash
git clone https://github.com/wasabeef/emu.git
cd emu
cargo install --path .
```

### Step 2: 環境を確認する

Android 側は Android SDK が必要です。`ANDROID_HOME` を設定して、`avdmanager`、`emulator`、`adb` に PATH を通しておきます。

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$PATH:$ANDROID_HOME/cmdline-tools/latest/bin"
export PATH="$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools"
```

iOS 側は macOS と Xcode が必要です。Linux では Android だけを扱えます。

設定できたら `emu --check` を実行します。画面を開かずに、デバイスを取得できるかだけを確認するオプションです。

```bash
emu --check
```

問題なければ、見つかったデバイスの数が出ます。

```text
Android manager ready: 1 device(s) discovered
iOS manager ready: 39 device(s) discovered
```

`ANDROID_HOME` がないと、次のように教えてくれます。

```text
Android SDK not found. Please set ANDROID_HOME or ANDROID_SDK_ROOT
```

`Unable to locate a Java Runtime` と出たら、JDK が見つかっていません。`avdmanager` が Java で動いているためで、`JAVA_HOME` を設定すると通ります。

### Step 3: 起動して操作する

引数なしで実行すると画面が開きます。

```bash
emu
```

`Tab` で Android と iOS を切り替えて、`j` / `k` でデバイスを選び、`Enter` で起動します。起動中のデバイスで `Enter` を押すと停止します。iOS の場合は Simulator アプリも一緒に開きます。

| キー                        | 動作                      |
| --------------------------- | ------------------------- |
| `Tab` / `h` / `l` / `←` `→` | Android と iOS の切り替え |
| `j` / `k` / `↑` `↓`         | デバイスの選択            |
| `Enter`                     | 起動、停止                |
| `c`                         | デバイスの作成            |
| `d`                         | デバイスの削除            |
| `w`                         | データの初期化（wipe）    |
| `i`                         | API Level の管理          |
| `r`                         | 一覧の更新                |
| `Shift + F`                 | ログの全画面表示          |
| `Shift + L`                 | ログのクリア              |
| `q`                         | 終了                      |

キーは画面の下にも出ているので、覚えなくても大丈夫です。

※ `d` と `w` は確認画面が出て、`y` を押すまで実行されません。ただし、どちらも元には戻せないので、対象のデバイス名は見てから押してください。

## デバイスを作る

`c` を押すと、選んでいるパネルに合わせた作成画面が開きます。`Tab` で項目を移動して、`←` / `→` で値を選びます。

### Android

| 項目         | 初期値           |
| ------------ | ---------------- |
| API Level    | 選択式           |
| Category     | All Devices      |
| Device Type  | 選択式           |
| RAM Size     | 2048 MB          |
| Storage Size | 8192 MB          |
| Name         | 選択に応じて入力 |

名前は `Pixel 9 API 36` のように、選んだ機種と API Level から自動で入ります。特にこだわりがなければ、そのまま `Enter` で作れます。

Category では Phone、Tablet、Wear、TV、Automotive、Desktop に絞り込めます。機種が多いので、タブレットや Wear OS のデバイスを探すときに便利です。

### iOS

iOS で選ぶのは、OS のバージョンと機種、名前だけです。こちらも `iPhone 17 Pro Max iOS 26` のように名前が自動で入ります。

## API Level を追加する

使いたい API Level がないときは、Android のパネルで `i` を押します。システムイメージが一覧で出て、インストール済みかどうかも分かります。

```text
Android System Images (4/23 installed)

API 36  ✅
API 35  ✅
API 34  📦
```

`✅` がインストール済み、`📦` がこれから入れられるものです。`Enter` でインストール、`d` でアンインストールします。

targetSdk を上げる時期は新しい API Level と古い API Level を行き来するので、`sdkmanager` の長いパッケージ名を調べずに済むのが地味に楽です。

## ログを見る

起動中のデバイスを選ぶと、下のパネルにログが流れます。Android は `adb logcat`、iOS は `log stream` の出力です。`Shift + F` で全画面になります。

起動したデバイスの様子を、別のターミナルを開かずにその場で眺められます。

## Flutter で使う

emu はデバイスの管理だけをするツールなので、アプリのビルドや実行はいつものコマンドを使います。

Flutter なら、emu で Android と iOS のデバイスを 1 台ずつ起動しておいて、別のターミナルで実行する形になります。

```bash
flutter run -d all
```

`-d all` を付けると、つながっているデバイスすべてで起動します。両方の見た目を並べて確認したいときに使えます。

## まとめ

Android と iOS のデバイス操作を 1 つの画面にまとめました。

- 一覧、起動、停止、作成、削除がキー操作だけでできる
- Android Studio や Xcode で作ったデバイスもそのまま使える
- 困ったら、まず `emu --check`

使ってみて気になるところがあれば、Issue で教えてもらえると助かります。

おしまい

GitHub: <https://github.com/wasabeef/emu>
