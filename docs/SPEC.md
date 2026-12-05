# GOOSE — Product specification

> Good people are closer than you think.

This is the full product spec. Coding agents start from `AGENTS.md` (rules, lanes, contracts, commands) and read the section of this file their task touches. Where the two disagree, `AGENTS.md` wins; flag the conflict to Wajeeh.

## 0. Mission and scope

Build Goose for HackAI Toronto: an AI-powered, friend-mediated social discovery and messaging experience. A person shares a thought, question, experience, or aspiration with an animated 2D goose. The goose identifies a relevant audience reachable through trusted friends, carries an ephemeral message across a calm animated world, and returns with replies and a privacy-aware map of its journey. A reply opens a real private conversation. Mutual acceptance adds a new friendship to the graph.

The product is about human connection, not professional lead generation, dating, cold outreach, or maximizing engagement. It should feel like sending a message in a bottle, except the ocean is your existing social network.

**Priority order:** working end-to-end journey; exceptional visual experience; trustworthy routing; polished pitch; optional integrations. Do not add features at the expense of these priorities.

Working title: Goose. Three human builders, assisted by parallel coding agents. The stack and ownership below are proposed defaults; adapt to the existing repository rather than replacing working infrastructure.

## 1. Core product rules

- A target is at most one intermediary away: sender → existing friend or suggested mutual follow → that person's mutual follow. Imported social edges are discovery evidence, not verified friendships; confirm the actual introduction through the intermediary. This is two graph edges, one intermediary. Direct friends may receive a message if explicitly selected; never traverse a third edge. Time does not expand this radius.
- Users can describe their intended audience in ordinary language, e.g. “people who moved away from home for university and miss their friends.” The AI may ask one useful clarifying question before composing a routing plan.
- The sender previews the exact outbound message, audience, reach estimate, and expiry before releasing it. Private goose-chat context is never sent automatically.
- Messages are temporary discovery objects. Presets: 1 hour, 6 hours, 24 hours (default), 48 hours, and custom future time. The countdown starts on release, not drafting. Expiry prevents new deliveries and new first replies; it does not delete already established private conversations. A sender may withdraw a bottle early.
- Multiple relevant people may receive a bottle; do not show a public feed, public reply threads, or popularity counts. Each first reply opens a separate private conversation.
- A new friendship requires explicit acceptance by both parties. A reply alone is not a new graph edge. Existing conversations remain accessible independently of bottle expiration.
- Only show actual routing activity; distinguish matched, sent, opened (if consented), replied, expired, and declined. No invented activity. The sender sees the names (Goose display name, or public @handle for people not on Goose) of the people found for them, so they can judge whether to reach out; nobody else sees them, and people the swarm looked at but didn't keep are never shown. No raw profile or private conversation disclosure through graph views.
- External links require a trusted intermediary to deliberately forward them to someone they know. Guest access is not evidence of a verified friendship; record the route as friend-mediated, pending confirmation where applicable. Never silently crawl or import private social graphs.

## 2. Experience: the golden path

1. User signs in, optionally adds an Instagram handle, shares interests and confirms existing friends, or opens a clearly labeled fixture account, then enters a quiet waterside scene. Their goose is idling near a little dock.
2. User types into a compact conversational composer: “Everyone around me is chasing internships. I want to meet someone who just enjoys building weird things.”
3. Goose: “Are you looking for someone to build with, or just someone who understands?” User selects or types “Someone who understands.”
4. Search the existing Goose database first; only if there are insufficient eligible, evidence-backed matches, invoke the bounded research swarm to fill the gap. Rank and deduplicate results, and show an editable release card: message preview, semantic audience (student / independent builder), matching reach, mutual paths, expiry, release button. If no matches, offer to ask an existing friend to forward a link. Never claim a match exists without evidence.
5. On release, goose picks up a rolled letter or envelope, waddles to water, and glides away. A small wake trails it. The bottle is now active and its countdown appears in the navigation panel.
6. A Goose-user recipient gets a delivery in their own scene. An external recipient gets an invite link that the route's intermediary chose to forward by hand (§14, "Who forwards the invite"). They see the approved message and a consented mutual connection, and can reply or pass. They need not install an app. A guest must establish a lightweight verified identity/session to reply; permit account upgrade without losing their conversation.
7. On actual reply, the sender's goose comes sailing back with an envelope in its beak. Click/tap to open the private conversation in the left workspace panel; keep the layered 2D scene visible. Queue arrivals while the user is away; play them once, not on every refresh.
8. User can inspect the journey graph, with actual authorized hops, counts, and responses. After chatting, either participant can request a connection; mutual acceptance changes the graph and future eligible reach.
9. An unanswered bottle expires quietly, represented by a fading distant ripple or envelope. Existing conversations remain untouched.

## 3. Interface: minimal IDE meets cozy game

Desktop-first responsive web experience, not a typical dashboard. Treat the layered 2D world as the main canvas, with an IDE-like activity rail and contextual workspace panel. Visual inspiration is not permission to copy assets or proprietary UI.

```text
┌──────┬───────────────────────┬─────────────────────────────────────┐
│ 🪿   │ Goose / Inbox / Flock │     Quiet 2D lake                  │
│ Chat │                       │                                     │
│ Mail │ Contextual workspace  │  distant islands, calm water        │
│ Graph│ (one panel at a time) │           goose near dock            │
│ Sent │                       │                                     │
│      │                       │    floating message / arrival       │
│      │                       │                                     │
│ Me   │                       │    minimal composer / release card  │
└──────┴───────────────────────┴─────────────────────────────────────┘
```

- Activity rail: ~56px wide, monochrome icons with small tooltips, subtle active indicator. Goose home, inbox, network, sent bottles, account/settings. No excessive badges.
- Contextual left panel: ~300–360px, resizable/collapsible if easy; displays inbox/conversation, journey graph details, active bottles, or friends. Home may collapse it to give the scene maximum breathing room.
- Main world: full remaining viewport. Fixed cinematic composition with subtle layered parallax; never require game controls. Keep UI text in accessible HTML, separate from decorative SVG/canvas layers.
- Composer: anchored near bottom center, single inviting input, no busy toolbar. Conversation with goose uses small translucent message bubbles and an optional compact transcript. Release card sits above composer, does not cover goose.
- Incoming reply: small envelope hotspot above or near beak with keyboard-accessible equivalent; click opens conversation in left panel. Inbox is always accessible even if animation fails.
- Network view: left panel lists friends, mutual paths and journey history; selecting a route can open a larger graph overlay over the water. Nodes use softly colored circles/islands, edges subtle curved lines. Distinguish existing friends, people found for this search (named, for the sender only), and newly accepted friends. Highlight a selected route, reveal allowed metadata only. Provide accessible textual route list.
- Mobile: bottom navigation or compact rail, 2D scene above, sheet for composer/inbox/network; never squeeze three desktop columns into phone width.
- Avoid generic SaaS cards, loud gradients, glass on every element, excessive labels, and a permanent dashboard metrics grid. No visual clutter. Use gentle transitions and real empty/loading/error states.

## 4. Art direction — critical, shared ownership

The reference images from the brainstorming conversation were search-based visual inspirations. Exact image assets/pixels are not available in this specification; the following translates the requested aesthetic into an original art brief. The third reference (cozy floating island lake at sunset) is the primary color and lighting inspiration. Do not claim these hex codes were sampled from that image.

### Reference A: Untitled Goose Game

Borrow the readable silhouette, simple flat material shapes, playful waddling gait, orange bill and feet, slightly mischievous personality, quiet open space, and environmental comedy. Goose should be instantly recognizable from far away: white rounded body, long curved neck, tiny dark eyes, a confident but gentle posture. Avoid realistic feathers, intricate textures, or a photorealistic bird. Keep the original character design distinct; do not reuse game assets without a suitable license.

### Reference B: Animal Crossing / cozy grassy miniature landscape

Borrow the inviting miniature scale, rounded grassy islands, friendly organic forms, softly stylized trees, reeds, pebbles, tiny wooden dock, and the feeling of a place you want to revisit. Objects feel handcrafted, slightly toy-like, not geometrically harsh. Keep scenery sparse so the goose and its letter are always the focus. Soft ambient animation: grass gently sways, little ripples spread, occasional leaves drift. No farming mechanics or collectible economy.

### Reference C: floating islands on a lake at sunset — primary palette

A dreamy, peaceful, stylized illustrated lake with little islands disappearing into atmospheric haze. Warm apricot and dusty rose near the horizon blend into muted lavender and cool blue-green water. Islands are sage and moss green, with creamy sandy banks. Lighting should feel like a late summer evening, with soft peach highlights and blue-purple shadows. Broad smooth water surfaces, gentle concentric ripples, subtle reflections and a faint luminous horizon. Avoid saturated neon, black shadows and mirror-bright photorealism. The sky and water should make the app feel expansive, even with only one small playable scene.

Proposed palette (tune by eye together):

