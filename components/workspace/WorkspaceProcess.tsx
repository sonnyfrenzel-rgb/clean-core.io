'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { FileCode2, X } from 'lucide-react';
import CcAnchor from '@/components/cc/Anchor';
import CcButton from '@/components/cc/Button';
import CcCard from '@/components/cc/Card';
import CcCodeSurface, { type CcCodeLine } from '@/components/cc/CodeSurface';
import CcLinkButton from '@/components/cc/LinkButton';
import CcTabs from '@/components/cc/Tabs';
import { CcEmptyState } from '@/components/cc/EmptyState';
import CcSkeleton from '@/components/cc/Skeleton';
import CcMessageStrip from '@/components/cc/MessageStrip';
import { CcRunCost } from '@/components/cc/RunIndicator';
import StartNarrativeWait from './StartNarrativeWait';
import { useIsOwner } from './BusinessRulesEditor';
import StateChoice from '@/components/process-states/StateChoice';
import { publishProcessStates, useProcessStates } from '@/hooks/useProcessStates';
import { confirmOutcomeSentence, confirmProcessStates } from '@/lib/process-states-client';
import { elementEntries, walkOrder } from '@/lib/process-walk';
import type { WalkGuide } from '@/lib/process-walk-guide';
import type { ProcessTour as Tour } from '@/lib/process-tour';
import { OPEN_WALK_EVENT, requestProcessWalk, takeProcessWalkRequest } from '@/lib/process-walk-request';
import ProcessTour, { type TourMove } from './ProcessTour';
import { sameMapElements } from '@/lib/process-map-identity';
import { ccModalOpen } from '@/components/cc/modal';
import {
  MAP_SPOTLIGHT_EVENT,
  announceProcessMapModel,
  currentMapSpotlight,
  requestMapSpotlight,
  spotlightPlane,
  type MapSpotlight,
} from '@/lib/process-map-spotlight';
import { usePlainWording } from '@/hooks/usePlainWording';
import { plainModelEnabled, walkPlainSentences } from '@/lib/plain-wording';
import { isConfirmedState } from '@/lib/rules-editor';
import type { ElementState, StateSubject } from '@/lib/process-states';
import { anchorWords } from '@/lib/rule-anchor';
import { useAutoProcessNaming } from '@/hooks/useAutoProcessNaming';
import { useNamingArrival } from '@/hooks/useNamingArrival';
import AskOnClick from './AskOnClick';
import AutoStepsNotice from '@/components/AutoStepsNotice';
import { namesWaitForNotice } from '@/lib/auto-steps-notice';
import { useUserProfile } from '@/hooks/useUserProfile';
import type { StartRun } from '@/hooks/useStartRun';
import { describeRunCost } from '@/lib/run-cost';
import { STARTER_EXAMPLES } from '@/lib/starter-examples';
import type { SaveProcessModelInput, SaveProcessModelResult } from '@/components/process-map/BpmnEditor';
import { useBreakpointS } from '@/hooks/useBreakpointS';
import { useModelAvailability } from '@/hooks/useModelAvailability';
import { useProcessMap } from '@/hooks/useProcessMap';
import { catalogLookupTargetOf } from '@/lib/assessment-target';
import { engineVersionOfProject } from '@/lib/run-engine-version';
import { namingFactsApply } from '@/lib/process-naming';
import { codeCardLabel, codeCardLines, tokenizeAbapLine, type ProcessMapElement, type ProcessMapModel } from '@/lib/process-map';
import { ensureProcessBaseline, fetchLatestRevision, revisionOutcomeSentence, saveProcessRevision } from '@/lib/process-revisions-client';
import { newerBase, revisionLine } from '@/lib/process-revisions';
import type { OpenedRevision } from '@/components/process-map/BpmnEditor';
import { signedSourceAbsence, signedSourceOf } from '@/lib/signed-source';
import { myWorkspaceHref, stageHref, WORKSPACE_RETURN } from '@/lib/workspace-back-href';
import type { NotDetermined, WorkspaceView } from '@/lib/workspace-model';
import { bizLinesLabel, bizShowingLines, namesWaitForNoticeNote, wt } from '@/lib/workspace-messages';
import type { Project } from '@/lib/types';
import type { DraftHolder } from '@/lib/process-map-draft';

/**
 * Client only and on demand, as on the Documentation stage: the map pulls
 * bpmn-js, and a reader who never reaches the Business view should not pay
 * for it.
 */
const ProcessMap = dynamic(() => import('@/components/process-map/ProcessMap'), { ssr: false });

/** Lines of context above and below a marked range in the source column. */
const SOURCE_CONTEXT = 6;

type Range = { lineStart: number; lineEnd: number };

/** The walk-through as the page around the map sees it (plan AB-4). */
export interface WalkState {
  open: boolean;
  /** Paused at this station (-1 the overview); null when not paused. */
  pausedAt: number | null;
  /** Where the open tour stands; null while it is read or closed. */
  move: TourMove | null;
}

/**
 * The process map and its source column in the Business view of a real
 * project — mockup s1, `DESIGN.md` §5.5 and §5.7.
 *
 * **Same data path as the Documentation stage and the demo, no new engine.**
 * The source is the one the active run signed (`lib/signed-source.ts`), the
 * model comes from `useProcessMap` — the hook the Documentation stage uses —
 * and `ProcessMap` is mounted as it is. Nothing here reads the code a second
 * way.
 *
 * **Linked both ways.** Selecting a step on the map (or in the step list, or
 * the outline) marks its lines in the source column; selecting a line range in
 * the column — a step under "Steps by line", or the line of a point that is
 * not determined — selects that step on the map. The selection is held here
 * and handed to the map as a controlled prop, so the two can never disagree.
 *
 * **No map is a state, never a blank.** Loading says what is being read; a
 * project without source, without a signed run, or whose source no longer
 * matches the run says which of the three it is and offers the one action
 * that would change it.
 */
