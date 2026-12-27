# Navigation and embedded previews

## Shared catalogue and navigation

`app/components/projects/project-catalog.ts` and `project-routes.ts` centralize
project identity, links and ordering. Entries with `showInBrowser: false` remain
in About's write-up list, metadata and sitemap, but not cards, focus hashes or
previous/next preview navigation. Discord Shoot Manager, Bot or Not and the
portfolio-design article use this path.

`use-project-browser-navigation.ts` owns hashes/history, view-transition
cancellation and focus/scroll restoration; `ProjectBrowser` owns rail layout and
presentation. Embedded browsers keep interactions local without changing
document history, scroll or document-wide transitions. Detail layout follows the
container width, not the page viewport.

Header identity, portfolio directory and Grailed Plus footer home links use
document navigation to reset `/` at the top, clearing mounted project
focus. About/Contact/Projects anchors close focus and retain their target section,
not an old rail scroll position. Arrival targets suppress an outline without
removing keyboard focus or individual controls' visible focus indicators.

The homepage, its `/portfolio` alias and the write-up articles share a navbar
in `app/(portfolio)/layout.tsx`. Client navigation keeps the same navbar and
directory mounted while the destination text and About/Index control update.
The homepage sections and article content are server-rendered. Their 32px
navbar uses 12px semibold text, 8px side insets and a 1px bottom rule.
The 32×12px desktop theme switch has a screen-reader label. Below 48rem the
homepage centres the brand by itself. Articles keep the brand on the left and
Contact on the right. The panel opens over the current reading position and
closes on Escape, a second tap, an outside tap or a switch to desktop layout.
Mobile follows the system theme and preserves the saved desktop preference.
The gutter ticks follow the page margins independently of the links.
They measure 28px on desktop and 16px on mobile. A second pair
extends 12px below the header at the edges of the centred 913px column
when the available width exceeds 915px. Only header links
draw a 1px left-to-right underline over 80ms ease-out on hover or keyboard
focus; their text stays at full opacity and the same colour.
Keyboard focus adds a square 1px ink outline with a 3px gap around an 18px
visual box. The pointer target extends beyond that box. Frame the whole
directory path, including its slashes, and underline the focused segment.
The homepage display name uses a 1px ink stroke and transparent fill;
mobile article titles share this outline. The navigation brand and desktop article titles use solid text.
The homepage directory shows only the section occupying the most visible vertical
space below the header: blank on landing, `/projects/`, `/write-ups/` for the
About/write-up list, or `/contact/`. Section links target `/#projects`,
`/#about` and `/#contact`. Focused projects still count as Projects, without adding
a project breadcrumb. Scrolling changes neither URLs/history nor keyboard focus.
`use-home-section.ts` batches scroll/resize measurements into one animation frame;
section/header resize observations handle focus-view and content reflows. Equal
visible areas retain the previous section. The compact mobile header continues
to hide the directory.
Native About/Contact hash changes also reconcile the current router entry without
adding history or scrolling again, preventing a pending project-hash restore
from overwriting the section destination.

Desktop write-ups link to Projects via **Index** and to the article list via
the **write-ups** directory segment. Browser Back returns to the previous view.
All articles end with their content. Standalone experiences retain their return
links to the article or product page.
Grailed Plus install links retain the product page in history and reset their
busy state after browser-cache restoration; tracking remains separate.
The Grailed Plus product page scrolls freely without section snapping. Its opening
description links each feature phrase directly to the corresponding detailed
showcase, without a separate feature-link list.

Desktop horizontal trackpad gestures over homepage cards move the rail directly
in either direction with native trackpad momentum. Autoplay eases back in as
scrolling slows from 1.25× its animation speed to that speed; it adds no momentum
or position reset. A fresh swipe takes control immediately. Vertical page
scrolling, hover slowdown, keyboard-focus pause, reduced-motion scrolling and
mobile gallery interactions remain separate. The embedded article browser
keeps its own accordion and does not capture horizontal trackpad gestures.
The desktop introduction has a minimum height of 100vh and grows with its content.
Below 48rem the homepage lists the six project covers in a single column.
Tapping a cover opens its live preview. The plus button reveals technologies
and the synopsis. Both layouts use the same catalogue artwork.

