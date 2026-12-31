/** The daily check: one tap when all is good, or tap everything that is off. */
import { useState } from 'react';
import { daysBetween } from '@/domain/dates';
import { restText } from '@/domain/plan';
import { checkSummary, checkTips, hasTag, healthOn, readinessFor, SORE_AREAS, TAG_GROUPS, TAGS, withTag } from '@/domain/readiness';
import type { ISODate, SoreArea, SoreLevel } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { useApp } from '@/state/store';

const SORE_LEVELS: readonly { level: SoreLevel; label: string }[] = [
  { level: 1, label: 'A bit' },
  { level: 2, label: 'Very' },
];

const ILL_TITLE = { ill: 'You are ill', stomach: 'Upset stomach', chestPain: 'Stop: see a doctor first' };

export function DailyCheck({ date }: { date: ISODate }) {
  const entry = useApp((state) => readinessFor(state.readiness, date));
  const setReadiness = useApp((state) => state.setReadiness);
  const [open, setOpen] = useState(false);
  const readiness = useApp((state) => state.readiness);
  const sessions = useApp((state) => state.sessions);
  const summary = checkSummary(entry);
  const health = healthOn(readiness, sessions, date);

  const recover = (recovered: 'gone' | 'cleared') => {
    haptic('success');
    // Today's answers stay: they say what is over.
    void setReadiness(date, { recovered, checked: true });
  };
  // Being ill does not end with the day: this stays until the symptoms are gone.
  const healthPanel = health ? (
    <section className="card">
      <p className="text-[16px] font-semibold leading-snug">{health.phase === 'ill' ? ILL_TITLE[health.illness] : health.phase === 'rest' ? 'Recovering' : 'Easy sessions first'}</p>
      <p className="mt-1 text-[15px] leading-snug text-ink-2">
        {health.phase === 'easy' ? `Start with ${health.easySessions === 1 ? 'one easy session' : `${health.easySessions} easy sessions`}. Then the normal plan is back.` : restText(health)}
        {health.phase === 'ill' && health.illness === 'ill' && daysBetween(health.since, date) > 7 ? ' You have been ill for over a week: see your GP first.' : ''}
      </p>
      {health.phase === 'ill' ? (
        <button type="button" className="btn btn--primary mt-3" onClick={() => recover(health.illness === 'chestPain' ? 'cleared' : 'gone')}>
          {health.illness === 'chestPain' ? 'My GP says I can train' : 'Symptoms are gone'}
        </button>
      ) : null}
      {health.phase === 'rest' ? (
        <button type="button" className="link mt-1" onClick={() => recover('cleared')}>
          My GP says I can train already
        </button>
      ) : null}
    </section>
  ) : null;

  if (!open && summary) {
    const tips = checkTips(readiness, date);
    return (
      <>
        <section className="card">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[16px] font-semibold leading-snug">{summary}</p>
            <button type="button" className="link shrink-0" style={{ minHeight: 24 }} onClick={() => setOpen(true)}>
              Change
            </button>
          </div>
          {tips.length ? (
            <ul className="mt-2 flex flex-col gap-1.5 text-[15px] leading-snug text-ink-2">
              {tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          ) : null}
        </section>
        {healthPanel}
      </>
    );
  }

  const allGood = () => {
    haptic('success');
    void setReadiness(date, { poorSleep: false, ill: false, asthma: false, tags: [], sore: {}, note: undefined, asthmaGone: undefined, checked: true });
    setOpen(false);
  };

  if (!open) {
    return (
      <>
        {healthPanel}
        <section className="card">
          <h2 className="card__title">{health?.phase === 'ill' ? 'Anything else today?' : 'How do you feel today?'}</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="btn btn--primary" onClick={allGood}>
              {health?.phase === 'ill' ? 'No' : 'All good'}
            </button>
            <button type="button" className="btn btn--tinted" onClick={() => setOpen(true)}>
              Something’s off
            </button>
          </div>
        </section>
      </>
    );
  }

  const setSore = (area: SoreArea, level: SoreLevel) => {
    haptic('tap');
    const sore = { ...entry?.sore };
    if (sore[area] === level) delete sore[area];
    else sore[area] = level;
    void setReadiness(date, { sore, checked: true });
  };

  return (
    <section className="card flex flex-col gap-4">
      <h2 className="card__title">What is off today?</h2>
      <div className="flex flex-col gap-2">
        <h3 className="text-[15px] font-semibold">Sore muscles</h3>
        {SORE_AREAS.map(({ area, label }) => (
          <div key={area} className="flex items-center gap-2" role="group" aria-label={label}>
            <span className="flex-1 text-[15px]">{label}</span>
            {SORE_LEVELS.map(({ level, label: word }) => (
              <button
                key={level}
                type="button"
                className="chip chip--level"
                aria-pressed={entry?.sore?.[area] === level}
                aria-label={`${label}: ${word.toLowerCase()} sore`}
                onClick={() => setSore(area, level)}
              >
                {word}
              </button>
            ))}
          </div>
        ))}
      </div>
      {TAG_GROUPS.map(({ title, tags }) => (
        <div key={title} className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <div className="chips">
            {tags.map((tag) => {
              const on = hasTag(entry, tag);
              return (
                <button
                  key={tag}
                  type="button"
                  className="chip"
                  aria-pressed={on}
                  onClick={() => {
                    haptic('tap');
                    void setReadiness(date, { ...withTag(entry, tag, !on), checked: true });
                  }}
                >
                  {TAGS[tag].label}
                </button>
              );
            })}
          </div>
          {tags.includes('asthma') && entry?.asthma ? (
            <div className="flex flex-col gap-2" role="group" aria-label="Asthma after your reliever">
              <span className="text-[15px]">Completely gone after your reliever?</span>
              <div className="chips">
                {[true, false].map((gone) => (
                  <button
                    key={String(gone)}
                    type="button"
                    className="chip chip--level"
                    aria-pressed={entry.asthmaGone === gone}
                    onClick={() => {
                      haptic('tap');
                      void setReadiness(date, { asthmaGone: gone, checked: true });
                    }}
                  >
                    {gone ? 'Yes, gone' : 'Not gone'}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ))}
      <input
        className="input"
        aria-label="Something else"
        placeholder="Something else?"
        value={entry?.note ?? ''}
        maxLength={200}
        onChange={(event) => void setReadiness(date, { note: event.target.value || undefined, checked: true })}
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            void setReadiness(date, { checked: true });
            setOpen(false);
          }}
        >
          Done
        </button>
        <button type="button" className="btn btn--tinted" onClick={allGood}>
          All good
        </button>
      </div>
    </section>
  );
}
