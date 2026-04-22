import type { AppContext } from "../compose.js";

export async function status(app: AppContext): Promise<void> {
  const info = await app.sessionService.status();
  const role = info.roles[0];
  console.log(`authenticated:  ${info.authenticated ? "yes" : "NO — re-run login/import cookies"}`);
  if (role) {
    console.log(
      `role:           company=${role.companyId} employee=${role.employeeId} role=${role.roleId}`,
    );
  }
  console.log(`idle timeout:   ${(info.idleSecondsRemaining / 3600).toFixed(2)}h remaining`);
  console.log(`session life:   ${(info.absoluteSecondsRemaining / 3600).toFixed(2)}h remaining`);
  console.log(`csrf:           ${info.csrfToken.slice(0, 16)}… (${info.csrfToken.length} chars)`);
}
