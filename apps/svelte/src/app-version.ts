const appVersionPattern = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Resolves the build version at build time (see `vite.config.ts`):
 * the short sha of `GITHUB_SHA` in CI, else the local git short sha, else 'dev'.
 */
export function resolveAppVersion(githubSha: string | undefined, gitShortSha: () => string | undefined): string {
  const candidates = [githubSha?.trim().slice(0, 7), safely(gitShortSha)?.trim()];
  return candidates.find(v => v && appVersionPattern.test(v)) ?? 'dev';
}

function safely(fn: () => string | undefined): string | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}
