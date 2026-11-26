# GOOtester V13 — Browser Burn-In Soak Report (`V13-215`, `V13-216`)

> [!IMPORTANT]
> **100% HONESTY NOTICE (`qa/PROTOCOL.md`):**
> This report documents a **real multi-minute (`181.04s` monotonic wall-clock) local Chromium burn-in soak** with **zero time compression** and **zero synthetic timers**.
> Full **24-hour (`V13-215`, `86,400s`)** and **72-hour (`V13-216`, `259,200s`)** wall-clock soaks have **NOT** been executed yet and remain strictly marked **`NOT_RUN`** in `docs/v13/handoff/TEST_RESULTS.csv` and `docs/v13/handoff/TRACEABILITY.csv` pending authorized soak environment signoff (`O07`).

---

## 1. Execution Metadata

- **Script:** `scripts/soak_v13_workspace.mjs`
- **Command Executed:** `node scripts/soak_v13_workspace.mjs --duration-sec=180`
- **Pinned Code Commit SHA:** `bde1860a2de35e0a0e7294f41d28a8639e92887f` (`bde1860`)
- **Soak Classification:** `multi_minute_local_burn_in_not_24h_or_72h`
- **Real UTC Start:** `2026-11-26T00:23:32.353Z`
- **Real UTC End:** `2026-11-26T00:26:33.392Z`
- **Monotonic Elapsed Duration:** **`181.04 seconds`** (`37` full interaction cycles)
- **Browser & Hardware:** Chromium `158.0.8127.18` on `darwin arm64` (Apple M1 Pro, 16 GB RAM)
- **Backend Target:** Ephemeral local `scripts/v12b_local_server.mjs` (`http://127.0.0.1:4215`, SQLite `0001..0011`)
- **Raw Machine Telemetry:** `docs/v13/SOAK_METRICS.json`

---

## 2. Burn-In Summary & Bounded Resource Verification

| Metric | Measured Value | Observation |
|---|---|---|
| **V8 JS Heap Used (Start -> End / Max)** | `6.63 MB` -> **`8.50 MB`** (`max = 8.87 MB`, delta **`+1.87 MB`**) | Stabilized cleanly under GC (`8.87 -> 7.90 -> 8.50 MB`), zero monotonic leak trend |
| **Live DOM Elements (Start -> End / Max)** | `331` -> **`286`** (`max = 418`) | Strictly bounded well below `< 1,500` ceiling across 37 cycles |
| **Mounted Message Rows (Max)** | `6` (bounded window max `60`) | Clean teardown on every thread switch |
| **`W05` Incremental Poll Requests** | **`13` requests** (`4.31 polls/min`) | Matches 12–18s jittered incremental polling budget (`COST_MODEL.md`), zero polling storm |
| **Total API Requests / 5xx Errors** | `79` / **`0`** | Zero server errors across 37 thread/inspector/search cycles |
| **Console Errors / Uncaught Page Errors** | **`0`** / **`0`** | Clean browser stability |
| **Inline `style=` Violations / Active Animations** | **`0`** / **`0`** across all 12 CDP snapshots | Strict CSP & settled motion maintained |
| **Offline -> Online Reconnect Recovery (`t = 63.3s`)** | **`PASS`** | Offline banner displayed, financial mutations disabled, clean reconnect catch-up |
| **HTTP `401` Session Expiry Halt (`t = 130.1s`)** | **`PASS`** | Polling halted immediately on `401`, `S28` reauth modal rendered cleanly |

---

## 3. Chronological CDP Telemetry Samples (`docs/v13/SOAK_METRICS.json`)

| Elapsed (s) | UTC Timestamp | Phase | Cycles | JS Heap Used (MB) | JS Heap Total (MB) | CDP Nodes | Event Listeners | DOM Elements | Cumulative `W05` Polls | Inline Styles |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `0.0` | `2026-11-26T00:23:32.358Z` | `baseline` | `0` | `6.63` | `9.91` | `630` | `331` | `331` | `0` | `0` |
| `19.6` | `2026-11-26T00:23:51.919Z` | `soak_sample` | `4` | `8.87` | `11.41` | `1807` | `1781` | `418` | `1` | `0` |
| `39.1` | `2026-11-26T00:24:11.498Z` | `soak_sample` | `8` | `7.90` | `10.59` | `1169` | `813` | `418` | `2` | `0` |
| `58.7` | `2026-11-26T00:24:31.103Z` | `soak_sample` | `12` | `8.35` | `10.34` | `1216` | `932` | `418` | `3` | `0` |
| `76.0` | `2026-11-26T00:24:48.310Z` | `soak_sample` | `15` | `7.98` | `10.84` | `878` | `691` | `327` | `6` | `0` |
| `95.5` | `2026-11-26T00:25:07.856Z` | `soak_sample` | `19` | `8.43` | `11.09` | `890` | `682` | `327` | `7` | `0` |
| `110.5` | `2026-11-26T00:25:22.863Z` | `soak_sample` | `22` | `8.77` | `12.09` | `1307` | `784` | `269` | `8` | `0` |
| `130.1` | `2026-11-26T00:25:42.448Z` | `soak_sample` | `26` | `8.74` | `12.09` | `1209` | `895` | `269` | `10` | `0` |
| `145.5` | `2026-11-26T00:25:57.833Z` | `soak_sample` | `29` | `8.41` | `11.09` | `934` | `606` | `286` | `11` | `0` |
| `165.0` | `2026-11-26T00:26:17.385Z` | `soak_sample` | `33` | `8.32` | `11.09` | `1030` | `900` | `286` | `12` | `0` |
| `181.0` | `2026-11-26T00:26:33.391Z` | `soak_sample` | `37` | `8.49` | `10.34` | `1030` | `778` | `286` | `13` | `0` |
| `181.04` | `2026-11-26T00:26:33.393Z` | `final_settled` | `37` | `8.50` | `10.34` | `1030` | `778` | `286` | `13` | `0` |

---

## 4. Exact Commands for Full 24h (`V13-215`) & 72h (`V13-216`) Production-Gating Soaks

After owner approval `O07` authorizes a dedicated soak runner or staging host, run these exact un-compressed wall-clock commands:

```bash
# V13-215: Full 24-hour real elapsed wall-clock browser soak (86,400 seconds)
node scripts/soak_v13_workspace.mjs --duration-sec=86400

# V13-216: Full 72-hour real elapsed wall-clock browser soak (259,200 seconds)
node scripts/soak_v13_workspace.mjs --duration-sec=259200
```

- **`V13-215` Ledger Status:** **`NOT_RUN`** (real `181.04s` local burn-in passed; full `86,400s` run pending `O07`).
- **`V13-216` Ledger Status:** **`NOT_RUN`** (real `181.04s` local burn-in verified offline/online & 401 reauth; full `259,200s` run pending `O07`).
