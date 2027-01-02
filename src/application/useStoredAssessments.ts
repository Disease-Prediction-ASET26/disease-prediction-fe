import { useCallback } from 'react';
import { useAssessmentApiClient } from '../api/AssessmentApiContext';
import type { AssessmentDetail, AssessmentSummary } from '../domain/history';
import { useLoad } from './useLoad';

export type { LoadState } from './useLoad';

/** The signed-in patient's stored assessments, newest first (`GET /api/assessments`). */
export function useAssessmentList() {
  const client = useAssessmentApiClient();
  const load = useCallback(() => client.listAssessments(), [client]);
  return useLoad<AssessmentSummary[]>(load, 'list', 'assessment:list');
}

/** One stored assessment (`GET /api/assessments/{id}`). */
export function useAssessmentDetail(assessmentId: string) {
  const client = useAssessmentApiClient();
  const load = useCallback(() => client.getAssessment(assessmentId), [assessmentId, client]);
  return useLoad<AssessmentDetail>(load, assessmentId);
}
