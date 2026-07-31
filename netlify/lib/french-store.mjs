import { getStore } from "@netlify/blobs";

import {
  FrenchPracticeError,
  normalizeAttemptBatch,
  normalizeFrenchAnswer,
  normalizeFrenchPacket,
  publicFrenchPractice,
} from "./french-schema.mjs";

export const FRENCH_STORE_NAME = "bonjour-belier-sync-v1";
const WRITE_RETRIES = 5;

export function createFrenchPracticeRepository(customStore = null) {
  const store = customStore || getStore({ name: FRENCH_STORE_NAME, consistency: "strong" });

  return {
    async savePacket(ownerId, input) {
      const packet = normalizeFrenchPacket(input?.packet || input);
      const key = packetKey(ownerId, packet.packetId);
      const existing = await readJSON(store, key);
      if (existing) {
        if (JSON.stringify(existing.data) !== JSON.stringify(packet)) {
          throw new FrenchPracticeError("This packet identifier already belongs to different exercises.", 409);
        }
      } else {
        const result = await store.setJSON(key, packet, {
          onlyIfNew: true,
          metadata: { ownerId, day: packet.day, generatedAt: packet.generatedAt },
        });
        if (!result.modified) throw new FrenchPracticeError("The daily packet changed while it was saving.", 409);
      }
      await writeLatestIndex(store, ownerId, packet);
      return packet;
    },

    async getPacket(ownerId, packetId) {
      const entry = await readJSON(store, packetKey(ownerId, packetId));
      if (!entry?.data) throw new FrenchPracticeError("French practice packet was not found.", 404);
      return normalizeFrenchPacket(entry.data);
    },

    async getLatestPacket(ownerId) {
      const latest = await readJSON(store, latestKey(ownerId));
      if (!latest?.data?.packetId) return null;
      return this.getPacket(ownerId, latest.data.packetId);
    },

    async getResults(ownerId, packetId) {
      const packet = await this.getPacket(ownerId, packetId);
      const entry = await readJSON(store, resultKey(ownerId, packetId));
      return entry?.data || emptyResults(packet);
    },

    async getLatestPractice(ownerId) {
      const packet = await this.getLatestPacket(ownerId);
      if (!packet) return null;
      const results = await this.getResults(ownerId, packet.packetId);
      return publicFrenchPractice(packet, results);
    },

    async submitAttempts(ownerId, input) {
      const batch = normalizeAttemptBatch(input);
      const packet = await this.getPacket(ownerId, batch.packetId);
      const items = new Map(packet.items.map((item) => [item.id, item]));
      for (const attempt of batch.attempts) {
        if (!items.has(attempt.itemId)) throw new FrenchPracticeError("That exercise is not in this daily packet.", 404);
      }

      const key = resultKey(ownerId, packet.packetId);
      let saved = null;
      for (let retry = 0; retry < WRITE_RETRIES; retry += 1) {
        const current = await readJSON(store, key);
        const result = current?.data || emptyResults(packet);
        const knownAttemptIds = new Set(result.attempts.map((attempt) => attempt.id));
        const completedItems = new Set(result.attempts.filter((attempt) => attempt.correct).map((attempt) => attempt.itemId));
        const nextAttempts = [...result.attempts];
        for (const attempt of batch.attempts) {
          if (knownAttemptIds.has(attempt.id) || completedItems.has(attempt.itemId)) continue;
          const item = items.get(attempt.itemId);
          const correct = normalizeFrenchAnswer(attempt.answer) === normalizeFrenchAnswer(item.answer);
          nextAttempts.push({
            id: attempt.id,
            itemId: attempt.itemId,
            answer: attempt.answer,
            correct,
            attemptedAt: new Date().toISOString(),
          });
          knownAttemptIds.add(attempt.id);
          if (correct) completedItems.add(attempt.itemId);
        }
        const complete = packet.items.length === 0 || packet.items.every((item) => completedItems.has(item.id));
        const next = {
          version: 1,
          packetId: packet.packetId,
          day: packet.day,
          attempts: nextAttempts,
          updatedAt: new Date().toISOString(),
          completedAt: complete ? result.completedAt || new Date().toISOString() : null,
        };
        const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
        const write = await store.setJSON(key, next, {
          ...condition,
          metadata: { ownerId, packetId: packet.packetId, day: packet.day, complete },
        });
        if (write.modified) {
          saved = next;
          break;
        }
      }
      if (!saved) throw new FrenchPracticeError("Your practice changed on another device. Reload and try again.", 409);
      return publicFrenchPractice(packet, saved);
    },
  };
}

async function writeLatestIndex(store, ownerId, packet) {
  const key = latestKey(ownerId);
  for (let retry = 0; retry < WRITE_RETRIES; retry += 1) {
    const current = await readJSON(store, key);
    if (current?.data?.packetId === packet.packetId) return;
    if (current?.data?.day && String(current.data.day).localeCompare(packet.day) > 0) return;
    const next = { version: 1, packetId: packet.packetId, day: packet.day, generatedAt: packet.generatedAt };
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const result = await store.setJSON(key, next, condition);
    if (result.modified) return;
  }
  throw new FrenchPracticeError("The latest-practice index is busy. Try again shortly.", 409);
}

function emptyResults(packet) {
  return {
    version: 1,
    packetId: packet.packetId,
    day: packet.day,
    attempts: [],
    updatedAt: packet.generatedAt,
    completedAt: packet.items.length === 0 ? packet.generatedAt : null,
  };
}

async function readJSON(store, key) {
  return store.getWithMetadata(key, { type: "json", consistency: "strong" });
}

function packetKey(ownerId, packetId) {
  return `packets/${keyPart(ownerId)}/${keyPart(packetId)}.json`;
}

function resultKey(ownerId, packetId) {
  return `results/${keyPart(ownerId)}/${keyPart(packetId)}.json`;
}

function latestKey(ownerId) {
  return `indexes/${keyPart(ownerId)}/latest.json`;
}

function keyPart(value) {
  return encodeURIComponent(String(value));
}
