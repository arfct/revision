// Handoffs: short notes the extension and the Mac app leave for each other. In memory only.
import { randomUUID } from "node:crypto";
import { failure } from "./failure.mjs";

const LASTS = 10 * 60_000;
const SOON = 5000; // A capture that nobody takes in this time is dropped: a late one would surprise the person.

export function openHandoffs(changes, now) {
  const all = new Map();
  const waits = { open: 0, ended: -Infinity };
  const live = () => {
    for (const [id, h] of all) if (h.expires <= now()) all.delete(id);
    return [...all.values()];
  };
  const get = (id) => live().find((h) => h.id === id) ?? (() => { throw failure(404, "not_found", "No such handoff."); })();
  const shown = ({ expires, ...h }) => ({ ...h, expiresAt: new Date(expires).toISOString() });

  return {
    post(input) {
      if (!["capture", "context", "shortcut"].includes(input.kind)) throw failure(400, "bad_json", "kind is capture, context or shortcut.");
      if (input.kind === "shortcut") {
        if (typeof input.keys !== "string" || input.keys.length > 40) throw failure(400, "bad_json", "keys is the shortcut's text, or empty.");
        if (typeof input.sender !== "string" || !input.sender || input.sender.length > 64) throw failure(400, "bad_json", "sender names the extension's copy.");
        for (const h of live()) if (h.kind === "shortcut" && h.sender === input.sender) all.delete(h.id); // Its newest is the true one.
      }
      // The Mac app starts its next wait a moment after the last one ends.
      if (input.kind === "capture" && !waits.open && now() - waits.ended > 2000) throw failure(409, "no_consumer", "Revision for Mac isn't waiting.");
      const id = randomUUID();
      all.set(id, { ...input, id, state: "queued", expires: now() + (input.kind === "capture" ? SOON : LASTS) });
      changes.emit("change");
      return { id };
    },
    list: (kind, state) => ({ handoffs: live().filter((h) => (!kind || h.kind === kind) && (!state || h.state === state)).map(shown) }),
    /** The oldest queued one, taken, or null. */
    take(kind) {
      const found = live().find((h) => h.kind === kind && h.state === "queued");
      if (!found) return null;
      Object.assign(found, { state: "taken", expires: now() + LASTS });
      if (kind === "shortcut") all.delete(found.id); // Nothing answers it.
      return { handoff: shown(found) };
    },
    waiting(kind, change) {
      if (kind !== "capture") return;
      waits.open += change;
      waits.ended = now();
    },
    /** One handoff once it is answered, and then it is gone. Null while it isn't. */
    answered(id) {
      const found = get(id);
      if (found.state !== "answered") return null;
      all.delete(id);
      return { handoff: shown(found) };
    },
    get: (id) => ({ handoff: shown(get(id)) }),
    answer(id, answer) {
      const found = get(id);
      if (found.state === "answered") throw failure(404, "not_found", "This handoff has its answer.");
      Object.assign(found, { state: "answered", answer });
      changes.emit("change");
      return { handoff: shown(found) };
    },
    remove(id) { all.delete(get(id).id); },
  };
}
