'use client';

export const dynamic = 'force-dynamic';

import { useParams, useSearchParams } from 'next/navigation';
import StageFrame from '@/components/StageFrame';
import StageHeader from '@/components/StageHeader';
import CcSkeleton from '@/components/cc/Skeleton';
import CcMessageStrip from '@/components/cc/MessageStrip';
import CcLinkButton from '@/components/cc/LinkButton';
import ProjectNoAccess from '@/components/ProjectNoAccess';
import AnalysisHandover, { HandoverMadeFrom } from '@/components/analyze/AnalysisHandover';
import { useAnalysisHandover } from '@/hooks/useAnalysisHandover';
import { workflowSteps } from '@/lib/workflow-steps';

/**
 * "Take the analysis to your own tools" — a sub-page of Analyze (release 3.5.5; the analysis report v2 since
 * 13.12.2026, mockup `docs/roadmap/analysis-handover-v2-mockup.html`). `?view=` preselects who the report is for. It opens from the third ending of
 * Analyze in the Business view and from the Export menu beside Confluence; its way back is Analyze.
 *
 * The page reads what Analyze reads (`hooks/useAnalysisHandover.ts`) and makes the files in the browser
 * (`components/analyze/AnalysisHandover.tsx`). No model is called and nothing is written — on opening and on
 * download. An invited reader (P8) gets it too: it is read access, and the files hold nothing the shared page does
 * not show; only the signed audit pack stays the owner's, as in Delivery.
 */
export default function AnalysisHandoverPage() {
  const { projectId } = useParams();
  // The view the reader came from only preselects who the report is for; it is never stored or written into a file.
  const view = useSearchParams().get('view');
  const id = projectId as string;
  const read = useAnalysisHandover(id);
  const project = read.project;
  const steps = workflowSteps(project);
  const analyzeHref = `/project/${encodeURIComponent(id)}/analyze`;

  if (read.state === 'missing') return <ProjectNoAccess />;

  return (
    <StageFrame stage="analyze" data-handover-page="" data-handover-state={read.state}>
      <StageHeader
        stage="analyze"
        project={project}
        title="Take the analysis to your own tools"
        tools={{ steps, current: 'analyze' }}
        view="none"
        backTo={{ href: analyzeHref, place: 'Analyze' }}
        actions={read.input ? <HandoverMadeFrom input={read.input} /> : null}
        eyebrow={project?.name ? <span className="font-cc-mono text-[12px] font-medium text-cc-ink-muted">{project.name}</span> : null}
      >
        A report to file or forward, made in your browser from the signed analysis run. No AI is called, and nothing is sent unless you ask our server for the signed audit pack.
      </StageHeader>

      {read.state === 'loading' ? (
        <div className="rounded-cc-card border border-cc-line bg-cc-surface p-4 shadow-cc sm:p-8" data-handover-loading="">
          <CcSkeleton shape="text" label="the analysis report" count={6} />
        </div>
      ) : read.state === 'failed' ? (
        <CcMessageStrip state="error" headline="The analysis could not be read.">
          {read.evidenceFailed ?? 'The project could not be loaded. This is usually the connection — reload the page.'}
        </CcMessageStrip>
      ) : read.state === 'refused' ? (
        <CcMessageStrip
          state="information"
          headline="Nothing is handed over from this source."
          actions={
            <CcLinkButton href={analyzeHref} variant="secondary">
              Open Analyze
            </CcLinkButton>
          }
        >
          <span data-handover-refused={read.refusal?.reason ?? ''}>{read.refusal?.sentence}</span> The handover restates only the signed analysis run of the source it read.
        </CcMessageStrip>
      ) : read.input && project ? (
        <AnalysisHandover projectId={id} project={project} input={read.input} owner={read.owner} bpmnXml={read.bpmnXml} pending={read.pending} view={view} />
      ) : null}
    </StageFrame>
  );
}
