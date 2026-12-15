# Erin Audio Lab の根拠資料

調査日 2026年12月15日（日本時間）。日本版「マビノギモバイル」の入力欄を対象とする。PC版の文字数、楽器音域、歌唱トラックは仕様に含めていない。

## 楽譜と楽器

| 項目 | 確認できた範囲 | 根拠 |
|---|---|---|
| 楽譜 | 初期はメロディ1欄と和音2欄。和音追加で合計6欄まで。各欄へMMLを貼り付け、個別にミュートして試聴できる | [日本公式ガイド](https://mabinogimobile.nexon.co.jp/about/guide/3541657) |
| 合奏 | 演奏中の他プレイヤーに近づき、装備した楽器でその人の演奏中の楽譜に参加する。参加人数の日本版上限、別譜面の同期、参加順による担当欄の規則は確認できない | [日本公式ガイド](https://mabinogimobile.nexon.co.jp/about/guide/3541657) |
| 最大文字数 | 各欄2,400文字。日本のプレイヤーによる記録が2件あり、うち1件は境界値で確認。公式日本語ガイドは文字数を明記していない | [診断MMLを使った記録](https://quest.mabimoba.workers.dev/life/music/)・[日本版作曲画面での記録](https://note.com/grainne_tar/n/nd0edf5ca3808) |
| 構文・音高 | 日本版の診断記録では、発音する範囲はO1のミからO7のファ。O4のドをMIDI 60とする変換なら28〜101に相当する。相対オクターブ、長さ指定、付点、同音の音名を繰り返すタイを確認したと報告されている。個々の楽器固有の最低音・最高音を全種類について測定した資料は確認できない | [診断記録](https://quest.mabimoba.workers.dev/life/music/) |
| テンポ | 上記診断では欄ごとにテンポが読まれる。全欄に同一テンポを明記すると再現しやすい。日本版で受理する数値の厳密な上下限は確認できない | [診断記録](https://quest.mabimoba.workers.dev/life/music/) |
| 発音数 | 単音と和音楽器があり、楽器とグレードで演奏可能な音数が変わる。6欄を入力できることから、1本の楽器で6音すべて鳴らせるとは判断できない | [日本公式ガイド](https://mabinogimobile.nexon.co.jp/about/guide/3541657)・[日本版3和音リュート使用例](https://note.com/grainne_tar/n/nd0edf5ca3808) |

| 日本版で記録を確認した楽器 | 種類・グレード | 資料 |
|---|---|---|
| リュート、マンドリン | 通常、2和音、3和音。エスニック系にも各グレードがある | [店売り一覧](https://gamewith.jp/mabinogimobile/583218)・[現地調査](https://quest.mabimoba.workers.dev/life/music/) |
| ピアノ | バンホールに通常・2和音・3和音版。ベルベット系にも各グレードがある。10月の限定デザインとは別に常設の店売りが報告されている | [日本版攻略・12月掲載](https://gamewith.jp/mabinogimobile/583218) |
| フルート、バイオリン、シャリュモー、シロフォン | 各通常品およびエスニック系。フルートは単音の例として紹介。過去の限定シャリュモーには1〜3和音の種類がある | [店売り一覧](https://gamewith.jp/mabinogimobile/583218)・[限定品のゲーム内表示の記録](https://quest.mabimoba.workers.dev/life/music/) |
| バスドラム | 10月の期間限定楽器選択ボックスでの実装記録あり。音高と打音の対応表は確認できない | [現地調査](https://quest.mabimoba.workers.dev/life/music/) |

以上は出典が明らかな楽器種。日本公式の12月16日更新予告には「森の賛美楽器選択ボックス」の販売終了が記載されている。全限定デザインの収録や現時点での入手可否を保証しない。[日本公式告知](https://mabinogimobile.nexon.co.jp/news/notice/3605078)

## 外部サービスと公開技術

| 候補 | 公式資料から確認した実装・条件 | 利用判断 |
|---|---|---|
| MobiMML | MP3・WAV・MIDIをブラウザー内で処理。AI採譜、旋律と和音の振り分け、ピアノロールと文字数管理を案内。公開ソースの配布元・再配布許諾・推論モデル名は確認できない。[サービス](https://mobimml.com/) | 操作と出力形式を調査。コードや内部APIは使用しない |
| MuScriptor | 混合音を複数の楽器のMIDIへ変換。Pythonによる推論。公開コードはMIT、モデルは別途CC BY-NC 4.0。Hugging Faceで条件に同意し認証する仕組み。[公式デモ](https://muscriptor.kyutai.org/)・[公開実装とモデル条件](https://github.com/muscriptor/muscriptor) | 混合音に有望。利用者ごとの認証や外部推論サーバーを必要としない構成を優先。公式Webサービスで作成したMIDIは直接読み込める形式 |
| Basic Pitch（Python） | 多声音源から音符とピッチベンドを検出。単一楽器の音源で最適に動くと明記。CPU用推論経路あり。Apache-2.0。[公式ソース](https://github.com/spotify/basic-pitch) | ステムを分けて採譜する根拠。静的ホスティング向けには同系列のTypeScript版が候補 |
| Basic Pitch TypeScript | TensorFlow.jsを使い、毎秒22,050サンプルのモノラル波形からフレーム、オンセットなどを得て音符化する。公式パッケージにモデルを同梱。Apache-2.0。[公式ソース](https://github.com/spotify/basic-pitch-ts) | ブラウザー内で配布済みモデルを実行でき、音声アップロード先や推論APIの従量課金が不要 |
| Google Magenta | Pythonプロジェクトはアーカイブ。Onsets and FramesにはTensorFlow.js版もあり、ブラウザー上でピアノ独奏の多声採譜ができる。PythonリポジトリはApache-2.0。[公式ソース](https://github.com/magenta/magenta)・[ブラウザー版の解説](https://magenta.tensorflow.org/oaf-js) | ピアノに絞った候補。多数の楽器や歌が入った音源での性能を、この説明から保証することはできない |
| Demucs | ミックスをボーカル、ベース、ドラム等の音声に分けるPyTorch実装。元リポジトリは保守終了。コードはMIT。[README](https://raw.githubusercontent.com/facebookresearch/demucs/main/README.md)・[ライセンス](https://raw.githubusercontent.com/facebookresearch/demucs/main/LICENSE) | 分離後のステムを採譜する段階で利用可能。Demucsの出力だけではMIDIもMMLも得られない。外部の重みの再配布は本調査で判断していない |
| ByteDance Piano Transcription | ピアノの打鍵・離鍵時刻およびペダルを推定するPyTorch実装。学習データ、推論デモ、事前学習済みモデルへの導線あり。リポジトリREADMEが示すライセンスはApache 2.0。[公式ソース](https://github.com/bytedance/piano_transcription) | ピアノ専用比較候補。現状のブラウザー実装への移植、別配布のチェックポイントの条件および実機速度は未確認 |
| 台湾・愛爾琳網 | 音声をMMLに変換し、旋律＋和声5欄を個別に試聴。2026年12月15日表示ではMP3/M4A/WAV、20MB・6分まで。音色は近似との明記あり。実装の公開元、モデル名、再配布ライセンスは確認できない。[公式変換画面](https://erinn.tw/compose) | 6欄の比較試聴とコピーの参考。ソース転用やAPI呼び出しは採用しない |

モデルの公開資料にある得意分野と、このサービスを使って測った精度・所要時間は別の情報である。この表には異なるデータセットのスコアを横並びにせず、同一音源で行った測定のみを開発時の検証結果として扱う。
