import type { PredictionResult, Urgency } from '../domain/assessment';
import { URGENCIES } from '../domain/assessment';
import type { ReportStatus } from '../domain/history';
import { REPORT_STATUSES } from '../domain/history';
import { ApiProblemError, NetworkError } from './errors';
import { toProblemError } from './problem';

export interface DoctorReportSummary {
  id: string;
  status: ReportStatus;
  createdAt: string;
  sentAt?: string | null;
  topDisease?: string | null;
  specialty?: string | null;
  highestUrgency?: Urgency | null;
}

export interface DoctorReportDetail {
  id: string;
  status: ReportStatus;
  createdAt: string;
  sentAt?: string | null;
  reviewedAt?: string | null;
  confirmedSymptoms?: string[] | null;
  deniedSymptoms?: string[] | null;
  result?: PredictionResult | null;
  clinicalNotes?: string | null;
}

export interface DoctorApiClient {
  listReports(): Promise<DoctorReportSummary[]>;
  openReport(id: string): Promise<DoctorReportDetail>;
  reviewReport(id: string, clinicalNotes: string): Promise<DoctorReportDetail>;
}

const REPORTS = '/api/doctor/reports';
const optionalText = (value: unknown) => value == null || typeof value === 'string';
const optionalSymptoms = (value: unknown) =>
  value == null || (Array.isArray(value) && value.every((item) => typeof item === 'string'));

function isReport(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.createdAt === 'string' &&
    optionalText(row.sentAt) &&
    REPORT_STATUSES.some((status) => status === row.status)
  );
}

function isReportList(value: unknown): value is DoctorReportSummary[] {
  return (
    Array.isArray(value) &&
    value.every(
      (row: unknown) =>
        isReport(row) &&
        optionalText(row.topDisease) &&
        optionalText(row.specialty) &&
        (row.highestUrgency == null || URGENCIES.some((urgency) => urgency === row.highestUrgency)),
    )
  );
}

function isDetail(value: unknown): value is DoctorReportDetail {
  if (!isReport(value)) return false;
  const result = value.result as Partial<PredictionResult> | null | undefined;
  return (
    optionalText(value.reviewedAt) &&
    optionalText(value.clinicalNotes) &&
    optionalSymptoms(value.confirmedSymptoms) &&
    optionalSymptoms(value.deniedSymptoms) &&
    (result == null ||
      (typeof result === 'object' &&
        typeof result.disclaimer === 'string' &&
        Array.isArray(result.predictions)))
  );
}

export class HttpDoctorApiClient implements DoctorApiClient {
  constructor(
    private readonly fetchFn: typeof fetch,
    private readonly baseUrl: string,
  ) {}

  listReports(): Promise<DoctorReportSummary[]> {
    return this.request(REPORTS, isReportList);
  }

  openReport(id: string): Promise<DoctorReportDetail> {
    return this.request(`${REPORTS}/${encodeURIComponent(id)}`, isDetail);
  }

  reviewReport(id: string, clinicalNotes: string): Promise<DoctorReportDetail> {
    return this.request(`${REPORTS}/${encodeURIComponent(id)}/review`, isDetail, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clinicalNotes }),
    });
  }

  private async request<T>(
    path: string,
    isBody: (body: unknown) => body is T,
    init?: RequestInit,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, { cache: 'no-store', ...init });
    } catch {
      throw new NetworkError('We could not reach the server. Please try again.');
    }
    if (response.status === 404) {
      throw new ApiProblemError('report-not-found', 404, 'This report is no longer available.');
    }
    if (response.status >= 400 && response.status < 500) throw await toProblemError(response);
    if (!response.ok) {
      throw new NetworkError('The server is unavailable right now. Please try again.');
    }
    const body: unknown = await response.json().catch(() => null);
    if (!isBody(body)) throw new NetworkError('The server sent an unexpected response.');
    return body;
  }
}
