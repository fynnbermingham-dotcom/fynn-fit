/** Planned against rowed, in words and rows. */
import { isShort, type Judgement, type Verdict } from '@/domain/adapt';
import { formatClock, formatPaceRange, formatSplit, wattsFromSplit } from '@/domain/paces';
import type { CompletedSession, ErgResult, Feel, PlannedWork, StopReason } from '@/domain/types';
import { Group, Row } from './controls';
import { FEEL_LABEL } from './fields';

export const VERDICT_LABEL: Record<Verdict, string> = {
  unwell: 'Stopped, not feeling well',
  'not-judged': 'Not compared yet',
  'too-hard': 'Too hard',
  harder: 'Harder than planned',
  easier: 'Easier than planned',
  'as-planned': 'As planned',
};

export const STOP_LABEL: Record<StopReason, string> = { time: 'Out of time', hard: 'Too hard', unwell: 'Unwell' };

const EXPECTED_FEEL: Record<PlannedWork['type'], Feel> = { easy: 'easy', threshold: 'hard', vo2: 'hard', race: 'race' };

const range = (plan: PlannedWork) => formatPaceRange(plan).replace('–', ' to ');

/** "2:15.3 instead of 2:18 to 2:25", or nothing when no pace was filled in. */
export function paceSentence(plan: PlannedWork, result: Judgement): string {
  if (!result.splitSec) return '';
  return `${formatSplit(result.splitSec)} /500 m, planned ${range(plan)}`;
}

/** One line below the form while typing. */
export function liveResult(plan: PlannedWork, result: Judgement): string {
  const planned = `Planned: ${range(plan)} /500 m.`;
  if (!result.splitSec || !result.watts) return planned;
  return `${planned} You: ${formatSplit(result.splitSec)}, about ${Math.round(result.watts)} W. ${VERDICT_LABEL[result.verdict]}.`;
}

function lengthText(plan: PlannedWork, erg: ErgResult | undefined): { planned: string; rowed: string } {
  if (plan.type === 'easy') return { planned: plan.pieceSec ? formatClock(plan.pieceSec) : '', rowed: erg?.timeSec ? formatClock(erg.timeSec) : '–' };
  const piece = plan.pieceMeters ? `${plan.pieceMeters} m` : plan.pieceSec ? `${plan.pieceSec / 60} min` : '';
  return { planned: `${plan.pieces} × ${piece}`, rowed: erg?.piecesDone !== undefined ? `${erg.piecesDone} of ${plan.pieces}` : '–' };
}

export function ResultGroup({ plan, session, result }: { plan: PlannedWork; session: CompletedSession; result: Judgement }) {
  const length = lengthText(plan, session.erg);
  const watts = result.watts ? `${Math.round(result.watts)} W, planned ${Math.round(wattsFromSplit(plan.slow))} to ${Math.round(wattsFromSplit(plan.fast))} W` : '';
  const missing = result.splitSec
    ? undefined
    : plan.type === 'easy'
      ? 'Tap Edit and fill in the distance and rowing time to compare your pace.'
      : 'Tap Edit and fill in the split of the hard pieces to compare your pace.';
  return (
    <Group title="Planned and rowed" footer={missing}>
      <div className="px-4 py-3">
        <div className="card__title">{VERDICT_LABEL[result.verdict]}</div>
        {watts ? <div className="mt-0.5 text-[14px] text-ink-2">{watts}</div> : null}
      </div>
      <Row label={plan.type === 'easy' ? 'Pace' : 'Pace of the hard pieces'} sub={`Planned ${range(plan)}`} value={result.splitSec ? formatSplit(result.splitSec) : '–'} />
      <Row label={plan.type === 'easy' ? 'Length' : 'Pieces'} sub={`Planned ${length.planned}`} value={length.rowed} />
      <Row label="Felt" sub={`Planned ${FEEL_LABEL[EXPECTED_FEEL[plan.type]].toLowerCase()}`} value={session.feel ? FEEL_LABEL[session.feel] : '–'} />
      {isShort(result.ratio) && session.erg?.stop ? <Row label="Stopped because" value={STOP_LABEL[session.erg.stop].toLowerCase()} /> : null}
    </Group>
  );
}
