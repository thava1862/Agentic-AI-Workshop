/**
 * ShopEasy Data Analyst Agent - Core Dashboard Application
 * Implements client-side Multi-Agent System (Data Ingest, Schema Explorer,
 * Chart Architect, KPI Calculator, Chart Renderer, and Insight Generator)
 * powered by Google Gemini 2.5 Flash.
 */

// Global State
const state = {
    apiKey: '',
    csvUrl: '',
    rawData: [],
    schema: {}, // colName -> type ('date', 'number', 'category', 'text')
    dateRange: { min: null, max: null },
    questions: [],
    recommendations: [],
    activeStep: 1,
    activeCharts: [], // Full-size Chart.js instances
    miniCharts: {} // Mini Chart.js instances in Step 3
};

// Demo Dataset (Offline & First-Run Fallback)
const DEMO_DATASET = `Order ID,Order Date,Product Category,Revenue,Delivery Days,City
SE-1001,12-05-2026,Home & Kitchen,150.00,5,London
SE-1002,13-05-2026,Electronics,420.50,3,Paris
SE-1003,13-05-2026,Fashion,89.90,2,New York
SE-1004,14-05-2026,Beauty,45.00,4,London
SE-1005,15-05-2026,Home & Kitchen,320.00,6,Paris
SE-1006,16-05-2026,Electronics,890.00,2,New York
SE-1007,17-05-2026,Fashion,120.00,3,London
SE-1008,18-05-2026,Beauty,75.50,5,Paris
SE-1009,19-05-2026,Home & Kitchen,95.00,3,New York
SE-1010,20-05-2026,Electronics,1500.00,4,London
SE-1011,21-05-2026,Fashion,210.00,2,Paris
SE-1012,22-05-2026,Beauty,110.00,3,New York
SE-1013,23-05-2026,Home & Kitchen,180.00,5,London
SE-1014,24-05-2026,Electronics,310.00,4,Paris
SE-1015,25-05-2026,Fashion,65.00,2,New York
SE-1016,26-05-2026,Beauty,90.00,4,London
SE-1017,27-05-2026,Home & Kitchen,210.00,3,Paris
SE-1018,28-05-2026,Electronics,680.00,3,New York
SE-1019,29-05-2026,Fashion,145.00,4,London
SE-1020,30-05-2026,Beauty,85.00,6,Paris`;

// Initial Questions
const DEFAULT_QUESTIONS = [
    "What is the total sales breakdown by product category?",
    "How is the daily revenue trending over time?",
    "What is the average delivery speed across different cities?"
];

// Document Ready Setup
document.addEventListener("DOMContentLoaded", () => {
    initApp();
});

function initApp() {
    // Load Saved API Key
    const savedKey = localStorage.getItem("gemini_api_key");
    const keyInput = document.getElementById("gemini-api-key");
    const dot = document.getElementById("key-status-dot");
    if (savedKey) {
        state.apiKey = savedKey;
        keyInput.value = savedKey;
        dot.classList.add("saved");
    }
    
    keyInput.addEventListener("input", (e) => {
        const val = e.target.value.trim();
        state.apiKey = val;
        localStorage.setItem("gemini_api_key", val);
        if (val) {
            dot.classList.add("saved");
            showToast("Gemini API key saved.");
        } else {
            dot.classList.remove("saved");
            showToast("Gemini API key removed.");
        }
    });

    // Step 1: Input URL and Buttons
    document.getElementById("btn-fetch-data").addEventListener("click", () => handleDataIngestion(false));
    document.getElementById("btn-load-sample").addEventListener("click", () => handleDataIngestion(true));
    document.getElementById("btn-confirm-step-1").addEventListener("click", () => transitionToStep(2));

    // Step 2: Questions Actions
    document.getElementById("btn-add-question").addEventListener("click", () => addQuestionField());
    document.getElementById("btn-back-step-2").addEventListener("click", () => transitionToStep(1));
    document.getElementById("btn-submit-questions").addEventListener("click", handleSubmitQuestions);

    // Step 3: Recs Actions
    document.getElementById("btn-back-step-3").addEventListener("click", () => transitionToStep(2));
    document.getElementById("btn-confirm-recs").addEventListener("click", handleConfirmRecs);

    // Step 4: Live Dashboard Actions
    document.getElementById("btn-back-step-4").addEventListener("click", () => {
        // Destroy existing dashboard charts
        destroyCharts();
        transitionToStep(3);
    });
    document.getElementById("btn-refresh-pipeline").addEventListener("click", handleRefreshPipeline);

    // Pre-populate Questions
    resetQuestionsInputs(DEFAULT_QUESTIONS);
}

// Global UI Toast Notifications
function showToast(message, isError = false) {
    const toast = document.getElementById("toast");
    const text = document.getElementById("toast-text");
    toast.className = `toast-msg ${isError ? 'error' : ''}`;
    text.textContent = message;
    toast.style.display = "flex";
    
    // Auto hide
    setTimeout(() => {
        toast.style.display = "none";
    }, 4000);
}

// Date Parsing Utility: strictly expects DD-MM-YYYY format
function parseDateDDMMYYYY(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const cleanStr = dateStr.trim();
    // Matches DD-MM-YYYY or DD/MM/YYYY
    const parts = cleanStr.split(/[-/]/);
    if (parts.length !== 3) return null;
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1; // 0-based
    const year = parseInt(parts[2], 10);
    if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
    
    const date = new Date(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
        return null;
    }
    return date;
}

function formatDateDDMMYYYY(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) return '-';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
}

// Step Transitions
function transitionToStep(stepNum) {
    // Deactivate current
    document.getElementById(`step-${state.activeStep}`).classList.remove("active");
    document.getElementById(`pstep-${state.activeStep}`).classList.remove("active");
    if (state.activeStep < stepNum) {
        document.getElementById(`pstep-${state.activeStep}`).classList.add("completed");
        document.getElementById(`pline-${state.activeStep}`).classList.add("completed");
    } else {
        document.getElementById(`pstep-${stepNum}`).classList.remove("completed");
        if (document.getElementById(`pline-${stepNum}`)) {
            document.getElementById(`pline-${stepNum}`).classList.remove("completed");
        }
    }
    
    // Activate new
    state.activeStep = stepNum;
    document.getElementById(`step-${stepNum}`).classList.add("active");
    document.getElementById(`pstep-${stepNum}`).classList.add("active");
}

// Log To Console Helper
function logToConsole(agentName, message, type = 'info') {
    const container = document.getElementById("console-logs-container");
    if (!container) return;
    
    const timestamp = new Date().toLocaleTimeString();
    const line = document.createElement("div");
    line.className = `console-line ${type}`;
    
    const timeSpan = document.createElement("span");
    timeSpan.className = "timestamp";
    timeSpan.textContent = `[${timestamp}]`;
    line.appendChild(timeSpan);
    
    const textNode = document.createTextNode(` [${agentName}] ${message}`);
    line.appendChild(textNode);
    
    container.appendChild(line);
    container.scrollTop = container.scrollHeight;
}

