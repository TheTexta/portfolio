# Mobile project index: twelve references

Research, 21 December 2026. Scope: the six projects on the [homepage](https://dextery.dev/#projects) at phone widths. This is a proposal for comparison. The [current navigation guide](navigation-and-previews.md) remains authoritative.

## Recommendation

Keep the project wordmarks on the left and put a small, square-cornered still just before the plus on the right. A photograph, a node cluster and a resale listing would give the reader three different visual clues before they touch anything. Let the separate Write ups list stay text-only. That makes the two indexes easy to tell apart even when they contain the same name.

### What the current page does

- In the live homepage at 390 × 844, the first row starts at y=673 and the third ends at y=820 including its rule. At 375 × 667 the last thing visible is the Projects heading. At 320 × 568 even that heading is below the fold. The first row starts at the same y coordinate in all three checks. The [layout test](../../tests/e2e/portfolio.spec.ts) explicitly protects the 390px composition.
- [Projects](../../app/components/projects/project-browser.tsx) uses a 48px button and a 1px divider. A tap anywhere in the row reveals a poster, technologies and summary. Tapping the poster opens the focused project. In [Write ups](../../app/components/projects/write-up-list.tsx), the title opens the article and the separate plus reveals a synopsis. The two lists look related but teach different tap behavior.
- The [catalogue](../../app/components/projects/project-catalog.ts) has six browser projects and eight write-ups. All six browser projects say 2026. A year column would repeat the same value. The [individual title treatments](../../app/components/projects/project-title.tsx) already distinguish them, and the [site brief](../../PRODUCT.md) reserves colour for the work.

### What to try first, if selected

1. **Preserve the masthead.** Keep the outline name, crossing rules, centred captions and Projects heading. For short screens, reduce the [landing section's vertical padding and gaps](../../app/components/home-page-content.tsx) first. Target one full project and 16px of breathing room at the bottom: the first row needs to start by y=602 at 375 × 667 and y=503 at 320 × 568. Keep y=673 at 390 × 844. Treat these as normal-text targets; let content grow at larger text sizes.
2. **Give the closed row one image.** Try a 56 × 32px still with 8px above and below, aligned before a 44 × 48px plus target. Keep the left edge of every title fixed. At 320px, allowing 24px of outer padding and two 8px gaps leaves 180px for the title. The widest measured title was Photo Node-Gallery at 159px. Drop the still before truncating a name if text grows. Derive it from `previewPosterSrc ?? posterSrc` and treat it as decorative next to the accessible project title.
3. **Check what survives at that scale.** For Grailed Plus, look for the item silhouette; for Photo Node-Gallery, a cluster of images; for Elliot Mairet, the people under fabric. For bur1alrites, check the white lettering against black; for Anya Kasuri, use the marbled preview poster; for nepobabiesruntheunderground, look for a recognisable piece of collage. If these need six new pieces of art, favour the text option below.
4. **Match the two lists' tap behavior.** Proposed change: the title and still open the existing `#project-…` focus view; the plus independently expands the current poster, technologies and summary. Keep the larger poster actionable. One expansion at a time. Closing focus or using Back should restore the exact trigger and position. Keep native links to articles in Write ups. This interaction change needs approval separately from the layout; the still also works with the whole-row disclosure.
5. **Preserve the boundary with the experience.** Use stills while scanning. Keep the existing focused preview, gallery gestures, launch actions, native article embeds and distinct Photo Graph routes. Keep desktop rail behavior and existing reduced-motion treatment. The iframe sizing discussed in [draft #20](https://github.com/TheTexta/portfolio/pull/20) is separate from the closed index.

## Three viable directions

- **Wordmarks with small stills.** Six rows stay compact. Each gives a glimpse of the work. Check six crops in both themes. Splitting the tap targets also requires focus, history and transition work.
- **Type only.** Keep the current wordmarks and plus. Tighten short-screen spacing and give the expanded poster an explicit “Open preview” action. Smallest change. Seeing any work still requires a tap.
- **Large posters.** Put a wide poster under each ruled title, followed by a short caption. Strongest visual introduction. Far more scrolling, fewer projects visible together and more overlap with the articles.

## References inspected at 390 × 844

Browser captures of public pages, including scrolled sections and alternate views. Each link goes to the source; select **List** where indicated. These observations describe the inspected layouts and interactions. They are not usability studies or physical-device tests.

### Images in a list

1. [Mother Design — Work, List](https://www.motherdesign.com/work). Switching from Image to List puts a small work sample at the right of each ruled entry. This is the closest visual precedent: reserve the left edge for each project's own type. Omit the long services line, which visibly truncates.
2. [Goava Studio — Index, List](https://goava.studio/projects). Switching from Grid to List puts a 56px image on the left of the title and short description. The linked row leads to the project. A useful comparison for image scale; keep Dexter's title alignment and skip the search, categories and view switch for six items.
3. [Avemo Studio — Projects](https://www.avemostudio.com/projects). Small artworks keep different proportions within a dark, ruled list. This gives a reason to preserve distinctive crops. The long summary under AI TAKEOVER shows how quickly descriptions can consume a phone screen. Keep them available on expansion.

### Typography and spacing

4. [Rauno Freiberg — Projects](https://rauno.me/projects). Nine 52px rows pair a left title and a right year with a fine line between. Use the alignment discipline and one secondary cue. Keep the index on the vertical scroll path; Rauno's horizontal home navigation adds a discovery step.
5. [Neue Graphic Studio — Index](https://neuegraphic.co/index). The title gets a whole line; category and year sit below in a quieter tone. A useful fallback if labels need to wrap. Numbering, repeated years and an extra line on every entry would cost space here.
6. [Experimental Jetset — Archive, Text](https://www.experimentaljetset.nl/archive?view=text). The Image/Text control changes a two-column archive to a ruled list. The date stays aligned when titles wrap. Borrow that stable alignment for the plus. The archive's search and dual views serve a much larger collection.

### Work, writing and return paths

7. [Emil Kowalski — Projects and Writing](https://emilkowal.ski/). Four compact projects and a separate Writing list use similar title and description pairs. Sonner opens its site; the toast article stays within the portfolio. Preserve the two destinations. Dexter's focused demos warrant an intermediate view before leaving the site.
8. [Paco Coursey — Craft](https://paco.me/craft). [Exclusion Tabs](https://paco.me/craft/tabs) opens an explanation and a demo; the Craft link returns to the named collection. Borrow the clear return path. Horizontal columns leave part of the next topic off-screen on a phone.
9. [Studio Airport — Selected Work](https://www.studioairport.nl/work/). A centred statement gives way to a fine rule, section label and a large inset image with a compact caption. The closest reference for the transition from introduction into work. Keep Dexter's outlined name and use the inset image in the expanded state.

### Large project images

10. [Order — Index](https://order.design/index). A narrow identity row sits directly above each wide image on a black field. Borrow the title-to-image relationship when a row opens. Repeating the full treatment six times would stretch the list.
11. [Pentagram — Work](https://www.pentagram.com/work). H.E.R.E. Journal pairs a broad image with a title and short explanation of what was made. Lead expanded copy with the purpose. Its floating filter panel competes with the following image on a phone.
12. [Studio Dumbar — Work](https://studiodumbar.com/work). The NN North Sea Jazz Festival artwork supplies the colour against black, followed by a quiet caption. Let the selected project take that much visual weight in focus. Repeating tall images would push the remaining names several screens away.

## How to judge a prototype

Compare the same six projects at 320 × 568, 375 × 667 and 390 × 844, then rotate to 844 × 390 to check the existing landscape layout. At the two smaller portrait sizes, can someone see a complete project without scrolling? At 390px, are three still visible? Check the longest title and increased text size, both themes, visible keyboard focus, separate tap targets, reduced motion, and a return from Photo Node-Gallery to the same row. Confirm the difference between exploring a project and reading its write-up remains obvious.
