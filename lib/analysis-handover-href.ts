/**
 * Where the analysis report lives — a sub-page of Analyze (release 3.5.5): `/project/<id>/analyze/handover`.
 * One function, so the third ending of Analyze and the Export menu lead to the same address. `view` (report v2) names
 * the view the reader comes from, so the page preselects who the report is for; it is never stored.
 */
export function analysisHandoverHref(projectId: string, view?: 'business' | 'it' | 'management'): string {
  return `/project/${encodeURIComponent(projectId)}/analyze/handover${view ? `?view=${view}` : ''}`;
}
