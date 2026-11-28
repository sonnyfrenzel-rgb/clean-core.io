/**
 * Where the analysis handover lives — a sub-page of Analyze (release 3.5.5): `/project/<id>/analyze/handover`.
 * One function, so the third ending of Analyze and the Export menu lead to the same address.
 */
export function analysisHandoverHref(projectId: string): string {
  return `/project/${encodeURIComponent(projectId)}/analyze/handover`;
}
