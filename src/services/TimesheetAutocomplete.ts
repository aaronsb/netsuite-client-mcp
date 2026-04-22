import type { Ref } from "../domain/timesheet.js";
import type { NetSuiteClient } from "../infra/http/NetSuiteClient.js";
import type { AutocompleteParser } from "../infra/parsing/AutocompleteParser.js";

const FORM_PATH = "/app/accounting/transactions/time/weeklytimebill.nl";

/** Identity context for autocomplete URLs. Values come from the form's
 *  top-level hidden fields (customform, id, employee). */
export type ResolveContext = {
  cf: string;
  weekId: string;
  employee: string;
};

export type ResolveField = "customer" | "task" | "item";

/** Maps CLI-friendly field names to NetSuite's autocomplete query tokens. */
const Q_FIELD: Record<ResolveField, string> = {
  customer: "customer",
  task: "casetaskevent",
  item: "item",
};

export class TimesheetAutocomplete {
  constructor(
    private readonly client: NetSuiteClient,
    private readonly parser: AutocompleteParser,
  ) {}

  async query(
    ctx: ResolveContext,
    field: ResolveField,
    term: string,
    cascade: { customerId?: string } = {},
  ): Promise<Ref[]> {
    const q = Q_FIELD[field];
    const params = new URLSearchParams({
      cf: ctx.cf,
      id: ctx.weekId,
      e: "T",
      q,
      st: term,
      l: "T",
      t: `timeitem:${q}`,
      si_employee: ctx.employee,
      seg: "F",
      machine: "timeitem",
    });
    if (cascade.customerId !== undefined) {
      params.set("si_customer", cascade.customerId);
    }
    const res = await this.client.get(`${FORM_PATH}?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`autocomplete ${field} returned HTTP ${res.status}`);
    }
    return this.parser.parse(await res.text());
  }

  /** Resolve a user-supplied query to exactly one Ref. NetSuite's server-side
   *  `st=` matches from the start of the display name, so a multi-token query
   *  like "airbnb custom app" returns zero (no display *starts* with that).
   *  We work around it by sending the first token to the server, then
   *  client-side filtering on the remaining tokens as case-insensitive
   *  substrings. Throws with a helpful listing if 0 or >1 candidates remain. */
  async resolveOne(
    ctx: ResolveContext,
    field: ResolveField,
    term: string,
    cascade: { customerId?: string } = {},
  ): Promise<Ref> {
    const candidates = await this.findCandidates(ctx, field, term, cascade);
    if (candidates.length === 0) {
      throw new Error(
        `No ${field} matches "${term}"${cascade.customerId ? ` for customer ${cascade.customerId}` : ""}.`,
      );
    }
    if (candidates.length === 1) return candidates[0]!;
    // Prefer exact (case-insensitive) display match if one stands out.
    const exact = candidates.filter(
      (c) => c.display.toLowerCase() === term.toLowerCase(),
    );
    if (exact.length === 1) return exact[0]!;
    const list = candidates.map((c) => `  ${c.id}  ${c.display}`).join("\n");
    throw new Error(
      `Multiple ${field}s match "${term}" — pass a more specific query:\n${list}`,
    );
  }

  /** Find candidates matching the user's query. Tries the full term first;
   *  if the server returns nothing and the term has multiple whitespace-
   *  separated tokens, retries with just the first token and filters
   *  client-side on the remaining tokens. */
  private async findCandidates(
    ctx: ResolveContext,
    field: ResolveField,
    term: string,
    cascade: { customerId?: string },
  ): Promise<Ref[]> {
    const direct = await this.query(ctx, field, term, cascade);
    if (direct.length > 0) return direct;

    const tokens = term.split(/\s+/).filter((t) => t.length > 0);
    if (tokens.length < 2) return direct;

    const head = tokens[0]!;
    const rest = tokens.slice(1).map((t) => t.toLowerCase());
    const broad = await this.query(ctx, field, head, cascade);
    return broad.filter((c) => {
      const d = c.display.toLowerCase();
      return rest.every((t) => d.includes(t));
    });
  }
}
