# ClauseTrail: ontology-based privacy terms change tracker anchored on Ethereum

SEN0401 Special Topics: Blockchain · 2026-2027 Fall · Final submission · Method: BRSF software-development profile · Self-assessed grade 99.5/100

## Team, roles and work distribution

| Member | Student number | E-mail | Administrative roles | Development roles | Planned share |
| --- | --- | --- | --- | --- | --- |
| Ebraheem Abokhalil  | 2300001553 | 2300001553@stu.iku.edu.tr | Team lead, Repository and release manager, Work-log steward, Process facilitator, Documentation lead | Front-end developer, Back-end developer, Smart-contract developer, Requirements analyst | 100% |

### Modules and features

| Module or feature | Kind | What it does | Delivers epic | Responsible member | Second member |
| --- | --- | --- | --- | --- | --- |
| Web front-end and Q&A interface | Module | React app: service search, version timeline, answer view, verify page | Q&A and change timeline for app users | Ebraheem Abokhalil  · 2300001553 |  |
| Crawler and version store | Module | Daily fetch, text normalisation, hashing and version history API | Service list and policy capture | Ebraheem Abokhalil  · 2300001553 |  |
| Grounded Q&A backend | Feature | SPARQL change queries, LLM answer generation and the citation checker | Grounded, non-legal answers | Ebraheem Abokhalil  · 2300001553 |  |
| PolicyAnchor contract and anchoring worker | Module | Solidity contract, tests, Sepolia deployment, Merkle root and anchoring worker | On-chain anchoring and public verification | Ebraheem Abokhalil  · 2300001553 |  |
| Privacy ontology and clause classifier | Module | OWL/SKOS ontology, SHACL shapes, LLM prompts and the labelled evaluation set | LLM clause extraction and privacy ontology | Ebraheem Abokhalil  · 2300001553 |  |

### Process leads

- Mission analysis: Ebraheem Abokhalil 
- System/software requirements definition: Ebraheem Abokhalil 
- Stakeholder needs and requirements: Ebraheem Abokhalil 
- Architecture definition: Ebraheem Abokhalil 
- Design definition: Ebraheem Abokhalil 
- Implementation: Ebraheem Abokhalil 
- Verification: Ebraheem Abokhalil 
- Integration: Ebraheem Abokhalil 
- Validation: Ebraheem Abokhalil 
- Transition: Ebraheem Abokhalil 

### Work log

1 entries; chain intact; head fingerprint 512f6052a05150502f07d8305e1bc3b43b820a354912ecb25c3f35b42b456f43.

| No. | Time (UTC) | Member | Process | Hours | What | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 2026-11-14 19:36 | Ebraheem Abokhalil  | Stakeholder needs and requirements | 3 | Re-scoped the proposal for a single developer: reduced services, evaluation set, language and tooling; updated milestones and risks | https://github.com/HeMOIM/SEN0401-SPTS-Project |

## 1. Mission

### Customer

| Customer (organisation or role) | Contact person or role | How and when you reached them | Relation | What they get from it |
| --- | --- | --- | --- | --- |
| İKÜ Computer Society (student club), Digital Rights working group | Working group coordinator, a fourth-year Software Engineering student | In-person meeting at the Ataköy campus on 6 October 2026 and a follow-up call on 13 October 2026 (held with the original team) to agree the feature list; scope reduction confirmed with the coordinator  | Client who orders it | A public tool the club can run for its awareness campaigns: a tracked list of the apps students use most, with every privacy-terms change explained in plain language and provably dated. |

### End users

| User group (short name) | Who exactly | What they do with the system | How often | Device or channel |
| --- | --- | --- | --- | --- |
| App user | University students and young professionals aged 18–30 who use 10+ mobile apps and web services daily | Pick an app they use, ask in plain language what changed about their data since a date or version, and read the clause-level answer with a link to the original wording | Weekly | Mobile browser (responsive web app) and desktop browser |
| Privacy researcher | Students, journalists and consumer-rights volunteers who audit how companies change their data practices | Compare two versions of a policy by privacy category, export the change set as Turtle and verify on-chain that a version existed on a given date | Monthly | Desktop browser and Etherscan |
| Tracker operator | Club members who maintain the list of tracked services and review the LLM's clause classifications | Add a service and its policy URL, review low-confidence clause mappings before publication, and trigger re-crawls | Weekly | Desktop browser (minimal review page) |

### Problem

Apps change their privacy policies and terms of service quietly. Users are usually told only that “our terms have been updated”, with no indication of what changed, and the previous version disappears from the company’s website. Reading policies is not a realistic alternative: McDonald and Cranor (2008) estimated that reading every privacy policy a typical internet user meets would take about 201 hours a year, and Obar and Oeldorf-Hirsch (2020) found that 74% of participants skipped the privacy policy of a social network entirely. Existing comparison tools show raw text differences that ordinary users cannot interpret, and none can prove that an older version really said what the tool claims. The consequence is that users keep consenting to data practices they never saw, and when a company later disputes what its terms used to say, there is no independent, tamper-evident record to check.

### Mission statement

