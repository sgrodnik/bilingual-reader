import { createCipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stdin, stdout } from "node:process";

const inputPath = resolve(process.argv[2] || "book.json");
const outputPath = resolve(process.argv[3] || "book.json.enc");
const iterations = 310_000;

function readSecret(prompt) {
  if (process.env.BILINGUAL_READER_KEY) return Promise.resolve(process.env.BILINGUAL_READER_KEY);
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Set BILINGUAL_READER_KEY or run this command in an interactive terminal.");
  }
  return new Promise((resolveSecret) => {
    let secret = "";
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    const onData = (chunk) => {
      for (const character of chunk.toString("utf8")) {
        if (character === "\u0003") {
          stdin.setRawMode(false);
          stdin.off("data", onData);
          stdout.write("\nCancelled.\n");
          process.exit(130);
        }
        if (character === "\r" || character === "\n") {
          stdin.setRawMode(false);
          stdin.off("data", onData);
          stdout.write("\n");
          resolveSecret(secret);
          return;
        }
        if (character === "\u007f" || character === "\b") secret = secret.slice(0, -1);
        else secret += character;
      }
    };
    stdin.on("data", onData);
  });
}

const first = await readSecret("Encryption key (hidden): ");
if (first.length < 12) throw new Error("Use a key at least 12 characters long.");
if (!process.env.BILINGUAL_READER_KEY) {
  const second = await readSecret("Repeat key: ");
  if (first !== second) throw new Error("Keys do not match.");
}

const plaintext = readFileSync(inputPath);
const salt = randomBytes(16);
const iv = randomBytes(12);
const key = pbkdf2Sync(first, salt, iterations, 32, "sha256");
const cipher = createCipheriv("aes-256-gcm", key, iv);
const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
const envelope = {
  version: 1,
  kdf: "PBKDF2-SHA-256",
  iterations,
  salt: salt.toString("base64"),
  iv: iv.toString("base64"),
  ciphertext: ciphertext.toString("base64"),
};
writeFileSync(outputPath, `${JSON.stringify(envelope)}\n`, { mode: 0o600 });
console.log(`Encrypted book data written to ${outputPath}`);
