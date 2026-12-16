#!/bin/sh
set -eu
revision=6a7913db8687488090631fc6f82d0fde3c1ab516
mkdir -p dettato/model
for file in fb.bin fb_x0.bin frontend.json model-gru.onnx win.bin win_x0.bin; do
  curl --fail --location --retry 3 --output "dettato/model/$file" "https://huggingface.co/spaces/wesleiwpa/dettato-web/resolve/$revision/model/$file"
done
sha256sum -c dettato/model.sha256
test "$(wc -c < dettato/model/model-gru.onnx | tr -d ' ')" = 64136640
