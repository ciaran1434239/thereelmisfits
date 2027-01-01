// Explicit one-time installation; never runs on import or on git pull.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./local-ingestion.mjs";

const label = "com.thereelmisfits.ingestion";
const escapeXml = s => String(s).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[c]));
export function launchAgentPlist({project, node, logs}) {
  const args = [node, "--env-file=" + join(project, ".env.local"),
    join(project, "scripts", "local-ingestion.mjs"), "--run"];
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    '<plist version="1.0"><dict>' +
    '<key>Label</key><string>' + label + '</string>' +
    '<key>ProgramArguments</key><array>' + args.map(a => '<string>' + escapeXml(a) + '</string>').join("") + '</array>' +
    '<key>WorkingDirectory</key><string>' + escapeXml(project) + '</string>' +
    '<key>StartCalendarInterval</key><array>' + [0,6,12,18].map(hour =>
      '<dict><key>Hour</key><integer>' + hour + '</integer><key>Minute</key><integer>17</integer></dict>').join("") + '</array>' +
    '<key>RunAtLoad</key><false/>' +
    '<key>StandardOutPath</key><string>' + escapeXml(join(logs,"summary.log")) + '</string>' +
    '<key>StandardErrorPath</key><string>' + escapeXml(join(logs,"errors.log")) + '</string>' +
    '</dict></plist>\n';
}
function main() {
  if (process.platform !== "darwin") throw Error("This installer runs on macOS only.");
  const mode = process.argv[2];
  if (!["install", "uninstall", "status"].includes(mode)) throw Error("Use install, status, or uninstall.");
  const agents = join(homedir(), "Library", "LaunchAgents");
  const target = join(agents, label + ".plist");
  const logs = join(homedir(), "Library", "Logs", "ReelMisfits");
  const domain = "gui/" + userInfo().uid;
  const launchctl = (...args) => spawnSync("/bin/launchctl", args, { stdio: "ignore" }).status === 0;
  if (mode === "status") {
    console.log(launchctl("print", domain + "/" + label) ? "Local schedule installed." : "Local schedule not installed.");
    return;
  }
  if (mode === "uninstall") {
    if (launchctl("print", domain + "/" + label) && !launchctl("bootout", domain + "/" + label)) throw Error("Could not stop the local scheduler.");
    if (existsSync(target)) unlinkSync(target);
    console.log("Local review schedule removed. Existing database records unchanged.");
    return;
  }
  if (!existsSync(join(root, ".env.local"))) throw Error("Project .env.local is missing.");
  const preflight = spawnSync(process.execPath, ["--env-file=" + join(root, ".env.local"),
    join(root, "scripts","local-ingestion.mjs"), "--preflight"], { cwd: root, stdio: "inherit" });
  if (preflight.status !== 0) throw Error("Preflight failed. Schedule not activated.");
  mkdirSync(agents, { recursive: true, mode: 0o700 });
  mkdirSync(logs, { recursive: true, mode: 0o700 });
  if (launchctl("print", domain + "/" + label)) {
    if (!launchctl("bootout", domain + "/" + label)) throw Error("Could not replace the existing local schedule.");
  }
  writeFileSync(target, launchAgentPlist({project:root,node:process.execPath,logs}), { mode: 0o600 });
  if (!launchctl("bootstrap", domain, target)) {
    unlinkSync(target);
    throw Error("macOS did not install the schedule. No new schedule left behind.");
  }
  console.log("Installed. Runs at 00:17, 06:17, 12:17 and 18:17 local time when your Mac is available.");
  console.log("No immediate import started. Summary logs: " + logs);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
