import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AppointmentClient } from '../../api/appointments';
import { ResourceCache, ResourceCacheContext } from '../../application/resourceCache';
import { AvailabilitySearch } from './AvailabilitySearch';

it('does not retain previous results across cache scopes', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T06:00:00Z') });
  try {
    let wait = false;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const client = {
      list: async () => {
        if (wait) await pending;
        return {
          entries: [
            {
              slotId: 'one',
              startsAt: '2027-02-06T07:00:00Z',
              doctorName: 'Dr Sample',
              specialty: 'Neurology',
              address: 'Sample clinic',
            },
          ],
          withdrawn: [],
        };
      },
    } as unknown as AppointmentClient;
    const view = (cache: ResourceCache) => (
      <ResourceCacheContext.Provider value={cache}>
        <MemoryRouter>
          <AvailabilitySearch client={client} consent initialSpecialty="" onBooked={() => {}} />
        </MemoryRouter>
      </ResourceCacheContext.Provider>
    );

    const rendered = render(view(new ResourceCache()));
    expect(await screen.findByText('Dr Sample')).toBeVisible();
    wait = true;
    rendered.rerender(view(new ResourceCache()));
    expect(screen.queryByText('Dr Sample')).not.toBeInTheDocument();
    expect(
      screen.getByText('Loading February 2027…', { selector: '.results-summary' }),
    ).toBeVisible();

    await act(async () => release());
    expect(await screen.findByText('Dr Sample')).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});
