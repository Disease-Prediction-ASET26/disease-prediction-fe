import { useNavigate } from 'react-router-dom';
import { useInvalidateResources } from '../../application/resourceCache';
import type { AssessmentResponse } from '../../domain/assessment';
import { urgencyOf } from '../../domain/assessment';
import { AssessmentPage } from '../../pages/AssessmentPage';
import type { AssessmentLocationState } from '../paths';
import { PATHS } from '../paths';

/**
 * `/assessment` — renders the Iteration 3 page unchanged and turns a successful submission into
 * navigation: urgency EMERGENCY → `/assessment/emergency`, otherwise → `/assessment/result`. Validation
 * and network errors stay on this route (the page shows them).
 */
export function AssessmentRoute() {
  const navigate = useNavigate();
  const invalidate = useInvalidateResources();

  const handleComplete = (response: AssessmentResponse) => {
    invalidate();
    const state: AssessmentLocationState = { assessment: response };
    navigate(urgencyOf(response) === 'EMERGENCY' ? PATHS.emergency : PATHS.result, { state });
  };

  return <AssessmentPage onAssessmentComplete={handleComplete} />;
}
