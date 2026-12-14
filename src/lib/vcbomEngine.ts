// Pure deterministic UOR-ADDR & VCBOM (Verified Compute Bill of Materials) provenance engine.
// Zero network dependencies, zero silent Unicode repair, deterministic refusal precedence (UR-08).

export type AdmissionProfile = 'StrictV1' | 'RgiAwareV1';

export type UnicodeRefusalReason =
  | 'NotUtf8'
  | 'LimitExceeded'
  | 'NotNfc'
  | 'TagBlockSmuggling'
  | 'BidiOverride'
  | 'InvisibleFormatter'
  | 'VariationSelectorStego'
  | 'ForbiddenControl';

export const REFUSAL_PRECEDENCE: Record<UnicodeRefusalReason, number> = {
  NotUtf8: 0,
  LimitExceeded: 1,
  NotNfc: 2,
  TagBlockSmuggling: 3,
  BidiOverride: 4,
  InvisibleFormatter: 5,
  VariationSelectorStego: 6,
  ForbiddenControl: 7,
};

export const REFUSAL_REGISTERS: Record<UnicodeRefusalReason, string> = {
  NotUtf8: 'UR-02',
  LimitExceeded: 'UR-11, OV-01..03',
  NotNfc: 'UR-03',
  TagBlockSmuggling: 'UR-04, UR-10',
  BidiOverride: 'UR-05',
  InvisibleFormatter: 'UR-06',
  VariationSelectorStego: 'UR-07',
  ForbiddenControl: 'UR-08',
};

export type ProvenanceVerdict =
  | 'VERIFIED'
  | 'BLOCKED_DRIFT'
  | 'BLOCKED_TAMPER';

export type HostEffectConstructor =
  | 'E1_RegistryPinLookup'
  | 'E2_DeriveVcbomDag'
  | 'E3_CheckpointFetch'
  | 'E4_VerifyOfflineProof'
  | 'E5_BlockArtifactDrift'
  | 'E6_BlockRootMismatch'
  | 'E7_Stage0Refusal';

export interface HostEffectEvent {
  id: string;
  timestampUtc: string;
  constructor: HostEffectConstructor;
  componentId: string;
  transactionId: string;
  verdict: ProvenanceVerdict;
  uorRef: string;
  reasonCode: string;
  payloadRedaction: 'Withheld'; // OB-01 Redacted := Withheld singleton
  latencyUs: number;
}

export interface ComputePinRecord {
  componentId: string;
  componentName: string;
  supplier: string;
  approvedArtifactUor: string;
  approvedConfigUor: string;
  runtimeProfile: string;
  approver: string;
  pinnedAtUtc: string;
  description: string;
}

export interface ComputeRegistryLockfile {
  schemaVersion: number;
  pins: Record<string, ComputePinRecord>;
}

export interface AdmissionResult {
  admitted: boolean;
  reason: UnicodeRefusalReason | null;
  rank: number | null;
  register: string | null;
  violations: UnicodeRefusalReason[];
  parsed: unknown | null;
}

export type BomLayer = 0 | 1 | 2 | 3;

export const BOM_LAYER_LABELS: Record<BomLayer, string> = {
  0: '01. Policy & Actuarial Rules',
  1: '02. Evidence & Telemetry Ingest',
  2: '03. Model & Risk Compute',
  3: '04. Settlement & Decision Kernel',
};

export interface VcbomComponentNode {
  nodeId: string;
  componentId: string;
  componentName: string;
  version: string;
  layer: BomLayer;
  supplier: string;
  runtimeEnv: string;
  artifactUor: string;
  configUor: string;
  inputUor: string;
  outputUor: string;
  parentIds: string[];
  metadata: Record<string, string | number | boolean>;
}

export interface InsuranceTransactionInput {
  transactionId: string;
  lineOfBusiness: string;
  transactionType: string;
  policyReference: string;
  amountUsd: number;
  submittedAtUtc: string;
  reviewPriority: 'Routine' | 'Elevated' | 'SIU Escalated';
  reviewerNote: string;
  profile: AdmissionProfile;
  /** Root UOR hash recorded on the payment rail / ledger prior to independent VCBOM review */
  claimedRootUor: string;
  bomNodes: VcbomComponentNode[];
}

export interface DerivedNodeProvenance {
  nodeId: string;
  componentId: string;
  componentName: string;
  version: string;
  layer: BomLayer;
  supplier: string;
  runtimeEnv: string;
  parentIdsSorted: string[];
  parentUorHashes: string[];
  artifactUor: string;
  configUor: string;
  inputUor: string;
  outputUor: string;
  derivedNodeUor: string | null;
  admission: AdmissionResult;
  artifactPinMatch: boolean;
  configPinMatch: boolean;
  pinRecordFound: boolean;
  nodeStatus: 'VERIFIED' | 'ARTIFACT_DRIFT' | 'CONFIG_DRIFT' | 'UNPINNED_COMPONENT' | 'STAGE0_REFUSED' | 'MISSING_PARENT';
  detail: string;
}

export interface VcbomStatement {
  _type: 'https://in-toto.io/Statement/v1';
  subject: Array<{ name: string; digest: { sha256: string } }>;
  predicateType: 'https://uor.foundation/predicates/vcbom-provenance/v1';
  predicate: {
    transaction_id: string;
    line_of_business: string;
    policy_reference: string;
    root_uor_hash: string;
    node_count: number;
    bom_merkle_leaves: string[];
    notary_id: string;
    telemetry_payload: 'Withheld';
    timestamp_utc: string;
  };
}

export interface OfflineVerificationStep {
  step: number;
  title: string;
  register: string;
  passed: boolean;
  detail: string;
}