// Update Agent Status States
function updateAgentStatus(agentId, status, stateText = '') {
    const item = document.getElementById(`agent-${agentId}`);
    const stateSpan = document.getElementById(`state-${agentId}`);
    if (item && stateSpan) {
        item.className = `status-item ${status}`;
        stateSpan.textContent = stateText || status.charAt(0).toUpperCase() + status.slice(1);
    }
}

// Reset status panel
function resetAgentStatusPanel() {
    const agents = ['loader', 'explorer', 'architect', 'kpi', 'renderer', 'insight'];
    agents.forEach(a => updateAgentStatus(a, 'waiting'));
    
    const indicator = document.getElementById("console-status-indicator");
    if (indicator) indicator.className = "console-dot";
}


// ==========================================
// 1. DATA LOADER AGENT
// ==========================================
class DataLoaderAgent {
    constructor() {
        this.name = "Data Loader Agent";
    }

    async run(csvUrl, useDemo = false) {
        logToConsole(this.name, "Initializing ingestion process...", "info");
        updateAgentStatus("loader", "running");
        const startTime = performance.now();

        try {
            let rawCsvText = "";
            if (useDemo) {
                logToConsole(this.name, "Loading offline demo dataset...", "info");
                rawCsvText = DEMO_DATASET;
                state.csvUrl = "Demo Source File";
            } else {
                if (!csvUrl) {
                    throw new Error("No Google Sheet URL provided.");
                }
                
                // Convert Google Sheet URL if necessary
                let cleanUrl = csvUrl.trim();
                if (cleanUrl.includes("docs.google.com/spreadsheets") && !cleanUrl.includes("/export")) {
                    logToConsole(this.name, "Converting Google Sheets share link to direct CSV export link...", "info");
                    cleanUrl = cleanUrl.replace(/\/edit(\?.*)?$/, "/export?format=csv");
                }
                state.csvUrl = cleanUrl;

                logToConsole(this.name, `Fetching remote dataset from: ${cleanUrl}`, "info");
                const response = await fetch(cleanUrl);
                if (!response.ok) {
                    throw new Error(`Network response error: ${response.statusText} (${response.status})`);
                }
                rawCsvText = await response.text();
            }

            if (!rawCsvText || rawCsvText.trim().length === 0) {
                throw new Error("Ingested file is empty.");
            }

            logToConsole(this.name, "Parsing CSV text structure...", "info");
            const parsed = Papa.parse(rawCsvText, {
                header: true,
                skipEmptyLines: 'greedy',
                dynamicTyping: false // We will handle types manually to prevent format overrides
            });

            if (parsed.errors && parsed.errors.length > 0) {
                logToConsole(this.name, `Parsed with ${parsed.errors.length} structure warnings.`, "info");
            }

            // Clean keys and values
            const cleanedData = parsed.data.map(row => {
                const cleanRow = {};
                Object.keys(row).forEach(key => {
                    if (key) {
                        const cleanKey = key.trim();
                        const val = row[key];
                        cleanRow[cleanKey] = (val !== null && val !== undefined) ? String(val).trim() : "";
                    }
                });
                return cleanRow;
            }).filter(row => Object.keys(row).length > 0);

            if (cleanedData.length === 0) {
                throw new Error("No valid data rows remaining after sanitization.");
            }

            const latency = Math.round(performance.now() - startTime);
            logToConsole(this.name, `Ingestion completed. Latency: ${latency}ms. Total raw rows: ${cleanedData.length}`, "success");
            updateAgentStatus("loader", "complete");
            return cleanedData;

        } catch (error) {
            logToConsole(this.name, `Ingestion Failed: ${error.message}`, "error");
            updateAgentStatus("loader", "failed");
            throw error;
        }
    }
}


// ==========================================
// 2. SCHEMA EXPLORER AGENT
// ==========================================
class SchemaExplorerAgent {
    constructor() {
        this.name = "Schema Explorer Agent";
    }

    run(rawData) {
        logToConsole(this.name, "Beginning dynamic data mapping & column type analysis...", "info");
        updateAgentStatus("explorer", "running");
        
        try {
            const cols = Object.keys(rawData[0]);
            const mapping = {};
            
            // Check type for each column
            cols.forEach(col => {
                let dateCount = 0;
                let numCount = 0;
                let nonEmptyCount = 0;
                const uniqueValues = new Set();

                rawData.forEach(row => {
                    const val = row[col];
                    if (val !== "") {
                        nonEmptyCount++;
                        uniqueValues.add(val);
                        
                        // Date detection regex DD-MM-YYYY or DD/MM/YYYY
                        if (/^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(val)) {
                            // Check if parses correctly
                            if (parseDateDDMMYYYY(val)) {
                                dateCount++;
                            }
                        }
                        
                        // Number detection
                        const cleanNum = val.replace(/[$,%]/g, '').trim();
                        if (cleanNum !== "" && !isNaN(Number(cleanNum))) {
                            numCount++;
                        }
                    }
                });

                if (nonEmptyCount === 0) {
                    mapping[col] = "text";
                } else if (dateCount / nonEmptyCount >= 0.8) {
                    mapping[col] = "date";
                } else if (numCount / nonEmptyCount >= 0.8) {
                    mapping[col] = "number";
                } else {
                    // Category vs Text Cardinality Check
                    const cardinality = uniqueValues.size / nonEmptyCount;
                    if (cardinality < 0.3 || uniqueValues.size < 15) {
                        mapping[col] = "category";
                    } else {
                        mapping[col] = "text";
                    }
                }
                
                logToConsole(this.name, `Mapped [${col}] -> Type: ${mapping[col].toUpperCase()} (Cardinality: ${uniqueValues.size})`, "info");
            });

            // Date Range Calculation
            let minDate = null;
            let maxDate = null;
            
            const dateCols = Object.keys(mapping).filter(col => mapping[col] === 'date');
            if (dateCols.length > 0) {
                // Use first date column
                const dateCol = dateCols[0];
                rawData.forEach(row => {
                    const dateVal = parseDateDDMMYYYY(row[dateCol]);
                    if (dateVal) {
                        if (!minDate || dateVal < minDate) minDate = dateVal;
                        if (!maxDate || dateVal > maxDate) maxDate = dateVal;
                    }
                });
            }

            state.schema = mapping;
            state.dateRange = { min: minDate, max: maxDate };
            
            const dateRangeStr = (minDate && maxDate) 
                ? `${formatDateDDMMYYYY(minDate)} to ${formatDateDDMMYYYY(maxDate)}`
                : "No date range found";

            logToConsole(this.name, `Schema exploration completed. Detected ${cols.length} fields. Range: ${dateRangeStr}`, "success");
            updateAgentStatus("explorer", "complete");

            return {
                schema: mapping,
                rowCount: rawData.length,
                dateRangeStr: dateRangeStr
            };

        } catch (error) {
            logToConsole(this.name, `Analysis Failed: ${error.message}`, "error");
            updateAgentStatus("explorer", "failed");
            throw error;
        }
    }
}

