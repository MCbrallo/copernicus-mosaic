<picture><source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset=".github/header-narrow-dark.svg"><source media="(max-width: 700px)" srcset=".github/header-narrow-light.svg"><source media="(prefers-color-scheme: dark)" srcset=".github/header-wide-dark.svg"><img src=".github/header-wide-light.svg" width="100%" alt="Copernicus Mosaic. Any photo, word or logo rebuilt from real Sentinel-2 views of Earth."></picture>

**[Make a mosaic](https://copernicus-mosaic.netlify.app)**

![The Earth rebuilt from 4,096 Sentinel-2 views](.github/mosaic.jpg)

Copernicus Mosaic rebuilds any photo, word or logo using real satellite images of Earth from Sentinel-2.

From far away the mosaic shows your picture. Up close, each tile is a real place. Tapping a tile shows where it is, the date of the image and a link to that spot in the Copernicus Browser. The library has 53,767 images of 7,039 places. Mosaics can be saved as high resolution posters.

## Built with

A single HTML file in JavaScript. The image library is hosted on [Hugging Face](https://huggingface.co/datasets/MCbrallo/copernicus-mosaic) and described in [docs/library.md](docs/library.md).

## Run it

```bash
node build.mjs
```

Then open `dist/index.html`. You need Node 18 or newer and an internet connection to load the library.

## How it was made

I designed the app and built the image library from Sentinel-2 scenes. The code was written by AI coding agents working from my instructions. I reviewed what they produced, set the checks it has to pass and tested it before publishing.

This repository is a public snapshot. Development happens in a private repository, so the history here starts at the published version.

## Licence

The code is under the [MIT licence](LICENSE). The image library contains modified Copernicus Sentinel data, processed by Michael Cebral.

Made by [Michael Cebral](https://mcebral.com) in Lugo, Galicia.
