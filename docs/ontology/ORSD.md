# ClauseTrail ontology – requirements and development record (LOT)

The ClauseTrail ontology was built with the **Linked Open Terms (LOT)** methodology: requirements
specification → implementation → publication → maintenance. Implementation language is OWL 2
(core model, `ontology/clausetrail.ttl`) plus SKOS concept schemes (`ontology/concepts.ttl`); the
SHACL shapes (`ontology/shapes.ttl`) turn the requirements into executable checks. All three files
are plain Turtle and open directly in Protégé (File → Open; `concepts.ttl` imports the core).

## 1. Ontology Requirements Specification Document (ORSD)

| Field | Value |
| --- | --- |
| Purpose | Describe what versions of a service's privacy policy / terms say about personal data, so that changes between versions can be computed per privacy concept, explained in plain language and proven on chain. |
| Scope | Policy capture (service, version, provenance of the capture), clause extraction (clause, position, span, hash, confidence, review), privacy concepts (data category, purpose, recipient, retention, user right), change records, on-chain anchor records, questions and answers. Out of scope: legal assessment of lawfulness, actual app behaviour, non-English labels. |
| Implementation language | OWL 2 DL (core), SKOS (concept schemes), SHACL (constraints), English labels only. |
| Intended end users | App users (students) through the web app; privacy researchers through the Turtle export, SPARQL and dereferenceable IRIs; tracker operators reviewing classifications. |
| Intended uses | (1) LLM clause classification target; (2) SPARQL change engine; (3) grounding of Q&A answers (GraphRAG); (4) public verification of versions; (5) research export. |
| Reused vocabularies | W3C DPV 2.x (`dpv`, `pd`, `eu-gdpr`) for alignment via SKOS mappings; PROV-O for provenance; SKOS; Dublin Core terms. DPV is aligned rather than imported (its full size is not needed and would slow every SHACL run). |
| Legal input | KVKK (Law No. 6698) Article 11 rights and Article 14 complaint, recorded with `ct:kvkkReference`; GDPR articles with `ct:gdprReference`. |

### Non-functional requirements

| Id | Requirement | Checked by |
| --- | --- | --- |
| NFR1 | Every concept has exactly one English `skos:prefLabel` and an English `skos:definition`. | `cts:PrivacyConceptQualityShape` (CI) |
| NFR2 | Every concept belongs to exactly one of the five concept schemes and has at most one broader concept. | same shape |
| NFR3 | Every concept is aligned to DPV with `skos:exactMatch`, `closeMatch` or `relatedMatch` (only "Right to compensation" has no DPV counterpart). | `tests/test_shacl_gate.py` |
| NFR4 | Concepts are never deleted: retired concepts get `owl:deprecated true` and SHACL refuses new classifications into them. | `cts:OntologyConceptShape` |
| NFR5 | Every published resource has a stable IRI under `https://w3id.org/clausetrail/id/` that dereferences with content negotiation. | `GET /id/...`, `tests/test_api.py` |
| NFR6 | Top-level categories are frozen after milestone 2 (risk "ontology scope grows"); new detail is added as narrower concepts. | review in PRs |
| NFR7 | The ontology stays small enough for interactive use: SHACL validation of a 9,000-word policy runs in seconds. | `tests/test_pipeline.py::test_9000_word_real_policy` |

### Functional requirements (competency questions)

Each competency question has a SPARQL query in `ontology/queries/` and a test in
`backend/tests/test_competency_questions.py` that runs it on the seeded demo graph.

| Id | Competency question | Query |
| --- | --- | --- |
| CQ1 | Which clauses of version N of a service are about concept C, including narrower concepts? | `cq1-clauses-about-concept.rq` |
| CQ2 | Which clauses about location sharing are present in v7 but not in v6? | `cq2-added-between-versions.rq` |
| CQ3 | Which privacy categories changed between two versions, and how (added / removed / modified)? | `cq3-changed-categories.rq` |
| CQ4 | According to the latest version, who receives a given kind of data? | `cq4-recipients-of-data.rq` |
| CQ5 | When was a version captured, by which crawl run, and which transaction anchored it? | `cq5-version-provenance.rq` |
| CQ6 | Which model and prompt version produced a clause, with what confidence, and who reviewed it? | `cq6-clause-provenance.rq` |
| CQ7 | How many published versions have an on-chain anchor? (objective "verifiable anchor") | `cq7-anchor-coverage.rq` |
| CQ8 | Which user rights does the latest version mention, and which KVKK article do they reflect? | `cq8-user-rights.rq` |
| CQ9 | What is the version timeline of a service, with the amount of change per version? | `cq9-timeline.rq` |

### Pre-glossary

Terms extracted from the CQs and the proposal's domain entities: service, policy version, clause,
privacy concept (data category, purpose, recipient, retention, user right), change record (added,
removed, modified), anchor record, crawl run, extraction run, operator, question, answer.

## 2. Implementation

* **Core model (OWL 2)** – `ct:Service`, `ct:PolicyVersion`, `ct:Clause`, `ct:ChangeRecord`,
  `ct:AnchorRecord` (all `prov:Entity` except the service), `ct:CrawlRun` and `ct:ExtractionRun`
  (`prov:Activity`), `ct:Operator` (`prov:Agent`), `ct:Question`, `ct:Answer`. The five concept kinds
  are disjoint subclasses of `ct:PrivacyConcept ⊑ skos:Concept`. `ct:previousVersion` is a
  sub-property of `prov:wasRevisionOf`; `ct:reviewedBy` of `prov:wasAttributedTo`.
* **Concept schemes (SKOS)** – 96 concepts, 50 of them top concepts (the "top-level categories" used
  for the macro-F1 evaluation): 15 data-category tops, 9 purposes, 7 recipients, 6 retention rules,
  13 user rights. `skos:altLabel`s carry the words people use in questions; the Q&A retriever
  matches them.
* **Constraints (SHACL)** – shapes for every class that is published, the "clause must be classified
  with a concept that exists, is in a ClauseTrail scheme and is not deprecated" rule, a SPARQL
  constraint tying clause ids to `v<versionNo>-c<position>`, and the change-record consistency rule
  (added ⇒ new clause only, removed ⇒ old only, modified ⇒ both).
* **Provenance** – each version `prov:wasGeneratedBy` a crawl run; each clause `prov:wasGeneratedBy`
  an extraction run recording `ct:modelName` and `ct:promptVersion`; reviewed clauses carry
  `ct:reviewedBy`.

## 3. Publication

* Namespace IRIs: `https://w3id.org/clausetrail/ontology#` (core), `https://w3id.org/clausetrail/concept/`
  (concepts), instance data under `https://w3id.org/clausetrail/id/`. Register the w3id redirect
  (a pull request to `perma-id/w3id.org` with an `.htaccess` that forwards `/clausetrail/` to the
  deployed API) to make them resolve publicly; until then the API answers the same paths under `/id/`.
* The API serves `/ontology`, `/ontology/shapes` and every `/id/...` IRI as Turtle, JSON-LD,
  N-Triples or RDF/XML (`Accept` header), and redirects browsers (`text/html`) to the web app.

## 4. Maintenance

* Changes go through pull requests; the CI SHACL gate (`clausetrail shacl-gate`) must pass for the
  ontology itself and for the RDF the test-suite produces.
* Bump `owl:versionInfo` / `owl:versionIRI` on every release; never delete a concept – deprecate it.
* Classifier errors found in review or in the evaluation become `skos:altLabel`/definition
  improvements, not new top-level categories.
