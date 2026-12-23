import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';

const FIREBASE_KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Requires a valid Firebase ID token in the Authorization header and stores the user's ID in res.locals.uid. */
export function requireUser(
  projectId: string | undefined,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(FIREBASE_KEYS_URL)),
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!projectId) {
      console.error('VITE_FIREBASE_PROJECT_ID is not set, so sign-in cannot be verified.');
      return res.status(503).json({ error: 'AI Auto-fill is not configured on the server.' });
    }

    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) {
      return res.status(401).json({ error: 'Please sign in to use AI Auto-fill.' });
    }

    try {
      const { payload } = await jwtVerify(token, keys, {
        algorithms: ['RS256'],
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      if (!payload.sub) {
        return res.status(401).json({ error: 'Please sign in to use AI Auto-fill.' });
      }
      res.locals.uid = payload.sub;
    } catch (err) {
      // Failing to download Google's keys is a server problem, not a bad token.
      const keysUnavailable = !(err instanceof errors.JOSEError) || err instanceof errors.JWKSTimeout || err.code === 'ERR_JOSE_GENERIC';
      if (keysUnavailable) {
        console.error('Could not load the Firebase signing keys:', err);
        return res.status(503).json({ error: 'Could not verify your sign-in right now. Please try again shortly.' });
      }
      return res.status(401).json({ error: 'Your sign-in has expired. Please sign in again.' });
    }
    next();
  };
}

/**
 * Limits requests per user per hour and across all users per day. Must run after requireUser.
 * Counts are kept in memory, so they reset whenever the server instance restarts.
 */
export function limitUsage({ perUserPerHour, totalPerDay }: { perUserPerHour: number; totalPerDay: number }) {
  let hourStart = 0;
  let dayStart = 0;
  let dayCount = 0;
  const userCounts = new Map<string, number>();

  return (_req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (now - hourStart >= HOUR_MS) {
      hourStart = now;
      userCounts.clear();
    }
    if (now - dayStart >= DAY_MS) {
      dayStart = now;
      dayCount = 0;
    }

    const uid: string = res.locals.uid;
    const userCount = userCounts.get(uid) ?? 0;
    if (userCount >= perUserPerHour) {
      res.set('Retry-After', String(Math.ceil((hourStart + HOUR_MS - now) / 1000)));
      return res.status(429).json({ error: 'You have reached the hourly AI Auto-fill limit. Please try again later.' });
    }
    if (dayCount >= totalPerDay) {
      res.set('Retry-After', String(Math.ceil((dayStart + DAY_MS - now) / 1000)));
      return res.status(429).json({ error: 'AI Auto-fill has reached its daily limit. Please try again tomorrow.' });
    }

    userCounts.set(uid, userCount + 1);
    dayCount += 1;
    next();
  };
}
