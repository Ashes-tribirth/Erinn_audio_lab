# 採譜・MML・試聴の調査（2026-12-16）

## 公開情報

- [マビモバ広場のMMLメーカー](https://mabimoba.jp/mml.html)は音源をブラウザのBasic PitchでMIDIに変換する。簡易シンセの音色はゲームとは異なると明記。MIDIの各音を単旋律の声部へ分解する。
- [MobiMML](https://mobimml.com/)はByteDanceとMagentaの2方式を掲げる。[公開されている旧版](https://github.com/Mobi-Lan/Mabinogi-MML-Converter)はMagenta Onsets and Framesを用いるが、旧版を現行サイトのソースと同一視しない。ByteDanceの[公式実装](https://github.com/bytedance/piano_transcription)はピアノ録音の採譜用で、歌入り混合曲への精度は別途検証が必要。
- [夜光MML工房](https://mml.mabi.tw/ja/)はMIDIからMMLへ変換し、SpessaSynthとFury Sound Packで再生する。音源からの採譜方式を公開していると確認できていない。[Furyの作者](https://www.mabicompose.com/lecture01/fury_soundpack_close)はゲームの楽器を録音・加工した音色と説明し、無断転載を禁止している。許諾なしに当サービスに同梱・配信していない。当サービスのTimGMはゲーム音色ではない。
- [MuScriptor](https://github.com/muscriptor/muscriptor)は複数楽器の採譜を目標とする。公開モデルは非商用ライセンス、提供元はHugging Faceでの条件同意・認証を要求する。iPhoneブラウザーだけで現実的な時間で動かせるかは未確認。外部サービスに音源は送らない。

## 同一音源での比較

FluidSynth/TimGMで生成した約8.7秒の3楽器40音を参照MIDIと比較。標準AI Basic Pitch（感度30）は41音を出力し39音が同じ音高かつ開始誤差50ms以内で一致。一致音の長さ誤差中央値77.4ms、終了時刻が50msまたは元音長20%以内の音は参照40音中17音。dettatoは40音を出力し40音一致、長さ誤差中央値2.3ms、終了時刻の同条件一致は40音。dettatoは同じマシンのNode.js/ONNX Runtime Web WASM・1スレッドで215.6秒かかった。これらは合成音源1曲の結果で、実曲、歌、スマートフォンの速度や精度を示さない。演奏データから同曲を直接MML化した場合は3・6パートとも40音一致、長さ誤差中央値2.9ms。比較はMML表現による丸めを含み、全曲に対する保証ではない。

3秒のフルート1音ではdettatoが2.997秒として採譜し、現行の標準方式は約3.45秒だった。ただし音源の余韻をどこで切るかは音色・曲に依存する。標準方式の終了しきい値を一律に上げる実験は、合成合奏の終了一致を改善する一方、歌唱サンプルの終了一致を下げたため不採用。

## 試聴の検証範囲

TimGM音色をSpessaSynthのオフライン処理で再生し、1秒後に始まる2秒のフルートと5秒後に始まるバイオリンを実波形で確認した（`node tests/preview-timing-audio.mjs <SF2>`）。これはシンセの時刻指定と出音の確認で、iPhone Safariのリアルタイム挙動、ゲーム内音色との一致、ユーザーの曲全体の品質を保証しない。

`tests/voice-preservation.mjs`では、主旋律と指定された3秒の音が別の伴奏で1秒に打ち切られる例と、空きパートがあるのに持続音を切る例を検証。今回の修正はこれらに対応するが、単一の混合音源では各音が主旋律か伴奏かはAIが確実に識別しておらず、旋律や音長全般の品質は未解決。