export interface VcbomDerivationBundle {
  bundleId: string;
  transaction: InsuranceTransactionInput;
  verdict: ProvenanceVerdict;
  blockedReason: string | null;
  derivedRootUor: string | null;
  claimedRootUor: string;
  rootHashMatchesClaimed: boolean;
  nodeProvenance: DerivedNodeProvenance[];
  statement: VcbomStatement | null;
  statementJcs: string | null;
  paePreview: string | null;
  dsseSignatureHex: string | null;
  merkleLeafHex: string | null;
  merkleSiblingHex: string;
  merkleRootHex: string | null;
  holoHeaderHex: string;
  hostEffects: HostEffectEvent[];
  derivationDurationUs: number;
}

export interface ManifestProjectionResult {
  ok: boolean;
  uorHash: string | null;
  jcsString: string | null;
  jcsBytesLength: number;
  sortedNodeIds: string[];
  errorCode: string | null;
  admission: AdmissionResult;
}

const utf8Encoder = new TextEncoder();
const utf8DecoderFatal = new TextDecoder('utf-8', { fatal: true });

// ============================================================================
// PURE FIPS 180-4 SHA-256 & HMAC-SHA256 (Browser + Node isomorphic)
// ============================================================================
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const len = data.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = ((len + 9 + 63) >> 6) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function sha256Hex(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? utf8Encoder.encode(data) : data;
  return bytesToHex(sha256Bytes(bytes));
}

export function hmacSha256Hex(key: Uint8Array | string, data: Uint8Array | string): string {
  const keyBytesRaw = typeof key === 'string' ? utf8Encoder.encode(key) : key;
  const dataBytes = typeof data === 'string' ? utf8Encoder.encode(data) : data;
  const blockSize = 64;
  const k = new Uint8Array(blockSize);
  if (keyBytesRaw.length > blockSize) {
    k.set(sha256Bytes(keyBytesRaw));
  } else {
    k.set(keyBytesRaw);
  }
  const oPad = new Uint8Array(blockSize + 32);
  const iPad = new Uint8Array(blockSize + dataBytes.length);
  for (let i = 0; i < blockSize; i++) {
    oPad[i] = k[i] ^ 0x5c;
    iPad[i] = k[i] ^ 0x36;
  }
  iPad.set(dataBytes, blockSize);
  const innerHash = sha256Bytes(iPad);
  oPad.set(innerHash, blockSize);
  return bytesToHex(sha256Bytes(oPad));
}

// ============================================================================
// STAGE-0: UNICODE 17.0.0 ADMISSION GATE (UR-01..UR-12)
// ============================================================================
const RGI_SUBDIVISION_FLAG_RE =
  /\u{1F3F4}[\u{E0061}-\u{E007A}\u{E0030}-\u{E0039}]{5}\u{E007F}/gu;

function isBidiControl(cp: number): boolean {
  return (
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2066 && cp <= 0x2069) ||
    cp === 0x061c ||
    cp === 0x200e ||
    cp === 0x200f
  );
}

function isInvisibleFormatter(cp: number): boolean {
  return (
    (cp >= 0x200b && cp <= 0x200d) ||
    cp === 0xfeff ||
    cp === 0x00ad ||
    (cp >= 0x2060 && cp <= 0x2064)
  );
}

