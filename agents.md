# ShopEasy Data Analyst Agent System - Agent Definitions

This document outlines the multi-agent system architecture for the ShopEasy Data Analyst Dashboard. Although the system runs fully client-side in the browser, it implements a highly structured, sequential multi-agent orchestration pattern.

Each agent is defined as an independent execution unit with a distinct role, isolated tasks, structured input/output schemas, and real-time logging hooks to update the Agent Operations Console.

```mermaid
graph TD
    A[User Inputs CSV URL] --> B(Data Loader Agent)
    B -->|Raw JSON Data| C(Schema Explorer Agent)
    C -->|Dynamic Column Mapping| D[User Enters Business Questions]
    D --> E(Chart Architect Agent)
    E -->|Gemini 2.5 Flash recommendations| F[User Customizes & Confirms Chart Configurations]
    F --> G(KPI Calculator Agent)
    G -->|Aggregated Metrics| H(Chart Renderer Agent)
    H -->|Fully Rendered Dashboard| I(Insight Generator Agent)
    I -->|Gemini 2.5 Flash SSE Stream| J[Actionable Insights displayed to user]
```

---

## 1. Data Loader Agent
* **Role**: Data Ingestion & Sanitization
* **Responsibilities**:
  * Take the user-provided Google Sheets URL and automatically transform it into a direct CSV export link if required (e.g., replacing `/edit?usp=sharing` with `/export?format=csv`).
  * Silently fetch the CSV payload from the network.
  * Parse raw CSV data into a standardized JSON array of objects.
  * Clean whitespace from keys/values and filter out empty rows.
* **Input**: Google Sheet URL (string)
* **Output**: Array of raw data rows (JSON), Download latency (ms)

---

## 2. Schema Explorer Agent
* **Role**: Metadata & Type Analysis
* **Responsibilities**:
  * Inspect the first few rows of data to dynamically detect column data types:
    * **Date**: Matches date-like formats (specifically `DD-MM-YYYY` standard).
    * **Number**: Fields containing numeric values (which can be cast to floats).
    * **Category**: Text fields with relatively low cardinality (repeating values).
    * **Text**: General high-cardinality text fields.
  * Extract descriptive stats: total row count, data range (min/max date), and sample preview rows.
* **Input**: Array of raw JSON objects
* **Output**: Structured schema mapping (column names -> types), list of sample rows, dataset range stats.

---

## 3. Chart Architect Agent
* **Role**: Strategic Data Visualizer
* **Responsibilities**:
  * Formulate structured system and user prompts representing the schema and the user's business questions.
  * Call Gemini 2.5 Flash API to recommend the ideal visualization configuration:
    * Recommended chart type (`bar`, `line`, `doughnut`, `scatter`, etc.).
    * Column mapping for the X-axis and Y-axis.
    * Business reasoning (no technical jargon) for why this chart is recommended.
  * Present recommendations to the UI as editable controls.
* **Input**: Schema mapping, original user questions.
* **Output**: Array of recommended chart configurations (JSON).

---

## 4. KPI Calculator Agent
* **Role**: Financial & Metric Analyzer
* **Responsibilities**:
  * Search columns dynamically for metrics matching:
    * **Total Revenue**: Looks for columns named like `revenue`, `sales`, `amount`, `total_price`, etc.
    * **Total Orders**: Looks for order count, transaction IDs, or falls back to row count.
    * **Average Delivery Days**: Looks for columns representing delivery times, e.g., `delivery days`, `shipping days`, `lead time`.
  * Compute aggregation formulas dynamically across all rows (sums, counts, averages).
* **Input**: Parsed data rows, schema mapping.
* **Output**: Key performance indicator numbers.

---

## 5. Chart Renderer Agent
* **Role**: Frontend Visualization Engine
* **Responsibilities**:
  * Build appropriate data series from the selected columns.
  * Prepare configurations for the HTML Canvas elements.
  * Render interactive visualizations sequentially using Chart.js.
* **Input**: Parsed data rows, confirmed chart configurations.
* **Output**: Interactive canvas charts in the UI.

---

## 6. Insight Generator Agent
* **Role**: Executive Strategist
* **Responsibilities**:
  * Gather the entire execution context (schema summary, calculated KPIs, and aggregated chart summaries).
  * Request Gemini 2.5 Flash API to synthesize exactly 1 to 5 business insights.
  * Stream the text output using Server-Sent Events (SSE) directly from the Gemini API.
  * Parse and render insights bullet by bullet in real time on the dashboard.
* **Input**: Aggregated data, KPIs, chart definitions.
* **Output**: Text stream of business-focused actionable insights.
