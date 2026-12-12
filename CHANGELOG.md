# Hevelius Web Interface Changelog

unreleased

- **Observation Planning** page (`/planning`, OS-7): the whole backlog for a
  telescope on one screen, in two sections. Projects (all fetched in one
  call, highest priority first) show priority, coordinates, progress
  (`subframes_remaining` / `is_complete`), observing constraints and dates.
  Tasks use the existing paginated, server-sorted list, now with a priority
  column and constraints. Filters: telescope (defaults to the user's
  `default_scope` preference), object/project name, task state, project
  completion, "mine only" and active projects. Tasks can be added, edited
  and deleted from here; delete is a permanent delete via the new
  `POST /api/task-delete` and asks for confirmation first.
  Priority can be changed by dragging rows (projects, and your own tasks
  while sorted by priority), or in bulk: select tasks and click +1, −1 or
  set them all to one value. The edit/delete column stays pinned on the
  right on narrow screens.
- Project publications now recognize Instagram links (`instagram.com`,
  `instagr.am`) and show an Instagram icon.
- **Sky Heatmap** page (`/sky-heatmap`) showing a whole-sky density grid of
  tasks, backed by the backend's SQL-side aggregation
  (`GET /api/tasks/histogram`). Filters: grid resolution (1/2/5/10 degrees,
  default 1), all tasks vs. completed only, an optional telescope filter,
  and a toggle to color by distinct project count instead of task count.
  Constellation lines and name labels are drawn as an overlay from a new
  static asset (`src/assets/constellations.json`, derived from
  [d3-celestial](https://github.com/ofrohn/d3-celestial), BSD-3-Clause) —
  aladin-lite has no constellation support built in. Built as a generic,
  reusable sky-visualization module (`src/app/utils/sky-viz/`: a
  `SkyVizLayer` interface, plus a `HeatmapLayer` and `ConstellationLayer`
  that each own their own Aladin overlay and can be toggled independently)
  so future layers — e.g. an asteroid density overlay — can plug into the
  same `AladinHostService`-hosted view without a rewrite.
- **Observability charts** for tasks, projects and asteroids (#171). Every
  target now gets an elevation-versus-time chart for the night, showing the
  altitude track against shaded twilight, the horizon, the Moon's track and its
  separation from the target, and the stretches where the target actually clears
  all of its constraints. Hovering reads out altitude, azimuth and Moon distance
  at any moment, and the night can be stepped a day at a time.
  - For **tasks** and **projects** the whole curve is computed in your browser,
    so opening a chart puts no load on the backend at all. Task charts also draw
    the task's own limits (`min_alt`, `max_sun_alt`, `moon_distance`,
    `max_moon_phase`) and shade the window that satisfies them.
  - **Projects** use their own limits too (`min_alt`, `max_sun_alt`,
    `moon_distance`, `max_moon_phase`).
  - "Observable" matches the scheduler: only between sunset and sunrise, and
    never below 20° when no minimum altitude is set (the backend's default).
    The highest point reported is the highest point *during the night*.
  - **Asteroids** keep using the backend ephemeris for their position — their
    orbit has to be propagated — but the chart around it (twilight, Moon, Moon
    separation, hover readout) is now computed locally, so the asteroid page
    gained all of those without a backend change. The asteroid page now
    preselects your default telescope from your preferences.
  - Charts open on the night in progress: before local noon that is last
    night, not the coming one. The Night Plan date picker follows the same
    rule until the backend reports its night.
- **New task detail page** at `/tasks/:id`, reached by clicking a task's object
  name or ID in the tasks list, or the chart icon in its Actions column. It shows the
  task's coordinates, telescope, exposure, filter, constraints and projects,
  alongside its observability chart and a sky view.
  Editing still opens the same dialog as before, from the Edit button.

- **Night Plan** page rewritten against the new scheduler API
  (`GET /api/night-plan`) and added to the main menu. You now pick the
  telescope (defaulted from your `default_scope` preference, but always
  overridable) and the night (defaults to tonight), and each entry — tasks and
  projects alike — shows its maximum altitude, Moon separation, and best time
  to observe. An **Explain** toggle lists the candidates the scheduler left out
  together with the constraints they failed, which answers "why isn't my target
  showing up?".

0.6.0 (2026-07-25)

- Added self-service account management: the **User** page (`/user`) now
  lets you edit your own first name, last name, phone, e-mail, and AAVSO
  observer ID, and change your password (current + new password).
- Added a **forgot password** flow: "Forgot your password?" on the login
  page leads to `/forgot-password` (enter your username or e-mail; the
  backend always replies with the same generic message so the page can't be
  used to enumerate accounts) and `/reset-password?token=...` (set a new
  password from the link's one-time token).
- Asteroid detail page reorganized into three widgets: grouped orbital
  elements (identification / orbital elements / photometric), tags, and a
  new **Visibility** widget — pick an active telescope (its location drives
  the calculation) and a night (defaults to tonight, overridable via a date
  picker) to see an altitude/time chart for the night, the peak altitude and
  time, an estimated apparent magnitude when the asteroid's absolute
  magnitude is known, or a clear "not visible" message when it never rises
  above the horizon. The underlying orbital-mechanics computation runs on
  the backend so the same logic can be reused by a future CLI command.
- Added tags for asteroids (families such as amor/NEO/PHA, fast rotators,
  visited by spacecraft, etc.): filter the Asteroids list by one or more
  tags (match any or all), see tags as colored chips in the list, and
  add/remove tags for a single asteroid from its detail page — typing a
  name that doesn't exist yet creates the tag and attaches it in one step.
- Added **Asteroids** page (`/asteroids`) listing minor planets from the MPC
  catalogue, with paging, sorting, and filtering (designation, number,
  numbered/provisional, absolute magnitude range); click a row to view an
  asteroid's full orbital element details (`/asteroids/:id`).
- Detailed telescope view extended: many new parameters shown (F number,
  default rotation, camera details, FOV etc).
- Default camera rotation for a telescope is now supported.
- Camera rotation for a project is now supported.
- Sky Map page (`/sky-map`) shows active projects on an Aladin Lite all-sky view
  with per-telescope FOV overlays and scope filters.
- Project detail includes a Sky View (DSS) with the project FOV rectangle.
- Optical parameters (focal length, sensor size, pixel pitch) can be set when
  creating or editing a project; create form auto-fills from the selected telescope.

0.5.0 (2026-05-27)

- Tweaked the interface to be more phone friendly
- Project publications added (custom icons for AstroBin, astropolis.pl, Facebook, X, Flickr and more)
- Renamed **Catalogs** page to **Objects** (`/objects`); menu label and top bar updated.
- Added **Catalogs** page (`/catalogs`) listing installed catalogs with object counts;
  sort by count or name; tap/click opens Objects filtered by that catalog.
- Proximity search in Objects implemented (you can specify RA,dec and radius)
- Objects filtering: catalog picker from installed catalogs, name/altname search,
  constellation autocomplete, and coordinate proximity (RA, decl, radius in degrees).
- Objects and Catalogs layouts adapt to narrow screens (card list on phones, table on wider viewports).
- The projects support added
- Login auth contract updated: frontend now sends plaintext password over HTTPS
  for backend verification
- Backend password hashing migrated from MD5 to Argon2id
- Removed `ts-md5` dependency and client-side MD5 hashing code
- Removed hammerjs dependency
- Cleaned up API debugging docs to match the new login contract
- Angular/CDK and other dependencies migrated to 21
- User profile
- Gravatar support
- User experience improved when adding new project: the object is looked up in
  the catalog and RA/DEC coords are set if found
- Massive projects enhancements: subframes presentation improved, added many new
  fields, sorting, better editing, deleting projects, checking for similar existing
  projects when adding a new one etc.
- The session timeout is extended if there's any activity.

0.4.0 (2026-03-27)

- Upgraded to Angular 19, then 20, then 21
- Removed old test runner (Karma/Jasmine), migrated to vitest
- Removed lots of old dependencies
- Added About panel
- Fixed ExpressionChangedAfterItHasBeenCheckedError exception
- The footer on login page now has links to a ChangeLog
- Fixed catalog sorting and filtering
- dev: OpenAPI synchronization with backend
- Filters support added
- Telescopes list can now be sorted, edited
- Sensors support added

0.3.0 (2025-04-22)

- Pagination for tasks added
- Sorting for tasks added
- Filtering for tasks added
- Telescopes list added
- Catalogs (currently NGC,IC,Messier,Caldwell) added
- When adding or editing tasks, it's now possible to select a scope
  from the list
- When adding or editing tasks, the target object can be selected
  from the catalogs. Just type at least 3 chars.

0.2.0 (2025-04-13)

- Added ability to edit tasks (long press a task)
- Doc cleaned up
- Updated github workflows, cleaned up some old tests
- The backend version is now reported on the login page
- Menu redesigned to be more user friendly
- Night plan implemented (experimental)
- The title now shows the number of tasks in the night plan
- Better login (ability to log out, handling token expiration)

0.1.0 (2025-03-02)

- Updated messages to use SnackBar instead of console log prints
- Cleaned up LoginService to always return a proper structure
- RA, Dec now formatted using sexagesimal format
- Upgraded to Angular 17, then 18
- Addressed es-linter issues
- Removed old, unused PHP code for the server-side API
- JWT support added
- Implemented adding new tasks

0.0.4 (2023-11-17)

- Upgraded to Angular 16
- tslint replaced with es-lint
- fixed all tests
- github workflow added

0.0.3 (2023-01-03)

- Upgraded to Angular 10
- the API URL is now configured in one place
- the tasks list remains broken

0.0.2 (2019 Jul 9)

- increased default view to 1000 tasks
- states column is now interpreted correctly
- Changelog added
- user AAVSO logins are now displayed

0.0.1 (2019 Feb)

- Initial version with limited capabilities (login, able to list 10 tasks,
  without any interpretation)
