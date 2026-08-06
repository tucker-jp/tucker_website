const appRoot = document.getElementById("french-app");
const demoMode = ["localhost", "127.0.0.1"].includes(window.location.hostname)
  && new URLSearchParams(window.location.search).get("demo") === "1";

const copy = {
  fr: {
    pocket: "Bonjour Bélier · poche", title: "Français du jour", back: "Tracker", logout: "Déconnexion", english: "EN",
    streak: "série", prepared: "Préparé sur ton Mac", stale: "Ce paquet vient d’un autre jour. Ouvre l’app Mac pour le renouveler.",
    fill: "Complète la phrase", correct: "Corrige la phrase", skill: "Compétence", listen: "Écouter", hint: "Petit indice",
    placeholder: "Écris ta réponse en français", check: "Vérifier", checking: "Vérification…", right: "Bien joué !", wrong: "Pas encore.",
    tryAgain: "Essaie encore; l’erreur est enregistrée comme une tentative, pas comme un verdict.", continue: "Continuer", progress: "Progression",
    completeKicker: "Atelier terminé", completeTitle: "Les exercices sont faits.", completeBody: "Tes réponses sont enregistrées. Bonjour Bélier les intégrera à ta mémoire locale lors de la prochaine synchronisation.",
    accuracy: "précision", firstTry: "du premier coup", attempts: "tentatives", review: "Révision", answer: "Réponse", macRemaining: "exercice(s) restent à faire sur le Mac.",
    openMac: "Continue ensuite la conversation dans l’app Mac.", noPacketTitle: "Connecte ton Mac une seule fois.", noPacketBody: "Le site fonctionne, mais il n’a pas encore reçu les exercices de Bonjour Bélier.", setup: "Configurer la synchronisation", retry: "Rechercher de nouveau",
    setupOne: "Crée un jeton Bonjour Bélier sécurisé dans les réglages Tracker.", setupTwo: "Colle-le dans l’app Mac : Réglages → Pratique sur le site.", setupThree: "Choisis Synchroniser maintenant, puis reviens ici.",
    noExercisesTitle: "Pas de cloze aujourd’hui.", noExercisesBody: "Le paquet est synchronisé, mais la prochaine étape se passe dans la conversation sur ton Mac.",
    signIn: "Se connecter", email: "E-mail", password: "Mot de passe", signingIn: "Connexion…", loginBody: "Ouvre ton atelier privé avec le même compte que Tracker.", invite: "Compte sur invitation uniquement.",
    error: "La pratique n’a pas pu être chargée.", refresh: "Réessayer"
  },
  en: {
    pocket: "Bonjour Bélier · pocket", title: "Today’s French", back: "Tracker", logout: "Sign out", english: "FR",
    streak: "streak", prepared: "Prepared on your Mac", stale: "This packet is from another day. Open the Mac app to refresh it.",
    fill: "Fill in the sentence", correct: "Correct the sentence", skill: "Skill", listen: "Listen", hint: "Small hint",
    placeholder: "Type your answer in French", check: "Check", checking: "Checking…", right: "Nicely done!", wrong: "Not yet.",
    tryAgain: "Try again; the miss is saved as an attempt, not a verdict.", continue: "Continue", progress: "Progress",
    completeKicker: "Workshop complete", completeTitle: "The exercises are done.", completeBody: "Your answers are saved. Bonjour Bélier will fold them into local memory on its next sync.",
    accuracy: "accuracy", firstTry: "first try", attempts: "attempts", review: "Review", answer: "Answer", macRemaining: "exercise(s) remain for the Mac.",
    openMac: "Continue with the conversation in the Mac app.", noPacketTitle: "Connect your Mac once.", noPacketBody: "The site is working, but it has not received today’s Bonjour Bélier exercises yet.", setup: "Set up synchronization", retry: "Check again",
    setupOne: "Create a secure Bonjour Bélier token in Tracker settings.", setupTwo: "Paste it into the Mac app: Settings → Website practice.", setupThree: "Choose Sync now, then return here.",
    noExercisesTitle: "No cloze work today.", noExercisesBody: "The packet is synchronized, but your next step is the conversation on your Mac.",
    signIn: "Sign in", email: "Email", password: "Password", signingIn: "Signing in…", loginBody: "Open your private workshop with the same account as Tracker.", invite: "Invite-only account.",
    error: "Practice could not be loaded.", refresh: "Try again"
  }
};

