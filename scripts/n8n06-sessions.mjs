export function fixtureSessions(refresh, now = Date.now) {
  const fixtures = new Map();

  function trackSession(initial) {
    let session = initial, renewAt = now() + initial.expiresIn * 1000 - 30000;
    let renewing;
    fixtures.set(initial.accessToken, async () => {
      if (now() < renewAt) return session.accessToken;
      renewing ??= (async () => {
        session = await refresh(session.refreshToken);
        renewAt = now() + session.expiresIn * 1000 - 30000;
        return session.accessToken;
      })().finally(() => { renewing = undefined; });
      return renewing;
    });
    return initial;
  }

  return { trackSession, resolveToken: token => fixtures.get(token)?.() ?? token };
}
