# Ops — full setup guide

How to set up the Ops dashboard (ops.mambadgp.com) from scratch: the server, the web app, the n8n bridge, the PC upload agent, the backup queue and the daily workflow. Follow the sections in order on a fresh install.

> No keys or passwords are stored in this repo. Wherever this guide says "key", it is created in the app or in n8n and pasted by hand.

---

## 1. How it fits together

```
 VA / admin (browser)          PC (Windows)                     VPS
 ───────────────────           ────────────────                 ─────────────────────────────
 ops.mambadgp.com  ◄──────►    agent.mjs  ── rclone ──► Google Drive
        │                      (D:\!OPS)                         ▲
        │  /webhook/ops-bridge                                   │
        └──────────────► n8n "Ops bridge" ──── WordPress REST ──► memoja.com / academy.plotos.io
                              │   ▲
                              │   └─ POST /api/bridge/publish (publish result)
                              └──► /rclone-config/backup-queue.txt (backup queue)
```

- **Web app**: Next.js 15 (standalone build) with the built-in SQLite (`node:sqlite`) in Docker on port 3200. Data lives in the `ops-data` volume.
- **n8n "Ops bridge"** (workflow `7YTLubif6tm35jjb`, path `/webhook/ops-bridge`): ping, notify (Telegram), describe (AI description), publish, scan (Drive), mirror and import.
- **PC agent** (`agent/agent.mjs`): watches `D:\!OPS\Clean`. It uploads a product folder to Drive with rclone when that product's status is **Ready to upload**, sends the proof and thumbnail images to the app, and then moves the folder to `D:\!OPS\Uploaded`.

## 2. Requirements

| Where | What |
|---|---|
| VPS | Docker and Portainer, aaPanel (nginx) for the domain and SSL, n8n |
| PC | Windows, Node.js 22.13 or newer, rclone with a Google Drive remote |
| Accounts | Google Drive (the products folder), WordPress application passwords for both stores, a Telegram bot |

## 3. Deploy the web app (Portainer)

1. **Stacks → Add stack → Repository**:
   - Repository: `https://github.com/ericdbrownxx/ops` (private: add GitHub credentials or a token)
   - Reference: `refs/heads/main`
   - Compose path: `docker-compose.yml`
2. **Environment variables**:
   | Name | Value |
   |---|---|
   | `SESSION_SECRET` | a long random string (required). Generate one with `openssl rand -hex 32`. If you change it, everyone is logged out. |
   | `APP_URL` | `https://ops.mambadgp.com` |
   | `TZ` | optional, e.g. `Africa/Casablanca` |
3. Deploy. The container listens on `127.0.0.1:3200` only.
4. **To update later**: push to `main`, then in Portainer open the stack and click **Pull and redeploy**. The database migrates itself on start.

### Data and backups
- The `ops-data` volume holds `ops.db` (SQLite) plus the uploaded images and attachments.
- To back it up: `docker run --rm -v ops-data:/d -v $PWD:/b alpine tar czf /b/ops-data.tgz -C /d .`

## 4. Domain and proxy (aaPanel)

