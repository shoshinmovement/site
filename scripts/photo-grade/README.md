> Archive note, December 2026. The original inputs for the completed batches were removed after verification. Keep these settings as a reference. Use the project README for new imports and checks against the retained edited masters.

# Shoshin photographic grading

Non-generative Python workflow for the `unedited-images` archive. No website file or original image is edited. On 16 December 2026, the user approved **C Defined Neutral** and requested stronger consistency of brightness, contrast, highlights and shadows. This approval is recorded in `profiles.json` version 2.

## Approved final collection

**Update — 17 December 2026:** the user subsequently approved a lighter reduction of the strongest legacy filters toward the McLeod aesthetic. The current collection combines 48 recovered Fusion photographs with 195 retained edits, including every McLeod photograph. See [RECOVERY.md](RECOVERY.md) for the approved batch, backup, measured inverse colour corrections and delivery verification. The 16 December Defined Neutral configuration below remains the baseline history, not the complete recipe for all current files.

The full-resolution files now live in `photos/`. Use `content/photo-library.json` to find them by ID. The old comparison sheets and review pages have been retired.

Defined Neutral now includes adaptive tonal consistency. Each source is first colour balanced and given the approved profile. A sampled analysis then measures deep blacks, shadows, detail-bearing midtones, highlights and whites. Midtone metering excludes very dark/bright pixels and gives priority to texture, reducing the influence of large featureless walls or floors. Transparent pixels are excluded. The common encoded-sRGB luminance targets are black 0.025, shadow 0.10, midtone 0.46, highlight 0.86 and white 0.965. These are finishing references, not a requirement to give unlike scenes identical histograms.

Each photograph receives its own bounded, monotonic cubic tonal curve. Corrections are limited to retain the original lighting, avoid flattening dark scenes, and protect skin and existing detail. The curve uses no local spatial tone mapping or HDR effects. The final white endpoint is 0.985; this controls bright regions without inventing missing highlight information. Monochrome remains on a luminance-only path. All fitted landmarks and curve nodes are retained in `tonal-plan.json` and `final-report.json`. Legacy colour casts and pre-existing clipping remain explicitly flagged.

Final visual QA also refined white balance individually in nine photographs (019, 046, 065, 131, 135, 155, 192, 207 and 225). Near-neutral bright surfaces provided a better reference than coloured flooring and midtone reflections in these scenes. The measured gains are retained as source-hash-checked overrides. Corrections were rendered afresh from the original files, then compared visually and verified for metadata, dimensions and clipping. The final collection has 243 masters and 11 QA sheets; 126 files carry review notes, mostly pre-existing resolution, clipping or creative-filter limits. No output exceeded the QA threshold for newly introduced full black/white clipping (0.3 percentage points of sampled pixels).

The sequence used for final processing and verification is:

```powershell
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/selfcheck.py
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/finish.py capture
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/grade.py plan --approved-profile C-defined-neutral
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/grade.py process --approved-profile C-defined-neutral
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/finish.py verify
```

`capture` records protected website/asset hashes once. `plan` fingerprints the current configuration and all source references; stale plans are rejected. `process` saves a progress journal after each verified master. `verify` checks the complete path set, output hashes, dimensions, orientation, ICC, retained EXIF/XMP, PNG transparency and monochrome neutrality, measures output clipping, confirms protected website hashes, and builds the final gallery. Review all final contact sheets visually as well.

## Review the first pass

Retired preview pages can only be recreated from the relevant inputs.

- **A Clean Neutral:** recommended starting point. Balanced, restrained colour and open shadows.
- **B Soft Warm:** slightly softer contrast and modest warmth. Does not tint monochrome.
- **C Defined Neutral:** somewhat more definition, deeper blacks and slightly quieter colour.

The profile differences are deliberately subtle. Corrections adapt to each image before the profile is applied. Check skin and shadow colour at full size, especially images 003, 009 and 047 with strong baked-in edits. Existing vignettes are retained, not added. Old clipping, missing detail and uneven local casts remain limitations; no HDR, inpainting, relighting, face reconstruction, body edits or generative operations are used.

## Install and run (PowerShell, from project root)

Use Python 3.11. The isolated environment lives in ignored `.local/photo-grade/venv/`.

```powershell
python -m venv .local/photo-grade/venv
.local/photo-grade/venv/Scripts/python.exe -m pip install -r scripts/photo-grade/requirements.txt
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/grade.py inventory
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/selfcheck.py
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/grade.py preview
```

