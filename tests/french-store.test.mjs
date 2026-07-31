import assert from "node:assert/strict";
import test from "node:test";

import { createFrenchPracticeRepository } from "../netlify/lib/french-store.mjs";

test("daily French packets are private, immutable, scored, and resumable", async () => {
  const repository = createFrenchPracticeRepository(new MemoryStore());
  const packet = samplePacket();
  await repository.savePacket("owner-1", packet);

  const fresh = await repository.getLatestPractice("owner-1");
  assert.equal(fresh.packetId, packet.packetId);
  assert.equal(fresh.items[0].answer, undefined);
  assert.equal(fresh.complete, false);
  assert.equal(await repository.getLatestPractice("owner-2"), null);
  await assert.rejects(
    repository.getPacket("owner-2", packet.packetId),
    /not found/,
  );

  const missed = await repository.submitAttempts("owner-1", {
    packetId: packet.packetId,
    attempts: [{ id: "attempt-1", itemId: "item-1", answer: "le" }],
  });
  assert.equal(missed.items[0].complete, false);
  assert.equal(missed.review.accuracy, 0);

  const completed = await repository.submitAttempts("owner-1", {
    packetId: packet.packetId,
    attempts: [
      { id: "attempt-1", itemId: "item-1", answer: "le" },
      { id: "attempt-2", itemId: "item-1", answer: "La." },
    ],
  });
  assert.equal(completed.complete, true);
  assert.equal(completed.items[0].answer, "la");
  assert.equal(completed.items[0].explanation, "Cuisine is feminine, so use la.");
  assert.deepEqual(completed.review, {
    totalItems: 1,
    completedItems: 1,
    totalAttempts: 2,
    correctAttempts: 1,
    accuracy: 50,
    firstTryAccuracy: 0,
  });

  const results = await repository.getResults("owner-1", packet.packetId);
  assert.deepEqual(results.attempts.map((attempt) => attempt.id), ["attempt-1", "attempt-2"]);
});

test("a packet id cannot be replaced with different answers", async () => {
  const repository = createFrenchPracticeRepository(new MemoryStore());
  const packet = samplePacket();
  await repository.savePacket("owner-1", packet);
  await assert.rejects(
    repository.savePacket("owner-1", {
      ...packet,
      items: [{ ...packet.items[0], answer: "une" }],
    }),
    /different exercises/,
  );
});

function samplePacket() {
  return {
    version: 1,
    packetId: "packet-2026-07-31",
    day: "2026-07-31",
    topic: "Les petits plaisirs",
    generatedAt: "2026-07-31T12:00:00.000Z",
    streak: 4,
    remainingOnDesktop: 0,
    items: [{
      id: "item-1",
      kind: "cloze",
      prompt: "J’aime ___ cuisine française.",
      answer: "la",
      hint: "Cuisine is feminine.",
      explanation: "Cuisine is feminine, so use la.",
      skillId: "grammar.articles_gender",
      skillTitle: "Articles et genre",
      baseAttempts: 0,
    }],
  };
}

class MemoryStore {
  constructor() {
    this.entries = new Map();
    this.version = 0;
  }

  async getWithMetadata(key) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    return { data: structuredClone(entry.data), etag: entry.etag, metadata: structuredClone(entry.metadata || {}) };
  }

  async setJSON(key, data, options = {}) {
    const existing = this.entries.get(key);
    if (options.onlyIfNew && existing) return { modified: false };
    if (options.onlyIfMatch && (!existing || existing.etag !== options.onlyIfMatch)) return { modified: false };
    const etag = `etag-${++this.version}`;
    this.entries.set(key, { data: structuredClone(data), etag, metadata: structuredClone(options.metadata || {}) });
    return { modified: true, etag };
  }
}
