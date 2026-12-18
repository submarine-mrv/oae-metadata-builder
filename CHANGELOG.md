# Changelog

Notable changes to the OAE Metadata Builder. Major versions change what the builder can open or how
you use it; minor versions add features or adopt a new schema version; patches fix bugs. See
[RELEASE_PROCESS.md](RELEASE_PROCESS.md).

## Unreleased

### Added

- Each project, experiment and dataset has its own URL, such as
  `/projects/<project-uuid>/experiments/<experiment-uuid>`, so you can bookmark a page or send it
  to someone on the project. Links use internal IDs and stay the same when metadata IDs change.
  The Overview sharing dialog can copy the project's URL. Missing projects, experiments and
  datasets show a not-found page. The old `/overview`, `/project`, `/experiment` and `/dataset`
  addresses still open the current project.
- Project and experiment IDs share one case-insensitive namespace. Conflicts show an advisory and
  prevent publication, not draft saves.
- Sharing a project with someone who has no account emails them an invitation. They set a
  password when they accept it and then see the project. The Share dialog shows invited people as
  Pending, with Resend. If the invitation email can't be sent, the person isn't added.

### Updated

- Project and experiment IDs take only letters, numbers, hyphens and underscores, starting with a
  letter or number, up to 64 characters. The ID field shows the rule as you type, and leaving it
  with an invalid ID restores the previous one. Saved projects and imported files with IDs that
  break the rule are cleaned when they load (`Ebb Carbon/2024` becomes `Ebb_Carbon_2024`).
- Exported files record three versions in place of `version` and the two git-hash fields:
  `protocol_version` (the OAE Data Management Protocol, `1.0.0`), `schema_version` (`0.7.0`, or
  `0.7.0+dev.3c014f73` from an unreleased schema commit) and `metadata_builder_version` (`1.2.0`, or
  `1.1.0+dev.ac24e9af` from a development build).
- Sea names and platform types are saved as short names (`north_atlantic_ocean`, `research_vessel`)
  instead of NERC vocabulary links. The dropdowns look the same. Saved projects and imported files
  that hold the links are converted when they load.
- Analyzing instrument type drops "YSI", which named a manufacturer, and adds "Optical Backscatter
  Sensor".
- Dataset type drops "Underway". "Flow Thru" now covers continuous measurements on a moving vessel
  or at a fixed site, and saved datasets marked "Underway" become "Flow Thru" when they load.
- Project sharing is tied to each person's account rather than their email address, so it
  follows an email change.
- Uses schema 0.6.1, which publishes a single JSON Schema and drops the unused `experiments`
  field on a project. No change to what the builder opens or exports.
- The builder keeps its working data in one store (Jotai) that the forms read and write directly,
  instead of copying each project into the page being edited. Typing in a form no longer redraws the
  header and other parts of the page that didn't change. (#82)
