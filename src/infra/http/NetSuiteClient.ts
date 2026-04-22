export type RequestOptions = {
  /** Extra headers layered on top of the browser-parity defaults. */
  headers?: Record<string, string>;
  /** Abort signal. */
  signal?: AbortSignal;
};

/**
 * Authenticated HTTP client pointed at a single NetSuite account.
 * Handles cookie persistence and silent session rotation transparently.
 */
export interface NetSuiteClient {
  get(path: string, opts?: RequestOptions): Promise<Response>;
  post(
    path: string,
    body: string | URLSearchParams,
    opts?: RequestOptions,
  ): Promise<Response>;
}