// Handle Step 1 Ingestion Logic
async function handleDataIngestion(useDemo = false) {
    const csvUrl = document.getElementById("csv-url").value.trim();
    if (!useDemo && !csvUrl) {
        showToast("Please enter a Google Sheets URL.", true);
        return;
    }
    
    // Reset preview
    document.getElementById("data-preview-panel").style.display = "none";
    
    const loader = new DataLoaderAgent();
    const explorer = new SchemaExplorerAgent();
    
    try {
        // Run ingestion
        state.rawData = await loader.run(csvUrl, useDemo);
        
        // Run schema exploration
        const results = explorer.run(state.rawData);
        
        // Render Ingestion Preview UI
        document.getElementById("meta-row-count").textContent = results.rowCount;
        document.getElementById("meta-date-bounds").textContent = results.dateRangeStr;
        document.getElementById("meta-col-count").textContent = Object.keys(results.schema).length;

        // Render Schema Table
        const schemaBody = document.getElementById("schema-table-body");
        schemaBody.innerHTML = "";
        Object.keys(results.schema).forEach(col => {
            const tr = document.createElement("tr");
            
            const tdName = document.createElement("td");
            tdName.style.fontWeight = "600";
            tdName.textContent = col;
            tr.appendChild(tdName);
            
            const tdType = document.createElement("td");
            const pill = document.createElement("span");
            pill.className = `type-pill ${results.schema[col]}`;
            pill.textContent = results.schema[col].toUpperCase();
            tdType.appendChild(pill);
            tr.appendChild(tdType);
            
            // Collect sample rows values
            const sampleVals = [];
            for (let i = 0; i < Math.min(3, state.rawData.length); i++) {
                if (state.rawData[i][col] !== undefined) {
                    sampleVals.push(state.rawData[i][col]);
                }
            }
            const tdSamples = document.createElement("td");
            tdSamples.textContent = sampleVals.join(", ");
            tr.appendChild(tdSamples);
            
            schemaBody.appendChild(tr);
        });

        // Render Sample Table
        const sampleHead = document.getElementById("sample-rows-head");
        const sampleBody = document.getElementById("sample-rows-body");
        sampleHead.innerHTML = "";
        sampleBody.innerHTML = "";
        
        const cols = Object.keys(results.schema);
        
        // Header
        const thr = document.createElement("tr");
        cols.forEach(col => {
            const th = document.createElement("th");
            th.textContent = col;
            thr.appendChild(th);
        });
        sampleHead.appendChild(thr);
        
        // Rows
        for (let i = 0; i < Math.min(3, state.rawData.length); i++) {
            const tr = document.createElement("tr");
            cols.forEach(col => {
                const td = document.createElement("td");
                td.textContent = state.rawData[i][col] || "";
                tr.appendChild(td);
            });
            sampleBody.appendChild(tr);
        }

        // Show panel
        document.getElementById("data-preview-panel").style.display = "block";
        showToast("Dataset successfully ingested and schema analyzed!");
        
        // Scroll to preview
        document.getElementById("data-preview-panel").scrollIntoView({ behavior: 'smooth' });

    } catch (e) {
        showToast(`Error processing data: ${e.message}`, true);
    }
}


// ==========================================
// STEP 2: QUESTIONS INPUT MANAGEMENT
// ==========================================
function resetQuestionsInputs(questionsList) {
    const container = document.getElementById("questions-inputs-container");
    container.innerHTML = "";
    
    questionsList.forEach((q, idx) => {
        addQuestionField(q);
    });
}

function addQuestionField(value = "") {
    const container = document.getElementById("questions-inputs-container");
    const count = container.children.length;
    if (count >= 5) {
        showToast("Maximum of 5 business questions reached.", true);
        return;
    }
    
    const row = document.createElement("div");
    row.className = "question-row";
    row.id = `q-row-${count}`;
    
    const num = document.createElement("div");
    num.className = "question-num";
    num.textContent = `${count + 1}`;
    row.appendChild(num);
    
    const inputWrapper = document.createElement("div");
    inputWrapper.className = "question-input-container";
    
    const input = document.createElement("input");
    input.type = "text";
    input.className = "form-input q-input-field";
    input.placeholder = getPlaceholderForIndex(count);
    input.value = value;
    inputWrapper.appendChild(input);
    row.appendChild(inputWrapper);
    
    // Add remove button if not first
    if (count > 0) {
        const removeBtn = document.createElement("button");
        removeBtn.className = "remove-question-btn";
        removeBtn.type = "button";
        removeBtn.innerHTML = `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                <line x1="10" y1="11" x2="10" y2="17"></line>
                <line x1="14" y1="11" x2="14" y2="17"></line>
            </svg>
        `;
        removeBtn.addEventListener("click", () => {
            row.remove();
            reindexQuestionFields();
        });
        row.appendChild(removeBtn);
    }
    
    container.appendChild(row);
}

function reindexQuestionFields() {
    const container = document.getElementById("questions-inputs-container");
    Array.from(container.children).forEach((row, idx) => {
        row.id = `q-row-${idx}`;
        row.querySelector(".question-num").textContent = `${idx + 1}`;
        // If first, remove any remove-button
        if (idx === 0) {
            const btn = row.querySelector(".remove-question-btn");
            if (btn) btn.remove();
        }
    });
}

function getPlaceholderForIndex(idx) {
    const placeholders = [
        "e.g., What are the total sales trend over time?",
        "e.g., Which product category drives the highest revenue?",
        "e.g., What is the average shipping speed per city?",
        "e.g., Show the distribution of transactions by location.",
        "e.g., What are the top categories by order count?"
    ];
    return placeholders[idx] || "Ask a question about the dataset...";
}

// Handle submitting questions
async function handleSubmitQuestions() {
    const fields = document.querySelectorAll(".q-input-field");
    const questions = [];
    fields.forEach(f => {
        const val = f.value.trim();
        if (val) questions.push(val);
    });

    if (questions.length === 0) {
        showToast("Please enter at least 1 business question.", true);
        return;
    }

    state.questions = questions;
    
    // Transition to Step 3, start Architect agent
    transitionToStep(3);
    await runChartArchitect();
}


// ==========================================
// 3. CHART ARCHITECT AGENT
// ==========================================
class ChartArchitectAgent {
    constructor() {
        this.name = "Chart Architect Agent";
    }

