// The slack and discord adapters: a short message to an incoming webhook. The URL comes
// from the Worker secret the destination names, or from `url`. They replace INBOX_WEBHOOK,
// which keeps working for products that still use it.
import { getAttachment, listAttachments, listDeliveries, type StoredReport } from "../store";
import { allowedEndpoint, publicOrigin, secretNamed, type Delivery, type DestinationAdapter, type DestinationConfig } from "./index";

/** The screenshot comments as a numbered list. */
export function commentLines(report: StoredReport): string[] {
  return ((report.envelope.annotations ?? []) as { text?: string }[]).flatMap((a, i) => (a.text ? [`${i + 1}. ${a.text}`] : []));
}

/** Title, reporter, first screenshot link and status link. Never the message body. */
export function chatLines(report: StoredReport, env: Env): { title: string; reporter: string; screenshot: string | null; status: string } {
  const origin = publicOrigin(env);
  const shot = ((report.envelope.attachments ?? []) as { id: string; type: string }[]).find((a) => a.type === "screenshot" || a.type === "image");
  return {
    title: `New report in ${report.product}: #${report.number} ${report.title}`,
    reporter: report.reporterLogin ? `From ${report.reporterLogin}` : "From an anonymous sender",
    screenshot: shot ? `${origin}/v2/reports/${report.id}/attachments/${shot.id}` : null,
    status: `${origin}/v2/reports/${report.id}`,
  };
}

const slackEscape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function slackPayload(report: StoredReport, env: Env): Record<string, unknown> {
  const m = chatLines(report, env);
  const lines = [slackEscape(m.title), slackEscape(m.reporter), ...(m.screenshot ? [`<${m.screenshot}|Screenshot>`] : []), `<${m.status}|Report>`];
  return { text: lines.join("\n") };
}

/** Slack refuses a section over 3000 characters, counted after escaping. */
const SLACK_SECTION = 2900;

/** Escaped text cut to what a section holds, never through the middle of an entity. */
function slackText(text: string): string {
  const escaped = slackEscape(text);
  return escaped.length > SLACK_SECTION ? `${escaped.slice(0, SLACK_SECTION).replace(/&[a-z]*$/, "")}…` : escaped;
}

/** Where a person opens the report in a browser: its GitHub issue, else its inbox entry. Null when it has neither. */
async function reportLink(report: StoredReport, env: Env): Promise<{ url: string; label: string } | null> {
  const delivered = (await listDeliveries(env, report.id)).filter((d) => d.state === "delivered");
  const issue = delivered.find((d) => d.adapter === "github" && d.url);
  if (issue) return { url: issue.url!, label: issue.externalId ? `GitHub issue #${issue.externalId}` : "GitHub issue" };
  if (!delivered.some((d) => d.adapter === "inbox")) return null;
  return { url: `${publicOrigin(env)}/inbox?${new URLSearchParams({ product: report.product })}#entry=${report.id}`, label: "Open in the inbox" };
}

/**
 * The whole report for `content: "full"`: its words, its page and a link a browser can open.
 * An incoming webhook can't carry files, so screenshots are counted and stay behind the link.
 */
async function slackFull(report: StoredReport, env: Env): Promise<Record<string, unknown>> {
  const m = chatLines(report, env);
  const link = await reportLink(report, env);
  const words = [String(report.envelope.message ?? ""), ...commentLines(report)].filter(Boolean).join("\n");
  const shots = ((report.envelope.attachments ?? []) as { type: string }[]).filter((a) => a.type === "screenshot" || a.type === "image").length;
  const details = [
    ...(link ? [`<${link.url}|${link.label}>`] : []),
    ...(report.route ? [slackEscape(report.route.replace(/\s+/g, " ").slice(0, 300))] : []),
    ...(shots ? [`${shots} ${shots === 1 ? "screenshot" : "screenshots"}`] : []),
  ].join(" · ");
  // verbatim: Slack links nothing the sender typed, and the escaping leaves no mention to resolve.
  const mrkdwn = (text: string) => ({ type: "mrkdwn", text, verbatim: true });
  return {
    // What a notification shows; the blocks replace it in the channel.
    text: slackEscape(m.title),
    unfurl_links: false,
    unfurl_media: false,
    blocks: [
      { type: "section", text: mrkdwn(`*${slackEscape(report.product)} #${report.number}* · ${slackEscape(m.reporter)}`) },
      ...(words ? [{ type: "section", text: mrkdwn(slackText(words)) }] : []),
      ...(details ? [{ type: "context", elements: [mrkdwn(details)] }] : []),
    ],
  };
}

