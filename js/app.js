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
  nextMessageId: 1,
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

const sampleMessages = {
  "safe-en": {
    spoiler: false,
    text: "What a finish! This over is unreal.",
  },
  "safe-hi": {
    spoiler: false,
    text: "Yaar kya match hai, last over full tension!",
  },
  "spoiler-en": {
    spoiler: true,
    text: "That went miles over long-on. SIX!",
  },
  "spoiler-hi": {
    spoiler: true,
    text: "Rohan ne chhakka maar diya!",
  },
};

function renderChat(view, key) {
  const receiverScreenTime = state.masterTime - state.delays[key];
  const entries = state.messages
    .filter((message) => message.sentAtMasterTime <= state.masterTime)
    .filter((message) => message.sender === key || message.receiver === key)
    .map((message) => ({
      message,
      outgoing: message.sender === key,
      locked:
        message.receiver === key &&
        state.protection &&
        message.spoiler &&
        receiverScreenTime < message.senderScreenTime,
    }));
  const signature = entries
    .map(({ message, locked }) => `${message.id}:${locked ? "locked" : "open"}`)
    .join("|");

  if (signature === view.lastChatSignature) return;

  view.lastChatSignature = signature;
  view.chat.innerHTML = entries.length
    ? entries
        .map(
          ({ message, outgoing, locked }) => `
            <li class="chat-message${outgoing ? " chat-message--outgoing" : ""}${locked ? " is-locked" : ""}">
              <div class="chat-bubble">
                <div class="chat-message-meta"><strong>${escapeHtml(message.sender === "aman" ? "Aman" : "Priya")}</strong></div>
                <p>${locked ? `${escapeHtml(message.sender === "aman" ? "Aman" : "Priya")} reacted. Unlocks when you get there` : escapeHtml(message.text)}</p>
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
      ? `OVER 19 · BALL ${visibleBalls.length} OF 6`
      : "FINAL OVER · 0 OF 6";
    view.ballId.textContent = latestBall ? latestBall.id : "—";
    view.result.textContent = latestBall
      ? latestBall.result
      : "WAITING FOR THE OVER";
    view.commentary.textContent = latestBall
      ? latestBall.commentary
      : "Your match feed is holding at 19.1.";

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

  if (state.masterTime >= duration && state.playing) pausePlayback();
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
					<span class="over-tag">19TH OVER</span>
				</div>
				<div class="ball-stage-content">
					<div class="ball-orb" data-ball-id aria-hidden="true">—</div>
					<div>
						<strong class="ball-result" data-result-label>WAITING FOR THE OVER</strong>
						<p data-commentary>Your match feed is holding at 19.1.</p>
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
        </div>
      </section>

			<div class="viewers-heading">
				<h2>Same match. Two moments.</h2>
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
  document.querySelector("#restart-control").addEventListener("click", () => {
    pausePlayback();
    state.masterTime = 0;
    state.messages = [];
    state.nextMessageId = 1;
    update(match, duration);
  });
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
      const sample = sampleMessages[button.dataset.sample];
      const receiver = state.sender === "aman" ? "priya" : "aman";
      state.messages.push({
        id: state.nextMessageId,
        sender: state.sender,
        receiver,
        sentAtMasterTime: state.masterTime,
        senderScreenTime: state.masterTime - state.delays[state.sender],
        spoiler: sample.spoiler,
        text: sample.text,
      });
      state.nextMessageId += 1;
      update(match, duration);
    });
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
