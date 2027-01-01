// The inbox across an organization's products, and a product whose anonymous reports wait
// there while its developers' reports go to GitHub (menagerie's routing in wrangler.jsonc).
import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FetchRouter } from "./fetch-router";
import { api, filing, MENAGERIE, nextAddress, REPO, repoJson, report } from "./helpers";

const RELAY = "https://relay.example.test";
const SECOND = "https://second.example";
const original = { PRODUCTS: env.PRODUCTS };
const destinations = [{ adapter: "inbox", audience: "user" as const }, { adapter: "github", audience: "developer" as const }];
const arfct = {
  menagerie: { repo: REPO, origins: [MENAGERIE], destinations },
  second: { repo: "arfct/second", origins: [SECOND], destination: "inbox" as const },
};

beforeAll(() => { env.PRODUCTS = { ...arfct, other: { repo: "elsewhere/other", origins: ["https://other.example"], destination: "inbox" } } as typeof env.PRODUCTS; });
afterAll(() => Object.assign(env, original));

const entries = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM entries").first<{ n: number }>())!.n;
const get = (path: string, token: string, init: RequestInit = {}) => SELF.fetch(RELAY + path, { ...init, headers: { Authorization: "token " + token } });
const v2 = (headers: Record<string, string>) => SELF.fetch(`${RELAY}/v2/reports`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": nextAddress(), ...headers },
  body: JSON.stringify({ schema: "feedback.report/2", id: crypto.randomUUID(), product: "menagerie", createdAt: "2027-01-01T14:40:00Z", message: "Hello", client: { name: "curl", version: "1", kind: "api" } }),
});
/** GitHub for someone who can push to the named repos and read the rest. */
const github = (...push: string[]) => new FetchRouter()
  .json("user", api("/user"), { login: "ada" }, -1)
  .on("repo", (url) => url.hostname === "api.github.com" && /^\/repos\/[^/]+\/[^/]+$/.test(url.pathname), (call) => Response.json({ ...repoJson(push.includes(call.url.pathname.slice(7))), full_name: call.url.pathname.slice(7) }), -1);

async function seed() {
  new FetchRouter();
  const ids: Record<string, string> = {};
  for (const [product, origin] of [["menagerie", MENAGERIE], ["second", SECOND], ["other", "https://other.example"]]) {
    const res = await report({ product, origin, message: `From ${product}`, image: null });
    ids[product] = (await res.json() as { entry: string }).entry;
  }
  return ids;
}

describe("anonymous to the inbox, developers to GitHub", () => {
  it("keeps anonymous reports of both versions, with no call to GitHub", async () => {
    const before = await entries();
    const router = new FetchRouter();
    const web = await report();
    expect(await web.json()).toMatchObject({ as: "inbox" });
    // A script with no Origin, as in menagerie#307.
    expect(await (await report({ origin: null })).json()).toMatchObject({ as: "inbox" });
    const sent = await v2({ Origin: MENAGERIE });
    expect(sent.status).toBe(201);
    expect(await sent.json()).toMatchObject({ deliveries: [{ adapter: "inbox", state: "delivered" }] });
    expect(router.calls).toEqual([]);
    expect(await entries()).toBe(before + 3);
  });

  it("files a developer's reports of both versions on GitHub", async () => {
    const before = await entries();
    const developer = () => filing(new FetchRouter().json("user", api("/user"), { login: "ada" }, -1).json("repo", api(`/repos/${REPO}`), repoJson(true), -1)).json("existing", (url, call) => call.method === "GET" && url.pathname === `/repos/${REPO}/issues`, [], -1);
    developer();
    expect(await (await report({ token: "t" })).json()).toMatchObject({ as: "sender", number: 7 });
    developer();
    expect(await (await v2({ Authorization: "token t" })).json()).toMatchObject({ deliveries: [{ adapter: "github", state: "delivered" }] });
    expect(await entries()).toBe(before);
  });

  it("tells clients the report will wait", async () => {
    expect(await (await SELF.fetch(`${RELAY}/v1/settings?product=menagerie`)).json()).toMatchObject({ destination: "inbox" });
  });
});

