import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Trial } from '@/lib/types';
import { parseImport, renewalLabel, sortTrials } from '@/lib/trials';
import { addTrial, exportData, getTrials, importTrials } from '@/lib/storage';
import { handleMessage } from '@/lib/handlers';

const NOW = new Date('2026-12-20T10:00:00+05:30');
const t = (serviceName: string, renewalDate: string, over: Partial<Trial> = {}): Trial => ({
  id: serviceName,
  serviceName,
  renewalDate,
  source: 'manual',
  createdAt: '',
  updatedAt: '',
  reminders: {},
  ...over,
});

beforeEach(() => fakeBrowser.reset());

describe('popup list', () => {
  it('sorts by next renewal, undecided before decided', () => {
    const sorted = sortTrials([
      t('C', '2027-03-01'),
      t('A', '2027-01-01', { decision: { choice: 'keep', at: '' } }),
      t('B', '2026-12-25'),
      t('D', '2027-01-10'),
    ]);
    expect(sorted.map((x) => x.serviceName)).toEqual(['B', 'D', 'C', 'A']);
  });

  it.each([
    ['2026-12-20', 'Today', 'urgent'],
    ['2026-12-21', 'Tomorrow', 'urgent'],
    ['2026-12-23', '3 days left', 'urgent'],
    ['2026-12-26', '6 days left', 'soon'],
    ['2027-01-20', '31 days left', 'later'],
    ['2026-12-19', 'Renewed', 'past'],
  ])('%s → %s (%s)', (date, text, tone) => {
    expect(renewalLabel(date, NOW)).toMatchObject({ text, tone });
  });
});

describe('edit, export, import, delete', () => {
  it('editing the renewal date restarts the prompts; invalid edits are rejected', async () => {
    const { trial } = await addTrial({ serviceName: 'X', renewalDate: '2027-01-01', source: 'manual' });
    await handleMessage({ type: 'trial:update', id: trial.id, patch: {} });
    const { updateTrial } = await import('@/lib/storage');
    await updateTrial(trial.id, { reminders: { first: 'x' }, decision: { choice: 'keep', at: 'y' } });
    const next = (await handleMessage({ type: 'trial:update', id: trial.id, patch: { renewalDate: '2027-02-01' } })) as Trial;
    expect(next.renewalDate).toBe('2027-02-01');
    expect(next.reminders).toEqual({});
    expect(next.decision).toBeUndefined();
    expect(await handleMessage({ type: 'trial:update', id: trial.id, patch: { serviceName: ' ' } })).toMatchObject({
      errors: { serviceName: expect.any(String) },
    });
  });

  it('exports everything and re-imports without duplicates', async () => {
    await addTrial({ serviceName: 'A', renewalDate: '2027-01-01', source: 'manual' });
    await addTrial({ serviceName: 'B', renewalDate: '2027-02-01', source: 'manual' });
    const dump = JSON.parse(JSON.stringify(await exportData()));
    expect(dump).toMatchObject({ app: 'lapse', version: 1, trials: [{ serviceName: 'A' }, { serviceName: 'B' }] });

    await handleMessage({ type: 'data:deleteAll' });
    expect(await getTrials()).toEqual([]);

    expect(await handleMessage({ type: 'trials:import', trials: dump })).toEqual({ added: 2, skipped: 0 });
    expect(await importTrials(parseImport(dump))).toEqual({ added: 0, skipped: 2 });
    expect((await getTrials()).map((x) => x.serviceName)).toEqual(['A', 'B']);
  });

  it('rejects files that are not exports and drops invalid rows', () => {
    expect(() => parseImport({ hello: 1 })).toThrow();
    expect(parseImport([{ serviceName: 'ok', renewalDate: '2027-01-01' }, { serviceName: '', renewalDate: 'x' }])).toHaveLength(1);
  });
});

describe('storage writes are serialised', () => {
  it('concurrent add and update do not lose trials', async () => {
    const { updateTrial } = await import('@/lib/storage');
    const { trial } = await addTrial({ serviceName: 'First', renewalDate: '2027-01-01', source: 'manual' });
    await Promise.all([
      updateTrial(trial.id, { reminders: { first: 'now' } }),
      addTrial({ serviceName: 'Second', renewalDate: '2027-01-02', source: 'manual' }),
      addTrial({ serviceName: 'Third', renewalDate: '2027-01-03', source: 'manual' }),
      updateTrial(trial.id, { mandateRevoked: true }),
    ]);
    const all = await getTrials();
    expect(all.map((x) => x.serviceName)).toEqual(['First', 'Second', 'Third']);
    expect(all[0]).toMatchObject({ reminders: { first: 'now' }, mandateRevoked: true });
  });
});
