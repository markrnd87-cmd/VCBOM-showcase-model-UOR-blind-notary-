import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  admitPayload,
  computeVcbomRoi,
  deriveTransactionProvenance,
  hmacSha256Hex,
  projectVcbomManifest,
  sha256Hex,
  verifyTransactionProvenanceOffline,
} from './vcbomEngine';
import {
  createInitialComputeRegistry,
  GOLDEN_VCBOM_VECTORS,
  INITIAL_TRANSACTIONS,
} from '../data/vcbomPresets';

test('Pure TS SHA-256 and HMAC-SHA256 match Node node:crypto byte-for-byte', () => {
  const sample = 'DSSEv1 28 application/vnd.in-toto+json 55 {"vcbom":"TXN-2026-9041 🏴󠁧󠁢󠁳󠁣󠁴󠁿"}';
  const expectedHash = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
  assert.equal(sha256Hex(sample), expectedHash);

  const key = 'uor-vcbom-ed25519-trust-bundle-key-2026';
  const expectedHmac = crypto.createHmac('sha256', key).update(sample, 'utf8').digest('hex');
  assert.equal(hmacSha256Hex(key, sample), expectedHmac);
});

test('Stage-0 enforces Total Deterministic Refusal Precedence (UR-08)', () => {
  const multi = JSON.stringify({
    bomNodes: [{ nodeId: 'n1', metadata: { note: '42 Cafe\u0301 Street \u202eSpoof' } }],
  });
  const res = admitPayload(multi, 'StrictV1');
  assert.equal(res.admitted, false);
  assert.equal(res.reason, 'NotNfc');
  assert.equal(res.rank, 2);
  assert.ok(res.violations.includes('BidiOverride'));
});

test('Stage-0 RgiAwareV1 permits UTS #51 Scotland flag while blocking Plane-14 smuggling (UR-10)', () => {
  const scotlandFlag = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}';
  const validRgi = JSON.stringify({ note: `Reciprocal territory ${scotlandFlag}` });
  assert.equal(admitPayload(validRgi, 'StrictV1').reason, 'TagBlockSmuggling');
  assert.equal(admitPayload(validRgi, 'RgiAwareV1').admitted, true);

  const smuggled = JSON.stringify({
    note: `Reciprocal territory ${scotlandFlag} \u{E0041}\u{E0050}\u{E0050}`,
  });
  assert.equal(admitPayload(smuggled, 'RgiAwareV1').reason, 'TagBlockSmuggling');
});

test('VCBOM manifest projection is permutation-invariant (NR-03) and fails closed on incomplete pagination (NR-01)', () => {
  const vecA = GOLDEN_VCBOM_VECTORS[0];
  const projA = projectVcbomManifest(vecA.payload, vecA.profile);
  assert.equal(projA.ok, true);
  assert.equal(projA.uorHash?.length, 71);

  const parsed = JSON.parse(vecA.payload) as { bomNodes: Array<{ nodeId: string }> };
  const reversed = { ...parsed, bomNodes: [...parsed.bomNodes].reverse() };
  const projB = projectVcbomManifest(JSON.stringify(reversed), vecA.profile);
  assert.equal(projB.ok, true);
  assert.equal(projA.uorHash, projB.uorHash);

  const paginated = { ...parsed, nextCursor: 'page-2' };
  const projPaged = projectVcbomManifest(JSON.stringify(paginated), vecA.profile);
  assert.equal(projPaged.ok, false);
  assert.equal(projPaged.errorCode, 'VcbomError::PaginationIncomplete');
});

test('VCBOM DAG bottom-up derivation verifies clean transactions and detects drift, Stage-0 tamper, and root mismatch', () => {
  const registry = createInitialComputeRegistry();

  // TXN-2026-9041: Verified Auto Collision Settlement
  const bundle9041 = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[0],
    registryLockfile: registry,
  });
  assert.equal(bundle9041.verdict, 'VERIFIED');
  assert.equal(bundle9041.rootHashMatchesClaimed, true);
  assert.equal(bundle9041.nodeProvenance.length, 4);
  assert.ok(bundle9041.hostEffects.every((e) => e.payloadRedaction === 'Withheld'));

  // 5-Step Offline Verification passes even when BOM nodes & parentIds are permuted
  const offlineClean = verifyTransactionProvenanceOffline(bundle9041, registry, {
    permuteBomOrder: true,
  });
  assert.equal(offlineClean.verdict, 'VERIFIED');
  assert.equal(offlineClean.steps.length, 5);
  assert.ok(offlineClean.steps.every((s) => s.passed));

  // Tampering Merkle checkpoint fails Step 5 closed (Risk R5)
  const offlineMerkleFail = verifyTransactionProvenanceOffline(bundle9041, registry, {
    tamperMerkleRoot: true,
  });
  assert.equal(offlineMerkleFail.verdict, 'BLOCKED_TAMPER');
  assert.equal(offlineMerkleFail.steps[4].passed, false);

  // TXN-2026-9043: Unpinned model weights -> BLOCKED_DRIFT
  const bundle9043 = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[2],
    registryLockfile: registry,
  });
  assert.equal(bundle9043.verdict, 'BLOCKED_DRIFT');

  // TXN-2026-9044: Policy config drift -> BLOCKED_DRIFT with valid derivedRootUor
  const bundle9044 = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[3],
    registryLockfile: registry,
  });
  assert.equal(bundle9044.verdict, 'BLOCKED_DRIFT');
  assert.ok(bundle9044.derivedRootUor && !bundle9044.derivedRootUor.endsWith('00000000'));

  // TXN-2026-9045: Plane-14 Tag Smuggling -> BLOCKED_TAMPER (Stage-0)
  const bundle9045 = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[4],
    registryLockfile: registry,
  });
  assert.equal(bundle9045.verdict, 'BLOCKED_TAMPER');

  // TXN-2026-9046: Ledger root mismatch -> BLOCKED_TAMPER
  const bundle9046 = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[5],
    registryLockfile: registry,
  });
  assert.equal(bundle9046.verdict, 'BLOCKED_TAMPER');
  assert.equal(bundle9046.rootHashMatchesClaimed, false);
});

test('VCBOM Insurer ROI calculator returns deterministic savings', () => {
  const roi = computeVcbomRoi({
    annualTransactions: 150000,
    externalComputeVendors: 16,
    avgAuditReviewCostUsd: 380,
    piiCustodyLiabilityPerRecordUsd: 165,
  });
  assert.ok(roi.annualAuditSavingsUsd > 0);
  assert.equal(roi.piiExposureRecordsEliminated, 600000);
  assert.ok(roi.totalCarrierValueUsd > roi.suggestedCommonsBackingUsd);
});
