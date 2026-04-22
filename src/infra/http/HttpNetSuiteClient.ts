import makeFetchCookie from "fetch-cookie";
import { AuthRequiredError, BotChallengeError } from "../../errors.js";
import type { CookieStore } from "../storage/CookieStore.js";
import type { NetSuiteClient, RequestOptions } from "./NetSuiteClient.js";

export type HttpNetSuiteClientOptions = {
  baseUrl: string;
  cookieStore: CookieStore;
  /** Browser-parity default headers (User-Agent, sec-ch-ua*, accept-language). */
  defaultHeaders: Record<string, string>;
};

export class HttpNetSuiteClient implements NetSuiteClient {
  constructor(private readonly opts: HttpNetSuiteClientOptions) {}

  async get(path: string, opts: RequestOptions = {}): Promise<Response> {
    return this.request("GET", path, undefined, opts);
  }

  async post(
    path: string,
    body: string | URLSearchParams,
    opts: RequestOptions = {},
  ): Promise<Response> {
    return this.request("POST", path, body, {
      ...opts,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...opts.headers,
      },
    });
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body: string | URLSearchParams | undefined,
    opts: RequestOptions,
  ): Promise<Response> {
    const jar = await this.opts.cookieStore.load();
    const cookieFetch = makeFetchCookie(fetch, jar);
    try {
      const url = new URL(path, this.opts.baseUrl).toString();
      const response = await cookieFetch(url, {
        method,
        headers: { ...this.opts.defaultHeaders, ...opts.headers },
        body: body instanceof URLSearchParams ? body.toString() : body,
        redirect: "follow",
        signal: opts.signal,
      });
      detectAuthFailure(response);
      return response;
    } finally {
      await this.opts.cookieStore.save(jar);
    }
  }
}

/** Inspect a response for the signals that mean "you're no longer authenticated"
 *  and translate them into a typed error so the top-level catch can print a
 *  single friendly message. Two cases we detect:
 *  1. The redirect chain landed on `/app/login/...` — the server bounced us
 *     to the login page because the session is gone.
 *  2. HTTP 403 — Akamai's bot-shield challenge. Distinct fix (re-run login to
 *     refresh the bot-token cookie) so it gets its own error class. */
function detectAuthFailure(response: Response): void {
  if (response.status === 403) {
    throw new BotChallengeError();
  }
  try {
    const url = new URL(response.url);
    if (url.pathname.startsWith("/app/login/")) {
      throw new AuthRequiredError("redirected to login page");
    }
  } catch (err) {
    if (err instanceof AuthRequiredError) throw err;
    // URL parse failed — skip detection rather than mask the real error.
  }
}
