// Captcha bulmacasını arayüzü dondurmadan çözer.
const enc = new TextEncoder();
onmessage = async (e: MessageEvent<{ salt: string; challenge: string; max: number }>) => {
  const { salt, challenge, max } = e.data;
  const want = Uint8Array.from(challenge.match(/../g)!.map(h => parseInt(h, 16)));
  for (let from = 0; from < max; from += 500) {
    const hit = (await Promise.all(Array.from({ length: Math.min(500, max - from) }, async (_, i) => {
      const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(salt + (from + i))));
      return h[0] === want[0] && h.every((b, k) => b === want[k]) ? from + i : -1;
    }))).find(n => n >= 0);
    if (hit !== undefined) return postMessage(hit);
  }
  postMessage(-1);
};
