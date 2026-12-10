# The library

The app holds no pictures of its own. Every tile comes from a public dataset on Hugging Face, [MCbrallo/copernicus-mosaic](https://huggingface.co/datasets/MCbrallo/copernicus-mosaic), and the app reads it straight from there. This page explains what is in it, so the code makes sense and anyone can point the app at a copy of their own.

## What the app downloads

Everything lives under `final/`.

| Path | What it is | When it loads |
|---|---|---|
| `final/index.json.gz` | The whole catalogue in one table, about 2.8 MB | On start |
| `final/index.json` | The same table without compression, about 12.7 MB | Only if the browser cannot unzip |
| `final/thumbs/NNN.webp` | Contact sheets of 32 pixel thumbnails, one per tile, used to paint the mosaic | Only the sheets a mosaic needs |
| `final/hires/NN/NNNNN.webp` | The full view of each tile, 256 pixels or more | When you zoom in, tap a tile or save a poster |

The hub allows 10,000 files per folder, so the full views are split into numbered folders. The index says how many go in each one.

## The index

The index is a list of rows plus a list of field names, which keeps the file small.

| Key | Meaning |
|---|---|
| `fields` | The names of the columns, in order |
| `rows` | One row per tile |
| `tc` | How many thumbnails sit on each side of a contact sheet |
| `hr` | Size in pixels of the full views |
| `hd` | How many full views go in each `hires` folder |

Each row carries these columns.

| Field | Meaning |
|---|---|
| `id` | Name of the view. Views of the same scene share the start of the name |
| `place` | The place it shows, as written on the tile card |
| `family` | Kind of landscape, used by the filters |
| `recipe` | Which Sentinel-2 bands were mixed to make the colours, true colour or another blend |
| `date` | Day the satellite took the picture |
| `lat`, `lon` | Where it is |
| `L`, `a`, `b` | Average colour of the whole tile in CIELAB |
| `g` | The same colour measured on a 2 by 2 grid, twelve numbers, so a tile can match the edges of a cell and not only its average |
| `mpp` | Metres per pixel, which gives the width on the ground |
| `wm` | Optional water mask, sixteen hex digits, used to draw words with coastlines |
| `credit`, `page` | Optional credit and link for views that come from a named source |

Matching a picture is mostly arithmetic on `g`. Each cell of your picture gets the same twelve numbers, and the app picks the tile whose numbers are closest. Two rules keep it from looking repetitive. A tile can only be used a set number of times, once by default, and two views of the same scene are never placed side by side.

## Using your own copy

Add `?base=` to the address with the folder that holds your own `index.json` and `thumbs`, for example `dist/index.html?base=http://localhost:8000/final/`.

## What is not here

The tiles were cut, scored and curated by a pipeline that runs in a separate Hugging Face Space. That pipeline is not part of this repository.
