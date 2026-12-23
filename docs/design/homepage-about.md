# Homepage About

Surface: `/#about`. Visitor mode: Read.

Extend the existing monochrome homepage; no new palette, typography, or motion
language. On desktop, place the section between Projects and Contact, with an
About anchor in the site header and the same rule heading used by Contact.

Two equal columns from 768px: a first-person introduction on the left and
a bounded, vertically scrollable write-up navigation on the right. Use the owner's supplied
copy verbatim: visual-media interests and projects, TVM responsibilities, then
Grailed Plus and second-hand shopping tools. Do not add personal claims.
At desktop size the two 432px columns have a 48px gap. The right frame is
540px tall, independent of the bio. The desktop frame uses 24px extensions
above and below the list. The cap-trimmed “Write ups” label ends flush with
the bottom of the interrupted 1px rule, 25px below the frame's top edge.

Below 48rem the biography follows the centred brand and precedes Projects in
both visual and reading order. The legacy `/#about` anchor still lands at the
write-up list below Projects. Eight 48px rows and seven 1px dividers form a
391px list without a frame or internal scrolling. The list grows when a
synopsis opens. Tap a title to navigate immediately or the separate plus/minus
button to toggle its synopsis. Desktop hover and keyboard focus reveal the
synopsis; Space toggles it and Enter opens the article. Only one synopsis is
open at a time. The height/opacity motion uses the project-card popup's shared
280ms easing, with reduced motion respected. Write ups and Contact use matching
ruled headings and 20px side gutters on mobile.

The list derives from `projectCatalog`, in catalogue order, including only
projects with `writeUpHref`. Keep square rows, typography and visible focus
treatment consistent with Contact, but use
`WriteUpList` for the disclosure interaction rather than the Contact inversion
sweep. Title links preserve their real article URLs and modified-click behaviour.
The desktop scroll region supports wheel, touch and keyboard input, with the
site's hidden-scrollbar treatment.
