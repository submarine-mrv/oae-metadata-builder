# Project cloud sync and sharing

Signed-in Supabase users edit cloud projects directly from Jotai, and can share
them with other people.
Guests and the memory auth provider retain browser persistence. Enable with
`VITE_AUTH_ENABLED=true` and a Supabase URL/publishable key.

- `mb_project` stores each draft's project envelope, ownership and hash.
  `mb_experiment` and `mb_dataset` store its ordered entity records. Sync still
  saves and returns one complete ProjectRecord transactionally; whoever first
  saves it owns it for good. Internal database identities use `project_uuid`,
  `experiment_uuid` and `dataset_uuid` (text for legacy imported identities).
- The owner shares a project by email as **editor** (edits everything) or
  **viewer** (read only), from Share in the Overview's project bar. Grants belong to the
  person's account, not the address, so they follow email changes. Someone with
  a confirmed account gets access at once and no email. Anyone else is created
  as a pending account and emailed an invitation (the `project-members` Edge
  Function in oae-iac); they get access once they accept it. Only the owner sees
  pending people, marked Pending (hover it for when they were invited). The Share
  dialog puts the add form first, then "People with access", one row per person
  with the role on the right. For the owner each role is a menu: Editor, Viewer,
  Resend invitation (pending only) and Remove access. A successful add or resend
  shows a line saying who has access or was invited. If the invitation email
  can't be sent, the person isn't added and the owner sees an error. Copy link
  sits in the footer. Only the owner deletes the project or manages people;
  members can leave from the footer.
  Grants live in `mb_members`; `mb_invites` records invitation-send attempts.
- An invited account has no password of its own until it sets one, flagged by
  `invited_at` without `user_metadata.password_set` (`AuthUser.needsPassword`).
  The root route sends it to `/auth/set-password` and cloud sync waits until
  then. An expired or superseded invitation link lands on sign-up, which works
  for the invited address and shows the shared projects once confirmed.
- Projects load through one RPC that returns each project's role, owner email,
  last editor and member count (`projectAccessAtom`). Viewers get disabled forms
  and no add, delete, duplicate or merge-import actions; their copies never save,
  and refresh replaces anything they change locally, including after a downgrade, with a notice when that discards unsaved edits. A save refused because the role changed
  shows "You can no longer edit this project."
- Losing access to a shared project removes it like a delete, with a "No longer
  shared" notice.
- Signed-in users can copy links to saved cloud project pages from the menu or
  Share dialog; the controls are hidden for guests and until a new project is
  saved. Project members, including viewers, can open those links. Copy link is
  also hidden on not-found pages, where no specific entity
  is selected. A link resolves only among projects the recipient can access, and
  a missing match reads as "can't be found", just like a deleted project. All
  links use stable internal IDs, including after publication. Human metadata IDs
  never enter URLs. See `docs/multi-project.md`.
- Conditional saves/deletes use the acknowledged hash to reject stale writes.
- Draft saves accept duplicate project and experiment metadata IDs unchanged.
  `check_metadata_builder_id_availability` checks catalog availability when an
  ID field loads or loses focus, not on every keystroke. A conflict shows as a red
  field error after any validation errors, without blocking edits or sync.
  Request failures are logged to the browser console, not shown in the form.
  At publication, the database enforces one case-insensitive namespace for project and experiment IDs.
  Drafts do not reserve names, so an available ID may be claimed before publication.
  Unpublishing retains the last published ID reservations, including after
  deleting the unpublished draft; deleting the owner account releases them.
- Experiment and dataset IDs are UUIDs. Older drafts, such as guest projects in
  browser storage, numbered them; parsing turns those into `experiment-N` / `dataset-N`, the same in every
  tab, so two people loading one old draft agree on its IDs.
- Drafts carry `schemaVersion` (missing means 1). Bump `PROJECT_SCHEMA_VERSION`
  with state migrations. Newer drafts are never parsed, merged or saved by an
  older build; reload is required for those projects while others can still save.
  The server also rejects version downgrades even with a matching hash.
- Changed projects save after a two-second debounce. A stale save merges with
  the cloud copy field by field, for project fields and each experiment and
  dataset's top-level fields; edits to the same field conflict and stay in memory.
  Changing an experiment's or dataset's type conflicts with any other edit to it.
  Lists such as a dataset's variables count as one field. Experiments and datasets
  added on both sides are all kept.
- Deletes win: something deleted elsewhere is removed here even over unsaved
  edits. A yellow "Deleted" notice names it and says when edits were
  lost. If it was open, the app goes to All projects for a project, or Overview for an experiment or dataset.
- While saves fail, retries back off from 5 s to 60 s and new edits wait for the
  next retry. Offline shows as pending until failures last 30 s.
- The client checks the owner before obtaining an access token for each request.
  Never configure a browser with a service-role key.
- Local migration sources are inspected without rewriting guest storage.
  Each imports as a new cloud project and never merges into an existing one.
  Cleanup removes only an acknowledged, unchanged source.
- Stop removes listeners/timers and ignores late responses after account changes.

