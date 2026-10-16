import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const ALG = "aes-256-gcm";
const KEY_LEN = 32;
const IV_LEN = 12;
const TAG_LEN = 16;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;

export type OffsiteCipherEnvelope = {
  magic: string;
  version: 1;
  alg: typeof ALG;
  salt: string;
  iv: string;
  tag: string;
  plainSha256: string;
  nightlyStamp: string;
};

export function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
}

export function encryptPlaintext(
  plain: Buffer,
  passphrase: string,
  nightlyStamp: string,
  plainSha256: string,
): { envelope: OffsiteCipherEnvelope; ciphertext: Buffer } {
  const salt = randomBytes(16);
  const iv = randomBytes(IV_LEN);
  const key = deriveKey(passphrase, salt);
  const cipher = createCipheriv(ALG, key, iv);
  const part1 = cipher.update(plain);
  const part2 = cipher.final();
  const tag = cipher.getAuthTag();
  const ciphertext = Buffer.concat([part1, part2]);
  const envelope: OffsiteCipherEnvelope = {
    magic: "RICKOFF1",
    version: 1,
    alg: ALG,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    plainSha256,
    nightlyStamp,
  };
  return { envelope, ciphertext };
}

export function decryptCiphertext(
  envelope: OffsiteCipherEnvelope,
  ciphertext: Buffer,
  passphrase: string,
): Buffer {
  if (envelope.version !== 1 || envelope.alg !== ALG) {
    throw new Error("OFFSITE_CIPHER_UNSUPPORTED");
  }
  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  if (tag.length !== TAG_LEN) throw new Error("OFFSITE_CIPHER_TAG_INVALID");
  const key = deriveKey(passphrase, salt);
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(tag);
  const part1 = decipher.update(ciphertext);
  const part2 = decipher.final();
  return Buffer.concat([part1, part2]);
}

export function serializeArchive(
  envelope: OffsiteCipherEnvelope,
  ciphertext: Buffer,
): Buffer {
  const header = Buffer.from(JSON.stringify(envelope), "utf8");
  const magic = Buffer.from("RICKOFF1", "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(header.length, 0);
  return Buffer.concat([magic, len, header, ciphertext]);
}

export function parseArchive(buf: Buffer): {
  envelope: OffsiteCipherEnvelope;
  ciphertext: Buffer;
} {
  const magic = buf.subarray(0, 8).toString("utf8");
  if (magic !== "RICKOFF1") throw new Error("OFFSITE_ARCHIVE_MAGIC");
  const headerLen = buf.readUInt32BE(8);
  const headerStart = 12;
  const headerEnd = headerStart + headerLen;
  const envelope = JSON.parse(
    buf.subarray(headerStart, headerEnd).toString("utf8"),
  ) as OffsiteCipherEnvelope;
  const ciphertext = buf.subarray(headerEnd);
  return { envelope, ciphertext };
}
