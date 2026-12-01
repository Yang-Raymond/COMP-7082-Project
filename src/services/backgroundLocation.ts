import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

// The phone finds our task by this name. Any unique string works.
export const BACKGROUND_LOCATION_TASK = "ghostracer-background-location";

type LocationsListener = (locations: Location.LocationObject[]) => void;

// Whoever is tracking right now (a recording or a race).
let listener: LocationsListener | null = null;

export function setBackgroundListener(next: LocationsListener | null): void {
  listener = next;
}
function stopBackgroundUpdates(): Promise<void> {
  return Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => {});
}

// Defined at the top level so it already exists when the phone sends the first locations
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  BACKGROUND_LOCATION_TASK,
  async ({ data, error }) => {
    if (!listener) {
      await stopBackgroundUpdates(); // no one is listening, so stop the background service
      return;
    }
    if (error) {
      console.warn("Background location error:", error.message);
      return;
    }
    listener(data.locations);
  }

 
);
export async function stopOrphanedBackgroundUpdates(): Promise<void> {
  if (Platform.OS === "web") return;
  const started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(
    () => false
  );
  // Re-checked after the await: a recording may have started while we were asking
  if (started && !listener) await stopBackgroundUpdates();
}
