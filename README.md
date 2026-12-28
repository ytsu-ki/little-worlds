# Little Worlds

Five interactive miniatures inspired by the canal towns of Jiangnan. Shake a snow globe to bring in spring, start a midnight countdown on a bridge, or unfold a town tucked inside a letter.

[![A glass snow globe with a miniature canal town, warm lanterns and winter fireworks](preview/snow-globe.jpg)](snow-globe/)

## Run the gallery

Clone the repository and start a local HTTP server from its root.

```sh
git clone https://github.com/ytsu-ki/little-worlds.git
cd little-worlds
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the gallery](http://127.0.0.1:8000/) in a WebGL 2 browser. Each piece has its own entry point. The gallery loads still previews, so you only load the scene you open. The snow globe requests its models and sound banks over HTTP and may take a moment to start.

## Explore

| Scene | Try this |
| --- | --- |
| [Water Town in Glass](snow-globe/) | Drag back and forth to change seasons. Press **Space** for fireworks or **S** to toggle sound. |
| [A New Year Letter](xinsui/) | Tap the cover and open the letter. Explore the town, or [write your own](http://127.0.0.1:8000/xinsui/index.html#write/plum) with one of three covers. |
| [Jiangnan in Miniature](jiangnan/) | Drag to orbit the town. Tap a tall lantern on the bridge or press **Space** for the countdown. |
| [Lights of the Year](dengming/) | Unfold the red card, then tap the water or a pine tree. |
| [Moonlit Crossing](huating/) | Open the card and use **1–8** to explore the landmarks. Press **Esc** to return. |

| [![A plum branch and a bridge on an ivory card](preview/xinsui.jpg)](xinsui/) | [![A tiny riverside village](preview/jiangnan.jpg)](jiangnan/) | [![Red folding card](preview/dengming.jpg)](dengming/) | [![Folded paper town under a full moon](preview/huating.jpg)](huating/) |
| :--: | :--: | :--: | :--: |
| A New Year Letter | Jiangnan in Miniature | Lights of the Year | Moonlit Crossing |

The gallery and this guide are in English. The individual pieces retain their original Chinese lettering, greetings and controls. In the letter editor, anyone with the full sharing link or saved card can read the message. A localhost link only works on the machine running the server.

## Project notes

The five folders are standalone static builds with their own assets. No package installation or build step is required. To move a piece, keep its folder structure intact. Preserve the exact bytes of the snow globe's three scene files.

See the [Three.js license](xinsui/assets/Three-MIT.txt), [Long Cang font license](xinsui/assets/LongCang-OFL.txt) and [snow globe recording credits](snow-globe/sound-credits.json). Additional third-party notices are embedded in the individual builds.
