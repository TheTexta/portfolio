import ProjectWriteUp from "@/app/components/projects/project-write-up";
import { getProject } from "@/app/components/projects/project-catalog";
import StructuredData from "@/app/components/structured-data";
import {
  createPageMetadata,
  createPageStructuredData,
  PUBLIC_PAGES,
} from "@/lib/seo";
import gallery from "@/public/projects/photo-graph/write-up/gallery.json";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";
import {
  describeCandidate,
  format,
} from "@/app/write-ups/photo-graph/_components/example-data";
import type { WorkedExample } from "@/app/write-ups/photo-graph/_components/example-types";

import WriteUpContent, {
  writeUpContents,
} from "@/app/write-ups/photo-graph/write-up.mdx";

const project = getProject("photo-graph");
// JSON imports widen tuples; the frozen-fixture tests verify every triple.
const data = fixture as unknown as WorkedExample;
const harbour = describeCandidate(data, data.defaultGraph, data.config, "27");

export const metadata = createPageMetadata(PUBLIC_PAGES.photoGraph);

export default function Page() {
  return (
    <ProjectWriteUp project={project} contents={writeUpContents}>
      <StructuredData
        data={createPageStructuredData(PUBLIC_PAGES.photoGraph)}
      />
      <WriteUpContent
        project={project}
        gallery={gallery}
        example={{
          date: new Date(data.snapshotAt).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }),
          harbourCiede2000: format(harbour.distance),
          harbourWeight: format(harbour.weight),
        }}
      />
    </ProjectWriteUp>
  );
}
