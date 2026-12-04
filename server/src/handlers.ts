// Small helpers shared by the routers.
import type { Request, RequestHandler, Response } from "express";

/** Usernames: 3-20 characters, letters, numbers, _ or . The app's sign-up screen and Avatar repeat this rule. */
export const USERNAME_RE = /^[A-Za-z0-9_.]{3,20}$/;

/** The signed-in user's id, set by requireUser. */
export const uid = (req: Request) => (req.res as Response).locals.userId as number;

/** Wraps an async handler so a thrown error is logged and answered as a JSON 500 instead of hanging the request. */
export const h =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      console.error(`${req.method} ${req.originalUrl} failed:`, e);
      res.status(500).json({ error: "Server error." });
    }
  };
