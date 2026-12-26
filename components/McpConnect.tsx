"use client";
import { useState } from "react";
import { apiFetch } from "@/lib/client";

type App = { id: string; label: string; file?: string; oauth?: boolean; steps: string[]; snippet: (url: string, auth: string) => string };

const json = (o: unknown) => JSON.stringify(o, null, 2);

// Step-by-step setup per assistant. Every one sends the same thing: the /mcp URL plus "Authorization: Bearer <token>".
const APPS: App[] = [
  {
    // No token to paste: these sign in through Twiggy's OAuth page (lib/oauth.ts) and get a token of their own.
    id: "web", label: "claude.ai / ChatGPT", oauth: true,
    steps: [
      "claude.ai: Settings → Connectors → Add custom connector. ChatGPT: add a custom connector (developer mode) with OAuth.",
      "Name it Twiggy and paste the URL below, then click Connect.",
      "A Twiggy page opens: log in if asked, check what it may do, and click Allow.",
      "You're back in your assistant, connected. A connector added on claude.ai also works in the Claude phone app.",
    ],
    snippet: (url) => url,
  },
  {
    id: "claude", label: "Claude Desktop",
    steps: [
      "Install Node.js from nodejs.org if you don't have it (Claude uses it to reach Twiggy).",
      "In Claude Desktop open Settings → Developer → Edit Config.",
      "Paste the config below. If the file already has \"mcpServers\", add only the \"twiggy\" part inside it.",
      "Save, then fully quit Claude (tray icon → Quit) and open it again.",
      "In a new chat, open the tools menu: \"twiggy\" should list 13 tools.",
    ],
    // The token goes in env, not in args: on Windows, Claude Desktop can split an argument that contains spaces.
    snippet: (url, auth) => json({ mcpServers: { twiggy: {
      command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: auth },
    } } }),
  },
  {
    id: "cursor", label: "Cursor", file: "~/.cursor/mcp.json",
    steps: [
      "In Cursor open Settings → Tools & MCP → New MCP Server. This opens mcp.json.",
      "Paste the config below and save.",
      "Back in settings, \"twiggy\" should show a green dot and 13 tools. If it's red, switch it off and on.",
      "Open the chat (Ctrl+L) and choose Agent mode: tools only run in Agent mode.",
    ],
    snippet: (url, auth) => json({ mcpServers: { twiggy: { url, headers: { Authorization: auth } } } }),
  },
  {
    id: "code", label: "Claude Code",
    steps: [
      "Open a terminal and run the command below.",
      "Start Claude Code with: claude",
      "Type /mcp: \"twiggy\" should show as connected.",
    ],
    snippet: (url, auth) => `claude mcp add --transport http twiggy ${url} --header "Authorization: ${auth}"`,
  },
  {
    id: "vscode", label: "VS Code", file: ".vscode/mcp.json",
    steps: [
      "In your project, create the file .vscode/mcp.json.",
      "Paste the config below and save.",
      "Click Start above \"twiggy\" in the file, then open Copilot Chat in Agent mode.",
    ],
    snippet: (url, auth) => json({ servers: { twiggy: { type: "http", url, headers: { Authorization: auth } } } }),
  },
  {
    id: "other", label: "Any MCP client",
    steps: [
      "Add a remote MCP server with transport \"Streamable HTTP\" (sometimes called \"HTTP\").",
      "Server URL: the MCP URL above.",
      "Add one header: Authorization, with the value below.",
      "To test without an assistant: run npx @modelcontextprotocol/inspector, enter the same URL and header, then Connect → List Tools.",
    ],
    snippet: (_url, auth) => `Authorization: ${auth}`,
  },
];

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
      <span className="grid size-8 place-items-center rounded-full bg-haldi font-mono text-sm font-bold text-ink">{n}</span>
      <div className="grid min-w-0 grid-cols-1 gap-2 pt-1">
        <h3 className="font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

