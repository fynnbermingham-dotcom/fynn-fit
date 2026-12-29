import { formatDayLong, todayISO } from '@/domain/dates';
import { formatClock, formatSplit, wattsFromSplit } from '@/domain/paces';
import { latestTest, weeksSinceTest } from '@/domain/plan';
import type { TestResult } from '@/domain/types';
import { navigate } from '@/state/router';
import { useTrainingSplit, useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Banner, Group } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { NavAction, Page } from '@/ui/overlay';
import { PaceTable } from '../sheets/Sheets';

function resultText(test: TestResult): string {
  return test.kind === '2k' ? `2000 m in ${formatClock(test.timeSec, true)}` : `${test.meters.toLocaleString('nl-NL')} m in 30 minutes`;
}

export function TestsPage() {
  const tests = useApp((state) => state.tests);
  const deleteTest = useApp((state) => state.deleteTest);
  const nowMs = useApp((state) => state.nowMs);
  const split = useTwoKSplit();
  const training = useTrainingSplit();
  const shift = Math.round(training - split);
  const latest = latestTest(tests);
  const since = weeksSinceTest(tests, todayISO(nowMs));
  const sorted = [...tests].sort((a, b) => (a.date < b.date ? 1 : -1));

  const remove = async (test: TestResult) => {
    const ok = await confirmDialog({ title: 'Delete this result?', message: 'Paces then come from the result before it.', confirmLabel: 'Delete', destructive: true });
    if (!ok) return;
    await deleteTest(test.id);
    toast('Result deleted.');
  };

  return (
    <Page
      title="Tests and paces"
      action={
        <NavAction onClick={() => navigate.sheet({ name: 'addTest' })}>
          <Icon name="plus" size={22} />
        </NavAction>
      }
    >
      <section className="card flex flex-col gap-1">
        <span className="stat__label">Your 2k split</span>
        <span className="stat__value !text-[34px]">{formatSplit(split)} /500 m</span>
        <span className="text-[14px] text-ink-2">
          {Math.round(wattsFromSplit(split))} W · 2k in {formatClock(split * 4, true)}
          {latest ? ` · from ${latest.kind === '2k' ? 'a 2k test' : 'a 30-minute test'} on ${formatDayLong(latest.date)}` : ''}
        </span>
      </section>
      {since !== undefined && since >= 8 ? (
        <Banner tone="info" title="A new test is due">
          Your last test was {since} weeks ago. The plan puts it in the next light week (week 4); log the result here or after the test workout.
        </Banner>
      ) : null}
      <section>
        <h3 className="group__title">Training paces</h3>
        <PaceTable split={training} />
        {shift ? (
          <p className="group__footer">
            {Math.abs(shift)} {Math.abs(shift) === 1 ? 'second' : 'seconds'} {shift < 0 ? 'faster' : 'slower'} than your last test, because of how your rows went since then. A new test starts again from its result.
          </p>
        ) : null}
        <p className="group__footer">Easy rows in zone 2 should feel conversational; trust the feel over the number on bad days.</p>
      </section>
      <Group title="Results">
        {sorted.map((test) => (
          <div key={test.id} className="row">
            <span className="row__main">
              <span className="row__label">{resultText(test)}</span>
              <span className="row__sub" style={{ display: 'block' }}>
                {formatDayLong(test.date)} · 2k split {formatSplit(test.twoKSplitSec)}
                {test.kind === '30min' ? ' (estimate)' : ''}
              </span>
            </span>
            <button type="button" className="icon-btn text-danger" aria-label="Delete result" onClick={() => void remove(test)} disabled={tests.length <= 1}>
              <Icon name="trash" size={18} />
            </button>
          </div>
        ))}
      </Group>
      <button type="button" className="btn btn--tinted" onClick={() => navigate.sheet({ name: 'addTest' })}>
        <Icon name="plus" size={18} />
        Add a result
      </button>
    </Page>
  );
}
