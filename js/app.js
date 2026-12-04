"use strict";

const root = document.querySelector("#app");
const initialDelays = { aman: 5, priya: 40 };
const state = {
  masterTime: 0,
  speed: 1,
  playing: false,
  lastFrame: 0,
  delays: { ...initialDelays },
  protection: true,
  sender: "aman",
  messages: [],
  pendingMessages: [],
  nextMessageId: 1,
  generation: 0,
  demoActive: false,
  demoPhase: null,
  demoIndex: 0,
  previewMessageSent: false,
  previewResolvedAt: null,
  views: {},
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });

const formatTime = (seconds) => {
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  return `${minutes}:${String(wholeSeconds % 60).padStart(2, "0")}`;
};

const scoreLabel = (score) => `${score.runs}/${score.wickets}`;

function fallbackClassification(message, visibleBalls) {
  const fallback = window.SpoilerShieldFallback(message, visibleBalls);
  return {
    ...fallback,
    source: "fallback",
  };
}

async function classifyMessage(message, senderScreenTime, visibleBalls) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch("/api/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, senderScreenTime, visibleBalls }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Classification request failed");

    const classification = await response.json();
    if (
      typeof classification.spoiler !== "boolean" ||
      !(
        classification.ballId === null ||
        typeof classification.ballId === "string"
      ) ||
      typeof classification.reason !== "string"
    ) {
      throw new Error("Invalid classification response");
    }

    const visibleIds = new Set(visibleBalls.map((ball) => ball.id));
    return {
      spoiler: classification.spoiler,
      ballId: classification.spoiler
        ? visibleIds.has(classification.ballId)
          ? classification.ballId
          : visibleBalls.at(-1)?.id || null
        : null,
      reason: classification.reason,
      source:
        response.headers.get("X-Classification-Source") === "ai"
          ? "ai"
          : "fallback",
    };
  } catch {
    return fallbackClassification(message, visibleBalls);
  } finally {
    clearTimeout(timeout);
  }
}

const sampleMessages = {
  "safe-en": {
    text: "What a finish! This over is unreal.",
  },
  "safe-hi": {
    text: "Yaar kya match hai, last over full tension!",
  },
  "spoiler-en": {
    text: "That went miles over long-on. SIX!",
  },
  "spoiler-hi": {
    text: "Rohan ne chhakka maar diya!",
  },
  "ai-catch": {
    text: "kya catch yaar 😭",
  },
  "ai-signoff": {
    text: "Sleep well, Jaguars fans",
  },
};

const demoSchedule = [
  { ballId: "19.1", sender: "aman", sample: "safe-en" },
  { ballId: "19.3", sender: "aman", sample: "safe-hi" },
  { ballId: "19.4", sender: "aman", sample: "spoiler-en" },
  { ballId: "19.4", sender: "aman", sample: "spoiler-hi" },
  { ballId: "19.5", sender: "aman", sample: "ai-catch" },
  { ballId: "19.6", sender: "aman", sample: "ai-signoff" },
];

function sendMessage(
  text,
  sender,
  sentAtMasterTime,
  match,
  duration,
  onComplete,
) {
  const receiver = sender === "aman" ? "priya" : "aman";
  const messageId = state.nextMessageId;
  const generation = state.generation;
  const senderScreenTime = sentAtMasterTime - state.delays[sender];
  const visibleBalls = match.balls
    .filter((ball) => ball.time <= senderScreenTime)
    .map(({ id, time, result, score, commentary }) => ({
      id,
      time,
      result,
      score,
      commentary,
    }));

  state.nextMessageId += 1;
  const pendingMessage = {
    id: messageId,
    sender,
    receiver,
    sentAtMasterTime,
    text,
  };
  state.pendingMessages.push(pendingMessage);
  update(match, duration);

  void classifyMessage(text, senderScreenTime, visibleBalls)
    .then((classification) => {
      if (generation !== state.generation) return;
      state.pendingMessages = state.pendingMessages.filter(
        (message) => message.id !== messageId,
      );
      state.messages.push({
        id: messageId,
        sender,
        receiver,
        sentAtMasterTime,
        senderScreenTime,
        spoiler: classification.spoiler,
        ballId: classification.ballId,
        reason: classification.reason,
        source: classification.source,
        text,
        held: false,
      });
      update(match, duration);
    })
    .finally(() => {
      if (generation === state.generation) {
        state.pendingMessages = state.pendingMessages.filter(
          (message) => message.id !== messageId,
        );
        onComplete?.();
      }
    });
}

