import makeFetchCookie from "fetch-cookie";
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
      return response;
    } finally {
      await this.opts.cookieStore.save(jar);
    }
  }
}
