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
    return {
      authenticated: !body.un,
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