function renderChat(view, key) {
  const receiverScreenTime = state.masterTime - state.delays[key];
  const entries = [
    ...state.messages
      .filter((message) => message.sentAtMasterTime <= state.masterTime)
      .filter((message) => message.sender === key || message.receiver === key)
      .map((message) => ({ message, checking: false })),
    ...state.pendingMessages
      .filter((message) => message.sender === key)
      .map((message) => ({ message, checking: true })),
  ]
    .sort(
      (left, right) =>
        left.message.sentAtMasterTime - right.message.sentAtMasterTime ||
        left.message.id - right.message.id,
    )
    .map(({ message, checking }) => {
      if (checking) {
        return {
          message,
          outgoing: true,
          locked: false,
          unlocking: false,
          checking: true,
        };
      }
      const isReceiver = message.receiver === key;
      if (
        isReceiver &&
        message.spoiler &&
        (message.unlocked ||
          !state.protection ||
          receiverScreenTime >= message.senderScreenTime)
      ) {
        message.unlocked = true;
      }
      const locked =
        isReceiver && state.protection && message.spoiler && !message.unlocked;
      if (locked) message.held = true;
      return {
        message,
        outgoing: message.sender === key,
        locked,
        unlocking: message.receiver === key && message.held && !locked,
        checking: false,
      };
    });
  const signature = entries
    .map(
      ({ message, locked, checking }) =>
        `${message.id}:${checking ? "checking" : locked ? "locked" : "open"}`,
    )
    .join("|");

  if (signature === view.lastChatSignature) return;

  view.lastChatSignature = signature;
  view.chat.innerHTML = entries.length
    ? entries
        .map(
          ({ message, outgoing, locked, unlocking, checking }) => `
            <li class="chat-message${outgoing ? " chat-message--outgoing" : ""}${locked ? " is-locked" : ""}${unlocking ? " is-unlocking" : ""}">
              <div class="chat-bubble">
                <div class="chat-message-meta">
                  <strong>${escapeHtml(message.sender === "aman" ? "Aman" : "Priya")}</strong>
                  ${
                    checking
                      ? '<span class="classifier-label">Checking...</span>'
                      : locked
                        ? ""
                        : `<span class="classifier-label">${message.source === "ai" ? "AI" : "FALLBACK"}</span>`
                  }
                </div>
                <p>${locked ? `${escapeHtml(message.sender === "aman" ? "Aman" : "Priya")} reacted. Unlocks when you get there` : escapeHtml(message.text)}</p>
                ${!locked && !outgoing && message.held && message.spoiler ? `<details class="why-held"><summary>Why was this held?</summary><p>${escapeHtml(message.reason)}${message.ballId ? ` Related ball: ${escapeHtml(message.ballId)}.` : ""}</p></details>` : ""}
              </div>
            </li>`,
        )
        .join("")
    : '<li class="chat-empty">Messages from your watch party will appear here.</li>';
  view.chat.scrollTop = view.chat.scrollHeight;
}

function renderPhone(match, key) {
  const view = state.views[key];
  const visibleTime = state.masterTime - state.delays[key];
  const visibleBalls = match.balls.filter((ball) => ball.time <= visibleTime);

  if (visibleBalls.length !== view.lastCount) {
    view.lastCount = visibleBalls.length;
    const latestBall = visibleBalls.at(-1);
    const score = latestBall ? latestBall.score : match.startingScore;
    const runsNeeded = Math.max(0, match.target - score.runs);
    const needLabel =
      runsNeeded === 0
        ? `WON BY ${10 - score.wickets} WICKETS`
        : `${runsNeeded} TO WIN`;

    view.score.textContent = scoreLabel(score);
    view.need.textContent = needLabel;
    view.ballCount.textContent = latestBall
      ? `OVER 20 · BALL ${visibleBalls.length} OF 6`
      : "FINAL OVER · 0 OF 6";
    view.ballId.textContent = latestBall ? latestBall.id : "—";
    view.result.textContent = latestBall
      ? latestBall.result
      : "WAITING FOR THE OVER";
    view.commentary.textContent = latestBall
      ? latestBall.commentary
      : "Waiting for the first ball";

    view.stage.dataset.result = latestBall ? latestBall.result : "waiting";
    view.stage.classList.remove("is-new-ball");
    if (latestBall) {
      void view.stage.offsetWidth;
      view.stage.classList.add("is-new-ball");
    }
  }

  renderChat(view, key);
}

