window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    "id": "pb-m11-ai-incident-assistant",
    "type": "design",
    "diff": "H",
    "title": "Design an AI incident assistant with safe tool access for a 200-engineer org",
    "tags": [
      "ai-agents",
      "mcp",
      "incident-response",
      "security",
      "observability"
    ],
    "prompt": "Your company has 200 engineers, 3 Kubernetes clusters on AWS, Prometheus and Loki for observability, PagerDuty for paging and Slack for incident channels. Leadership wants an AI incident assistant: when a page fires it should gather context, post a summary and likely cause in the incident channel within 2 minutes, answer questions from responders, and eventually run approved remediation steps from runbooks. The security team is nervous about an AI with production access and about prompt injection from logs. Design the system, the access model and how you would roll it out and measure it.",
    "hints": [
      "Separate what the model decides from what your code allows. Where do credentials live and who approves writes?",
      "Think of each data source as a tool behind a server you control, with its own identity and scopes. MCP fits here.",
      "How will you know the assistant is helping, and how will you catch a regression when you change the model or prompt?",
      "Logs, alert annotations and Slack messages are all untrusted input."
    ],
    "solution": [
      {
        "h": "Requirements and scope",
        "p": [
          "Functional: on page, gather alert details, recent deploys, key metrics, error logs and similar past incidents, then post a summary with links and a ranked list of hypotheses within 2 minutes. Answer follow-up questions in the channel. Phase two: propose runbook steps and run them after human approval. Non-functional: no unapproved production change, every action auditable, data stays within approved model providers, cost bounded per incident, and the assistant must degrade gracefully (if it fails, paging and humans work exactly as today).",
          "Scale is modest: a few dozen incidents a week, 10 to 30 tool calls each, a handful of concurrent incidents at peak. The hard parts are safety, trust and quality, not throughput."
        ]
      },
      {
        "h": "High-level design",
        "p": [
          "An orchestrator service subscribes to PagerDuty webhooks and Slack events. For each incident it runs an agent loop against a model behind the company LLM gateway. The agent never holds credentials. It calls tools exposed by internal MCP servers, each owned by the platform team and deployed on Kubernetes with Streamable HTTP and SSO-based OAuth: k8s-readonly (get, describe, events, rollout history), prometheus (alerts and bounded PromQL), loki (bounded LogQL with time and size limits), deploys (recent CI/CD and Argo CD changes), and runbooks (resources for runbook pages and past postmortems).",
          "Write actions live in a separate remediation MCP server with a narrow catalogue: restart a deployment, scale within limits, roll back to the previous Argo CD revision, toggle a feature flag. Each write tool returns a proposed action, and a Slack approval button handled by the orchestrator (not the model) executes it under the approver's identity and scope."
        ],
        "list": [
          "Orchestrator: webhook intake, agent loop, step and token budgets, Slack posting, approval workflow, audit log.",
          "LLM gateway: provider keys, model routing and fallback, per-team budget, redaction, OpenTelemetry GenAI spans.",
          "MCP servers: one per system, own ServiceAccount or IAM role, scopes mapped to tools, rate limits.",
          "Audit store: append-only log of prompts, tool calls, arguments, results hash, approver and outcome."
        ]
      },
      {
        "h": "Access model and prompt injection defences",
        "p": [
          "Read tools run with dedicated read-only identities: a Kubernetes view role without Secrets, Prometheus and Loki read tokens scoped to non-sensitive tenants, IRSA or EKS Pod Identity roles with only describe and list. Tokens presented to MCP servers are audience-bound to that server, and servers never pass them downstream. Write tools require scope remediate:write, which only the orchestrator's approval path can obtain after a named on-call engineer clicks approve, and each action is limited to the incident's service namespace.",
          "Assume injected instructions will appear in logs and alert annotations. The system prompt labels tool output as untrusted data, but the real controls are structural: the model cannot reach a write without a human, cannot exfiltrate because tools have no arbitrary URL fetch, outputs are truncated and redacted for secrets before entering context, and Slack posts are rendered as plain text. Add a kill switch that disables all write tools and a per-incident cap on tool calls and tokens."
        ]
      },
      {
        "h": "Quality, evaluation and rollout",
        "p": [
          "Build a golden set from the last 6 to 12 months of postmortems: replay alerts against recorded tool outputs and score whether the assistant gathered the right evidence and named the real cause in its top three hypotheses. Run it in CI for any change to prompts, tools or model version. Include adversarial cases with injected instructions and requests for secrets.",
          "Roll out in phases: shadow mode (summaries posted to a private channel and compared with what responders found), then public read-only summaries for one team, then all teams, then approved remediation for two or three low-risk actions. Measure time to first useful summary, responder ratings on each summary, hypothesis accuracy against postmortems, MTTR trend, cost per incident and number of blocked unsafe actions."
        ]
      },
      {
        "h": "Failure modes and follow-ups",
        "list": [
          "Model provider down: gateway fails over to a second model; if all fail, post a plain context bundle (links to dashboards, deploys, logs) without AI analysis.",
          "Wrong confident answer: always show evidence links next to each hypothesis and label the summary as AI-generated; responders own the decision.",
          "Cost runaway: hard per-incident token budget at the gateway and step limit in the orchestrator.",
          "Data protection: restrict which providers can receive logs, redact PII and secrets at the MCP server layer, retain transcripts per policy.",
          "Follow-ups an interviewer may ask: multi-agent designs (usually unnecessary here), fine-tuning versus retrieval of postmortems (retrieval first), and on-prem models for regulated data."
        ],
        "p": [
          "The key message: the assistant speeds up humans during incidents, its power is defined by the tools and identities you give it, and every write goes through a person."
        ]
      }
    ]
  },
  {
    "id": "pb-m11-model-degrades-in-prod",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Model passed offline evaluation but degrades in production",
    "tags": [
      "mlops",
      "mlflow",
      "drift",
      "monitoring"
    ],
    "prompt": "A fraud model was retrained last week. Offline it scored 0.91 AUC on the holdout set versus 0.88 for the old champion, passed the evaluation gate and was promoted to the champion alias in MLflow. Since the rollout, the share of transactions flagged has dropped from 2.1% to 0.6%, chargebacks are rising and the fraud team says obvious fraud is getting through. Latency and error rates are normal and the serving pods are healthy. Find out why and fix it.",
    "hints": [
      "First prove which model version is actually serving and that it is the one that was evaluated.",
      "Compare the features the service sends at inference time with the features used in training for the same transactions.",
      "Check whether the holdout set could have leaked information from the future or from the label.",
      "Look at the prediction score distribution before and after the rollout."
    ],
    "solution": [
      {
        "h": "Confirm what is serving",
        "p": [
          "Healthy pods with bad outcomes means a data or model problem, not infrastructure. Start by confirming the deployed artifact. Check which version the champion alias points to, which version the serving pods actually loaded (logged at startup or exposed on a metadata endpoint), and that the artifact hash matches the one evaluated by the gate."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# Which version is champion, and what did the gate record?",
            "python -c \"from mlflow import MlflowClient as C; v=C().get_model_version_by_alias('fraud','champion'); print(v.version, v.run_id, v.tags)\"",
            "# What did the serving pods load? (assumes the server logs the resolved version)",
            "kubectl -n fraud logs deploy/fraud-model | grep -i 'loaded model'",
            "kubectl -n fraud get deploy fraud-model -o jsonpath='{.spec.template.spec.containers[0].env}'",
            "# Prediction score distribution before vs after rollout (from the predictions log table)",
            "# e.g. histogram_quantile over a fraud_score histogram exported by the service"
          ]
        }
      },
      {
        "h": "Look for training-serving skew",
        "p": [
          "Pull a sample of production requests with their logged features, recompute the same features with the offline training pipeline for the same transaction IDs, and diff them column by column. In this scenario, the new model added a feature amount_vs_30d_avg. The training job computed it in a batch SQL job using amounts in cents, while the online feature service computed it in dollars. Live values are 100 times smaller, so the model sees every transaction as unusually small and therefore low risk.",
          "Also compute drift scores (PSI) for the top features between training data and the last 7 days of live traffic. The skewed feature shows an extreme PSI while others are stable, which separates a pipeline bug from genuine change in customer behaviour."
        ],
        "code": {
          "lang": "python",
          "src": [
            "live = load_logged_features(days=3)               # features as served, with txn_id",
            "offline = compute_training_features(live.txn_id)  # same txns through the training pipeline",
            "for col in feature_columns:",
            "    diff = (live[col] - offline[col]).abs()",
            "    if (diff > 1e-6).mean() > 0.01:",
            "        print(col, \"mismatch rate\", (diff > 1e-6).mean(), \"ratio\", (live[col] / offline[col]).median())",
            "# amount_vs_30d_avg  mismatch rate 1.0  ratio 0.01   <- unit bug"
          ]
        }
      },
      {
        "h": "Check the evaluation itself",
        "p": [
          "A 0.03 AUC jump deserves suspicion. Check that the holdout was split by time (train on older data, evaluate on newer) rather than randomly, because random splits let near-duplicate transactions from the same fraud ring appear in both sets. Check that no feature uses information only known after the label (for example a field set by the chargeback process). Either problem inflates offline scores without helping in production."
        ]
      },
      {
        "h": "Fix and roll back",
        "list": [
          "Immediate: move the champion alias back to the previous version (client.set_registered_model_alias('fraud', 'champion', OLD)) and restart or let serving reload. Confirm flag rate returns to about 2%.",
          "Fix the root cause: compute the feature from one shared definition (a feature store such as Feast or a shared library used by both batch and online paths) and add a unit test with known values.",
          "Retrain on a time-based split, re-run the gate, then release through shadow mode comparing flag rates with the champion before any traffic shift."
        ],
        "p": [
          "Rolling back first limits the damage while the fix is made; aliases make that a one-line change."
        ]
      },
      {
        "h": "Prevention",
        "list": [
          "Add a skew check to the release pipeline: run the candidate on a sample of logged production features in shadow and compare the score distribution and flag rate with champion.",
          "Monitor flag rate, score distribution and per-feature PSI as Prometheus metrics with alerts on sustained change.",
          "Make the gate use a time-based holdout and record the data snapshot version with the result.",
          "Canary by traffic share with automatic rollback on business metrics, not only latency and errors."
        ],
        "p": [
          "The lesson for interviews: offline metrics only describe the data you evaluated on. Production can differ because of pipeline bugs (skew), changing behaviour (drift) or a flawed evaluation, and you need checks for all three."
        ]
      }
    ]
  },
  {
    "id": "pb-m11-prometheus-mcp-server",
    "type": "implement",
    "diff": "M",
    "title": "Implement a read-only Prometheus MCP server with two tools and tests",
    "tags": [
      "mcp",
      "python",
      "prometheus",
      "testing"
    ],
    "prompt": "The SRE team wants AI assistants to look at monitoring data without giving them direct Prometheus access. Implement an MCP server in Python with the official SDK that exposes exactly two read-only tools: list_firing_alerts (optional severity filter) and instant_query (a PromQL instant query). Results must be compact enough for a model (cap at 50 series), obviously expensive queries must be rejected, and errors must come back as tool errors rather than crashes. Provide pytest tests that run without a real Prometheus, and show how to smoke-test it with the MCP Inspector.",
    "hints": [
      "Use MCPServer from mcp.server and mark tools with ToolAnnotations(read_only_hint=True).",
      "Return pydantic models or typed lists so the SDK generates an output schema and structured results.",
      "httpx.MockTransport lets you fake Prometheus's HTTP API in tests; the SDK's Client can connect to the server object in-process.",
      "Prometheus endpoints: GET /api/v1/alerts and GET /api/v1/query?query=..."
    ],
    "solution": [
      {
        "h": "Approach",
        "p": [
          "Keep the server thin: one HTTP helper that talks to Prometheus with a timeout and turns API errors into exceptions, and two tools that validate input, call the helper and shape the result. Raising an exception inside a tool makes the SDK return an error result the model can read. A separate http() factory makes it trivial to inject a fake transport in tests. Only GET requests are used, and the server should run with a Prometheus token that can only read."
        ],
        "code": {
          "lang": "python",
          "src": [
            "\"\"\"prom_mcp.py: read-only Prometheus MCP server with two tools.\"\"\"",
            "import os",
            "import re",
            "",
            "import httpx",
            "from mcp.server import MCPServer",
            "from mcp.types import ToolAnnotations",
            "from pydantic import BaseModel",
            "",
            "PROM_URL = os.getenv(\"PROM_URL\", \"http://127.0.0.1:9090\")",
            "MAX_SERIES = 50",
            "READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)",
            "FORBIDDEN = re.compile(r\"\\{[^}]*=~\\\"\\.\\*\\\"[^}]*\\}|count_values|label_replace\")   # crude cost guard",
            "",
            "mcp = MCPServer(\"prometheus-readonly\",",
            "                instructions=\"Query Prometheus. Prefer list_firing_alerts first, then targeted queries.\")",
            "",
            "",
            "def http() -> httpx.Client:                       # replaced in tests",
            "    return httpx.Client(base_url=PROM_URL, timeout=10.0)",
            "",
            "",
            "def prom_get(path: str, params: dict | None = None) -> dict:",
            "    with http() as c:",
            "        r = c.get(path, params=params)",
            "        r.raise_for_status()",
            "        body = r.json()",
            "    if body.get(\"status\") != \"success\":",
            "        raise ValueError(f\"prometheus error: {body.get('error', 'unknown')}\")",
            "    return body[\"data\"]",
            ""
          ]
        }
      },
      {
        "h": "The two tools",
        "p": [
          "list_firing_alerts returns a short list of dicts. instant_query returns a pydantic model, so the SDK publishes an output schema and clients get structured content. The guard rejects long queries and a few patterns that are expensive or unbounded; in production you would also rely on Prometheus's own query timeout and sample limits."
        ],
        "code": {
          "lang": "python",
          "src": [
            "",
            "@mcp.tool(annotations=READ_ONLY)",
            "def list_firing_alerts(severity: str | None = None) -> list[dict]:",
            "    \"\"\"List currently firing alerts with name, severity, summary and labels. Optional severity filter.\"\"\"",
            "    alerts = [a for a in prom_get(\"/api/v1/alerts\")[\"alerts\"] if a[\"state\"] == \"firing\"]",
            "    if severity:",
            "        alerts = [a for a in alerts if a[\"labels\"].get(\"severity\") == severity]",
            "    return [{\"alert\": a[\"labels\"].get(\"alertname\"), \"severity\": a[\"labels\"].get(\"severity\"),",
            "             \"summary\": a.get(\"annotations\", {}).get(\"summary\", \"\"), \"labels\": a[\"labels\"],",
            "             \"since\": a.get(\"activeAt\")} for a in alerts]",
            "",
            "",
            "class Series(BaseModel):",
            "    labels: dict[str, str]",
            "    value: float",
            "",
            "",
            "class QueryResult(BaseModel):",
            "    truncated: bool",
            "    series: list[Series]",
            "",
            "",
            "@mcp.tool(annotations=READ_ONLY)",
            "def instant_query(promql: str) -> QueryResult:",
            "    \"\"\"Run an instant PromQL query. Returns up to 50 series as {labels, value}. Use aggregations",
            "    such as sum by (service) (rate(http_requests_total[5m])) to keep results small.\"\"\"",
            "    if len(promql) > 500 or FORBIDDEN.search(promql):",
            "        raise ValueError(\"query rejected: too long or too expensive\")",
            "    data = prom_get(\"/api/v1/query\", {\"query\": promql})",
            "    if data[\"resultType\"] != \"vector\":",
            "        raise ValueError(\"only instant vector queries are supported; aggregate your query\")",
            "    series = [Series(labels=s[\"metric\"], value=float(s[\"value\"][1])) for s in data[\"result\"]]",
            "    return QueryResult(truncated=len(series) > MAX_SERIES, series=series[:MAX_SERIES])",
            "",
            "",
            "if __name__ == \"__main__\":",
            "    mcp.run()"
          ]
        }
      },
      {
        "h": "Tests without Prometheus",
        "p": [
          "httpx.MockTransport routes requests to a function, so each test controls exactly what Prometheus returns. The SDK Client connects to the server object in memory, so tests cover schema generation, argument validation and error results through the real protocol path. Run with uv add --dev pytest anyio and uv run pytest -q."
        ],
        "code": {
          "lang": "python",
          "src": [
            "import httpx",
            "import pytest",
            "from mcp import Client",
            "",
            "import prom_mcp",
            "",
            "ALERTS = {\"status\": \"success\", \"data\": {\"alerts\": [",
            "    {\"state\": \"firing\", \"labels\": {\"alertname\": \"HighErrorRate\", \"severity\": \"page\", \"service\": \"checkout\"},",
            "     \"annotations\": {\"summary\": \"5xx above 5%\"}, \"activeAt\": \"2026-12-16T10:00:00Z\"},",
            "    {\"state\": \"pending\", \"labels\": {\"alertname\": \"DiskFilling\", \"severity\": \"ticket\"}, \"annotations\": {}},",
            "    {\"state\": \"firing\", \"labels\": {\"alertname\": \"CertExpiry\", \"severity\": \"ticket\"}, \"annotations\": {}}]}}",
            "VECTOR = {\"status\": \"success\", \"data\": {\"resultType\": \"vector\", \"result\": [",
            "    {\"metric\": {\"service\": f\"svc-{i}\"}, \"value\": [1765900000, str(i)]} for i in range(60)]}}",
            "",
            "",
            "def handler(request: httpx.Request) -> httpx.Response:",
            "    if request.url.path == \"/api/v1/alerts\":",
            "        return httpx.Response(200, json=ALERTS)",
            "    if request.url.path == \"/api/v1/query\":",
            "        assert request.method == \"GET\"               # read-only: never POST/DELETE",
            "        return httpx.Response(200, json=VECTOR)",
            "    return httpx.Response(404)",
            "",
            "",
            "@pytest.fixture(autouse=True)",
            "def fake_prometheus(monkeypatch):",
            "    transport = httpx.MockTransport(handler)",
            "    monkeypatch.setattr(prom_mcp, \"http\", lambda: httpx.Client(base_url=\"http://prom\", transport=transport))",
            "",
            "",
            "@pytest.mark.anyio",
            "async def test_tools_are_read_only():",
            "    async with Client(prom_mcp.mcp) as c:",
            "        tools = (await c.list_tools()).tools",
            "    assert {t.name for t in tools} == {\"list_firing_alerts\", \"instant_query\"}",
            "    assert all(t.annotations.read_only_hint for t in tools)",
            "",
            "",
            "@pytest.mark.anyio",
            "async def test_firing_alerts_filtered():",
            "    async with Client(prom_mcp.mcp) as c:",
            "        res = await c.call_tool(\"list_firing_alerts\", {\"severity\": \"page\"})",
            "    alerts = res.structured_content[\"result\"]",
            "    assert [a[\"alert\"] for a in alerts] == [\"HighErrorRate\"]",
            "",
            "",
            "@pytest.mark.anyio",
            "async def test_query_truncates_large_results():",
            "    async with Client(prom_mcp.mcp) as c:",
            "        res = await c.call_tool(\"instant_query\", {\"promql\": \"sum by (service) (up)\"})",
            "    out = res.structured_content",
            "    assert out[\"truncated\"] is True and len(out[\"series\"]) == 50",
            "",
            "",
            "@pytest.mark.anyio",
            "async def test_expensive_query_rejected():",
            "    async with Client(prom_mcp.mcp) as c:",
            "        res = await c.call_tool(\"instant_query\", {\"promql\": 'count_values(\"v\", up)'})",
            "    assert res.is_error"
          ]
        }
      },
      {
        "h": "Run and smoke-test",
        "p": [
          "Run a local Prometheus, start the server over stdio through the Inspector, and use the Inspector CLI in CI to assert the tool list. For a shared deployment, switch to Streamable HTTP, add the token verifier and AuthSettings from the mcp-servers lesson, and deploy behind TLS with a read-only Prometheus credential."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "docker run -d --name prom -p 9090:9090 prom/prometheus",
            "uv init prom-mcp && cd prom-mcp && uv add \"mcp[cli]\" httpx && uv add --dev pytest anyio",
            "# copy prom_mcp.py and test_prom_mcp.py, then:",
            "uv run pytest -q",
            "PROM_URL=http://127.0.0.1:9090 uv run mcp dev prom_mcp.py          # Inspector UI",
            "npx @modelcontextprotocol/inspector --cli uv run prom_mcp.py \\",
            "  --method tools/call --tool-name instant_query \\",
            "  --tool-args-json '{\"promql\":\"up\"}' --format json"
          ]
        }
      },
      {
        "h": "What reviewers look for",
        "p": [
          "A reviewer cares less about clever PromQL handling and more about whether the server is safe to hand to a model."
        ],
        "list": [
          "Exactly two tools, both marked read-only, with descriptions that tell the model when to use them.",
          "Bounded output (series cap, truncated flag) and bounded input (length and pattern guard, timeouts).",
          "Errors returned as tool errors, not crashes or stack traces with internal URLs.",
          "Tests that need no network and cover success, filtering, truncation and rejection.",
          "No credentials in code; PROM_URL and any token come from the environment."
        ]
      }
    ]
  }
]);
