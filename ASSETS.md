# Look-test assets

Every file in `public/look/` is loaded only on `/#look`. All are CC0 (public domain dedication) from Poly Haven.
No brands, logos or real vehicles are used. The bike is the game's own procedural model.

| File in `public/look/` | Used for | Source | Licence |
|---|---|---|---|
| `goegap_road_1k.hdr` | Sky, reflections, ambient light, and the sun (lamp direction and colour are measured from it) | https://polyhaven.com/a/goegap_road | CC0 1.0 |
| `asphalt_02_diff_1k.jpg`, `asphalt_02_nor_gl_1k.jpg`, `asphalt_02_rough_1k.jpg`, `asphalt_02_ao_1k.jpg` | Road surface (colour, OpenGL normal, roughness, AO) | https://polyhaven.com/a/asphalt_02 | CC0 1.0 |
| `gravel_concrete_03_*_1k.jpg` (diff, nor_gl, rough, ao) | Gravel shoulder | https://polyhaven.com/a/gravel_concrete_03 | CC0 1.0 |
| `coast_sand_02_*_1k.jpg` (diff, nor_gl, rough, ao) | Sand beside the shoulder | https://polyhaven.com/a/coast_sand_02 | CC0 1.0 |
| `dry_ground_rocks_*_1k.jpg` (diff, nor_gl, rough, ao) | Rocky ground further out | https://polyhaven.com/a/dry_ground_rocks | CC0 1.0 |

Notes:
- Poly Haven's CC0 terms: https://polyhaven.com/license
- The HDRI sun peak is at about 6.6 degrees above the horizon. It is lower than a real late-morning sun.
- The sun colour is taken from the HDRI and is warm (R 1.0, G 0.59, B 0.22). The look test uses it as measured.
- The textures are 1k JPG. KTX2 (Basis) compression is not done yet, see the report in the commit message.
