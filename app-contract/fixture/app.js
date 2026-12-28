// d~start(+contract_probes, :app-contract.browser_contract, :app-contract.sdk_contract)
const timeout = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));

window.homestead.action("ping", () => "pong");
window.homestead.action("echo", (input) => input);
function formProbe(action) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (form.parentNode) form.remove();
      resolve(value);
    };
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
      finish("allowed");
    };
    const form = document.createElement("form");
    form.action = action;
    form.method = "GET";
    form.target = "_self";
    window.addEventListener("beforeunload", onBeforeUnload);
    document.body.appendChild(form);
    try {
      form.submit();
    } catch {
      finish("blocked");
      return;
    }
    setTimeout(() => finish("blocked"), 700);
  });
}

window.__submitForm = (action) => {
  const form = document.createElement("form");
  form.action = action;
  form.method = "GET";
  form.target = "_self";
  document.body.appendChild(form);
  form.submit();
  return "submitted";
};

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
  identity: () => String(window.homestead.app && window.homestead.app.id) + ":" + String(window.homestead.app && window.homestead.app.name),
  ready: () => new Promise((resolve) => window.homestead.onReady(() => resolve(true))),
  state_set: () => { window.homestead.state.set("count", 7); return "set"; },
  state_get: () => window.homestead.state.get("count") ?? null,
  save: () => Promise.race([window.homestead.saveFile("out.txt", "text/plain", new Uint8Array([1]).buffer).then(() => "allowed", () => "denied"), timeout(1500, "denied")]),
  confirm: () => Promise.race([window.homestead.confirm("Title", "Content").then(() => "ok", () => "denied"), timeout(1500, "denied")]),
  request_capability: () =>
    Promise.race([
      window.homestead.requestCapability("capture.mic").then((state) => state, () => "denied"),
      timeout(2000, "denied"),
    ]),
  external_font: () =>
    new Promise((resolve) => {
      if (!document.fonts) return resolve("blocked");
      const style = document.createElement("style");
      style.textContent = "@font-face { font-family: ProbeFont; src: url('https://example.com/x.woff'); }";
      document.head.appendChild(style);
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      document.fonts.load("16px ProbeFont").then(() => finish("allowed"), () => finish("blocked"));
      setTimeout(() => finish("blocked"), 1200);
    }),
  clipboard: () =>
    Promise.race([
      navigator.clipboard ? navigator.clipboard.writeText("x").then(() => "allowed", () => "blocked") : Promise.resolve("blocked"),
      timeout(800, "blocked"),
    ]),
  alert: () => {
    window.alert("probe");
    return "blocked";
  },
  download: () => {
    const a = document.createElement("a");
    a.href = "data:text/plain,download";
    a.download = "probe.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return "clicked";
  },
  fullscreen: () =>
    Promise.race([
      document.documentElement.requestFullscreen().then(() => "allowed", () => "blocked"),
      timeout(1200, "blocked"),
    ]),
  pointer_lock: () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      document.addEventListener("pointerlockchange", () => {
        if (document.pointerLockElement) {
          document.exitPointerLock();
          finish("allowed");
        }
      });
      try { document.body.requestPointerLock(); } catch { finish("blocked"); }
      setTimeout(() => finish("blocked"), 800);
    }),
  capture_screen_grant: () => Promise.race([window.homestead.requestCapability("capture.screen").then((s) => s, () => "denied"), timeout(2000, "denied")]),
  audio_system_grant: () => Promise.race([window.homestead.requestCapability("capture.audio.system").then((s) => s, () => "denied"), timeout(2000, "denied")]),
  storage_persist_grant: () => Promise.race([window.homestead.requestCapability("storage.persist").then((s) => s, () => "denied"), timeout(2000, "denied")]),
  backend: () => (window.homestead.backend === undefined ? "not available" : "available"),
  external_form: () => formProbe("https://example.com/"),
  same_origin_form: () => formProbe("./index.html?form=1"),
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
