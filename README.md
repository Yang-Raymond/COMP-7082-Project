# Ghost Racer

Ghost Racer is a GPS-based mobile app for recording runs and bike rides, saving routes, and racing against previous performances. Users can explore public and friends' routes, send challenges, and compare results on leaderboards. Route drafts are stored on the device and accounts and shared features use the Ghost Racer API.

## What the app does

- Records runs and bike rides with GPS, distance, duration, and elevation stats
- Saves routes on the device and lets users choose whether to share them
- Explores public routes and routes shared by friends
- Sends route challenges to friends and compares race results on leaderboards
- Manages profiles, friends, preferences, and push notifications
- Uses account sign-in for shared routes, challenges, and social features

## Scope changes

The original vision covered a broad mobile route-racing app with ghost races, territory battles, group races, smartwatch support, and other game features. For the MVP, we focused on delivering one complete experience: record and upload a route, challenge a friend, race their ghost, and compare results. Territory battles and group races were deferred to keep the app focused on that core experience, and smartwatch support was set aside so development could concentrate on the mobile app.

The final release adds leaderboards, notifications, and preset challenge expiry options to support the core racing flow. Leaderboards let users compare results on uploaded routes, notifications keep them informed about friend requests and challenges, and expiry options let challenge senders set a time limit. The central idea and technology stack stayed the same but the final release is a more focused version of it.

## Known issues and limitations

- The first request after the Render API has been idle may fail while the service starts up. This startup can take about 30 seconds. Wait a minute or two and then retry. once the server is awake requests should work without that delay.

- GPS accuracy can be poor indoors, which may make route tracking erratic. Record and race outdoors for the best GPS signal.

- Only routes uploaded to the server have leaderboards. A route kept locally can still be raced against its saved time, but it will not have a leaderboard.

## Tech stack

- Expo SDK 58
- React Native + TypeScript
- Expo Router
- Mapbox maps and Expo Location GPS tracking
- Express and Node.js API server
- PostgreSQL with PostGIS for shared routes and challenge data
- AsyncStorage for local route and settings persistence
- Email/password and Google sign-in through the Ghost Racer API

## Getting started

### Android