Opening a homepage project pauses the rail and moves only its poster into the
preview. The page scrolls to the Projects inset over the same interval as the
poster expands. Keyboard focus moves without jumping ahead of that scroll.
Switching projects inside the open preview keeps the page at its current
scroll position, including when using the arrow keys.
The Projects heading stays mounted: its label changes to the catalogue title
and its rules extend to the viewport edges. Closing restores the section label
and gutters. The list, side previews and details unfold from their top edge
and collapse upward. The sections below move by the change in gallery height.
The preview sits directly below the heading. **All projects** closes the
preview. When side previews are hidden, the previous and next buttons appear
beside **All projects**. The poster fades to the live preview once the
opening finishes and the iframe loads, the narrow Grailed panel mounts, or
Photo Graph leaves its loading state. On close the live view fades back to
the poster as it returns to the list.
Closing restores the rail position and native horizontal scroll. If you opened
a card with the mouse, Escape and Back return focus to Projects so the rail
can move again. If you opened it with the keyboard, focus returns to the card
and autoplay stays paused while you navigate the rail. On touch screens, opening
a preview dismisses the card caption so Back returns to a closed card.
Crossing the gallery breakpoint while a preview is open
returns focus to the matching cover in the new layout on close. With no visible
destination the preview collapses in place.
Reduced motion skips travel, folding and fades. `tests/e2e/project-transition.spec.ts`
checks the loading handoff and return geometry on desktop and mobile.

The [About design guide](homepage-about.md) documents the biography/write-up list.
Shared editorial motion uses `app/hooks/use-reduced-motion.ts`: the server and
first client render agree, then follow live preference changes.

The header directory replaces changed text immediately and types the new path
left to right, one character at a time, with 20–30 ms seeded timing jitter.
Untyped characters occupy no space: each keystroke extends the visible text
instead of exposing letters in a pre-sized line. Links retain complete accessible
names throughout. The navbar's named view-transition layer suppresses the old snapshot and
crossfade so document transitions cannot fade over the typing. Initial
HTML is fully visible; reduced motion reveals the full path immediately,
including when the preference changes during a reveal.

### Reusable typewriter text

`app/components/ui/animated-text.tsx` owns that animation. Wrap raw text inside
your element rather than wrapping the element itself:

```tsx
import { AnimatedText } from "@/app/components/ui/animated-text";

<button onClick={handleClick}>
  <AnimatedText speed={1.5}>Open project</AnimatedText>
</button>;
```

It accepts a string or number, renders inline, and keeps complete screen-reader
text available throughout the typing. `className` styles its outer span. The
animation plays on mount and when the text changes; an optional `animationKey`
can replay unchanged text. Replays replace only character spans, not the enclosing
controls or their state.
`speed` is a positive playback multiplier (default `1`): `2` is twice as fast,
`0.5` is half speed, and fractional values such as `1.5` are supported. Non-positive
or non-finite values fall back to `1`. Reduced motion always reveals immediately.
For decorative text already named by its parent, `aria-hidden` omits the
screen-reader copy; header links already supply their complete `aria-label`.

For text split across links, use the same `animationKey` and set `characterOffset`
to the number of preceding characters. The header uses this to keep one continuous
sequence. The directory passes `animateOnMount={false}` during server rendering
and hydration, then enables typing for subsequent changes.

## Preview navigation contract

Photo Graph stays interactive inside its overview: drag/zoom/select without
leaving the page. Choose **Open** for the full gallery. There, **Projects** returns
to `/#projects` and **Write-up** opens `/write-ups/photo-graph`. The links and
**Reset** sit above the settings on narrow screens. If enlarged text leaves
too little room for one row, **Reset** moves above the links.

**View product** opens the Grailed Plus product page. **Visit** opens the
site named below the button in the same tab. Use browser Back to return to
the project, then **All projects** to close the preview.

**Open** loads Nepobabies as a full document on `dextery.dev`.
The desktop carousel shows the poster until the visitor selects Nepobabies.
This keeps the animated images and WebGL work out of adjacent projects.
Once loaded, the preview stays mounted when the visitor switches projects.

Grailed Plus, Nepobabies and three external sites use HTML previews. In overview
mode, reported clicked links navigate the top-level page while wheel/touch
scrolling stays inside the frame. Grailed Plus and Nepobabies links can be read
on the same origin. External sites send URLs via a `dextery-preview-navigation` `postMessage`;
the portfolio must validate both the sender's frame and origin. Unreported clicks
fall back to the project's main site. bur1alrites video links open the selected
video's room.

Only the active preview can launch a site. Switching projects cancels a pending
fallback, even if the visitor switches back. A retained side preview can still
report readiness while inactive.

Changing this contract requires coordinated changes in `bur1alrites`,
`elliotmairet` and `nepobabiesruntheunderground`. Until a hosted site supports it,
the overview still opens that project's main site. Do not bypass sender/origin
checks to work around missing support.