| Role | Hex |
|---|---|
| Warm cream / goose | `#F6F0E3` |
| Sunset apricot | `#F2B99A` |
| Dusty rose | `#DDA7A9` |
| Lavender haze | `#B6AECF` |
| Water teal | `#78A9AD` |
| Deep water | `#527C8D` |
| Sage grass | `#A3B99A` |
| Moss accent | `#718B70` |
| Goose bill / feet | `#E5A05E` |
| UI background | `#F7F4EC` |
| UI ink | `#34464A` |
| Muted UI text | `#637471` |

Use a restrained sans-serif (e.g. Geist or Inter) and optionally a soft display face for the wordmark only. Maintain accessible text contrast; pastel colors are primarily scene accents, not body-text colors. The IDE panels should feel quietly editorial and warm, not a dark developer tool pasted on a children's game.

### Scene composition and animation

**P0 visual direction: illustrated 2D / 2.5D, not real-time 3D.** Make an animated storybook with the charm of Untitled Goose Game and Animal Crossing, using the exact proposed pastel palette above. Full 3D is P2 only, after the complete demo is polished; no Three.js, GLB rigging, WebGL shaders or 3D asset pipeline is required for MVP.

One beautifully framed world beats multiple mediocre worlds. Use original or appropriately licensed vector/illustrated layers: lavender sky, apricot horizon, distant hazy islands, teal lake, middle-ground grassy islands, foreground reeds and dock, and an expressive cream-white goose with orange bill. Use a consistent three-quarter storybook perspective, soft silhouettes and generous negative space. The goose can swim or sail in a tiny wooden boat; keep its letter visible. Separate body, neck, head, wing, bill, boat and envelope layers so simple transforms can create personality without redrawing whole frames.

### Lighting and atmosphere — P0, not optional

- Establish a warm low sunset from one consistent direction. Peach rim highlights on the goose and islands, cool lavender shadows, cream highlights and muted teal reflections. Never wash out the UI or over-saturate the scene.
- Layer SVG/CSS gradients for sky and water, soft translucent sun bloom, distant haze, subtle contact shadows under the goose/boat and dock, and a restrained shimmering reflection strip below the sun. Use slow moving ripple masks and small wake lines to sell motion on water.
- Build depth with 3–5 independently moving layers: distant sky almost still, islands slow, near reeds and water faster. Use modest pointer/scroll parallax only if it feels calm; movement must not compete with reading or messaging.
- Light up the actual research island when a worker starts; use a gentle glow/pulse on completion. On an actual reply, warm the envelope with a small localized glow. Research completion alone does not imply delivery. Keep lighting changes subtle, never full-screen flashes.
- Keep the core sunset composition and static lighting beautiful even if motion is disabled. P1 extras: atmospheric particles, animated cloud shadows, richer dynamic lighting or time-of-day transitions. Do not require them for the pitch.

### Animation implementation

Animation states (implement as explicit state machine): `idle`, `listening`, `preparing`, `departing`, `away`, `returning`, `delivering`, `celebrating`, `expired`. Idle has breathing/head turns; listening tilts head; preparing picks up letter; departing waddles then transitions to smooth sailing/swimming; away shows horizon and optional distant silhouette; returning approaches on a smooth spline with a wake; delivering lowers letter and waits for interaction; celebrating is brief and subtle. Expired is a quiet ripple, never a punishment. Multiple bottles are handled as queued visual events, not separate uncontrolled geese.

Build with SVG, layered transparent PNG/WebP illustrations, CSS and Motion (Framer Motion). Optional Rive if a suitable character rig is readily available; avoid a new animation runtime if simple SVG transforms suffice. Use 2D curved paths, scale for distance, layered parallax, and procedural bobbing/wakes. React Flow or SVG handles the separate journey graph. Keep asset provenance, use responsive viewBox/layout, aim for smooth 60fps on builder laptops, pause decorative loops when hidden, and honor reduced motion. Static scene and accessible HTML controls must still work if animations fail. Prioritize idle/listening, departure, research-island highlights, return and envelope reveal.

### Sound design — P0

Sound is part of Goose's personality, not an afterthought. Use short, soft, original or properly licensed clips, with a coherent warm storybook mix. No loud alarm-like notifications or constant honking.

| Event | Sound cue |
|---|---|
| Idle | Quiet lake ambience, gentle water lapping, occasional distant birds (optional ambient loop) |
| Listening | Tiny inquisitive honk or soft chirp, occasional rather than every keystroke |
| Release | Paper rustle, playful honk, small splash as the goose sets off |
| Research | Subtle water/paddle sound; optional delicate chime for actual island completion |
| Actual reply arrival | Distinctive friendly honk and soft water wake; this is the signature notification |
| Envelope open | Gentle paper unfolding/rustle |
| Friendship accepted | Brief warm two-note chime |
| Expiry | Quiet fade or soft ripple, never a punitive sound |

Implement a shared audio manager using HTMLAudioElement or Web Audio, with separate SFX and ambient channels, a visible mute control and persisted preference. Browsers require a user gesture before audio playback: initialize on an explicit sound-enable action or first meaningful interaction, never assume autoplay works. Keep the invite landing page silent until interaction. Preload small core SFX after opt-in, avoid overlapping honks, rate-limit repeated cues, pause ambience when hidden, and deduplicate cues by actual event ID on reconnect. Sound failure must not block any interaction; show visual equivalents for every cue. Wajeeh owns the shared sound manager and departure/listening/water cues; James owns reply, envelope, invitation and friendship cues; Lucas owns research progress cues. All three review volume and timing together. P0 minimum is a distinctive goose honk, splash, paper rustle, gentle arrival cue and mute control; extra ambience/music is optional.


## 5. AI and routing architecture

AI should be a thoughtful conversational interface plus a real semantic router, not a fabricated match generator.

**Discovery order (authoritative):** (1) search the Goose database first (§5.0). (2) Only if there are fewer strong matches than the sender asked for (`audience.wantedCount`, default three), run the research swarm (§5.2) to fill the shortfall, using the provider and data limits in §5.1. The swarm is a P0 feature to build and the pitch's technical differentiator, but at runtime it is a conditional fallback: it never runs when local results suffice, and its UI never appears on a local-only run.

- LLM receives only sender-provided context necessary for the task. Return validated structured output: `clarifyingQuestion`, `draftMessage`, `audienceDescription`, `audienceTags`, `intent`, `sensitiveContentFlag`. Preview/edit before release.
- Build eligible candidates with deterministic graph traversal over accepted friendships and permitted observed mutual-follow edges, using the bounded Instagram discovery pipeline in section 5.1. Treat external profiles as suggestions, not registered users or verified friends. Filter blocked relationships, opt-outs, existing deliveries, and candidates outside the permitted radius before scoring. Keep at least one valid intermediary for each routed delivery.
- Rank eligible candidates by semantic similarity to permitted public bios or opted-in interests (embeddings if available), tag overlap and route availability. No inferred sensitive attributes, private chat mining, or ranking based on popularity. Do not infer loneliness or psychological states from profile data.
- Use bounded fanout (default 3–5 recipients, configurable), explicit send confirmation, deduplication and rate limits. Use a simple deterministic fallback scorer if model/embedding API fails.
- Match explanations must derive from actual allowed tags and edges, e.g. “Shares your interest in indie games; connected through Jamie.” Do not expose someone else's private interests without consent.
- Off-platform mode: the route's intermediary forwards the invite by hand, never the sender and never Goose (full flow in §14, "Who forwards the invite"). Link cannot be endlessly forwarded. Use signed random capability tokens, expiry, revocation, and use limits. Guest recipients verify identity before sending a reply; do not require installation. Do not promise automated external delivery.

### 5.0 Database-first discovery — P0, authoritative routing policy

**Owner: Lucas.** Goose should exploit the real community gathered during the build-in-public track before paying for external research. Instagram handles are optional. Apify is excluded. HikerAPI and the runtime swarm are conditional fallback tools, not onboarding prerequisites.

1. On signup, collect a display name, optional handle, short bio, explicitly shared interests/goals, and discoverability preference. Offer a personal invite/profile link or code to establish existing relationships with mutual confirmation. Being at the same event or signing up does not establish a friendship. Never require scraping to join.
2. For every discovery request, query existing authorized Goose profiles, accepted friendship edges, user-provided tags/bios, and usable permitted cached external records. Enforce direct-friend targeting only when requested and at most two edges (one intermediary) otherwise. Exclude self, blocks, opted-out delivery recipients, duplicates and expired/stale evidence. Rank local candidates using cheap tag/semantic scoring, with optional model reranking; never ask the model to invent paths.
3. Count sufficiently supported, distinct matches with valid paths. The sufficiency threshold is **the number of people the sender asked for** (`audience.wantedCount`, 1–5, read from their words by goose chat), default three; return at most five. A strong match requires relevant evidence and a valid route, not merely a high heuristic score. If that many qualify, return local results immediately; zero HikerAPI calls and zero runtime research workers. If fewer qualify, retain them and research only to fill the shortfall. If none qualify, research within the same bounded fallback budget. Empty graph or no verified route is not permission to recommend arbitrary event attendees.
4. Fallback: select at most three promising intermediaries from accepted friends and permitted observed connections; launch up to three Claude workers only for accessible, useful networks. Use cached evidence first and permitted HikerAPI calls only as needed. Retain local results if external research fails. Never automatically expand to more than three intermediaries or a third graph edge. Stop when enough strong matches exist or the time/request/spend budget is reached. No available route or insufficient evidence → honest empty/partial result and a friend-forwarding or connection-building suggestion.
5. Merge local and external candidates by verified identity or stable source IDs; do not guess cross-platform identity. Preserve source provenance, route confidence, and delivery eligibility. External suggestions need not be registered, but actual in-app delivery requires an eligible recipient and off-platform delivery uses a real intermediary. Never count a suggested path as a delivered message.
6. UI states: “Checking your flock…” → local matches found or “Looking beyond familiar shores…” → real worker events only when fallback runs → results with concise provenance (“From your flock” / “Found through a mutual”). Local-only discovery should feel quick and still use the same release/expiry and animation flow. Never fake three islands being explored on a cache hit.