const state = {
  user: null,
  practice: null,
  language: localStorage.getItem("bonjour-lite-language") === "en" ? "en" : "fr",
  currentItemId: null,
  feedback: null,
  busy: false,
  error: null,
};

initialize();

async function initialize() {
  registerServiceWorker();
  if (demoMode) {
    state.user = { id: "demo", name: "Tucker" };
    state.practice = demoPractice();
    setCurrentItem();
    renderApp();
    return;
  }
  if (!window.netlifyIdentity) return renderFailure("The sign-in service did not load.");
  window.netlifyIdentity.on("init", (user) => user ? startSession(user) : renderLogin());
  window.netlifyIdentity.on("login", (user) => { window.netlifyIdentity.close(); startSession(user); });
  window.netlifyIdentity.on("logout", renderLogin);
  window.netlifyIdentity.on("error", (error) => { state.error = error.message; renderApp(); });
  window.netlifyIdentity.init();
}

async function startSession(user) {
  state.user = user;
  appRoot.className = "loading-screen";
  appRoot.innerHTML = loadingMarkup();
  try {
    const payload = await apiRequest("/today");
    state.practice = payload.practice;
    state.error = null;
    setCurrentItem();
    renderApp();
  } catch (error) {
    if (error.status === 401) renderLogin();
    else renderFailure(error.message || text().error);
  }
}

function renderLogin() {
  state.user = null;
  const c = text();
  appRoot.className = "login-screen";
  appRoot.innerHTML = `<section class="login-card pixel-card">
    <div class="mini-mascot" aria-hidden="true">🐏<span>🥖</span></div>
    <p class="eyebrow">${c.pocket}</p><h1>${c.signIn}</h1><p>${c.loginBody}</p>
    <form id="login-form" class="login-form">
      <label for="login-email">${c.email}</label><input id="login-email" type="email" name="email" autocomplete="username" required>
      <label for="login-password">${c.password}</label><input id="login-password" type="password" name="password" autocomplete="current-password" required>
      <button id="login-button" class="pixel-button blue" type="submit">${c.signIn}</button>
    </form>
    <p id="login-error" class="inline-error hidden" role="status"></p>
    <div class="login-bottom"><span>${c.invite}</span><a href="/">tuckerpippin.com</a></div>
  </section>`;
  document.getElementById("login-form").addEventListener("submit", login);
}

async function login(event) {
  event.preventDefault();
  const c = text();
  const form = new FormData(event.currentTarget);
  const button = document.getElementById("login-button");
  button.disabled = true;
  button.textContent = c.signingIn;
  try {
    const user = await window.netlifyIdentity.gotrue.login(form.get("email"), form.get("password"), true);
    await startSession(user);
  } catch (error) {
    button.disabled = false;
    button.textContent = c.signIn;
    const notice = document.getElementById("login-error");
    notice.textContent = error.message || c.error;
    notice.classList.remove("hidden");
  }
}

function renderApp() {
  const c = text();
  appRoot.className = "french-shell";
  appRoot.innerHTML = `<header class="lite-header">
    <a class="back-link" href="/tracker/">← ${c.back}</a>
    <div class="lite-brand"><span aria-hidden="true">🐏</span><div><small>${c.pocket}</small><strong>${c.title}</strong></div></div>
    <div class="header-actions">
      <button id="language-toggle" class="tiny-button" type="button">${c.english}</button>
      ${demoMode ? "" : `<button id="logout-button" class="tiny-button" type="button">${c.logout}</button>`}
    </div>
  </header>
  <main class="practice-main">${practiceMarkup()}</main>
  <div class="floating-croissant" aria-hidden="true">🥐</div>`;
  document.getElementById("language-toggle").addEventListener("click", toggleLanguage);
  document.getElementById("logout-button")?.addEventListener("click", () => window.netlifyIdentity.logout());
  bindPracticeEvents();
}

