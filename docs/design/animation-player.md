# Shared animation player

`app/components/ui/animation-player.tsx` is the shared shell for looping,
seekable explanatory animations. It uses the write-up navigation's thin
monochrome rail, ticks and hover/focus labels, transposed horizontally.
It does not contain Grailed Plus, image ranking, iframe origins or scene details.

## Interface

```tsx
<AnimationPlayer
  label="Example"
  stages={STAGES}
  ready={assetsAreReady}
  onFrame={renderFrame}
>
  <YourScene />
</AnimationPlayer>
```

- Keep `STAGES` stable with a module constant or memoized array.
- Use the [shared timeline](../../lib/animation/timeline.ts) as the only clock.
  Render the requested time even when playback moves backwards.
- When the transition ID changes, capture the current pose. Interpolate to
  `toTimeMs` with the supplied progress. This keeps an interrupted seek or
  reset continuous, even during a long hold.
- Update the scene directly in `onFrame`. Keep frame updates out of React state.
- Wait for assets and the receiver before sending frames to an iframe.

## Behaviour and accessibility

The rail fills linearly across the authored stages. Stage-start ticks are placed
by duration rather than equally spaced. Click/tap anywhere to select the nearest
stage start over 450 ms; navigation never stops between stages. A new selection
interrupts from the currently rendered pose, not an earlier stage's static pose.
Autoplay resumes from the destination unless the user has explicitly paused.
After the last stage, a separate 450 ms transition smoothly returns the scene and
rail to the first stage without a fade. Stage durations are unchanged; `cycle`
increments when that return finishes. `seeking` covers both selections and resets.
The play/pause affordance and phase labels appear on hover/focus; touch devices
show the playback affordance without requiring hover. The native range has a
44px hit area, discrete stage indices and an accessible stage label. Arrow keys
select adjacent stages, Home/End choose the first/last stage and Space
pauses/resumes. There are no visible percentages.
The playback row reserves space beneath the rail for stage labels and insets the
controls so their square focus outlines remain visible inside clipped media frames.

Autoplay runs only when ready, the document is visible and at least half the
player intersects the viewport. Offscreen/hidden/BFCache time is not counted;
unfinished selections and resets also freeze. An explicit pause freezes an
in-flight playing transition, while a new selection still transitions when
paused. User pause persists across visibility changes and further selections.
Reduced motion shows the completed state without autoplay and makes manual
seeks immediate. Changing the preference during playback cancels the seek and
shows completion. No per-frame live-region announcements are made.

## Grailed Plus adapter

`GrailedPlusLiveDemo` sends protocol version 1 `frame` messages with `timeMs`
and `transition`. Validate the origin, parent window, finite timestamps and
transition fields before rendering. Ignore malformed messages. The visible
demo runs a fallback clock when it stands alone or when a legacy host sends
`play` before the first `frame`. Once the host supplies frames, it owns timing.

The check mark means the recording finished reordering the photographs.
It says nothing about match accuracy. See the [recording guide](grailed-plus-recorded-demo.md)
for asset ownership and updates.

## Elliot Mairet adapter

The [five-colour extraction example](elliot-palette-animation.md) renders a native
canvas scene from the same `onFrame` interface, without an iframe or child clock.
It uses a recorded real OKLab extraction, cached-pose transitions and settled
manual stage selections. The shared player and Grailed Plus adapter are unchanged.

## Discord Shoot Manager adapter

The [Discord Shoot Manager lifecycle](discord-shoot-lifecycle.md) is a native DOM
adapter with three 4-second stages. It writes pose variables from `onFrame`, uses
the shared seek/reset transitions and keeps illustration copy separate from live
service evidence. It changes neither the clock nor other adapters.

## Verification

```sh
npx vitest run tests/unit/animation-timeline.test.ts tests/unit/grailed-plus-recorded-demo.test.ts
npx playwright test tests/e2e/grailed-plus-demo.spec.ts
```

Tests cover multiple cycles, discrete forward/backward and interrupted selections,
smooth resets, visibility pauses, repeated user pause/resume, reduced motion,
disposal, stage/rail/scene sync, stable photographic nodes, actual intermediate
positions and message validation.