function update(match, duration) {
  if (state.demoActive) dispatchDemoMessages(match, duration);

  document.querySelector("#master-time").textContent = formatTime(
    state.masterTime,
  );
  document.querySelector("#master-progress").value = state.masterTime;
  document
    .querySelector("#master-progress")
    .setAttribute("aria-valuetext", formatTime(state.masterTime));

  for (const key of ["aman", "priya"]) {
    renderPhone(match, key);
  }

  if (state.masterTime >= duration && state.playing) {
    pausePlayback();
    finishDemo();
  }
}

function pausePlayback() {
  state.playing = false;
  document.querySelector("#play-control").disabled = false;
  document.querySelector("#pause-control").disabled = true;
}

function startPlayback(match, duration) {
  if (state.playing || state.masterTime >= duration) return;
  state.playing = true;
  state.lastFrame = performance.now();
  document.querySelector("#play-control").disabled = true;
  document.querySelector("#pause-control").disabled = false;

  const tick = (now) => {
    if (!state.playing) return;
    state.masterTime = Math.min(
      duration,
      state.masterTime + ((now - state.lastFrame) / 1000) * state.speed,
    );
    state.lastFrame = now;
    update(match, duration);
    if (state.playing) requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

function dispatchDemoMessages(match, duration) {
  if (state.demoPhase === "preview") {
    const senderScreenTime = state.masterTime - state.delays.aman;
    const latestBall = match.balls
      .filter((ball) => ball.time <= senderScreenTime)
      .at(-1);
    if (!state.previewMessageSent && latestBall?.id === "19.2") {
      state.previewMessageSent = true;
      sendMessage(
        latestBall.commentary,
        "aman",
        state.masterTime,
        match,
        duration,
        () => {
          if (state.demoPhase !== "preview") return;
          state.previewResolvedAt = state.masterTime;
          update(match, duration);
        },
      );
    }
    if (
      state.previewResolvedAt !== null &&
      state.masterTime >= Math.max(26, state.previewResolvedAt + 8) &&
      state.pendingMessages.length === 0 &&
      state.demoPhase === "preview"
    ) {
      startProtectedDemo(match, duration);
    }
    return;
  }

  if (state.demoPhase !== "protected") return;

  while (state.demoIndex < demoSchedule.length) {
    const event = demoSchedule[state.demoIndex];
    const senderScreenTime = state.masterTime - state.delays[event.sender];
    const latestBall = match.balls
      .filter((ball) => ball.time <= senderScreenTime)
      .at(-1);
    if (!latestBall) break;

    const latestBallIndex = match.balls.indexOf(latestBall);
    const targetBallIndex = match.balls.findIndex(
      (ball) => ball.id === event.ballId,
    );
    if (latestBallIndex < targetBallIndex) break;

    state.demoIndex += 1;
    if (latestBall.id !== event.ballId) continue;

    sendMessage(
      sampleMessages[event.sample].text,
      event.sender,
      state.masterTime,
      match,
      duration,
    );
  }
}

function resetPlayback(match, duration) {
  pausePlayback();
  state.masterTime = 0;
  state.messages = [];
  state.nextMessageId = 1;
  state.generation += 1;
  state.demoActive = false;
  state.demoPhase = null;
  state.demoIndex = 0;
  state.previewMessageSent = false;
  state.previewResolvedAt = null;
  state.pendingMessages = [];
  state.delays = { ...initialDelays };
  state.protection = true;
  state.sender = "aman";
  state.speed = 1;

  for (const key of ["aman", "priya"]) {
    const phone = document.querySelector(`[aria-labelledby="${key}-name"]`);
    phone.querySelector("[data-delay]").value = initialDelays[key];
    phone.querySelector("[data-delay-label]").textContent =
      `${initialDelays[key]} sec`;
  }
  document.querySelectorAll("[data-sender]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.sender === "aman"),
    );
  });
  document.querySelectorAll("[data-speed]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.speed === "1"));
  });
  const protectionToggle = document.querySelector("#protection-toggle");
  protectionToggle.setAttribute("aria-checked", "true");
  protectionToggle.setAttribute("aria-label", "Protection ON");
  protectionToggle.classList.remove("is-off");
  document.querySelector("#protection-state").textContent = "ON";
  document.querySelector("#demo-label").textContent = "Run demo";
  document.querySelector("#run-demo").classList.remove("is-running");
  document.querySelectorAll("[data-sample]").forEach((button) => {
    button.disabled = false;
  });
  update(match, duration);
}

