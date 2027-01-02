import type { LoadState } from '../../../application/useLoad';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { SkeletonVariant } from '../../../components/ui/Skeleton';

/** Shared pieces of the admin console pages (MDD Iteration 12c). */

/** The loading line and the error box with a retry, for any `useLoad` state. */
export function LoadMessages<T>({
  state,
  reload,
  loadingText,
  variant,
}: {
  state: LoadState<T>;
  reload: () => void;
  loadingText: string;
  variant?: SkeletonVariant;
}) {
  if (state.status === 'loading') {
    return <Skeleton label={loadingText} variant={variant} />;
  }
  if (state.status === 'error') {
    return (
      <div className="message message-error" role="alert">
        <p>{state.message}</p>
        <button type="button" className="button secondary" onClick={reload}>
          Try again
        </button>
      </div>
    );
  }
  return null;
}

/** Previous and next page, with "Page 2 of 5". Hidden when everything fits on one page. */
export function Pager({
  page,
  size,
  total,
  label,
  onPage,
}: {
  page: number;
  size: number;
  total: number;
  label: string;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={label}>
      <button
        type="button"
        className="button secondary"
        disabled={page <= 0}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <span>
        Page {page + 1} of {pages}
      </span>
      <button
        type="button"
        className="button secondary"
        disabled={page + 1 >= pages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
