> Archive note, December 2026. The original inputs for the completed batches were removed after verification. Keep these settings as a reference. Use the project README for new imports and checks against the retained edited masters.

# Reducing the strongest legacy filters

The user selected the McLeod photographs as the preferred visual direction after finding the first whole-collection pass insufficiently cohesive. On **17 December 2026**, they approved the refined 15-image recovery comparison and authorized applying it to the remaining heavily filtered photographs. The delivered collection now contains **48 recovered Fusion images and 195 retained edits**, including every McLeod photograph. Originals and website assets remain unchanged.

## Approved delivery

The current masters are in `photos/`. See the project README for the active workflow. Historical comparison previews were removed after delivery.

The exact 15 approved preview masters were reused byte for byte. The remaining 33 images were rendered directly from their original JPEGs. Individual neutral references and mixed-light corrections were reviewed; their final methods, curves, strength overrides, source hashes and output hashes are saved in `recovery-batch.json`, `recovery-regions.json` and the approved batch's `report.json`. The original unfiltered-looking competition image 008, neutral monochrome 018, naturally dim photograph 051, newspaper clipping 052 and low-resolution natural photograph 053 retain their earlier edits.

`recover.py` stages recoveries and verifies existing masters remain unchanged while staging. `deliver_recovery.py` validates an approved staged batch against its complete rollback copy, checks the exact approved preview hashes, checks dimensions/ICC/EXIF/XMP/IPTC/comments, checks monotonic curves and clipping, then installs the 48 replacement masters atomically from verified copies. It verifies the other 195 master hashes remain unchanged and refreshes the final report, gallery and affected QA sheets. Previously verified metadata/pixel checks are reused only for files whose current SHA-256 exactly matches the recorded verified bytes; changed files are fully decoded and checked again.

All 48 final recovery comparisons and the refreshed QA sheets were visually reviewed. The sampled QA threshold for additional full-black or full-white clipping was not exceeded. Pre-existing clipped highlights, compressed detail, strong vignettes and residual local casts remain source limitations in the issue report. The composite delivery configuration is `.local/photo-grade/final-config.json`; the full 243-master ledger is `final-report.json`. The main tonal configuration remains available for the 195 retained images and future clean photographs.

The delivery command is deliberately guarded: rerunning it after installation rejects master hashes that differ from the original rollback baseline. Use `finish.py verify` for a read-only master validation plus review-artifact refresh. Do not restage or reinstall into the same paths without preserving the current approved set.

## Approved preview provenance

Retired preview pages can only be recreated from the relevant inputs.

The selected photographs are 002, 003, 006, 007, 009, 010, 011, 012, 013, 015, 017, 022, 025, 030 and 047. Reference photographs are McLeod 062, 069, 077 and 088. Selection IDs resolve to exact source paths and hashes in the inventory and recovery report.

`recovery-regions.json` records manually inspected neutral surfaces, such as black weights, silver wall/roof panels, neutral clothing and rubber flooring. Actual blue foam mats and coloured clothes are not treated as neutral surfaces. Each source receives its own measured correction rather than a generic colour filter.

The default method fits three monotonic, bounded inverse channel curves through neutral reference samples. This can reduce a different cast in shadows and highlights when an old edit has raised the blue channel, suppressed red, or coloured the whites. The curves are regularized to avoid inversions and excessive noise amplification. Images 009 and 011 use smoothly varying chroma correction in Lab because the channel approach left less natural colour. Their luminance remains independent of that correction. The outdoor image 030 keeps the previously measured shadow/highlight correction with gentler contrast because neutralizing all daylight/shade colour made it too cool. Image 015 receives additional restrained chroma reduction. Sepia 007 and 012 retain their monochromatic appearance with much less brown/yellow tint; no colour is reconstructed.

After colour recovery, each image receives a restrained monotonic tonal balance toward neutral blacks, open shadows, moderate midtones and controlled highlights. No extra sharpening, generative processing, skin smoothing, upscaling, cropping or geometric changes are used. Existing grain, halos, vignette, clipped channels and lost tonal detail cannot be reliably reversed from these already edited JPEGs. They remain limitations of the source rather than claimed restorations of the original camera capture.

Configuration and all measured channel/chroma/tone curves are saved in the recovery report. JPEG masters are encoded once from the source at quality 97, 4:4:4, with the same metadata and dimension preservation used by the main pipeline. Trial masters are never re-encoded to make the refined masters; each refined master is generated afresh from its original.

To render the same current proposal into a new local review folder, from the project root:

```powershell
.local/photo-grade/venv/Scripts/python.exe scripts/photo-grade/recover.py --destination filter-recovery/new-review
```

The destination must remain inside `.local/photo-grade/`. Existing output images are never overwritten. `recover.py` verifies every original source hash and every existing edited-master hash before/after its run. The original whole-collection `profiles.json` is held unchanged; these recovery settings are separate. Review the rightmost column against the McLeod references before applying this revised treatment to additional filtered photographs.
