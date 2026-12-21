# Review carousel

The carousel follows Dave’s introduction. Edit `content/testimonials.json` in
display order and rebuild with `scripts/build-home.py`. The placement field
describes the theme. It does not change the order.

Annika Klein opens the All reviews view. The carousel below starts with Jo
Sanderson, Joe Napoli and Elise Turtles. Use one verbatim excerpt per person.
Each quote is a contiguous passage from the saved Google archive or the
owner’s copy of Facebook recommendations.

Assign one or more topics to each review in the `topics` array. Choose from
`expertise`, `strength`, `mobility`, `skills`, `beginners` and `community`.
Each tag should be supported by the review and clear from the excerpt.
The builder generates the filters and counts directly from these tags.
“All reviews” counts each review once. Topic counts can overlap.

Choose one `spotlight` per topic, plus one for `all`. The featured review is
part of the selected count. Its original article moves above the other
matches so it never appears twice. The remaining cards keep their source order.
Only add a `passage` when it is a longer, verbatim, contiguous extract
including the original quote. The Read more dialog shows that extract,
which may be shorter than the entire original post. Native details elements
provide the same text when scripting is unavailable.

Five-star reviews and positive Facebook recommendations are equally eligible.
For a recommendation with no score, set `recommended` to true and `rating` to
null. Only reviews with a recorded five-star rating display stars. Unrated
Facebook recommendations carry a “Recommended” label in the carousel and
reader. The featured quote keeps the source and date without a score.
Each link opens the corresponding business review list in a new tab.
Individual post links were unavailable.

The private picker in `.local/website-reviews.html` keeps the complete texts.
Its `current` and `quote` fields mirror the homepage position and excerpt.
Fresh drafts exclude entries outside that selection. Browser drafts stay local.
Source snapshots and picker tests are in `.local/testimonials-research/`.
The current interaction checks are in `.local/quality-pass/`.

The carousel shows three cards on desktop, two on tablet and one with a peek
on mobile. Cards share the height of the longest excerpt. Use the arrows,
Left/Right/Home/End keys, native swipes or mouse dragging to browse. Automatic
advancement runs every twelve seconds while visible and respects reduced motion.
Mouse hover, keyboard focus, touch, dragging and open dialogs pause rotation.
Arrow keys select topics in the desktop filters. The desktop chips and
mobile picker stay in sync. Only the selected topic displays its count.
The line under the heading identifies the former Cairns studios.
Changing topics returns to the first match. The carousel behaviour and styles live in assets/reviews.js
and assets/reviews.css. Run node scripts/verify.mjs after rebuilding.
Source links and native scrolling work with JavaScript disabled.
