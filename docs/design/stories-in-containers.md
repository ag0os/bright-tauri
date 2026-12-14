# Design record: stories inside containers

Branch `stories-in-containers`, base `main` at `f2f2afe`. This file is the feature's agreement, its One Question and its design, kept as they were made on 2026-12-09. Words in quotation marks are the user's, as dictated. "The Shepherd" is the coordinating agent. After the go-ahead, a change to this record is a dated line with its reason.
The obligations themselves live in `docs/contracts/` under the ids this record gives. Evidence: `stories-in-containers-evidence.md` beside this file (the investigation report). The mockups compared in choice 5 were throwaway and are not in the repo.

## 1. The agreement

### His words, 12:06 (dictated, as received)
1. (the story) "Well, yeah, but we need to mind what kind of container was chosen Right now there are three types of containers Novel, series and collection Novel will mean that each child in that container should be a chapter In a novel is one cohesive thing, right? A novel, series will be more like episodes or standalone stories that belong to a series Think about, you know, asterix or tintin or 007. Collection, I don't recall exactly what I was thinking when I decided on collection But it looks like a bigger thing, more so that series like collection could be, I don't know, all the Star Wars movies That are separated in different sagas, right? And the usage of these containers is the author's choice, right? Now I'm thinking if you have a universe to write a series, do you really need the container? Maybe you do if you have other kinds of stories, format. And what about if you're writing a screenplay? What's the name of the child? A scene? So screenplay should be a container. Maybe those should be configurable, like that way we don't need to think of all possible names. Like you can configure your universe. Like I want containers to be novels and screenplays. And each child should be a chapter or a scene. And they can be an alternative child, something like that.I think that's better than having hard-coded names for everything."
2. (way back to the universe list) "separate fix"
3. (AG-2: which decisions do you reserve, and do you want to see the obligations before the build?) "Walk means going step by step You and me I'm doing this for your assistance following the method"

### The agreement, agreed 2026-12-09 12:10 (his "Yes", verified, this pane)
His addition with the yes, his words: "also mind that the stored data is not valuable, it's just test data that we can discard if we change the database schema."