1. Open the [latest Ghost Racer release on GitHub](https://github.com/Yang-Raymond/COMP-7082-Project/releases/latest) and download the APK.
2. Open the downloaded APK on your Android device. If prompted, allow your browser or file manager to install apps from that source.
3. Install and open Ghost Racer. Allow location access when prompted. Sign in to use friends, shared routes, and challenges.


### iOS

To build and install the app directly on an iPhone, use a Mac with Xcode installed:

1. Clone the repository and open a terminal in `COMP-7082-Project`.
2. Install dependencies with `npm ci`.
3. Create a local `.env` file with the API URL, Mapbox token, and Google sign-in client IDs provided by the project team (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`). Do not commit these values.
4. Generate the iOS project and open it in Xcode:

   ```bash
   npx expo prebuild -p ios
   xed ios
   ```

5. Connect and unlock your iPhone, tap **Trust** if prompted, and select it as the run destination in Xcode.
6. In Xcode, open **Signing & Capabilities**, select an Apple developer team, then press **Run**. The first install may also require enabling Developer Mode on the iPhone.


## Tests

- GitHub Actions runs tests on every push and pull request using its own temporary test database.
- Requirements: Node.js 24, npm, and Docker Desktop.
- To run locally, open Docker Desktop and run these commands from the repository root:

```bash
npm ci
npm ci --prefix server
docker compose up -d --build --wait db
docker compose exec -T db createdb -U ghostracer ghostracer_test # once per local database
```

Set this line in the existing `server/.env` file. Tests use it for their local test database you can leave `DATABASE_URL` unchanged for normal app/server use:

```env
TEST_DATABASE_URL=postgres://ghostracer:ghostracer@127.0.0.1:5433/ghostracer_test
```

Run the tests with:

```bash
npm test
```

## Current project structure

```text
src/
  app/
    _layout.tsx
    index.tsx
  auth/         Account and session flows
  components/   App shell and reusable UI
  constants/    Shared app constants
  hooks/        GPS, route, race, and account state
  screens/      Home, record, race, challenges, friends, and profile screens
  services/     API, GPS, route, notification, and storage logic
  types/        Shared TypeScript types
server/
  src/          Express API and route handlers
db/             PostgreSQL/PostGIS schema and database container setup
tests/
  unit/         Unit tests
  integration/  API integration tests
```

## File-by-file descriptions

### Top-level project files

- `package.json` — Defines app dependencies and scripts, including `start`, `android`, `ios`, `lint`, and `test`.
- `app.json` — Expo configuration, including app identifiers, permissions, plugins, and the EAS project ID.
- `eas.json` — EAS development, preview, and production build profiles.
- `babel.config.js` — Babel setup used by Expo and the project path aliases.
- `tsconfig.json` — TypeScript compiler configuration and project path rules.
- `README.md` — Project overview and developer documentation.
- `scripts/reset-project.js` — Helper script for resetting scaffolded project files to a clean starting state.
- `.github/workflows/tests.yml` — GitHub Actions test workflow and Render deploy-hook trigger for `Sprint3Dev` pushes.
- `docker-compose.yml` — Local database container used for development and tests.

### `src/app` files

- `src/app/_layout.tsx` — Root layout stops any orphaned background location updates and mounts the app shell.
- `src/app/index.tsx` — Expo Router entry route for the app.

### `src/auth` files

- `src/auth/auth.ts` — Account API helpers for email/password registration and sign-in, Google sign-in, password resets, and authenticated requests.
- `src/auth/google.ts` — Configures Google sign-in and obtains the Google ID token sent to the API.
- `src/auth/AuthContext.tsx` — Provides the current session and sign-in gate across the app.
- `src/auth/tokenStorage.ts` — Persists the API session token on the device.
- `src/auth/AuthScreen.tsx` — Email/password and Google sign-in and registration UI.
- `src/auth/ForgotPasswordScreen.tsx` — Requests and completes password resets.
- `src/auth/GoogleUsernameScreen.tsx` — Collects a username for a new Google-authenticated account.
- `src/auth/SignInPrompt.tsx` — Prompts users to sign in before using protected social features.

### `src/components` files

- `src/components/AppShell.tsx` — Coordinates app tabs, authentication, location permissions, route recording, races, challenges, and notifications.
- `src/components/GhostMap.tsx` — Native Mapbox map for the route, current position, and ghost marker.
- `src/components/GhostMap.web.tsx` — Web-specific map component.
- `src/components/TabBar.tsx` — Navigation for Home, Record, Challenges, Friends, and You.
- `src/components/ChallengeCard.tsx` — Displays a challenge or route card.
- `src/components/ProfileHeader.tsx` — Displays profile details and profile actions.

### `src/constants` files

- `src/constants/ghostTheme.ts` — Shared colors and theme styling.
- `src/constants/demoRoute.ts` — Sample route data used by the app.

### `src/hooks` files

- `src/hooks/useRouteRecorder.ts` — Records GPS points, timing, distance, and elevation, then produces a route draft.
- `src/hooks/useCurrentPosition.tsx` — Provides current location and location permission state.
- `src/hooks/useGpsTracking.ts` — Starts and manages GPS tracking for recording and racing.
- `src/hooks/useChallenges.ts` — Loads the User's challenge lists and counts.
- `src/hooks/useSharedRoutes.ts` — Loads routes shared by other users.
- `src/hooks/usePushNotifications.ts` — Registers the device and handles incoming push notifications.

### `src/screens` files

- `src/screens/HomeScreen.tsx` — Home and route-discovery screen with route filters, shared routes, and race entry points.
- `src/screens/RecordScreen.tsx` — Records a run or bike ride and reviews the resulting route draft.
- `src/screens/RaceScreen.tsx` — Runs a live race against a saved or shared route.
- `src/screens/ChallengesScreen.tsx` — Shows challenges to race, sent challenges, and completed challenges.
- `src/screens/FriendsScreen.tsx` — Friend list, requests, suggestions, and friends' routes.
- `src/screens/YouScreen.tsx` — Profile, route history, settings, and account actions.
- `src/screens/LeaderboardScreen.tsx` — Displays results for a shared route.
- `src/screens/SettingsScreen.tsx` — Account preferences, units, and notification settings.

### `src/services` files

- `src/services/gpsTracker.ts` — Requests location access and normalizes GPS readings for recording and racing.
- `src/services/distance.ts` and `src/services/elevation.ts` — Calculate route distance and elevation gain from GPS points.
- `src/services/ghostCompare.ts` — Compares race progress with a saved route to calculate the ahead/behind result.
- `src/services/storage.ts` — Stores device-local routes and data using AsyncStorage.
- `src/services/routeSync.ts` and `src/services/serverRoutes.ts` — Upload and retrieve routes through the API.
- `src/services/friends.ts`, `src/services/challenges.ts`, and `src/services/leaderboard.ts` — API operations for friends, challenges, and race results.
- `src/services/notifications.ts` — Registers for and handles push notifications and local reminders.
- `src/services/settings.ts` — Loads and saves app and notification preferences.
- `src/services/gpxExport.ts` — Converts a saved route to GPX for export.

### `src/types` files

- `src/types/gps.ts` — GPS fix and tracking types.
- `src/types/route.ts` — Route, route-point, and saved-activity types.
- `src/types/challenge.ts` — Shared route challenge types.
- `src/types/map.ts` — Map-related types.

### `server` and `db`

- `server/src/index.ts` — Starts the Express API and mounts account, route, friend, challenge, and live activity endpoints.
- `server/src/routes.ts` — Route storage, sharing, and leaderboard API endpoints.
- `server/src/friends.ts` and `server/src/challenges.ts` — Friend and challenge API endpoints.
- `db/schema.sql` — PostgreSQL/PostGIS schema for accounts, routes, runs, friendships, challenges, and notifications.

## App flow

- `src/app/_layout.tsx` mounts the app shell and cleans up location updates left by a previous session.
- `src/auth` handles email/password and Google sign-in through the Ghost Racer API.
- `src/screens/HomeScreen.tsx` displays routes to explore and race.
- `src/screens/RecordScreen.tsx` records a GPS activity and prepares its route for saving.
- `src/screens/ChallengesScreen.tsx` and `src/screens/FriendsScreen.tsx` manage shared challenges and social connections.
- `src/screens/RaceScreen.tsx` compares the live activity with the selected route.
- `src/services/storage.ts` saves local routes, `src/services/routeSync.ts` uploads routes selected for sharing.
- `src/services/ghostCompare.ts` calculates the ahead/behind comparison during a race.

## Main modules

### Auth and session management

The authentication layer lives in `src/auth`. Email/password and Google sign-in are handled by the Ghost Racer API, which issues a session token stored on the device. `AuthContext` provides the app-wide session and gates signed-in features.

### GPS and route tracking

- `src/services/gpsTracker.ts` wraps Expo Location tracking and normalizes GPS readings
- `src/services/distance.ts` handles distance calculations
- `src/hooks/useRouteRecorder.ts` records a run and saves a route snapshot
- `src/types/route.ts` defines the saved route and timing data model

### Shared routes, friends, and challenges

- `src/services/routeSync.ts` syncs routes chosen for sharing with the API.
- `src/services/friends.ts` and `src/services/challenges.ts` handle friend and challenge requests.
- `src/services/leaderboard.ts` loads race results for shared routes.

### Ghost racing logic

- `src/services/ghostCompare.ts` compares your current position to the saved route and produces the delta
- `src/screens/RaceScreen.tsx` links the live tracker to the map and ghost progress readout
- `src/components/GhostMap.tsx` renders the map


## Useful commands

```bash
npm ci
npm run android
npm run ios
npm test
```

`npm run android` and `npm run ios` compile local native development builds and require the corresponding platform toolchain. See [Getting started](#getting-started) for the iOS Xcode steps and Android release APK download.

## CI/CD

GitHub Actions runs tests on pushes and pull requests. On pushes to `Sprint3Dev`, the workflow triggers deployment of the API server to Render. Android and iOS app builds are not currently part of the workflow however the Android APK is shared through GitHub Releases.

## License

This project is licensed under the terms in the repository license file.
