// Starts a voice worker for the page that embeds this one, and hands it a direct
// line to that page. See voice-frame.html.

addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.source !== parent || e.data?.kind !== "worker" || !e.ports[0]) return;
  const worker = new Worker("/voice-worker.mjs", { type: "module" });
  worker.onerror = (err) => parent.postMessage({ kind: "voice-error", error: err.message || "worker" }, location.origin);
  worker.postMessage({ kind: "port" }, [e.ports[0]]);
});
parent.postMessage({ kind: "voice-frame", isolated: self.crossOriginIsolated }, location.origin);