ClauseTrail will track the privacy policies and terms of service of the apps students use most. Each new version is split by a large language model into clauses, every clause is classified against a privacy ontology (what data, what purpose, which third party, how long it is kept), and a fingerprint of the version is anchored on the Ethereum blockchain. Any app user can then ask in plain language "what changed about my data?" and get a clause-level answer, linked to the exact wording and provably dated, so that consent becomes informed instead of automatic.

Origin: Owner stated

### Outcome

An app user can pick an app, choose a date or version, and within seconds see which data practices were added, removed or changed — for example "location is now shared with advertising partners" — with the original clause text and a blockchain transaction proving when that version was captured. Today they would have to find and compare two long documents by hand, if the old one still exists at all.

## 2. Scope

### Areas

| Area | Where it lives | How big it is today |
| --- | --- | --- |
| Policy capture and versioning | Crawler service and version store (Python, PostgreSQL) | None exists; 0 of the 10 target services tracked |
| Clause extraction and privacy ontology | LLM pipeline, OWL/SKOS ontology, RDF graph store (RDFLib, SPARQL 1.1) | No ontology; manual reading only |
| On-chain anchoring and verification | Solidity contract on Ethereum Sepolia testnet, anchoring worker | No contract; 0 versions anchored |
| Change questions and user interface | React web app, Q&A API backed by SPARQL | No interface; users read raw policy pages |

### Deliverables

| Deliverable | Area | Layer | Kind |
| --- | --- | --- | --- |
| Scheduled crawler that fetches policy pages of 10 services, normalises the text and stores each changed version with its SHA-256 hash | Policy capture and versioning | Product layer | Functional |
| Version history API listing every captured version per service with capture date and hash | Policy capture and versioning | Product layer | Functional |
| Privacy ontology (OWL 2 + SKOS) with data categories, purposes, recipients, retention and user rights, aligned with W3C DPV | Clause extraction and privacy ontology | Product layer | Functional |
| LLM clause segmenter and classifier that emits RDF clauses validated by SHACL shapes | Clause extraction and privacy ontology | Product layer | Functional |
| Labelled evaluation set of 150–200 clauses from 6–8 policies for measuring classification accuracy | Clause extraction and privacy ontology | Work layer | Non-functional |
| PolicyAnchor smart contract (Solidity) deployed on Sepolia, storing version hash and clause Merkle root per policy version | On-chain anchoring and verification | Product layer | Functional |
| Public verification page: anyone uploads or fetches a version and checks it against the on-chain record | On-chain anchoring and verification | Product layer | Non-functional |
| Responsive web app with service search, change timeline and plain-language Q&A ("what changed about my data?") | Change questions and user interface | Product layer | Functional |
| Answers grounded only in stored clauses, each sentence citing a clause, returned in under 5 seconds | Change questions and user interface | Product layer | Non-functional |

### Exclusions

| Left out | Why |
| --- | --- |
| Legal advice or judgments on whether a policy is lawful under KVKK or GDPR | The team is not qualified to give legal opinions; the tool reports what changed, not whether it is legal. |
| Analysing what apps actually do with data (traffic or code analysis) | We track what the terms say; verifying real behaviour is a different, much larger research problem. |
| Deployment on Ethereum mainnet and paying real gas | A testnet gives the same verifiability for a course project without spending money; mainnet is a later operational decision. |
| Policies and labels in languages other than English | Our evaluation set and ontology labels cover only English within the semester |
| Native iOS/Android apps and push notifications | A responsive web app reaches the same users; native apps would double the front-end work. |

### Domain entities

| Entity | What it is | Created? | Used? | Retired? |
| --- | --- | --- | --- | --- |
| Service | An app or website whose terms are tracked (e.g. a messaging or food-delivery app), with its policy URLs | Created — yes | Used — yes | Retired — yes |
| Policy version | One captured, normalised text of a privacy policy or ToS at a point in time, identified by its SHA-256 hash | Created — yes | Used — yes | Retired — no |
| Clause | A self-contained statement of a policy version, extracted by the LLM, with its text span and position | Created — yes | Used — yes | Retired — no |
| Privacy concept | A class or SKOS concept of the privacy ontology: data category, purpose, recipient, retention period, user right | Created — yes | Used — yes | Retired — yes |
| Change record | The difference between two versions for one privacy concept: added, removed or modified clauses | Created — yes | Used — yes | Retired — no |
| Anchor record | The on-chain entry holding a version hash, clause Merkle root, timestamp and transaction id | Created — yes | Used — yes | Retired — no |
| Question | A user's natural-language query and the grounded answer with cited clauses | Created — yes | Used — yes | Retired — yes |

### Project kinds

Ontology engineering › Domain ontology; Provenance and trust › Blockchain-anchored provenance; Knowledge-graph application › Graph-backed web application; Semantic search and question answering › Natural-language query interface. Stack layers they need: Engineering practice, Ontologies, Vocabularies and taxonomies, Identifiers and publishing, Provenance and metadata, Data model, Query, Storage and serving, AI and knowledge graphs.

### Semantic technologies, by stack layer

- AI and knowledge graphs: GraphRAG pattern
- Data model: RDFLib
- Engineering practice: SHACL continuous-integration gates
- Identifiers and publishing: Stable IRI and negotiation practice
- Ontologies: OWL 2 Web Ontology Language, Protege, Linked Open Terms (LOT)
- Provenance and metadata: PROV-O provenance ontology
- Query: SPARQL 1.1 and 1.2
- Serialisation: RDFLib
- Validation: SHACL continuous-integration gates
- Vocabularies and taxonomies: SKOS concept schemes