function practiceMarkup() {
  const c = text();
  if (!state.practice) return setupMarkup(c);
  if (!state.practice.items.length) return emptyMarkup(c.noExercisesTitle, c.noExercisesBody, false);
  if (state.practice.complete && !state.feedback) return reviewMarkup();
  const item = currentItem();
  if (!item) return reviewMarkup();
  const position = state.practice.items.findIndex((candidate) => candidate.id === item.id) + 1;
  const done = state.practice.review.completedItems;
  const percent = Math.round((done / state.practice.items.length) * 100);
  const stale = state.practice.day !== localDay();
  return `<section class="practice-board">
    <div class="daily-strip">
      <span class="date-chip">${formatDay(state.practice.day)}</span>
      <span class="streak-chip">🔥 ${state.practice.streak} ${c.streak}</span>
      <span class="prepared-chip">⌁ ${c.prepared}</span>
    </div>
    ${stale ? `<p class="stale-notice">${c.stale}</p>` : ""}
    ${state.error ? `<p class="practice-error" role="alert">${escapeHTML(state.error)}</p>` : ""}
    <div class="topic-row"><div><span>${c.progress}</span><strong>${escapeHTML(state.practice.topic)}</strong></div><b>${position}/${state.practice.items.length}</b></div>
    <div class="progress-track"><span style="width:${percent}%"></span></div>
    <article class="exercise-card pixel-card">
      <div class="exercise-meta"><span>${item.kind === "cloze" ? c.fill : c.correct}</span><em>${c.skill}: ${escapeHTML(item.skillTitle)}</em></div>
      <div class="prompt-row"><h1>${escapeHTML(item.prompt)}</h1><button class="speak-button" type="button" data-speak="${escapeHTML(item.prompt)}" aria-label="${c.listen}">🔊 <span>${c.listen}</span></button></div>
      <div class="hint-card"><b>💡 ${c.hint}</b><span>${escapeHTML(item.hint || "—")}</span></div>
      ${feedbackMarkup(item)}
      ${state.feedback?.correct ? "" : `<form id="answer-form" class="answer-form"><label for="answer-input">${c.answer}</label><div><input id="answer-input" name="answer" autocomplete="off" maxlength="1000" placeholder="${c.placeholder}" required><button class="pixel-button red" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? c.checking : c.check}</button></div></form>`}
    </article>
  </section>`;
}

function feedbackMarkup(item) {
  if (!state.feedback) return "";
  const c = text();
  if (!state.feedback.correct) {
    return `<div class="feedback wrong"><strong>× ${c.wrong}</strong><p>${c.tryAgain}</p></div>`;
  }
  return `<div class="feedback right"><strong>✓ ${c.right}</strong><p><b>${c.answer}:</b> ${escapeHTML(item.answer || "")}</p><p>${escapeHTML(item.explanation || "")}</p><button id="continue-button" class="pixel-button blue" type="button">${c.continue} →</button></div>`;
}

function reviewMarkup() {
  const c = text();
  const practice = state.practice;
  return `<section class="review-board">
    <div class="finish-mascot" aria-hidden="true"><span>🐏</span><b>🥖</b><i>🥐</i></div>
    <p class="eyebrow">${c.completeKicker}</p><h1>${c.completeTitle}</h1><p>${c.completeBody}</p>
    <div class="score-grid">
      <article><strong>${practice.review.accuracy}%</strong><span>${c.accuracy}</span></article>
      <article><strong>${practice.review.firstTryAccuracy}%</strong><span>${c.firstTry}</span></article>
      <article><strong>${practice.review.totalAttempts}</strong><span>${c.attempts}</span></article>
    </div>
    <section class="review-list"><h2>${c.review}</h2>${practice.items.map((item, index) => `<article><b>${index + 1}</b><div><span>${escapeHTML(item.prompt)}</span><strong>${escapeHTML(item.answer || "")}</strong><p>${escapeHTML(item.explanation || "")}</p></div><button class="speak-button compact" type="button" data-speak="${escapeHTML(item.answer || item.prompt)}" aria-label="${c.listen}">🔊</button></article>`).join("")}</section>
    ${practice.remainingOnDesktop ? `<div class="mac-note">💻 ${practice.remainingOnDesktop} ${c.macRemaining}</div>` : ""}
    <div class="next-step"><strong>${c.openMac}</strong><a class="pixel-button blue" href="/tracker/">${c.back} →</a></div>
  </section>`;
}