export function discordPayload(report: StoredReport, env: Env): Record<string, unknown> {
  const m = chatLines(report, env);
  const lines = [m.title, m.reporter, ...(m.screenshot ? [`Screenshot: <${m.screenshot}>`] : []), `Report: <${m.status}>`];
  // No pings, whatever the title says.
  return { content: lines.join("\n"), allowed_mentions: { parse: [] } };
}

/** Discord's limits: 2000 characters a message, and 10 MB of files on a server without boosts. */
const DISCORD_TEXT = 1900;
const DISCORD_FILES = 9 * 1024 * 1024;

/** The whole report for `content: "full"`: its words and its screenshots, for a channel whose members can't open the relay. */
async function discordFull(report: StoredReport, env: Env): Promise<FormData> {
  const m = chatLines(report, env);
  const head = `**${report.product} #${report.number}** · ${m.reporter}${report.route ? ` · ${report.route}` : ""}`.slice(0, 400);
  const words = [String(report.envelope.message ?? ""), ...commentLines(report)].filter(Boolean).join("\n");
  const room = DISCORD_TEXT - head.length;
  const form = new FormData();
  let total = 0;
  let index = 0;
  for (const row of (await listAttachments(env, report.id)).filter((a) => a.type === "screenshot" || a.type === "image")) {
    const found = await getAttachment(env, report.id, row.id);
    if (!found?.body || total + found.body.size > DISCORD_FILES) continue;
    total += found.body.size;
    form.set(`files[${index}]`, new File([await found.body.arrayBuffer()], `screenshot-${index + 1}.${row.mediaType.split("/")[1]}`, { type: row.mediaType }));
    index += 1;
  }
  form.set("payload_json", JSON.stringify({ content: `${head}\n${words.length > room ? `${words.slice(0, room)}…` : words}`, allowed_mentions: { parse: [] } }));
  return form;
}

function endpoint(config: DestinationConfig, env: Env): URL | null {
  return allowedEndpoint(secretNamed(env, config.secret) ?? config.url);
}

async function post(url: URL, payload: Record<string, unknown> | FormData): Promise<Delivery> {
  const body = payload instanceof FormData ? { body: payload } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
  const res = await fetch(url, { method: "POST", ...body, signal: AbortSignal.timeout(10_000) });
  if (res.ok) return { state: "delivered" };
  return { state: "failed", error: `The incoming webhook answered ${res.status}.`, retryable: res.status >= 500 || res.status === 429 };
}

export const slack: DestinationAdapter = {
  name: "slack",
  async deliver(report, config, env) {
    const url = endpoint(config, env);
    if (!url) return { state: "failed", error: "The Slack incoming webhook is not set.", retryable: false };
    return post(url, config.content === "full" ? await slackFull(report, env) : slackPayload(report, env));
  },
};

export const discord: DestinationAdapter = {
  name: "discord",
  async deliver(report, config, env) {
    const url = endpoint(config, env);
    if (!url) return { state: "failed", error: "The Discord incoming webhook is not set.", retryable: false };
    if (config.thread) url.searchParams.set("thread_id", config.thread);
    return post(url, config.content === "full" ? await discordFull(report, env) : discordPayload(report, env));
  },
};
