(function (root) {
  "use strict";

  const safeMessages = new Set([
    "hi",
    "hello",
    "hey",
    "ok",
    "okay",
    "lol",
    "haha",
    "good luck",
    "come on team",
    "what a match",
    "what a finish this over is unreal",
    "yaar kya match hai last over full tension",
  ]);
  const spoilerSignal =
    /\b(?:out|wicket|gone|bowled|caught|catch|dropped|six|sixer|boundary|four|win|won|lost|loss|chhakka|chakka|jeet|jeet gaye|haar|haar gaye|run out|no ball|noball|sleep well|game over|pack your bags|can't believe|unbelievable|kya catch|maar diya|gaya|pakad|pakda)\b|[\u{1F622}\u{1F62D}\u{1F480}\u{1F4A5}\u{1F389}\u{1F631}\u{1F92F}\u{1F525}\u{1F974}\u{1F979}\u{1F926}\u{1F92C}\u{1F62E}\u{1F4A3}]/iu;

  function classifyFallback(message, visibleBalls) {
    const text = String(message || "").trim();
    const normalized = text
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const balls = Array.isArray(visibleBalls) ? visibleBalls : [];
    const safe = safeMessages.has(normalized);

    if (safe) {
      return {
        spoiler: false,
        ballId: null,
        reason:
          "The local fallback found no match-result hint in this message.",
      };
    }

    const mentionedId = text.match(/\b\d{1,2}\.\d\b/);
    let referencedBall = mentionedId
      ? balls.find((ball) => String(ball.id) === mentionedId[0])
      : null;

    if (!referencedBall && spoilerSignal.test(text)) {
      const eventHint = /catch|caught|dropped|pakad|pakda|grab/i.test(text)
        ? /catch|caught|dropped/i
        : /six|sixer|chhakka|chakka|boundary/i.test(text)
          ? /six|boundary|chhakka|chakka/i
          : /wicket|out|gone|bowled|jeet|win|won|haar|lost|game over/i.test(
                text,
              )
            ? /wicket|out|gone|bowled|win|won|lost/i
            : null;
      if (eventHint) {
        referencedBall = [...balls]
          .reverse()
          .find((ball) => eventHint.test(`${ball.result} ${ball.commentary}`));
      }
    }

    const latestBall = balls.at(-1);
    const ball = referencedBall || latestBall || null;

    return {
      spoiler: true,
      ballId: ball ? String(ball.id) : null,
      reason: ball
        ? `Fallback treated this as a possible spoiler tied to ball ${ball.id}.`
        : "Fallback treated this as a possible spoiler at the sender's current screen time.",
    };
  }

  root.SpoilerShieldFallback = classifyFallback;
  if (typeof module === "object" && module.exports) {
    module.exports = classifyFallback;
  }
})(globalThis);