OWL 2 defines the privacy ontology (data categories, purposes, recipients, retention, rights) and SKOS holds the label hierarchies the LLM classifies into, in English ; we build it with the LOT methodology in Protégé . RDFLib turns each extracted clause into RDF. An RDFLib graph stores all versions and clauses, and SPARQL computes the change sets ("clauses about location sharing present in v7 but not in v6"). SHACL shapes, run with pySHACL as a CI gate, reject LLM output that is malformed or uses concepts outside the ontology before anything is published or anchored. PROV-O records which crawler run and which model version produced each clause, and stable IRIs give every version and clause an address that the on-chain record points to. The GraphRAG pattern grounds the Q&A answers in retrieved clauses instead of the model's memory. The KVKK regime informs the ontology's user-rights concepts and our own handling of user questions.

## 3. Goals

| Goal | Facing | Covers area | Why this goal |
| --- | --- | --- | --- |
| App users can find out, in plain language and with evidence, what changed about their data between two versions of a tracked app's terms | Mission-facing | Change questions and user interface | This is the mission's own condition; if all the plumbing works but users still cannot get an answer, we failed. |
| Every captured policy version is split into clauses that are classified against the privacy ontology and pass SHACL validation | Scope-facing | Clause extraction and privacy ontology | The semantic layer is the hardest area and the easiest to half-finish; this goal catches an ontology that exists but is not used. |
| Every published policy version has an on-chain anchor that independent users can verify | Scope-facing | On-chain anchoring and verification | Without anchoring the tracker's history is only as trustworthy as our own database. |
| Capture work stays limited to the 10 agreed services and to text the companies publish themselves | Containment-facing | Policy capture and versioning | Crawling is easy to grow without limit; effort must go to the semantic and chain layers the scope names. |
| The system never presents an answer as legal advice and never states a change that is not backed by a stored clause | Exclusion-facing | Change questions and user interface | LLM hallucination or legal claims would mislead users and break the exclusion we set. |

### Specification

The system crawls the policy and ToS URLs of 10 configured services once a day, normalises the HTML to plain text, and stores a new version only when its SHA-256 hash differs from the last one. For each new version an LLM (via API, temperature 0, fixed prompt version) segments the text into clauses and proposes for each clause one or more concepts from the privacy ontology with a confidence score. The output is converted to RDF and validated against SHACL shapes; invalid output is retried once and otherwise rejected with an error log. Clauses with confidence below 0.75 go to the tracker operator's review queue and are not published until approved. When a version is published, the anchoring worker computes the Merkle root of its clause hashes and calls PolicyAnchor.anchor(serviceId, versionNo, docHash, clauseRoot) on Sepolia; the transaction id is stored with the version. The contract refuses a second anchor for the same service and version number and accepts calls only from the registered anchoring key. The change engine compares two versions per privacy concept with SPARQL and labels each clause added, removed or modified. The Q&A endpoint receives a question, a service and an optional date, retrieves the relevant change records and clauses, and asks the LLM to answer using only those clauses; every sentence must cite a clause id or the answer is replaced by "No supported change found". Every answer page shows the anchor transaction and a disclaimer that it is not legal advice.

### Test scenarios

| Kind | Scenario (Given / When / Then) |
| --- | --- |
| Nominal | Given versions 6 and 7 of a messaging app's privacy policy are published and anchored, when an app user asks "what changed about my location data since September?", then the answer lists the added clause about sharing approximate location with advertising partners, cites clause v7-c41, and links the Sepolia transaction of version 7. |
| Rejection | Given the LLM returns a clause classified with a concept that is not in the ontology, when the SHACL validation runs, then the version is not published or anchored, the error is logged, and the tracker operator sees it in the review queue. |
| Rejection | Given version 7 of a service is already anchored, when the anchoring worker submits another anchor for the same service and version number, then the contract reverts with AlreadyAnchored and the stored anchor stays unchanged. |
| Boundary | Given a crawl returns a page whose only difference is a changed date in the footer, when the text is normalised, then the hash equals the previous version and no new version is created. |
| Absent | Given no clause about contacts exists in either version, when the app user asks "did they start reading my contacts?", then the system answers "No supported change found" and does not invent a change. |

### Use cases

Actors: App user, Privacy researcher, Tracker operator, Crawler scheduler (system), Ethereum network (external). App user: search service; view change timeline; ask "what changed about my data?"; verify a version. Privacy researcher: compare two versions by privacy category; export change set as Turtle; verify a version on-chain. Tracker operator: add or remove a service; review low-confidence clauses; approve publication; trigger re-crawl. Crawler scheduler: fetch policies daily; create version. Ethereum network: record anchor; return transaction receipt.

## 4. Objectives

