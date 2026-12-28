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
  storage: () => {
    const found = [];
    try { window.localStorage.setItem("x", "1"); found.push("localStorage"); } catch { /* blocked */ }
    try { window.sessionStorage.setItem("x", "1"); found.push("sessionStorage"); } catch { /* blocked */ }
    try { window.indexedDB.open("x"); found.push("indexedDB"); } catch { /* blocked */ }
    try { void window.caches; found.push("caches"); } catch { /* blocked */ }
    try { document.cookie = "x=1"; if (document.cookie.includes("x=1")) found.push("cookie"); } catch { /* blocked */ }
    return found.length === 0 ? "blocked" : "allowed:" + found.join(",");
  },
  external_script: () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const s = document.createElement("script");
      s.src = "https://example.com/x.js";
      s.onload = () => finish("allowed");
      s.onerror = () => finish("blocked");
      document.head.appendChild(s);
      setTimeout(() => finish("blocked"), 1200);
    }),
  external_image: () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const img = document.createElement("img");
      img.src = "https://example.com/x.png";
      img.onload = () => finish("allowed");
      img.onerror = () => finish("blocked");
      document.body.appendChild(img);
      setTimeout(() => finish("blocked"), 1200);
    }),
  top_navigation: () => {
    try { window.top.location.href = "https://example.com/"; return "allowed"; } catch { return "blocked"; }
  },
  nested_iframe: () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const check = () => {
        try {
          const doc = f.contentDocument;
          const loaded = Boolean(doc && doc.body && doc.body.textContent && doc.body.textContent.includes("Contract app"));
          finish(loaded ? "allowed" : "blocked");
        } catch {
          finish("blocked");
        }
      };
      const f = document.createElement("iframe");
      f.src = "./index.html";
      f.onload = check;
      f.onerror = () => finish("blocked");
      document.body.appendChild(f);
      setTimeout(check, 800);
    }),
  geolocation: () =>
    new Promise((resolve) => {
      if (!navigator.geolocation) return resolve("blocked");
      navigator.geolocation.getCurrentPosition(
        () => resolve("allowed"),
        () => resolve("blocked"),
        { timeout: 700 },
      );
      setTimeout(() => resolve("blocked"), 1000);
    }),
  camera: () =>
    Promise.race([
      navigator.mediaDevices.getUserMedia({ video: true }).then(
        () => "allowed",
        () => "blocked",
      ),
      timeout(1200, "blocked"),
    ]),
  file_input: () => {
    const input = document.createElement("input");
    input.type = "file";
    return input.type === "file" ? "allowed" : "blocked";
  },
  external_style: () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://example.com/x.css";
      link.onload = () => finish("allowed");
      link.onerror = () => finish("blocked");
      document.head.appendChild(link);
      setTimeout(() => finish("blocked"), 1200);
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
