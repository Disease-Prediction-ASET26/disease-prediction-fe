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
  it('gives each checkbox a human-readable accessible name', async () => {
    render(<SymptomChecklist value={[]} groups={TEST_SYMPTOM_GROUPS} onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Test symptoms' }));
    expect(screen.getByRole('checkbox', { name: 'Cough' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'High fever' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Chest pain' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Headache' })).toBeInTheDocument();
  });

  it('turns a checked item into a mapped SymptomEntry with the default severity', async () => {
    const onEntries = vi.fn();
    render(<ControlledChecklist onEntries={onEntries} />);
    await userEvent.click(screen.getByRole('button', { name: 'Test symptoms' }));

    await userEvent.click(screen.getByRole('checkbox', { name: 'High fever' }));

    expect(onEntries).toHaveBeenLastCalledWith([
      { rawText: 'high_fever', severity: 'MODERATE', durationDays: 0, isMapped: true },
    ]);
  });

  it('removes the entry when the item is unchecked', async () => {
    const onEntries = vi.fn();
    render(<ControlledChecklist onEntries={onEntries} />);
    await userEvent.click(screen.getByRole('button', { name: 'Test symptoms' }));
    const cough = screen.getByRole('checkbox', { name: 'Cough' });

    await userEvent.click(cough);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Headache' }));
    await userEvent.click(cough);

    expect(onEntries).toHaveBeenLastCalledWith([
      { rawText: 'headache', severity: 'MODERATE', durationDays: 0, isMapped: true },
    ]);
  });

  it('prevents selecting more symptoms than the request limit', async () => {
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

    await userEvent.click(screen.getByRole('button', { name: /Many symptoms/ }));

    expect(screen.getByRole('checkbox', { name: 'Symptom 50' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Symptom 0' })).toBeEnabled();
  });

  it('searches across categories and keeps selected symptoms when search or expansion changes', async () => {
    const onEntries = vi.fn();
    const user = userEvent.setup();
    render(<ControlledChecklist onEntries={onEntries} />);

    const search = screen.getByRole('searchbox', { name: 'Search symptoms' });
    await user.type(search, 'FEVER');
    expect(screen.getByRole('checkbox', { name: 'High fever' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Cough' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'High fever' }));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 50 selected');
    expect(screen.getByRole('button', { name: 'Remove High fever' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Test symptoms/ }));
    expect(screen.queryByRole('checkbox', { name: 'High fever' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Test symptoms/ })).toHaveTextContent('1 selected');
    await user.click(screen.getByRole('button', { name: 'Clear symptom search' }));
    expect(search).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /Test symptoms/ }));
    expect(screen.getByRole('checkbox', { name: 'High fever' })).toBeChecked();
    expect(onEntries).toHaveBeenLastCalledWith([
      { rawText: 'high_fever', severity: 'MODERATE', durationDays: 0, isMapped: true },
    ]);
    await user.click(screen.getByRole('button', { name: 'Remove High fever' }));
    expect(onEntries).toHaveBeenLastCalledWith([]);
    expect(search).toHaveFocus();
  });

  it('explains an empty search and allows matching the category name', async () => {
    const user = userEvent.setup();
    render(<ControlledChecklist onEntries={() => {}} />);
    const search = screen.getByRole('searchbox', { name: 'Search symptoms' });
    await user.type(search, 'not a symptom');
    expect(screen.getByText(/No symptoms found/)).toBeVisible();
    await user.clear(search);
    await user.type(search, 'test symptoms');
    expect(screen.getByRole('checkbox', { name: 'Cough' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Headache' })).toBeVisible();
  });

  it('finds common alternative wording without changing the submitted identifier', async () => {
    const user = userEvent.setup();
    const onEntries = vi.fn();
    const groups = [{ title: 'Digestive', options: [{ id: 'diarrhoea', label: 'Diarrhoea' }] }];
    render(<SymptomChecklist value={[]} groups={groups} onChange={onEntries} />);

    await user.type(screen.getByRole('searchbox', { name: 'Search symptoms' }), 'diarrhea');
    await user.click(screen.getByRole('checkbox', { name: 'Diarrhoea' }));
    expect(onEntries).toHaveBeenCalledWith([
      { rawText: 'diarrhoea', severity: 'MODERATE', durationDays: 0, isMapped: true },
    ]);
  });

  it('finds categories by common body-area names', async () => {
    const user = userEvent.setup();
    const groups = [
      { title: 'Respiratory and throat', options: [{ id: 'cough', label: 'Cough' }] },
    ];
    render(<SymptomChecklist value={[]} groups={groups} onChange={() => {}} />);

    await user.type(screen.getByRole('searchbox', { name: 'Search symptoms' }), 'lungs');
    expect(screen.getByRole('checkbox', { name: 'Cough' })).toBeVisible();
  });

  it('shows matches from multiple categories', async () => {
    const user = userEvent.setup();
    const groups = [
      { title: 'Heart and circulation', options: [{ id: 'chest_pain', label: 'Chest pain' }] },
      { title: 'Muscles and joints', options: [{ id: 'joint_pain', label: 'Joint pain' }] },
    ];
    render(<SymptomChecklist value={[]} groups={groups} onChange={() => {}} />);

    await user.type(screen.getByRole('searchbox', { name: 'Search symptoms' }), 'pain');
    expect(screen.getByRole('checkbox', { name: 'Chest pain' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Joint pain' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('2 matches');
  });
});
