# Look-test assets

Every file in `public/look/` is loaded only on `/#look`. All are CC0 (public domain dedication) from Poly Haven.
No brands, logos or real vehicles are used. The bike is the game's own procedural model.

| File in `public/look/` | Used for | Source | Licence |
|---|---|---|---|
| `goegap_1k.hdr` | Lighting: sky reflections and ambient light (PMREM) | https://polyhaven.com/a/goegap | CC0 1.0 |
| `goegap_sky_4k.jpg` | Visible sky picture (4096 x 2048, Poly Haven's tonemapped version of goegap, resized from 8192 x 4096) | https://polyhaven.com/a/goegap | CC0 1.0 |
| `asphalt_02_diff_1k.jpg`, `asphalt_02_nor_gl_1k.jpg`, `asphalt_02_rough_1k.jpg`, `asphalt_02_ao_1k.jpg` | Road surface (colour, OpenGL normal, roughness, AO) | https://polyhaven.com/a/asphalt_02 | CC0 1.0 |
| `gravel_concrete_03_*_1k.jpg` (diff, nor_gl, rough, ao) | Gravel shoulder | https://polyhaven.com/a/gravel_concrete_03 | CC0 1.0 |
| `coast_sand_02_*_1k.jpg` (diff, nor_gl, rough, ao) | Sand beside the shoulder | https://polyhaven.com/a/coast_sand_02 | CC0 1.0 |
| `dry_ground_rocks_*_1k.jpg` (diff, nor_gl, rough, ao) | Rocky ground further out | https://polyhaven.com/a/dry_ground_rocks | CC0 1.0 |

Notes:
- Poly Haven's CC0 terms: https://polyhaven.com/license
- Sun height was measured on 1k candidates from their 30 brightest pixels. goegap is 46.7 degrees up at azimuth 38.8 degrees. Other candidates measured: dry_cracked_lake 49.7, kloofendal_43d_clear_puresky 43.1, qwantani_noon_puresky 50.0, pizzo_pernice 53.3, nowhere_road 77.4, rustig_koppie 28.5, qwantani_puresky 28.2. goegap was chosen for its arid desert tags and clear sky.
- The lamp is near-white (#ffffff). Its direction is the measured sun, not the warm colour of the HDRI.
- The textures are 1k JPG. KTX2 (Basis) compression is not done yet, see the report in the commit message.
