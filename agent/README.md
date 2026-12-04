# Upload agent (Windows PC)

Uploads cleaned folders from `D:\!OPS\Clean\<name>` to the right Drive category folder, then moves them to `D:\!OPS\Uploaded`.

## Setup

1. Install Node.js 18+ and rclone: `winget install Rclone.Rclone`
2. `rclone config` → new remote named **gdrive**, type Google Drive, sign in with the memoja Drive account (full access).
3. Copy this `agent` folder somewhere on the PC (e.g. `D:\!OPS\agent`).
4. Copy `agent.example.json` to `agent.json`, paste the key from Ops → Settings → Agent.
5. Run `start-agent.bat` once to check it connects (dashboard shows "agent online").
6. Auto-start: `Win+R` → `shell:startup` → put a shortcut to `start-agent-hidden.vbs` there.

## How the VA uses it

1. When a product is cleaned, create a folder in `D:\!OPS\Clean` named **exactly like the product** in the dashboard (capitals and punctuation don't matter).
2. Put the course files in it, plus two images (at the top or one folder down):
   - a file with **proof** in its name → proof image
   - a file named like the product, or **thumb** / **thumbnail** → thumbnail
3. **Only when everything is fully copied**, set the product's status to **Ready to upload** in the dashboard. The upload starts within a minute (progress shows in the dashboard). Nothing uploads before that.
4. After the upload is checked, the folder moves to `D:\!OPS\Uploaded`. If the folder is open in File Explorer, the move waits until it's closed.

If the folder name doesn't match the product, the upload stops with "Folder not found on the PC": rename the folder and click retry.
Logs: `agent.log` next to the script.