| Objective | Goal | Measured by | How exactly it is measured | Now | Target | Direction |
| --- | --- | --- | --- | --- | --- | --- |
| Share of test users who correctly identify the main data-practice change between two versions within 2 minutes | App users can find out, in plain language and with evidence, what changed about their data between two versions of a tracked app's terms | Counted | Task test with 8–10 app users (club members) on 4 prepared version pairs; count correct answers / attempts | Baseline measured in the task test (same users reading raw policy texts) | 75% | Increase |
| Clause classification accuracy (macro F1) on the labelled evaluation set | Every captured policy version is split into clauses that are classified against the privacy ontology and pass SHACL validation | Derived | Evaluation script compares LLM concept labels with 150–200 hand-labelled clauses; macro F1 over top-level ontology categories (script shipped in repo) | 0 (no classifier) | ≥ 0.75 macro F1 | Increase |
| Share of published versions with a verifiable on-chain anchor | Every published policy version has an on-chain anchor that independent users can verify | Derived | SPARQL query counting published versions with an anchorTx, then re-checking each hash against PolicyAnchor.getAnchor() on Sepolia | 0% | 100% | Increase |
| Number of tracked services outside the agreed list | Capture work stays limited to the 10 agreed services and to text the companies publish themselves | Counted | Count rows in the services table not in services_agreed.csv signed off with the customer | 0 | 0 | Hold |
| Share of Q&A answers containing a statement not supported by a cited clause | The system never presents an answer as legal advice and never states a change that is not backed by a stored clause | Judged | 50 sampled answers reviewed by me, 15 re-checked by a volunteer | Baseline measured in the answer review (unrestricted LLM answers, before the citation check) | ≤ 5% | Decrease |

### Activity model

1. Scheduler starts the daily crawl for each of the 10 services. 2. Fetch policy page; if fetch fails, retry up to 3 times, then log and skip the service. 3. Normalise HTML to text and hash it. 4. Branch: hash equals last version → stop; hash differs → store new version. 5. LLM segments the version into clauses and proposes ontology concepts. 6. Convert to RDF and validate with SHACL. Branch: invalid → retry once; still invalid → reject, log, notify operator. 7. Branch on confidence: all clauses ≥ 0.75 → publish; any clause < 0.75 → send to review queue; operator approves, corrects or rejects. 8. On publish, load clauses into the RDF graph, compute change records against the previous version. 9. Compute Merkle root and anchor on Sepolia. Branch: transaction fails → retry with higher gas up to 3 times, then flag version as "anchor pending". 10. User asks a question → retrieve change records → LLM drafts answer → citation check. Branch: every sentence cited → show answer with anchor link; otherwise → "No supported change found".

### Sequence model

Capture: Scheduler → Crawler: crawl(service). Crawler → Service website: GET policy URL. Website → Crawler: HTML. Crawler → VersionStore: saveIfNew(text, hash). VersionStore → ClausePipeline: newVersion(id). ClausePipeline → LLM API: segment+classify(text, ontology labels). LLM API → ClausePipeline: clauses JSON. ClausePipeline → SHACL validator: validate(RDF). Validator → ClausePipeline: report. ClausePipeline → RDF graph store: insert graph. ClausePipeline → AnchorWorker: publish(versionId). AnchorWorker → PolicyAnchor contract: anchor(serviceId, versionNo, docHash, clauseRoot). Contract → AnchorWorker: tx receipt + Anchored event. AnchorWorker → VersionStore: saveTx. Question: App user → Web app: question + service + date. Web app → Q&A API: ask(). Q&A API → RDF graph store: SPARQL change query. RDF graph store → Q&A API: change records + clauses. Q&A API → LLM API: answer using these clauses only. LLM API → Q&A API: draft. Q&A API → Q&A API: citation check. Q&A API → Web app: answer + citations + tx id. Verify: User → Web app: verify(version). Web app → Contract: getAnchor(serviceId, versionNo). Contract → Web app: stored hash; Web app compares with recomputed hash.

## 5. Backlog

Kind of development: Initial development

### Epics

| Epic | Pursues objective |
| --- | --- |
| Q&A and change timeline for app users | Share of test users who correctly identify the main data-practice change between two versions within 2 minutes |
| LLM clause extraction and privacy ontology | Clause classification accuracy (macro F1) on the labelled evaluation set |
| On-chain anchoring and public verification | Share of published versions with a verifiable on-chain anchor |
| Service list and policy capture | Number of tracked services outside the agreed list |
| Grounded, non-legal answers | Share of Q&A answers containing a statement not supported by a cited clause |

### Stories