1. Outcome (stated back by the Shepherd from his words above, agreed by him): inside a container the author adds children, and the container's kind decides what a child is: a novel holds chapters, a series holds episodes or standalone stories, a screenplay holds scenes. Using containers at all is the author's choice.
2. Scope: open until the go-ahead. Out: the way back to the universe list (his "separate fix"). Open for the design session: whether kinds and child names are configured per universe (his idea) or the three kinds stay and what a child is gets fixed; what a collection is and whether containers hold containers; what "an alternative child" means.
3. Constraints: Ink & Paper for all UI; minimalism over feature density; the charter's holds apply. Stored data: existing data is test data and may be discarded on a schema change (his words; replaces the drafted "no stored data lost").
4. Acceptance criteria (proposed from his words, agreed): in a novel, adding a child creates a chapter; in a series, an episode or story; the child shows inside its container under that name and opens in the editor; it is still there after a restart.
5. Period: open until the go-ahead.
6. Reserved decisions (the Shepherd's reading of his AG-2 answer, put to him and not corrected): he takes part in every step; every decision is reserved; he sees the obligations before the build.
7. Permissions: agents may push the feature branch and open the PR as ag0os-bot; the merge on his word.
8. Size and blast radius: provisional L; radius unknown until the One Question (proposed by the Shepherd, not verified in code; judged only on "configurable kinds would likely change the schema").
Repo values (his, 12-09): record at docs/design/<branch name>.md on the feature branch, agreement at its head; attribution "practice as it is".

### Items closed at the go-ahead (drafted by the Shepherd, agreed by his go-ahead below; put to him 2026-12-09 13:14)
Branch: `stories-in-containers`.
- Scope in: the six points of "What will be built"; reordering stories inside a container (his "in"); new and changed screens follow the Ink & Paper skill where today's screen differs (his "follow the skill"). Follows from choice 2, stated to him 2026-12-09 13:14: a story inside a work cannot change to a type the work does not hold.
- Scope out: the way back to the universe list; kinds configured per universe; moving a story to another container; the depth limit (stays 10); AI.
- Period (proposed): from the go-ahead until the pull request is presented; the Shepherd's estimate, inferred from the size only: agent time within a day, his review at his pace.
- Size (proposed): L. Grounds: the report's question 6 (about twenty places, seven test files, two obligations) plus the reorder fix and three screens.
- Blast radius (proposed): large. Grounds: RV-2 names a migration that destroys data; renaming a stored story type and discarding data means stored rows are rewritten or dropped (the report: an unknown stored type panics on read). No auth, deploy configuration or secrets. Consequence: two independent reviewers and a synthesizer; `migrations.rs` is a charter hold; the merge is on his word either way.
- Obligation ids given by this agreement (statements and tests are written during the build, CN-4):
  - CONTAINER-KINDS-001: kinds come from one definition; screens and backend offer and accept exactly its kinds (novel, screenplay, series, collection).
  - CONTAINER-KINDS-002: a work accepts only its part (novel: chapter; screenplay: scene); anything else is refused with a reason the author can read.
  - CONTAINER-KINDS-003: a grouping accepts containers of any kind and stories of any type, together.
  - CONTAINER-VIEW-001: inside a work the one add action creates its part in that container.
  - CONTAINER-VIEW-002: inside a grouping, "Add story" and "Add container" offer every type and kind, a series listing Episode and Novel first; children show as two lists, containers then stories.
  - CONTAINER-VIEW-003: moving a story or a container up or down inside a container is kept after a restart.
- Established obligations changed (CN-6), old and new:
  - STORY-SETTINGS-001. Old: "The Story Type field offers chapter, scene, short story, episode, poem, outline, treatment and screenplay, the backend's `StoryType` values, and no container type (novel, series, collection). It opens on the story's saved type." New: the list has script in place of screenplay; for a story inside a work the field offers only the work's part.
  - CREATE-STORY-001. Old: "The Container field offers \"Standalone (no container)\" and the containers of the current universe that have no child containers. A container with child containers, or one from another universe, is not offered." New: it offers Standalone and the containers of the current universe that can hold the chosen story type: every grouping, and a work only for its part.
- Fences and what was decided:
  - Leaf protection (AGENTS.md:79 and :142, repository checks and their tests): dropped for groupings, replaced for works by CONTAINER-KINDS-002. Its pins are rewritten as the new obligations' tests, never deleted; AGENTS.md is updated in the same pull request.
  - Container and story separation (ADR 001): stands; stories never contain stories.
  - Story types are content only: stands; screenplay becomes a kind of container and the story type is script.
  - "Schema changes add a proper migration" (AGENTS.md:143): for this feature existing data may be discarded (his ruling, phase 2).
- Assumptions left: "add child" offering only a container was an unfinished placeholder (he does not remember); authors do not need to invent kinds in the app for v1 (follows from his choice of B).
- Permissions: as agreed in phase 1 (push the branch, open the pull request as ag0os-bot, merge on his word).
- His go-ahead, 2026-12-09 14:18: "The agreement is fine and the dev server can be stopped no problem." With it the agreement's open items are closed as drafted above (scope, period, size L, blast radius large, the six obligation ids, the two changed obligations, the fences).

## 2. The One Question

### The question: what we still need to learn (drafted by the Shepherd, put to him 2026-12-09 12:11)
1. Where the three container kinds (novel, series, collection) are defined, and what each changes in behavior today.
2. How a story relates to a container in the schema and the backend today: can a story already live in a container, so that the gap is only in the screens?
3. What "add child" does today and why it only offers a new container (the fence, with its reason).
4. What kinds of story exist today (chapter, scene, short story, others) and where their names are hard-coded.
5. Whether containers can hold containers today, and what a collection does differently from a series.
6. What would break if kinds and child names became data: every place that depends on the fixed list, and the tests and Contract obligations that pin today's behavior.
7. Whether a universe has any settings of its own today where configurable kinds could live.
8. The fences this touches (ADRs, Contract obligations) and why each stands.

### Evidence
Full report: `stories-in-containers-evidence.md` (agent bright-walk-investigate, Claude Opus 5.5 high, read only, main f2f2afe, landed 12:28). The Shepherd spot checked eight of its claims in the code at 12:29 (VALID_TYPES; leaf protection in StoryRepository::create; both add-child buttons open CreateContainerModal; CreateStoryModal's only caller passes no containerId; universes columns; reorder_children looks ids up in containers only; the StoryType enum; container_id on story inputs): all held. The rest is relayed from the report.
Answers in short, by question:
1. Kind is a free string in schema and Rust; the three names are literals in one backend check (create only) and five frontend places. Kind changes only a card icon, display text and a list filter.
2. A story can already live in a container (schema, create command, listing, Rust tests). The only working screen path is the Stories list's New Story dialog (a Container select); the container screen has no add-story path. CreateStoryModal already takes an unused containerId prop. A story cannot change container after creation.
3. Both buttons open CreateContainerModal. No recorded reason: history shows an unimplemented placeholder replaced by the container modal (84d25e7).
4. Eight story types, a closed Rust enum: chapter, short-story, scene, episode, poem, outline, treatment, screenplay. Labels in one shared list. Screenplay is a story type in code, a container kind in docs/ui-navigation.md.
5. Containers nest (depth limit 10). One rule: a container holds containers or stories, never both (leaf protection). No rule by kind. Collection differs from series only by icon.
6. Fixed lists: about 9 places for kinds, about 11 for story types; pinned by Contract obligations STORY-SETTINGS-001 and CREATE-STORY-001 and by seven test files. Stored story types outside the enum panic on read (unwrap).
7. A universe has no settings of its own: no column, table or screen. Precedent for kinds as data: element types with a custom variant, app wide.
8. Fences: leaf protection (recorded reason was Git, removed by ADR 002; today only "by design"); container/story separation (ADR 001); story types are content only (STORY-SETTINGS-001); AGENTS.md:143 asks for a proper migration on schema changes.

### Assumptions left (each put to him 12:29)
- A1 (inferred): add-child offering only a container is an unfinished placeholder, not a decision. Only he can say.
- A2: leaf protection's recorded reason (Git) is gone; whether it stands is his, for the design session.
- A3: his "test data, discard" against AGENTS.md:143 "add a proper migration": which holds for this feature.
- A4 (inferred from code, not run): reordering stories inside a container fails. An experiment in the app would confirm.
Delegate's other discoveries (temporary, for the build's brief): update_container accepts any kind string; test_valid_container_types tests a copy; StorySettings starts with 'novel' as StoryType; ContainerCard's child count text never shows.

### Size and blast radius with the evidence in hand (the Shepherd's judgment, put to him)
Smallest version (add a story from inside a container, child type following the kind): no schema change, radius small, size S to M. Configurable kinds per universe: new schema, the closed enum opened, two Contract obligations and seven test files change, size L; migrations.rs is a charter hold either way.

### His rulings, 2026-12-09 12:37 (his words, verified, this pane)
- A1 (was add-child offering only a container intentional): "I don't remember". Left as an accepted assumption: an unfinished placeholder, not a decision (inferred).
- A2 (leaf protection, containers or stories never both): "decided in design session".
- A3 (discard data, against AGENTS.md:143): "discard is fine". For this feature existing data may be discarded on a schema change; migrations.rs stays a charter hold at the PR.
- A4 (reordering stories in a container): "Reordering is broken. I can see the request to the back end returns at 200 with the following message \"Query returned no rows\" and the UI shows a callout with \"Failed to reorder children\" - We can take care of that later". Confirmed by his run in the app (relayed from him); out of this feature, a later fix.

## 3. The design

### What will be built
Statement by the Shepherd, put to him 2026-12-09 13:10; his confirmation goes in a dated line below.
1. Kinds of container are defined once in the app: Novel and Screenplay (works), Series and Collection (groupings). Each kind says what it holds; screens and backend read that definition and the scattered hard-coded lists go.
2. A work holds only its parts: a novel chapters, a screenplay scenes. Inside a work there is one action ("Add chapter", "Add scene"); it creates that story in that container. Nothing else can be put in a work.
3. A grouping holds anything: containers of any kind and stories of any type, together. Inside a grouping: two buttons, "Add story" and "Add container", each with its own choice; children shown as two lists, containers then stories. A series lists Episode and Novel first. Nothing hidden behind "More".
4. The rule "containers or stories, never both" goes for groupings.
5. The story type "screenplay" becomes "script". Existing test data may be discarded.
6. Not in this feature: the way back to the universe list; kinds configured per universe; moving a story to another container.
Open edges put to him 2026-12-09 13:10: reordering chapters inside a work (broken today); whether new screens follow the Ink & Paper skill where today's screen differs.
- His confirmation, 2026-12-09 13:14: "statements is right". Edges, his words: reordering "in"; the look "follow the skill".

### Choices
#### 1. Where do container kinds and child names come from? (put to him 2026-12-09 12:39)
- A. Fixed in code: the kinds stay a fixed list; each gets a built-in child (novel: chapter, series: episode, a new screenplay kind: scene). "Add child" inside a container creates a story of that type. Gives: the smallest change, screens only, no schema change, size S to M. Costs: names stay hard-coded in about twenty places; a new kind is a code change each time.
- B. One definition in the app: kinds, their child name and child type live in one bundled definition the screens and backend read (the way element templates already work). Authors cannot edit it in the app. Gives: one place to add a kind such as screenplay; the hard-coded lists go away; the shape is what per-universe settings would later store. No schema change if children stay within today's eight story types. Size M. Costs: touches the pinned lists and their tests now; authors still cannot invent a kind.
- C. Configured per universe: the author defines a universe's kinds and child names on a new universe settings screen. Gives: his idea as stated; no fixed names at all. Costs: a universe has no settings today (no column, table or screen); story types stop being a closed list (about twenty places, two Contract obligations, seven test files); new schema; size L.
- The Shepherd's recommendation (its own, not his): B. Grounds: the report shows kind changes nothing today and the element templates are a working precedent for kinds as bundled data; C needs universe settings that do not exist; his words the same day, "we probably need to make sure that the basic user experience is well built". Not known: whether authors need to invent kinds in the app for v1.
- His choice, 2026-12-09 12:42: B. His words: "Yeah, I agree on B. That's the middle ground that will have one source of truth for the kinds, which is the right way to write code. Right. And also, if you want to expand and create the config per unit thing, we already have a middle ground, a better design in" (message ends there)

#### 2. What may each kind hold? (put to him 2026-12-09 12:42)
- A. One child per kind, always a story: novel: chapter; series: episode; screenplay: scene; collection: short story. Containers no longer nest.
- B. Each kind lists what it may hold, stories or other containers, the first being the default: novel: chapters; screenplay: scenes; series: episodes, or novels; collection: series, novels, or short stories. "Add child" offers what the kind lists.
- C. Any kind holds anything, as today; the kind only sets the default child and its name.
- The Shepherd's recommendation (its own): B. Grounds: his words in phase 1 (a series of standalone stories like Asterix or 007; a collection as "a bigger thing" holding sagas; "an alternative child"), and the model's own comment in the code ("a series can contain novels, and novels can contain chapters", models/container.rs:12-15, relayed from the report). Not known: whether "an alternative child" meant this.
- His turn, 2026-12-09 12:48, not yet a choice; his words: "Let's think about it from the user perspective, right? How people write things, how people will group things. Of course, a novel has chapters, a screenplay has scenes, but a collection can be a collection of novels, right? Or stories that are not short. There are short stories for our app. But I'm thinking that a story can hold chapters too, right? If it's a longer story. But yeah, we need to draw a line somewhere. But for sure, a collection could be a collection of anything. That's why containers can hold containers, right? And the idea is once you have them, you may want to group them as you want, as wherever you fit your mindset or your body of work. Like, I don't think someone will put a novel inside a novel. But should we enforce or prevent that? Why?"
- The Shepherd's answer to "should we enforce or prevent that? Why?" (2026-12-09 12:48, its own): split kinds in two. Works (novel, screenplay) hold only their parts (chapters, scenes): the reason to enforce is that the app can then offer one clear action ("Add chapter") and treat the work as one cohesive thing; a novel inside a novel is excluded by that, with no special rule. Groupings (series, collection) hold anything, works, stories or other groupings, with no rule: grouping is the author's mindset. A long story with chapters is a work. Put to him as option D (B refined).
- His choice, 2026-12-09 12:51: D. His words: "Yeah, D sounds good". D: works hold only their parts (novel: chapters; screenplay: scenes); groupings (series, collection) hold anything, works, stories or other groupings; series offers episodes and novels first.

#### 3. Leaf protection (decided by choice 2, 2026-12-09 12:51)
Stated to him before his yes on D: "today a container holds either containers or stories, never both [...] D means dropping it for groupings. That is the next choice, and D decides it." So: dropped for groupings; for works it is replaced by "a work holds only its part type". Credited to him only through his yes on D; restated to him 2026-12-09 12:51 for correction. Fence (CN-3): its only recorded reason was Git storage, removed by ADR 002; its pins are rewritten as the new obligations' tests, never deleted. CREATE-STORY-001 (the Container field offers only leaf containers) changes; old and new text go in the agreement.

#### 4. The story type "screenplay", now that screenplay is a kind of container (put to him 2026-12-09 12:51)
- A. Keep both: a screenplay written as one document stays a story type; a screenplay made of scenes is the container. Gives: nothing removed, no change to the eight types or their obligation. Costs: two things called screenplay in the app.
- B. Remove the story type: a screenplay is always a container of scenes. Gives: one meaning. Costs: the closed list of types changes (STORY-SETTINGS-001 and four test files); existing screenplay stories discarded.
- C. Keep the type under another name (for example "script").
- The Shepherd's recommendation (its own): A for this feature. Grounds: the report's count of what the type list pins (question 6); nothing in his words asks for the type to go. Not known: whether two things with one name bother him.
- His choice, 2026-12-09 12:53: C. His words: "I like C". The new name: "script" (his words 2026-12-09 12:55: "script is fine"). It was his to give (asked 2026-12-09 12:53; "script" was only the Shepherd's example). He chose against the Shepherd's recommendation (A) and gave no reason.
- Consequence: the closed list of story types changes (one value renamed); STORY-SETTINGS-001 changes, old and new text go in the agreement; existing data may be discarded (his phase 2 ruling).

#### 5. What the author sees when adding a child (comps being made, 2026-12-09 12:53)
Throwaway mockups: inside a work (one action, "Add chapter"); inside a grouping, three variants of adding and listing. His to compare and reject.
- His choices, 2026-12-09 13:10 (asked as three questions; his words "1. yes 2. B 3. no"): inside a work, "Add chapter" alone is right; inside a grouping, variant B (two buttons, "Add story" and "Add container", two lists); a collection's menu does not hide items behind "More". He was told the Shepherd gave no recommendation (taste). Not answered: whether the build follows the skill where today's screen differs.


### Rejected options, with reasons
- Choice 5: variant A (one grouped menu, two lists), variant C (single ordered list with type labels) and the "first two, then More" menu: not chosen; no reasons given.
- Choice 4, A (keep both screenplays) and B (remove the story type): not chosen; no reason given.
- Choice 2, A (one story child per kind, no nesting), B as first offered (each kind lists allowed children) and C (anything in anything): not chosen; his reasoning: a collection "could be a collection of anything", grouping follows the author's mindset, a novel is one cohesive thing. D came from his words.
- Choice 1, A (fixed in code): not chosen; his reason for B: one source of truth for the kinds.
- Choice 1, C (per universe): not chosen now; his words: B is a middle ground to expand from later.

## 4. Changes after the go-ahead

- 2026-12-10 19:16, correction: in section 2, the ruling of 12:37 that reordering is "out of this feature, a later fix" was superseded the same day by the confirmation of 13:14 ("1. in") and the go-ahead; it stayed in this file by an assembly error. Reordering is in scope (CONTAINER-VIEW-003).
- 2026-12-10 19:16, correction: the evidence counts seven test files pinning the fixed lists; the builder's backbrief found an eighth, `src/features/stories/stores/useStoriesStore.test.ts`.
- 2026-12-10 19:16, rulings on the builder's backbrief, the user's words: clicking "Add chapter" or "Add scene" opens a "dialog asking for a title like the others"; "Add story" and "Add container" open a "dialog iwth field" (the type or kind is a field in the dialog, no dropdown on the button); after creating from inside a container the app will "stay in the container"; "description shouldn't be required". On the Shepherd's recommendations, accepted with "your recommendations on the next two": stored screenplay stories are renamed to script by a migration; changing a container's kind is refused, with a readable reason, when its children would break the new kind's rule.
- 2026-12-10 19:16, a decision the gates forced, the builder's proposal: the one definition of kinds lives on the Rust side as bundled data and is served to the screens by a command, because the mutation tools cannot follow a file shared between `src` and `src-tauri`.
- 2026-12-12, rulings on the review:
  - Old rows that break the work rule: a save that changes neither the kind nor the type goes through, and the story type field shows the saved type. For an older story inside a work whose saved type differs from the work's part, the story type field lists the saved type (selected) plus the work's part.
  - Universe switch while a container is open: the app goes to the new universe's stories list; a child always takes its parent's universe.
  - The Container field when the story type changes: not ruled. Leave the behavior exactly as built.
  - Two sets of add buttons in an empty container: keep both; reword the Contract so it says what the screen does.
  - Public backend modules for the contract tests: accepted. Nothing to change.
  - The label lookup in `ContainerSettings.tsx` when kinds are empty: write the fallback plainly.
  - Established obligations `STORY-SETTINGS-001` and `CREATE-STORY-001`: extend them with named proofs for the Story Type field being disabled when the parent container or kinds fail to load, and for the Container field offering only Standalone without a universe or before kinds load.
- 2026-12-13, ruling on the icon field in the container-kinds definition: kind icons come from the one definition, so the icon component lists no kind ids.
- 2026-12-13, ruling on the universe rule in the Contract: record both halves of the universe rule (switching universes while a container is open goes to the new universe's stories list; a child always takes its parent's universe) in the Public surface section and as notes under `CONTAINER-VIEW-001` and `CONTAINER-VIEW-002`, proven by backend and frontend tests, with no seventh obligation id. (Replaced by the 2026-12-14 ruling below, which keeps the universe rule inside the statements of `CONTAINER-VIEW-001` and `CONTAINER-VIEW-002`.)
- 2026-12-14, rulings on the second review:
  - When something fails that is not a refusal written for the author (a missing row, a database error, an argument the command cannot accept, an internal message), the author sees a general sentence for the action, as on `main` ("Failed to update story settings" and the like). A refusal written for the author still appears word for word.
  - The Public surface line saying Container settings edits a "non-empty description" stays, marked as a known limitation (clearing a description does not persist; not fixed in this pull request).
  - The universe rule stays where it is, inside the statements of `CONTAINER-VIEW-001` and `CONTAINER-VIEW-002`.
  - Older defects outside this feature's changes (partial container deletion on mid-delete failure, stale cards across universe switches after a failed or late load, a saved reorder shown undone when the refresh fails, a creation dialog refusal leaking to the screen behind it, settings not-found states offering no way back, and story creation transaction cleanup on a failed commit) are fixed separately, after this pull request.
- 2026-12-14, tagged error `CommandError` (approved by the owner): the four refusing commands (`create_container`, `update_container`, `create_story`, `update_story`) return a tagged error (`CommandError::Refusal` or `CommandError::Internal`), and screens show a backend message only when it is tagged a refusal. Reason: separating authored refusals from database or internal errors in the wire format lets screens display refusals word for word while falling back to the action's general sentence for internal failures and plain-string Tauri argument rejections without matching message text.
- 2026-12-14, rulings on the third review:
  - The three refusals ("Invalid container type: ...", "Maximum container nesting depth of 10 levels exceeded. Current depth: ...", and "Title too long (max 255 characters)") keep their wording and stay shown word for word.
  - The story versions screen showing raw technical text and the container screen showing "Container not found" for any load failure are fixed later, with the other older defects, not in this pull request.
  - Proof gaps for store string rejections on the four refusable store actions, `create_container` going through its service, whole-alert checks on the two creation dialogs, command-matched store texts and screen proofs for reachable refusals, and the missing container row on a save carrying `containerType` from the settings screen are closed in this pull request. The other internal-failure arms in container and story services (which need an injected database fault) are accepted without proof.
  - The Contract wording on plain-string Tauri argument rejections, the design record and `CONTAINER-KINDS-002` obligation text gaps, the stale `format_repo_error` helper name, and the two impossible scenes in the refusal Contract test are corrected in this pull request.
  - The rule "when something fails that is not a refusal written for the author, the author sees the general sentence for the action" becomes part of the statement of `CONTAINER-KINDS-002`, with no new id.
  - `covers` in `docs/contracts/containers.md` stays as it is in this pull request; what it must list is asked of the method's keeper.
- 2026-12-14, rulings after the third fix round: the refusals that no sequence of clicks in one window reaches keep their screen proofs as stale-state scenes (the container became a work in storage after the screen loaded), said plainly in the test. The general-sentence rule in `CONTAINER-KINDS-002` carries a known-limitation note for the two screens that are fixed later. The remaining proof gaps (a plain-string rejection shown by the Create container dialog or the Container settings screen, the obligation id of the `create_container` command proof, and two store test payloads that would not draw their refusal texts) are accepted.
