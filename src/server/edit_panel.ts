import { escapeHtml } from "./site.ts";

// d~start(+server_edit_panel, :manage-apps.edit_app)
const UPDATES_APP = "This updates the live app at the same address.";
const MAKES_COPY = "This publishes your own copy under your name. The app on this page does not change.";

function publishOutcome(viewer: string | undefined, owner: string): string {
  if (viewer === owner) return `<p>Publish from Homestead as <strong>${escapeHtml(owner)}</strong>. ${UPDATES_APP}</p>`;
  if (viewer) return `<p>Publish from Homestead as <strong>${escapeHtml(viewer)}</strong>. ${MAKES_COPY}</p>`;
  return `<ul>
      <li><strong>If you publish as ${escapeHtml(owner)}:</strong> ${UPDATES_APP}</li>
      <li><strong>If you publish under another account:</strong> ${MAKES_COPY}</li>
    </ul>`;
}

/** The whole Edit this app guide. It links only to the handoff and to downloads. */
export function editAppPanel(options: { eggUrl: string; handoffUrl: string; owner: string; viewer?: string }): string {
  const eggUrl = escapeHtml(options.eggUrl);
  const owner = options.viewer === options.owner;
  return `<dialog id="edit-dialog" class="edit-dialog" aria-labelledby="edit-title">
  <h2 id="edit-title">${owner ? "Edit this app" : "Remix this app"}</h2>
  ${owner ? "" : "<p><strong>Make your own copy. The original won’t change.</strong></p>"}
  <p>Use Homestead, a free desktop app for Windows, macOS, and Linux, to change this app with your AI.</p>
  <p class="edit-actions"><a id="open-in-homestead" class="edit-button primary" href="${escapeHtml(options.handoffUrl)}">Open in Homestead</a></p>
  <p>If your browser asks to open Homestead, allow it. Look for the imported app under Apps.</p>
  <section>
    <h3>Get Homestead</h3>
    <p>Already have it? Go to the next step.</p>
    <p class="edit-actions"><a class="edit-button" href="/api/download/windows">Download for Windows</a> <a class="edit-button" href="/api/download/mac">Download for macOS</a> <a class="edit-button" href="/api/download/linux">Download for Linux</a></p>
    <p>These builds are unsigned, so your computer may warn you the first time. Only continue if you trust the installer you just downloaded.</p>
    <details><summary>Windows</summary>
      <p>Run Homestead-Setup.exe. If Windows shows a blue warning, click <strong>More info</strong>, then <strong>Run anyway</strong>.</p>
    </details>
    <details><summary>macOS (Apple Silicon)</summary>
      <p>Open the .dmg, drag Homestead into Applications, then try opening it. If macOS blocks it because the developer cannot be verified, open <strong>System Settings → Privacy &amp; Security</strong> and choose <strong>Open Anyway</strong> for Homestead.</p>
    </details>
    <details><summary>Linux</summary>
      <p>In a terminal, go to the folder with the download, then make it runnable and start it:</p>
      <code>chmod +x Homestead.AppImage<br>./Homestead.AppImage</code>
    </details>
    <p>Open Homestead once before you continue.</p>
  </section>
  <section>
    <h3>Open this app in Homestead</h3>
    <p><strong>Nothing happened?</strong> Copy this app link. In Homestead, click <strong>Import app</strong>, paste it, and click <strong>Import from link</strong>.</p>
    <code id="edit-app-url">${eggUrl}</code>
    <p class="edit-actions"><button id="copy-edit-url" type="button">Copy link</button></p>
    <p>You can also use a file: download the app as an .egg, then click <strong>Import app</strong> and <strong>Choose .egg file</strong>.</p>
    <p class="edit-actions"><a id="download-egg" class="edit-button" href="${eggUrl}">Download .egg</a></p>
  </section>
  <section>
    <h3>Edit it with your AI</h3>
    <p>Use an AI app that can connect to MCP servers on your computer. MCP is how an AI uses outside tools.</p>
    <ol>
      <li>In Homestead, click <strong>Connect helper</strong>, then <strong>Copy agent instructions</strong>.</li>
      <li>Paste the instructions into your AI app.</li>
      <li>Open the imported app in Homestead and keep it open. Your AI can only change an open app.</li>
      <li>Tell your AI what to change, such as “make the colors brighter”.</li>
    </ol>
  </section>
  <section>
    <h3>Publish it</h3>
    <p>In Homestead, open the <strong>More actions</strong> menu on the app's card and choose <strong>Publish to site</strong>. Sign in or create an account if prompted. For a new app, choose who can see it, then click <strong>Publish</strong>. If it is already published under that account, click <strong>Update</strong>.</p>
    ${publishOutcome(options.viewer, options.owner)}
  </section>
  <button id="edit-close" type="button">Close</button>
</dialog>`;
}

export const EDIT_PANEL_CSS = `.edit-dialog{box-sizing:border-box;width:min(42rem,92vw);max-height:88vh;overflow:auto;padding:1.25rem 1.5rem;border:0;border-radius:16px;background:#161b22;color:#e6edf3;box-shadow:0 20px 60px rgba(0,0,0,.45);counter-reset:step}
.edit-dialog::backdrop{background:rgba(0,0,0,.55)}
.edit-dialog h2{margin:0 0 .75rem;font-size:1.2rem}
.edit-dialog section{margin:1.25rem 0;padding-top:1rem;border-top:1px solid #30363d}
.edit-dialog h3{margin:0 0 .5rem;font-size:1rem;counter-increment:step}
.edit-dialog h3::before{content:counter(step) ". "}
.edit-dialog p,.edit-dialog li{color:#b1bac4;font-size:.9rem;line-height:1.5}
.edit-dialog p{margin:.5rem 0}
.edit-dialog ol,.edit-dialog ul{margin:.5rem 0;padding-left:1.4rem}
.edit-dialog strong{color:#e6edf3}
.edit-dialog summary{padding:.3rem 0;font-size:.9rem;cursor:pointer}
.edit-dialog code{display:block;margin:.35rem 0;padding:.5rem;border-radius:8px;background:#0d1117;color:#e6edf3;overflow-wrap:anywhere;font-size:.82rem}
.edit-actions{display:flex;flex-wrap:wrap;gap:.5rem}
.edit-dialog button,.edit-button{display:inline-block;padding:.5rem .9rem;border:0;border-radius:8px;background:#21262d;color:#e6edf3;font:inherit;font-size:.9rem;text-decoration:none;cursor:pointer}
.edit-button.primary{background:#238636}`;
// d~end(+server_edit_panel)