    async run(schema, questions, apiKey) {
        logToConsole(this.name, "Analyzing questions and matching schema layouts...", "info");
        updateAgentStatus("architect", "running");

        // Format Schema description
        const schemaSummary = Object.keys(schema).map(col => `- ${col} (${schema[col]})`).join("\n");

        if (apiKey) {
            try {
                logToConsole(this.name, "Querying Gemini 2.5 Flash API for visual recommendations...", "info");
                
                const systemPrompt = `You are an expert Data Visualizer. Your task is to recommend the best chart configuration for a set of business questions given a dataset schema.
Choose from these four chart types: "bar", "line", "doughnut", or "scatter".
For each question, map it to:
1. "chartType": "bar" | "line" | "doughnut" | "scatter"
2. "xAxis": the most logical column name from the schema to plot on the X-axis
3. "yAxis": the column name to plot on the Y-axis (or the special value "(Row Count)" if counting occurrences)
4. "reasoning": a concise, 1-sentence reasoning for this recommendation (written for business leaders, no technical jargon).

Output format: You MUST respond with a valid, clean JSON array of objects only. No markdown formatting, no \`\`\`json wrappers.
JSON Output Template:
[
  {
    "question": "exact question string",
    "chartType": "bar|line|doughnut|scatter",
    "xAxis": "ColumnA",
    "yAxis": "ColumnB",
    "reasoning": "Reasoning sentence."
  }
]`;

                const userPrompt = `Dataset Schema:\n${schemaSummary}\n\nQuestions:\n${questions.map((q, i) => `${i+1}. ${q}`).join("\n")}`;

                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{
                            parts: [{ text: userPrompt }]
                        }],
                        systemInstruction: {
                            parts: [{ text: systemPrompt }]
                        },
                        generationConfig: {
                            responseMimeType: "application/json"
                        }
                    })
                });

                if (!response.ok) {
                    throw new Error(`Gemini API error: ${response.statusText} (${response.status})`);
                }

                const result = await response.json();
                const textResponse = result.candidates[0].content.parts[0].text;
                
                logToConsole(this.name, "Raw recommendations received. Parsing JSON payload...", "info");
                const recs = JSON.parse(textResponse);
                
                logToConsole(this.name, `AI recommendations generated successfully for ${recs.length} questions.`, "success");
                updateAgentStatus("architect", "complete");
                return recs;

            } catch (err) {
                logToConsole(this.name, `Gemini API Recommendation Failed: ${err.message}. Falling back to rules...`, "error");
            }
        } else {
            logToConsole(this.name, "No Gemini API Key supplied. Using local heuristic rules to recommend charts...", "info");
        }

        // HEURISTIC RULE FALLBACK
        const recs = this.fallbackHeuristics(schema, questions);
        logToConsole(this.name, `Heuristic recommendations generated for ${recs.length} questions.`, "success");
        updateAgentStatus("architect", "complete");
        return recs;
    }

    fallbackHeuristics(schema, questions) {
        const cols = Object.keys(schema);
        const numberCols = cols.filter(col => schema[col] === 'number');
        const dateCols = cols.filter(col => schema[col] === 'date');
        const categoryCols = cols.filter(col => schema[col] === 'category');
        const textCols = cols.filter(col => schema[col] === 'text');

        return questions.map(q => {
            const qLower = q.toLowerCase();
            let chartType = "bar";
            let xAxis = categoryCols[0] || textCols[0] || cols[0];
            let yAxis = numberCols[0] || "(Row Count)";
            let reasoning = "A bar chart compares counts or values across category buckets.";

            // 1. Time / Trend Check -> Line
            if (/trend|time|date|month|year|day|daily|weekly|monthly/i.test(qLower)) {
                chartType = "line";
                xAxis = dateCols[0] || categoryCols[0] || cols[0];
                yAxis = numberCols[0] || "(Row Count)";
                reasoning = "A line chart is optimal for showing trends and continuous changes over time.";
            }
            // 2. Correlation / Scatter Check -> Scatter
            else if (/correlation|scatter|relationship|versus|vs/i.test(qLower) && numberCols.length >= 2) {
                chartType = "scatter";
                xAxis = numberCols[0];
                yAxis = numberCols[1];
                reasoning = "A scatter plot shows relationships and clusters between two numeric variables.";
            }
            // 3. Proportion / Breakdown -> Doughnut
            else if (/breakdown|share|proportion|percent|percentage|pie|popular/i.test(qLower)) {
                chartType = "doughnut";
                xAxis = categoryCols[0] || textCols[0] || cols[0];
                yAxis = numberCols[0] || "(Row Count)";
                reasoning = "A doughnut chart visually displays shares and part-to-whole proportions.";
            }
            // 4. Delivery Days Avg
            else if (/delivery|shipping|lead|days|speed/i.test(qLower)) {
                const deliveryCol = numberCols.find(col => /delivery|shipping|lead|days|time/i.test(col));
                if (deliveryCol) {
                    chartType = "bar";
                    xAxis = categoryCols[0] || textCols[0] || cols[0];
                    yAxis = deliveryCol;
                    reasoning = "A bar chart helps contrast delivery performance across segments.";
                }
            }

            return {
                question: q,
                chartType,
                xAxis,
                yAxis,
                reasoning
            };
        });
    }
}

