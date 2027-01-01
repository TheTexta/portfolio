# FST to ADG

Project proposal for [dextery.dev](https://dextery.dev/)

A producer finds a kick preset in a sample pack, but the effects chain is
saved for FL Studio. Give them an editable Ableton Live rack and show them
exactly what they’ll need to adjust.

## The converter

At `/projects/fst-to-adg`, drop in one FL Studio mixer preset (`.fst`) or
choose it with the file picker. Read the file in the browser. Keep its name
and contents on the device.

Show the kick’s effects in signal order, with each mapping and its limits.

| FL Studio slot         | Live 12.3 Suite device | What carries over                     |
| ---------------------- | ---------------------- | ------------------------------------- |
| Xfer OTT               | Multiband Dynamics     | 88.5% depth, estimated timing         |
| Fruity Parametric EQ 2 | EQ Eight               | +2.6 dB at 48 Hz, estimated bandwidth |
| Soundgoodizer          | Skipped                | No mapping yet                        |
| Fruity Soft Clipper    | Saturator              | Approximate clipping curve            |

Start with those three mappings. Use TypeScript to read the mixer slots,
fill a Live 12.3 rack template and gzip the XML into a single `.adg`.

Offer **Download rack** when every slot maps. List omissions before
offering **Download partial rack**. Keep the original filename stem.
For invalid files, full `.flp` projects or chains with no supported effects,
explain the problem and disable export.

## Try it without a file

Give the project preview a **Try a kick** button. Run an original example
through the same converter. Let visitors switch between loudness-matched
renders of the same kick in FL Studio and Live to hear the difference.

Before launch, open the exported rack in Live 12.3 Suite. Check the device
order, edit the 48 Hz band and confirm the missing effect was flagged.
