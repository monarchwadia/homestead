// d~start(+contract_probes, :app-contract.browser_contract, :app-contract.sdk_contract)
const timeout = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));

window.__probe = {
  sdk: () => Boolean(window.homestead && window.homestead.onReady),
  popup: () => String(window.open("https://example.com/")),
  external_fetch: () =>
    Promise.race([
      fetch("https://example.com/").then(() => "allowed", () => "blocked"),
      timeout(1500, "blocked"),
    ]),
  worker: () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      try {
        const url = URL.createObjectURL(new Blob(["postMessage(1)"], { type: "text/javascript" }));
        const worker = new Worker(url);
        worker.onmessage = () => finish("allowed");
        worker.onerror = () => finish("blocked");
      } catch {
        finish("blocked");
      }
      setTimeout(() => finish("blocked"), 800);
    }),
  webrtc: () =>
    new Promise((resolve) => {
      if (typeof window.RTCPeerConnection === "undefined") return resolve("blocked");
      try {
        const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:203.0.113.1:3478" }] });
        let count = 0;
        pc.onicecandidate = (event) => {
          if (event.candidate) count += 1;
        };
        pc.createDataChannel("x");
        pc.createOffer().then((offer) => pc.setLocalDescription(offer)).catch(() => {});
        setTimeout(() => {
          pc.close();
          resolve(count);
        }, 600);
      } catch {
        resolve("blocked");
      }
    }),
};
// d~end(+contract_probes)
