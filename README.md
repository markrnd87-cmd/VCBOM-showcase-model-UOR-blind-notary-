# VCBOM Provenance — Verified Compute Bill of Materials for Insurance Review

**VCBOM Provenance** is a deterministic verification and transaction review application built on **UOR-ADDR** canonical content addressing. It enables insurance carriers, Special Investigations Units (SIU), treaty reinsurers, and state examiners to **derive and verify the end-to-end compute provenance of automated insurance transactions** from their **Verified Compute Bill of Materials (VCBOM)** using 71-byte **UOR Hashes** (`sha256:<64-lower-hex>`), without exposing policyholder PII.

---

## Why VCBOM & UOR Hashes for Insurance?

Modern insurance transactions—claim settlements, catastrophe risk binders, medical fee-schedule triage, parametric weather triggers, and subrogation calculations—execute across multi-stage pipelines combining internal actuarial rulebooks, third-party ML estimators, external data oracles, and disbursement kernels. When a transaction is sampled or escalated for review, traditional audit logs fall short in two ways:

1. **Unverified Compute & Silent Drift:** A vendor model can ship unapproved weights, a policy excess rulebook can silently mutate (`$500` → `$1,500`), or an external oracle can embed invisible Unicode prompt-smuggling sequences (`U+E0000..U+E007F`, `U+202E`, or non-NFC text). Mutable application logs cannot prove *which exact code, weights, and policy configurations* produced a settlement.
2. **PII Custody Liability:** Copying raw claim narratives, crash photography, or medical EDI records into compliance warehouses or third-party audit systems creates GDPR, HIPAA, and regulatory breach exposure.

**VCBOM Provenance** solves both problems by binding every compute step into a canonical, fail-closed **causal DAG of 71-byte UOR Hashes**, checking every component against an approved registry lockfile (`.vcbom-pins.json`), and emitting blind `HostEffect` audit records (`Redacted := Withheld`) paired with zero-network **DSSE v1.0** and **RFC 6962 Merkle** proofs.

---

## Core Architecture & Deterministic Pipeline

All cryptographic primitives, Unicode admission checks, RFC 8785 JSON Canonicalization Scheme (JCS), bottom-up DAG UOR derivation, offline verification, and ROI modeling are implemented in [`src/lib/vcbomEngine.ts`](src/lib/vcbomEngine.ts) as pure, zero-network TypeScript isomorphic across browser and Node.js runtimes.

### 1. Stage-0: Unicode 17.0.0 Admission Gate (`admitPayload`)

Before any JSON canonicalization or hashing runs (`UR-01`: refusal precedes canonicalization), Stage-0 inspects every key and string leaf with **zero silent repair** and enforces **Total Deterministic Refusal Precedence (`UR-08`)**:

| Precedence Rank | Constructor | Condition | Spec Register |
| :--- | :--- | :--- | :--- |
| `0` | `NotUtf8` | Invalid UTF-8 bytes, malformed JSON, or unpaired UTF-16 surrogates | `UR-02` |
| `1` | `LimitExceeded` | Arrays `> 256` items, string leaves `> 16,384` UTF-8 bytes, or depth `> 64` | `UR-11`, `OV-01..03` |
| `2` | `NotNfc` | String is not in Unicode UAX #15 Normalization Form C (`s.normalize('NFC') !== s`) | `UR-03` |
| `3` | `TagBlockSmuggling` | Plane-14 Tag Block (`U+E0000..U+E007F`), except valid UTS #51 RGI flags in `RgiAwareV1` | `UR-04`, `UR-10` |
| `4` | `BidiOverride` | Bidirectional controls (`U+202A..U+202E`, `U+2066..U+2069`, `U+061C`, `U+200E..U+200F`) | `UR-05` |
| `5` | `InvisibleFormatter` | Zero-width / invisible formatters (`U+200B..U+200D`, `U+FEFF`, `U+00AD`, `U+2060..U+2064`) | `UR-06` |
| `6` | `VariationSelectorStego` | Variation selectors (`U+FE00..U+FE0F`, `U+E0100..U+E01EF`) | `UR-07` |
| `7` | `ForbiddenControl` | Disallowed C0/C1 controls (`<= U+001F` except `\t`, `\n`, `\r`; `U+007F..U+009F`) or noncharacters | `UR-08` |