describe("the inbox without a product", () => {
  it("lists only products whose repo the triager can push to", async () => {
    const ids = await seed();
    github(REPO, "arfct/second");
    const list = await (await get("/v1/inbox", "gho")).json() as { entries: { id: string; product: string }[]; products: { product: string; new: number }[]; counts: { new: number } };
    expect(list.products.map((p) => p.product)).toEqual(["menagerie", "second"]);
    const seen = list.entries.map((e) => e.id);
    expect(seen).toContain(ids.menagerie);
    expect(seen).toContain(ids.second);
    expect(seen).not.toContain(ids.other);
    expect(list.counts.new).toBe(list.products.reduce((n, p) => n + p.new, 0));
  });

  it("refuses someone who can push to none", async () => {
    github();
    expect((await get("/v1/inbox", "gho")).status).toBe(403);
  });
});

describe("signing in to the inbox", () => {
  const start = (back: string, cookie = "") => SELF.fetch(`${RELAY}/v1/auth/start?return=${encodeURIComponent(back)}`, { redirect: "manual", headers: { Cookie: cookie } });
  const exchange = (url: URL) => url.hostname === "github.com" && url.pathname === "/login/oauth/access_token";

  async function signIn(back = `${RELAY}/inbox`) {
    const begun = await start(back);
    expect(begun.status).toBe(302);
    const state = new URL(begun.headers.get("Location")!).searchParams.get("state")!;
    new FetchRouter().json("exchange", exchange, { access_token: "gho_real" }).json("user", api("/user"), { login: "ada" });
    const res = await SELF.fetch(`${RELAY}/auth/callback?code=c&state=${encodeURIComponent(state)}`, { redirect: "manual", headers: { Cookie: begun.headers.get("Set-Cookie")!.split(";")[0] } });
    const to = new URL(res.headers.get("Location")!);
    return { to, grant: new URLSearchParams(to.hash.slice(1)).get("feedback_token")!, cookie: res.headers.getSetCookie().find((c) => c.startsWith("__Host-revision_"))!.split(";")[0] };
  }

  it("opens every product of the organization, and nothing outside it", async () => {
    const ids = await seed();
    const { to, grant } = await signIn(`${RELAY}/inbox?product=menagerie`);
    expect(to.pathname + to.search).toBe("/inbox?product=menagerie");
    github(REPO, "arfct/second", "elsewhere/other");
    const list = await (await get("/v1/inbox", grant)).json() as { products: { product: string }[] };
    expect(list.products.map((p) => p.product)).toEqual(["menagerie", "second"]);
    expect((await get("/v1/inbox?product=second", grant)).status).toBe(200);
    expect((await get(`/v1/inbox/${ids.second}`, grant)).status).toBe(200);
    expect((await get("/v1/inbox?product=other", grant)).status).toBe(401);
    expect((await get(`/v1/inbox/${ids.other}`, grant)).status).toBe(401);
  });

  it("is good for the inbox only", async () => {
    const { grant } = await signIn(`${RELAY}/inbox?org=arfct`);
    const { calls } = new FetchRouter();
    for (const path of ["/v1/whoami?product=menagerie", "/v2/reports?product=menagerie", "/v2/keys?product=menagerie", "/v1/review?product=menagerie&issue=1"]) expect((await get(path, grant)).status, path).toBe(401);
    expect((await report({ token: grant })).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("uses the browser's sign-in the next time", async () => {
    const { cookie } = await signIn(`${RELAY}/inbox?org=arfct`);
    new FetchRouter().json("user", api("/user"), { login: "ada" });
    const again = new URL((await start(`${RELAY}/inbox?org=arfct`, cookie)).headers.get("Location")!);
    expect(again.origin + again.pathname).toBe(`${RELAY}/inbox`);
    expect(again.hash).toContain("feedback_token=rvs_");
  });

  it("goes back only to this relay's inbox, for an organization it can tell", async () => {
    // Two organizations are configured, so a bare /inbox is ambiguous.
    for (const back of [`${RELAY}/inbox`, `${MENAGERIE}/inbox?org=arfct`, `${RELAY}/review?org=arfct`, `${RELAY}/inbox?org=nobody`, `${RELAY}/inbox?product=nope`, "nonsense"]) expect((await start(back)).status, back).toBe(400);
    env.PRODUCTS = arfct as typeof env.PRODUCTS;
    expect((await start(`${RELAY}/inbox`)).status).toBe(302);
  });
});