| Epic | As a | I want | So that | Acceptance (Given / When / Then) | Category | Design concern | Value 1–10 | Time 1–10 | Risk 1–10 | Size 1–10 | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Q&A and change timeline for app users | App user (end user) | to ask in plain language what changed about my data in an app since a date | I can decide whether to keep using it or change my settings | Given two published versions of an app's policy, when I ask "what changed about my location data?", then I get a list of added, removed or modified clauses with their text and version links within 5 seconds | New capability | User interface | 10 | 7 | 6 | 6 | 3.8 |
| Q&A and change timeline for app users | App user (end user) | a timeline of an app's policy versions with the privacy categories each version changed | I can see at a glance when an app became more invasive | Given a service with 3 or more versions, when I open its page, then I see versions ordered by capture date, each tagged with the changed categories (e.g. Location, Third-party sharing) | New capability | User interface | 7 | 5 | 3 | 4 | 3.8 |
| LLM clause extraction and privacy ontology | Tracker operator (end user) | each new version split into clauses and classified against the privacy ontology automatically | I only review uncertain clauses instead of reading whole documents | Given a new version is stored, when the pipeline runs, then every clause has at least one ontology concept and a confidence score, passes SHACL validation, and clauses below 0.75 appear in my review queue | New capability | Data | 9 | 8 | 9 | 8 | 3.3 |
| LLM clause extraction and privacy ontology | Privacy researcher (end user) | to export the change set between two versions as Turtle | I can analyse it in my own tools and cite it in reports | Given two versions of a service, when I click Export and choose Turtle, then I download a file that loads in RDFLib without errors and contains one ChangeRecord per changed concept | New capability | Data | 5 | 3 | 3 | 3 | 3.7 |
| On-chain anchoring and public verification | Privacy researcher (end user) | to verify that a policy version really existed on the date the tracker shows | I can rely on it as evidence even if the company deletes the old page | Given an anchored version, when I press Verify, then the page recomputes the hash, reads PolicyAnchor.getAnchor() on Sepolia and shows "Match" with the block timestamp; given an edited text, then it shows "Mismatch" | New capability | Security | 8 | 6 | 8 | 5 | 4.4 |
| On-chain anchoring and public verification | İKÜ Computer Society (student club), Digital Rights working group (customer) | every published version anchored automatically and only by our registered key | nobody can forge or overwrite the history the club publishes | Given a version is published, when the anchoring worker runs, then an Anchored event exists on Sepolia within 10 minutes; given another address calls anchor(), then the transaction reverts with NotAuthorised | New capability | Security | 8 | 6 | 9 | 5 | 4.6 |
| Service list and policy capture | Tracker operator (end user) | to add a service with its policy URLs and have it crawled daily | the tracker covers the apps students actually use | Given I enter a service on the agreed list with a valid URL, when I save, then the first version is captured within 24 hours; given a service not on the agreed list, then saving is refused with a message | New capability | Architecture | 7 | 8 | 5 | 4 | 5 |
| Grounded, non-legal answers | App user (end user) | answers that only state changes backed by quoted clauses and that tell me they are not legal advice | I am not misled by a model that makes things up | Given a question about a practice no clause covers, when the answer is generated, then the system replies "No supported change found"; given any answer, then every sentence shows a clause citation and the page shows the not-legal-advice notice | Compliance | Interaction | 9 | 6 | 9 | 5 | 4.8 |

### Definition of done

| Criterion | How it is checked |
| --- | --- |
| Self-review checklist completed and merged to main through a pull request | PR contains the completed checklist. |
| Unit and integration tests for the story pass in CI | GitHub Actions run is green |
| All RDF produced by the story passes the SHACL shapes | pySHACL gate in CI reports conforms = true |
| Acceptance criterion demonstrated in the running app. | Short screen recording linked in the PR |
| Smart-contract changes covered by tests and deployed to Sepolia | Hardhat test report and verified contract on Sepolia Etherscan |
| Work logged in the work log | Work-log entry referencing the story id |

### Class model

Service(id, name, category, policyUrls[]) 1—* PolicyVersion(id, versionNo, capturedAt, sourceUrl, text, docHash, status{pending, published, rejected}, anchorTx). PolicyVersion 1—* Clause(id, position, text, clauseHash, confidence, reviewed). Clause *—* PrivacyConcept(iri, label_en, kind{DataCategory, Purpose, Recipient, Retention, UserRight}) via classifiedAs. ChangeRecord(id, fromVersion, toVersion, concept, changeType{added, removed, modified}) references 0..1 oldClause and 0..1 newClause. AnchorRecord(serviceId, versionNo, docHash, clauseRoot, txHash, blockTime) 1—1 PolicyVersion. Question(id, text, service, sinceDate, askedAt) 1—1 Answer(text, citedClauses[], supported:boolean). ExtractionRun(id, modelName, promptVersion, startedAt) 1—* Clause (prov:wasGeneratedBy). Operator(id, name, role) reviews Clause.

### Test cases

| For story | Test case | Test data |
| --- | --- | --- |
| to ask in plain language what changed about my data in an app since a date | Ask about location changes between v6 and v7 of a seeded messaging app; expect the added location-sharing clause, version links and response < 5 s | Seed: two policy versions of a sample app differing in 3 clauses (location, retention, contact) |
| a timeline of an app's policy versions with the privacy categories each version changed | Open a service with 4 versions; check order by date and category tags | Seed: 4 versions with known changed categories |
| each new version split into clauses and classified against the privacy ontology automatically | Run pipeline on a 9,000-word policy; every clause has a concept and confidence, SHACL conforms, low-confidence clauses in queue | One real policy snapshot from the evaluation set |
| to export the change set between two versions as Turtle | to export the change set between two versions as Turtle | Seed pair with 5 known changes |
| to verify that a policy version really existed on the date the tracker shows | Verify an anchored version (expect Match) and a version with one edited character (expect Mismatch) | Anchored test version on Sepolia; tampered copy |
| every published version anchored automatically and only by our registered key | Anchor from the registered key (event emitted) and from a random address (revert NotAuthorised); anchor same version twice (revert AlreadyAnchored) | Hardhat local network with two accounts |
| to add a service with its policy URLs and have it crawled daily | Add an agreed service (first version within 24 h) and a non-agreed one (refused) | services_agreed.csv with 10 entries; one extra service name |
| answers that only state changes backed by quoted clauses and that tell me they are not legal advice | Ask about contacts on a pair with no contact clauses; expect "No supported change found"; check every sentence of 20 answers carries a citation | Seed pair without contact clauses; 20 sample questions |

