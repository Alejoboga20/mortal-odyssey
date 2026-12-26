import {
  livenessResponseSchema,
  type ReadinessResponse,
  readinessResponseSchema,
} from '@mortal-odyssey/contracts';

const API_URL = import.meta.env.VITE_API_URL ?? '/api';

/** Rejects when the backend is unreachable or answers something unexpected. */
export async function fetchLiveness(signal: AbortSignal): Promise<void> {
  const response = await fetch(`${API_URL}/health`, { signal });
  livenessResponseSchema.parse(await response.json());
}

/** Resolves for both ready (200) and not-ready (503) backends. */
export async function fetchReadiness(signal: AbortSignal): Promise<ReadinessResponse> {
  const response = await fetch(`${API_URL}/health/ready`, { signal });
  return readinessResponseSchema.parse(await response.json());
}
