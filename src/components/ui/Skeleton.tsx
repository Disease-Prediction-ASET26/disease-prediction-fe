export type SkeletonVariant = 'rows' | 'detail' | 'stats';

/** A quiet placeholder with one accessible loading announcement. */
export function Skeleton({
  label = 'Loading…',
  variant = 'rows',
}: {
  label?: string;
  variant?: SkeletonVariant;
}) {
  return (
    <div className={`skeleton skeleton-${variant}`} role="status">
      <span className="visually-hidden">{label}</span>
      <div className="skeleton-content" aria-hidden="true">
        {Array.from({ length: variant === 'detail' ? 2 : 3 }, (_, index) => (
          <div className="skeleton-block" key={index}>
            <span className="skeleton-line skeleton-heading" />
            <span className="skeleton-line skeleton-copy" />
            {variant === 'detail' && <span className="skeleton-line skeleton-short" />}
          </div>
        ))}
      </div>
    </div>
  );
}