function emptyMarkup(title, body, retry) {
  const c = text();
  return `<section class="empty-board pixel-card"><div class="empty-scene" aria-hidden="true">🐏 <span>?</span> 🥐</div><p class="eyebrow">${c.pocket}</p><h1>${title}</h1><p>${body}</p>${retry ? `<button id="retry-button" class="pixel-button blue" type="button">${c.retry}</button>` : `<a class="pixel-button blue" href="/tracker/">${c.back}</a>`}</section>`;
}

function setupMarkup(c) {
  return `<section class="empty-board setup-board pixel-card">
    <div class="empty-scene" aria-hidden="true">🐏 <span>↔</span> 📱</div>
    <p class="eyebrow">${c.pocket}</p><h1>${c.noPacketTitle}</h1><p>${c.noPacketBody}</p>
    <ol class="setup-steps"><li>${c.setupOne}</li><li>${c.setupTwo}</li><li>${c.setupThree}</li></ol>
    <div class="setup-actions"><a class="pixel-button blue" href="/tracker/?view=settings&amp;setup=french">${c.setup}</a><button id="retry-button" class="pixel-button retry-button" type="button">${c.retry}</button></div>
  </section>`;
}

function bindPracticeEvents() {
  document.getElementById("answer-form")?.addEventListener("submit", submitAnswer);
  document.getElementById("continue-button")?.addEventListener("click", continuePractice);
  document.getElementById("retry-button")?.addEventListener("click", () => startSession(state.user));
  document.querySelectorAll("[data-speak]").forEach((button) => button.addEventListener("click", () => speak(button.dataset.speak)));
}

async function submitAnswer(event) {
  event.preventDefault();
  const item = currentItem();
  const answer = new FormData(event.currentTarget).get("answer")?.trim();
  if (!item || !answer || state.busy) return;
  state.busy = true;
  state.error = null;
  renderApp();
  try {
    const payload = demoMode
      ? demoSubmit(item.id, answer)
      : await apiRequest("/attempts", { method: "POST", body: { packetId: state.practice.packetId, attempts: [{ id: crypto.randomUUID(), itemId: item.id, answer }] } });
    state.practice = payload.practice;
    const updated = state.practice.items.find((candidate) => candidate.id === item.id);
    state.feedback = { correct: Boolean(updated?.complete) };
  } catch (error) {
    state.error = error.message || text().error;
  } finally {
    state.busy = false;
    renderApp();
    if (!state.feedback?.correct) document.getElementById("answer-input")?.focus();
  }
}

function continuePractice() {
  state.feedback = null;
  setCurrentItem();
  renderApp();
}

function setCurrentItem() {
  if (!state.practice) return;
  const next = state.practice.items.find((item) => !item.complete);
  state.currentItemId = next?.id || state.practice.items.at(-1)?.id || null;
}

function currentItem() {
  return state.practice?.items.find((item) => item.id === state.currentItemId)
    || state.practice?.items.find((item) => !item.complete)
    || null;
}

