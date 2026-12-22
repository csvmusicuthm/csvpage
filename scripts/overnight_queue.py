import csv
import datetime
import json
import pathlib
import time
import requests

# === CONFIG ===
MODEL = "qwen3:4b-instruct"
OLLAMA_URL = "http://localhost:11434/api/chat"

PROJECT_ROOT = pathlib.Path(r"D:\Projects\CSV Page")
SCAN_DIRS = [
    PROJECT_ROOT / "web",
    PROJECT_ROOT / "apps-script",
    PROJECT_ROOT / "gas",
    PROJECT_ROOT / "scripts",
]
OUT_DIR = PROJECT_ROOT / "overnight-out"
OUT_DIR.mkdir(exist_ok=True)

PROGRESS_FILE = OUT_DIR / "progress.json"
CLUB_NOTES_FILE = OUT_DIR / "club_notes.txt"
METRICS_CSV = OUT_DIR / "metrics.csv"
METRICS_SUMMARY_MD = OUT_DIR / "metrics_summary.md"

ALLOWED_EXTS = {".html", ".js", ".css", ".gs", ".json"}
SKIP_DIRS = {"node_modules", ".git", "dist", "out", "promo-video", "overnight-out"}

# Tip: Drop to CHUNK_SIZE = 4000 and NUM_CTX = 4096 if you want 100% GPU speed
CHUNK_SIZE = 6500
NUM_CTX = 8192

METRICS_HEADERS = [
    "timestamp",
    "stage",
    "item",
    "prompt_tokens",
    "cached_tokens",
    "output_tokens",
    "total_tokens",
    "prompt_tok_s",
    "gen_tok_s",
    "load_sec",
    "total_sec",
    "status",
]


# === HELPERS ===
def log(msg: str) -> None:
    now = datetime.datetime.now().strftime("%H:%M:%S")
    print(f"[{now}] {msg}", flush=True)


def load_progress() -> set[str]:
    if PROGRESS_FILE.exists():
        return set(json.loads(PROGRESS_FILE.read_text(encoding="utf-8")))
    return set()


def save_progress(done: set[str], key: str) -> None:
    done.add(key)
    PROGRESS_FILE.write_text(json.dumps(sorted(done), indent=2), encoding="utf-8")


def append_md(path: pathlib.Path, text: str) -> None:
    with path.open("a", encoding="utf-8") as f:
        f.write(text)


def record_metric(row: dict) -> None:
    write_header = not METRICS_CSV.exists()
    with METRICS_CSV.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=METRICS_HEADERS)
        if write_header:
            writer.writeheader()
        writer.writerow(row)