1. Add the site `ops.mambadgp.com` and set up the reverse proxy to `http://127.0.0.1:3200`.
2. Enable SSL (Let's Encrypt) and force HTTPS.
3. In the site's nginx config, raise the upload limit and the timeouts, which videos in notes and chat need:
   ```nginx
   client_max_body_size 300m;
   proxy_read_timeout 120s;
   proxy_send_timeout 120s;
   ```
4. Reload nginx.

## 5. First run in the app

1. Open `https://ops.mambadgp.com/setup` and create the **admin** account. This page only works while there are no users.
2. **Settings → Bridge**:
   - Bridge URL: `https://<n8n host>/webhook/ops-bridge`
   - Copy the **bridge key** and paste it into the n8n credential **"Ops bridge key"** (Header Auth, header name `X-Ops-Key`).
   - Click **Test** and check that it shows OK.
3. **Settings → Users**: add the VA (username of 3–40 characters) and set the Telegram chat ID for each user. Click **Test notification**.
4. **Settings → Data**: **Import from sheets** (only for a first migration), then **Scan Drive** to link existing Drive folders.
5. **Settings → Agent**: create an **agent key**. It is shown once, so copy it into `agent.json` (section 7). Set the root to `D:\!OPS`.

## 6. n8n bridge

The workflow **"Ops bridge (ops.mambadgp.com)"** must be **active**. The old WF1–WF3 workflows stay untouched.

### Credentials used
| Credential | Type | Used for |
|---|---|---|
| Ops bridge key | Header Auth (`X-Ops-Key`) | Checking calls from the app, and sending the publish result back |
| Ops memoja sync key | Header Auth | The memoja EDD sync endpoint |
| Memoja.com | WordPress API (application password) | Creating the product and uploading media on memoja.com |
| Plotos Academy | WordPress API | The same on academy.plotos.io |
| Google Drive | OAuth2 | Scanning folders and sharing the Drive folder |
| Telegram | Bot token | Notifications |

### Publish flow (asynchronous)
1. The app POSTs `action: publish`, and n8n answers `{accepted}` right away. This avoids the proxy's 60-second limit.
2. n8n shares the Drive folder. Then, for each site:
   1. It uploads the thumbnail and the main proof.
   2. It uploads the **extra proofs**: "Split extra proofs" → "Has extra proof?" → Get / Upload / Name → "Extra proofs html".
   3. It creates the product.
   4. The EDD Product Sync plugin puts the main proof at the top of the description, with the extra proofs under it.
3. "Send publish result" POSTs the result to `https://ops.mambadgp.com/api/bridge/publish`.
4. "Add to backup queue" appends a line to `/rclone-config/backup-queue.txt`.

If a publish takes longer than 20 minutes, the app flags it. **Publish result** can also match a product by name, so a lost result can be resent.

## 7. PC upload agent

### Folders
```
D:\!OPS\
  agent\        agent.mjs, agent.json, start-agent-hidden.vbs, agent.log
  Clean\        the VA puts each finished product folder here (folder name ≈ product name)
  Uploaded\     the agent moves folders here after a successful upload
```

### Install
1. Install Node.js 22.13 or newer and rclone. Run `rclone config` and create a remote named **`gdrive`** (Google Drive).
2. Copy `agent/agent.mjs`, `agent/agent.example.json` and `agent/start-agent-hidden.vbs` from this repo to `D:\!OPS\agent\`.
3. Rename `agent.example.json` to `agent.json` and fill it in:
   ```json
   {
     "app": "https://ops.mambadgp.com",
     "key": "<agent key from Settings → Agent>",
     "root": "D:\\!OPS",
     "remote": "gdrive",
     "rclone": "C:\\full\\path\\to\\rclone.exe",
     "transfers": 4,
     "pollSeconds": 20
   }
   ```
   Use the **full path to rclone.exe**, because the startup shortcut does not get your PATH.
4. Test it in a window: `cd D:\!OPS\agent` then `node agent.mjs`. Settings → Agent should show "online".

### Start automatically with Windows
1. Right-click `D:\!OPS\agent\start-agent-hidden.vbs` → **Create shortcut**.
2. Press Win+R, type `shell:startup`, and move the shortcut into that folder.
3. Check the shortcut: **Target** `D:\!OPS\agent\start-agent-hidden.vbs`, **Start in** `D:\!OPS\agent`.
4. Double-click it once to start the agent now. It runs hidden and writes to `agent.log`.

To restart it: end the `node agent.mjs` process in Task Manager, then double-click the shortcut.

### What the agent picks up
- Products with status **Ready to upload** whose folder is in `Clean` (the folder name is matched loosely).
- Images found in the folder, including subfolders:
  - Every image whose name contains **proof** → proof images. The first is the main proof and the others are extras.
  - The image whose name contains **thumb** → the thumbnail (one only).
- Upload progress, speed and ETA appear live in the app.
- If a folder can't be moved because it is open somewhere, the move is retried later (`pending-moves.json`).

### Update the agent
Copy the new `agent.mjs` over the old one and restart it (see above). The version is shown in Settings → Agent.

## 8. Backup queue (VPS)

- n8n appends one line per published product to `/rclone-config/backup-queue.txt`, in the form `Type|category-slug|Product name`.
- `backup-queue.sh` runs on the VPS (cron). It backs up each line with rclone and removes the lines that finished without errors, so only pending products stay in the file.
- A product published before the queue step existed can be added by hand with a line in the same form.

## 9. Statuses

| Key in DB | Label | Who / what moves it |
|---|---|---|
| requested | Pending | New entry from Product Entry |
| cleaning | Cleaning | VA |
| cleaned | Ready to upload | VA. The agent starts uploading. |
| uploading | Uploading | Agent |
| blocked | Flagged | Automatic for missing items (clears by itself), or by hand with a reason (needs **Resolve**) |
| review | Ready to publish | Automatic when all checks pass |
| publishing | Publishing | Publish queue, one product at a time |
| published | Published | n8n result |
| cancelled | Cancelled | Anyone, with a reason |

Products can be moved in bulk from the list, and **Publish all** queues everything that is Ready to publish.

## 10. Other features

- **Priority** 🔥: tick it on Product Entry, or set it as the admin.
- **VA notes with attachments** (pictures and videos up to 300 MB). The admin sees unread notes on the dashboard.
- **Team chat** (`/chat`): checks for new messages every 4 seconds, with an unread badge, file attachments, and editing or deleting your own messages (the admin can delete any message). If the other person has been away for more than 2 minutes, they get a Telegram message.

## 11. Troubleshooting

| Symptom | Check |
|---|---|
| Bridge test fails | The n8n workflow is active, the bridge URL is right, and the "Ops bridge key" credential matches Settings → Bridge |
| 504 on publish | It should not happen anymore (publishing is async). Check that "Respond Publish accepted" comes before "Share Drive folder". |
| Product stuck on Publishing | Open the n8n execution. Resend the result to `/api/bridge/publish` (matched by name), or use **Mark published**. |
| Agent offline | Look at `D:\!OPS\agent\agent.log`. Check the key and that the rclone path in `agent.json` exists. |
| Images not picked up | The file names must contain `proof` or `thumb`, and the product must be on Ready to upload |
| Upload of large files fails in the app | `client_max_body_size` in aaPanel |
| Nothing new in backup-queue.txt | The "Add to backup queue" node in the n8n execution, and that `/rclone-config` is mounted in the n8n container |

## 12. Local development

```bash
npm install
npm run dev        # http://localhost:3200 (Node 22.13+)
npm run build      # production build (.next/standalone)
```
The local data goes in `./data` (git-ignored). Set `SESSION_SECRET` in `.env.local`.
