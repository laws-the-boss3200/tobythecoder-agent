import { betterAuth } from 'better-auth';
import { getVercelOidcToken } from '@vercel/oidc';

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
// Development only. A tunnel or preview proxy reaches the dev server at its own
// address, and that address arrives as the request host, so the page would
// otherwise fail its base-URL check with a 500. Every entry names one address
// and port: no private range is trusted wholesale. Set DEV_ALLOWED_HOSTS to the
// proxy's own address:port (comma-separated) to allow it.
const DEVELOPMENT_ALLOWED_HOSTS = [
  'localhost:3000',
  'localhost:3001',
  '127.0.0.1:3000',
  '127.0.0.1:3001',
  ...(process.env.DEV_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean),
];
// Custom production domains are not part of VERCEL_URL / VERCEL_PROJECT_PRODUCTION_URL,
// so they have to be trusted explicitly.
const PRODUCTION_ALLOWED_HOSTS = [
  'tobythecoder.space',
  'www.tobythecoder.space',
  'tobythecoder.vercel.app',
];

function getAllowedHosts(): string[] {
  if (process.env.NODE_ENV === 'development') {
    return DEVELOPMENT_ALLOWED_HOSTS;
  }
  const deploymentHosts = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ].filter((host): host is string => Boolean(host));
  if (deploymentHosts.length === 0) {
    throw new Error('No trusted deployment hosts are configured');
  }
  return Array.from(new Set([...PRODUCTION_ALLOWED_HOSTS, ...deploymentHosts]));
}

function requireEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === 'development') return `development-${name}`;
  throw new Error(`Missing required environment variable: ${name}`);
}

const clientId = requireEnvironmentVariable('VERCEL_APP_CLIENT_ID');
const authMethod = process.env.VERCEL_APP_AUTH_METHOD ?? 'client_secret_post';
if (authMethod !== 'oidc_token' && authMethod !== 'client_secret_post') {
  throw new Error('Unsupported VERCEL_APP_AUTH_METHOD');
}

// Google sign-in is optional: it switches on once both credentials are set, so a
// deployment never shows a button that cannot complete.
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

export const isGoogleAuthEnabled = Boolean(googleClientId && googleClientSecret);

export const auth = betterAuth({
  baseURL: {
    allowedHosts: getAllowedHosts(),
    protocol: process.env.NODE_ENV === 'development' ? 'auto' : 'https',
  },
  secret: requireEnvironmentVariable('BETTER_AUTH_SECRET'),
  session: {
    expiresIn: SESSION_MAX_AGE_SECONDS,
    disableSessionRefresh: false,
    cookieCache: {
      enabled: true,
      maxAge: SESSION_MAX_AGE_SECONDS,
      refreshCache: true,
      strategy: 'jwe',
    },
  },
  socialProviders: {
    vercel: {
      clientId,
      ...(authMethod === 'client_secret_post'
        ? { clientSecret: requireEnvironmentVariable('VERCEL_APP_CLIENT_SECRET') }
        : {
            tokenEndpointAuth: {
              method: 'custom',
              async customizeRequest({ body }) {
                const assertion = await getVercelOidcToken();
                if (!assertion) throw new Error('Vercel workload OIDC token is unavailable');
                body.set('client_id', clientId);
                body.set('client_assertion', assertion);
                body.set(
                  'client_assertion_type',
                  'urn:vercel:params:oauth:client-assertion-type:oidc-bearer',
                );
              },
            },
          }),
      scope: ['openid', 'email', 'profile'],
    },
    ...(googleClientId && googleClientSecret
      ? { google: { clientId: googleClientId, clientSecret: googleClientSecret } }
      : {}),
  },
});
