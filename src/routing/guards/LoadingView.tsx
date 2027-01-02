import { Skeleton } from '../../components/ui/Skeleton';

/** Shown while the session or the profile is being checked. */
export function LoadingView({ label = 'Loading…' }: { label?: string }) {
  return (
    <main>
      <Skeleton label={label} variant="detail" />
    </main>
  );
}
