# Shoshin Movement

A static homepage, About page, privacy policy, custom 404 page and unlisted Programs questionnaire for Dave D’Amore’s personal training and program design in Preston, Melbourne. The About timeline and photo archive document the three former Cairns locations. There is no runtime framework, package installation or database on the host.

## Run and verify

Use a recent Node.js LTS release for the local server and tests. Run from the project root.

```sh
node scripts/serve.mjs
python scripts/stage-site.py --check
node scripts/verify.mjs
node scripts/verify-experience.mjs
```

The server listens on loopback port 4176. Run checks in a second terminal. The checks cover page structure, assets, schema, shared UI, navigation, galleries and mocked Web3Forms requests. They do not send an enquiry. Use a browser to check the public pages, missing links and the questionnaire with keyboard, touch, reduced motion and a small viewport.

## Edit and rebuild

Use Python 3.11 with Pillow 11.3.0 to rebuild HTML. Existing production pages and web derivatives are included, so a normal preview needs no private photo files.

- Edit the homepage main element in `content/home-main.html`. The gallery order on Home is in `content/approach-gallery.json`. Use `content/home-images.json` for featured images, `content/training.json` for the six disciplines and `content/testimonials.json` for the reviews. See [homepage](content/homepage.README.md) and [review notes](content/testimonials.README.md).
- Edit the About narrative in `about/index.html`. Leave generated gallery blocks, the shared venue image, invitation and enquiry form to the builders. Edit the unlisted questionnaire in `programs/index.html`. Edit the privacy policy in `privacy/index.html` and the missing-page response in `404.html`. Keep the 404 page’s assets and navigation root-relative so missing URLs work at any depth. Keep shared navigation and footers aligned across pages.
- Edit `content/enquiry-dialog.html` and `content/contact.json` for [enquiries](content/contact.README.md). The Web3Forms access key is an intentionally public submission identifier. Keep dashboard secrets and recipient details out of this tree.
- `assets/spacing.css` controls page gutters, section padding, panel gaps and editorial spacing across both pages. Adjust `--eyebrow-gap` for the space below a section label, `--heading-gap` for the space before body copy and `--paragraph-gap` between paragraphs. The eyebrow supplies its own bottom margin, so avoid adding another gap above the heading.
- `assets/typography.css` defines the responsive heading, body, label and interface styles. Keep font and text settings here. The photographic heroes and narrow text beside images have specific fit rules.
- `styles.css` owns the palette, shared controls and surfaces. `home.css` owns homepage layout, and component sheets in `assets/` cover chapters, reviews, motion, galleries and enquiries. Shared behaviour is in `app.js` and `experience.js`. Keep the deferred script order in the page heads.

```sh
python scripts/build-home.py
python scripts/build-contact.py
node scripts/verify.mjs
node scripts/verify-experience.mjs
```

## Photography

Keep edited masters, retired materials, local inventories and provenance receipts backed up privately. See `content/sources.json` for asset provenance. Confirm web distribution rights before adding images, fonts or third-party artwork.

For archive changes, map stable IDs in `content/photo-library.json` to the local `photos/` collection. Maintain order and factual alt text in `content/studio-selection.json`. Start each album with its featured photos in the order listed in the highlights. Register new gallery-only originals under `galleryOriginals` in the same file. For changes to captions or ordering, run `python scripts/build-studio-gallery.py --reuse` to rebuild from existing web images. With the complete private library and audits available, run `scripts/build-studio-gallery.py`, then `scripts/export-responsive.py`, then the HTML builders. The first two regenerate web derivatives, so skip them for copy-only edits. Run `scripts/export-hero.py` before responsive exports if the hero changes. Rebuild the static About mosaic with `scripts/build-about-mosaic.py` when its collection changes. Check private masters and web dimensions with `scripts/verify-studio-assets.py`. The historical grading recipes stay local. Git retains the colour profile and two inventories in `scripts/photo-grade/` used by the current export and verification scripts.

## Stage a release

Run `python scripts/stage-site.py --check` to find missing assets, unreferenced files and byte-identical images. The release follows page and stylesheet references, including responsive variants, gallery images and structured metadata. Keep working images outside `assets/`. Keep the build scripts and content sources in Git so others can rebuild the pages. They are excluded from the release.

Run `python scripts/stage-site.py` with no existing `dist/` directory. The script refuses to overwrite a previous release. Start `node scripts/serve.mjs --dist` and preview the exact public copy on loopback port 4177. Check direct links to each page, the Preston chapter, the photo viewers, the venue photo, the enquiry flow and a missing URL.

Deploy **only the contents of `dist/`** at the domain root with `index.html` as the default document. This includes the homepage, About, Programs and Privacy directories, the 404 response, legacy redirects, root CSS and JS, `assets/` including licence notices, `robots.txt` and `sitemap.xml`. Do not publish the workspace root. The GitHub Pages workflow in `.github/workflows/pages.yml` verifies the site and publishes this directory on each push to `main`. A manual run on main also deploys the site.

Before launch, confirm the hostname and launch date, public asset permissions, privacy arrangements and enquiry delivery. The pages and search files assume `https://www.shmv.com.au/`. Configure HTTPS, host aliases, redirects from prior URLs, genuine 404 responses, compression and cache revalidation at the host. Test delivery with owner approval. The local staging command does not publish the site.