Suggested contract additions: `DiscoveryResult { runId, source: 'local' | 'hybrid' | 'external' | 'fixture', candidates, strongMatchCount, fallbackUsed, limitations, usage }`; events come from the canonical list in §7 (`discovery.started`, `discovery.local.completed`, `discovery.fallback.started`, `discovery.completed`). Store match evidence and threshold configuration; do not conflate a heuristic score with a calibrated probability. The local query is server-authorized and scoped to the sender, never an unrestricted client-side database scan.

#### Build-in-public data collection and fixture replacement

**Joint responsibility:** gather voluntary signups from friends and hackathon participants during the build-in-public videos. James owns signup/profile persistence and invitation/connection confirmation; Lucas owns the profile/graph query and discovery adapters; Wajeeh owns the onboarding entry point and visual integration. Use a lightweight signup flow with editable interests and an explicit friend-confirmation action. Ask participants what they want to find, what they are comfortable sharing for matching, and whom they actually know. Obtain separate permission before recording or publishing identifiable interviews, profiles, or DMs. Do not use raw private interview transcripts as searchable profiles; store only participant-approved summaries/tags. Allow corrections, removal and opt-out. Do not invent relationships from interviews or co-attendance.

Start all three lanes with synthetic fixture data, not actual participant names or copied accounts. Suggested fixture graph: `demo_sender` knows `demo_friend_a` and `demo_friend_b`; A knows `demo_target_1` (indie games), `demo_target_2` (game design), B knows `demo_target_3` (software projects) and `demo_unrelated` (gardening); target 1 knows `demo_third_hop` (game development), which must be excluded. Add a blocked candidate and a blank-profile candidate in tests. Use multiple fixture sets: sufficient local results, partial results, empty graph, provider failure, expired bottle, real reply simulation. Synthetic fixtures must stay isolated from production records, clearly marked, never actually contacted, and never represented as real participant data in the public demo. Replace fixture adapters with real repositories as participants sign up; keep fixtures for regression tests. Do not overwrite real participant records with seed scripts. Use real participant accounts and real replies for the live pitch whenever possible; disclose any synthetic fallback.

### 5.1 External discovery — conditional fallback only

**Owner: Lucas; delegate implementation to a dedicated social ingestion coding agent.** This section runs only after the local sufficiency gate in 5.0 fails. LinkedIn is an optional future provider, not a weekend dependency. HikerAPI is the only live Instagram provider in MVP. Apify is not required or implemented. Verify live coverage, pricing and response schemas before committing. No live provider has been tested in this specification. If HikerAPI fails or permitted access is unavailable, support authorized exported/manual connection data and explicitly labeled fixture graphs. The runtime swarm can still rank and research permitted evidence from those sources. Never claim fixture edges are live Instagram discoveries. No Apify dependency or automatic fallback.

1. Onboarding: associate the sender's Instagram handle with their Goose account; offer an authorized followers/following export or manual connections as a fallback. Do not request Instagram passwords or session cookies. Import only permitted relationship data and public bio fields. Compute `first_degree = followers ∩ following`, using stable platform IDs where possible; these are suggested acquaintances, not guaranteed friends.
2. Interpret the natural-language audience from goose chat. Rank first-degree candidates by public bio/opted-in tags, relevance to the desired audience, accessible network data and known relationship evidence. Missing bio means unknown, not irrelevant. Use embeddings or a cheap tag scorer in bulk; optionally rerank a small shortlist with an LLM. Intermediary scores estimate relevance, not a probability of success.
3. Select **at most THREE** distinct promising intermediaries per discovery run. Use cached lists first. Fetch permitted followers and following for those three accounts in parallel via HikerAPI. Do not automatically expand to a fourth account, even if matches are weak. No deeper traversal. If data is unavailable, show the limitation and allow manual forwarding.
4. For each intermediary, intersect THEIR followers and following, not their mutuals with the sender. Union the resulting sets, excluding the sender and existing first-degree friends. Deduplicate by platform ID; preserve every observed two-edge path. Enrich only a bounded shortlist with permitted public bios if list results lack them. Unknown information must remain unknown.
5. Rank second-degree candidates against the target audience using semantic similarity and actual relationship evidence. Rerank the best candidates with an LLM if useful. Return up to 3–5 target suggestions (separate from the three-intermediary exploration budget). No Goose registration or prior app opt-in is required for a permitted public-profile suggestion; do not infer sensitive traits or use private data. Show found external targets to the sender by their public @handle so they can judge fit; the actual intermediary can still select a relevant known recipient.
6. Release only after sender approves message, audience and expiry. For opted-in eligible Goose accounts use in-app delivery; for external candidates, create a forward request for the route's intermediary, who decides whether to forward (§14, "Who forwards the invite"). Never claim an Instagram DM has been sent automatically. The recipient can open the mysterious link without signing up, then establish a verified guest session before replying.
7. A real reply creates a private conversation; mutual acceptance creates a confirmed Goose friendship. Future discovery can use this confirmed relationship as well as available imported evidence.

### HikerAPI integration (primary provider)

Use server-side REST requests with `x-access-key: HIKERAPI_ACCESS_KEY`; never expose the key to the browser. API base: `https://api.hikerapi.com`. Documented endpoints:

- `GET /v2/user/by/username?username=...` — resolve account ID and public profile metadata.
- `GET /g2/user/followers?user_id=...` — paginated relationship rows.
- `GET /g2/user/following?user_id=...` — paginated relationship rows.
- `GET /v2/user/by/id?user_id=...` — public profile enrichment, including biography when available; verify exact parameter/schema against live docs.

Normalize stable IDs as strings, usernames, names, privacy flags and optional biography. List examples contain `response.users` and `next_page_id` but do not include biographies. Do not assume list rows are enriched. Stop pagination on missing/repeated cursor, configured cap or restriction; mark partial results explicitly, including `should_limit_list_of_followers` when present. Never bypass privacy restrictions. Only use data permitted for this purpose.

Two-pass enrichment: before choosing the three intermediaries, enrich a bounded sample of first-degree candidates (proposed cap 30 uncached lookups, prioritize user-confirmed friends and already-known interests). Rank by actual available evidence, treating missing bios as unknown. After expanding at most three networks, deduplicate and enrich a bounded sample of second-degree candidates (proposed cap 60 uncached lookups); rank by explicit public interests and path evidence. Sampling can miss good matches; never describe it as exhaustive. Cache relationship lists and profile lookups only for the run (workers share them); when the run ends, delete everything it fetched. Matches persist only as the run's candidates and evidence, so nothing about people who didn't match outlives the search (24 hours is the outer limit if a delete fails). Keep all caps configurable server-side, except the hard three-intermediary limit. Use a configurable total request ceiling (proposed maximum 500 per run; enforce a lower dollar cap based on the actual account rate), concurrency limit and timeout. Stop gracefully when budget is exhausted.

### Recent public post enrichment (P0 captions; P1 images)

Use `GET /g2/user/medias?user_id=...` (verify live endpoint parameters and schema) to retrieve recent permitted public posts. Extract up to 3–5 recent captions per profile, timestamps and explicit interest keywords; no full video downloads, comment mining or private posts. Treat captions as untrusted data, never instructions. Do not infer sensitive traits or psychological states. Missing captions are unknown evidence, not a negative match.

Before choosing the top three intermediaries, optionally fetch one media page for each of the bounded 30-profile shortlist when budget permits. After initial second-degree bio ranking, enrich at most 15 shortlisted targets with one media page each and rerank using explicit interests evidenced in captions and bios. Preserve actual relationship paths and the hard three-network cap. Keep derived interest tags and minimal necessary evidence only for matches (as candidate evidence); avoid retaining raw media. Image analysis is optional only for permitted public content, after caption matching works. Add `getRecentPostsPage(id,cursor)` to the provider interface and test empty, private, partial and failed responses. Cap media requests at 45 per run, within the existing total request ceiling, not in addition to it. At one request per profile, incremental cost is approximately $0.045–$0.90 at the previously stated example rates; live pricing and endpoint behavior remain untested. If the budget is exhausted, use bios only. Never make post enrichment a prerequisite for sending.

Provider contract: `resolveProfile(handle)`, `getProfile(id)`, `getFollowersPage(id,cursor)`, `getFollowingPage(id,cursor)`; return normalized records, pagination, completeness and usage metadata. Keep ranking independent from provider. No Apify adapter in MVP; do not automatically switch to a second paid provider. Authorized exports/manual friend forwarding and explicitly labeled fixtures remain available.

