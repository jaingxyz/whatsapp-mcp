import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { extractText } from "../src/wa.mjs";
import { resolveJid, keyFromMessage } from "../src/helpers.mjs";
import { tokenMatches, isValidDaemonInfo } from "../src/ipc.mjs";
import { Store } from "../src/store.mjs";

test("fuzz: resolveJid converts phone numbers, passes JIDs, and rejects empty inputs", () => {
  const fakeStore = { jidForName: () => null };
  assert.throws(() => resolveJid("   ", fakeStore), /cannot be empty/);

  fc.assert(
    fc.property(
      fc.stringMatching(/^[1-9][0-9]{6,14}$/),
      fc.constantFrom("", "+", " ", "-", "() "),
      (digits, prefix) => {
        const out = resolveJid(`${prefix}${digits}`, fakeStore);
        assert.equal(out, `${digits}@s.whatsapp.net`);
      },
    ),
    { numRuns: 200 },
  );

  fc.assert(
    fc.property(fc.string({ minLength: 1 }), fc.string({ minLength: 1 }), (user, host) => {
      const candidate = `${user.trim() || "u"}@${host.trim() || "s.whatsapp.net"}`;
      assert.equal(resolveJid(candidate, fakeStore), candidate);
    }),
    { numRuns: 200 },
  );
});

test("fuzz: keyFromMessage strips chatJid prefix losslessly", () => {
  fc.assert(
    fc.property(
      fc.string({ minLength: 1 }),
      fc.string({ minLength: 1 }),
      fc.boolean(),
      fc.option(fc.string({ minLength: 1 }), { nil: null }),
      (chatJid, waId, fromMe, participant) => {
        const key = keyFromMessage({
          id: `${chatJid}:${waId}`,
          chatJid,
          fromMe,
          participant,
        });
        assert.equal(key.remoteJid, chatJid);
        assert.equal(key.id, waId);
        assert.equal(key.fromMe, fromMe);
        if (participant) {
          assert.equal(key.participant, participant);
        } else {
          assert.equal("participant" in key, false);
        }
      },
    ),
    { numRuns: 200 },
  );
});

test("fuzz: tokenMatches and isValidDaemonInfo enforce strict validation", () => {
  fc.assert(
    fc.property(fc.string(), fc.string(), (a, b) => {
      const eq = tokenMatches(a, b);
      assert.equal(eq, b.length > 0 && a === b);
    }),
    { numRuns: 200 },
  );

  fc.assert(
    fc.property(fc.anything(), (val) => {
      const ok = isValidDaemonInfo(val);
      if (ok) {
        assert.equal(Number.isInteger(val.pid) && val.pid > 0, true);
        assert.equal(Number.isInteger(val.port) && val.port >= 1 && val.port <= 65535, true);
        assert.match(val.token, /^[0-9a-f]{32,128}$/i);
      }
    }),
    { numRuns: 200 },
  );
});

test("fuzz: extractText and Store.search handle arbitrary untrusted payloads safely", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-fuzz-"));
  const store = new Store(path.join(dir, "wa.db"));
  try {
    store.upsertChat({ jid: "a@s.whatsapp.net", name: "Alice", lastTs: 1 });
    store.insertMessage({
      id: "a@s.whatsapp.net:1",
      chatJid: "a@s.whatsapp.net",
      text: "hello world",
      ts: 1,
    });

    fc.assert(
      fc.property(fc.string(), (q) => {
        const rows = store.search(q, 10);
        assert.equal(Array.isArray(rows), true);
        assert.equal(typeof extractText({ conversation: q }), "string");
      }),
      { numRuns: 200 },
    );
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
