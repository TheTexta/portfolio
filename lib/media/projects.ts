export const mediaProjects = {
  portfolio: "Portfolio",
  anya: "Anya",
  arnaud: "Arnaud",
  elliot: "Elliot",
  bur1alrites: "bur1alrites",
  mybrain: "My Brain",
} as const;

export type MediaProject = keyof typeof mediaProjects;
export const mediaProjectIds = Object.keys(mediaProjects) as MediaProject[];
export const mediaKinds = [
  "video",
  "image",
  "gif",
  "audio",
  "document",
] as const;
export const assetStatuses = [
  "uploading",
  "processing",
  "ready",
  "published",
  "failed",
] as const;

export function isMediaProject(project: string): project is MediaProject {
  return Object.hasOwn(mediaProjects, project);
}