def write_metrics_summary() -> None:
    if not METRICS_CSV.exists():
        return

    rows = list(csv.DictReader(METRICS_CSV.open("r", encoding="utf-8")))
    ok_rows = [r for r in rows if r["status"] == "ok"]
    err_rows = [r for r in rows if r["status"] != "ok"]

    tot_in = sum(int(r["prompt_tokens"]) for r in ok_rows)
    tot_cached = sum(int(r["cached_tokens"]) for r in ok_rows)
    tot_out = sum(int(r["output_tokens"]) for r in ok_rows)
    tot_sec = sum(float(r["total_sec"]) for r in ok_rows)
    avg_gen = (
        sum(float(r["gen_tok_s"]) for r in ok_rows) / len(ok_rows) if ok_rows else 0.0
    )

    by_stage: dict[str, dict[str, float]] = {}
    for r in ok_rows:
        st = by_stage.setdefault(
            r["stage"], {"calls": 0, "in": 0, "out": 0, "sec": 0.0}
        )
        st["calls"] += 1
        st["in"] += int(r["prompt_tokens"])
        st["out"] += int(r["output_tokens"])
        st["sec"] += float(r["total_sec"])

    lines = [
        f"# Overnight Run Metrics ({MODEL})",
        "",
        f"- **Completed calls:** {len(ok_rows)} (Errors: {len(err_rows)})",
        f"- **Total input tokens:** {tot_in:,} (Cached: {tot_cached:,})",
        f"- **Total output tokens:** {tot_out:,}",
        f"- **Combined tokens:** {tot_in + tot_out:,}",
        f"- **Average generation speed:** {avg_gen:.2f} tok/s",
        f"- **Total inference time:** {tot_sec / 60:.1f} min ({tot_sec:.1f}s)",
        "",
        "## Breakdown by Stage",
        "",
        "| Stage | Calls | Input Tokens | Output Tokens | Time (min) |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for stage, s in by_stage.items():
        lines.append(
            f"| `{stage}` | {int(s['calls'])} | {int(s['in']):,} | {int(s['out']):,} | {s['sec']/60:.1f} |"
        )

    METRICS_SUMMARY_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
    log(
        f"Metrics saved -> {METRICS_SUMMARY_MD.name} | "
        f"Total: {tot_in:,} in / {tot_out:,} out ({avg_gen:.1f} tok/s avg)"
    )


def ask_qwen(
    stage: str,
    item: str,
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.15,
) -> str:
    payload = {
        "model": MODEL,
        "stream": False,
        "keep_alive": "15m",
        "options": {"temperature": temperature, "num_ctx": NUM_CTX},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    for attempt in range(2):
        try:
            r = requests.post(OLLAMA_URL, json=payload, timeout=240)
            r.raise_for_status()
            data = r.json()

            p_tok = int(data.get("prompt_eval_count", 0))
            c_tok = int(data.get("prompt_eval_cached_count", 0))
            o_tok = int(data.get("eval_count", 0))
            p_ns = int(data.get("prompt_eval_duration", 0))
            e_ns = int(data.get("eval_duration", 0))
            l_ns = int(data.get("load_duration", 0))
            t_ns = int(data.get("total_duration", 0))

            p_tps = (p_tok / (p_ns / 1e9)) if p_ns > 0 else 0.0
            g_tps = (o_tok / (e_ns / 1e9)) if e_ns > 0 else 0.0
            l_sec = l_ns / 1e9
            t_sec = t_ns / 1e9

            record_metric(
                {
                    "timestamp": datetime.datetime.now().isoformat(timespec="seconds"),
                    "stage": stage,
                    "item": item,
                    "prompt_tokens": p_tok,
                    "cached_tokens": c_tok,
                    "output_tokens": o_tok,
                    "total_tokens": p_tok + o_tok,
                    "prompt_tok_s": f"{p_tps:.2f}",
                    "gen_tok_s": f"{g_tps:.2f}",
                    "load_sec": f"{l_sec:.2f}",
                    "total_sec": f"{t_sec:.2f}",
                    "status": "ok",
                }
            )
            log(
                f"    [{stage}] {item} -> {p_tok} in / {o_tok} out | "
                f"{g_tps:.1f} tok/s | {t_sec:.1f}s"
            )
            return data["message"]["content"].strip()
        except Exception as e:
            if attempt == 0:
                log(f"  Retry after error on {item}: {e}")
                time.sleep(5)
            else:
                record_metric(
                    {
                        "timestamp": datetime.datetime.now().isoformat(timespec="seconds"),
                        "stage": stage,
                        "item": item,
                        "prompt_tokens": 0,
                        "cached_tokens": 0,
                        "output_tokens": 0,
                        "total_tokens": 0,
                        "prompt_tok_s": "0.00",
                        "gen_tok_s": "0.00",
                        "load_sec": "0.00",
                        "total_sec": "0.00",
                        "status": f"error: {type(e).__name__}",
                    }
                )
                return f"> [ERROR after retry]: {e}"
    return ""


def collect_files() -> list[pathlib.Path]:
    found: list[pathlib.Path] = []
    for base in SCAN_DIRS:
        if not base.exists():
            continue
        for p in sorted(base.rglob("*")):
            if (
                p.is_file()
                and p.suffix.lower() in ALLOWED_EXTS
                and not any(part in SKIP_DIRS for part in p.parts)
            ):
                found.append(p)
    return found


def run_file_pass(
    stage_id: str,
    title: str,
    out_file: pathlib.Path,
    system_prompt: str,
    files: list[pathlib.Path],
    done: set[str],
    exts: set[str] | None = None,
) -> None:
    log(f"=== Starting {title} ===")
    if not out_file.exists():
        out_file.write_text(f"# {title}\n\n", encoding="utf-8")

    for path in files:
        if exts and path.suffix.lower() not in exts:
            continue
        rel = str(path.relative_to(PROJECT_ROOT))
        key = f"{stage_id}:{rel}"
        if key in done:
            continue

        code = path.read_text(encoding="utf-8", errors="ignore")
        chunks = [code[i : i + CHUNK_SIZE] for i in range(0, len(code), CHUNK_SIZE)] or [""]

        parts = [f"\n## `{rel}`\n"]
        for idx, chunk in enumerate(chunks, 1):
            label = f" (part {idx}/{len(chunks)})" if len(chunks) > 1 else ""
            reply = ask_qwen(
                stage_id,
                f"{rel}{label}",
                system_prompt,
                f"File: {rel}{label}\n\n```\n{chunk}\n```",
                temperature=0.15,
            )
            parts.append(f"### Part {idx}\n{reply}\n" if len(chunks) > 1 else f"{reply}\n")

        append_md(out_file, "\n".join(parts) + "\n---\n")
        save_progress(done, key)


# === MAIN QUEUE ===
def main() -> None:
    done = load_progress()
    files = collect_files()
    log(f"Queued {len(files)} source files across existing scan folders.")

    try:
        # 1. Compressed Repo Map
        run_file_pass(
            stage_id="repo_map",
            title="01 — Compressed Repo Map",
            out_file=OUT_DIR / "01_repo_map.md",
            system_prompt=(
                "Summarize this file for another developer so they do not need to open it. "
                "Output ONLY concise bullet points covering:\n"
                "- Purpose (1 sentence)\n"
                "- Exported / main functions, routes, or API endpoints\n"
                "- Key DOM IDs, localStorage keys, or config constants\n"
                "- Dependencies on other files\n"
                "Be terse and factual."
            ),
            files=files,
            done=done,
        )

        # 2. Bilingual Copy, Typo & Hardcoded-String Audit
        run_file_pass(
            stage_id="bilingual_audit",
            title="02 — Bilingual (EN/ZH) Copy & Typo Audit",
            out_file=OUT_DIR / "02_bilingual_audit.md",
            system_prompt=(
                "You are proofreading a bilingual (English + Simplified Chinese) university club merch store. "
                "Inspect ONLY the user-facing text in this file and list:\n"
                "1. **Typos / Clipped Text**: Exact snippet + suggested fix.\n"
                "2. **Hardcoded / Untranslated Strings**: UI text missing an EN or ZH counterpart.\n"
                "3. **Awkward EN <-> ZH Tone Mismatches**: Brief fix.\n"
                "If there are no issues, reply only: `Clean — no issues found.`"
            ),
            files=files,
            done=done,
            exts={".html", ".js", ".gs"},
        )

        # 3. Static Edge-Case & Accessibility Sweep
        run_file_pass(
            stage_id="edge_a11y",
            title="03 — Edge-Case, Validation & Accessibility Sweep",
            out_file=OUT_DIR / "03_edge_cases_and_a11y.md",
            system_prompt=(
                "Review this code for concrete bugs and UX gaps. Output up to 5 high-signal bullets across:\n"
                "- Form validation edge cases (e.g., Malaysian phone numbers, empty cart, double submit)\n"
                "- State / localStorage / async failure handling\n"
                "- Accessibility (missing alt text, labels, contrast, keyboard focus)\n"
                "- Suggested test cases to add\n"
                "Ignore style nitpicks. If nothing concrete stands out, reply: `No major edge cases found.`"
            ),
            files=files,
            done=done,
            exts={".html", ".js", ".gs"},
        )

        # 4. Launch Marketing Pack
        log("=== Starting 04 — Launch Marketing Pack ===")
        mkt_file = OUT_DIR / "04_launch_marketing_pack.md"
        if not mkt_file.exists():
            mkt_file.write_text("# 04 — CSV Store Reel Launch Marketing Pack\n\n", encoding="utf-8")

        mkt_context = (
            "Product: Official merch store website for UTHM CSV Music Club (敦大心语轩音乐坊).\n"
            "URL: csv-store.pages.dev (Link in Bio).\n"
            "Key highlights: Bilingual EN/ZH interface, fast mobile checkout, DuitNow QR payment, "
            "48h stock hold, 6-digit pickup code, UTHM campus pickup only (校内自取).\n"
            "Tone: Clean, modern, Apple-inspired editorial feel—confident, warm, never spammy or cringey."
        )

        mkt_tasks = [
            (
                "mkt:ig_captions",
                "Instagram Reels Captions & Pinned Comments",
                f"{mkt_context}\n\nWrite 8 Instagram Reels caption variations (mix of short minimalist, "
                "bilingual EN+ZH, and warm campus-club tones) plus 3 pinned comment templates "
                "(pointing to Link in Bio and campus pickup). Keep hashtags minimal and relevant.",
            ),
            (
                "mkt:whatsapp",
                "WhatsApp Group Announcement Messages",
                f"{mkt_context}\n\nWrite 4 clean WhatsApp broadcast messages (for UTHM student groups and "
                "club chats): 2 bilingual EN+ZH, 1 Chinese-first, 1 English-first. Use crisp WhatsApp "
                "formatting (*bold*, clean line breaks) and make campus pickup crystal clear.",
            ),
            (
                "mkt:ig_stories",
                "3-Slide Instagram Story Teaser Sequence",
                f"{mkt_context}\n\nDraft a 3-slide Instagram Story sequence to promote the Reel and store launch "
                "(Slide 1: Teaser hook, Slide 2: Store highlights, Slide 3: Direct Link Sticker CTA). "
                "Provide exact bilingual on-screen text and visual notes for each slide.",
            ),
        ]

        for key, heading, prompt in mkt_tasks:
            if key in done:
                continue
            reply = ask_qwen(
                "marketing",
                heading,
                "You are a sharp bilingual (EN/ZH) brand copywriter for a university music club.",
                prompt,
                temperature=0.65,
            )
            append_md(mkt_file, f"\n## {heading}\n\n{reply}\n\n---\n")
            save_progress(done, key)

        # 5. Standalone Club Site js/data.js Draft
        log("=== Starting 05 — Standalone Club Site js/data.js Draft ===")
        data_key = "club_site:data_js"
        if data_key not in done:
            notes = (
                CLUB_NOTES_FILE.read_text(encoding="utf-8", errors="ignore")[:5000]
                if CLUB_NOTES_FILE.exists()
                else (
                    "No custom notes provided. Use clean [TODO] placeholders for specific dates, "
                    "member names, and past event titles."
                )
            )
            data_prompt = (
                "Draft a clean, valid JavaScript file (`export const SITE_DATA = { ... };`) for the "
                "standalone UTHM CSV Music Club (敦大心语轩音乐坊) website.\n"
                "Requirements:\n"
                "- Bilingual structure (`en` and `zh` keys) for all user-facing strings.\n"
                "- Support 5 routes: Home (`/`), About (`/about`), Events (`/events`), "
                "Merch/Store (`/store` linking to https://csv-store.pages.dev), and "
                "Intake-controlled Join (`/join` with an `intakeOpen: false` boolean toggle, "
                "open/closed messages, and FAQ array).\n"
                "- Editorial, sleek, minimal tone.\n"
                f"- Incorporate these club notes:\n{notes}\n\n"
                "Output ONLY valid JavaScript code (no markdown fences)."
            )
            reply = ask_qwen(
                "club_site",
                "05_club_site_data_draft.js",
                "You are a senior frontend engineer writing clean bilingual static site data.",
                data_prompt,
                temperature=0.25,
            )
            cleaned = (
                reply.removeprefix("```javascript")
                .removeprefix("```js")
                .removeprefix("```")
                .removesuffix("```")
                .strip()
            )
            (OUT_DIR / "05_club_site_data_draft.js").write_text(
                cleaned + "\n", encoding="utf-8"
            )
            save_progress(done, data_key)

        log("=== ALL OVERNIGHT TASKS COMPLETE ===")
    finally:
        # Always write the summary even if you hit Ctrl+C midway
        write_metrics_summary()


if __name__ == "__main__":
    main()