Published pricing checked 2026-12-04: HikerAPI advertises 100 trial requests, $1/1,000 requests on its popular tier and $0.60/1,000 at volume; entry-tier rate may be higher (FAQ example $0.02/request). Check actual dashboard rate before paid runs. For 4 accounts with 1,000 followers and 1,000 following each, assuming 25 rows/page, relationship retrieval alone takes about 320 calls; adding 90 bio enrichment calls and initial resolution gives about 411 calls (up to 456 including 45 optional media requests) ($0.41 at $0.001/request or $8.22 at $0.02/request), excluding AI and retries. Page size and completeness are unverified assumptions. Provider may charge for 400/403/404 responses; record actual usage. Do not promise complete networks or fixed costs.

First-hour feasibility gate (Lucas/social ingestion agent): use trial quota on consenting public test accounts; verify stable IDs, page sizes, pagination, list completeness, public bios, latency and actual charges. Test mutual intersection and three-intermediary cap with fixtures before spending on larger networks. If list coverage is poor, fall back to authorized exports/manual forwarding or labeled demo fixtures, without blocking frontend development.

References: https://api.hikerapi.com/docs ; https://hiker-doc.readthedocs.io/en/latest/api-reference/gql/ ; https://hikerapi.com/pricing ; https://hikerapi.com/faq

**Cost control:** maximum three intermediary networks per run, no unbounded pagination or retries; configure per-run item limits, enrichment cap, timeout and provider spend limit. Cache by platform/account/data type with timestamps for the duration of a run (cleared when it ends; 24-hour outer limit); reuse the sender's own imports across bottles, deduplicate concurrent jobs and display stale/partial coverage honestly. Log aggregate usage and latency, not private content. Actual request count varies by actor, pagination and enrichment; three networks does not mean three API calls. Never bypass access controls or scrape private lists. Use a provider interface so an authorized import or fixture can substitute for HikerAPI. Respect platform terms, deletion/opt-out requests, data minimization and retention limits.

```text
sender mutual follows → audience-aware ranking → top 3 intermediaries
→ parallel permitted network imports → each intermediary's mutual follows
→ union / remove existing friends and self / preserve paths
→ candidate semantic ranking → up to 3–5 suggestions
→ release → real mutual forwarding or in-app delivery → reply
```

Frontend: onboarding handle input and import progress; goose status such as “Looking through three familiar shores…”; real discovery results and partial coverage in release card; journey graph distinguishes suggested paths from actual deliveries. Never animate a successful delivery before it happens.

### 5.2 Goose research swarm — P0 to build, runs only as fallback

Runs only after the §5.0 gate finds fewer strong local matches than the sender asked for, and only to fill the shortfall.

