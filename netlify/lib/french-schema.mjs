export class FrenchPracticeError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "FrenchPracticeError";
    this.status = status;
  }
}

export function normalizeFrenchPacket(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new FrenchPracticeError("French practice packet must be a JSON object.");
  }
  if (input.version !== 1) throw new FrenchPracticeError("French practice packet version is not supported.");
  const packetId = cleanId(input.packetId, "Packet identifier");
  const day = String(input.day || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new FrenchPracticeError("Practice day is invalid.");
  const rawItems = Array.isArray(input.items) ? input.items : [];
  if (rawItems.length > 40) throw new FrenchPracticeError("A daily packet can contain at most 40 exercises.");
  const items = rawItems.map((item, index) => normalizePacketItem(item, index));
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    throw new FrenchPracticeError("Exercise identifiers must be unique.");
  }
  return {
    version: 1,
    packetId,
    day,
    topic: cleanText(input.topic, 240, "Today’s topic"),
    generatedAt: cleanTimestamp(input.generatedAt, "Packet creation time"),
    streak: boundedInteger(input.streak, 0, 100000, 0),
    remainingOnDesktop: boundedInteger(input.remainingOnDesktop, 0, 1000, 0),
    items,
  };
}

export function normalizeAttemptBatch(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new FrenchPracticeError("Attempt batch must be a JSON object.");
  }
  const attempts = Array.isArray(input.attempts) ? input.attempts : [];
  if (!attempts.length || attempts.length > 20) {
    throw new FrenchPracticeError("Send between one and 20 attempts at a time.");
  }
  return {
    packetId: cleanId(input.packetId, "Packet identifier"),
    attempts: attempts.map((attempt) => {
      if (!attempt || typeof attempt !== "object" || Array.isArray(attempt)) {
        throw new FrenchPracticeError("Each attempt must be an object.");
      }
      return {
        id: cleanId(attempt.id, "Attempt identifier"),
        itemId: cleanId(attempt.itemId, "Exercise identifier"),
        answer: cleanText(attempt.answer, 1000, "Answer", true),
      };
    }),
  };
}

export function normalizeFrenchAnswer(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("fr")
    .replace(/[.!?]+$/u, "")
    .replace(/\s+/gu, " ");
}

export function publicFrenchPractice(packet, result) {
  const attempts = Array.isArray(result?.attempts) ? result.attempts : [];
  const attemptsByItem = new Map();
  for (const attempt of attempts) {
    const current = attemptsByItem.get(attempt.itemId) || [];
    current.push(attempt);
    attemptsByItem.set(attempt.itemId, current);
  }
  const items = packet.items.map((item) => {
    const itemAttempts = attemptsByItem.get(item.id) || [];
    const complete = itemAttempts.some((attempt) => attempt.correct);
    const latest = itemAttempts.at(-1) || null;
    return {
      id: item.id,
      kind: item.kind,
      prompt: item.prompt,
      hint: item.hint,
      skillId: item.skillId,
      skillTitle: item.skillTitle,
      attempts: itemAttempts.length,
      complete,
      submittedAnswer: latest?.answer || null,
      ...(complete ? { answer: item.answer, explanation: item.explanation } : {}),
    };
  });
  const correctAttempts = attempts.filter((attempt) => attempt.correct).length;
  const firstTryPasses = items.filter((item) => {
    const itemAttempts = attemptsByItem.get(item.id) || [];
    return itemAttempts.length > 0 && itemAttempts[0].correct;
  }).length;
  const completedItems = items.filter((item) => item.complete).length;
  const complete = items.length === 0 || completedItems === items.length;
  return {
    version: 1,
    packetId: packet.packetId,
    day: packet.day,
    topic: packet.topic,
    generatedAt: packet.generatedAt,
    streak: packet.streak,
    remainingOnDesktop: packet.remainingOnDesktop,
    complete,
    completedAt: result?.completedAt || null,
    items,
    review: {
      totalItems: items.length,
      completedItems,
      totalAttempts: attempts.length,
      correctAttempts,
      accuracy: attempts.length ? Math.round((correctAttempts / attempts.length) * 100) : 100,
      firstTryAccuracy: items.length ? Math.round((firstTryPasses / items.length) * 100) : 100,
    },
  };
}

function normalizePacketItem(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new FrenchPracticeError(`Exercise ${index + 1} must be an object.`);
  }
  if (!new Set(["cloze", "correction"]).has(item.kind)) {
    throw new FrenchPracticeError(`Exercise ${index + 1} has an unsupported kind.`);
  }
  return {
    id: cleanId(item.id, `Exercise ${index + 1} identifier`),
    kind: item.kind,
    prompt: cleanText(item.prompt, 2000, `Exercise ${index + 1} prompt`),
    answer: cleanText(item.answer, 1000, `Exercise ${index + 1} answer`, true),
    hint: item.hint ? cleanText(item.hint, 1000, `Exercise ${index + 1} hint`) : null,
    explanation: cleanText(item.explanation, 2000, `Exercise ${index + 1} explanation`),
    skillId: cleanId(item.skillId, `Exercise ${index + 1} skill`),
    skillTitle: cleanText(item.skillTitle, 240, `Exercise ${index + 1} skill title`),
    baseAttempts: boundedInteger(item.baseAttempts, 0, 10000, 0),
  };
}

function cleanId(value, label) {
  const id = String(value || "").trim();
  if (!id || id.length > 180 || !/^[A-Za-z0-9._:-]+$/.test(id)) {
    throw new FrenchPracticeError(`${label} is invalid.`);
  }
  return id;
}

function cleanText(value, maxLength, label, allowEmpty = false) {
  const text = String(value ?? "").trim();
  if ((!text && !allowEmpty) || text.length > maxLength) {
    throw new FrenchPracticeError(`${label} is invalid.`);
  }
  return text;
}

function cleanTimestamp(value, label) {
  const date = new Date(String(value || ""));
  if (Number.isNaN(date.getTime())) throw new FrenchPracticeError(`${label} is invalid.`);
  return date.toISOString();
}

function boundedInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  if (!Number.isInteger(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, number));
}