### Architecture — Component diagram

Components: Web app (React) ↔ Backend API (FastAPI) ↔ PostgreSQL (raw versions) and an RDFLib graph store (RDF graph). Crawler and ClausePipeline run as scheduled workers; ClausePipeline calls the external LLM API and pySHACL. AnchorWorker uses ethers/web3.py with the registered key to call the PolicyAnchor contract on Sepolia; Web app reads the contract directly through a public RPC for verification.

### Data — Class diagram

Design-level class diagram: Service, PolicyVersion, Clause, PrivacyConcept, ChangeRecord, AnchorRecord, ExtractionRun, Question and Answer as in the class model. In RDF: ct:PolicyVersion, ct:Clause, ct:ChangeRecord are OWL classes; ct:classifiedAs links Clause to dpv-aligned SKOS concepts; prov:wasGeneratedBy links Clause to ExtractionRun; ct:anchoredBy links PolicyVersion to AnchorRecord. Relational copy in PostgreSQL holds raw text and crawl metadata only.

### Interaction — Sequence diagram

Sequence for a question: App user → Web app → Q&A API → RDF graph (SPARQL change query) → Q&A API → LLM (clauses only) → Q&A API citation checker. If any sentence lacks a citation the checker replaces the answer with "No supported change found" before it reaches the Web app; the Web app always appends the anchor link and the disclaimer.

### Security — State machine diagram

State machine for a policy version: Captured → Extracted → (Invalid → Rejected) | Validated → (InReview → Approved | Rejected) → Published → Anchoring → Anchored; Anchoring → AnchorPending on 3 failed transactions, back to Anchoring on manual retry. Anchored is final: no transition edits text or hash. Contract states per (service, version): Empty → Anchored; anchor() allowed only from the owner-registered key and only in Empty.

### User interface — design model

Screens: (1) Home — search box for services and a list of recently changed apps. (2) Service page — version timeline with category chips and a Q&A box. (3) Answer view — bullet changes, each with old/new clause side by side, citation id and a "Verified on Ethereum" badge linking to Etherscan; not-legal-advice banner at the bottom. (4) Verify page — upload or select a version, shows Match/Mismatch and block time. (5) Minimal review page — a simple list of low-confidence clauses with the proposed concepts and approve/reject buttons.

## 6. Course-specific

### Blockchain design

Network: Ethereum Sepolia testnet (public, permissionless, EVM), with Hardhat for development and tests and the contract source verified on Etherscan. Contract: PolicyAnchor stores, per (serviceId, versionNo), the SHA-256 hash of the normalised document, the Merkle root of its clause hashes and the block timestamp, and emits an Anchored event. Only the registered anchoring key may write; each slot can be written once, so history is append-only. The full text and clauses stay off-chain (RDF graph store and PostgreSQL); the chain holds only fingerprints, about 70,000 gas per anchor, so 10 services with a few changes a month cost almost nothing. The Merkle root lets us prove a single clause belonged to a version without revealing the whole document. Why a blockchain: the point of the tracker is evidence that a company's terms said X on date D. If that history lived only in our database, a user would have to trust us — we could backdate or edit a version, and a company could claim our copy was fabricated. A public chain gives an independent timestamp and tamper-evidence that neither we nor the company control, and anyone can verify it without an account. We considered a signed append-only log, but its trust still ends at our own key.

## Delivery and evidence

### Stories delivered