async function apiRequest(path, options = {}) {
  const user = window.netlifyIdentity.currentUser();
  if (!user) throw apiError("Sign in to continue.", 401);
  const headers = { Accept: "application/json", Authorization: `Bearer ${await user.jwt()}` };
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/tracker/french${path}`, {
    method: options.method || "GET", headers, credentials: "same-origin",
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw apiError(data.error || `Request failed (${response.status}).`, response.status);
  return data;
}

function demoSubmit(itemId, answer) {
  const item = state.practice.items.find((candidate) => candidate.id === itemId);
  item.attempts += 1;
  state.practice.review.totalAttempts += 1;
  const correct = normalizeAnswer(answer) === normalizeAnswer(item.demoAnswer);
  if (correct) {
    item.complete = true; item.answer = item.demoAnswer; item.explanation = item.demoExplanation;
    state.practice.review.completedItems += 1; state.practice.review.correctAttempts += 1;
  }
  state.practice.review.accuracy = Math.round((state.practice.review.correctAttempts / state.practice.review.totalAttempts) * 100);
  const firstTry = state.practice.items.filter((candidate) => candidate.complete && candidate.attempts === 1).length;
  state.practice.review.firstTryAccuracy = Math.round((firstTry / state.practice.items.length) * 100);
  state.practice.complete = state.practice.items.every((candidate) => candidate.complete);
  return { practice: structuredClone(state.practice) };
}

function demoPractice() {
  return {
    version: 1, packetId: "demo-packet", day: localDay(), topic: "Le marché du samedi", generatedAt: new Date().toISOString(), streak: 5, remainingOnDesktop: 0, complete: false, completedAt: null,
    items: [
      { id: "demo-1", kind: "cloze", prompt: "Nous ___ des croissants. (acheter)", hint: "Présent, sujet nous.", skillId: "grammar.present_regular", skillTitle: "Présent régulier", attempts: 0, complete: false, submittedAnswer: null, demoAnswer: "achetons", demoExplanation: "Avec nous, acheter devient nous achetons." },
      { id: "demo-2", kind: "correction", prompt: "Corrige : Elle est allé au marché.", hint: "Aller prend être; regarde le genre du sujet.", skillId: "grammar.passe_compose_etre", skillTitle: "Passé composé avec être", attempts: 0, complete: false, submittedAnswer: null, demoAnswer: "Elle est allée au marché", demoExplanation: "Avec être, le participe passé s’accorde avec le sujet féminin : allée." },
    ],
    review: { totalItems: 2, completedItems: 0, totalAttempts: 0, correctAttempts: 0, accuracy: 100, firstTryAccuracy: 100 },
  };
}

function toggleLanguage() {
  state.language = state.language === "fr" ? "en" : "fr";
  localStorage.setItem("bonjour-lite-language", state.language);
  document.documentElement.lang = state.language;
  renderApp();
}

function speak(value) {
  if (!("speechSynthesis" in window) || !value) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(value);
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find((candidate) => /google/i.test(candidate.name) && candidate.lang.toLowerCase().startsWith("fr"))
    || voices.find((candidate) => candidate.name === "Jacques" && candidate.lang.toLowerCase().startsWith("fr"))
    || voices.find((candidate) => candidate.lang.toLowerCase().startsWith("fr"));
  utterance.voice = voice || null; utterance.lang = voice?.lang || "fr-FR"; utterance.rate = 0.94;
  window.speechSynthesis.speak(utterance);
}

function renderFailure(message) {
  appRoot.className = "login-screen";
  appRoot.innerHTML = `<section class="empty-board pixel-card"><div class="empty-scene" aria-hidden="true">🐏 ⚠</div><h1>${text().error}</h1><p>${escapeHTML(message)}</p><button id="failure-retry" class="pixel-button red" type="button">${text().refresh}</button></section>`;
  document.getElementById("failure-retry").addEventListener("click", initialize);
}

function loadingMarkup() { return `<div class="loading-card pixel-card"><div class="mini-mascot" aria-hidden="true">🐏<span>🥖</span></div><p class="eyebrow">${text().pocket}</p><h1>Chargement…</h1></div>`; }
function text() { return copy[state.language]; }
function localDay() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function formatDay(day) { const date = new Date(`${day}T12:00:00`); return new Intl.DateTimeFormat(state.language === "fr" ? "fr-FR" : "en-US", { weekday: "short", day: "numeric", month: "short" }).format(date); }
function normalizeAnswer(value) { return String(value || "").normalize("NFKC").trim().toLocaleLowerCase("fr").replace(/[.!?]+$/u, "").replace(/\s+/gu, " "); }
function apiError(message, status) { const error = new Error(message); error.status = status; return error; }
function escapeHTML(value) { return String(value ?? "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]); }
function registerServiceWorker() { if ("serviceWorker" in navigator && !demoMode) window.addEventListener("load", () => navigator.serviceWorker.register("/tracker/sw.js").catch(() => {})); }