Article previews opt into native interaction: controls, links, scrolling and
keyboard navigation stay inside the preview. This disables click-to-launch and
uses `referrerPolicy="no-referrer"` to keep the hosted portfolio-navigation bridge
inactive. The sandbox remains. Only the bur1alrites write-up explicitly grants
autoplay and `allow-pointer-lock` for mouse-look/WASD; top-level navigation stays
sandboxed and other previews gain neither permission. See the
[write-up guide](project-write-ups.md#boundaries) for per-project scaling/provenance.

## Loading, controls and scrolling

Keep general previews mounted while their resources load. The parent cannot
diagnose a cross-origin failure with a timer or a separate HEAD request.
Native errors may show a status. Keep one accessible action to open the project
in a new tab. The [Grailed Plus demo](grailed-plus-recorded-demo.md) has its
own readiness message and retry control.

Optional `ProjectPreviewControls` sit below the media: boxed preview name on the
left, 44px open action on the right. `ProjectPreview` accepts
`showControls={false}`; project-browser previews omit the strip by default and
retain launch actions in project details. Native article interaction is preserved.
On compact screens, hosted site previews fit the visible area so controls along
the right and bottom edges stay reachable. Native scroll indicators may appear.
Larger layouts keep a 24px gutter outside the visible area to hide scrollbars.
Anya's previews always fit exactly so the right-aligned Contact link stays visible.
Her desktop and mobile cards and focus loading frame share a 16:9 `previewPosterSrc`
render of her wordmark on marbled ink with the glint confined to the upper left.
The article retains its wide cover. Grailed Plus's
hero retains its fixed 1280px viewport; canvas and narrow-screen static launch
panels are separate.

Control-enabled Photo Graph views share one native **Browse photographs**
disclosure, photograph selector, explicit Open action and connected-photo buttons
outside the 2D/3D renderers. In the standalone experience its entry appears on
keyboard focus or when graph settings are expanded; the resting canvas has no
additional visible chrome. Selection does not move the standalone camera or open
inspection. Embedded selection retains its existing 2D recentering; previews that
disable graph controls still omit browsing.
Expanded settings and browsing sit beside each other where they fit, or use
separate bounded scroll areas on narrow screens, so neither covers the other's
focused controls.

On desktop and mobile, [inspection zooms into the node](photo-graph-viewer.md#inspection)
with controls at the bottom of the graph. Standalone inspection is modal.
Embedded previews use a non-modal dialog within the pane so the surrounding
page remains interactive. Closing returns to its valid browser
trigger, current selector/entry, or graph region; canvas-origin inspection returns
to the graph rather than unrelated settings. Focus return skips controls clipped
by their scroll area after a resize or rotation. Escape belongs to the native select,
open disclosure or inspector rather than also activating surrounding project
navigation. Known descriptions reuse identity-verified article text; other images
explicitly report unavailable subject descriptions. VoiceOver/Safari and real iOS
assessment remain manual acceptance checks, not claims established by Chromium.

## Recorded examples and checks

- [Animation player](animation-player.md): seekable shared playback, stage snapping,
  selection/reset transitions and pause/resume for DOM/SVG/canvas/iframe scenes.
- [Grailed Plus recording](grailed-plus-recorded-demo.md): bundled real MobileCLIP-S1
  results with five photographs, a sample-data note and photo credits.
  Other sample listings are identified in frame descriptions rather than a
  separate disclaimer banner.
- [Elliot palette animation](elliot-palette-animation.md): recorded real OKLab
  extraction with local provenance and regeneration instructions.
- [Discord lifecycle](discord-shoot-lifecycle.md): illustrated Create/Join/Archive
  workflow, not a live Discord recording; no child clock/external requests.

`tests/e2e/navigation.spec.ts` checks round trips, history and internal/section
destinations on desktop/mobile with local fixtures.
`home-sections.spec.ts` checks predominant viewport area, boundary changes,
resize/reflow, stable URL/history/focus, the legacy alias and mobile visibility.
`header-directory.spec.ts` covers ordered typing, growing text width,
native-transition snapshot isolation, rapid changes, accessible link names, and
the no-JavaScript and reduced-motion paths.
`animated-text.spec.ts` checks raw text inside interactive controls, numeric text,
replays without control remounts, accessible names and motion/initial-HTML behavior.
`page-hydration.spec.ts` covers motion settings and live preference changes;
`write-up-room.spec.ts` exercises real headed Chromium pointer lock and responsive
room/mobile playback. See [test setup](../development.md#tests).