**Admission Profiles (`AdmissionProfile`):**
- **`StrictV1` (Default):** Rejects all Plane-14 Tag Block characters and variation selectors unconditionally.
- **`RgiAwareV1` (Opt-In):** Permits well-formed UTS #51 RGI emoji subdivision flag tag sequences (`\u{1F3F4}[\u{E0061}-\u{E007A}\u{E0030}-\u{E0039}]{5}\u{E007F}`, such as reciprocal UK/Scotland endorsements `🏴󠁧󠁢󠁳󠁣󠁴󠁿`) while still blocking arbitrary Plane-14 prompt smuggling.

---

### 2. Bottom-Up VCBOM DAG & UOR Hash Derivation (`deriveTransactionProvenance`)

Each insurance transaction carries a 4-layer **VCBOM DAG** (`VcbomComponentNode[]`):

1. **Layer `0` — Policy & Actuarial Rules** (e.g. Auto Policy V4.2 Excess Rulebook, Commercial ISO Fire & Flood Rules)
2. **Layer `1` — Evidence & Telemetry Ingest** (e.g. Crash Photo Canonicalizer, Parcel LIDAR Ingest, Parametric Hail Oracle)
3. **Layer `2` — Model & Risk Compute** (e.g. Collision Repair ML Estimator, Catastrophe Exposure Scorer, Workers' Comp Fee-Schedule ML)
4. **Layer `3` — Settlement & Decision Kernel** (e.g. Claims Settlement Disbursement Kernel, Commercial Underwriting Bind Kernel)

Provenance is derived deterministically bottom-up:

1. **Topological & Permutation-Invariant Ordering (`NR-03`):** Nodes are ordered by layer and UTF-8 `nodeId`; `parentIds` and `parentUorHashes` are sorted by UTF-8 byte order (`compareUtf8Bytes`) so distributed workers emitting DAG arrays out of order always produce the exact same UOR Hash.
2. **Registry Pin Enforcement (`NR-04`, `NR-11`):** Every node's `artifactUor` and `configUor` are checked against the carrier's `.vcbom-pins.json` lockfile (`ComputeRegistryLockfile`). Missing pins, unapproved model weights (`ARTIFACT_DRIFT`), or silent policy config changes (`CONFIG_DRIFT`) fail closed as `BLOCKED_DRIFT`.
3. **Canonical Node UOR Hash (`computeSingleNodeUor`):** Each admitted node is wrapped in a domain-separated envelope (`uor_vcbom_node_v: 1`), serialized with **RFC 8785 JCS** (`jcsSerialize`), and hashed with pure TypeScript **FIPS 180-4 SHA-256** (`sha256Bytes`) to produce a 71-byte `sha256:<64-lower-hex>` Node UOR Hash.
4. **Root Transaction UOR Hash (`deriveRootUorFromNodeMap`):** All derived node UOR hashes are combined with transaction identifiers into a domain-separated root envelope (`uor_vcbom_root_v: 1`), hashed via JCS + SHA-256, and compared against the payment ledger's `claimedRootUor` (catching post-settlement alteration as `BLOCKED_TAMPER`).

---

### 3. In-Toto Attestation, DSSE v1.0 PAE & Blind Telemetry

When a transaction passes Stage-0, registry pin alignment, and root UOR verification (`VERIFIED`), the engine seals:
- **in-toto Statement v1 (`VcbomStatement`):** Uses `predicateType: "https://uor.foundation/predicates/vcbom-provenance/v1"` binding the root UOR subject and every BOM node leaf UOR hash with `telemetry_payload: "Withheld"`.
- **DSSE v1.0 Pre-Authentication Encoding (`dssePae`, `NR-09`):** Constructs `DSSEv1 28 application/vnd.in-toto+json <byte_len> <jcs_statement>` and signs the exact PAE byte transcript.
- **RFC 6962 Merkle Commitment (`NR-10`):** Computes the `0x00` leaf hash over the PAE transcript and `0x01` interior node hash against `GENESIS_MERKLE_SIBLING_HEX`, paired with the 8-byte `HOLO\x04\x00\x00\x01` header (`EXPECTED_HOLO_HEADER_HEX`).
- **Type-Enforced Payload Blindness (`EF-01..07`, `OB-01`):** Telemetry streams emit only closed `HostEffectEvent` constructors (`E1_RegistryPinLookup` through `E7_Stage0Refusal`) with `payloadRedaction: 'Withheld'`.

---

### 4. 5-Step Zero-Network Offline Verifier (`verifyTransactionProvenanceOffline`)

Reviewers, reinsurers, or state examiners verify any sealed VCBOM bundle completely offline (`WT-04`):
1. **Step 1 (`NR-09`):** Verify the DSSE v1.0 PAE byte transcript signature against the carrier trust bundle key.
2. **Step 2 (`NR-08`):** Validate the `in-toto Statement v1` `vcbom-provenance/v1` predicate and 71-byte `sha256:<64-lower-hex>` UOR hashes.
3. **Step 3 (`UR-01`, `NR-03`, `NR-06`):** Re-run Stage-0 Unicode admission and re-derive the Root UOR Hash bottom-up from the BOM DAG (verifiable with live BOM node & parent permutation).
4. **Step 4 (`NR-04`, `NR-11`):** Confirm every compute artifact and policy config aligns with `.vcbom-pins.json`.
5. **Step 5 (`NR-10`, `EF-07`):** Recompute the RFC 6962 Merkle root and check the `HOLO\x04\x00` header (tested with Risk R5 Merkle checkpoint tampering).

---

## Application Views & Included Scenarios

The interface provides four workspaces accessible from the top navigation bar (or via `?tab=review`, `?tab=registry`, `?tab=lab`, `?tab=standard`):

### 1. Review Queue (`src/components/ProvenanceReviewWorkspace.tsx` + `NewTransactionModal.tsx`)
- **Pre-loaded Insurance Transaction Queue (`INITIAL_TRANSACTIONS`):**
  - `TXN-2026-9041` — *Commercial Auto · Collision Claim Settlement (`$4,850 USD`)* → `VERIFIED` (`RgiAwareV1` with Scotland flag endorsement)
  - `TXN-2026-9042` — *Commercial Property · Catastrophe Risk Binder (`$185,000 USD`)* → `VERIFIED` (`StrictV1`, 4-layer underwriting & reinsurance DAG)
  - `TXN-2026-9043` — *Workers Compensation · Medical Fee-Schedule Payout (`$14,200 USD`)* → `BLOCKED_DRIFT` (unpinned `v3.9.2-unpinned` model weights)
  - `TXN-2026-9044` — *Fleet Auto · Subrogation Deductible Calc (`$32,600 USD`)* → `BLOCKED_DRIFT` (silent policy config mutation `$500` → `$1,500`)
  - `TXN-2026-9045` — *Parametric Weather · Hail Trigger Settlement (`$19,500 USD`)* → `BLOCKED_TAMPER` (Plane-14 Tag Block smuggling inside weather oracle metadata)
  - `TXN-2026-9046` — *Cyber Liability · Incident Response Disbursement (`$74,000 USD`)* → `BLOCKED_TAMPER` (ledger `claimedRootUor` mismatch against derived VCBOM Root UOR)
- **Interactive Capabilities:** Filter by verdict or search ID/policy/LOB/UOR hash; inspect any node in the 4-layer VCBOM DAG; trigger live node mutations (**Simulate Artifact Swap**, **Simulate Config Drift**, **Inject Bidi RLO Tamper**); run offline verification drills (**Test BOM Permutation Invariance**, **Tamper Merkle Checkpoint**, **Tamper VCBOM Statement Bytes**); export the full VCBOM JSON bundle; or ingest a custom transaction via **New Transaction**.

### 2. Compute Registry (`src/components/ComputeRegistryView.tsx`)
- Displays the carrier's 11 pinned compute artifacts and policy configurations in `.vcbom-pins.json`.
- Supports **Approve Compute Artifact or Config Pin (`NR-11`)** with mandatory approver email identity and filing reference.
- Renders a live **Provenance Verdict Distribution (`OB-08`)** donut chart, p95 gate latency, and a searchable/filterable **Blind Provenance Audit Stream (`EF-01..EF-07`)**.

### 3. UOR Lab (`src/components/UorDerivationLabView.tsx`)
- Interactive **Stage-0 Gate & JCS UOR Hash Projector (`projectVcbomManifest`)** loaded with 5 normative golden vectors:
  - `vcbom_permuted_dag.json` (`NR-03`)
  - `vcbom_tag_smuggling.json` (`UR-04`)
  - `vcbom_bidi_rlo.json` (`UR-05`)
  - `vcbom_scotland_rgi.json` (`UR-10`)
  - `vcbom_nfd_precedence.json` (`UR-03` + `UR-08`)
- Live **Total Deterministic Refusal Precedence (`UR-08`)** table and searchable **VCBOM Anti-Vacuity Conformance Matrix (`PD-01..PD-08`)**.

### 4. VCBOM Standard (`src/components/InsurerEconomicsView.tsx`)
- Outlines the four architectural pillars for insurers, reinsurers, and regulators under `WT-06` open-commons governance.
- Includes an interactive **Carrier Provenance Audit & Compliance Value Simulator (`computeVcbomRoi`)** modeling annual review labor savings, PII custody records eliminated, and unpinned compute risk mitigated.

---

## Repository Structure

```text
.
├── index.html                                    # HTML entry point & Google Fonts (Plus Jakarta Sans, DM Sans, JetBrains Mono)
├── metadata.json                                 # Applet metadata
├── package.json                                  # Dependencies, scripts (React 19, Vite 8, Tailwind CSS v4, Lucide icons)
├── tsconfig.json                                 # TypeScript configuration
├── vite.config.ts                                # Vite configuration
└── src/
    ├── App.tsx                                   # 3-zone navigation shell, shared registry/queue state & modal orchestration
    ├── index.css                                 # Tailwind CSS v4 tokens & typography rules
    ├── main.tsx                                  # React DOM mount
    ├── components/
    │   ├── ComputeRegistryView.tsx               # .vcbom-pins.json registry, pin rotation, verdict donut & blind audit stream
    │   ├── InsurerEconomicsView.tsx              # VCBOM standard brief, ecosystem matrix & carrier ROI simulator
    │   ├── NewTransactionModal.tsx               # Accessible dialog to ingest & derive new insurance transaction VCBOMs
    │   ├── ProvenanceReviewWorkspace.tsx         # Transaction review queue, 4-layer DAG, node inspector & 5-step verifier
    │   └── UorDerivationLabView.tsx              # Live Stage-0 + JCS UOR projector, UR-08 precedence & PD-01..PD-08 matrix
    ├── data/
    │   └── vcbomPresets.ts                       # Preset insurance transactions, initial registry pins, vectors & defect matrix
    └── lib/
        ├── vcbomEngine.ts                        # Pure SHA-256, HMAC-SHA256, Stage-0, JCS, VCBOM DAG derivation & verifier
        └── vcbomEngine.test.ts                   # Node.js unit test suite (node:test) verifying crypto & protocol invariants
```

---

## Quick Start & Verification

### 1. Install Dependencies & Start the Dev Server
```bash
npm install
npm run dev
```
The application serves at `http://localhost:3000`.

### 2. Run Pure Logic & Cryptographic Unit Tests
The unit test suite (`node:test`) verifies byte-for-byte parity between the pure TypeScript `sha256Hex` / `hmacSha256Hex` primitives and `node:crypto`, Stage-0 refusal precedence (`UR-08`), `RgiAwareV1` vs. `StrictV1` (`UR-10`), BOM permutation invariance (`NR-03`), incomplete pagination refusal (`NR-01`), bottom-up VCBOM DAG derivation across verified/drift/tamper/mismatch cases, 5-step offline verification + Risk R5 tamper drills, and ROI math:

```bash
npx tsx --test src/lib/vcbomEngine.test.ts
```

### 3. Type-Check & Build for Production
```bash
npm run lint
npm run build
```

---

## Simulation Scope Note

- All **Stage-0 Unicode 17.0.0 checks**, **RFC 8785 JCS canonicalization**, **UTF-8 DAG node/parent sorting**, **71-byte UOR Hash derivation**, **DSSE v1.0 PAE transcripts**, and **RFC 6962 Merkle inclusion proofs** execute deterministically in TypeScript using pure FIPS 180-4 SHA-256.
- For zero-dependency client-side portability, the DSSE signature verification step uses deterministic HMAC-SHA256 against `DEMO_NOTARY_TRUST_KEY` to model the Ed25519 carrier trust bundle key used in production offline notary verifiers.

---

## License

SPDX-License-Identifier: `Apache-2.0` (aligned with `WT-06` Free Open-Commons `MIT OR Apache-2.0` scope).