export default function WorkspaceProcess({
  project,
  projectId,
  view,
  notDetermined,
  beforeWrite,
  onWritten,
  draftHolder,
  startRun,
  coach,
  codeOnClick = false,
  openLines = null,
  tourEndings = null,
  onTourChange,
  onMapReadiness,
}: {
  project: Project | null;
  projectId: string;
  view: WorkspaceView;
  /**
   * The Stand check of roadmap 6.9 (CR-15). Saving the map writes a process
   * revision — the very thing the Stand counts — so a save from a screen that
   * has been overtaken stops before it is sent and the notice says why.
   */
  beforeWrite?: () => Promise<boolean>;
  /** A revision this screen wrote, so the Stand holds it and never reports it as somebody else's. */
  onWritten?: (revision: number) => void;
  /** The shell's hold on the unsaved drawing, so a view switch or a breakpoint does not discard it. */
  draftHolder?: DraftHolder;
  /**
   * The engine's own list — the second tab of the source column, where each
   * line opens in the first. The full card, with what the record does not
   * carry, stays in the collapsed row of the page (`#not-determined`).
   */
  notDetermined: NotDetermined;
  /**
   * The signed engine-only run a project starts with (ADR-072). Where the
   * project has source and no run, the map's place shows it being signed, why
   * it was not, or — on a later visit — the one action that signs it here,
   * with its cost said before the click.
   */
  startRun?: StartRun;
  /**
   * The tip "Select the decision point", in the flow right above the map it
   * explains — a floating tip over a map covers the very steps it asks the
   * reader to select, and takes their clicks.
   */
  coach?: React.ReactNode;
  /**
   * Analyze in the Business view (plan AB-2, mockup states 3 and 7): the code
   * speaks on demand — no source column until a step or a line is chosen, then
   * the cited lines in a panel beside the map (below it on a narrow screen),
   * never over it, with a way to close it. The workspace keeps its column.
   */
  codeOnClick?: boolean;
  /**
   * A line range asked for from outside the map — a `#L42` address, a line
   * anchor in the text around the map. `key` changes with every ask, so the
   * same lines can be opened again after the panel was closed.
   */
  openLines?: { lineStart: number; lineEnd: number; key: number } | null;
  /**
   * The two endings, said on the tour's last card (plan AB-4, mockup state 6). With `codeOnClick` the tour runs on
   * the page where the map stands (`ProcessTour` `inline`), not as a layer over it.
   */
  tourEndings?: React.ReactNode;
  /** Where the walk-through stands, for the page around the map: open or not, paused where, at which station. */
  onTourChange?: (state: WalkState) => void;
  /**
   * The map's part of Analyze's opening (owner, 14.12.2026): drawn or still drawing, and the business names still
   * coming, done this visit, or not asked here at all (`null`). Analyze's opening names each while it waits.
   */
  onMapReadiness?: (readiness: { map: 'working' | 'done'; names: 'working' | 'done' | null }) => void;
}) {
  const signed = useMemo(() => signedSourceOf(project), [project]);
  const absence = useMemo(() => signedSourceAbsence(project), [project]);
  const availability = useModelAvailability();
  // Read only: opening the workspace writes nothing (roadmap 3.0.2), so a
  // missing traceability quote is not measured from here — the map is drawn
  // from the file either way, and the Documentation stage stores the quote.
  /** Bumped after business names were stored, so the map reads them. */
  const [namingRead, setNamingRead] = useState(0);
  const map = useProcessMap(projectId || null, signed, project?.name || '', availability, {
    measure: false,
    reload: namingRead,
    engineVersion: engineVersionOfProject(project),
  });
  const owner = useIsOwner(project);
  const isS = useBreakpointS();
  const { profile } = useUserProfile();

  const [plane, setPlane] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  /** A range opened from the column itself (a not-determined line) rather than from a step. */
  const [looseRange, setLooseRange] = useState<Range | null>(null);
  const [fullSource, setFullSource] = useState(false);
  const [tab, setTab] = useState<'source' | 'open' | 'steps'>('source');
  const columnRef = useRef<HTMLDivElement>(null);

  /**
   * Business names (owner, 03.10.2026: "Also strange — and how can I generate
   * them?"). The plain names on the map are read from the code without a model
   * and are complete, so where no business names were ever asked for the map
   * shows no "Business names — Not generated" notice: an absence that is the
   * normal state read like a failure, and nothing on the page could change it.
   * A stale or empty naming keeps its notice — that one says something.
   */
  const model = useMemo(
    () =>
      map.model && map.model.naming.state === 'not-named'
        ? { ...map.model, naming: { ...map.model.naming, notice: null } }
        : map.model,
    [map.model],
  );
  /* ---- answering the steps (owner, 03.10.2026) ---- */
  const { outcome: stateOutcome, reload: reloadStates } = useProcessStates(projectId, !!signed);
  const stateView = stateOutcome?.ok ? stateOutcome.view : null;
  const answers = useMemo(() => elementEntries(stateView), [stateView]);
  /**
   * The guided tour on the map (owner decision 21.10.2026): the business steps
   * of the map's walk, said in plain words and placed on the map, read from the
   * signed source in this browser, as the map is. Read once per model, after
   * the map is drawn.
   */
  const [read, setRead] = useState<{ model: ProcessMapModel; guide: WalkGuide; tour: Tour } | null>(null);
  const tourEngine = engineVersionOfProject(project);
  useEffect(() => {
    const current = map.model;
    if (!current || !signed) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void Promise.all([import('@/lib/process-walk-guide'), import('@/lib/process-tour')]).then(([g, t]) => {
        if (cancelled) return;
        const guide = g.buildWalkGuide(signed.source, current, walkOrder(current, null), tourEngine);
        setRead({ model: current, guide, tour: t.buildProcessTour(guide, current, t.tourReadingOf(signed.source, tourEngine)) });
      });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [map.model, signed, tourEngine]);
  // The tour read off the map on show — or off the map before a re-read that changed only its names, until the new
  // one is read: a tour that went null for that moment dropped the reader's station focus and the keys pressed then.
  const tour = read && sameMapElements(read.model, map.model) ? read.tour : null;
  const [tourOpen, setTourOpen] = useState(false);
  /**
   * The tour's sentences in plain business words (3.0.20, owner decision 2):
   * read — and, for the owner with a model, asked for once — when the tour
   * opens. The engine's sentences stand until then, and whenever a rewording
   * does not hold.
   */
  const walkSentences = useMemo(() => (read ? walkPlainSentences(read.guide) : null), [read]);
  const wording = usePlainWording({
    projectId: projectId || null,
    scope: 'walk',
    source: signed?.source ?? null,
    sentences: walkSentences,
    owner,
    active: tourOpen,
    modelEnabled: plainModelEnabled(availability),
    autoAllowed: availability.autoSteps,
  });
  const [answering, setAnswering] = useState<{ subject: string; error: string | null } | null>(null);
  /**
   * The need of a step, answered in the source column beside the map — into
   * the same need revision as the rules, never the signed run. The tour asks
   * nothing; this is the one place in the Business view a step is answered.
   */
  const answerStep = useCallback(
    async (subject: string, state: ElementState, note: string | null) => {
      if (!projectId) return;
      setAnswering({ subject, error: null });
      let revision = stateView?.revision ?? null;
      if (revision === null) {
        // The need is stated about the reconstructed as-is process; it exists
        // once the server has rebuilt it from the signed run — the same call
        // the rules make.
        const baseline = await ensureProcessBaseline(projectId);
        if (!baseline.ok) {
          setAnswering({ subject, error: revisionOutcomeSentence(baseline) });
          return;
        }
        await reloadStates();
        revision = 0;
      }
      const result = await confirmProcessStates(projectId, revision, [{ subject, kind: 'element' as const, state, note }]);
      if (!result.ok) {
        setAnswering({ subject, error: confirmOutcomeSentence(result) });
        if (result.code === 'revision-moved') void reloadStates();
        return;
      }
      publishProcessStates(projectId, result.view);
      setAnswering(null);
    },
    [projectId, stateView, reloadStates],
  );
  /**
   * "Walk me through it" from the summary above the map in Analyze, Business:
   * the tour opens on the page where the map stands (plan AB-4) — while it is
   * still being read it says so. Only on that click; it never opens by itself.
   */
  useEffect(() => {
    const hear = () => {
      if (takeProcessWalkRequest(projectId)) setTourOpen(true);
    };
    hear();
    window.addEventListener(OPEN_WALK_EVENT, hear);
    return () => window.removeEventListener(OPEN_WALK_EVENT, hear);
  }, [projectId]);
  /**
   * Pause (inline, plan AB-4): the tour steps aside and the next "Walk me through it" opens it where it was. Close and
   * Escape end it; the next one starts at the overview.
   */
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [move, setMove] = useState<TourMove | null>(null);
  const closeTour = useCallback(() => {
    setTourOpen(false);
    setPausedAt(null);
    setMove(null);
  }, []);
  const pauseTour = useCallback((at: number) => {
    setTourOpen(false);
    setPausedAt(at);
    setMove(null);
  }, []);
  /**
   * The walk-through beside the map's full screen (3.2.0, ADR-119 (d), owner decision O5): asked for from full screen,
   * it runs in the side column and the full-screen canvas follows its stations; full screen stays. Leaving full screen
   * while it runs continues it on the page at the same station — the tour is one, only its place changes.
   */
  const [mapFull, setMapFull] = useState(false);
  const tourInFullScreen = tourOpen && mapFull && codeOnClick;
  /** Where a tour opened in another place starts: the station it stood at, else where it was paused. */
  const tourFrom = move ? move.at : (pausedAt ?? -1);
  // While it runs in full screen, Escape ends the walk-through first — full screen stays; the next Escape leaves it
  // (ADR-072's order: the innermost first). A dialog over full screen, the phone's tool sheet and the editor's own
  // Escape go before it.
  useEffect(() => {
    if (!tourInFullScreen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || ccModalOpen()) return;
      if (document.querySelector('[data-map-fullscreen-sheet]')) return;
      if ((event.target as Element | null)?.closest?.('[data-map-fullscreen-body]')) return;
      event.preventDefault();
      event.stopPropagation();
      closeTour();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tourInFullScreen, closeTour]);
  /** In full screen the map follows the station to its level; the camera and the light are the map's (`tourStation`). */
  const followInFullScreen = useCallback((next: TourMove) => {
    setMove(next);
    if (next.station) setPlane(next.station.plane);
  }, []);
  const told = useRef(onTourChange);
  useEffect(() => {
    told.current = onTourChange;
  });
  useEffect(() => {
    told.current?.({ open: tourOpen, pausedAt, move: tourOpen ? move : null });
  }, [tourOpen, pausedAt, move]);
  /**
   * The charts under the map (plan AB-7): the map announces the model it draws, so the charts count by its ids, and
   * lights what a chart row asks for — on the one level its elements share, when they share one.
   */
  // The new model replaces the old one directly, without a null in between, so a spotlight whose elements the new
  // model still holds survives the re-read (`announceProcessMapModel`); the map is dropped when the page leaves.
  useEffect(() => {
    if (projectId) announceProcessMapModel(projectId, model ?? null);
  }, [projectId, model]);
  useEffect(() => {
    if (!projectId) return undefined;
    return () => announceProcessMapModel(projectId, null);
  }, [projectId]);
  const [spotlight, setSpotlight] = useState<MapSpotlight | null>(null);
  useEffect(() => {
    const hear = () => {
      const next = currentMapSpotlight(projectId);
      setSpotlight(next);
      if (!next || !model) return;
      const level = spotlightPlane(model, next.ids);
      if (level !== undefined) setPlane(level);
    };
    hear();
    window.addEventListener(MAP_SPOTLIGHT_EVENT, hear);
    return () => window.removeEventListener(MAP_SPOTLIGHT_EVENT, hear);
  }, [projectId, model]);
  const clearSpotlight = useCallback(() => requestMapSpotlight(projectId, null), [projectId]);
  const designHref = stageHref({ base: `/project/${projectId}`, path: 'design', view, from: WORKSPACE_RETURN.tools });
  /**
   * Business names, asked for automatically (owner decision 21.10.2026 — there
   * is no button): once the map is drawn without a naming for this source, the
   * owner's browser asks once, only when a model can be called for the naming
   * right now. A stored naming is read into the map; a refusal leaves the plain
   * names, with nothing said about it.
   */
  const bumpNaming = useCallback(() => setNamingRead((n) => n + 1), []);
  /**
   * The business names wait for the one-time notice on automatic AI steps while the account has not confirmed the
   * wording that names them (`lib/auto-steps-notice.ts`): the hook asks nothing by itself and offers no click, the
   * notice stands above the map, and the server refuses an automatic naming call until then. Only where names would
   * be asked for this map at all (`naming.waitsForNotice`): a map already named waits for nothing.
   */
  const noticePending = !!owner && namesWaitForNotice({
    known: availability.known,
    keyAvailable: availability.keyAvailable,
    autoSteps: availability.autoSteps,
    stages: availability.stages,
    seen: availability.autoStepsNoticeSeen,
    wording: availability.autoStepsNoticeWording,
    mainSwitch: availability.autoModelSteps,
  });
  const naming = useAutoProcessNaming({
    projectId: projectId || null,
    source: signed?.source ?? null,
    owner: !!owner,
    availability,
    state: map.model?.naming.state ?? null,
    onStored: bumpNaming,
    // 3.0.21 (owner decision B6): by itself only on the platform key or with
    // "Automatic steps" on for the own key; otherwise on a click.
    autoAllowed: availability.autoSteps,
    awaitNotice: noticePending,
    engineVersion: engineVersionOfProject(project),
    // 3.1.0 (roadmap item 1): names only with the engine's facts — the ask hands
    // them over exactly when the context for this run's engine carries them.
    withFacts: namingFactsApply(engineVersionOfProject(project)),
  });
  /**
   * Roadmap 3.1.0 item 4: the AI names swap in on the map as they arrive, within 45 s, with one status line
   * (`hooks/useNamingArrival.ts`). Until a name's swap begins, the map and everything read off it keep the engine's.
   */
  const arrival = useNamingArrival({
    model,
    asking: naming.state === 'asking',
    outcome: naming.outcome,
    identity: `${projectId}|${model?.xml ?? ''}`,
  });
  // The map's part of Analyze's opening: the map once it is laid out; the names while they are asked for or still
  // swapping in, and while the account's model settings are still being read (they decide whether names are asked).
  const mapReady: 'working' | 'done' = model ? 'done' : 'working';
  const namesReady: 'working' | 'done' | null =
    availability.loading || naming.state === 'asking' || arrival?.phase === 'waiting' || arrival?.phase === 'swapping'
      ? 'working'
      : naming.outcome !== null
        ? 'done'
        : null;
  const readinessRef = useRef(onMapReadiness);
  useEffect(() => {
    readinessRef.current = onMapReadiness;
  }, [onMapReadiness]);
  useEffect(() => {
    readinessRef.current?.({ map: mapReady, names: namesReady });
  }, [mapReady, namesReady]);
  /**
   * The map's legend, as the Business view counts it: *Confirmed* is the steps
   * a business answer stands on, read from the need revision; *Proven* is left
   * out, because nothing a business reader can do in this product writes it —
   * the map file marks every element Reconstructed, and Proven would need
   * evidence from a running system the product does not import per element.
   * A counter that can never move is not shown where it cannot change.
   */
  const shownModel = useMemo(() => {
    const model = arrival?.model ?? null;
    if (!model) return model;
    const confirmed = Object.values(answers).filter((e) => isConfirmedState(e.state)).length;
    const total = model.legend.reduce((sum, entry) => sum + entry.count, 0);
    return {
      ...model,
      legend: model.legend
        .filter((entry) => entry.value !== 'proven')
        .map((entry) =>
          entry.value === 'confirmed'
            ? { ...entry, count: confirmed }
            : entry.value === 'reconstructed'
              ? { ...entry, count: Math.max(0, total - confirmed) }
              : entry,
        ),
    };
  }, [arrival?.model, answers]);
  // The names the reader sees on the map, so the code panel's title says what the canvas and the step list say
  // (one source of the shown name, 3.1.0): an AI name only once its swap has begun.
  const byId = useMemo(() => {
    const out = new Map<string, ProcessMapElement>();
    for (const element of (shownModel ?? model)?.elements ?? []) out.set(element.id, element);
    return out;
  }, [shownModel, model]);
  const selectedElement = selected ? byId.get(selected) ?? null : null;
  /**
   * The step answered beside the map. Listed by the need view once the process
   * is reconstructed; before that (`no-baseline`, a fresh project) it is read
   * off the drawn element, so the first answer can be given here and
   * `answerStep` reconstructs the process before it records it.
   */
  const stepSubject = useMemo((): StateSubject | null => {
    if (!selectedElement) return null;
    const listed = stateView?.subjects.find((s) => s.subject === selectedElement.id);
    if (listed) return listed;
    if (stateOutcome && !stateOutcome.ok && stateOutcome.code === 'no-baseline') {
      return {
        subject: selectedElement.id,
        kind: 'element',
        label: selectedElement.label,
        detail: selectedElement.kind,
        anchor: anchorWords(selectedElement.anchor?.lineStart ?? null, selectedElement.anchor?.lineEnd ?? null),
      };
    }
    return null;
  }, [selectedElement, stateView, stateOutcome]);

  /**
   * Opened where the process is (ADR-072). Many programs read as one start
   * event, one routine and an end on the top level — the whole process sits
   * one level down, and a map that opens on "Run starts → Execute BAPI
   * creation → Done" is the two-node main line the owner rejected
   * (03.10.2026). Where a level holds exactly one step and that step opens a
   * level of its own, the map opens there; the path above the map leads back
   * up. Once per model, and never against a level the reader chose.
   */
  const openedFor = useRef<ProcessMapModel | null>(null);
  useEffect(() => {
    if (!model || openedFor.current === model) return;
    openedFor.current = model;
    let level: string | null = null;
    for (let depth = 0; depth < 4; depth += 1) {
      const steps = model.elements.filter((e) => e.plane === level && !e.event);
      if (steps.length !== 1 || !steps[0].opensPlane) break;
      level = steps[0].opensPlane;
    }
    if (level !== null) setPlane((current) => (current === null ? level : current));
  }, [model]);

  /** Every anchored step, in the order of the code — the column's way back to the map. */
  const stepsByLine = useMemo(
    () =>
      (model?.elements ?? [])
        .filter((e): e is ProcessMapElement & { anchor: Range } => e.anchor !== null)
        .sort((a, b) => a.anchor.lineStart - b.anchor.lineStart || a.anchor.lineEnd - b.anchor.lineEnd),
    [model],
  );

  const selectStep = useCallback((id: string | null) => {
    setSelected(id);
    setLooseRange(null);
    if (id) setTab('source');
  }, []);

  /** From a line in the column to the step it belongs to, when there is one. */
  const openRange = useCallback(
    (range: Range) => {
      const owner = stepsByLine
        .filter((e) => e.anchor.lineStart <= range.lineStart && e.anchor.lineEnd >= range.lineEnd)
        .sort((a, b) => a.anchor.lineEnd - a.anchor.lineStart - (b.anchor.lineEnd - b.anchor.lineStart))[0];
      if (owner) {
        setPlane(owner.plane);
        setSelected(owner.id);
      }
      setLooseRange(owner ? null : range);
      setTab('source');
      columnRef.current?.scrollIntoView({ block: 'nearest' });
    },
    [stepsByLine],
  );

  const marked: Range | null = selectedElement?.anchor ?? looseRange;

  /** A line range asked for from outside (`openLines`), once the map can say which step it belongs to. */
  const askedLines = useRef<number | null>(null);
  useEffect(() => {
    if (!openLines || !model || askedLines.current === openLines.key) return;
    askedLines.current = openLines.key;
    openRange({ lineStart: openLines.lineStart, lineEnd: openLines.lineEnd });
  }, [openLines, model, openRange]);

  /** Closes the code panel of `codeOnClick`: nothing selected, no loose range. */
  const closeCode = useCallback(() => {
    setSelected(null);
    setLooseRange(null);
    setFullSource(false);
  }, []);

  const lines: CcCodeLine[] = useMemo(() => {
    if (!signed) return [];
    if (fullSource) {
      return signed.source.split(/\r\n|\r|\n/).map((text, i) => {
        const number = i + 1;
        const highlighted = !!marked && number >= marked.lineStart && number <= marked.lineEnd;
        return { number, tokens: tokenizeAbapLine(text), ...(highlighted ? { highlighted: true } : {}) };
      });
    }
    return marked ? codeCardLines(signed.source, marked, SOURCE_CONTEXT) : [];
  }, [signed, fullSource, marked]);

  // In the full listing the marked lines are scrolled into view, not left
  // somewhere in a 700-line file.
  useEffect(() => {
    if (!fullSource || !marked) return;
    const node = columnRef.current?.querySelector('[data-cc-code-line="highlighted"]');
    node?.scrollIntoView({ block: 'center' });
  }, [fullSource, marked]);

  /**
   * Keep the draft as a revision — the same two calls the Documentation stage
   * makes, so editing here and there writes the one history (roadmap 3.2).
   */
  const baseRevision = useRef<number | null>(null);
  const save = useCallback(
    async ({ xml }: SaveProcessModelInput): Promise<SaveProcessModelResult> => {
      if (!projectId) return { ok: false, message: wt('biz.saveNoProject') };
      if (beforeWrite && !(await beforeWrite())) return { ok: false, message: wt('biz.saveOvertaken') };
      if (baseRevision.current === null) {
        const baseline = await ensureProcessBaseline(projectId);
        if (!baseline.ok) return { ok: false, message: revisionOutcomeSentence(baseline) };
        if (baseline.created) onWritten?.(baseline.record.revision);
        baseRevision.current = baseline.record.revision;
      }
      const outcome = await saveProcessRevision(projectId, xml, baseRevision.current);
      if (outcome.ok) {
        baseRevision.current = outcome.record.revision;
        onWritten?.(outcome.record.revision);
        return { ok: true, message: revisionOutcomeSentence(outcome), revisionId: String(outcome.record.revision) };
      }
      return { ok: false, message: revisionOutcomeSentence(outcome) };
    },
    [projectId, beforeWrite, onWritten],
  );

  /**
   * The newest revision, whichever screen saved it — and from now on the base
   * the next save is written against, so a save made on the Documentation stage
   * is continued here rather than refused as "moved".
   */
  const openLatest = useCallback(async (): Promise<OpenedRevision | null> => {
    if (!projectId) return null;
    const record = await fetchLatestRevision(projectId);
    if (!record) return null;
    baseRevision.current = newerBase(baseRevision.current, record.revision);
    return { revision: record.revision, xml: record.xml, line: revisionLine(record), origin: record.origin };
  }, [projectId]);

  // On Analyze's own Business view (`codeOnClick`) the way to a run is today's page there, in IT.
  const analyzeHref = stageHref({ base: `/project/${projectId}`, path: 'analyze', view: codeOnClick ? 'it' : view, from: WORKSPACE_RETURN.tools });

  /* ------------------------------------------------------------ no map */

  if (!signed) {
    // No source at all: the answer card, "Next step" (Open Analyze) and the
    // empty Need & process layer below already say so — a fourth box saying
    // it again would only push the one action further down.
    if (absence === 'no-source') return <div data-workspace-process="absent" data-absence="no-source" hidden />;
    // A project with source and no run, whose owner is here: the start run is
    // being signed, was refused, or — on a later visit — can be started here
    // (ADR-072). Never an empty box that sends the reader elsewhere.
    if (absence === 'no-run' && startRun && startRun.phase !== 'none' && startRun.phase !== 'signed') {
      const exampleName =
        project?.fromExample === true && STARTER_EXAMPLES.some((e) => e.name === project?.name) ? project?.name : undefined;
      // The start calls the model when the account's analysis stage is on and a
      // key is available (owner decision 03.10.2026) — said here before the click.
      const cost = describeRunCost({ profile, metered: true, callsModel: startRun.callsModel, starterExample: exampleName, provider: availability.known ? availability.provider : undefined });
      return (
        <section
          data-workspace-process={startRun.phase === 'running' ? 'signing' : startRun.phase === 'failed' ? 'sign-failed' : 'unsigned'}
          aria-labelledby="workspace-process-title"
          className="flex flex-col gap-3"
        >
          <h2
            id="workspace-process-title"
            className="m-0 text-[12px] font-semibold tracking-[0.08em] text-cc-ink-muted uppercase"
          >
            {wt('biz.needAndProcess')}
          </h2>
          <CcCard title={wt('biz.mapSignTitle')} level={3}>
            {startRun.phase === 'running' ? (
              <div data-workspace-process-loading="" className="flex flex-col gap-2">
                {startRun.step === 'narrative' && startRun.narrativeSince !== null ? (
                  <StartNarrativeWait since={startRun.narrativeSince} onContinue={startRun.continueWithout} />
                ) : (
                  <p className="m-0 text-[13px] font-medium text-cc-ink">
                    {startRun.callsModel ? wt('biz.mapSigningModel') : wt('biz.mapSigning')}
                  </p>
                )}
                <CcSkeleton shape="text" count={5} label={wt('biz.mapLoadingLabel')} />
              </div>
            ) : startRun.phase === 'failed' ? (
              <CcMessageStrip
                state="error"
                headline={wt('biz.mapSignFailed')}
                actions={
                  <>
                    <CcButton onClick={startRun.start} data-workspace-sign-retry="">
                      {wt('biz.mapSignRetry')}
                    </CcButton>
                    <CcLinkButton href={analyzeHref} variant="ghost">
                      {wt('biz.openAnalyze')}
                    </CcLinkButton>
                  </>
                }
              >
                {startRun.message}
              </CcMessageStrip>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="m-0 max-w-3xl text-[13px] leading-snug font-medium text-cc-ink">
                  {startRun.callsModel ? wt('biz.mapSignLeadModel') : wt('biz.mapSignLead')}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <CcButton
                    variant="secondary"
                    onClick={startRun.start}
                    disabled={cost.blocked}
                    data-workspace-sign=""
                  >
                    {wt('biz.mapSign')}
                  </CcButton>
                  <CcRunCost cost={cost} />
                </div>
              </div>
            )}
          </CcCard>
        </section>
      );
    }
    const reason =
      absence === 'no-run' ? wt('biz.mapNoRun') : wt('biz.mapChanged');
    return (
      <section data-workspace-process="absent" data-absence={absence ?? 'unknown'} aria-labelledby="workspace-process-title">
        <h2 id="workspace-process-title" className="sr-only">
          {wt('biz.mapTitle')}
        </h2>
        <CcEmptyState
          illustration={<FileCode2 size={28} aria-hidden={true} className="text-cc-ink-muted" />}
          title={wt('biz.mapAbsentTitle')}
          // On Analyze itself "Open Analyze" only opened the page the reader was on (UX review 22.11.2026, Q4), and
          // Analyze has no re-run of its own for a signed project: the sentence says what draws the map, no button
          // pretends to do it.
          //
          // A changed source is run again from the program's row in My workspace, so the way there is the one action
          // (journey review 26.11.2026: an empty state with no way on).
          action={
            codeOnClick ? (
              absence === 'no-run' || !owner ? undefined : (
                <CcLinkButton href={myWorkspaceHref()} variant="primary" data-workspace-process-rerun="">
                  {wt('biz.runAgainInList')}
                </CcLinkButton>
              )
            ) : (
              <CcLinkButton href={analyzeHref} variant="ghost">
                {wt('biz.openAnalyze')}
              </CcLinkButton>
            )
          }
        >
          {reason}
        </CcEmptyState>
      </section>
    );
  }

  /* --------------------------------------------------------- the column */

  const column = (
    <div
      ref={columnRef}
      data-workspace-source-column=""
      className="flex min-w-0 flex-col gap-3 rounded-cc-card border border-cc-line bg-cc-surface p-4"
    >
      <CcTabs
        label={wt('biz.columnLabel')}
        value={tab}
        onChange={setTab}
        tabs={[
          {
            value: 'source',
            label: wt('biz.tabSource'),
            content: (
              <div data-workspace-source="" className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-cc-mono text-[13px] font-semibold text-cc-ink">{signed.fileName}</span>
                  {marked ? (
                    <CcAnchor label={bizLinesLabel(marked.lineStart, marked.lineEnd)}>
                      {marked.lineStart === marked.lineEnd ? `L${marked.lineStart}` : `L${marked.lineStart}-${marked.lineEnd}`}
                    </CcAnchor>
                  ) : null}
                  {selectedElement ? (
                    <span data-workspace-source-step="" className="text-[13px] font-medium text-cc-ink-muted">
                      {selectedElement.label}
                    </span>
                  ) : null}
                </div>
                {owner && selectedElement && stepSubject ? (
                  <div data-workspace-step-need="" className="flex flex-col gap-2 border-b border-cc-line pb-3">
                    <p className="m-0 text-[13px] font-semibold text-cc-ink">{wt('biz.stepNeedTitle')}</p>
                    <StateChoice
                      key={selectedElement.id}
                      subject={stepSubject}
                      entry={answers[selectedElement.id] ?? null}
                      busy={answering?.subject === selectedElement.id && answering.error === null}
                      error={answering?.subject === selectedElement.id ? answering.error : null}
                      onConfirm={(state, note) => answerStep(selectedElement.id, state, note)}
                    />
                  </div>
                ) : null}
                {lines.length > 0 ? (
                  <div className={fullSource ? 'max-h-112 overflow-y-auto' : undefined}>
                    <CcCodeSurface
                      lines={lines}
                      label={marked ? codeCardLabel(signed.fileName, marked, signed.source) : signed.fileName}
                    />
                  </div>
                ) : (
                  <p data-workspace-source-hint="" className="m-0 text-[13px] leading-snug font-medium text-cc-ink-muted">
                    {wt('biz.sourceHint')}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <CcButton onClick={() => setFullSource((v) => !v)} aria-pressed={fullSource} data-workspace-source-full="">
                    {fullSource ? wt('biz.showMarkedOnly') : wt('biz.showFullSource')}
                  </CcButton>
                  {marked && !fullSource ? (
                    <span className="text-[12px] font-medium text-cc-ink-muted">
                      {bizShowingLines(lines[0]?.number ?? marked.lineStart, lines[lines.length - 1]?.number ?? marked.lineEnd)}
                    </span>
                  ) : null}
                </div>
              </div>
            ),
          },
          {
            value: 'open',
            label: wt('biz.tabNotDetermined'),
            count: notDetermined.noSource ? undefined : notDetermined.count,
            content: (
              <div data-workspace-source-open="" className="flex flex-col gap-3">
                {notDetermined.items.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {notDetermined.items.map((item, i) => {
                      const range = rangeOf(item.anchor);
                      return (
                        <li key={`${item.anchor}-${i}`} data-workspace-source-open-item="" className="flex flex-col gap-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-semibold text-cc-ink">{item.label}</span>
                            {range ? (
                              <CcAnchor onOpen={() => openRange(range)} label={bizLinesLabel(range.lineStart, range.lineEnd)}>
                                {item.anchor}
                              </CcAnchor>
                            ) : (
                              <CcAnchor tone="unlinked">{item.anchor}</CcAnchor>
                            )}
                          </span>
                          <span className="text-[12px] leading-snug font-medium text-cc-ink-muted">{item.why}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="m-0 text-[13px] leading-snug font-medium text-cc-ink-muted">
                    {notDetermined.noSource ? wt('notDetermined.noSource') : wt('notDetermined.none')}
                  </p>
                )}
              </div>
            ),
          },
          {
            value: 'steps',
            label: wt('biz.tabStepsByLine'),
            count: stepsByLine.length,
            content: (
              <ol data-workspace-steps-by-line="" className="m-0 flex max-h-112 list-none flex-col gap-1 overflow-y-auto p-0">
                {stepsByLine.map((element) => (
                  <li key={element.id} className="flex items-center gap-2">
                    <CcAnchor
                      onOpen={() => {
                        setPlane(element.plane);
                        selectStep(element.id);
                      }}
                      tone={element.id === selected ? 'hot' : 'linked'}
                      label={`${element.label}, ${bizLinesLabel(element.anchor.lineStart, element.anchor.lineEnd)}`}
                    >
                      {element.anchor.lineStart === element.anchor.lineEnd
                        ? `L${element.anchor.lineStart}`
                        : `L${element.anchor.lineStart}-${element.anchor.lineEnd}`}
                    </CcAnchor>
                    <span className="min-w-0 truncate text-[13px] font-medium text-cc-ink">{element.label}</span>
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
      />
    </div>
  );

  /*
   * The code on demand (Analyze, Business — plan AB-2, mockup state 7): the
   * lines of the chosen step or line range, ± the usual context, in a panel
   * beside the map. Nothing until a click; closed by its own button.
   */
  const codePanel =
    codeOnClick && marked ? (
      <aside
        ref={columnRef}
        data-workspace-source-column="panel"
        data-analyze-code-panel=""
        aria-labelledby="analyze-code-panel-title"
        className="flex min-w-0 flex-col gap-3 self-start rounded-cc-card border border-cc-line bg-cc-surface p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-[12px] font-semibold tracking-[0.08em] text-cc-ink-muted uppercase">
              {`${wt('abiz.codeTitle')} · ${bizLinesLabel(marked.lineStart, marked.lineEnd)}`}
            </p>
            <h3 id="analyze-code-panel-title" className="m-0 mt-1 text-[15px] leading-snug font-bold break-words text-cc-ink">
              {selectedElement ? selectedElement.label : signed.fileName}
            </h3>
          </div>
          <CcButton variant="ghost" onClick={closeCode} aria-label={wt('abiz.codeClose')} data-analyze-code-close="">
            <X size={16} aria-hidden={true} />
          </CcButton>
        </div>
        {owner && selectedElement && stepSubject ? (
          <div data-workspace-step-need="" className="flex flex-col gap-2 border-b border-cc-line pb-3">
            <p className="m-0 text-[13px] font-semibold text-cc-ink">{wt('biz.stepNeedTitle')}</p>
            <StateChoice
              key={selectedElement.id}
              subject={stepSubject}
              entry={answers[selectedElement.id] ?? null}
              busy={answering?.subject === selectedElement.id && answering.error === null}
              error={answering?.subject === selectedElement.id ? answering.error : null}
              onConfirm={(state, note) => answerStep(selectedElement.id, state, note)}
            />
          </div>
        ) : null}
        {lines.length > 0 ? (
          <div className={fullSource ? 'max-h-112 overflow-y-auto' : 'overflow-x-auto'}>
            <CcCodeSurface lines={lines} label={codeCardLabel(signed.fileName, marked, signed.source)} />
          </div>
        ) : null}
        <p className="m-0 text-[13px] leading-snug font-medium text-cc-ink-muted">{wt('abiz.codeLine')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <CcButton onClick={() => setFullSource((v) => !v)} aria-pressed={fullSource} data-workspace-source-full="">
            {fullSource ? wt('biz.showMarkedOnly') : wt('biz.showFullSource')}
          </CcButton>
        </div>
      </aside>
    ) : null;

  /* ------------------------------------------------------------ the map */

  return (
    <div data-workspace-process={model ? 'ready' : map.status} className="flex flex-col gap-4">
      {/* The eyebrow of mockup s1. The map names itself (its own title,
          legend and provenance counts), so the card around it carries none.
          On Analyze, Business (`codeOnClick`) the map follows the summary
          straight away, as in mockup state 3: the heading is for a screen
          reader only. */}
      <div className={codeOnClick ? 'contents' : 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2'}>
        <h2
          id="workspace-process-title"
          className={codeOnClick ? 'sr-only' : 'm-0 text-[12px] font-semibold tracking-[0.08em] text-cc-ink-muted uppercase'}
        >
          {wt('biz.needAndProcess')}
        </h2>
        <AskOnClick askNow={naming.askNow} step="names" />
      </div>
      {naming.waitsForNotice ? (
        <div data-names-wait-notice="" className="flex flex-col gap-2">
          <AutoStepsNotice model={availability} reader={!owner} />
          <p className="m-0 text-[12px] font-medium text-cc-ink-muted">{namesWaitForNoticeNote()}</p>
        </div>
      ) : null}
      {/* The guided tour, over the page while it is open (owner decision
          21.10.2026): the map and the narration on one screen, with the
          names the main map shows at this moment, also while names arrive. */}
      {tourOpen && model && !codeOnClick ? (
        <ProcessTour tour={tour} model={shownModel ?? model} onClose={closeTour} say={wording.say} designHref={designHref} askWording={wording.askNow} />
      ) : null}
      {coach}
      {/* Analyze, Business (plan AB-4, mockup states 4–6): the tour runs on the page, where the map stands — unless it
          was asked for in the map's full screen, where it runs in the side column (ADR-119 (d)). */}
      {tourOpen && model && codeOnClick && !mapFull ? (
        <ProcessTour
          inline
          tour={tour}
          model={shownModel ?? model}
          onClose={closeTour}
          onPause={pauseTour}
          onMove={setMove}
          initialStation={tourFrom}
          say={wording.say}
          designHref={designHref}
          askWording={wording.askNow}
          endings={tourEndings}
        />
      ) : (
      <div
        className={
          codeOnClick && codePanel
            ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]'
            : undefined
        }
      >
      <div data-coach-target="decision" className="min-w-0">
        <CcCard density={codeOnClick ? 'compact' : 'cozy'}>
          {model ? (
            <ProcessMap
              key={isS ? 'steps' : 'map'}
              model={shownModel ?? model}
              nameArrival={arrival}
              source={signed.source}
              measuredAt={map.measuredAt}
              usage={project?.usageReport ?? null}
              catalogTarget={project ? catalogLookupTargetOf(project) : null}
              engineVersion={engineVersionOfProject(project)}
              plane={plane}
              onPlaneChange={setPlane}
              selected={selected}
              onSelectedChange={selectStep}
              // The map on every width (ADR-072): on a phone it opens fitted,
              // never below 40 % (`fitWhole`), with full screen and zoom; the
              // step list stays one tab away.
              defaultView="map"
              canvasControls
              // Analyze, Business: the canvas first, its code in the panel beside it (mockup states 3 and 7).
              layout={codeOnClick ? 'page' : 'workspace'}
              save={save}
              openLatest={openLatest}
              projectId={projectId || null}
              draftHolder={draftHolder}
              canEdit={owner}
              spotlight={spotlight}
              onClearSpotlight={clearSpotlight}
              // AB-5: *Walk me through it* in the map's full screen starts the same tour as the page's button.
              onWalk={codeOnClick ? () => requestProcessWalk(projectId) : null}
              onFullScreenChange={codeOnClick ? setMapFull : undefined}
              tourPanel={tourInFullScreen ? (
                <ProcessTour
                  inline
                  panel
                  tour={tour}
                  model={shownModel ?? model}
                  onClose={closeTour}
                  onPause={pauseTour}
                  onMove={followInFullScreen}
                  initialStation={tourFrom}
                  say={wording.say}
                  designHref={designHref}
                  askWording={wording.askNow}
                  endings={tourEndings}
                />
              ) : null}
              tourStation={tourInFullScreen && move?.station ? { id: move.station.id, plane: move.station.plane } : null}
              onTourClose={closeTour}
            />
          ) : map.status === 'failed' ? (
            <p data-workspace-process-failed="" className="m-0 text-[13px] font-medium text-cc-ink-muted">
              {map.reason}
            </p>
          ) : (
            <div data-workspace-process-loading="" className="flex flex-col gap-2">
              <p className="m-0 text-[13px] font-medium text-cc-ink-muted">{wt('biz.mapReading')}</p>
              <CcSkeleton shape="text" count={6} label={wt('biz.mapLoadingLabel')} />
            </div>
          )}
        </CcCard>
        {codeOnClick && model ? (
          <p data-analyze-map-hint="" className="m-0 mt-2 text-[12px] leading-snug font-medium text-cc-ink-muted">
            {wt('abiz.mapHint')}
          </p>
        ) : null}
      </div>
      {codePanel}
      </div>
      )}
      {model && !codeOnClick ? column : null}
    </div>
  );
}

/** `L412` or `L380-412` (also with an en dash) to a line range; null for anything else. */
function rangeOf(anchor: string): Range | null {
  const m = /^L?(\d+)(?:\s*[-–]\s*L?(\d+))?$/.exec(anchor.trim());
  if (!m) return null;
  const lineStart = Number(m[1]);
  const lineEnd = m[2] ? Number(m[2]) : lineStart;
  return lineEnd >= lineStart ? { lineStart, lineEnd } : null;
}
