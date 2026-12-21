#!/bin/bash
# Run from services/dilly-kitchen in Dillion before mirroring the service sources.
set -eu
mkdir -p shared/media shared/fonts
cp ../../dilly-deli/{icons.js,menu.js,deli.css,posts.json} shared/
cp ../../dilly-deli/media/{melt,dilly-deli}.webp shared/media/
cp ../../dilly-deli/fonts/* shared/fonts/
