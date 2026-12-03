# Upload agent (Windows PC)

Uploads cleaned folders from `D:\Ops\Cleaning\<name>` to the right Drive category folder, then moves them to `D:\Ops\Uploaded`.

## Setup

1. Install Node.js 18+ and rclone: `winget install Rclone.Rclone`
2. `rclone config` → new remote named **gdrive**, type Google Drive, sign in with the memoja Drive account (full access).
3. Copy this `agent` folder somewhere on the PC (e.g. `D:\Ops\agent`).
4. Copy `agent.example.json` to `agent.json`, paste the key from Ops → Settings → Agent.
5. Run `start-agent.bat` once to check it connects (dashboard shows "agent online").
6. Auto-start: `Win+R` → `shell:startup` → put a shortcut to `start-agent-hidden.vbs` there.

## How the VA uses it

- The agent creates `D:\Ops\Cleaning\<product name>` when a product is requested.
- Put the course files there. Top-level images: a file named with **proof** = proof image; a file named **thumb**/**thumbnail** or the product name = thumbnail. They go to the app, not Drive.
- Set status to **Cleaned** in the app → the agent uploads it (progress shows in the dashboard).
- Logs: `agent.log` next to the script.