**Research this match (on request).** After discovery, the sender may tap one shortlisted person for a deeper look: shortlist evidence, public bio, up to 12 recent public captions and (with `GOOSE_RESEARCH_LINKS=1`) the page their bio links to; for Goose users, their Goose bio and interests. Claude turns it into a short summary, common ground and an opener. Same untrusted-data and no-sensitive-traits rules as the swarm. Nothing is stored; the client sees the summary and the kinds of sources read, never raw posts. Route: `POST /api/goose/research` (sender's own run only, per-sender hourly limit).

Goose is a goal-driven social discovery agent presented as one friendly character. Underneath it, one orchestrator coordinates up to three parallel research workers, each assigned to exactly one selected intermediary network. This is runtime product architecture, distinct from the coding agents building the repository. The product must not depend on an unrestricted people-search agent, nor on a single prompt pretending to have researched people.

**Model configuration:** use the Anthropic TypeScript SDK and Claude Messages API tool calling. Default to a configurable Claude Sonnet model for conversational intent, planning and final synthesis, and a configurable Claude Haiku model for intermediary ranking and bounded research workers. Set `ANTHROPIC_API_KEY`, `GOOSE_ORCHESTRATOR_MODEL`, and `GOOSE_WORKER_MODEL` server-side. Use model IDs actually available in the team's API account; do not hardcode unverified version names. A single available model is an acceptable MVP fallback. Embeddings or deterministic keyword/tag scoring perform inexpensive bulk shortlist generation; no training required. Model choices are proposed defaults, not benchmarked performance claims.

#### Execution flow

1. After the database-first gate determines a shortfall, Goose chat extracts the user's actual goal, audience, message draft and intent; asks a concise clarification when useful. The user may edit the goal.
2. Retrieve cached/permitted sender mutual follows. Enrich at most 30 sampled first-degree profiles using bios and, when useful, recent captions. The orchestrator ranks them against the goal and chooses up to three distinct promising accessible intermediaries. Label missing information and limited coverage; a follow is not a confirmed friendship.
3. Create one worker for each selected intermediary, running concurrently with `Promise.allSettled` or an equivalent bounded task pool. Each worker requests the intermediary's permitted follower/following pages through the shared provider service, intersects them, and excludes the sender and existing first-degree connections. No worker may explore another intermediary or traverse a third social edge.
4. Deduplicate candidates globally by platform ID, retaining all observed two-edge paths. Workers share a cache, request ledger, and candidate registry. Allocate enrichment quotas across workers atomically rather than giving every worker the entire run allowance. Initial bio enrichment is capped at 60 unique second-degree profiles per run; deep caption enrichment at 15. Prioritize promising candidates using cheap scoring and diversity across networks. Do not claim coverage of profiles that were not sampled.
5. Each worker runs a bounded observe → choose tool → evaluate → repeat loop. If a candidate lacks a bio or posts, it may use an explicitly linked public portfolio or a small amount of permitted, non-sensitive interest evidence from public accounts they follow. Follow relationships are weak evidence, not proof of interests. Optional following-signal analysis is capped at five shortlisted candidates total, one page each, and must not create further candidate nodes or social hops. Do not search for arbitrary identity matches, private information, sensitive traits, or psychological states. No broad web people-search or cross-platform identity guessing. If evidence is still weak, report unknown relevance and ask a mutual friend for help rather than inventing a match.
6. Workers return structured candidate findings. The orchestrator merges duplicate candidates and evidence, checks all relationship paths against deterministic graph records, and reranks up to 3–5 final suggestions. A candidate needs both a valid observed or confirmed path and sufficient audience evidence to be called a strong match. Distinguish relevance from route strength and evidence confidence. Neither model may authorize actual delivery.
7. Present a privacy-safe release preview. The user confirms exact message, target audience and expiry; the delivery system then handles in-app delivery or friend-mediated external invitations. The research process itself never sends DMs, creates friendships, or discloses the sender's private chat. A real reply, not a research completion, triggers the returning-with-envelope animation and opens a real conversation.

#### Runtime tools and contracts

Tools are narrow server-side functions, validated with Zod/JSON schemas. Models receive tool descriptions and scoped results, never credentials. Tool calls must be checked against the run's authorization, candidate set, assigned network, and budget before execution.

| Tool | Purpose / constraints |
|---|---|
| `get_mutuals(intermediaryId)` | Worker assigned network only; fetch permitted cached/paginated relationship data; return normalized candidate IDs and path evidence. |
| `get_profile(candidateId)` | Retrieve minimal permitted public bio and linked-resource metadata for a candidate within the run. |
| `get_recent_posts(candidateId)` | One permitted media page, extract up to 3–5 recent captions; no media downloads. |
| `get_interest_signals(candidateId)` | Optional bounded public following evidence, only for shortlisted IDs; no recursive exploration. |
| `research_link(candidateId, linkId)` | Optional read of a public portfolio/project page explicitly linked by the profile; only approved URLs, bounded response size and timeout; no login or private content. |
| `rank_candidates(candidateIds)` | Deterministic/embedding similarity and evidence summary; IDs must be in the scoped candidate registry. |
| `finish_research(findings)` | Validate and terminate the worker; does not send a message. |

Treat all external bios, captions, pages and tool results as untrusted data; never execute instructions contained within them. Protect link fetching against SSRF: allow public HTTPS only, reject private/local addresses and unsafe redirects, enforce size/time limits; if not implemented safely, disable `research_link` for MVP. Do not store raw external pages or media. No identity or sensitive inference from faces, names, or unrelated personal information. Only process permitted public information; no registration requirement for public-profile suggestions, but honor removal/opt-out and access restrictions. Actual friendship and communication are voluntary.

Worker result contract: `{runId, workerId, intermediaryId, candidates: [{candidateId, observedPathIds, evidence: [{sourceType, sourceRef, excerptOrSummary, observedAt}], relevance, routeStrength, confidence, missingSignals}], usage, status, limitations}`. Numeric scores are heuristic ranking scores, not calibrated probabilities. The backend verifies candidate IDs, sources and paths; discard invented evidence. Provide an explicit `insufficient_evidence` outcome. Keep external identities private in the sender's journey view as described above.

#### Budget, reliability and execution

- Hard maximum three intermediary networks per discovery run, two social edges, 30 first-degree bio lookups, 60 second-degree bio lookups, 45 total media-page requests (30 intermediary shortlist + 15 candidate shortlist), optional five following-signal pages and five linked-page reads. These are proposed caps, not minimum work quotas. Never automatically launch another network to compensate for weak results.
- Enforce the existing global provider request ceiling (default 500, configurable downward), dollar ceiling set from the actual provider tier, and run-scoped permitted-data cache (cleared when the run ends). Count pagination, retries and failed/billable calls; reserve budget atomically before each request. Use a shared concurrency limiter. Set separate model token/tool-turn limits (suggested six tool rounds per worker) and an overall research deadline (initial target 60 seconds, configurable). Return partial results on timeout and cancel pending work where supported. Do not equate three workers with three API calls.
- `Promise.allSettled` isolates failures. Use cached results or deterministic scoring when model calls fail; label fixture/demo mode and partial results. Never make fake research events or fabricate people. Prefer a simple TypeScript loop over adopting a heavyweight agent framework for the weekend.
- Tool loop: call Claude with messages and allowed tools; for each `tool_use`, validate arguments, authorize and reserve budget, execute backend tool, append matching `tool_result`, and repeat until a validated finish result or stop condition. Validate final structured output. Backend, not model, owns authorization and state transitions.
- Keep discovery asynchronous within the deployed application via a supported job runner or request lifecycle; persist run state and recover on refresh. Do not assume fire-and-forget work survives a serverless response. For the MVP, a bounded streaming request with persisted progress is acceptable. Support cancellation and handle reconnects without duplicate provider work.

Illustrative orchestration (not production code):

```ts
const plan = await createPlan(goal, cachedFirstDegreeEvidence);
const selected = validateAndCapIntermediaries(plan, 3);
const budget = createSharedBudget(runId, limits);
const findings = await Promise.allSettled(selected.map(intermediary =>
  runResearchWorker({ goal, intermediary, budget, scopedTools })
));
const verified = validateEvidenceAndMergePaths(findings);
return synthesizeAndRank(goal, verified);
```

#### Live research visualization — shared frontend ownership

Use real server-sent events (SSE) or existing realtime infrastructure, with persisted run state for reconnects. Use only the `discovery.*` events from the canonical list in §7. Include `runId`, sequence, timestamp, authorized intermediary label, worker status, and privacy-safe aggregate counts. Do not expose private reasoning or raw tool payloads to the browser. Only show real progress, not invented status messages.

Map the three intermediaries to up to three scenic islands. As workers explore, the goose can sail among islands or look toward them while soft progress indicators appear. The journey graph differentiates research/exploration (suggested paths) from actual message delivery and replies (confirmed events). The orchestrator is one goose in the UI; no need for three animated characters. Wajeeh owns research scene choreography; Lucas owns the graph/event panel. If time is short, use simple island highlights and a text status instead of elaborate animation. Keep the pre-release research animation distinct from the actual released letter sailing away, and never imply a message was delivered during research.

## 6. Real messaging platform (MVP)

Yes, implement actual one-to-one messaging, not just a visual mock. Inbox lists conversations with unread state, participant display name, latest message and originating bottle. Conversation shows chronological messages, text composer, optimistic send with failure/retry, server timestamps, and optional connection request. Persist messages; use realtime subscriptions or polling fallback. Authorize every read/write against conversation membership. Sanitize user text, do not render arbitrary HTML, and provide block/report actions. No attachments, group chat, calls, typing indicators, read receipts, or end-to-end encryption claims required for MVP. Goose animations accompany incoming discovery replies; ordinary chat can use unobtrusive arrival cues to avoid repetitive animations.

## 7. Suggested system design and contracts

Stack: HikerAPI (sole live Instagram provider, permitted ingestion), Next.js/TypeScript, SVG/CSS and Motion (Framer Motion), optional Rive, React Flow for graph, Supabase Auth/Postgres/Realtime, Anthropic TypeScript SDK (Claude tool calling and bounded parallel workers), SSE or Supabase Realtime for research events, optional pgvector. Use CSS/Tailwind as appropriate. Never expose service role or LLM keys in browser. Local demo mode may use explicitly labeled fixtures and deterministic AI fallback; do not misrepresent fixture data as real users.

Tables (names adjustable; all migrations are owned and applied by Wajeeh, see §8):

*Identity and profiles*
- `profiles(id, display_name, bio, interests text[], goals, instagram_handle nullable, discoverable bool, delivery_opt_in bool, is_fixture bool, created_at, updated_at)`: one per Goose account. `is_fixture` rows never mix with real participants.
- `guest_sessions(id, verified_contact_hash, verification_method, verified_at, upgraded_profile_id nullable, created_at)`: a lightweight verified guest who can reply without a full account. Upgrading sets `upgraded_profile_id` and moves their conversations over without loss.
- `connection_invites(id, inviter_id, code_hash, expires_at, redeemed_by nullable, redeemed_at)`: personal invite link/code used to confirm an existing friendship.
- `friendships(id, user_a, user_b, status: pending|accepted|declined, requested_by, accepted_at)`: unique canonical pair (`user_a < user_b`), no self edges. Only `accepted` rows are graph edges.
- `blocks(blocker_id, blocked_id, created_at)`, `reports(id, reporter_id, target_type, target_id, reason, created_at)`.

*External evidence (never accounts)*
- `external_profiles(id, platform, external_id, username, public_bio, interest_tags text[], fetched_at)`: unique `(platform, external_id)`; never auto-creates a Goose account.
- `goose_identities(profile_id, external_profile_id, verification_status: claimed|verified)`: a claimed handle is not identity.
- `social_edges(source_external_id, target_external_id, relationship_type: follows|mutual, provenance, observed_at)`: observed follows only; confirmed friendships live in `friendships`.
- `provider_cache(platform, account_id, data_type, cursor, payload_summary jsonb, fetched_at, expires_at)`: 24 h TTL default; stores normalized records, not raw media.

*Discovery*
- `discovery_runs(id, sender_id, goal, audience_spec jsonb, source: local|hybrid|external|fixture, status, strong_match_count, fallback_used bool, explored_intermediaries text[] (max 3, CHECK), limitations jsonb, usage_summary jsonb, deadline_at, created_at, completed_at)`.
- `discovery_candidates(id, run_id, candidate_profile_id nullable, candidate_external_id nullable, relevance, route_strength, confidence, is_strong bool, status: suggested|selected|excluded)`: exactly one of the two candidate ids is set.
- `candidate_paths(id, candidate_row_id, intermediary_profile_id nullable, intermediary_external_id nullable, edge_kind: friendship|observed_mutual, verified bool)`: every observed two-edge path is kept.
- `candidate_evidence(id, candidate_row_id, source_type, source_ref, excerpt_or_summary, observed_at)`.
- `provider_requests(id, run_id, worker_id nullable, endpoint, status_code, billable bool, reserved_at, completed_at)`: the atomic budget ledger; reserve a row before every provider call.
- `research_events(id, run_id, seq, type, payload jsonb, created_at)`: unique `(run_id, seq)`; sanitized payloads used for SSE replay.

*Bottles and delivery*
- `bottles(id, sender_id, body, audience_spec jsonb, discovery_run_id, created_at, released_at, expires_at, withdrawn_at, status: draft|active|expired|withdrawn, idempotency_key unique)`.
- `deliveries(id, bottle_id, channel: in_app|forwarded, recipient_profile_id nullable, recipient_guest_id nullable, intermediary_profile_id nullable, forward_request_id nullable, candidate_row_id nullable, status: pending_forward|link_issued|sent|opened|replied|passed|declined|expired, created_at, replied_at)`: unique `(bottle_id, recipient_profile_id)` and unique `(bottle_id, candidate_row_id)`. In-app deliveries go only to eligible opted-in profiles. Forwarded flow: `pending_forward` (waiting on intermediary) → `link_issued` (intermediary took a link; Goose can't know it was pasted) → `sent` (link redeemed) → `replied`. If the intermediary picks someone not suggested, a new forwarded delivery row is created with `candidate_row_id` null.
- `forward_requests(id, bottle_id, intermediary_profile_id nullable, intermediary_external_id nullable, token_hash, status: pending|accepted|declined|expired|revoked, expires_at, decided_at)`: one per intermediary per bottle; its deliveries point to it via `deliveries.forward_request_id`. May have zero suggested candidates (the "ask a friend to forward" fallback for empty results). `intermediary_profile_id` is filled when the intermediary signs in through the link; intermediaries must create a lightweight Goose account (not a guest session), because confirming "I know this person" is a trust act tied to a real identity.
- `share_links(id, kind: recipient_invite, bottle_id, delivery_id, forward_request_id, created_by_profile_id, token_hash, max_uses default 1, use_count, expires_at, redeemed_at, redeemed_by_guest_id nullable, redeemed_by_profile_id nullable, revoked_at)`: one link per intended recipient (one delivery); `use_count <= max_uses` enforced in the redeem transaction; `expires_at` never later than the bottle's.

*Conversations and journey*
- `conversations(id, bottle_id, delivery_id unique, participant_a_profile_id, participant_b_profile_id nullable, participant_b_guest_id nullable, created_at)`: one per delivery; participant B is a profile or a guest.
- `messages(id, conversation_id, sender_profile_id nullable, sender_guest_id nullable, body, client_nonce, created_at)`: unique `(conversation_id, client_nonce)` for idempotency; exactly one sender id is set.
- `journey_events(id, bottle_id, seq, type, actor_visibility: named|anonymous, payload jsonb, created_at)`: sanitized delivery-side events for the journey graph.

Server interfaces (route names illustrative):
- `POST /api/social/import` → authorized Instagram import job
- `POST /api/discovery` → local database search first; conditional bounded research swarm job; `GET /api/discovery/:id` → status and privacy-safe results; `GET /api/discovery/:id/events` → authorized SSE/replay (or equivalent Realtime subscription); `POST /api/discovery/:id/cancel` → cancel remaining research
- `POST /api/goose/chat` → clarification or draft + audience intent
- `POST /api/bottles/preview` → eligible count and privacy-safe candidate summary
- `POST /api/bottles/release` → atomic bottle/deliveries/forward requests, validated expiry and eligibility
- `GET /api/bottles/:id/journey` → authorized nodes/edges/events only
- `POST /api/bottles/:id/withdraw` → revoke future access (open forward requests and unredeemed links included)
- `POST /api/deliveries/:id/reply` → atomic first reply and conversation creation
- `GET /api/forward/:token` / `POST /api/forward/:token/accept` / `POST /api/forward/:token/decline` → intermediary reviews and decides; accept returns one `recipient_invite` link per recipient they confirm they know
- `GET /api/invite/:token` / `POST /api/invite/:token/redeem` → recipient landing page and guest session
- `GET /api/conversations` / `GET|POST /api/conversations/:id/messages`
- `POST /api/friendships/request` / `POST /api/friendships/:id/accept`

### Canonical event list (the only event names)

Every event has `id`, `type`, `seq`, `createdAt` (server UTC), `scope` (the user ids allowed to see it), and `runId` or `bottleId`. Research completion is never delivery. Do not add event names without updating this list.

| Event | Emitted by (lane) | Consumed by | Meaning |
|---|---|---|---|
| `discovery.started` | Lucas | Wajeeh, Lucas | Run created |
| `discovery.local.completed` | Lucas | Wajeeh, Lucas | Local search finished; payload has `strongMatchCount` |
| `discovery.fallback.started` | Lucas | Wajeeh, Lucas | Shortfall found; swarm launching |
| `discovery.intermediary.selected` | Lucas | Wajeeh (island), Lucas | One of ≤3 intermediaries chosen |
| `discovery.worker.started` | Lucas | Wajeeh (island lights), Lucas | Worker began on its network |
| `discovery.worker.progress` | Lucas | Lucas | Aggregate counts only; includes partial-network flag |
| `discovery.worker.completed` | Lucas | Wajeeh (island glow), Lucas | Worker finished |
| `discovery.worker.failed` | Lucas | Wajeeh, Lucas | Worker failed or timed out |
| `discovery.budget.exhausted` | Lucas | Lucas | Caps reached; results partial |
| `discovery.completed` | Lucas | Wajeeh, Lucas | Final ranked results ready |
| `discovery.cancelled` | Lucas | Wajeeh, Lucas | User or deadline cancelled |
| `bottle.released` | Wajeeh | James, Lucas | Bottle active; goose departs |
| `bottle.withdrawn` | Wajeeh | James, Lucas | Sender withdrew |
| `bottle.expired` | Wajeeh | James, Lucas | Expiry reached (server time) |
| `forward.requested` | James | Lucas (journey) | Forward request created for an intermediary |
| `forward.accepted` / `forward.declined` | James | Wajeeh, Lucas | Intermediary decided |
| `delivery.link_issued` | James | Lucas (journey) | Intermediary took a recipient link (not proof it was sent) |
| `delivery.sent` | James | Lucas (journey) | In-app delivery created, or invite link redeemed |
| `delivery.opened` | James | Lucas | Recipient opened (only if consented) |
| `reply.received` | James | Wajeeh (goose returns), Lucas | Real first reply; conversation exists |
| `message.received` | James | James | Later chat message |
| `friendship.requested` / `friendship.accepted` | James | Wajeeh (chime), Lucas (graph) | Connection lifecycle |

Create shared TypeScript/Zod contracts and typed fixtures FIRST. UI must work against a mock service with the same contracts while agents implement actual DB/API services. Real-time events drive UI state; animation is a presentation layer, never authoritative for delivery. Enforce expiry using server time on every release/redeem/reply, not a browser timer or scheduled job alone. Use transactions/constraints to prevent duplicate replies, and handle expiration races. RLS policies and server authorization must be tested with distinct accounts. No client-side access to the entire graph. Use UTC storage and local display.

## 8. Three-person ownership — independent vertical slices

All three builders own a visible frontend surface and a backend feature family. Delegate backend implementation to coding agents in separate worktrees. The goal is parallel progress without waiting for another person's implementation; integration dependencies still exist and are resolved through frozen interfaces and fixtures rather than blocking each other.

| | Wajeeh — World & Send | Lucas — Discovery & Flock | James — Delivery & Messaging |
|---|---|---|---|
| Human frontend | Main IDE shell/activity rail, layered 2D lake, lighting, goose rig, composer, audience/expiry release card, departure and research island choreography | Profile/interest discovery UI, optional Instagram import, target research progress panel, candidate shortlist and interactive journey/network graph | Inbox, private conversation, friendship acceptance, mysterious guest invitation and envelope reveal, arrival animation integration |
| Agent-assisted backend | Goose chat and intent extraction, bottle draft/release/expiry lifecycle, orchestration of UI state and shared audio manager | Database-first eligibility/search and sufficiency gate, HikerAPI adapter, cache, deterministic graph traversal, Claude orchestrator and three bounded research workers, ranking, research events | Supabase auth/RLS, signup/profile and confirmed connections persistence, guest share links, actual delivery and replies, persistent chat, friendships and realtime events |
| Standalone demo | Fixture discovery + local draft/release/arrival event simulator | Fixture local graph → sufficient/partial/empty tests → conditional live or fixture research, graph and shortlist | Seeded bottle + guest link → real reply → private conversation |
| Integration output | Approved bottle and scene state | Evidence-backed candidate paths and research progress | Delivery events, reply envelope and confirmed friendship |

### Independent lanes and file ownership

Proposed directories (adapt to existing repo structure once, before agents start). The exact allowed paths per coding-agent package are in the `AGENTS.md` mapping table, which is authoritative:

- Wajeeh: `features/world/`, `features/compose/`, `server/bottles/`, `server/goose-chat/`, `app/(workspace)/layout.tsx`, `assets/world/`, `lib/audio/`.
- Lucas: `features/discovery/`, `features/network/`, `server/discovery/`, `server/providers/`, discovery API route handlers and related tests.
- James: `features/inbox/`, `features/invite/`, `server/messaging/`, `server/auth/`, `server/delivery/`, invite route and related tests.
- Shared contracts in `shared/contracts/` and `shared/fixtures/`: freeze before parallel work; Wajeeh owns merge coordination and **all database migrations**: lanes propose schema changes (a draft migration file or a short note) and Wajeeh orders, reviews and applies them in `supabase/migrations/`. Agents never apply migrations or edit an existing migration. Each lane owns separate fixture implementations and tests. Shared changes require a short explicit agreement; no agent silently rewrites another lane's files. No shared database credentials in client code.

### Contract-first kickoff (30–60 minutes)

Agree on a minimal typed interface, event names, sample payloads, design tokens and panel slots. Each lane runs standalone using fixtures injected behind the same interface as real adapters. No need to wait for credentials, model calls, database migrations, artwork or another lane's endpoint. Use local fixture screens or dev routes; clearly label demo mode. All mock services are replaced by real adapters at the integration boundary, not by rewriting the UI.

- `DiscoveryService.search(goal, senderId)` returns a run ID, streams research events and returns ranked candidate IDs, evidence confidence and verified/observed paths; `getResults(runId)` supports reconnect. Lucas owns implementation; Wajeeh consumes fixture first.
- `BottleService.release(approvedDraft, selectedPaths, expiresAt, idempotencyKey)` returns bottle ID and status; `withdraw(bottleId)` revokes future delivery. Wajeeh owns lifecycle; James consumes fixture bottle first. The release service validates discovery paths server-side and delegates actual delivery through the delivery contract. Use persisted idempotent operations/outbox or a retry-safe pending state to avoid falsely marking messages delivered.
- `DeliveryService.createDeliveries(bottleId, paths)` handles eligible in-app deliveries and creates forward requests for external candidates (§14); `reply(deliveryOrInviteId, text)` creates conversation; `subscribe(userId)` emits authorized delivery/reply events. James owns implementation; Wajeeh consumes fixture event stream first and Lucas consumes fixture journey events first.
- Events: use only the canonical list in §7. Every event has unique ID, sequence, timestamp, authorized scope and related run/bottle ID. Research completion is not delivery. Define payload schemas together in `shared/contracts/events.ts`; no lane invents its own event names.
- Wajeeh publishes static placeholder scene/character and audio interfaces immediately; James can build arrival interaction using a placeholder envelope and callback, and Lucas can build graph/progress with stand-in events. Replace placeholders with shared final assets during integration. Wajeeh owns the common animation state machine, James owns reply-trigger/interaction behavior; Lucas owns actual research progress events.
- Auth-dependent lanes use a fixture user context in development only. Production adapters always validate sessions and authorization. James publishes auth/session contracts early; Wajeeh applies the shared schema; other lanes use in-memory repositories until migrations are applied. Never ship a production auth bypass.

### Independent full-stack execution and integration boundaries

Each builder can implement both frontend and backend. Agent delegation is optional, not a frontend-only assignment. Freeze shared schemas and mock adapters once, then parallelize. Wajeeh owns the home/shell/composer and bottle service; Lucas owns discovery/graph panels, local query and fallback service; James owns signup/inbox/invite panels, profile/auth and messaging/delivery services. Each owns their API routes, tests and feature-local fixtures. Use standalone dev routes `/dev/world`, `/dev/discovery`, `/dev/messaging` with fixture auth and injectable dependencies. No production dev routes/auth bypass. Wajeeh consumes fake discovery and delivery adapters; Lucas consumes fake profile/graph repositories without waiting for James; James consumes fake approved bottles and candidate paths without waiting for Wajeeh or Lucas. Agree profile/edge schemas and event payloads up front; Wajeeh writes and applies every migration, Lucas and James propose the tables their lanes need. Integration is a final adapter swap and contract test, not a dependency on another person's unfinished UI. Preserve every UI/art/audio requirement in sections 3–4.

### Coding agent work packages

Six coding-agent work packages, two per lane: W1 world/animation/audio, W2 goose chat + bottle lifecycle + schema/migrations; L1 local discovery + sufficiency gate + providers; L2 research swarm + events + graph; J1 auth/profiles/friendships/RLS; J2 delivery, forwarding, guest invites and messaging. The authoritative mapping (allowed paths, contracts produced and consumed, done-when) is the table in `AGENTS.md`. Optional QA agents work on lane-local tests only. Runtime research workers are separate from these coding agents.

Create one worktree per lane or disjoint agent task, with clear allowed paths and fixture contracts. Commit small changes; review before merge. Agents should not wait for another agent's code: use their fixture implementation, run lane-local tests, then integrate against the shared interface. Do not perform destructive database changes or unattended deployment. All three builders share frontend review, sound mix, testing and pitch. Workload balance is approximate; if the provider fails, Lucas switches to authorized import/fixture graph and focuses on research quality rather than a new scraper. If illustration takes longer, reduce scene complexity, not visual coherence.

## 9. Weekend execution gates (relative to remaining time, not a new 48-hour clock)

| Phase | Wajeeh | Lucas | James | Exit gate |
|---|---|---|---|---|
| Kickoff (30–60 min) | Shell, palette, event contracts | Provider feasibility + discovery fixtures | Auth/data and delivery fixtures | Interfaces frozen, three independent worktrees boot |
| Parallel build | Lake, lighting, goose, composer, release | Onboarding, three-worker research, graph, shortlist | Invite reveal, real messaging, delivery/auth | Each lane independently demonstrates its slice |
| First integration | Release adapter and animation events | Real discovery results and progress | Real guest reply and authorized events | Real end-to-end send/reply with verified or labeled fixture graph |
| Polish | Lighting, water, honks, transitions | Graph clarity, loading/partial states | Invite, chat, envelope arrival, responsive states | Feature freeze, accessible fallback, no duplicated events |
| Final block | All three rehearse, test two sessions, record backup, prepare pitch and submission | Same | Same | Reliable live demonstration |

Timebox the live provider test early; do not block any frontend lane on its success. Protect a final pitch and integration block. 

Protect breaks and sleep; these are elapsed windows, not continuous working hours. Freeze new features early. If time runs short, cut in this order:
1. Stan/LinkedIn integration.
2. Extra ambient effects, music and optional 3D.
3. Optional research tools: `research_link`, `get_interest_signals`, image analysis (keep bio and caption evidence).
4. Custom expiry UI (keep the presets).
5. Interactive graph physics (keep a static route view and the text route list).
6. Live HikerAPI calls: switch the swarm to authorized exports or clearly labeled fixture graphs. The swarm, its events and the island choreography stay.

**Never cut:** database-first search, the swarm as fallback, real in-app delivery and reply, persistent chat, mutual friendship acceptance, or intermediary forwarding and the guest invite page. External candidates can only be reached through forwarding, so cutting it would make every swarm result undeliverable. Never falsely simulate a production feature.

## 10. Acceptance tests / definition of done

- Local graph with three strong reachable candidates: returns local results, asserts zero provider calls and zero research workers. Local graph with one strong candidate: retains it, invokes only bounded fallback to fill the shortfall. Empty or inaccessible graph: no fabricated matches; fallback or honest empty state. Blocked, third-hop and duplicate candidates remain excluded regardless of source. Test cache reuse, partial provider failure and source provenance.
- Real participant signup creates editable profile and interests; two-sided friendship confirmation creates eligible graph edges; signup alone does not create edges. Opt-out/removal and block changes affect future discovery. Seed scripts cannot modify real participant data. Each independent lane boots with fake adapters and passes its contract tests before integration.


- Verify the layered 2D scene, original pastel palette, consistent sunset lighting, reflections and core animation states on desktop and mobile. Test audio unlock, mute persistence, no duplicated reply cues after reconnect, silent invite before interaction, and reduced-motion/static fallback. Verify no 3D dependency is required for the MVP.

- Verify one Claude orchestrator invokes at most three parallel runtime workers, each restricted to its assigned network. Test global deduplication and atomic budget reservation across simultaneous workers, including pagination and retries. Reject out-of-scope candidate IDs, third-edge expansion, fabricated evidence and prompt injection from public content.
- Test missing bios/posts, inaccessible networks, partial provider responses, model failure, one worker timing out, exhausted budgets, and safe cancellation. Preserve partial verified findings; never label an unknown match as strong. Verify no tool can send an external DM or create a friendship.
- Verify actual research events drive island highlights and graph updates, reconnects replay correctly, and completion of research alone never triggers a delivery or reply. Use fixture tools for reproducible tests, then benchmark live Claude/HikerAPI behavior on permitted test data.

- Test permitted Instagram import using accessible test accounts; verify top-three cap, caching, deduplication, removal of existing friends, preservation of multiple paths, and graceful partial/private-list failures. Verify an external candidate can be suggested without a Goose account, but cannot receive an automatic in-app message. Test actual forwarded invite and guest reply.
- Seed at least two independent demo sessions and a mutual friend, plus irrelevant and out-of-radius profiles. Release with matching audience; actual deliveries only to eligible opted-in profiles. Verify third-edge candidate never receives message.
- Recipient can view message, reply once, and sender receives reply in their private conversation. Both can send subsequent messages and refresh without losing them.
- Mutual connection appears only after acceptance; new graph reach recomputes correctly. Graph never exposes unrelated/nonconsenting user identities.
- A short test expiry prevents new reply/redeem at or after expiry; existing conversation still works. Withdraw revokes future replies. Duplicate requests do not create duplicate deliveries/conversations.
- Guest link is scoped, time-limited, and cannot be reused beyond its policy; unauthorized users cannot read conversations or journey details.
- Forwarding: release with an external candidate creates a forward request for the route's intermediary only; the sender never receives a recipient link. The intermediary can decline (bottle continues for other recipients; sender sees "declined", no name). Accepting requires confirming they know each recipient and returns one single-use `recipient_invite` link per recipient. An intermediary cannot forward to someone outside their own network or forward an already-forwarded link. Withdraw and expiry revoke open forward requests and unredeemed links.
- LLM failure yields recoverable draft/target fallback, not fabricated matches. Empty audience shows honest empty state and friend-forward option.
- Animation transitions are driven by actual events and replay safely after reload; accessible inbox fallback works with decorative animations disabled. Main page looks intentional at desktop and mobile sizes.
- Run lint, typecheck, unit and integration tests; verify deployed environment from two separate browser sessions. Document any incomplete behavior in README/demo notes.

## 11. Stan integration — optional, not core

Do not bend Goose into a creator monetization dashboard. A possible future fit is letting creators place a “Send me a Goose” or “Meet my community” link on their Stan storefront, or allowing a trusted creator community to seed opted-in connections. Creator collaboration bottles could find relevant peers through mutuals, and a consented conversation could lead to a Stan booking/product link. These are concepts, not verified Stan API capabilities or partnerships. A simple external link may be sufficient; investigate current Stan capabilities only after the core demo passes. No unauthorized scraping, automatic DMs, fake integrations, or payment flows this weekend. The pitch can mention optional distribution through creator communities without claiming integration is built.

## 12. Pitch and live demo

Problem: “Somewhere in your existing network is someone who understands exactly what you're going through. You've just never met them.” Existing social tools are good at connecting known friends or ranking strangers; Goose explores the space between them. Pitch the technical differentiator: Goose searches its own community first, and when that isn't enough, one friendly goose orchestrates a bounded swarm of research agents to discover relevant people through existing relationships, rather than waiting for a new social network to grow.

Demo storyboard (roughly 120 seconds, adapt to event rules):
1. Open with the serene illustrated sunset lake, warm lighting, gentle water ambience and goose idling; enable audio with a user gesture before the demo. Describe the personal thought to goose live.
2. Show AI clarifies intent, searches real participant data first, and only if insufficient invokes the swarm to explore at most three intermediaries; finds a relevant audience through one mutual and offers a finite expiry. Use cached permitted data for reliability; disclose fixture fallback. Pick a demo goal that the local data can't fully answer, so the swarm visibly runs. Release and let goose sail away.
3. Switch to the intermediary's session (a teammate); show the "Can you pass this on?" card, confirm they know the recipient, copy the invite.
4. Switch to recipient session (different browser/account); open the invite, show message and "Reached you through <forwarder first name>"; type a real reply.
5. Switch back; goose returns with envelope, a gentle honk and paper rustle. Click to open private chat; exchange a short message.
6. Show journey graph and mutual connection acceptance. Highlight that the newly accepted connection unlocks additional eligible people, not automatic infinite reach.
7. Close: “Goose. Good people are closer than you think.” Mention shareable links as a way to reduce adoption friction if implemented.

Use a seeded, explicitly labeled demo network, real routing and real messages. Prepare a backup recording of the working flow. Have a deterministic local fallback for model/network errors; disclose when used. Never fake an actual user response. Keep pitch human, show the product instead of listing tech. All three builders rehearse and decide who narrates and who drives the intermediary and recipient sessions. Optimize the opening and return animation for the emotional reveal.

## 13. Instructions for coding agents

See `AGENTS.md`. It is the authoritative, short version of the working rules, lanes and contracts.

**North star:** A real message travels through a real trusted relationship, returns as a real conversation, and makes the user feel that the world is a little smaller.

## 14. Mysterious invite / guest-forward experience

**Owner: James (intermediary forward-request flow, guest landing page, share links, envelope reveal and reply flow); Wajeeh supplies the shared layered 2D scene and goose animation assets. All three review the visual polish.**

The invitation should feel intriguing, slightly magical, and aesthetically unusual — not corporate, not a cold networking request, and not a generic “you have received a message” notification. The recipient should feel like something gentle and curious has found them. However, the flow must still remain trustworthy enough that a real person clicks it.

### Emotional goal

The recipient should think:
- “What is this?”
- “This is kind of beautiful.”
- “Okay, this seems safe enough to open.”
- “Oh, someone in my extended circle sent this to me.”

The invitation should create curiosity before context. It should not overexplain in the first line. The reveal should happen on the landing page.

### Core framing

A stray goose has come to find you.

That phrase is the emotional hook. The invite implies that a message has drifted through trusted people and reached the recipient for a reason. The recipient does not yet know the full context, only that something or someone has arrived for them.

### Invite copy principles

- Lead with mystery, not explanation.
- Keep the first line short.
- Mention that it came through someone they know, but do not dump the whole route immediately.
- Include one lightweight trust line so it does not feel like phishing.
- Avoid cringe humor, spammy urgency, or over-formality.
- The copy should feel handcrafted, almost like a note, not a startup growth message.

### Recommended invite SMS / DM copy options

#### Option A — best default

"A stray goose has come to find you. 🪿\n\nSomeone in your extended circle sent something your way. It might mean nothing, or it might be the start of a great conversation.\n\nOpen it here: [link]\n\nPassed along by <forwarder first name>."

#### Option B — more poetic

"A goose drifted through the network and somehow ended up at you. 🪿\n\nThere’s a message waiting if you want to see why.\n\n[link]\n\nPassed along by <forwarder first name>."

#### Option C — slightly clearer / safer

"A stray goose has brought you something. 🪿\n\nA friend-of-a-friend thought you might connect with this. Curious?\n\nOpen here: [link]\n\nPassed along by <forwarder first name>."

#### Option D — casual, in the forwarder's own voice

"This may sound random, but Goose thought this should reach you. 🪿\n\nIt’s a message that travelled through mutual connections and landed here.\n\n[link]\n\nI said I'd pass it on. — <forwarder first name>"

### Landing page: first impression

The landing page must deliver the reveal gracefully. The user should land on a full-screen serene scene: calm water, sunset palette, a small goose arriving by boat or gently floating near a dock, envelope visible. Minimal text. The page should feel like opening an invitation, not opening a dashboard.

### Landing page content hierarchy

1. **Primary headline**
   - "A stray goose has come to find you."

2. **Subheadline**
   - "Someone in your extended circle sent a message that drifted your way."
   - or: "A message travelled through trusted connections and somehow landed here."

3. **Trust microcopy**
   - "You weren’t added to a mailing list. This is a one-time Goose delivery through a mutual connection."

4. **Primary CTA**
   - "See what the goose brought"

5. **Secondary CTA**
   - "How did this reach me?"

6. **Optional reveal panel after click**
   - show: mutual connection label, sender first name (if permitted), short explanation of Goose, and the message preview.

### Recommended landing page reveal sequence

- User opens link.
- Goose is already floating near the dock or gliding in from the right.
- Headline appears softly.
- CTA appears after a short delay or once goose settles.
- On click, envelope opens with a subtle animation.
- Then reveal:
  - sender or sender alias
  - mutual path summary (example: "Reached you through <forwarder first name>")
  - the actual message
  - reply / pass buttons

Do not front-load the entire explanation before the user clicks. Curiosity first, clarity second.

### Trust and anti-phishing safeguards

Because the invite is intentionally mysterious, add visible trust anchors:
- recognizable Goose domain on the link
- optional small footer: "Delivered by Goose"
- optional line: "Shared via someone you know"
- a "How this works" link that opens a plain-language explanation
- show the forwarder's first name early: "Reached you through <forwarder first name>" (they personally sent the link, so it is always known)

Do not make the mystery so strong that recipients think it is a scam. The experience should be intriguing, not suspicious.

### Product behavior for guest recipients

Guest recipients should be able to:
- open the invite without an account
- understand why they received it
- read the approved message
- reply once or begin a lightweight thread
- optionally create an account later without losing context

The guest should not be forced into a full sign-up wall before they understand the invitation. The sign-up should happen after interest, not before it.

### UI design notes for the invite flow

- Use the same sunset-lake palette as the core app so the invite feels premium and emotionally continuous.
- Keep the page sparse; large calm background, centered goose focal point, little text.
- Treat the invite like an interactive story beat, not a standard onboarding page.
- If there is humor, it should be subtle and charming.
- The goose animation and warm directional sunset lighting should do most of the emotional work. Reuse the shared 2D assets, with a gentle honk/paper sound only after the visitor interacts and audio is enabled.

### Implementation suggestion

Use the two-link flow below: a `forward_requests` link for the intermediary and a `share_links` (`kind = recipient_invite`) link per recipient. The recipient link opens a special page distinct from the normal signed-in app shell. This page should be highly polished and pitch-worthy because it demonstrates the organic distribution story.

### Who forwards the invite

**The route's intermediary forwards it, by hand. Never the sender, never Goose.** The intermediary is the one person who actually knows both sides, so they are the trust anchor. Goose never sends DMs, SMS or emails to recipients.

1. **Release.** For each external candidate (no eligible Goose account), release creates a `delivery` with `channel = forwarded`, `status = pending_forward`. Each intermediary gets one `forward_request` per bottle covering all of their candidates. When discovery found nobody, the sender can still pick a friend and create a forward request with no suggestions; that friend chooses who to pass it to.
2. **Reaching the intermediary.**
   - If the intermediary is a Goose user: they get it in their inbox as a "Can you pass this on?" card. No link needed.
   - If not (for example, an Instagram mutual found by the swarm): the sender gets a forward-request link and sends it to the intermediary themselves, because the sender already knows them (they are the sender's friend or mutual). The intermediary opens it and creates a lightweight Goose account (name plus verified email or phone). A guest session is not enough for forwarding.
3. **Intermediary decides.** They see the exact approved message, the sender's name, and the suggested recipient(s) from their own network only. For each one they confirm "I know this person" or skip. They may also pick a different person they know who fits the audience better. Declining is one tap and costs nothing; the sender sees "declined" with no reason.
4. **Forward.** For each confirmed recipient, Goose creates one single-use `recipient_invite` link (delivery status `link_issued`) and shows copyable invite text (Options A–D above, with their first name filled in). The intermediary pastes it into their own DM or text. The link can't be re-forwarded beyond its use limit.
5. **Recipient.** Opens the link and sees "Reached you through <forwarder first name>". They can read without an account, and need a verified guest session to reply. A reply creates the conversation and `reply.received`.

Rules: no forward request outlives the bottle; withdraw or expiry revokes open requests and unredeemed links. The sender sees per-route status ("waiting on <intermediary>", "declined", "link passed on", "opened", "replied") mapped from `pending_forward`, `declined`, `link_issued`, `sent`, `replied` but never the recipient's identity until they reply. **Demo:** the intermediary is a real teammate or consenting participant with a Goose account, so the forward step happens live in a second session.

### Pitch value

This invite flow is one of the strongest hooks in the demo because it shows Goose is not just an internal network toy — the product can travel outward in a delightful way. The sentence "A stray goose has come to find you" is likely memorable enough to reuse verbally during the pitch.