function finishDemo() {
  state.demoActive = false;
  state.demoPhase = null;
  document.querySelector("#demo-label").textContent = "Run demo";
  document.querySelector("#run-demo").classList.remove("is-running");
}

function startProtectedDemo(match, duration) {
  const transitionGeneration = state.generation;
  state.demoPhase = "transition";
  pausePlayback();
  setTimeout(() => {
    if (
      state.generation !== transitionGeneration ||
      state.demoPhase !== "transition"
    ) {
      return;
    }

    resetPlayback(match, duration);
    state.speed = 4;
    state.demoActive = true;
    state.demoPhase = "protected";
    document.querySelectorAll("[data-speed]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.speed === "4"));
    });
    document.querySelector("#demo-label").textContent = "Restart demo";
    document.querySelector("#run-demo").classList.add("is-running");
    update(match, duration);
    startPlayback(match, duration);
  }, 0);
}

function runDemo(match, duration) {
  resetPlayback(match, duration);
  state.speed = 4;
  state.demoActive = true;
  state.demoPhase = "preview";
  state.protection = false;
  state.views.aman.lastChatSignature = null;
  document
    .querySelector("#protection-toggle")
    .setAttribute("aria-checked", "false");
  document
    .querySelector("#protection-toggle")
    .setAttribute("aria-label", "Protection OFF");
  document.querySelector("#protection-toggle").classList.add("is-off");
  document.querySelector("#protection-state").textContent = "OFF";
  document.querySelectorAll("[data-speed]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.speed === "4"));
  });
  document.querySelector("#demo-label").textContent = "Restart demo";
  document.querySelector("#run-demo").classList.add("is-running");
  update(match, duration);
  startPlayback(match, duration);
}

function createPhone(match, key, name, streamLabel) {
  const delay = initialDelays[key];
  return `
		<article class="phone" aria-labelledby="${key}-name">
			<header class="phone-heading">
				<div>
					<span class="stream-label">${streamLabel}</span>
					<h2 id="${key}-name">${name}</h2>
				</div>
				<span class="viewer-status"><span class="status-dot"></span> WATCHING</span>
			</header>
			<section class="scoreboard" aria-label="${name}'s scoreboard">
				<div class="scoreboard-topline">
					<span>${escapeHtml(match.teams.batting)}</span>
					<span>CHASE · TARGET ${match.target}</span>
				</div>
				<div class="score-main">
					<strong data-score>${scoreLabel(match.startingScore)}</strong>
					<span data-need>${match.target - match.startingScore.runs} TO WIN</span>
				</div>
				<div class="scoreboard-baseline">
					<span data-ball-count>FINAL OVER · 0 OF 6</span>
					<span>${escapeHtml(match.teams.bowling)} · BOWLING</span>
				</div>
			</section>
			<section class="ball-stage" data-ball-stage data-result="waiting" aria-live="polite" aria-label="Latest ball">
				<div class="ball-stage-heading">
					<span>LAST BALL SEEN</span>
					<span class="over-tag">20TH OVER</span>
				</div>
				<div class="ball-stage-content">
					<div class="ball-orb" data-ball-id aria-hidden="true">—</div>
					<div>
						<strong class="ball-result" data-result-label>WAITING FOR THE OVER</strong>
						<p data-commentary>Waiting for the first ball</p>
					</div>
				</div>
			</section>
			<section class="chat-section" aria-label="${name}'s group chat">
				<div class="chat-heading">
					<h3>GROUP CHAT</h3>
				</div>
				<ol class="chat-list" data-chat-list aria-live="polite">
          <li class="chat-empty">Messages from your watch party will appear here.</li>
				</ol>
			</section>
			<div class="delay-control">
				<label for="delay-${key}">
					<span>STREAM DELAY</span>
					<strong data-delay-label>${delay} sec</strong>
				</label>
				<input id="delay-${key}" type="range" min="0" max="60" step="1" value="${delay}" data-delay="${key}" aria-label="${name} stream delay in seconds">
				<div class="range-ends"><span>0 SEC</span><span>60 SEC</span></div>
			</div>
		</article>`;
}

