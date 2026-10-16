# Dataset Explorer

A local React app for exploring a CSV dataset using Azure OpenAI. Supports variable exploration, natural language Q&A, code generation (Python/R), and paper-grounded research idea generation.

---

## Setup

### Prerequisites
- Node.js 18+
- An Azure OpenAI resource with a deployed model (GPT-4o recommended)

### Install and run

```bash
cd dataset-explorer
npm install
npm run dev
```

Open the localhost address in your browser and start browsing!

### One-command startup

From the project root, run:

```bash
./setup_and_open.sh
```

This script installs dependencies, starts the app, and opens the explorer in your browser automatically.

If needed (first time only), make it executable:

```bash
chmod +x setup_and_open.sh
```

---

## Using the app

### 1. Configure Azure OpenAI
Click **"configure azure"** in the bottom-left sidebar. You'll need:

| Field | Where to find it |
|---|---|
| Endpoint URL | Azure Portal → Your OpenAI resource → Keys and Endpoint |
| API key | Same page, Key 1 or Key 2 |
| Deployment name | Azure AI Studio → Deployments |
| API version | Leave as default unless your deployment requires otherwise |

Click **"test connection"** to verify, then **"save settings"**.

### 2. Load your data
In the sidebar:
- **Dataset CSV** — your raw data file
- **Data dictionary CSV** — must have at least two columns: one for variable name, one for description. Column headers can be anything containing "name"/"variable" and "desc"/"label" respectively. Example:
  ```
  variable_name,description
  age,Age of respondent in years
  income_cat,Household income bracket (7 levels)
  ```

### Quick demo files (included)
If you want to try the app immediately, load these two synthetic example files from the repo:
- `examples/synthetic_icu_demo_dataset.csv`
- `examples/synthetic_icu_demo_data_dictionary.csv`

These are fully synthetic ICU-style records for demonstration only (not real patient data).

Column types (numeric / categorical / text) are inferred automatically from the data.

### 3. Load example papers (optional)
Click **"+ add paper (PDF)"** in the sidebar. Up to ~8,000 characters per PDF are extracted and sent as context. Add as many papers as relevant.

### 4. Use the modes
- **Variable explorer** — browse all variables, click any to get an AI-generated insight
- **Individual patient** — pick a patient ID and view a timeline of ICU days and BAL days; hover `BAL_done` to inspect BAL result details
- **Ask a question** — chat interface grounded in your dataset
- **Generate code** — get Python or R code using your actual column names
- **Research ideas** — generates 6 research questions drawing on your dataset and papers

---

## Security notes

- Your API key is stored only in browser memory (not localStorage, not disk). It is cleared when you close the tab.
- All Azure API calls are proxied through the local Express server at port 3001 — the key never leaves your machine.
- Your CSV data is never uploaded anywhere; it is processed entirely in-browser and in the local server.
- PDF text is extracted server-side (locally) via `pdf-parse`.

---

## File structure

```
dataset-explorer/
├── server/
│   └── index.js          # Express proxy + PDF parser
├── src/
│   ├── components/
│   │   └── SettingsPanel.jsx
│   ├── modes/
│   │   ├── VariableExplorer.jsx
│   │   ├── AskQuestion.jsx
│   │   ├── GenerateCode.jsx
│   │   └── ResearchIdeas.jsx
│   ├── utils/
│   │   ├── azureApi.js
│   │   └── parseFiles.js
│   ├── App.jsx
│   ├── main.jsx
│   └── index.css
├── index.html
├── vite.config.js
└── package.json
```
