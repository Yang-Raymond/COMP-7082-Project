import { useEffect, useState } from 'react';
import { fetchRecentChallenges, RecentChallenge } from '../services/recentChallenges';

/** Loads the recent races on your routes whenever the signed-in user changes. A failure just means an empty list. */
export function useRecentChallenges(userId: number | undefined): RecentChallenge[] {
  const [items, setItems] = useState<RecentChallenge[]>([]);

  useEffect(() => {
    if (userId == null) {
      setItems([]);
      return;
    }
    let cancelled = false;
    fetchRecentChallenges()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return items;
}