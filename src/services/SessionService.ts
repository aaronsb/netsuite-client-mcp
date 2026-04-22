import type { SessionInfo } from "../domain/session.js";
import type { NetSuiteClient } from "../infra/http/NetSuiteClient.js";

type SessionStatusResponse = {
  at: number;
  it: number;
  rs: { c: string; e: number; r: number; a: boolean }[];
  un: boolean;
  ct: string;
};

export class SessionService {
  constructor(private readonly client: NetSuiteClient) {}

  /** Cheap "are we logged in?" check. Any failure mode (HTTP error, network,
   *  un=true from NetSuite) reports false — the caller just needs to know
   *  whether to short-circuit or kick off the login flow. */
  async isAuthenticated(): Promise<boolean> {
    try {
      const info = await this.status();
      return info.authenticated;
    } catch {
      return false;
    }
  }

  async status(): Promise<SessionInfo> {
    const res = await this.client.get(`/session-status.json?_=${Date.now()}`, {
      headers: {
        Accept: "text/plain, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        "X-Supress-Cookie-JSESSIONID": "true",
      },
    });
    if (!res.ok) {
      throw new Error(`session-status.json returned HTTP ${res.status}`);
    }
    const body = (await res.json()) as SessionStatusResponse;
    // Unauthenticated responses come back as un=false but with rs=[] and ct="".
    // A genuine session always has at least one role and a non-empty CSRF token.
    const authenticated = !body.un && body.rs.length > 0 && body.ct.length > 0;
    return {
      authenticated,
      idleSecondsRemaining: body.it,
      absoluteSecondsRemaining: body.at,
      roles: body.rs.map((r) => ({
        companyId: r.c,
        employeeId: String(r.e),
        roleId: String(r.r),
        active: r.a,
      })),
      csrfToken: body.ct,
    };
  }
}