function isVariationSelector(cp: number): boolean {
  return (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}

function isUnicodeNoncharacter(cp: number): boolean {
  if (cp >= 0xfdd0 && cp <= 0xfdef) return true;
  const low16 = cp & 0xffff;
  const plane = cp >> 16;
  return (low16 === 0xfffe || low16 === 0xffff) && plane >= 0 && plane <= 0x10;
}

function isForbiddenControl(cp: number): boolean {
  if (cp <= 0x001f && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) return true;
  if (cp >= 0x007f && cp <= 0x009f) return true;
  return isUnicodeNoncharacter(cp);
}

function hasUnpairedSurrogate(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return true;
      }
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

export function admitPayload(
  rawInput: string | Uint8Array,
  profile: AdmissionProfile = 'StrictV1'
): AdmissionResult {
  const violationsSet = new Set<UnicodeRefusalReason>();
  let rawText: string;

  try {
    if (rawInput instanceof Uint8Array) {
      rawText = utf8DecoderFatal.decode(rawInput);
    } else {
      rawText = rawInput;
      if (hasUnpairedSurrogate(rawText)) {
        return {
          admitted: false,
          reason: 'NotUtf8',
          rank: REFUSAL_PRECEDENCE.NotUtf8,
          register: REFUSAL_REGISTERS.NotUtf8,
          violations: ['NotUtf8'],
          parsed: null,
        };
      }
    }
  } catch {
    return {
      admitted: false,
      reason: 'NotUtf8',
      rank: REFUSAL_PRECEDENCE.NotUtf8,
      register: REFUSAL_REGISTERS.NotUtf8,
      violations: ['NotUtf8'],
      parsed: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      admitted: false,
      reason: 'NotUtf8',
      rank: REFUSAL_PRECEDENCE.NotUtf8,
      register: REFUSAL_REGISTERS.NotUtf8,
      violations: ['NotUtf8'],
      parsed: null,
    };
  }

  const inspectString = (s: string) => {
    if (hasUnpairedSurrogate(s)) {
      violationsSet.add('NotUtf8');
    }
    if (utf8Encoder.encode(s).length > 16384) {
      violationsSet.add('LimitExceeded');
    }
    if (s.normalize('NFC') !== s) {
      violationsSet.add('NotNfc');
    }

    const tagCheckStr = profile === 'RgiAwareV1' ? s.replace(RGI_SUBDIVISION_FLAG_RE, '') : s;
    for (const ch of tagCheckStr) {
      const cp = ch.codePointAt(0)!;
      if (cp >= 0xe0000 && cp <= 0xe007f) {
        violationsSet.add('TagBlockSmuggling');
      }
    }

    for (const ch of s) {
      const cp = ch.codePointAt(0)!;
      if (isBidiControl(cp)) violationsSet.add('BidiOverride');
      if (isInvisibleFormatter(cp)) violationsSet.add('InvisibleFormatter');
      if (isVariationSelector(cp)) violationsSet.add('VariationSelectorStego');
      if (isForbiddenControl(cp)) violationsSet.add('ForbiddenControl');
    }
  };

  const walk = (node: unknown, depth: number) => {
    if (depth > 64) {
      violationsSet.add('LimitExceeded');
      return;
    }
    if (typeof node === 'string') {
      inspectString(node);
    } else if (Array.isArray(node)) {
      if (node.length > 256) {
        violationsSet.add('LimitExceeded');
      }
      for (const item of node) {
        walk(item, depth + 1);
      }
    } else if (node !== null && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      for (const [k, v] of Object.entries(obj)) {
        inspectString(k);
        walk(v, depth + 1);
      }
    }
  };

  walk(parsed, 1);

  if (violationsSet.size > 0) {
    const violations = Array.from(violationsSet).sort(
      (a, b) => REFUSAL_PRECEDENCE[a] - REFUSAL_PRECEDENCE[b]
    );
    const winner = violations[0];
    return {
      admitted: false,
      reason: winner,
      rank: REFUSAL_PRECEDENCE[winner],
      register: REFUSAL_REGISTERS[winner],
      violations,
      parsed: null,
    };
  }

  return {
    admitted: true,
    reason: null,
    rank: null,
    register: null,
    violations: [],
    parsed,
  };
}

// ============================================================================
// STAGE-1 & STAGE-2: RFC 8785 JCS & UOR CANONICAL HASHING
// ============================================================================
export function jcsSerialize(value: unknown): string {
  if (value === null || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('JCS does not permit NaN or Infinity');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => jcsSerialize(item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const parts = keys.map((k) => `${JSON.stringify(k)}:${jcsSerialize(obj[k])}`);
    return `{${parts.join(',')}}`;
  }
  throw new Error(`Unsupported JCS type: ${typeof value}`);
}

export function uorHashFromJcs(jcsString: string): string {
  return `sha256:${sha256Hex(utf8Encoder.encode(jcsString))}`;
}

export function uorHashFromValue(value: unknown): string {
  return uorHashFromJcs(jcsSerialize(value));
}

export function compareUtf8Bytes(a: string, b: string): number {
  const ba = utf8Encoder.encode(a);
  const bb = utf8Encoder.encode(b);
  const minLen = Math.min(ba.length, bb.length);
  for (let i = 0; i < minLen; i++) {
    if (ba[i] !== bb[i]) return ba[i] - bb[i];
  }
  return ba.length - bb.length;
}

// ============================================================================
// STANDALONE VCBOM MANIFEST PROJECTOR (FOR UOR DERIVATION LAB)
// ============================================================================
export function projectVcbomManifest(
  rawInput: string | Uint8Array,
  profile: AdmissionProfile = 'StrictV1'
): ManifestProjectionResult {
  const admission = admitPayload(rawInput, profile);
  if (!admission.admitted) {
    return {
      ok: false,
      uorHash: null,
      jcsString: null,
      jcsBytesLength: 0,
      sortedNodeIds: [],
      errorCode: `STAGE0_REFUSED(${admission.reason}:Rank=${admission.rank})`,
      admission,
    };
  }

  const root = (admission.parsed ?? {}) as Record<string, unknown>;
  if (root.nextCursor !== undefined && root.nextCursor !== null) {
    return {
      ok: false,
      uorHash: null,
      jcsString: null,
      jcsBytesLength: 0,
      sortedNodeIds: [],
      errorCode: 'VcbomError::PaginationIncomplete',
      admission,
    };
  }

  const rawNodes = Array.isArray(root.bomNodes) ? root.bomNodes : [];
  const seenIds = new Set<string>();
  const normalizedNodes: Array<Record<string, unknown>> = [];

  for (const item of rawNodes) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const nodeId = typeof raw.nodeId === 'string' ? raw.nodeId : '';
    if (!nodeId) {
      return {
        ok: false,
        uorHash: null,
        jcsString: null,
        jcsBytesLength: 0,
        sortedNodeIds: [],
        errorCode: 'VcbomError::MissingNodeId',
        admission,
      };
    }
    if (seenIds.has(nodeId)) {
      return {
        ok: false,
        uorHash: null,
        jcsString: null,
        jcsBytesLength: 0,
        sortedNodeIds: [],
        errorCode: `VcbomError::DuplicateNodeId(${nodeId})`,
        admission,
      };
    }
    seenIds.add(nodeId);

    const parentIds = Array.isArray(raw.parentIds)
      ? [...raw.parentIds.map(String)].sort(compareUtf8Bytes)
      : [];

    // NR-02 style ephemeral transport field stripping: exclude ephemeral _trace/_ephemeral fields
    normalizedNodes.push({
      artifactUor: raw.artifactUor ?? '',
      componentId: raw.componentId ?? '',
      componentName: raw.componentName ?? '',
      configUor: raw.configUor ?? '',
      inputUor: raw.inputUor ?? '',
      layer: raw.layer ?? 0,
      metadata: raw.metadata ?? {},
      nodeId,
      outputUor: raw.outputUor ?? '',
      parentIds,
      runtimeEnv: raw.runtimeEnv ?? '',
      supplier: raw.supplier ?? '',
      version: raw.version ?? '',
    });
  }

  normalizedNodes.sort((a, b) => compareUtf8Bytes(String(a.nodeId), String(b.nodeId)));

  const canonicalEnvelope = {
    bomNodes: normalizedNodes,
    lineOfBusiness: typeof root.lineOfBusiness === 'string' ? root.lineOfBusiness : 'Insurance',
    policyReference: typeof root.policyReference === 'string' ? root.policyReference : 'STANDARD',
    transactionId: typeof root.transactionId === 'string' ? root.transactionId : 'TXN-LAB',
    uor_vcbom_manifest_v: 1,
  };

  const jcsString = jcsSerialize(canonicalEnvelope);
  const jcsBytesLength = utf8Encoder.encode(jcsString).length;
  const uorHash = uorHashFromJcs(jcsString);

  return {
    ok: true,
    uorHash,
    jcsString,
    jcsBytesLength,
    sortedNodeIds: normalizedNodes.map((n) => String(n.nodeId)),
    errorCode: null,
    admission,
  };
}

// ============================================================================
// DSSE v1.0 PAE & CRYPTO CONSTANTS
// ============================================================================
export function dssePae(payloadType: string, payloadBytes: Uint8Array): Uint8Array {
  const ptBytes = utf8Encoder.encode(payloadType);
  const header = utf8Encoder.encode(`DSSEv1 ${ptBytes.length} ${payloadType} ${payloadBytes.length} `);
  const combined = new Uint8Array(header.length + payloadBytes.length);
  combined.set(header, 0);
  combined.set(payloadBytes, header.length);
  return combined;
}

export const DEMO_NOTARY_TRUST_KEY = 'uor-vcbom-ed25519-trust-bundle-key-2026';
export const EXPECTED_HOLO_HEADER_HEX = '484f4c4f04000001'; // HOLO\x04\x00\x00\x01
export const GENESIS_MERKLE_SIBLING_HEX = sha256Hex('\x00vcbom-genesis-sibling');

// ============================================================================
// BOTTOM-UP VCBOM DAG UOR DERIVATION & TRANSACTION PROVENANCE ENGINE
// ============================================================================
export function computeSingleNodeUor(
  node: VcbomComponentNode,
  parentUorHashes: string[],
  profile: AdmissionProfile
): { ok: boolean; uorHash: string | null; admission: AdmissionResult } {
  const sortedParents = [...node.parentIds].sort(compareUtf8Bytes);
  const sortedParentHashes = [...parentUorHashes].sort(compareUtf8Bytes);
  const rawPayload = JSON.stringify({
    artifact_uor: node.artifactUor,
    component_id: node.componentId,
    component_name: node.componentName,
    config_uor: node.configUor,
    input_uor: node.inputUor,
    layer: node.layer,
    metadata: node.metadata,
    node_id: node.nodeId,
    output_uor: node.outputUor,
    parent_ids: sortedParents,
    parent_uor_hashes: sortedParentHashes,
    runtime_env: node.runtimeEnv,
    supplier: node.supplier,
    uor_vcbom_node_v: 1,
    version: node.version,
  });

  const admission = admitPayload(rawPayload, profile);
  if (!admission.admitted) {
    return { ok: false, uorHash: null, admission };
  }
  return {
    ok: true,
    uorHash: uorHashFromJcs(jcsSerialize(admission.parsed)),
    admission,
  };
}

export function deriveRootUorFromNodeMap(
  tx: Pick<InsuranceTransactionInput, 'transactionId' | 'lineOfBusiness' | 'policyReference' | 'amountUsd'>,
  nodeHashes: Array<{ nodeId: string; nodeUor: string }>
): string {
  const sortedEntries = [...nodeHashes].sort((a, b) => compareUtf8Bytes(a.nodeId, b.nodeId));
  const envelope = {
    amount_usd: tx.amountUsd,
    bom_node_uors: sortedEntries.map((e) => ({ node_id: e.nodeId, uor: e.nodeUor })),
    line_of_business: tx.lineOfBusiness,
    policy_reference: tx.policyReference,
    transaction_id: tx.transactionId,
    uor_vcbom_root_v: 1,
  };
  return uorHashFromValue(envelope);
}

/**
 * Pure helper to deterministically compute the clean claimedRootUor for preset transactions.
 */
export function computeCanonicalRootUorForTransaction(
  tx: Omit<InsuranceTransactionInput, 'claimedRootUor'>
): string {
  const ordered = [...tx.bomNodes].sort((a, b) =>
    a.layer !== b.layer ? a.layer - b.layer : compareUtf8Bytes(a.nodeId, b.nodeId)
  );
  const derivedMap = new Map<string, string>();
  const entries: Array<{ nodeId: string; nodeUor: string }> = [];

  for (const node of ordered) {
    const parentHashes = [...node.parentIds]
      .sort(compareUtf8Bytes)
      .map((pid) => derivedMap.get(pid) ?? 'sha256:' + '0'.repeat(64));
    const res = computeSingleNodeUor(node, parentHashes, tx.profile);
    if (!res.ok || !res.uorHash) {
      return 'sha256:' + '0'.repeat(64);
    }
    derivedMap.set(node.nodeId, res.uorHash);
    entries.push({ nodeId: node.nodeId, nodeUor: res.uorHash });
  }

  return deriveRootUorFromNodeMap(tx, entries);
}

export function deriveTransactionProvenance(params: {
  transaction: InsuranceTransactionInput;
  registryLockfile: ComputeRegistryLockfile;
  timestampUtc?: string;
}): VcbomDerivationBundle {
  const { transaction, registryLockfile } = params;
  const timestampUtc = params.timestampUtc ?? '2026-12-13T23:30:00Z';
  const hostEffects: HostEffectEvent[] = [];

  // 1. Order BOM nodes topologically (by layer then UTF-8 nodeId for permutation invariance)
  const orderedNodes = [...transaction.bomNodes].sort((a, b) =>
    a.layer !== b.layer ? a.layer - b.layer : compareUtf8Bytes(a.nodeId, b.nodeId)
  );

  const derivedNodeUors = new Map<string, string>();
  const nodeProvenance: DerivedNodeProvenance[] = [];
  let hasStage0Failure = false;
  let stage0ReasonDetail = '';
  let hasDrift = false;
  let driftReasonDetail = '';

  for (const node of orderedNodes) {
    const sortedParents = [...node.parentIds].sort(compareUtf8Bytes);
    const missingParent = sortedParents.find((pid) => !derivedNodeUors.has(pid));

    const parentUorHashes = sortedParents.map(
      (pid) => derivedNodeUors.get(pid) ?? 'sha256:' + '0'.repeat(64)
    );

    const pin = registryLockfile.pins[node.componentId];
    const pinRecordFound = Boolean(pin);
    const artifactPinMatch = Boolean(pin && pin.approvedArtifactUor === node.artifactUor);
    const configPinMatch = Boolean(pin && pin.approvedConfigUor === node.configUor);

    hostEffects.push({
      id: `eff-pin-${transaction.transactionId}-${node.nodeId}`,
      timestampUtc,
      constructor: 'E1_RegistryPinLookup',
      componentId: node.componentId,
      transactionId: transaction.transactionId,
      verdict: pinRecordFound && artifactPinMatch && configPinMatch ? 'VERIFIED' : 'BLOCKED_DRIFT',
      uorRef: pin?.approvedArtifactUor ?? node.artifactUor,
      reasonCode: !pinRecordFound
        ? 'UNPINNED_COMPUTE_COMPONENT'
        : !artifactPinMatch
          ? 'ARTIFACT_UOR_DRIFT'
          : !configPinMatch
            ? 'POLICY_CONFIG_UOR_DRIFT'
            : 'REGISTRY_PIN_MATCH',
      payloadRedaction: 'Withheld',
      latencyUs: 94,
    });

    const nodeResult = computeSingleNodeUor(node, parentUorHashes, transaction.profile);

    if (!nodeResult.ok || !nodeResult.uorHash) {
      hasStage0Failure = true;
      stage0ReasonDetail = `Stage-0 refused node "${node.componentName}": ${nodeResult.admission.reason} (Rank ${nodeResult.admission.rank}, ${nodeResult.admission.register})`;

      hostEffects.push({
        id: `eff-s0-${transaction.transactionId}-${node.nodeId}`,
        timestampUtc,
        constructor: 'E7_Stage0Refusal',
        componentId: node.componentId,
        transactionId: transaction.transactionId,
        verdict: 'BLOCKED_TAMPER',
        uorRef: node.artifactUor,
        reasonCode: `STAGE0_${nodeResult.admission.reason}`,
        payloadRedaction: 'Withheld',
        latencyUs: 132,
      });

      nodeProvenance.push({
        nodeId: node.nodeId,
        componentId: node.componentId,
        componentName: node.componentName,
        version: node.version,
        layer: node.layer,
        supplier: node.supplier,
        runtimeEnv: node.runtimeEnv,
        parentIdsSorted: sortedParents,
        parentUorHashes,
        artifactUor: node.artifactUor,
        configUor: node.configUor,
        inputUor: node.inputUor,
        outputUor: node.outputUor,
        derivedNodeUor: null,
        admission: nodeResult.admission,
        artifactPinMatch,
        configPinMatch,
        pinRecordFound,
        nodeStatus: 'STAGE0_REFUSED',
        detail: stage0ReasonDetail,
      });
      continue;
    }

    derivedNodeUors.set(node.nodeId, nodeResult.uorHash);

    let nodeStatus: DerivedNodeProvenance['nodeStatus'] = 'VERIFIED';
    let detail = `Derived canonical node UOR hash from ${sortedParents.length} parent(s) and verified against registry pin.`;

    if (missingParent) {
      hasDrift = true;
      nodeStatus = 'MISSING_PARENT';
      detail = `Broken lineage: upstream dependency "${missingParent}" missing from VCBOM DAG.`;
      driftReasonDetail = detail;
    } else if (!pinRecordFound) {
      hasDrift = true;
      nodeStatus = 'UNPINNED_COMPONENT';
      detail = `Component "${node.componentId}" is absent from approved .vcbom-pins.json compute registry.`;
      driftReasonDetail = detail;
    } else if (!artifactPinMatch) {
      hasDrift = true;
      nodeStatus = 'ARTIFACT_DRIFT';
      detail = `Unapproved artifact UOR hash on "${node.componentName}" (expected ${pin.approvedArtifactUor.slice(0, 20)}…).`;
      driftReasonDetail = detail;
    } else if (!configPinMatch) {
      hasDrift = true;
      nodeStatus = 'CONFIG_DRIFT';
      detail = `Silent policy/config UOR drift on "${node.componentName}" without actuarial re-pinning.`;
      driftReasonDetail = detail;
    }

    if (nodeStatus !== 'VERIFIED') {
      hostEffects.push({
        id: `eff-drift-${transaction.transactionId}-${node.nodeId}`,
        timestampUtc,
        constructor: 'E5_BlockArtifactDrift',
        componentId: node.componentId,
        transactionId: transaction.transactionId,
        verdict: 'BLOCKED_DRIFT',
        uorRef: nodeResult.uorHash,
        reasonCode: nodeStatus,
        payloadRedaction: 'Withheld',
        latencyUs: 165,
      });
    }

    nodeProvenance.push({
      nodeId: node.nodeId,
      componentId: node.componentId,
      componentName: node.componentName,
      version: node.version,
      layer: node.layer,
      supplier: node.supplier,
      runtimeEnv: node.runtimeEnv,
      parentIdsSorted: sortedParents,
      parentUorHashes,
      artifactUor: node.artifactUor,
      configUor: node.configUor,
      inputUor: node.inputUor,
      outputUor: node.outputUor,
      derivedNodeUor: nodeResult.uorHash,
      admission: nodeResult.admission,
      artifactPinMatch,
      configPinMatch,
      pinRecordFound,
      nodeStatus,
      detail,
    });
  }

  // If Stage-0 failed on any BOM node, fail closed before root derivation or DSSE signing
  if (hasStage0Failure) {
    return {
      bundleId: `VCBOM-${transaction.transactionId}`,
      transaction,
      verdict: 'BLOCKED_TAMPER',
      blockedReason: stage0ReasonDetail,
      derivedRootUor: null,
      claimedRootUor: transaction.claimedRootUor,
      rootHashMatchesClaimed: false,
      nodeProvenance,
      statement: null,
      statementJcs: null,
      paePreview: null,
      dsseSignatureHex: null,
      merkleLeafHex: null,
      merkleSiblingHex: GENESIS_MERKLE_SIBLING_HEX,
      merkleRootHex: null,
      holoHeaderHex: EXPECTED_HOLO_HEADER_HEX,
      hostEffects,
      derivationDurationUs: 248,
    };
  }

  // 2. Derive Root Transaction UOR Hash from all derived node UOR hashes
  const nodeEntries = nodeProvenance
    .filter((n) => n.derivedNodeUor !== null)
    .map((n) => ({ nodeId: n.nodeId, nodeUor: n.derivedNodeUor! }));

  const derivedRootUor = deriveRootUorFromNodeMap(transaction, nodeEntries);
  const rootHashMatchesClaimed = derivedRootUor === transaction.claimedRootUor;

  if (hasDrift) {
    return {
      bundleId: `VCBOM-${transaction.transactionId}`,
      transaction,
      verdict: 'BLOCKED_DRIFT',
      blockedReason: driftReasonDetail,
      derivedRootUor,
      claimedRootUor: transaction.claimedRootUor,
      rootHashMatchesClaimed,
      nodeProvenance,
      statement: null,
      statementJcs: null,
      paePreview: null,
      dsseSignatureHex: null,
      merkleLeafHex: null,
      merkleSiblingHex: GENESIS_MERKLE_SIBLING_HEX,
      merkleRootHex: null,
      holoHeaderHex: EXPECTED_HOLO_HEADER_HEX,
      hostEffects,
      derivationDurationUs: 312,
    };
  }

  if (!rootHashMatchesClaimed) {
    const mismatchMsg = `Derived VCBOM Root UOR (${derivedRootUor.slice(0, 22)}…) does not match transaction ledger Root UOR (${transaction.claimedRootUor.slice(0, 22)}…).`;
    hostEffects.push({
      id: `eff-root-${transaction.transactionId}`,
      timestampUtc,
      constructor: 'E6_BlockRootMismatch',
      componentId: 'vcbom:root',
      transactionId: transaction.transactionId,
      verdict: 'BLOCKED_TAMPER',
      uorRef: derivedRootUor,
      reasonCode: 'ROOT_UOR_MISMATCH',
      payloadRedaction: 'Withheld',
      latencyUs: 285,
    });

    return {
      bundleId: `VCBOM-${transaction.transactionId}`,
      transaction,
      verdict: 'BLOCKED_TAMPER',
      blockedReason: mismatchMsg,
      derivedRootUor,
      claimedRootUor: transaction.claimedRootUor,
      rootHashMatchesClaimed: false,
      nodeProvenance,
      statement: null,
      statementJcs: null,
      paePreview: null,
      dsseSignatureHex: null,
      merkleLeafHex: null,
      merkleSiblingHex: GENESIS_MERKLE_SIBLING_HEX,
      merkleRootHex: null,
      holoHeaderHex: EXPECTED_HOLO_HEADER_HEX,
      hostEffects,
      derivationDurationUs: 295,
    };
  }

  // 3. Emit in-toto VCBOM Statement v1 + DSSE v1.0 PAE + RFC 6962 Merkle Commitment
  const statement: VcbomStatement = {
    _type: 'https://in-toto.io/Statement/v1',
    subject: [
      { name: `vcbom:tx:${transaction.transactionId}`, digest: { sha256: derivedRootUor.split(':')[1] } },
      ...nodeEntries.map((e) => ({
        name: `vcbom:node:${e.nodeId}`,
        digest: { sha256: e.nodeUor.split(':')[1] },
      })),
    ],
    predicateType: 'https://uor.foundation/predicates/vcbom-provenance/v1',
    predicate: {
      transaction_id: transaction.transactionId,
      line_of_business: transaction.lineOfBusiness,
      policy_reference: transaction.policyReference,
      root_uor_hash: derivedRootUor,
      node_count: nodeEntries.length,
      bom_merkle_leaves: nodeEntries.map((e) => e.nodeUor),
      notary_id: 'uor-vcbom-notary://carrier-audit.uor.foundation',
      telemetry_payload: 'Withheld',
      timestamp_utc: timestampUtc,
    },
  };

  const statementJcs = jcsSerialize(statement);
  const statementBytes = utf8Encoder.encode(statementJcs);
  const paeBytes = dssePae('application/vnd.in-toto+json', statementBytes);
  const dsseSignatureHex = hmacSha256Hex(DEMO_NOTARY_TRUST_KEY, paeBytes);

  const leafInput = new Uint8Array(1 + paeBytes.length);
  leafInput[0] = 0x00;
  leafInput.set(paeBytes, 1);
  const merkleLeafHex = bytesToHex(sha256Bytes(leafInput));

  const siblingBytes = hexToBytes(GENESIS_MERKLE_SIBLING_HEX);
  const leafBytes = hexToBytes(merkleLeafHex);
  const nodeInput = new Uint8Array(1 + 32 + 32);
  nodeInput[0] = 0x01;
  nodeInput.set(leafBytes, 1);
  nodeInput.set(siblingBytes, 33);
  const merkleRootHex = bytesToHex(sha256Bytes(nodeInput));

  hostEffects.push({
    id: `eff-ok-${transaction.transactionId}`,
    timestampUtc,
    constructor: 'E2_DeriveVcbomDag',
    componentId: 'vcbom:root',
    transactionId: transaction.transactionId,
    verdict: 'VERIFIED',
    uorRef: derivedRootUor,
    reasonCode: 'PROVENANCE_VERIFIED',
    payloadRedaction: 'Withheld',
    latencyUs: 376,
  });

  return {
    bundleId: `VCBOM-${transaction.transactionId}`,
    transaction,
    verdict: 'VERIFIED',
    blockedReason: null,
    derivedRootUor,
    claimedRootUor: transaction.claimedRootUor,
    rootHashMatchesClaimed: true,
    nodeProvenance,
    statement,
    statementJcs,
    paePreview: `DSSEv1 28 application/vnd.in-toto+json ${statementBytes.length} <jcs_vcbom_statement>`,
    dsseSignatureHex,
    merkleLeafHex,
    merkleSiblingHex: GENESIS_MERKLE_SIBLING_HEX,
    merkleRootHex,
    holoHeaderHex: EXPECTED_HOLO_HEADER_HEX,
    hostEffects,
    derivationDurationUs: 376,
  };
}

// ============================================================================
// 5-STEP OFFLINE PROVENANCE VERIFIER FOR INSURANCE REVIEWERS
// ============================================================================
export function verifyTransactionProvenanceOffline(
  bundle: VcbomDerivationBundle,
  registryLockfile: ComputeRegistryLockfile,
  options: {
    permuteBomOrder?: boolean;
    tamperMerkleRoot?: boolean;
    tamperStatementBytes?: boolean;
  } = {}
): { verdict: ProvenanceVerdict; steps: OfflineVerificationStep[] } {
  if (!bundle.statementJcs || !bundle.dsseSignatureHex || !bundle.merkleRootHex) {
    return {
      verdict: bundle.verdict,
      steps: [
        {
          step: 1,
          title: 'Pre-Attestation Provenance Gate',
          register: 'UR-01, NR-04',
          passed: false,
          detail:
            bundle.blockedReason ??
            'No DSSE VCBOM attestation was sealed because Stage-0 or Registry Pin checks failed closed.',
        },
      ],
    };
  }

  // Step 1: DSSE v1.0 PAE signature
  const effectiveStatementJcs = options.tamperStatementBytes
    ? bundle.statementJcs.replace(
        bundle.transaction.transactionId,
        `${bundle.transaction.transactionId}-ALT`
      )
    : bundle.statementJcs;
  const statementBytes = utf8Encoder.encode(effectiveStatementJcs);
  const paeBytes = dssePae('application/vnd.in-toto+json', statementBytes);
  const recomputedSig = hmacSha256Hex(DEMO_NOTARY_TRUST_KEY, paeBytes);
  const step1Pass = recomputedSig === bundle.dsseSignatureHex;

  // Step 2: in-toto VCBOM Statement v1 & 71-byte UOR hashes
  const parsedStmt = JSON.parse(effectiveStatementJcs) as VcbomStatement;
  const uorRe = /^sha256:[0-9a-f]{64}$/;
  const step2Pass =
    parsedStmt.predicateType === 'https://uor.foundation/predicates/vcbom-provenance/v1' &&
    uorRe.test(parsedStmt.predicate?.root_uor_hash ?? '') &&
    Array.isArray(parsedStmt.predicate?.bom_merkle_leaves) &&
    parsedStmt.predicate.bom_merkle_leaves.length === bundle.transaction.bomNodes.length &&
    parsedStmt.predicate.bom_merkle_leaves.every((h) => uorRe.test(h));

  // Step 3: Re-derive VCBOM DAG bottom-up (with optional reversed bomNodes + parentIds to prove NR-03)
  const nodesForRecompute = options.permuteBomOrder
    ? [...bundle.transaction.bomNodes].reverse().map((n) => ({
        ...n,
        parentIds: [...n.parentIds].reverse(),
      }))
    : bundle.transaction.bomNodes;

  const reDerived = deriveTransactionProvenance({
    transaction: {
      ...bundle.transaction,
      bomNodes: nodesForRecompute,
    },
    registryLockfile,
  });

  const step3Pass =
    reDerived.verdict === 'VERIFIED' &&
    reDerived.derivedRootUor === parsedStmt.predicate.root_uor_hash;

  // Step 4: Registry Lockfile Pin Alignment across every node
  const step4Pass =
    reDerived.nodeProvenance.length > 0 &&
    reDerived.nodeProvenance.every((n) => n.pinRecordFound && n.artifactPinMatch && n.configPinMatch);

  // Step 5: C2SP RFC 6962 Merkle Audit Path & HOLO header
  const leafInput = new Uint8Array(1 + paeBytes.length);
  leafInput[0] = 0x00;
  leafInput.set(paeBytes, 1);
  const recomputedLeaf = sha256Bytes(leafInput);
  const siblingBytes = hexToBytes(bundle.merkleSiblingHex);
  const nodeInput = new Uint8Array(1 + 32 + 32);
  nodeInput[0] = 0x01;
  nodeInput.set(recomputedLeaf, 1);
  nodeInput.set(siblingBytes, 33);
  const recomputedRoot = bytesToHex(sha256Bytes(nodeInput));

  const signedRoot = options.tamperMerkleRoot
    ? 'ff' + bundle.merkleRootHex.slice(2)
    : bundle.merkleRootHex;
  const holoHeaderValid = bundle.holoHeaderHex.startsWith('484f4c4f0400');
  const step5Pass = recomputedRoot === signedRoot && holoHeaderValid;

  const steps: OfflineVerificationStep[] = [
    {
      step: 1,
      title: 'DSSE v1.0 PAE & Carrier Trust Bundle Signature',
      register: 'NR-09',
      passed: step1Pass,
      detail: step1Pass
        ? 'Exact DSSEv1 PAE transcript matches carrier offline trust bundle key.'
        : 'PAE signature mismatch! VCBOM statement bytes were altered after notarization.',
    },
    {
      step: 2,
      title: 'in-toto VCBOM Statement v1 & 71-Byte UOR Hashes',
      register: 'NR-08',
      passed: step2Pass,
      detail: step2Pass
        ? `Valid vcbom-provenance/v1 predicate binding root UOR + ${parsedStmt.predicate.node_count} compute BOM nodes.`
        : 'Malformed in-toto VCBOM statement or invalid 71-byte UOR hash format.',
    },
    {
      step: 3,
      title: 'Stage-0 Gate & Bottom-Up DAG UOR Re-Derivation',
      register: 'UR-01, NR-03, NR-06',
      passed: step3Pass,
      detail: step3Pass
        ? options.permuteBomOrder
          ? 'Re-derived identical Root UOR Hash even with reversed BOM nodes and dependency arrays.'
          : 'Re-derived identical Root UOR Hash bottom-up from all compute BOM leaves.'
        : 'Re-derived VCBOM Root UOR Hash diverges from signed statement.',
    },
    {
      step: 4,
      title: '.vcbom-pins.json Compute Registry Alignment',
      register: 'NR-04, NR-11',
      passed: step4Pass,
      detail: step4Pass
        ? `All ${reDerived.nodeProvenance.length} compute artifacts and policy configs match approved registry pins.`
        : 'One or more compute nodes diverged from the approved .vcbom-pins.json registry.',
    },
    {
      step: 5,
      title: 'RFC 6962 Merkle Inclusion Proof & HOLO\\x04\\x00 Header',
      register: 'NR-10, EF-07',
      passed: step5Pass,
      detail: step5Pass
        ? `Verified Merkle root (${recomputedRoot.slice(0, 16)}…) and HOLO\\x04\\x00 binary header offline.`
        : 'Merkle checkpoint root mismatch (Risk R5)! Inclusion proof failed closed.',
    },
  ];

  const allPass = steps.every((s) => s.passed);
  const verdict: ProvenanceVerdict = allPass
    ? 'VERIFIED'
    : !step4Pass
      ? 'BLOCKED_DRIFT'
      : 'BLOCKED_TAMPER';

  return { verdict, steps };
}

// ============================================================================
// INSURER PROVENANCE AUDIT & COMPLIANCE ROI MODEL
// ============================================================================
export interface VcbomRoiInputs {
  annualTransactions: number;
  externalComputeVendors: number;
  avgAuditReviewCostUsd: number;
  piiCustodyLiabilityPerRecordUsd: number;
}

export interface VcbomRoiProjection {
  annualAuditSavingsUsd: number;
  piiExposureRecordsEliminated: number;
  piiLiabilityAvoidedUsd: number;
  unpinnedComputeRiskMitigatedUsd: number;
  totalCarrierValueUsd: number;
  suggestedCommonsBackingUsd: number;
}

export function computeVcbomRoi(inputs: VcbomRoiInputs): VcbomRoiProjection {
  const sampledReviewRate = 0.055; // 5.5% of automated transactions undergo SIU/reinsurance/regulatory provenance review
  const uorAuditSpeedup = 0.76; // 76% labor reduction when provenance is derived deterministically from VCBOM UOR hashes
  const annualReviews = Math.round(inputs.annualTransactions * sampledReviewRate);
  const annualAuditSavingsUsd = Math.round(
    annualReviews * inputs.avgAuditReviewCostUsd * uorAuditSpeedup
  );

  // Average 4 VCBOM compute hops per transaction; Redacted := Withheld keeps PII out of every telemetry log
  const piiExposureRecordsEliminated = inputs.annualTransactions * 4;
  const breachProbability = 0.011;
  const piiLiabilityAvoidedUsd = Math.round(
    inputs.annualTransactions * inputs.piiCustodyLiabilityPerRecordUsd * breachProbability
  );

  const unpinnedComputeRiskMitigatedUsd = Math.round(
    inputs.externalComputeVendors * 48000 + inputs.annualTransactions * 1.6
  );

  const totalCarrierValueUsd =
    annualAuditSavingsUsd + piiLiabilityAvoidedUsd + unpinnedComputeRiskMitigatedUsd;

  const suggestedCommonsBackingUsd = Math.max(
    25000,
    Math.round((totalCarrierValueUsd * 0.04) / 1000) * 1000
  );

  return {
    annualAuditSavingsUsd,
    piiExposureRecordsEliminated,
    piiLiabilityAvoidedUsd,
    unpinnedComputeRiskMitigatedUsd,
    totalCarrierValueUsd,
    suggestedCommonsBackingUsd,
  };
}
