// ONE VIDEO (owner, 10 Dec): a video has one version. Once the AI edit has a
// playable video, it replaces the raw take on Result; the take stays stored.
import { editProducedVideo } from './api'

export function editReplacesTake(
  project: Parameters<typeof editProducedVideo>[0],
  output: { videoUrl?: string | null } | null | undefined,
): boolean {
  return editProducedVideo(project) && !!output?.videoUrl
}
