# Review carousel

The carousel follows Dave’s introduction. Edit `content/testimonials.json` in
display order and rebuild with `scripts/build-home.py`. The placement field
describes the theme. It does not change the order.

The carousel starts with Jo
Sanderson, Joe Napoli and Elise Turtles. Use one verbatim excerpt per person.
Each quote is a contiguous passage from the saved Google archive or the
owner’s copy of Facebook recommendations.

Assign one or more topics to each review in the `topics` array. Choose from
`expertise`, `strength`, `mobility`, `skills`, `beginners` and `community`.
Each tag should be supported by the review and clear from the excerpt.
The builder generates the filters and counts directly from these tags.
“All reviews” counts each review once. Topic counts can overlap.

Only add a `passage` when it is a longer, verbatim, contiguous extract
including the original quote. The Read more dialog shows that extract,
which may be shorter than the entire original post. Native details elements
provide the same text when scripting is unavailable.

Five-star reviews and positive Facebook recommendations are equally eligible.
For a recommendation with no score, set `recommended` to true and `rating` to
null. Keep the original rating data intact.
Only recorded ratings are announced as five stars to screen readers.
Each link opens the corresponding business review list in a new tab.
Individual post links were unavailable.

The private picker in `.local/website-reviews.html` keeps the complete texts.
Its `current` and `quote` fields mirror the homepage position and excerpt.
Fresh drafts exclude entries outside that selection. Browser drafts stay local.
Source snapshots and picker tests are in `.local/testimonials-research/`.
The current interaction checks are in `.local/quality-pass/`.

The carousel shows three cards on desktop, two on tablet and one with a peek
on mobile. Cards share the height of the longest excerpt. Use the arrows,
Left/Right/Home/End keys, native swipes or mouse dragging to browse. Reviews only advance manually.
Arrow keys select topics in the desktop filters. The desktop chips and
mobile picker stay in sync. Only the selected topic displays its count.
The line under the carousel identifies the former Cairns studios.
Changing topics returns to the first match. The carousel behaviour and styles live in assets/reviews.js
and assets/reviews.css. Run node scripts/verify.mjs after rebuilding.
Source links and native scrolling work with JavaScript disabled.
