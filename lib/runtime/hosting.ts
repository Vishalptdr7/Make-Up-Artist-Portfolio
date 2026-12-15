type Environment = Record<string, string | undefined>;

// SITE_ID and URL are provided by Netlify, never by an HTTP request.
export function onNetlify(env: Environment = process.env) {
  return Boolean(env.SITE_ID && env.URL && env.NETLIFY_DEV !== "true");
}

export function studioOrigins(env: Environment = process.env) {
  if (!onNetlify(env)) return { app: env.APP_URL, auth: env.BETTER_AUTH_URL };
  const configured = (value?: string) => {
    if (!value || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i.test(value))
      return undefined;
    return value;
  };
  const app = configured(env.APP_URL) || env.URL;
  return { app, auth: configured(env.BETTER_AUTH_URL) || app };
}

export function clientIpHeader(env: Environment = process.env) {
  return env.TRUSTED_IP_HEADER || (onNetlify(env) ? "x-nf-client-connection-ip" : undefined);
}