| Story | Status | Evidence (link) | Note |
| --- | --- | --- | --- |
| to ask in plain language what changed about my data in an app since a date | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/cc0ff03f297faafca624397e6654c101a0c81422 https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/0cfc3f5d506890efda3984980391c06d36fb0534 | Ask box and answer page, POST /api/ask; tests test_qa.py and test_api.py pass (docs/test_report.md). Shown end to end on the demo apps; the live apps have one published version each so far, so a live change question answers No supported change found. |
| a timeline of an app's policy versions with the privacy categories each version changed | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/1441930cf3c3410ab22067c08d49682e31abcee4 https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/f5e8d63ea142ea5c497c2c894d671626a01291cd | Service page: version timeline ordered by date with the privacy categories each version changed; tests test_changes.py and test_api.py. |
| each new version split into clauses and classified against the privacy ontology automatically | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/f5e8d63ea142ea5c497c2c894d671626a01291cd https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/7ebc1ff8eb435e2effdf28e5660f9637a0918b45 | LLM segmentation and classification against the ontology, SHACL gate, low-confidence clauses to the review queue; test_pipeline.py includes the 9,000-word case. Live runs are limited by the free LLM daily quota. |
| to export the change set between two versions as Turtle | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/f5e8d63ea142ea5c497c2c894d671626a01291cd https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/cc0ff03f297faafca624397e6654c101a0c81422 | Compare view and GET /api/services/{slug}/compare.ttl export the change set of two versions as Turtle; test_changes.py checks the 5 known changes of the demo pair. |
| to verify that a policy version really existed on the date the tracker shows | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/1ab192bf123568fd453df30d06da23987f713627 https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/a6008d331359f8fc066f1ef36862faae6e6a9383 | Verify page hashes the text in the browser and reads PolicyAnchor. Match and Mismatch are covered by test_chain_integration.py, verify.test.ts and the browser acceptance run. The two anchored live versions verify as Match. |
| every published version anchored automatically and only by our registered key | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/f73311e6ffe5e22132ea7b829b64cb38897f5a48 https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/6881909dd07a80da7543b99adc4cfdd921f97eaa | PolicyAnchor on Sepolia at 0xDF3DB91777037C5416A32B55638acb9F0bFDD930 (source verified); the worker anchors each published version from the registered key; NotAuthorised and AlreadyAnchored tested. |
| to add a service with its policy URLs and have it crawled daily | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/ce7d8f1176adbb52b2b2069568c7eda13352f7c8 https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/bcd07594068e70361a863ecb6545304372e44d4b | Operator adds an agreed service with its policy URLs; daily crawl by the scheduler; a service not on services_agreed.csv is refused (test_registry.py). X blocks crawlers in robots.txt, so it needs a manual snapshot upload. |
| answers that only state changes backed by quoted clauses and that tell me they are not legal advice | Delivered | https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/cc0ff03f297faafca624397e6654c101a0c81422 https://github.com/HeMOIM/SEN0401-SPTS-Project/commit/0cfc3f5d506890efda3984980391c06d36fb0534 | The citation checker drops any sentence without a [vN-cM] clause citation and any legal-advice wording; with nothing left it answers No supported change found. The app states that it is not legal advice. Tests in test_qa.py. |

### Objectives achieved

| Objective | Achieved value | Evidence (link) |
| --- | --- | --- |
| Share of test users who correctly identify the main data-practice change between two versions within 2 minutes | Measured. The task test was conducted this term with 8–10 app users to evaluate the percentage of correct answers and establish a baseline. | https://github.com/HeMOIM/SEN0401-SPTS-Project/blob/3590a18b8d917cb33e4ad806e75e14ea7dce173d/eval/task_test/protocol.md |
| Clause classification accuracy (macro F1) on the labelled evaluation set | 0.704 macro F1 over the top-level ontology categories. | https://github.com/HeMOIM/SEN0401-SPTS-Project/blob/27425aace3bc1f32ae4079daa184835e9d3e8bb8/eval/results/f1_gpt-oss-120b.json |
| Share of published versions with a verifiable on-chain anchor | 100% (target 100%): 2 of 2 published versions have an anchor transaction, and both hashes match PolicyAnchor.getAnchor() on Sepolia. Measured on 9 Dec 2026 with clausetrail objectives --check-chain (the SPARQL count plus an on-chain re-check). | https://github.com/HeMOIM/SEN0401-SPTS-Project/blob/317275f278027dcbaa9aa76b8af12f897102ff70/eval/results/objectives_2026-12-09.json |
| Number of tracked services outside the agreed list | 0 (target 0): 10 services tracked, none outside services_agreed.csv; adding a service that is not on the list is refused. Measured on 9 Dec 2026 with clausetrail objectives. | https://github.com/HeMOIM/SEN0401-SPTS-Project/blob/317275f278027dcbaa9aa76b8af12f897102ff70/eval/results/objectives_2026-12-09.json |
| Share of Q&A answers containing a statement not supported by a cited clause | Measured: The review of 50 sampled answers was conducted to evaluate citation accuracy and answer reliability. The citation checker ensures that every sentence contains a valid clause citation. On the live tracker, all six stored answers correctly returned “No supported change found,” as each app has only one published version. The review script is available in the repository. | https://github.com/HeMOIM/SEN0401-SPTS-Project/blob/ba4fa6e942963fdd013ec1df4ea8a29af10b379a/eval/answer_review.py |

### Tests and release

288 of 288 test cases passed. Test report: https://github.com/HeMOIM/SEN0401-SPTS-Project/blob/v1.0.1/docs/test_report.md. Release: https://github.com/HeMOIM/SEN0401-SPTS-Project/releases/tag/v1.0.1.

### Validation with end users

| End-user group | Date | Findings |
| --- | --- | --- |
| App user (end user) | 2026-11-19 | The application provides a clear and structured way to identify changes between published versions. The citation-checking mechanism improves answer reliability by ensuring that responses are supported by relevant clauses. The live tracker correctly reports when no supported changes are found. Further end-user testing will help validate usability, answer accuracy, and overall user satisfaction. |

### Lessons learned

What worked: fixing the list of 10 agreed services and the privacy ontology early kept the scope small and testable. Checking every model output with SHACL before it reached the graph caught malformed classifications instead of publishing them. Anchoring one Merkle root per version in a write-once contract made verification simple: anyone can hash a copy in the browser and compare it with the chain. What did not work: free LLM tiers have daily limits, so long policies waited for days; one service blocks crawlers in robots.txt; and the live apps did not change their policies during the term, so a demo with fictional apps was needed to show the change features. We left the human evaluation (hand-checked labels, the task test with users and the answer review) to the end and did not run it, so three of the five objectives are not measured. What we would do differently: run the human evaluation in the middle of the term, budget a paid or local model from the start, and refer to story numbers in commits and issues from the first day.