export function McpConnect() {
  const [token, setToken] = useState("");
  const [appId, setAppId] = useState(APPS[0].id);
  const [note, setNote] = useState("");
  const app = APPS.find((a) => a.id === appId)!;
  const url = `${typeof window === "undefined" ? "" : window.location.origin}/mcp`;
  const snippet = app.snippet(url, `Bearer ${token || "<your token>"}`);

  async function create() {
    setToken((await apiFetch<{ token: string }>("/api/mcp-token", { method: "POST" })).token);
    setNote("");
  }
  async function revokeAll() {
    const { revoked } = await apiFetch<{ revoked: number }>("/api/mcp-token", { method: "DELETE" });
    setToken("");
    setNote(`${revoked} token${revoked === 1 ? "" : "s"} revoked. Assistants using them are disconnected.`);
  }
  async function copy() {
    await navigator.clipboard.writeText(snippet).then(() => setNote("Copied ✓"), () => setNote("Select the text and copy it."));
  }

  return (
    <section id="mcp" className="grid grid-cols-1 gap-4 rounded-3xl border border-steam bg-kadai p-6">
      <h2 className="font-display text-lg font-semibold">Connect Claude, Cursor or any MCP assistant</h2>
      <p className="text-sm text-dust">
        Add Twiggy to your own AI assistant. It orders with your profile, diet and allergens, and the same safety checks as Genie:
        nothing is ordered until you confirm the bill.
      </p>

      <ol className="grid grid-cols-1 gap-5">
        <Step n={1} title="Create your token (skip for claude.ai / ChatGPT)">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={create} className="rounded-full border border-haldi px-4 py-2 text-sm font-medium text-haldi hover:bg-haldi/10 active:scale-95">
              {token ? "Create another token" : "Create MCP token"}
            </button>
            <button onClick={revokeAll} className="text-xs text-dust underline hover:text-chilli">Revoke all my tokens</button>
          </div>
          {token && <p className="text-xs text-chilli">Copy it now: it is shown only once. Anyone with it can order as you, so don&apos;t share screenshots of it.</p>}
          <p className="text-sm text-dust">MCP URL: <code className="break-all rounded bg-steam px-1.5 py-0.5">{url}</code></p>
        </Step>

        <Step n={2} title="Pick your assistant">
          <div role="tablist" aria-label="Assistant" className="flex flex-wrap gap-2">
            {APPS.map((a) => (
              <button key={a.id} role="tab" aria-selected={a.id === appId} onClick={() => { setAppId(a.id); setNote(""); }}
                className={`rounded-full px-3 py-1.5 text-sm transition active:scale-95 ${a.id === appId ? "bg-haldi font-semibold text-ink" : "border border-steam text-dust hover:text-rice"}`}>
                {a.label}
              </button>
            ))}
          </div>
        </Step>

        <Step n={3} title={`Add Twiggy to ${app.label}`}>
          <ol className="grid grid-cols-1 list-decimal gap-1 pl-5 text-sm text-dust marker:text-haldi">
            {app.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <div className="relative">
            {app.file && <p className="mb-1 font-mono text-xs text-dust">{app.file}</p>}
            <pre className="overflow-x-auto rounded-2xl border border-steam bg-tawa p-3 pr-20 font-mono text-xs text-rice">{snippet}</pre>
            <button onClick={copy} className={`absolute right-2 rounded-full bg-steam px-3 py-1 text-xs hover:bg-haldi hover:text-ink ${app.file ? "top-7" : "top-2"}`}>Copy</button>
          </div>
          {!token && !app.oauth && <p className="text-xs text-haldi">Create a token in step 1 first: it fills in &lt;your token&gt; for you.</p>}
          {app.oauth && <p className="text-xs text-dust">No token needed here: you approve the connection on Twiggy&apos;s own sign-in page.</p>}
        </Step>

        <Step n={4} title="Order something">
          <p className="text-sm text-dust">Ask your assistant: <em className="text-rice">&quot;Using Twiggy, order something spicy under ₹300, no peanuts.&quot;</em> Allow the Twiggy tools when it asks. It shows the bill, and orders only after you say yes.</p>
        </Step>
      </ol>

      {note && <p role="status" className="text-xs text-mint">{note}</p>}
    </section>
  );
}
