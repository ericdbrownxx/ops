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

1. When a product is cleaned, create a folder in `D:\Ops\Cleaning` named **exactly like the product** in the dashboard (capitals and punctuation don't matter).
2. Put the course files in it, plus two images (at the top or one folder down):
   - a file with **proof** in its name → proof image
   - a file named like the product, or **thumb** / **thumbnail** → thumbnail
3. That's it. Once both images are there and the folder hasn't changed for 5 minutes, the upload starts by itself (progress shows in the dashboard). To start right away, set the status to **Cleaned**.
4. After the upload is checked, the folder moves to `D:\Ops\Uploaded`. If the folder is open in File Explorer, the move waits until it's closed.

A ready folder whose name matches no product is noted in `agent.log`: rename the folder to the product name.
Logs: `agent.log` next to the script. Change the 5-minute wait with `"readyMinutes"` in `agent.json`.
