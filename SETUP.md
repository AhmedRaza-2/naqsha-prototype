# Moving to a new computer

Two places hold the project:

| Where | What |
|---|---|
| `AhmedRaza-2/naqsha-prototype` (this repo, public) | all code, training scripts, shipped weights, browser models, real plan images used by the project, docs |
| `AhmedRaza-2/naqsha-backup` (**private**), release `backup` | everything git does not hold: `data/`, `runs/`, `kaggle_upload/`, `.claude/`, the Project Description documents |

## Steps

1. Install Git, [GitHub CLI](https://cli.github.com), Python 3.13, Node.js 22 and Chrome.
2. Get the code and the backup (needs about 12 GB free while unpacking):
   ```bash
   gh auth login
   git clone https://github.com/AhmedRaza-2/naqsha-prototype.git
   cd naqsha-prototype
   gh release download backup --repo AhmedRaza-2/naqsha-backup --dir backup
   python tools/restore_backup.py backup
   ```
3. Python packages:
   ```bash
   pip install torch numpy scipy shapely pillow matplotlib onnx onnxruntime requests playwright kaggle rapidocr_onnxruntime python-docx
   ```
4. Run the app: `python -m http.server 8000`, then open http://localhost:8000
5. Check it works: `python tools/e2e_rules.py` (should end with `0 layouts with problems`).

## Logins to redo (never stored in either repo)

| For | Command | Old computer location, if you prefer to copy |
|---|---|---|
| Kaggle (GPU training) | `kaggle auth login` | `C:\Users\<you>\.kaggle\` |
| Vercel (deploy) | `npx vercel login`, then `npx vercel link` (project `naqsha-ai`) | `.vercel\` in the project |
| `landing/.env.local` | `cd landing && npx vercel env pull` | holds a private Vercel token |

Optional, only for Claude Code to remember this project: copy
`C:\Users\<you>\.claude\projects\d--Coding-Projects-naqsha\memory\` to the matching folder on the new computer.

## What each folder is for

| Folder | Purpose |
|---|---|
| `index.html`, `styles.css`, `js/` | the web app (planner, editor, 3D walkthrough, voice) |
| `landing/` | the landing page and the deploy script (`npm run ship`) |
| `models/` | model files the website loads (ONNX) |
| `weights/` | PyTorch weights of the trained models |
| `ml/` | model code, training, RL, evaluation, export, Kaggle run scripts |
| `tools/` | synthetic data generators, rule checker, data builders, browser tests |
| `real/`, `real_plans/` | real-plan transcription, dataset converters, collected plans |
| `docs/VIVA_GUIDE.md`, `MODELS.md` | viva preparation; model history and numbers |
| `data/` (backup) | datasets: `raw` crawled images, `clean`, `pk13`/`pk17`/`pk18` synthetic, `world11` ResPlan, `world_cc11` CubiCasa, `real*`, `distill18.jsonl`, `resplan`, `cubicasa_svg`, `planreader` |
| `runs/` (backup) | training outputs, logs, checkpoints, downloaded Kaggle results |
| `kaggle_upload/` (backup) | the zips and scripts that were uploaded to Kaggle |

## Training again

On Kaggle (2 x T4): zip `ml`, `tools`, the needed `data/` folders and the starting weights into a private dataset, then push a
script kernel that runs `ml/run_v18.sh` (layout model) or `ml/run_planreader.sh` (CNN). Details: `ml/KAGGLE.md`, `MODELS.md`.

The crawled images belong to their source websites and the public datasets keep their own licences
(CubiCasa5k: CC BY-NC 4.0, non-commercial). Keep the backup repository private.
