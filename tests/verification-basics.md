# 基本処理の検証記録

2026年12月16日。Chromiumのモバイル表示で実行。実機iPhoneとゲーム内演奏は未検証。

- 音符の開始・終了・パート同期、休符、3和音・6和音、三連符と通常の細かい音符の混在、一定の曲中テンポ変更、長い楽譜、文字数上限、試聴と音色切替をテスト。
- MMLの時刻は入力と完全一致を保証しない。表現できる近い時刻に調整し、境界が密集して候補を作れない場合は全体を共通の細かさへ丸める。
- 読み込んだMIDIは各音の秒単位の位置を使う。テンポ変更の命令そのものはMMLへ出力されない。
- テスト用音源の音符位置と採譜結果の比較は `benchmark-basic-2026-12.json`。`onset_median_ms` と `duration_median_ms` は音高が一致し開始誤差50ms以内で対応づけられた音だけの誤差中央値であり、未検出音は含まれない。
- 音源は合成した単音・和音・ピアノ・複数楽器で、実曲全般の精度を示すものではない。ボーカル、iPhone実機、実ゲーム、長時間の音源全体、先行サービスとの同一曲比較はこの測定に含まれていない。
- 今回の4音源で標準AI方式の音長の誤差中央値は84〜261.5ms。音長の採譜は未解決。
- 参考: MabiIccoのモバイル向け出力 https://blog.fourthline.jp/mabiicco-v1-5-7/ 、音価の組み合わせ表 https://github.com/fourthline/mmlTools/blob/master/src/jp/fourthline/mmlTools/core/MMLTickTable.java 。コードのコピーは行っていない。

## 公式デコーダーと感度の比較（追加）

合成した4音源を、同じBasic Pitchモデルで現行の音符化処理とSpotify公式TypeScriptの `outputToNotesPoly`（公式READMEの例と同じ0.25/0.25/5）に通した。測定結果は `benchmark-official-2026-12.json`。公式実装はWASMでは初期化エラーが出たためCPUで測定し、現行処理はWASMで実行した。このため処理時間の比較は同条件ではない。

公式処理は4音源で開始誤差中央値が約4〜8ms（現行約12〜27ms）だった一方、検出音数は21〜118音（現行15〜54音）で余分な音が多く、音長の誤差中央値は曲によって良化・悪化した。そのため置き換えていない。

現行処理の感度30・50・70を同じ4音源で比較した結果は `benchmark-sensitivity-30.json`、`benchmark-basic-2026-12.json`、`benchmark-sensitivity-70.json`。感度30のF1は0.762/0.889/0.909/0.878、感度50は0.696/0.828/0.809/0.871、感度70は0.571/0.750/0.690/0.694。ただし合成音源4件のみで歌声入り実曲を含まないため、初期設定の変更を正当化できず、現状維持とした。

再現: `npm run build` の後、`npx esbuild tests/official-transcription.js --bundle --format=iife --platform=browser --outfile=dist/official-test.js` を実行し、`dist/official-test.html` にスクリプトを読み込むHTMLを置く。`tests/fixtures.py .qa-results/official-fixtures` で音源を生成し、ChromiumとPythonの依存関係を用意して `python tests/compare-official.py` を実行する。実声データのZIPが手元では無効だったため、この比較には含めていない。

## 長時間音源

合成音源を繰り返した約184.68秒のWAVを標準AIで採譜した。全体の評価は `benchmark-long-2026-12.json`、0〜60秒、60〜120秒、120〜185秒の区間別評価は `benchmark-long-segments-2026-12.json`。開始時刻の誤差中央値は各区間15.3ms、14.4ms、14.6ms。いずれも音高と開始位置で対応づけられた音だけを対象とする。長い実曲や、対応できなかった音について、ずれがないと保証する結果ではない。CPU負荷や端末により処理時間は変わる。

## 歌声サンプルと初期感度の比較

[BEGANSingのサンプル](https://github.com/SoonbeomChoi/BEGANSing/tree/master/sample_dataset)の `little_star.wav` と同梱 `little_star.mid` を取得し、MIDIを基準として比較した。約28秒、MIDIの42音。作者はデータ形式として、音声とMIDIの時間位置が合っていることを想定しているが、サンプルのMIDIが実際の歌声にどの精度で合わせられているかは検証できていない。音源そのものは再配布しない。

音高一致・開始誤差50ms以内を一致として評価したF1は、感度30が0.455（検出59、一致23）、感度50が0.393（検出70、一致22）、感度70が0.321（検出89、一致21）。一致した音の音長誤差中央値は順に82.0ms、99.3ms、115.3ms。4種類の合成音源とこの歌声サンプルでは感度30が感度50よりF1と音長誤差の両方で良好だったため、初期値を30に変更した。ただし歌声は1サンプルだけで、未検出音も多く、他の歌声や楽曲で改善を保証しない。ユーザーは感度を変更できる。

## 基本機能の再点検（2026年12月16日）

基準にした公開資料: [MabiIccoのモバイル出力](https://blog.fourthline.jp/mabiicco-v1-5-7/)、[モバイル向けテンポの扱い](https://blog.fourthline.jp/mabiicco-v1-5-10/)、[Basic Pitch公式](https://github.com/spotify/basic-pitch-ts)、[ファイル選択のcancelイベント](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/cancel_event)、[AppleのWeb Audio](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/Using_HTML5_Audio_Video/PlayingandSynthesizingSounds/PlayingandSynthesizingSounds.html)。

- MP3・WAVの標準AI採譜、複数ステムの読み込み、MIDI保存・再入力、3・6音のMML書き出しをテストした。MIDIはテンポ変化を秒の位置に直して扱うが、元のテンポ変更命令自体は出力しない。
- アプリの準備中の音源選択、読み込み失敗、同じファイルの再選択をテストした。
- パート音量の調整を追加。次の試聴とMMLのV値に反映され、0では試聴も無音となる。音色切替、通常音源の読み込み失敗時の軽量音源、停止直前に予約された音の取り消し、停止後の再試聴をテストした。
- 2,400文字を超えた場合は警告とコピー制限を行うが、自動で制限内へ収める機能は未実装。音域外の音はMML上では元の音程を保ち、ゲームで高さが変わり得ることを警告する。
- 音源分離や楽器の推奨は自動では行わない。複数ステムは曲頭をそろえてユーザーが用意した場合に読み込める。
- 検証はPC上のChromiumでスマートフォン画面を模したものであり、iPhone Safari実機、ゲーム内演奏、広範な歌入り実曲での品質は未検証。採譜精度や長い曲の文字数制限は引き続き課題。
- 表現を変えずにMMLを短くする処理を追加。16音の検証例では250文字から235文字になり、音高・各音の開始と長さは一致した。約3分の合成楽曲の6パート例では、ある和音パートが2,844文字から2,185文字になった一方、メロディは5,575文字から5,208文字で上限を超えた。全曲が上限内に収まるわけではない。比較時の音位置は元の音源そのものではなく、量子化・パート選択済みの変換結果である。
