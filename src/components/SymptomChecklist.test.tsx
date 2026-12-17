import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { SymptomEntry } from '../domain/assessment';
import type { SymptomGroup } from '../domain/symptoms';
import { MAX_SELECTED_SYMPTOMS, SymptomChecklist } from './SymptomChecklist';

const TEST_SYMPTOM_GROUPS: readonly SymptomGroup[] = [
  {
    title: 'Test symptoms',
    options: [
      { id: 'cough', label: 'Cough' },
      { id: 'high_fever', label: 'High fever' },
      { id: 'chest_pain', label: 'Chest pain' },
      { id: 'headache', label: 'Headache' },
    ],
  },
];

function ControlledChecklist({ onEntries }: { onEntries: (entries: SymptomEntry[]) => void }) {
  const [entries, setEntries] = useState<SymptomEntry[]>([]);
  return (
    <SymptomChecklist
      value={entries}
      groups={TEST_SYMPTOM_GROUPS}
      onChange={(next) => {
        setEntries(next);
        onEntries(next);
      }}
    />
  );
}

describe('SymptomChecklist', () => {
  it('gives each checkbox a human-readable accessible name', () => {
    render(<SymptomChecklist value={[]} groups={TEST_SYMPTOM_GROUPS} onChange={() => {}} />);
    expect(screen.getByRole('checkbox', { name: 'Cough' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'High fever' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Chest pain' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Headache' })).toBeInTheDocument();
  });

  it('turns a checked item into a mapped SymptomEntry with the default severity', async () => {
    const onEntries = vi.fn();
    render(<ControlledChecklist onEntries={onEntries} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'High fever' }));

    expect(onEntries).toHaveBeenLastCalledWith([
      { rawText: 'high_fever', severity: 'MODERATE', durationDays: 0, isMapped: true },
    ]);
  });

  it('removes the entry when the item is unchecked', async () => {
    const onEntries = vi.fn();
    render(<ControlledChecklist onEntries={onEntries} />);
    const cough = screen.getByRole('checkbox', { name: 'Cough' });

    await userEvent.click(cough);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Headache' }));
    await userEvent.click(cough);

    expect(onEntries).toHaveBeenLastCalledWith([
      { rawText: 'headache', severity: 'MODERATE', durationDays: 0, isMapped: true },
    ]);
  });

  it('prevents selecting more symptoms than the request limit', () => {
    const options = Array.from({ length: MAX_SELECTED_SYMPTOMS + 1 }, (_, index) => ({
      id: `symptom_${index}`,
      label: `Symptom ${index}`,
    }));
    const selected = options.slice(0, MAX_SELECTED_SYMPTOMS).map((option) => ({
      rawText: option.id,
      severity: 'MODERATE' as const,
      durationDays: 0,
      isMapped: true,
    }));

    render(
      <SymptomChecklist
        value={selected}
        groups={[{ title: 'Many symptoms', options }]}
        onChange={() => {}}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Symptom 50' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Symptom 0' })).toBeEnabled();
  });
});
