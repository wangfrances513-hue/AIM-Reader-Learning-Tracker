(function (root, factory) {
  const api = factory();
  root.AimReadReadingActivity = api;
  if (typeof module === "object" && module?.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_IDLE_TIMEOUT_MS = 90000;
  const MAX_IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000;

  function finiteNonNegative(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : null;
  }

  function normalizeIdleTimeout(value) {
    const timeout = finiteNonNegative(value);
    if (timeout === null || timeout <= 0) return DEFAULT_IDLE_TIMEOUT_MS;
    return Math.min(timeout, MAX_IDLE_TIMEOUT_MS);
  }

  function createReadingActivityClock(options = {}) {
    const monotonicNow = typeof options.monotonicNow === "function"
      ? options.monotonicNow
      : () => globalThis.performance?.now?.();
    const wallNow = typeof options.wallNow === "function"
      ? options.wallNow
      : () => Date.now();
    const idleTimeoutMs = normalizeIdleTimeout(options.idleTimeoutMs);

    let accumulatedMs = 0;
    let active = false;
    let reliableActivity = false;
    let intervalStartMonotonicMs = null;
    let intervalStartWallTimeMs = null;
    let leaseExpiresMonotonicMs = null;
    let lastObservedMonotonicMs = null;
    let firstActivityWallTimeMs = null;
    let lastCountedWallTimeMs = null;
    let pauseReason = null;
    let visible = true;
    let focused = true;

    function readMonotonic() {
      try {
        return finiteNonNegative(monotonicNow());
      } catch {
        return null;
      }
    }

    function readWall() {
      try {
        return finiteNonNegative(wallNow());
      } catch {
        return null;
      }
    }

    function acceptMonotonic(value) {
      if (value === null) return false;
      if (lastObservedMonotonicMs !== null && value < lastObservedMonotonicMs) return false;
      lastObservedMonotonicMs = value;
      return true;
    }

    function safeAccumulated() {
      return finiteNonNegative(accumulatedMs) ?? 0;
    }

    function wallTimeAt(intervalEndMonotonicMs, currentMonotonicMs, currentWallTimeMs) {
      if (intervalStartWallTimeMs !== null && intervalStartMonotonicMs !== null) {
        const derived = intervalStartWallTimeMs + Math.max(0, intervalEndMonotonicMs - intervalStartMonotonicMs);
        if (Number.isFinite(derived) && derived >= 0) return derived;
      }
      if (currentWallTimeMs !== null) {
        const derived = currentWallTimeMs - Math.max(0, currentMonotonicMs - intervalEndMonotonicMs);
        if (Number.isFinite(derived) && derived >= 0) return derived;
      }
      return null;
    }

    function stopActiveInterval(reason) {
      active = false;
      intervalStartMonotonicMs = null;
      intervalStartWallTimeMs = null;
      leaseExpiresMonotonicMs = null;
      pauseReason = reason;
    }

    function accountActiveTime(nowMonotonicMs, nowWallTimeMs) {
      if (!active || intervalStartMonotonicMs === null || leaseExpiresMonotonicMs === null) return;

      const intervalEnd = Math.min(nowMonotonicMs, leaseExpiresMonotonicMs);
      const delta = Math.max(0, intervalEnd - intervalStartMonotonicMs);
      if (Number.isFinite(delta) && delta > 0) {
        const nextAccumulated = accumulatedMs + delta;
        if (Number.isFinite(nextAccumulated) && nextAccumulated >= accumulatedMs) {
          accumulatedMs = nextAccumulated;
          const countedWallTime = wallTimeAt(intervalEnd, nowMonotonicMs, nowWallTimeMs);
          if (countedWallTime !== null) lastCountedWallTimeMs = countedWallTime;
        }
      }

      if (nowMonotonicMs >= leaseExpiresMonotonicMs) {
        stopActiveInterval("idle");
        return;
      }

      intervalStartMonotonicMs = nowMonotonicMs;
      intervalStartWallTimeMs = lastCountedWallTimeMs;
    }

    function beginActiveInterval(nowMonotonicMs, nowWallTimeMs) {
      const leaseEnd = nowMonotonicMs + idleTimeoutMs;
      if (!Number.isFinite(leaseEnd) || leaseEnd < nowMonotonicMs) return false;

      const isFirstActivity = !reliableActivity;
      active = true;
      reliableActivity = true;
      intervalStartMonotonicMs = nowMonotonicMs;
      intervalStartWallTimeMs = nowWallTimeMs;
      leaseExpiresMonotonicMs = leaseEnd;
      pauseReason = null;
      if (isFirstActivity && nowWallTimeMs !== null) {
        firstActivityWallTimeMs = nowWallTimeMs;
      }
      if (lastCountedWallTimeMs === null && nowWallTimeMs !== null) {
        lastCountedWallTimeMs = nowWallTimeMs;
      }
      return true;
    }

    function activity() {
      if (!visible || !focused) return false;
      const nowMonotonicMs = readMonotonic();
      if (!acceptMonotonic(nowMonotonicMs)) return false;
      const nowWallTimeMs = readWall();

      if (active) accountActiveTime(nowMonotonicMs, nowWallTimeMs);
      if (!active && !beginActiveInterval(nowMonotonicMs, nowWallTimeMs)) return false;

      const leaseEnd = nowMonotonicMs + idleTimeoutMs;
      if (!Number.isFinite(leaseEnd) || leaseEnd < nowMonotonicMs) return false;
      leaseExpiresMonotonicMs = leaseEnd;
      intervalStartMonotonicMs = nowMonotonicMs;
      if (nowWallTimeMs !== null) intervalStartWallTimeMs = nowWallTimeMs;
      pauseReason = null;
      return true;
    }

    function pause(reason = "paused") {
      const normalizedReason = String(reason || "paused");
      if (!active) {
        pauseReason = normalizedReason;
        return false;
      }

      const nowMonotonicMs = readMonotonic();
      if (!acceptMonotonic(nowMonotonicMs)) {
        stopActiveInterval(normalizedReason);
        return false;
      }

      accountActiveTime(nowMonotonicMs, readWall());
      if (active) stopActiveInterval(normalizedReason);
      else if (pauseReason === "idle") pauseReason = normalizedReason;
      return true;
    }

    function setVisible(nextVisible) {
      visible = Boolean(nextVisible);
      if (!visible) pause("hidden");
      return visible;
    }

    function setFocused(nextFocused) {
      focused = Boolean(nextFocused);
      if (!focused) pause("blur");
      return focused;
    }

    function reset() {
      accumulatedMs = 0;
      active = false;
      reliableActivity = false;
      intervalStartMonotonicMs = null;
      intervalStartWallTimeMs = null;
      leaseExpiresMonotonicMs = null;
      lastObservedMonotonicMs = null;
      firstActivityWallTimeMs = null;
      lastCountedWallTimeMs = null;
      pauseReason = null;
      visible = true;
      focused = true;
      return buildSnapshot();
    }

    function status() {
      if (active) return "active";
      if (pauseReason === "idle") return "idle";
      if (pauseReason) return "paused";
      return reliableActivity ? "inactive" : "initial";
    }

    function buildSnapshot() {
      return {
        activeDurationMs: safeAccumulated(),
        isActive: Boolean(active),
        hasReliableActivity: Boolean(reliableActivity),
        firstActivityWallTimeMs: finiteNonNegative(firstActivityWallTimeMs),
        lastCountedWallTimeMs: finiteNonNegative(lastCountedWallTimeMs),
        status: status(),
        pauseReason,
        idleTimeoutMs,
        leaseExpiresMonotonicMs: active ? finiteNonNegative(leaseExpiresMonotonicMs) : null,
        visible,
        focused
      };
    }

    function snapshot() {
      if (active) {
        const nowMonotonicMs = readMonotonic();
        if (acceptMonotonic(nowMonotonicMs)) accountActiveTime(nowMonotonicMs, readWall());
      }
      return buildSnapshot();
    }

    return {
      activity,
      pause,
      setVisible,
      setFocused,
      reset,
      snapshot
    };
  }

  return {
    DEFAULT_IDLE_TIMEOUT_MS,
    createReadingActivityClock
  };
});
