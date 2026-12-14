# Homepage About

Surface: `/#about`. Visitor mode: Read.

Extend the existing monochrome homepage; no new palette, typography, or motion
language. Place the section between projects and contact, with an About anchor
in the site header and the same rule heading used by Contact.

Two equal columns from 768px: a first-person introduction on the left and
a bounded, vertically scrollable write-up navigation on the right. Stack the
three paragraphs above the list on smaller screens. Use the owner's supplied
copy verbatim: visual-media interests and projects, TVM responsibilities, then
Grailed Plus and second-hand shopping tools. Do not add personal claims.
At desktop size the two 432px columns have a 48px gap. The right frame is
540px tall, independent of the bio. Both sizes use 24px frame extensions
above and below the list. The cap-trimmed “Write ups” label ends flush with
the bottom of the interrupted 1px rule, 25px below the frame's top edge.

On mobile, leave 32px after the bio. Eight 48px rows and seven 1px dividers
form a 391px list inside a 439px frame, with no internal scrolling. The frame grows when a
synopsis opens. Tap a title to navigate immediately or the separate plus/minus
button to toggle its synopsis. Desktop hover and keyboard focus reveal the
synopsis; Space toggles it and Enter opens the article. Only one synopsis is
open at a time. The height/opacity motion uses the project-card popup's shared
280ms easing, with reduced motion respected. Contact has 48px top and 64px
bottom padding on mobile.

The list derives from `projectCatalog`, in catalogue order, including only
projects with `writeUpHref`. Keep square rows, typography and visible focus
treatment consistent with Contact, but use
`WriteUpList` for the disclosure interaction rather than the Contact inversion
sweep. Title links preserve their real article URLs and modified-click behaviour.
The desktop scroll region supports wheel, touch and keyboard input, with the
site's hidden-scrollbar treatment.