function buildApp(match) {
  const duration = match.balls.at(-1).time + 60;
  root.innerHTML = `
		<header class="masthead">
			<a class="brand" href="#" aria-label="SpoilerShield home">
				<span class="brand-mark" aria-hidden="true">SS</span>
				<span>SpoilerShield</span>
			</a>
			<div class="masthead-note"><span class="status-dot"></span> WATCH PARTY · FINAL OVER</div>
		</header>
		<main class="workspace">
			<section class="match-intro" aria-label="Match">
				<div class="match-intro-copy">
					<p class="eyebrow">THE LAST OVER</p>
					<h1>${escapeHtml(match.teams.batting)} <span>vs</span> ${escapeHtml(match.teams.bowling)}</h1>
					<p class="match-subtitle">${escapeHtml(match.match)} · ${match.target} to win · 6 balls remaining</p>
				</div>
				<div class="target-stamp"><span>TARGET</span><strong>${match.target}</strong></div>
			</section>

      <section class="story-intro" aria-labelledby="story-title">
        <div class="story-heading">
          <div>
            <p class="eyebrow">THE SPOILER GAP</p>
            <h2 id="story-title">One match. Out of sync.</h2>
          </div>
          <button class="demo-button" id="run-demo" type="button" aria-label="Run the SpoilerShield demo">
            <span aria-hidden="true">▶</span><span id="demo-label">Run demo</span>
          </button>
        </div>
        <ol class="story-steps">
          <li><span class="step-number">01</span><div><strong>Streams drift.</strong><p>One match, different stream delays.</p></div></li>
          <li><span class="step-number">02</span><div><strong>Chat gets ahead.</strong><p>A message beats your ball to the screen.</p></div></li>
          <li><span class="step-number">03</span><div><strong>Screen-time unlock.</strong><p>Spoilers wait for your stream to catch up.</p></div></li>
        </ol>
      </section>

			<section class="control-deck" aria-label="Master playback controls">
				<div class="transport-controls">
					<button class="transport-button primary" id="play-control" type="button" aria-label="Play match">▶ <span>Play</span></button>
					<button class="transport-button" id="pause-control" type="button" aria-label="Pause match" disabled>Ⅱ <span>Pause</span></button>
					<button class="transport-button restart-button" id="restart-control" type="button" aria-label="Restart match">↺ <span>Restart</span></button>
				</div>
				<div class="master-clock">
					<span>MASTER CLOCK</span>
					<strong id="master-time">0:00</strong>
				</div>
				<div class="playback-speed" role="group" aria-label="Playback speed">
					<span>SPEED</span>
					<div class="speed-options">
						<button type="button" data-speed="1" aria-pressed="true">1×</button>
						<button type="button" data-speed="2" aria-pressed="false">2×</button>
						<button type="button" data-speed="4" aria-pressed="false">4×</button>
            <button type="button" data-speed="8" aria-pressed="false">8×</button>
					</div>
				</div>
				<label class="master-scrubber" for="master-progress">
					<span class="sr-only">Master clock position</span>
					<input id="master-progress" type="range" min="0" max="${duration}" step="0.1" value="0">
				</label>
			</section>

      <section class="chat-tools" aria-label="Chat controls">
        <div class="chat-tools-top">
          <div class="protection-control">
            <span class="chat-tool-label">Protection</span>
            <button class="protection-toggle" id="protection-toggle" type="button" role="switch" aria-checked="true" aria-label="Protection ON">
              <span class="protection-knob"></span>
            </button>
            <strong id="protection-state">ON</strong>
          </div>
          <div class="sender-control">
            <span class="chat-tool-label">SENDING AS</span>
            <div class="sender-options" role="group" aria-label="Choose message sender">
              <button type="button" data-sender="aman" aria-pressed="true">Aman</button>
              <button type="button" data-sender="priya" aria-pressed="false">Priya</button>
            </div>
          </div>
        </div>
        <div class="sample-buttons" role="group" aria-label="One-tap sample messages">
          <button class="sample-button safe-sample" type="button" data-sample="safe-en">Safe · English</button>
          <button class="sample-button safe-sample" type="button" data-sample="safe-hi">Safe · Hinglish</button>
          <button class="sample-button spoiler-sample" type="button" data-sample="spoiler-en">Spoiler · English</button>
          <button class="sample-button spoiler-sample" type="button" data-sample="spoiler-hi">Spoiler · Hinglish</button>
          <button class="sample-button spoiler-sample" type="button" data-sample="ai-catch">kya catch yaar 😭</button>
          <button class="sample-button spoiler-sample" type="button" data-sample="ai-signoff">Sleep well, Jaguars fans</button>
        </div>
        <form class="message-form" id="message-form">
          <label class="sr-only" for="message-input">Write a group chat message</label>
          <input id="message-input" name="message" type="text" maxlength="1000" placeholder="Write any message..." autocomplete="off" required>
          <button type="submit">Send</button>
        </form>
      </section>

			<div class="viewers-heading">
        <h2>Two live screens</h2>
				<span>Each screen trails the master clock by its own delay.</span>
			</div>
			<section class="viewer-grid" aria-label="Delayed viewer screens">
				${createPhone(match, "aman", "Aman", "STREAM A")}
				${createPhone(match, "priya", "Priya", "STREAM B")}
			</section>
			<footer class="workspace-footer">
				<span>FICTIONAL MATCH · COPPER COMETS VS JADE JAGUARS</span>
				<span>ONE CLOCK · PERSONAL STREAM DELAYS</span>
			</footer>
		</main>`;

  for (const key of ["aman", "priya"]) {
    const phone = root.querySelector(`[aria-labelledby="${key}-name"]`);
    state.views[key] = {
      lastCount: -1,
      score: phone.querySelector("[data-score]"),
      need: phone.querySelector("[data-need]"),
      ballCount: phone.querySelector("[data-ball-count]"),
      ballId: phone.querySelector("[data-ball-id]"),
      result: phone.querySelector("[data-result-label]"),
      commentary: phone.querySelector("[data-commentary]"),
      chat: phone.querySelector("[data-chat-list]"),
      stage: phone.querySelector("[data-ball-stage]"),
      lastChatSignature: null,
    };

    const slider = phone.querySelector("[data-delay]");
    const delayLabel = phone.querySelector("[data-delay-label]");
    slider.addEventListener("input", () => {
      state.delays[key] = Number(slider.value);
      delayLabel.textContent = `${slider.value} sec`;
      renderPhone(match, key);
    });
  }

  document
    .querySelector("#play-control")
    .addEventListener("click", () => startPlayback(match, duration));
  document
    .querySelector("#pause-control")
    .addEventListener("click", pausePlayback);
  document
    .querySelector("#restart-control")
    .addEventListener("click", () => resetPlayback(match, duration));
  document
    .querySelector("#run-demo")
    .addEventListener("click", () => runDemo(match, duration));
  document.querySelectorAll("[data-speed]").forEach((button) => {
    button.addEventListener("click", () => {
      state.speed = Number(button.dataset.speed);
      document.querySelectorAll("[data-speed]").forEach((option) => {
        option.setAttribute("aria-pressed", String(option === button));
      });
    });
  });
  document.querySelectorAll("[data-sender]").forEach((button) => {
    button.addEventListener("click", () => {
      state.sender = button.dataset.sender;
      document.querySelectorAll("[data-sender]").forEach((option) => {
        option.setAttribute("aria-pressed", String(option === button));
      });
    });
  });
  document.querySelectorAll("[data-sample]").forEach((button) => {
    button.addEventListener("click", () => {
      button.disabled = true;
      sendMessage(
        sampleMessages[button.dataset.sample].text,
        state.sender,
        state.masterTime,
        match,
        duration,
        () => {
          button.disabled = false;
        },
      );
    });
  });
  document.querySelector("#message-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.querySelector("#message-input");
    const text = input.value.trim();
    if (!text) return;

    sendMessage(text, state.sender, state.masterTime, match, duration);
    input.value = "";
    input.focus();
  });
  document
    .querySelector("#protection-toggle")
    .addEventListener("click", (event) => {
      state.protection = !state.protection;
      event.currentTarget.setAttribute(
        "aria-checked",
        String(state.protection),
      );
      event.currentTarget.setAttribute(
        "aria-label",
        `Protection ${state.protection ? "ON" : "OFF"}`,
      );
      event.currentTarget.classList.toggle("is-off", !state.protection);
      document.querySelector("#protection-state").textContent = state.protection
        ? "ON"
        : "OFF";
      update(match, duration);
    });
  document
    .querySelector("#master-progress")
    .addEventListener("input", (event) => {
      state.masterTime = Number(event.currentTarget.value);
      state.lastFrame = performance.now();
      update(match, duration);
    });

  document
    .querySelector(".brand")
    .addEventListener("click", (event) => event.preventDefault());
  document.querySelector("#pause-control").disabled = true;
  update(match, duration);
}

fetch("data/match.json")
  .then((response) => {
    if (!response.ok) throw new Error("Match data could not be loaded.");
    return response.json();
  })
  .then(buildApp)
  .catch((error) => {
    root.innerHTML = `<p class="load-error">${escapeHtml(error.message)}</p>`;
  });
