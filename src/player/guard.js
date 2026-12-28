// Runs before app scripts in the app frame. Removes WebRTC and browser storage,
// and patches child windows before app code can reach them.
(() => {
  const rtc = ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection"];
  const storage = ["localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore"];
  const patch = (w) => {
    if (!w) return;
    for (const name of rtc) {
      try { Object.defineProperty(w, name, { value: undefined, configurable: false, writable: false }); } catch { /* ignore */ }
    }
    for (const name of storage) {
      try {
        Object.defineProperty(w, name, {
          configurable: false,
          get() { throw new DOMException("Storage is not available.", "SecurityError"); },
        });
      } catch { /* ignore */ }
    }
  };
  patch(window);
  try {
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: false,
      get() { return ""; },
      set() {},
    });
  } catch { /* ignore */ }
  try {
    const cw = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
    if (cw && cw.get) {
      Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
        configurable: false,
        get() { const child = cw.get.call(this); patch(child); return child; },
      });
    }
  } catch { /* ignore */ }
  try { Object.defineProperty(window, "frames", { configurable: false, get() { return { length: 0 }; } }); } catch { /* ignore */ }
})();
