/** NetSuite formats dates as `M/D/YYYY`. Convert to ISO `YYYY-MM-DD`. */
export function netSuiteDateToIso(nsDate: string): string {
  const match = nsDate.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) {
    throw new Error(`Unrecognized NetSuite date format: ${nsDate}`);
  }
  const [, m, d, y] = match;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Convert ISO `YYYY-MM-DD` back to NetSuite's `M/D/YYYY`. */
export function isoToNetSuiteDate(iso: string): string {
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error(`Invalid ISO date: ${iso}`);
  const [, y, m, d] = match;
  return `${Number(m)}/${Number(d)}/${y}`;
}
