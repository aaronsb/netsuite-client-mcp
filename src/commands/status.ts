import type { AppContext } from "../compose.js";
import { color } from "../render/color.js";

export async function status(app: AppContext): Promise<void> {
  const info = await app.sessionService.status();
  const role = info.roles[0];
  const authLine = info.authenticated
    ? color.ok("yes")
    : color.err("NO — re-run `ns login` or `ns cookies import`");
  console.log(`${color.label("authenticated:")}  ${authLine}`);
  if (role) {
    console.log(
      `${color.label("role:")}           company=${role.companyId} employee=${role.employeeId} role=${role.roleId}`,
    );
  }
  const idleHours = info.idleSecondsRemaining / 3600;
  const idleColored = idleHours < 0.5 ? color.warn(`${idleHours.toFixed(2)}h`) : `${idleHours.toFixed(2)}h`;
  console.log(`${color.label("idle timeout:")}   ${idleColored} remaining`);
  console.log(
    `${color.label("session life:")}   ${(info.absoluteSecondsRemaining / 3600).toFixed(2)}h remaining`,
  );
  if (info.csrfToken) {
    console.log(
      `${color.label("csrf:")}           ${color.dim(info.csrfToken.slice(0, 16) + "…")} (${info.csrfToken.length} chars)`,
    );
  }
}