// Run the architect recommendations flow
async function runChartArchitect() {
    const architect = new ChartArchitectAgent();
    
    // Clear old mini charts
    destroyMiniCharts();
    
    const container = document.getElementById("recommendations-container");
    container.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 3rem; color: var(--text-secondary);">
        <div class="stream-dot" style="display: inline-block; margin: 0 4px;"></div>
        <div class="stream-dot" style="display: inline-block; margin: 0 4px;"></div>
        <div class="stream-dot" style="display: inline-block; margin: 0 4px;"></div>
        <div style="margin-top: 1rem;">Analyzing questions and formulating chart recommendations...</div>
    </div>`;
    
    try {
        state.recommendations = await architect.run(state.schema, state.questions, state.apiKey);
        renderRecommendationCards();
    } catch (e) {
        showToast(`Failed to generate recommendations: ${e.message}`, true);
    }
}

// Render the UI Recs Cards in Step 3
function renderRecommendationCards() {
    const container = document.getElementById("recommendations-container");
    container.innerHTML = "";

    const columns = Object.keys(state.schema);
    const chartTypes = ["bar", "line", "doughnut", "scatter"];

    state.recommendations.forEach((rec, idx) => {
        const card = document.createElement("div");
        card.className = "rec-card";
        card.id = `rec-card-${idx}`;

        // Question Title
        const qTitle = document.createElement("div");
        qTitle.className = "rec-question-title";
        qTitle.textContent = rec.question;
        card.appendChild(qTitle);

        // Grid of Dropdowns
        const rowSelects = document.createElement("div");
        rowSelects.className = "rec-row-selects";

        // Chart Type Select
        const wChart = document.createElement("div");
        wChart.className = "select-wrapper";
        wChart.innerHTML = `<span class="select-label">Chart Type</span>`;
        const selType = document.createElement("select");
        selType.className = "form-select sel-chart-type";
        chartTypes.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t;
            opt.textContent = t.toUpperCase();
            if (t === rec.chartType) opt.selected = true;
            selType.appendChild(opt);
        });
        wChart.appendChild(selType);
        rowSelects.appendChild(wChart);

        // X-Axis Select
        const wX = document.createElement("div");
        wX.className = "select-wrapper";
        wX.innerHTML = `<span class="select-label">X Axis</span>`;
        const selX = document.createElement("select");
        selX.className = "form-select sel-xaxis";
        columns.forEach(col => {
            const opt = document.createElement("option");
            opt.value = col;
            opt.textContent = col;
            if (col === rec.xAxis) opt.selected = true;
            selX.appendChild(opt);
        });
        wX.appendChild(selX);
        rowSelects.appendChild(wX);

        // Y-Axis Select
        const wY = document.createElement("div");
        wY.className = "select-wrapper";
        wY.innerHTML = `<span class="select-label">Y Axis</span>`;
        const selY = document.createElement("select");
        selY.className = "form-select sel-yaxis";
        
        // Add row count fallback
        const optRC = document.createElement("option");
        optRC.value = "(Row Count)";
        optRC.textContent = "Row Count";
        if (rec.yAxis === "(Row Count)") optRC.selected = true;
        selY.appendChild(optRC);

        columns.forEach(col => {
            const opt = document.createElement("option");
            opt.value = col;
            opt.textContent = col;
            if (col === rec.yAxis) opt.selected = true;
            selY.appendChild(opt);
        });
        wY.appendChild(selY);
        rowSelects.appendChild(wY);

        card.appendChild(rowSelects);

        // Reasoning Text
        const reasoning = document.createElement("div");
        reasoning.className = "rec-reasoning";
        reasoning.textContent = rec.reasoning;
        card.appendChild(reasoning);

        // Mini preview container
        const previewCont = document.createElement("div");
        previewCont.className = "rec-preview-container";
        const canvas = document.createElement("canvas");
        canvas.className = "rec-preview-canvas";
        canvas.id = `mini-canvas-${idx}`;
        previewCont.appendChild(canvas);
        card.appendChild(previewCont);

        container.appendChild(card);

        // Create mini chart preview
        createMiniChart(idx, selType.value, selX.value, selY.value);

        // Event listeners to update mini preview instantly on change
        [selType, selX, selY].forEach(el => {
            el.addEventListener("change", () => {
                // Update configuration reference in state
                rec.chartType = selType.value;
                rec.xAxis = selX.value;
                rec.yAxis = selY.value;
                
                // Redraw mini chart
                createMiniChart(idx, rec.chartType, rec.xAxis, rec.yAxis);
            });
        });
    });
}

// Generate Aggregate/Grouped Data for Charting
function getAggregatedData(xAxisCol, yAxisCol, chartType) {
    const counts = {};
    const sums = {};
    
    // Is the Y axis metric aggregated as average?
    const isAverage = /delivery|shipping|days|lead|time|avg/i.test(yAxisCol);
    
    state.rawData.forEach(row => {
        let xVal = row[xAxisCol] || "Unknown";
        let yVal = 1;
        if (yAxisCol !== "(Row Count)") {
            const cleanNum = String(row[yAxisCol]).replace(/[$,%]/g, '').trim();
            yVal = Number(cleanNum);
            if (isNaN(yVal)) yVal = 0;
        }

        counts[xVal] = (counts[xVal] || 0) + 1;
        sums[xVal] = (sums[xVal] || 0) + yVal;
    });

    // Keys sorting
    let sortedKeys = Object.keys(sums);
    
    // If Date column, sort chronologically
    if (state.schema[xAxisCol] === 'date') {
        sortedKeys.sort((a, b) => {
            const dateA = parseDateDDMMYYYY(a);
            const dateB = parseDateDDMMYYYY(b);
            if (dateA && dateB) return dateA - dateB;
            return 0;
        });
    } else {
        // Sort alphabetically or numerically by X value
        sortedKeys.sort((a, b) => {
            const numA = Number(a);
            const numB = Number(b);
            if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
            return a.localeCompare(b);
        });
    }

    const labels = sortedKeys;
    const values = sortedKeys.map(key => {
        if (yAxisCol === "(Row Count)") {
            return counts[key];
        }
        if (isAverage) {
            return Math.round((sums[key] / counts[key]) * 10) / 10;
        }
        return Math.round(sums[key] * 100) / 100;
    });

    return { labels, values };
}

// Mini Chart.js instances inside Step 3 Cards
function createMiniChart(idx, chartType, xAxis, yAxis) {
    const canvas = document.getElementById(`mini-canvas-${idx}`);
    if (!canvas) return;

    // Destroy existing
    if (state.miniCharts[idx]) {
        state.miniCharts[idx].destroy();
    }

    const ctx = canvas.getContext('2d');
    const { labels, values } = getAggregatedData(xAxis, yAxis, chartType);

    // Limit elements for mini preview
    const miniLabels = labels.slice(0, 5);
    const miniValues = values.slice(0, 5);

    // Chart Configuration
    let configType = chartType;
    if (chartType === 'doughnut') configType = 'doughnut';
    
    // Background colors
    const backgroundColors = chartType === 'doughnut'
        ? ['#6366f1', '#a855f7', '#06b6d4', '#10b981', '#f43f5e']
        : 'rgba(99, 102, 241, 0.4)';
    
    const borderColors = chartType === 'doughnut'
        ? ['#6366f1', '#a855f7', '#06b6d4', '#10b981', '#f43f5e']
        : '#6366f1';

    state.miniCharts[idx] = new Chart(ctx, {
        type: configType,
        data: {
            labels: miniLabels,
            datasets: [{
                data: miniValues,
                backgroundColor: backgroundColors,
                borderColor: borderColors,
                borderWidth: 1,
                fill: chartType === 'line'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { enabled: false }
            },
            scales: chartType === 'doughnut' ? {} : {
                x: { display: false },
                y: { display: false }
            },
            elements: {
                point: { radius: 1 }
            }
        }
    });
}

function destroyMiniCharts() {
    Object.keys(state.miniCharts).forEach(idx => {
        if (state.miniCharts[idx]) {
            state.miniCharts[idx].destroy();
        }
    });
    state.miniCharts = {};
}

// Step 3 Confirmation
async function handleConfirmRecs() {
    // Transition to step 4
    transitionToStep(4);
    
    // Trigger multi-agent dashboard rendering pipeline
    await executeDashboardPipeline();
}


// ==========================================
// 4. KPI CALCULATOR AGENT
// ==========================================
class KPICalculatorAgent {
    constructor() {
        this.name = "KPI Calculator Agent";
    }

    run(rawData, schema) {
        logToConsole(this.name, "Calculating performance metrics...", "info");
        updateAgentStatus("kpi", "running");
        
        try {
            // Find target columns dynamically
            let revenueCol = null;
            let orderCol = null;
            let deliveryCol = null;

            Object.keys(schema).forEach(col => {
                const colLower = col.toLowerCase();
                // Revenue/Sales
                if (!revenueCol && /revenue|sales|amount|price|total/i.test(colLower) && schema[col] === 'number') {
                    revenueCol = col;
                }
                // Order ID / Transaction
                if (!orderCol && /order|id|transaction|invoice|count/i.test(colLower)) {
                    orderCol = col;
                }
                // Delivery days
                if (!deliveryCol && /delivery|shipping|lead|days|time/i.test(colLower) && schema[col] === 'number') {
                    deliveryCol = col;
                }
            });

            let totalRevenue = null;
            let totalOrders = null;
            let avgDelivery = null;

            // Compute values
            if (revenueCol) {
                totalRevenue = rawData.reduce((acc, row) => {
                    const valClean = String(row[revenueCol]).replace(/[$,%]/g, '').trim();
                    const num = Number(valClean);
                    return acc + (isNaN(num) ? 0 : num);
                }, 0);
                logToConsole(this.name, `Detected Revenue column [${revenueCol}]: Summed $${totalRevenue.toFixed(2)}`, "info");
            } else {
                logToConsole(this.name, "No Sales/Revenue metrics column detected.", "info");
            }

            if (orderCol) {
                // Unique order ids count
                const uniqueOrders = new Set(rawData.map(row => row[orderCol]).filter(Boolean));
                totalOrders = uniqueOrders.size;
                logToConsole(this.name, `Detected Order ID column [${orderCol}]: Computed ${totalOrders} unique orders.`, "info");
            } else {
                totalOrders = rawData.length;
                logToConsole(this.name, `No order index found. Defaulted to total row count: ${totalOrders}`, "info");
            }

            if (deliveryCol) {
                const deliveryRows = rawData.map(row => {
                    const cleanVal = String(row[deliveryCol]).trim();
                    return Number(cleanVal);
                }).filter(val => !isNaN(val));
                
                if (deliveryRows.length > 0) {
                    const sum = deliveryRows.reduce((acc, val) => acc + val, 0);
                    avgDelivery = sum / deliveryRows.length;
                    logToConsole(this.name, `Detected Delivery column [${deliveryCol}]: Computed Average ${avgDelivery.toFixed(1)} days.`, "info");
                }
            } else {
                logToConsole(this.name, "No delivery timing column detected.", "info");
            }

            // Update UI elements
            this.renderKPIs(totalRevenue, totalOrders, avgDelivery);

            logToConsole(this.name, "KPI computations complete.", "success");
            updateAgentStatus("kpi", "complete");

            return {
                totalRevenue,
                totalOrders,
                avgDelivery
            };

        } catch (error) {
            logToConsole(this.name, `KPI Calculation Failed: ${error.message}`, "error");
            updateAgentStatus("kpi", "failed");
            throw error;
        }
    }

    renderKPIs(revenue, orders, delivery) {
        const revCard = document.getElementById("kpi-card-revenue");
        const orderCard = document.getElementById("kpi-card-orders");
        const delCard = document.getElementById("kpi-card-delivery");

        if (revenue !== null) {
            document.getElementById("kpi-val-revenue").textContent = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(revenue);
            revCard.style.display = "flex";
        } else {
            revCard.style.display = "none";
        }

        if (orders !== null) {
            document.getElementById("kpi-val-orders").textContent = new Intl.NumberFormat('en-US').format(orders);
            orderCard.style.display = "flex";
        } else {
            orderCard.style.display = "none";
        }

        if (delivery !== null) {
            document.getElementById("kpi-val-delivery").textContent = `${delivery.toFixed(1)} days`;
            delCard.style.display = "flex";
        } else {
            delCard.style.display = "none";
        }
    }
}


// ==========================================
// 5. CHART RENDERER AGENT
// ==========================================
class ChartRendererAgent {
    constructor() {
        this.name = "Chart Renderer Agent";
    }

    run(rawData, schema, confirmedConfigs) {
        logToConsole(this.name, "Initializing dynamic charting engine...", "info");
        updateAgentStatus("renderer", "running");
        
        try {
            destroyCharts(); // Clear previous full charts
            
            const container = document.getElementById("dashboard-charts-container");
            container.innerHTML = "";
            
            // Adapt grid for single/multiple layouts
            if (confirmedConfigs.length === 1) {
                container.className = "charts-grid single";
            } else {
                container.className = "charts-grid";
            }

            confirmedConfigs.forEach((config, idx) => {
                logToConsole(this.name, `Rendering chart ${idx + 1} for question: "${config.question}"`, "info");
                
                // HTML structure
                const card = document.createElement("div");
                card.className = "chart-card";
                
                const title = document.createElement("div");
                title.className = "chart-title";
                title.textContent = config.question;
                card.appendChild(title);
                
                const wrapper = document.createElement("div");
                wrapper.className = "chart-canvas-wrapper";
                const canvas = document.createElement("canvas");
                canvas.id = `chart-canvas-${idx}`;
                wrapper.appendChild(canvas);
                card.appendChild(wrapper);
                
                container.appendChild(card);

                // Build values
                const ctx = canvas.getContext('2d');
                const { labels, values } = getAggregatedData(config.xAxis, config.yAxis, config.chartType);
                
                // Color schemes
                const chartColors = [
                    'rgba(99, 102, 241, 0.55)',  // Indigo
                    'rgba(168, 85, 247, 0.55)',  // Purple
                    'rgba(6, 182, 212, 0.55)',   // Cyan
                    'rgba(16, 185, 129, 0.55)',  // Emerald
                    'rgba(244, 63, 94, 0.55)',   // Rose
                    'rgba(245, 158, 11, 0.55)'   // Amber
                ];
                
                const borderColors = [
                    '#6366f1', '#a855f7', '#06b6d4', '#10b981', '#f43f5e', '#f59e0b'
                ];

                const isPieOrDoughnut = ['doughnut', 'pie'].includes(config.chartType);

                const dataset = {
                    label: config.yAxis === "(Row Count)" ? "Record Count" : config.yAxis,
                    data: values,
                    backgroundColor: isPieOrDoughnut ? chartColors : chartColors[idx % chartColors.length],
                    borderColor: isPieOrDoughnut ? borderColors : borderColors[idx % borderColors.length],
                    borderWidth: 1.5,
                    borderRadius: config.chartType === 'bar' ? 6 : 0,
                    tension: config.chartType === 'line' ? 0.35 : 0,
                    fill: config.chartType === 'line' ? 'start' : false
                };

                // Canvas chart instance
                const chartInst = new Chart(ctx, {
                    type: config.chartType,
                    data: {
                        labels: labels,
                        datasets: [dataset]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                display: isPieOrDoughnut,
                                position: 'bottom',
                                labels: { color: '#f8fafc', font: { family: 'Plus Jakarta Sans', size: 11 } }
                            },
                            tooltip: {
                                padding: 12,
                                cornerRadius: 8,
                                bodyFont: { family: 'Plus Jakarta Sans' },
                                titleFont: { family: 'Space Grotesk', weight: 'bold' }
                            }
                        },
                        scales: isPieOrDoughnut ? {} : {
                            x: {
                                grid: { color: 'rgba(255, 255, 255, 0.04)' },
                                ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans', size: 10 } }
                            },
                            y: {
                                grid: { color: 'rgba(255, 255, 255, 0.04)' },
                                ticks: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans', size: 10 } }
                            }
                        }
                    }
                });

                state.activeCharts.push(chartInst);
            });

            logToConsole(this.name, "All interactive dashboard visualizations rendered successfully.", "success");
            updateAgentStatus("renderer", "complete");

        } catch (error) {
            logToConsole(this.name, `Chart Rendering Failed: ${error.message}`, "error");
            updateAgentStatus("renderer", "failed");
            throw error;
        }
    }
}

function destroyCharts() {
    state.activeCharts.forEach(c => c.destroy());
    state.activeCharts = [];
}


// ==========================================
// 6. INSIGHT GENERATOR AGENT
// ==========================================
class InsightGeneratorAgent {
    constructor() {
        this.name = "Insight Generator Agent";
    }

    async run(rawData, schema, kpis, configs, apiKey) {
        logToConsole(this.name, "Compiling metrics context and launching stream pipeline...", "info");
        updateAgentStatus("insight", "running");
        
        const bulletList = document.getElementById("insights-bullet-list");
        const loaderAnim = document.getElementById("insights-stream-loading");
        bulletList.innerHTML = "";
        loaderAnim.style.display = "flex";

        const dateRangeStr = (state.dateRange.min && state.dateRange.max)
            ? `${formatDateDDMMYYYY(state.dateRange.min)} to ${formatDateDDMMYYYY(state.dateRange.max)}`
            : "No date boundaries";

        // Build data summary for model context
        const kpisSummary = `
- Total Transactions/Rows: ${rawData.length}
- Calculated Total Revenue: ${kpis.totalRevenue ? `$${kpis.totalRevenue.toFixed(2)}` : 'N/A'}
- Calculated Unique Orders: ${kpis.totalOrders ? kpis.totalOrders : 'N/A'}
- Calculated Average Delivery Speed: ${kpis.avgDelivery ? `${kpis.avgDelivery.toFixed(1)} days` : 'N/A'}
`;

        const chartSummary = configs.map((cfg, i) => {
            const { labels, values } = getAggregatedData(cfg.xAxis, cfg.yAxis, cfg.chartType);
            const breakdown = labels.map((l, idx) => `${l}: ${values[idx]}`).slice(0, 10).join(", ");
            return `Chart ${i+1} - Question: "${cfg.question}"\n  - X-Axis: ${cfg.xAxis}, Y-Axis: ${cfg.yAxis}\n  - Data Summary: [${breakdown}]`;
        }).join("\n");

        if (apiKey) {
            try {
                const systemPrompt = `You are a world-class retail analyst and executive advisor.
Analyze the provided dashboard context and generate exactly 1 to 5 business insights.
Each insight must be:
- Exactly ONE concise, actionable bullet point.
- Directly tied to a specific calculated number or percentage derived from the dataset.
- Structured for a business leader: identify the problem, the magnitude (numbers), and the clear next-step action.
- Free of jargon and technical modeling vocabulary.

Example:
* Home & Kitchen drives 38% of total revenue but has the longest avg. delivery time at 5.2 days — prioritize shipping speed and logistics optimization for this category immediately.

Output format: Return ONLY markdown bullet points starting with '* ' on new lines. Do not wrap in formatting.`;

                const userPrompt = `Dashboard Report Details:\n- Date Range: ${dateRangeStr}\n- KPI Metrics Summary:${kpisSummary}\n- Dashboard Charts Summary:\n${chartSummary}`;

                logToConsole(this.name, "Initiating Server-Sent Events (SSE) stream fetch from Gemini API...", "info");
                
                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?key=${apiKey}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{
                            parts: [{ text: userPrompt }]
                        }],
                        systemInstruction: {
                            parts: [{ text: systemPrompt }]
                        }
                    })
                });

                if (!response.ok) {
                    throw new Error(`Streaming API error: ${response.statusText} (${response.status})`);
                }

                const reader = response.body.getReader();
                const decoder = new TextDecoder("utf-8");
                let buffer = "";
                let accumulatedText = "";

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    
                    const chunk = decoder.decode(value, { stream: true });
                    buffer += chunk;
                    
                    // Parse complete JSON objects from streaming payload
                    let braceCount = 0;
                    let insideString = false;
                    let escape = false;
                    let startIdx = -1;

                    for (let i = 0; i < buffer.length; i++) {
                        const char = buffer[i];
                        if (escape) {
                            escape = false;
                            continue;
                        }
                        if (char === '\\') {
                            escape = true;
                            continue;
                        }
                        if (char === '"') {
                            insideString = !insideString;
                            continue;
                        }
                        if (!insideString) {
                            if (char === '{') {
                                if (braceCount === 0) {
                                    startIdx = i;
                                }
                                braceCount++;
                            } else if (char === '}') {
                                braceCount--;
                                if (braceCount === 0 && startIdx !== -1) {
                                    const objStr = buffer.substring(startIdx, i + 1);
                                    try {
                                        const parsed = JSON.parse(objStr);
                                        if (parsed.candidates && parsed.candidates[0].content && parsed.candidates[0].content.parts) {
                                            const txt = parsed.candidates[0].content.parts[0].text;
                                            if (txt) {
                                                accumulatedText += txt;
                                                this.renderStreamingInsights(accumulatedText);
                                            }
                                        }
                                    } catch (e) {
                                        // Skip incomplete JSON
                                    }
                                }
                            }
                        }
                    }
                    
                    // Clean buffer of parsed objects
                    if (braceCount === 0 && startIdx !== -1) {
                        buffer = buffer.substring(buffer.lastIndexOf('}') + 1);
                    }
                }

                loaderAnim.style.display = "none";
                logToConsole(this.name, "Gemini SSE Stream completed. Insights rendered successfully.", "success");
                updateAgentStatus("insight", "complete");
                return;

            } catch (err) {
                logToConsole(this.name, `Gemini SSE stream failed: ${err.message}. Generating local fallback insights...`, "error");
            }
        } else {
            logToConsole(this.name, "No Gemini API Key supplied. Generating local rule-based insights...", "info");
        }

        // Offline / Fallback Insight Generator (Mock AI)
        setTimeout(() => {
            const fallbackInsights = this.generateFallbackInsights(rawData, schema, kpis, configs);
            loaderAnim.style.display = "none";
            
            // Render one-by-one to mock stream feel
            let currentStr = "";
            let idx = 0;
            const interval = setInterval(() => {
                if (idx < fallbackInsights.length) {
                    currentStr += fallbackInsights[idx] + "\n";
                    this.renderStreamingInsights(currentStr);
                    idx++;
                } else {
                    clearInterval(interval);
                    logToConsole(this.name, "Fallback Insights generated and rendered.", "success");
                    updateAgentStatus("insight", "complete");
                }
            }, 600);
        }, 1000);
    }

    renderStreamingInsights(text) {
        const bulletList = document.getElementById("insights-bullet-list");
        bulletList.innerHTML = "";
        
        // Split text by lines and parse markdown bullets
        const lines = text.split("\n").map(l => l.trim()).filter(l => l.startsWith("*") || l.startsWith("-") || l.length > 5);
        
        lines.forEach(line => {
            const cleanLine = line.replace(/^[\*\-\s]+/, "").trim();
            if (cleanLine.length > 0) {
                const li = document.createElement("li");
                li.className = "insight-item";
                
                // Custom Bullet SVG Icon
                li.innerHTML = `
                    <svg class="insight-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                    </svg>
                    <span>${this.boldFormatNumbers(cleanLine)}</span>
                `;
                bulletList.appendChild(li);
            }
        });
    }

    // Bold format numbers dynamically for a cleaner UI
    boldFormatNumbers(text) {
        // Match percentages, currency, decimals, and standalone numbers
        return text.replace(/(\$?\d+(?:\.\d+)?%?)/g, "<strong>$1</strong>");
    }

    generateFallbackInsights(rawData, schema, kpis, configs) {
        const insights = [];

        // Insight 1: Ingestion
        insights.push(`* Ingested total of ${rawData.length} records. Clean date range spans from ${state.dateRange.min ? formatDateDDMMYYYY(state.dateRange.min) : 'N/A'} to ${state.dateRange.max ? formatDateDDMMYYYY(state.dateRange.max) : 'N/A'}, enabling precise temporal trend forecasting.`);

        // Insight 2: Revenue & Orders
        if (kpis.totalRevenue && kpis.totalOrders) {
            const aov = kpis.totalRevenue / kpis.totalOrders;
            insights.push(`* Calculated total sales revenue equals $${kpis.totalRevenue.toFixed(2)} generated across ${kpis.totalOrders} unique transactions, highlighting a strong Average Order Value (AOV) of $${aov.toFixed(2)} per shopping cart.`);
        }

        // Insight 3: Delivery Days
        if (kpis.avgDelivery) {
            insights.push(`* Delivery times currently average ${kpis.avgDelivery.toFixed(1)} days globally. Any target category exceeding this threshold should be flagged immediately to optimize logistics and customer satisfaction.`);
        }

        // Insight 4: Category distribution finding
        let catCol = Object.keys(schema).find(c => schema[c] === 'category');
        let revCol = Object.keys(schema).find(c => /revenue|sales|amount|price|total/i.test(c) && schema[c] === 'number');
        if (catCol && revCol) {
            const { labels, values } = getAggregatedData(catCol, revCol, 'bar');
            if (labels.length > 0) {
                // Find highest revenue category
                let maxIdx = 0;
                for (let i = 1; i < values.length; i++) {
                    if (values[i] > values[maxIdx]) maxIdx = i;
                }
                const share = (values[maxIdx] / values.reduce((a, b) => a + b, 0)) * 100;
                insights.push(`* Segment analysis shows ${labels[maxIdx]} leads other product groups by driving ${share.toFixed(1)}% of total sales revenue — consolidate marketing and supply chains around this high-performing vector.`);
            }
        } else {
            insights.push(`* Data patterns reveal strong clusters of recurring categories — consider introducing cohort segmentation parameters to capture localized trends.`);
        }

        return insights;
    }
}


// ==========================================
// DASHBOARD ORCHESTRATION PIPELINE
// ==========================================
async function executeDashboardPipeline() {
    resetAgentStatusPanel();
    
    const indicator = document.getElementById("console-status-indicator");
    if (indicator) indicator.className = "console-dot active";

    logToConsole("System", "Starting sequential multi-agent analysis pipeline...", "info");
    
    // Set Header link & date range in dashboard UI
    const isDemo = state.csvUrl === "Demo Source File";
    const sourceLink = document.getElementById("dash-source-link");
    if (isDemo || !state.csvUrl) {
        sourceLink.href = "#";
        sourceLink.style.pointerEvents = "none";
        sourceLink.style.opacity = "0.5";
    } else {
        sourceLink.href = state.csvUrl;
        sourceLink.style.pointerEvents = "auto";
        sourceLink.style.opacity = "1";
    }
    
    const dateRangeStr = (state.dateRange.min && state.dateRange.max)
        ? `${formatDateDDMMYYYY(state.dateRange.min)} to ${formatDateDDMMYYYY(state.dateRange.max)}`
        : "Dynamic Range";
    document.getElementById("dash-date-range").textContent = dateRangeStr;

    // 1. Loader (Already done in step 1, but we complete state representation)
    updateAgentStatus("loader", "complete");
    
    // 2. Explorer (Already done in step 1, complete state representation)
    updateAgentStatus("explorer", "complete");

    // 3. Architect (Already done in step 3, complete state representation)
    updateAgentStatus("architect", "complete");

    try {
        // 4. Run KPI Calculator Agent
        const kpiAgent = new KPICalculatorAgent();
        const kpis = kpiAgent.run(state.rawData, state.schema);

        // 5. Run Chart Renderer Agent
        const rendererAgent = new ChartRendererAgent();
        rendererAgent.run(state.rawData, state.schema, state.recommendations);

        // 6. Run Insight Generator Agent (Streams insights via Gemini API or mock fallback)
        const insightAgent = new InsightGeneratorAgent();
        await insightAgent.run(state.rawData, state.schema, kpis, state.recommendations, state.apiKey);

        logToConsole("System", "Sequential multi-agent orchestration completed successfully.", "success");

    } catch (err) {
        logToConsole("System", `Pipeline Exec Exception: ${err.message}`, "error");
        showToast("Orchestration pipeline execution encountered an error.", true);
    }
}

// Refresh Pipeline Button handler
async function handleRefreshPipeline() {
    logToConsole("System", "Refresh requested. Reloading dataset and rebuilding dashboard...", "info");
    
    const loader = new DataLoaderAgent();
    const explorer = new SchemaExplorerAgent();
    
    try {
        const isDemo = state.csvUrl === "Demo Source File";
        
        // Re-run Loader
        state.rawData = await loader.run(isDemo ? "" : state.csvUrl, isDemo);
        
        // Re-run Explorer
        explorer.run(state.rawData);
        
        // Re-run dashboard components
        await executeDashboardPipeline();
        showToast("Dashboard successfully refreshed!");
        
    } catch (e) {
        showToast(`Refresh failed: ${e.message}`, true);
    }
}
