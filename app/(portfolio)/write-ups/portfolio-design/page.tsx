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
} from "@/app/write-ups/portfolio-design/write-up.mdx";

const project = getProject("portfolio-design");
const page = PUBLIC_PAGES.portfolioDesign;
export const metadata = createPageMetadata(page);

export default function Page() {
  return (
    <ProjectWriteUp project={project} contents={writeUpContents}>
      <StructuredData data={createPageStructuredData(page)} />
      <WriteUpContent project={project} />
    </ProjectWriteUp>
  );
}
