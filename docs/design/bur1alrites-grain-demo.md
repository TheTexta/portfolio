# Interactive grain comparison

Scope: the grain paragraph in `/write-ups/bur1alrites`. Visitor mode: Read,
with a small Experience surface inside the article.

## Direction contract

THESIS: Reveal the untouched moving image through a small clearing in animated
grain, rather than another screenshot or a before/after slider.

OWN-WORLD: Inherit the article's Red Hat text, ink/muted tokens, square media,
column width and plain captions. Allie's reel is the sole visual content.

STORY: A wandering clearing demonstrates the comparison before interaction.
Hover takes control; leaving smoothly resumes the wandering. Grain returns
behind the clearing. The video itself never tilts, magnifies or refracts.
The normal brush is broadly feathered. Click expands it with a settling wobble
while the edge firms up with an ease-out and a small ripple; both radius and
hardness ease back to normal over 1.7 seconds.

FIRST VIEWPORT: This is an inline 16:9 figure immediately after the grain
explanation, not a new hero. A short instruction, playback control, original
toggle and source credit sit below it.

FORM: seed: none (pinned): “a small circular zone without the noise effect”,
portfolio write-up, and roaming clear circle selected by the owner.

FINISH: Check rendered desktop/mobile, hover handoff, pause, keyboard/touch,
reduced motion, failure fallbacks and resource teardown. Preserve the incumbent
design system and existing article changes.

## Implementation and evidence

- One local, silent video and a full-screen WebGL triangle; no Three.js scene,
  second video decoder, readback loop, new package or remote runtime asset.
- The hash follows `bur1alrites/src/app/room.tsx`. Grain strength is deliberately
  amplified from the site's 0.035 to 0.16 so the comparison reads at article size;
  the caption discloses this. This isolates grain, not bloom, shadow processing,
  compression recovery or displacement.
- The owner requested footage from bur1alrites rather than the initial landscape
  proposal. Use a local silent six-second excerpt from the published opening reel,
  credited to Allie / bur1alrites. Source, modifications and checksums live in
  `public/projects/bur1alrites/grain-demo/sources.json`.
- Load the renderer/video near the viewport; stop video and animation offscreen
  or in a hidden document. Pause freezes video, grain and idle movement but
  pointer comparison remains available. Autoplay denial requires explicit Play.
  Keep the poster as the texture until playback actually advances, rather than
  trusting the decoder's initial `HAVE_CURRENT_DATA` frame to be paintable.
- Reduced motion starts on a still with no wandering. Explicit Play may start
  the video; it does not re-enable wandering under reduced motion.
- Touch positions the clearing without preventing vertical page scrolling.
  The native original toggle supplies a keyboard-accessible full comparison.
- The media surface is a native button: click, tap, Enter or Space pulses the
  clearing to 2.4× its normal radius with a 200ms ease-out, followed by a separate
  40ms settling wobble. Hardness eases out from a broad 0.25–1.5-radius feather to
  a firm 0.9–1.05 edge and briefly flexes during the same wobble. Radius and hardness then return with quadratic
  ease-in over exactly 1.7 seconds. Repeated activation starts from the current
  brush, not a reset or an accumulating enlargement. The pulse can run while the
  video is paused; offscreen/hidden rendering still stops. Reduced motion uses a
  static enlarged, firm brush for 1.7 seconds, with no bounce or spatial tween.
  The expansion and wobble run at display refresh; the longer return and idle
  loop retain the approximately 30fps cap. The first return frame bypasses that
  cap so it cannot prolong the final short wobble frame.
- No WebGL leaves a credited poster and a normal video link. A video error
  retains the interactive still comparison. No-JavaScript retains the poster.
- Motion reference: <https://examples.motion.dev/js/three-uniforms>. Borrow the
  wandering-lens invitation, not its refraction or chromatic aberration.

## Local verification

- `npm run build` passed, including production TypeScript checking. Scoped ESLint
  and Prettier checks passed.
- `npx vitest run tests/unit/bur1alrites-grain.test.ts`: 8 passed.
- `PORTFOLIO_TEST_PORT=3196 npx playwright test tests/e2e/bur1alrites-grain.spec.ts
--output .tmp/grain-playwright-results`: 21 passed; the desktop-hover case is
  intentionally skipped in the mobile project. Tests cover pixel-level clearing,
  light/dark layout, real video playback, touch, keyboard comparison, reduced
  motion, offscreen/pagehide pause, autoplay denial, video/WebGL failure and no JS.
  The pulse checks also cover paused-video interaction, repeat clicks, keyboard
  activation, brush-hardness changes and deterministic normal/reduced timelines.
  The six focused pulse/timeline cases were rerun after adding the short-wobble
  handoff assertion; the normal brush must enter its return by 256ms.
- WebGL motion evidence is recorded by those regression tests under a controlled
  browser clock, including frames inside the 40ms wobble. The generic
  `motion-capture` tool cannot measure this shader/rAF timeline, so its zero
  findings are not a smoothness claim. Final frame sequences and reports live in
  `.impeccable/review/motion/grain-pulse-final/`; they are not real-device
  frame-time measurements.
- Both shipped asset checksums match `sources.json`; the poster provenance scan
  passes. The scoped visual detector reported no findings.
- A local production preview confirmed the 1280×720 reel advancing, muted, in
  the 672×378 canvas with idle motion. This is not a production deployment or
  physical-device Safari/GPU coverage.
- Initial read-only finish review returned `ship` for the explanatory
  figure after inspecting its source and all four desktop/mobile theme captures;
  no material fixes were requested. The incumbent design system is unchanged.
- The earlier pulse-specific independent motion review returned `ship`, after
  checking all four normal/reduced desktop/mobile reports and 48 full-size frames.
  It found no material fixes at this effect's scope; physical-device GPU
  smoothness remains outside the evidence.
- Independent follow-up accepted the 200/40/1700ms timing and returned `ship`
  for the first-return-frame handoff: both normal reports enter `return` by
  256ms; reduced motion remains a static hold. No material fixes were requested.
- `npm run check` remains blocked by the pre-existing unescaped apostrophe in
  `app/components/projects/portfolio-design-examples.tsx`. The pre-existing
  `bur1alrites-write-up.test.ts` also expects the older inspection caption;
  the owner's edited caption was preserved rather than changed to satisfy it.
