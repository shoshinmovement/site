# Homepage maintenance

Edit the main content in `home-main.html` and follow the [build instructions](../README.md). Update matching service entities in `index.html` when the offer changes. The current three options all include personal programming and app access during the agreed period. The two interface illustrations in `assets/images/app/` are static examples, with no connection to client data.

## Photography and interaction

- Keep the hero image and `galleryId` matched to the same approved master. The SVG silhouette in `#balance-space` is specific to Holly and the 960 × 540 frame. The wall light and CTA share the three `#balance-trace` paths and satin renderer. Test the still version with reduced motion.
- `#approach` and the older `#story` link reach the combined introduction. Edit both lists in `approach-gallery.json`. Each entry uses a gallery ID or named slot in `home-images.json`, a width-to-height ratio and optional focal point in percent. Do not repeat photos across lanes. Alt text defaults to the selected record. Viewers use the full frame.
- `#disciplines` uses six entries from `training.json`. Keep IDs aligned with the enquiry configuration and test all three formats in the enquiry dialog after changes. The diagram source is shared with the enquiry builder.
- The Semi-Private Training link inside Personal Training and the matching FAQ open the same session dialog. Keep its `#semi-private-sessions` fragment for existing links.
- Home and the Melbourne chapter share the location photo and linked Awake logo. The tour is on hold pending permission. Its media, poster and previous location settings are stored privately in unused/awake-tour/. After approval, restore the assets/ and content/ files from there and replace the location entry in home-images.json with the saved location.json object before rebuilding.
- The coaching year count uses the calendar year minus 2010. The twelve years operating in Cairns are historical and stay fixed.

## Shared styling

Change type in `assets/typography.css`. Change shared spacing in `assets/spacing.css`. Use `--section-space` for open sections and `--panel-gap` between adjacent surfaces. Retain sufficient contrast on both backgrounds. Keep icon IDs in `assets/icons.svg` aligned with template markers. See `content/sources.json` and `assets/licenses/tabler-icons.txt` for provenance.
