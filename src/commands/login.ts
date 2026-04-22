import type { AppContext } from "../compose.js";

export async function login(app: AppContext, opts: { force?: boolean } = {}): Promise<void> {
  if (!opts.force && (await app.sessionService.isAuthenticated())) {
    console.log("Already logged in — saved cookies still work. Use --force to log in again anyway.");
    return;
  }
  await app.loginFlow.run(app);
}