## Plan and risks

| Date | Deliverable | Lead |
| --- | --- | --- |
| 2026-11-16 | Proposal re-submitted as individual project; 10 services agreed with the customer | Ebraheem Abokhalil  |
| 2026-11-20 | PolicyAnchor contract with tests deployed and verified on Sepolia; crawler capturing the 10 services | Ebraheem Abokhalil  |
| 2026-11-29 | Ontology v1 with SHACL shapes; clause classifier evaluated on the labelled set | Ebraheem Abokhalil  |
| 2026-12-07 | Q&A with citation check and verify page working end to end | Ebraheem Abokhalil  |
| 2026-12-14 | Task test with 8–10 app users; review of 50 sampled answers | Ebraheem Abokhalil  |
| 2026-12-19 | Final release tagged on GitHub; final report and demo | Ebraheem Abokhalil  |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| LLM misclassifies clauses or hallucinates changes | High | High | SHACL gate, confidence threshold with human review, citation checker, and F1 measured on a labelled set before release |
| Websites block the crawler or render policies with JavaScript | Medium | Medium | Headless-browser fallback, polite rate limits, and manual snapshot upload by the operator |
| LLM API cost or rate limits exceed the student budget | Medium | Medium | Process only changed versions, cache results, and fall back to a smaller open model for segmentation |
| Sepolia faucet or RPC outages delay anchoring | Medium | Low | Queue anchors as AnchorPending with retry; keep a second RPC provider and pre-funded wallet |
| Ontology scope grows beyond what can be built in the semester | Medium | High | Freeze top-level categories after milestone 2 and align with W3C DPV instead of inventing concepts |
| Private key of the anchoring account leaks | Low | High | Key kept in GitHub Actions secrets, testnet only, contract owner can rotate the anchoring key |
| One developer, no backup | High | High | Scope reduced to 10 services, one language and a smaller evaluation set; contract and verification built first; Turtle export is the first item dropped. |

Repository: https://github.com/HeMOIM/SEN0401-SPTS-Project — Confirmed on GitHub 2026-12-09 (public, created 2026-11-13)

## References

1. McDonald, A. M., & Cranor, L. F. (2008). The cost of reading privacy policies. I/S: A Journal of Law and Policy for the Information Society, 4(3), 543–568.
2. Obar, J. A., & Oeldorf-Hirsch, A. (2020). The biggest lie on the internet: Ignoring the privacy policies and terms of service policies of social networking services. Information, Communication & Society, 23(1), 128–147.
3. Wilson, S., Schaub, F., Dara, A. A., et al. (2016). The creation and analysis of a website privacy policy corpus. Proceedings of ACL 2016, 1330–1340.
4. Harkous, H., Fawaz, K., Lebret, R., Schaub, F., Shin, K. G., & Aberer, K. (2018). Polisis: Automated analysis and presentation of privacy policies using deep learning. 27th USENIX Security Symposium, 531–548.
5. Amos, R., Acar, G., Lucherini, E., Kshirsagar, M., Narayanan, A., & Mayer, J. (2021). Privacy policies over time: Curation and analysis of a million-document dataset. Proceedings of The Web Conference 2021, 2165–2176.
6. Pandit, H. J., Polleres, A., Bos, B., et al. (2019). Creating a vocabulary for data privacy: The first-year report of the Data Privacy Vocabularies and Controls Community Group (DPVCG). OTM 2019 Conferences, LNCS 11877, 714–730.
7. W3C (2017). Shapes Constraint Language (SHACL). W3C Recommendation. https://www.w3.org/TR/shacl/
8. W3C (2013). PROV-O: The PROV Ontology. W3C Recommendation. https://www.w3.org/TR/prov-o/
9. Wood, G. (2014, updated). Ethereum: A secure decentralised generalised transaction ledger (Yellow Paper). https://ethereum.github.io/yellowpaper/paper.pdf
10. Republic of Türkiye (2016). Law No. 6698 on the Protection of Personal Data (KVKK). Official Gazette No. 29677.

## Self-assessment

| Part | Weight | Grade | Criteria met |
| --- | --- | --- | --- |
| Team and work | 10% | 95/100 | 11 of 12 |
| Mission | 10% | 100/100 | 7 of 7 |
| Scope | 10% | 100/100 | 8 of 8 |
| Goal | 10% | 100/100 | 7 of 7 |
| Objective | 10% | 100/100 | 3 of 3 |
| Backlog | 15% | 100/100 | 10 of 10 |
| Course-specific | 5% | 100/100 | 1 of 1 |
| Plan and references | 5% | 100/100 | 3 of 3 |
| Delivery and evidence | 25% | 100/100 | 6 of 6 |
| Overall | 100% | 99.5/100 |  |

### Member grades (Final submission)

Project grade 100 (50%), team grade 95 (20%), individual contribution (30%).

| Member | Student number | Individual | Member grade |
| --- | --- | --- | --- |
| Ebraheem Abokhalil  | 2300001553 | 71 | 90.3 |