- After you delete the experiment or dataset that was open, its page shows the first remaining one
  instead of "No Experiment Selected". (#82)

## [1.1.0] — 2026-10-22

Built against oae-data-protocol v0.6.0.

Protocol v0.6.0 renames the project's Research Project field to Project Name and adds a Standard used
choice to discrete pH calibration. Projects saved in the browser and imported files from earlier
versions are upgraded when they load. A pH calibration without dye details needs a standard picked
before it validates.

### Updated

- The project's Research Project field is now Project Name (`name`). Saved projects and imported
  files that use `research_project` are upgraded on load, and the Projects page shows their names.
  (#100)
- Discrete pH calibration asks which standard was used: Dye, TRIS or Other. Dye adds the dye
  purification and correction fields, and Other asks you to name the standard. "Type of dye and
  manufacturer information" is now "Standard type and production" and applies to every standard. A
  calibration with dye details from an earlier version is set to Dye on load. (#100)
- In the variable editor, choosing Other marks the custom standard as required, and a missing or
  unknown standard shows as "Field is required" or "Invalid value" on the Standard used field. (#100)

### Fixed

- Calibration fields on generic variables no longer show as required until you start filling in the
  calibration. (#100)

## [1.0.1] — 2026-10-05

Built against oae-data-protocol v0.5.0.

The welcome and About pages now point to the OAE Data Commons and say how the metadata files are used.

### Updated

- The welcome and About pages link to the OAE Data Commons and the schema documentation. The About
  page is reorganized into "What it does", "How it works" and "Credits", and links on both pages are
  underlined so they are easier to see. (#95)

## [1.0.0] — 2026-10-02

First major release of the OAE Metadata Builder, a web app for managing metadata on OAE field
trials. Its forms are generated directly from the oae-data-protocol JSON Schema. There are separate
forms for project, experiment and dataset metadata, and a variable editor for describing each field
or column in a dataset. 1.0 adds multi-project support and is built against schema v0.5.0, which
implements v1.0.0 of the OAE Data Management Protocol.

### Added

- Added support for multiple projects in a single session, with an app-switcher to toggle between them (#81)
- You can delete a project from its card on the Projects page or from the overview, after a confirm
  dialog. The browser tab title shows the project name once it's set. (#81)
- Opening the builder in a new tab with saved projects asks whether to restore the previous session
  or start fresh. Starting fresh removes every project after a confirm step. (#87)

### Updated

- Updated welcome screen with CTA for creating a first project, or importing one from a file (#81)
- Projects save automatically in the browser and no longer expire after 30 days. (#81)
- `open_access` datasets require a data access link; The date field only appears for scheduled access,
  and a date saved on an open or conditional access dataset is dropped when the dataset loads. (#83)
- The how-to guide describes saving, export and import as they work today. (#87)
- Analytics follows the opt-out on the OAE Data Commons privacy page. With no choice made, it stays
  off when the browser sends Global Privacy Control or Do Not Track. (#84)

### Fixed

- Creating a project, experiment or dataset opens its page without briefly showing the previous page
  first. (#92)

### Removed

- Closing or reloading the tab no longer shows a "leave site?" warning, since work is saved as you
  go. (#87)

### Log in / Collaboration

These features have been added to the code base behind a feature flag and are only available on
builds with the `VITE_AUTH_ENABLED` environment variable set to `true`. Without it, no login pages,
account menu or Supabase code ship. (#85)

- Email and password accounts: sign up, verify your email, log in and out, and reset a forgotten
  password. (#70)
- A profile page for your name, organization and ORCID, with options to change your email or
  password and to delete your account. (#70)

### Acknowledgements

Thanks to [@jashanbhullar](https://github.com/jashanbhullar) for the login and account work (#70).

## [0.3.0] — 2026-09-08

Built against oae-data-protocol v0.4.0.

### Added

- Variables can now carry a CF standard name. pH, TA, DIC, CO₂ and the model-output quantities
  (air-sea CO₂ flux, salinity, temperature) open on a short suggested list, with a button to search
  all 5,071 current CF names and one to go back. Selecting a name records it and its NERC NVS P07
  URI in `standard_identifier`, and fills in the full name and — for TA and DIC — the
  per-volume/per-mass basis, leaving anything you have already typed alone. "Other (no standard name
  listed)" is always available and records nothing. (#72)
- Drawing a bounding box or line on a map shows the shape as you draw it: two clicks, a drag, or on
  a touch screen a tap or a drag. The box inputs sit in a compass layout, N above, W and E beside,
  S below, and a box whose north edge is below its south edge is flagged and cannot be saved. Boxes
  that cross the antimeridian draw and frame the short way round. The map preview opens on the
  whole globe with no place names. (#73)
- Datasets can record a data access date. Scheduled access requires one; open access needs either
  it or a data access link, and the form says so on both fields rather than marking each required.
  (#75)
- Dropdown fields now show the description tooltip that text fields already had. No dropdown on the
  project, experiment or dataset forms had one before. (#69)

### Updated

- Public comments are a list of entries, each with a link or DOI, a consultation type and an
  optional description, instead of one comma-separated string. An existing value is kept as the
  description of a single entry of type "Other", with its link left blank to fill in. (#75)
- Platform type offers five more NERC L06 vocabulary options. (#75)
- Sediment variables no longer carry `sediment_sampling_method`, and QC researcher is a plain name
  instead of a person record with contact details. Metadata saved with either needs that field
  re-entered. (#69)
- Platform type now points at the NERC L06 vocabulary, and dataset type links to the SeaBASS
  definitions list. (#69)
- The unit field suggests units for the selected standard name — the total pH scale, the
  mol/mmol/umol/ueq set on each denominator for TA and DIC — and still accepts anything you type.
  It no longer fills the unit in for you, since the CF canonical unit is usually not the one people
  report. (#72)
- Temporal coverage uses the same date picker as the data access date: clicking anywhere in the
  field opens the calendar, malformed text is refused rather than accepted and flagged, and a stored
  date that cannot be read is marked on its own field. (#76)
- Date pickers can be cleared with an X and no longer colour weekends red. (#75)
- Platform type and platform ID descriptions open in a modal instead of a hover tooltip, so the
  vocabulary URLs in them can be copied. (#71)
- The compliance checker states that only NetCDF 3 files are supported. (#74)

### Fixed

- `mcdr_forcing_description` was required for every model output dataset, not just perturbation
  runs. (#75)
- Validation errors inside nested sections, such as a previous or ongoing research entry, now land
  on the field and read "Invalid date format" or "Field is required" rather than showing a raw
  pattern. (#74)

## [0.2.0] — 2026-08-12

Built against oae-data-protocol v0.2.0 (`33424d83`).

### Added

- Added compliance checker MVP that validates a data file against the protocol templates (/checker). (#30)
- Added Google Analytics 4 tracking. (#62)

### Updated

- Model output datasets describe each variable individually — type, name, units and an
  optional standard identifier — instead of a fixed checklist of variable names. Datasets saved
  before this change lose the old checklist when loaded and need their variables re-added from the
  dataset page. (#60)
- Research project and experiment name are now required fields. (#61)
- Long free-text input fields grow with their content instead of staying a single line. (#55)

## [0.1.0] — 2026-07-24

Built against oae-data-protocol `e48c48b9` — untagged, 6 commits after protocol v0.1.0. The bundled
schema still declared `version: 0.1.0`, so the commit is the accurate reference.

First tagged release (43 PRs since 2025-09-09).

### Added

- Schema-driven project, experiment and dataset forms generated from the OAE Data Protocol.
- Variable builder covering pH, TA, DIC, CO₂, sediment, HPLC, physiological and socioeconomic
  types, across discrete, continuous and calculated variants.
- Model output datasets, mCDR dosing, and spatial/temporal coverage with map input.
- Session save and restore, JSON import/export, and per-entity validation status.
- Migrated from Next.js to Vite + TanStack Router; Biome for linting and formatting.
