#!/bin/sh
set -eu
mkdir -p soundfont
curl --fail --location --retry 3 --output soundfont/TimGM6mb.sf2 https://raw.githubusercontent.com/arbruijn/TimGM6mb/master/TimGM6mb.sf2
printf '%s\n' 'c5378b62028c920cb11e4803327983fee2f2cdff5dc89c708e39da417e51c854  soundfont/TimGM6mb.sf2' | sha256sum -c -
