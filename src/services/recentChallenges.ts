import { authedApi } from '../auth/auth';

/** Someone raced one of your routes. */
export interface RecentChallenge {
  runId: number;
  /** The server's id for the route (use it to open its leaderboard or race it). */
  routeId: string;
  routeName: string;
  activity: 'run' | 'bike';
  distanceMeters: number;
  /** Where the route starts, to show how far away it is. */
  startLat: number;
  startLng: number;
  username: string;
  /** Their time on the route: the time to beat. */
  durationMs: number;
  /** When they ran it, in milliseconds. */
  startedAt: number;
  /** Your own best time on that route, or null if unknown. */
  myBestMs: number | null;
}

/** The most recent races other people ran on your routes, newest first. */
export async function fetchRecentChallenges(): Promise<RecentChallenge[]> {
  const { challenges } = await authedApi<{ challenges: RecentChallenge[] }>('/routes/challenges');
  return challenges;
}