import ProjectWriteUp from "@/app/components/projects/project-write-up";
import { getProject } from "@/app/components/projects/project-catalog";
import StructuredData from "@/app/components/structured-data";
import {
  createPageMetadata,
  createPageStructuredData,
  PUBLIC_PAGES,
} from "@/lib/seo";

import WriteUpContent, {
  writeUpContents,
} from "@/app/write-ups/anya-kasuri/write-up.mdx";

const project = getProject("anya-kasuri");

export const metadata = createPageMetadata(PUBLIC_PAGES.anyaKasuri);

export default function Page() {
  return (
    <ProjectWriteUp project={project} contents={writeUpContents}>
      <StructuredData
        data={createPageStructuredData(PUBLIC_PAGES.anyaKasuri)}
      />
      <WriteUpContent project={project} />
    </ProjectWriteUp>
  );
}