The login-only cloud icon beside Import shows pending, saved, or failed state.
Hover for details. Only the failed state is clickable. A conflict opens the
"Someone else changed this project" dialog by itself, once per conflict; after
the user closes it, clicking the red cloud reopens it. The dialog fetches the
latest cloud copy of the affected project only and labels the two sides "Your
version" and "Their version". For multiple
conflicts, desktop shows a field navigator with checkmarks for completed
choices, with **Yours for all** / **Theirs for all** at the top of it; on mobile
they sit under the description. Experiments and datasets are grouped by their internal IDs so
records with the same name stay separate. Mobile shows one field at a time.
The footer groups the `<` / `>` field arrows, Cancel and Apply; Apply is
unavailable until every conflict has a choice. Simple values are shown side by side. Objects
and arrays show a formatted JSON diff scoped to the conflicting field, with
array entries matched by content. There is no separate JSON mode or
variable-specific viewer.

A choice covers the whole top-level field. A type change, a clashing
addition, or a project with no shared baseline is one whole-item choice.
Inherited IDs follow the source project or experiment and do not require
separate answers; a rename updates both the field and the record label.
Experiment and dataset deletions win over edits and return the user to the
project Overview if the deleted page was open. If a cloud project is no
longer available, the dialog explains that choosing their version removes its local
copy. Other edits from either side are kept. If the
clashes change before Apply (an edit elsewhere or here), nothing is saved: the
dialog refreshes, keeps choices whose values are unchanged, and asks for
another look. On a shared project, Overview shows who last edited it ("you"
for your own edits). Other errors show the message, with Retry save unless the
project has a newer format.

Tabs pick up changes made elsewhere by comparing hashes, loading projects only
when one differs. Checks run on project switch, opening All projects, page
changes within a project (at most every 10 s), returning to the tab, coming back
online, and while visible every 10 s when the open project is shared, otherwise
every 60 s; never while a save runs. A project with
unsaved edits keeps them and merges the newer copy on its next save. Projects
added or deleted elsewhere appear or disappear, with the usual notice. While a variable editor
is open, background saves and checks wait, because Save writes the draft back by
list position; they run as soon as it closes.

After login, a prompt offers to import local projects or explicitly clear their
copies. Imports remove only acknowledged, unchanged sources. Errors retain the
sources and allow retry or continuing without deleting local copies. Regular
file import remains available.

Authenticated drafts stay in memory, not localStorage. Switching projects saves
in the background without waiting; sign-out and deleting a project await saves. Interrupted account-specific drafts can be recovered or
exported after signing back in. Recovery adds projects the account doesn't have
and brings back any that differ from the cloud as a "(recovered)" copy, since
without the saved baseline it can't merge them safely. Snapshots move into Jotai
once, so a failed save retries the live draft rather than importing it again.

## Project publication

With Supabase authentication enabled, the project owner can select **Publish**
in the Overview's project bar to review and publish its complete metadata tree.
Once published, the button reads **Publish updates** when the draft differs from
the published snapshot and a disabled **Published** when it matches, including
after a reload or reverting an edit; its caret menu holds **Unpublish**, which
opens the unpublish confirmation directly. Internal workspace timestamps and
selection changes do not count as updates. The project bar's second line shows
the publish date. The Projects list shows a globe icon only for projects
confirmed as public, and a people icon with the member count on projects the
user owns and has shared. All project,
experiment and dataset metadata must pass validation. The review dialog lists
each page with validation errors and a Review link that opens it.
Publishing first saves the private draft and refuses to publish if that save
fails or the reviewed content changes.

- **Publish project / Update publication** atomically replaces the public tree.
  Removed experiments and datasets disappear from the publication.
- **Unpublish** from the caret menu, then **Unpublish** in the dialog, hides the whole tree from fresh anonymous
  reads without deleting metadata or the private draft. ID claims are currently
  released. Existing downloads and
  already-open browser pages cannot be recalled. Unpublishing does not depend
  on private draft saves, so a draft conflict cannot prevent hiding public data.
- **Republish** uses the same reviewed publication action.
- Publication is bound to the internal draft identity. Changing the editable
  metadata project ID and publishing again replaces the previous public ID;
  IDs belonging to another draft or owner are rejected.
- Draft edits remain private until the next explicit publication. Unpublish
  before deleting a published draft; deletion is blocked while it is public.
  The delete buttons on Overview and Projects are disabled for published
  projects, with a tooltip explaining that the project must be unpublished first.

The client uses owner-bound tokens and the `publish_oae_project` and
`unpublish_oae_project` RPCs. Direct authenticated catalog mutations are denied.
The single public `projects` row retains the complete exported metadata document
for lossless Data Commons downloads; no private workspace
wrappers, internal counters or auth credentials are included in those documents.
Guests, auth-disabled builds and the memory auth provider have no publication
controls or requests.

The RPC names are unchanged, but internal-ID arguments/results are now
`p_project_uuid`, `p_source_project_uuid` and `project_uuid`; editable metadata
IDs remain `project_id`/`experiment_id`. Rebuild a development database from the
rewritten IaC migrations before using this client; this is not an additive
upgrade for a previously applied migration history.
