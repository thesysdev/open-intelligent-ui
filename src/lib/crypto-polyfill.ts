// `crypto.randomUUID` is only defined in secure contexts, so over plain HTTP on
// a LAN address (e.g. http://10.151.71.3:3000) the browser leaves it undefined
// and the chat store throws when it creates a thread or message id. Fill it in
// with a v4 UUID built from `crypto.getRandomValues`, which is available on
// insecure origins. Import this before any OpenUI package.

if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID !== "function") {
  const bytes = () => {
    const out = new Uint8Array(16);
    if (typeof globalThis.crypto.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(out);
    } else {
      for (let i = 0; i < out.length; i++) out[i] = Math.floor(Math.random() * 256);
    }
    return out;
  };

  const randomUUID = () => {
    const b = bytes();
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = Array.from(b, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };

  Object.defineProperty(globalThis.crypto, "randomUUID", {
    value: randomUUID,
    configurable: true,
    writable: true,
  });
}

export {};
