// identity.js — Cryptographic identity for AI agents.
// Uses WebCrypto for real ECDSA P-256 keypair generation (browser-native).
// DID minted in the format: did:agentledger:<base32-fingerprint>

function b64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(data) {
  const enc = new TextEncoder();
  const buf = typeof data === 'string' ? enc.encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return new Uint8Array(hash);
}

export async function issueCredential({ agentId, name, deployer, model, version, policy }) {
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const pubJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const pubRaw = await crypto.subtle.exportKey('raw', kp.publicKey);
  const pubBytes = new Uint8Array(pubRaw);
  const fp = await sha256(pubBytes);
  const fpHex = bytesToHex(fp).slice(0, 32);

  const did = `did:agentledger:${fpHex.slice(0, 8)}-${fpHex.slice(8, 16)}-${fpHex.slice(16, 24)}`;

  const vdc = {
    '@context': ['https://www.w3.org/ns/credentials/v2', 'https://agentledger.io/contexts/v1'],
    type: ['VerifiableCredential', 'AgentIdentityCredential'],
    issuer: 'did:agentledger:bureau',
    issuanceDate: new Date().toISOString(),
    credentialSubject: {
      id: did,
      agentId,
      agentName: name,
      deployer,
      model,
      version,
      authorizedTransactionTypes: policy.txTypes,
      maxTransactionAmount: policy.maxAmount,
      allowedHours: policy.allowedHours,
      allowedCounterparties: policy.allowedCounterparties
    },
    proof: {
      type: 'EcdsaSecp256r1Signature2019',
      created: new Date().toISOString(),
      proofPurpose: 'assertionMethod',
      verificationMethod: `${did}#key-1`,
      jws: b64url(pubBytes).slice(0, 64) + '...'
    }
  };

  return { did, publicKey: pubJwk, publicKeyHex: bytesToHex(pubBytes), vdc, fingerprint: fpHex };
}

export function shortDid(did) {
  if (!did) return '';
  return did.length > 30 ? did.slice(0, 22) + '…' + did.slice(-6) : did;
}