Do not rerun `preview` into an existing preview directory. Archive the previous review folder, contact sheets, configuration snapshot and previews together before creating a new set. The script refuses to overwrite images, including previous outputs. Original SHA-256 hashes are recorded during inventory and rechecked before and after each render run. If sources change or new files arrive, rerun inventory first.

## Method and limits

1. Decode each original through its embedded ICC profile into sRGB. Untagged photographs are assumed sRGB and identified in the report. A malformed embedded profile is treated as an error, not silently discarded.
2. Analyze a maximum 900-pixel sample of each file: tonal percentiles, brightness, colour saturation, near-neutral colour evidence, clipping, apparent sharpness, dimensions and metadata. Review all source contact sheets visually. The retained `source-review.json` records this pass's visual findings against source hashes, including sepia and cool-tinted monochrome that RGB-equality detection would miss.
3. Apply bounded near-neutral white-balance correction where the scene supplies enough evidence. Never force the whole-frame average to grey. Individual overrides handle selected mixed-light cases. Four strongly filtered previews additionally use measured neutral reference patches to build a smooth luminance-indexed chroma correction curve. These curves reduce different shadow and highlight casts separately, with corrections capped at 0.105 per encoded channel. Reference regions, source hashes and measured curve nodes are saved in the configuration. Strong mixed casts may still require future manual local colour work after review.
4. Make small adaptive exposure and midtone corrections; avoid normalizing high-key walls or intentionally dark framing. Refine raised black points and flat white points conservatively. Use a smooth tonal function with a small shadow lift and controlled highlight shoulder. Clipped source detail cannot be recovered.
5. Restrain saturation more in heavily saturated sources, protecting plausible skin hues with a soft chromatic weighting. This is a colour heuristic, not face segmentation or a claim of physically measured skin accuracy. No skin smoothing or texture replacement occurs. Monochrome bypasses white balance, saturation and profile warmth; existing tint remains.
6. Use tiny-radius, thresholded luminance sharpening only on sufficiently large files that are not already strongly sharp. Edge changes are strictly limited. No denoising or local-contrast/HDR processing. Bounded-memory stripes preserve all pixels and avoid seams, including the 38 MP source.
7. Save JPEG once at quality 97 with 4:4:4 chroma and optimized lossless entropy coding. JPEG grading necessarily requires a new lossy encode; original compression artifacts remain. PNG is saved losslessly, with unchanged alpha. All audited sources are 8-bit RGB/RGBA. No upscaling, crop, rotation of stored pixels or aspect-ratio change.

Original pixel dimensions and EXIF orientation are retained. Existing EXIF (including maker notes), XMP, DPI, PNG text, JPEG APP13/IPTC/Photoshop and JPEG comments are carried over where present. Output is tagged with the working sRGB ICC profile, persisted in `sRGB.icc` so later runs use the exact same profile bytes. Colour-profile replacement is intentional; unknown container blocks, filesystem timestamps and obsolete multi-picture offsets are not guaranteed. Embedded historical thumbnails or editing instructions in retained metadata can still describe the original. The edited raster is the delivered appearance; the source remains the metadata authority. Date/copyright/camera tags are not fabricated.

`inventory.json` contains every source hash and measured assessment. `source-issues.csv` flags low resolution (short edge <900 pixels or <1 MP), existing highlight/channel/shadow clipping, possible casts, possible softness and visual concerns. Flags are review cues: bright lights or dark equipment may be intentional. Clipping estimates are sampled, not raw sensor diagnostics. Skin accuracy in mixed light is assessed visually because no colour-chart reference is available.

## Approval requirement for future new runs

Record the approved profile in `profiles.json`, setting `approval.approved` to `true`, `selected_profile` to its exact key, and documenting the user's approval in the note. Then run, for example:

```powershell
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/grade.py process --approved-profile A-clean-neutral
```

This creates `edited-images/` with the original relative structure and filenames. It refuses an existing destination and checks every source hash again. Reports, the final grading configuration and numbered final QA sheets are saved in `.local/photo-grade/`. Inspect all final sheets, then full-size images with issues, before handing over the collection. No deploy, website asset replacement, commit or push is part of this workflow.

For future photography, copy the same script and profile configuration, inventory the new sources, review monochrome/cast classifications and curate a fresh preview selection. Numerical bounds carry the aesthetic forward, while image-specific decisions remain reviewable. The current filename overrides apply to the reference archive; do not apply those overrides to unrelated photos reusing the same names.
