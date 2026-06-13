# ShopEasy Data Analyst Agent System - Technical Instructions

This document provides technical instructions for configuring, developing, and executing the ShopEasy Data Analyst Agent system.

---

## 1. Google Gemini API Integration

The dashboard runs entirely client-side. To call the Gemini API securely without exposing a static backend API key, the dashboard features a **Gemini API Key Settings Input** (persisted in `localStorage`).

### API Endpoint
Use the standard Google AI Gemini API:
* **Models**: `gemini-2.5-flash`
* **Base URL**: `https://generativelanguage.googleapis.com/v1beta`
* **Method**: `POST`

### Dynamic Chart recommendation (Step 3)
* **Endpoint**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=API_KEY`
* **Prompt Specification**:
  Submit a system prompt instructing the model to act as a data scientist and output **strict JSON only**.
  * **Input JSON Context**:
    ```json
    {
      "schema": {
        "ColumnA": "number",
        "ColumnB": "date",
        "ColumnC": "category"
      },
      "questions": [
        "What is the total sales trend over time?",
        "Which categories are the most popular?"
      ]
    }
    ```
  * **Expected Output JSON Schema**:
    ```json
    [
      {
        "question": "What is the total sales trend over time?",
        "chartType": "line",
        "xAxis": "ColumnB",
        "yAxis": "ColumnA",
        "reasoning": "A line chart shows how total sales change over date intervals."
      },
      ...
    ]
    ```

### Strategic Insight Streaming (Step 5)
* **Endpoint**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?key=API_KEY`
* **System Instructions**:
  * Generate up to 5 strategic insights.
  * Keep insights sharp, actionable, and jargon-free for business leaders.
  * Every single insight must reference specific data points, percentages, or absolute numbers calculated from the dataset.
  * Format: Markdowns with clean bullet points.
* **Streaming Implementation**:
  Use `fetch` with readable stream readers to read the chunks as they arrive.
  Format of each chunk in SSE response:
  ```json
  {
    "candidates": [
      {
        "content": {
          "parts": [
            { "text": "Home & Kitchen drives 38%..." }
          ]
        }
      }
    ]
  }
  ```
  Concatenate incoming parts and render in real time on the dashboard.

---

## 2. Date Parsing and Formatting
All dates in the system must be parsed using `DD-MM-YYYY` format.
* **Parser Logic**: Splitting strings by `-` or `/` (e.g. `13-06-2026` -> Day=13, Month=6, Year=2026).
* **Formatting**: Displaying dates uniformly using `DD-MM-YYYY` throughout the dashboard (including the header's date range display).

---

## 3. Dynamic Column and Value Handling
* No column names, categories, or metrics should be hardcoded.
* The Schema Explorer Agent dynamically inspects columns.
* Dropdowns for X-axis and Y-axis are populated in real time from the detected column keys.
* KPI cards are calculated by checking columns for name matches such as:
  * **Revenue**: `/revenue|sales|amount|total|price/i`
  * **Orders**: `/order|id|transaction|invoice/i`
  * **Delivery Days**: `/delivery|shipping|days|lead/i`

---

## 4. UI/UX & Design Guidelines
* **Theme**: Glassmorphism premium dark mode (`#0a0a0f` base background, semi-transparent card overlays, ambient gradient glow orbs).
* **Terminal Operations Console**: Dedicated `<pre>` or log window showing timestamped logging from each agent sequentially.
* **Interactive Previews**: When modifying a chart configuration in Step 3, display a mini SVG or mini-canvas preview of the chart updating instantly as values in the dropdowns change.
