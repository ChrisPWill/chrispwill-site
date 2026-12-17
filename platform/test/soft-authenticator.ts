// A minimal software passkey, so the tests can run full WebAuthn ceremonies.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

const sha256 = (b: Uint8Array | string) => new Uint8Array(createHash("sha256").update(b).digest());
const concat = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
const b64 = (b: Uint8Array) => isoBase64URL.fromBuffer(new Uint8Array(b));

export class SoftAuthenticator {
  private keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
  readonly credentialId = new Uint8Array(randomBytes(16));
  private counter = 0;
  userHandle?: string;

  constructor(private rpId: string, private origin: string) {}

  get id() {
    return b64(this.credentialId);
  }

  private cosePublicKey() {
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    return isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2], // kty: EC2
        [3, -7], // alg: ES256
        [-1, 1], // crv: P-256
        [-2, isoBase64URL.toBuffer(jwk.x!)],
        [-3, isoBase64URL.toBuffer(jwk.y!)],
      ]),
    );
  }

  private authData(flags: number, attested?: Uint8Array) {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(this.counter);
    return concat(sha256(this.rpId), new Uint8Array([flags]), counter, attested ?? new Uint8Array());
  }

  register(options: any, origin = this.origin) {
    this.userHandle = options.user.id;
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin, crossOrigin: false }),
    );
    const idLen = Buffer.alloc(2);
    idLen.writeUInt16BE(this.credentialId.length);
    const attested = concat(new Uint8Array(16), idLen, this.credentialId, this.cosePublicKey());
    const authData = this.authData(0x45, attested); // UP | UV | AT
    const attestationObject = isoCBOR.encode(
      new Map<string, unknown>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]) as never,
    );
    return {
      id: this.id,
      rawId: this.id,
      type: "public-key" as const,
      response: { clientDataJSON: b64(clientDataJSON), attestationObject: b64(attestationObject), transports: ["internal" as const] },
      clientExtensionResults: {},
    };
  }

  authenticate(options: any, origin = this.origin) {
    this.counter += 1;
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({ type: "webauthn.get", challenge: options.challenge, origin, crossOrigin: false }),
    );
    const authenticatorData = this.authData(0x05); // UP | UV
    const signature = sign("sha256", concat(authenticatorData, sha256(clientDataJSON)), this.keys.privateKey);
    return {
      id: this.id,
      rawId: this.id,
      type: "public-key" as const,
      response: {
        clientDataJSON: b64(clientDataJSON),
        authenticatorData: b64(authenticatorData),
        signature: b64(new Uint8Array(signature)),
        userHandle: this.userHandle,
      },
      clientExtensionResults: {},
    };
  }
}
