window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m5",
  order: 5,
  title: "Operate and keep it running",
  blurb: "Shipping is half the job. This module teaches you to see what production is doing, set reliability targets, debug outages with a method, secure the whole delivery chain, and design systems that bend instead of break.",
  lessons: [
    {
      id: "observability",
      title: "Observability: metrics, logs, and traces",
      mins: 120,
      summary: "You will be able to instrument a service, scrape it with Prometheus, write the PromQL queries interviewers expect, and build dashboards and alerts that point at user pain rather than noise. You will also know how OpenTelemetry ties the three signals together and how to keep metric cardinality under control.",
      sections: [
        {
          h: "Monitoring tells you something is wrong; observability tells you why",
          p: [
            "Monitoring is checking known failure modes: is the disk full, is the service up. Observability is the ability to ask new questions about a system from the outside, using the data it already emits, without shipping new code. You need both. Known checks catch the common cases fast, and rich telemetry lets you debug the failure nobody predicted.",
            "The three classic signals are metrics, logs, and traces. Metrics are cheap numeric time series, great for dashboards and alerts. Logs are discrete events with detail, great for the specifics of one failure. Traces follow a single request across services, great for finding which hop is slow. Profiles are increasingly treated as a fourth signal for CPU and memory hot spots.",
            "The skill is knowing which signal answers which question. Use a metric to learn that p99 latency jumped at 14:02. Use a trace to learn that the extra time is spent in the payments call. Use that service's logs, filtered by the trace ID, to learn that a connection pool was exhausted."
          ],
          list: [
            "Metrics: aggregated, low cost per event, fixed dimensions, answer 'how much and how often'.",
            "Logs: high detail, high volume, expensive to store and search, answer 'what exactly happened'.",
            "Traces: causal path of one request, usually sampled, answer 'where did the time go'.",
            "Correlation is the payoff: the same trace ID in logs, exemplars on metrics, and spans in the tracing backend."
          ]
        },
        {
          h: "The Prometheus data model and pull-based scraping",
          p: [
            "Prometheus stores time series identified by a metric name plus a set of key-value labels. Every unique combination of labels is its own series. It pulls metrics by scraping an HTTP /metrics endpoint on each target at a fixed interval, usually 15 to 60 seconds, and finds targets through service discovery such as Kubernetes or a static list.",
            "There are four metric types. A counter only goes up and resets on restart, so you almost always wrap it in rate(). A gauge goes up and down, like memory in use or queue depth. A histogram counts observations into buckets so you can compute percentiles at query time and aggregate across instances. A summary computes quantiles in the client, which cannot be meaningfully aggregated across pods, so prefer histograms for latency.",
            "Pull has trade-offs. It makes it easy to tell when a target is down (the up metric goes to 0) and keeps the app simple. It struggles with short-lived batch jobs, which is why the Pushgateway exists for that narrow case. For long-term storage and global views, teams add Thanos, Cortex, Mimir, or a managed service, often fed by remote_write."
          ],
          code: {
            lang: "text",
            src: [
              "# What a scrape returns (exposition format)",
              "# HELP http_requests_total Total HTTP requests.",
              "# TYPE http_requests_total counter",
              "http_requests_total{method=\"GET\",route=\"/orders\",code=\"200\"} 18342",
              "http_requests_total{method=\"GET\",route=\"/orders\",code=\"500\"} 27",
              "# TYPE http_request_duration_seconds histogram",
              "http_request_duration_seconds_bucket{route=\"/orders\",le=\"0.1\"} 15020",
              "http_request_duration_seconds_bucket{route=\"/orders\",le=\"0.5\"} 18100",
              "http_request_duration_seconds_bucket{route=\"/orders\",le=\"+Inf\"} 18369",
              "http_request_duration_seconds_sum{route=\"/orders\"} 1730.4",
              "http_request_duration_seconds_count{route=\"/orders\"} 18369"
            ]
          }
        },
        {
          h: "PromQL you should be able to write on a whiteboard",
          p: [
            "Most real queries follow one shape: take a counter, compute a per-second rate over a window, then aggregate with sum by the labels you care about. The window should be at least four times the scrape interval so rate() has enough samples. Use rate() for dashboards and alerts; irate() only looks at the last two points and is jumpy.",
            "Error ratio is errors divided by total, both as rates. Latency percentiles come from histogram_quantile over summed bucket rates, and you must keep the le label in the sum by clause or the math breaks. Percentiles from histograms are estimates whose accuracy depends on bucket boundaries, so choose buckets around your SLO threshold."
          ],
          code: {
            lang: "promql",
            src: [
              "# Requests per second per route",
              "sum by (route) (rate(http_requests_total{job=\"api\"}[5m]))",
              "",
              "# 5xx error ratio across all pods",
              "sum(rate(http_requests_total{job=\"api\",code=~\"5..\"}[5m]))",
              "  / sum(rate(http_requests_total{job=\"api\"}[5m]))",
              "",
              "# p99 latency per route (keep le in the by clause)",
              "histogram_quantile(0.99,",
              "  sum by (le, route) (rate(http_request_duration_seconds_bucket{job=\"api\"}[5m])))",
              "",
              "# Targets that are down",
              "up == 0",
              "",
              "# Memory working set per pod vs its limit",
              "sum by (pod) (container_memory_working_set_bytes{container!=\"\"})",
              "  / sum by (pod) (kube_pod_container_resource_limits{resource=\"memory\"})",
              "",
              "# Disk predicted to fill within 4 hours",
              "predict_linear(node_filesystem_avail_bytes{fstype!=\"tmpfs\"}[6h], 4*3600) < 0"
            ]
          }
        },
        {
          h: "RED, USE, and the golden signals: what to put on a dashboard",
          p: [
            "Dashboards fail when they show everything. Use a method. RED is for request-driven services: Rate, Errors, Duration. USE is for resources like CPU, memory, disks, and network: Utilization, Saturation, Errors. Google's four golden signals (latency, traffic, errors, saturation) overlap with both and are a fine default.",
            "A good service dashboard has RED at the top, then dependencies (database, cache, downstream calls), then resources using USE. Grafana is the usual front end: it queries Prometheus, Loki, Tempo, and many other sources, supports template variables so one dashboard works for every service, and should be stored as JSON in Git or provisioned as code rather than clicked together by hand.",
            "Saturation is the signal people forget. CPU at 60 percent tells you little; a run queue that keeps growing, a full connection pool, or CPU throttling from a tight container limit tells you the resource is the bottleneck."
          ],
          list: [
            "RED per service: requests per second, error ratio, p50/p95/p99 latency.",
            "USE per resource: utilization percent, saturation (queue length, throttling, swap), error counts.",
            "Always split latency for successful and failed requests: fast failures can make p99 look great.",
            "Average latency hides pain. Use percentiles or, better, the fraction of requests under a threshold."
          ]
        },
        {
          h: "Logs and traces done right: structure, OpenTelemetry, sampling",
          p: [
            "Write logs as structured JSON with consistent field names: timestamp, level, service, message, trace_id, and request-specific fields. Structured logs can be filtered and aggregated; free text must be regex-parsed and breaks when someone edits a message. Log to stdout in containers and let the platform ship logs (Fluent Bit, Vector, or the OpenTelemetry Collector) to Loki, Elasticsearch/OpenSearch, or a vendor.",
            "OpenTelemetry (OTel) is the vendor-neutral standard for generating and shipping telemetry. It gives you SDKs and auto-instrumentation for most languages, a wire protocol (OTLP), and the Collector, which receives, processes, and exports data to any backend. Standardizing on OTel means you can switch backends without re-instrumenting code.",
            "Tracing relies on context propagation: each service passes the W3C traceparent header so spans join into one trace. Full tracing is expensive, so teams sample. Head sampling decides at the start (simple, cheap, but may drop the interesting failures). Tail sampling decides after the trace completes in the Collector, so you can keep all errors and slow requests while sampling the boring ones."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Minimal OpenTelemetry Collector pipeline",
              "receivers:",
              "  otlp:",
              "    protocols:",
              "      grpc: {}",
              "      http: {}",
              "processors:",
              "  memory_limiter: { check_interval: 1s, limit_percentage: 80 }",
              "  batch: {}",
              "exporters:",
              "  otlphttp/tempo: { endpoint: http://tempo:4318 }",
              "  prometheusremotewrite: { endpoint: http://prometheus:9090/api/v1/write }",
              "service:",
              "  pipelines:",
              "    traces:  { receivers: [otlp], processors: [memory_limiter, batch], exporters: [otlphttp/tempo] }",
              "    metrics: { receivers: [otlp], processors: [memory_limiter, batch], exporters: [prometheusremotewrite] }"
            ]
          }
        },
        {
          h: "Alert on symptoms, and keep cardinality in check",
          p: [
            "Page a human only when users are hurting or about to be: error ratio above target, latency SLO breaching, a certificate about to expire. High CPU on one node is a cause, not a symptom; put it on a dashboard or a low-priority ticket. Every page must be actionable, link to a runbook, and have a for: duration so blips do not wake people up. Alertmanager handles routing, grouping, inhibition, and silences.",
            "Cardinality is the number of unique series. It multiplies: 50 routes times 5 status codes times 200 pods is 50,000 series for one metric. Put a user ID, request ID, email, or raw URL path in a label and you can take down Prometheus. Keep labels bounded, normalize routes to templates like /orders/:id, and put unbounded values in logs or traces instead.",
            "Find offenders with the TSDB status page or by counting series per metric. Drop or relabel noisy labels at scrape time with metric_relabel_configs. In logging systems like Loki the same rule applies to stream labels: few, bounded labels, with detail in the log line."
          ],
          code: {
            lang: "yaml",
            src: [
              "groups:",
              "- name: api-symptoms",
              "  rules:",
              "  - alert: ApiHighErrorRatio",
              "    expr: |",
              "      sum(rate(http_requests_total{job=\"api\",code=~\"5..\"}[5m]))",
              "        / sum(rate(http_requests_total{job=\"api\"}[5m])) > 0.02",
              "    for: 10m",
              "    labels: { severity: page }",
              "    annotations:",
              "      summary: \"API 5xx ratio above 2% for 10 minutes\"",
              "      runbook_url: \"https://runbooks.example.com/api-errors\"",
              "",
              "# Which metrics have the most series?",
              "# topk(10, count by (__name__) ({__name__=~\".+\"}))"
            ]
          }
        }
      ],
      cheats: [
        ["rate(counter[5m])", "Per-second average increase over 5 minutes; handles counter resets."],
        ["sum by (label) (...)", "Aggregate series, keeping only the listed labels."],
        ["histogram_quantile(0.99, sum by (le) (rate(x_bucket[5m])))", "Estimated p99 from a histogram across all instances."],
        ["up == 0", "Scrape targets Prometheus cannot reach."],
        ["increase(x_total[1h])", "Total increase of a counter over the last hour."],
        ["predict_linear(g[6h], 14400)", "Linear forecast of a gauge 4 hours ahead; classic disk-fill alert."],
        ["RED", "Rate, Errors, Duration: dashboard method for request-driven services."],
        ["USE", "Utilization, Saturation, Errors: method for resources."],
        ["OTLP", "OpenTelemetry protocol for sending traces, metrics, and logs."],
        ["traceparent", "W3C header carrying trace ID and parent span ID between services."],
        ["Tail sampling", "Keep or drop a trace after it finishes, e.g. keep all errors."],
        ["Cardinality", "Number of unique label combinations; the main driver of TSDB cost."]
      ],
      lab: {
        goal: "Run Prometheus, node-exporter, and Grafana locally with Docker Compose, then write RED-style queries and a symptom alert.",
        steps: [
          "Create prometheus.yml with global scrape_interval: 15s and two scrape jobs: prometheus (localhost:9090) and node (node-exporter:9100).",
          "Create compose.yaml with services prom/prometheus (mount prometheus.yml to /etc/prometheus/prometheus.yml, port 9090), prom/node-exporter (port 9100), and grafana/grafana (port 3000). Run: docker compose up -d",
          "Open http://localhost:9090/targets and confirm both targets are UP. Run the query: sum by (handler) (rate(prometheus_http_requests_total[5m]))",
          "Compute p99 latency of Prometheus's own HTTP API: histogram_quantile(0.99, sum by (le) (rate(prometheus_http_request_duration_seconds_bucket[5m])))",
          "In Grafana (admin/admin), add Prometheus at http://prometheus:9090 as a data source and build a panel for node CPU: 1 - avg(rate(node_cpu_seconds_total{mode=\"idle\"}[5m]))",
          "Add a rules file with an alert on up == 0 for 1m, reference it under rule_files in prometheus.yml, then run: docker compose restart prometheus",
          "Stop node-exporter with docker compose stop node-exporter and watch the alert move from pending to firing on the /alerts page."
        ],
        check: "Both targets show UP, your PromQL panels draw lines in Grafana, and stopping node-exporter makes the TargetDown alert fire after about a minute."
      },
      interview: [
        {
          q: "What is the difference between monitoring and observability?",
          a: "Monitoring watches for known failure modes with predefined checks and dashboards. Observability is the property that lets you investigate unknown failures by slicing rich telemetry, mostly metrics, logs, and traces, without deploying new code. In practice you need monitoring for fast detection and observability for diagnosis. The cost of observability is data volume, so you balance detail against storage with sampling and careful label design."
        },
        {
          q: "Why should you use a histogram rather than a summary for latency in Prometheus?",
          a: "A summary computes quantiles inside each process, and you cannot average or add quantiles across pods to get a correct fleet-wide p99. A histogram exports bucket counters, which are summable, so histogram_quantile over the summed bucket rates gives a valid global estimate. The trade-off is that histogram accuracy depends on bucket boundaries, so you place buckets near your SLO threshold. Native histograms in newer Prometheus versions reduce that bucket-tuning pain."
        },
        {
          q: "Your Prometheus is running out of memory. What do you check?",
          a: "Almost always it is cardinality. I check the TSDB status page for the metrics and labels with the most series, or run topk on count by __name__. Typical culprits are labels holding user IDs, raw URL paths, pod names on high-churn workloads, or a new exporter. Fixes are dropping or relabeling labels with metric_relabel_configs, normalizing routes, moving unbounded data to logs or traces, and setting sample_limit per scrape job so one bad target cannot sink the server. If the volume is legitimate, I shard scraping or move to a horizontally scalable backend like Mimir or Thanos."
        },
        {
          q: "What should page someone at 3 a.m. and what should not?",
          a: "Page on user-facing symptoms that need a human now: SLO burn rate too high, the service returning errors, data loss risk, or something certain to break soon like a certificate expiring in hours. Do not page on causes such as high CPU on a node, a single pod restart, or a disk at 70 percent; those go to dashboards or tickets. Every page should be actionable, have a runbook, and be reviewed if it turns out to be noise. Too many pages cause alert fatigue, and that is how real incidents get missed."
        },
        {
          q: "How does distributed tracing work and how do you control its cost?",
          a: "Each service creates spans for its work and propagates the trace context, usually the W3C traceparent header, to downstream calls so all spans share one trace ID. A backend such as Tempo or Jaeger assembles them into a waterfall showing where time is spent. Cost is controlled with sampling: head sampling is cheap but random, while tail sampling in the OpenTelemetry Collector waits for the whole trace and keeps errors and slow requests. I also link traces to logs via trace_id and to metrics via exemplars so you can jump between signals."
        }
      ],
      quiz: [
        {
          q: "Which PromQL expression correctly gives the per-second request rate for a counter?",
          options: [
            "http_requests_total",
            "rate(http_requests_total[5m])",
            "avg(http_requests_total)",
            "delta(http_requests_total[5m])"
          ],
          answer: 1,
          why: "rate() computes the per-second increase of a counter and handles resets. The raw counter is a cumulative total, avg just averages those totals, and delta is meant for gauges."
        },
        {
          q: "Which label is most likely to cause a cardinality explosion?",
          options: [
            "status_code",
            "http_method",
            "region",
            "user_id"
          ],
          answer: 3,
          why: "user_id is unbounded and creates a new series for every user. Status codes, methods, and regions have a small, fixed set of values."
        },
        {
          q: "The USE method is best suited for analyzing what?",
          options: [
            "Resources such as CPU, disk, and network",
            "Request-driven microservices",
            "Business KPIs",
            "Log retention policies"
          ],
          answer: 0,
          why: "USE (Utilization, Saturation, Errors) targets resources. RED is the request-driven counterpart, and the other options are not what either method covers."
        },
        {
          q: "Why is tail sampling often preferred over head sampling for traces?",
          options: [
            "It uses less memory in the Collector",
            "It requires no context propagation",
            "It can keep all error and slow traces because the decision is made after the trace completes",
            "It samples at the client, so nothing is ever sent over the network"
          ],
          answer: 2,
          why: "Tail sampling sees the finished trace and can keep the interesting ones. It actually needs more Collector memory, still depends on propagation, and runs in the Collector, not the client."
        }
      ]
    },
    {
      id: "sre-practice",
      title: "SRE practice: SLOs, error budgets, and incidents",
      mins: 105,
      summary: "You will be able to define SLIs and SLOs for a service, turn them into an error budget and multi-window burn-rate alerts, and explain how the budget drives release decisions. You will also know how to run an incident with clear roles and write a blameless postmortem that leads to real fixes.",
      sections: [
        {
          h: "SLI, SLO, SLA: measure what users feel",
          p: [
            "A Service Level Indicator (SLI) is a measurement of user experience, best expressed as good events divided by valid events. Examples: the share of HTTP requests that return non-5xx in under 300 ms, or the share of batch jobs that finish within their window. Measure as close to the user as you can, such as at the load balancer or with synthetic probes, not just inside the app.",
            "A Service Level Objective (SLO) is a target for that SLI over a window, such as 99.9 percent of requests good over 30 rolling days. A Service Level Agreement (SLA) is a contract with consequences, usually money, and should be looser than the internal SLO so you have room to react before paying out.",
            "100 percent is the wrong target. Users cannot tell 99.99 from 100 because their own Wi-Fi and phones fail more often, and every extra nine costs much more in engineering and slows delivery. Pick the SLO that keeps users happy, then spend the rest on shipping features."
          ],
          list: [
            "Availability SLI: good requests (non-5xx) / all valid requests.",
            "Latency SLI: requests faster than a threshold / all valid requests.",
            "Freshness SLI (data pipelines): share of reads served data newer than N minutes.",
            "Exclude invalid events, like 4xx caused by bad client input, from the denominator deliberately and document it."
          ]
        },
        {
          h: "Error budgets turn reliability into a shared decision",
          p: [
            "The error budget is 1 minus the SLO. At 99.9 percent over 30 days, you may fail 0.1 percent of requests, or roughly 43 minutes of full downtime. That budget is meant to be spent on releases, experiments, and planned maintenance.",
            "The budget aligns product and operations. While budget remains, teams ship at full speed. When it is exhausted, an agreed policy kicks in: freeze risky launches, prioritize reliability work, or require extra review for changes. The policy must be written and signed off before it is needed, or it will be argued away during the first crisis.",
            "Budgets also stop over-engineering. If a service routinely uses 5 percent of its budget, you can afford to move faster or loosen expensive safeguards."
          ],
          code: {
            lang: "text",
            src: [
              "SLO      Budget   Allowed downtime per 30 days",
              "99%      1%       7h 12m",
              "99.5%    0.5%     3h 36m",
              "99.9%    0.1%     43m 12s",
              "99.95%   0.05%    21m 36s",
              "99.99%   0.01%    4m 19s",
              "",
              "Budget remaining = 1 - (bad events / (allowed bad fraction * total events))"
            ]
          }
        },
        {
          h: "Burn-rate alerts: page on how fast the budget is going",
          p: [
            "A burn rate of 1 means you will use exactly the whole budget by the end of the window. A burn rate of 14.4 on a 30-day, 99.9 percent SLO means you are erroring at 1.44 percent and will spend 2 percent of the monthly budget in one hour. That is worth a page; a slow burn of 1x is worth a ticket.",
            "Use multiple windows. A long window (1 hour) shows the problem is significant; a short window (5 minutes) confirms it is still happening, so the alert resets quickly after a fix. The common recipe from the Google SRE workbook is to page on 14.4x over 1h and 5m, page on 6x over 6h and 30m, and ticket on 1x over 3 days and 6h.",
            "This beats a static threshold alert because it scales with the SLO, catches both sharp outages and slow leaks, and directly answers the question an on-call engineer cares about: are we going to blow the objective?"
          ],
          code: {
            lang: "yaml",
            src: [
              "# Recording rules: error ratio over several windows",
              "groups:",
              "- name: slo-api",
              "  rules:",
              "  - record: slo:api_errors:ratio_rate5m",
              "    expr: sum(rate(http_requests_total{job=\"api\",code=~\"5..\"}[5m])) / sum(rate(http_requests_total{job=\"api\"}[5m]))",
              "  - record: slo:api_errors:ratio_rate1h",
              "    expr: sum(rate(http_requests_total{job=\"api\",code=~\"5..\"}[1h])) / sum(rate(http_requests_total{job=\"api\"}[1h]))",
              "  # Fast burn: 14.4x the 0.1% budget on both windows",
              "  - alert: ApiErrorBudgetFastBurn",
              "    expr: slo:api_errors:ratio_rate1h > (14.4 * 0.001) and slo:api_errors:ratio_rate5m > (14.4 * 0.001)",
              "    for: 2m",
              "    labels: { severity: page }",
              "    annotations:",
              "      summary: \"API burning error budget 14x faster than sustainable\""
            ]
          }
        },
        {
          h: "Toil and on-call: protect engineering time",
          p: [
            "Toil is manual, repetitive, automatable work that scales with traffic and has no lasting value: restarting a stuck worker by hand, rotating certificates manually, resizing disks on request. Some toil is unavoidable, but Google's guidance is to keep it under about half of an SRE's time and spend the rest on engineering that removes it.",
            "Healthy on-call has a sustainable load (a handful of pages per shift, not dozens), a primary and secondary, clear escalation paths, runbooks linked from every alert, and compensation or time off for out-of-hours work. Track pages per shift and time to acknowledge. If a rotation gets more than two or three real incidents per shift, that is a signal to fix the system, not to hire more people to absorb pain.",
            "Every page should be reviewed: was it actionable, was it urgent, could automation have handled it? Delete or demote alerts that fail those tests."
          ]
        },
        {
          h: "Incident command: roles, communication, mitigation first",
          p: [
            "When an incident is declared, assign roles quickly. The Incident Commander (IC) coordinates and makes decisions but does not debug. Operations or subject matter experts do the hands-on work. A communications lead updates stakeholders and the status page on a fixed cadence. A scribe keeps a timestamped log in the incident channel. On small teams one person may hold two roles, but the IC should not be heads-down in a terminal.",
            "Mitigate before you root-cause. Roll back the deploy, fail over to another region, disable the feature flag, or shed load first; investigate once users are no longer hurting. Declare early and with a severity level. It is cheaper to downgrade a false alarm than to discover 40 minutes in that nobody owned the response."
          ],
          list: [
            "SEV1: major user-facing outage or data loss; all hands, exec updates.",
            "SEV2: significant degradation or a key feature down; on-call plus owners.",
            "SEV3: minor impact or a workaround exists; business hours.",
            "Status updates every 15 to 30 minutes even if the update is 'still investigating'.",
            "Key metrics: time to detect (TTD), time to mitigate, time to resolve (MTTR)."
          ]
        },
        {
          h: "Blameless postmortems that actually change things",
          p: [
            "A postmortem is written after significant incidents to learn, not to punish. Blameless means you assume people acted reasonably with the information they had, and you ask why the system let a reasonable action cause harm. If a single command could delete production, the fix is a guardrail, not a reprimand. Blame makes people hide information, and hidden information repeats outages.",
            "A useful postmortem has a summary, impact in user terms and budget consumed, a timeline, contributing factors (usually several, not one root cause), what went well, where you got lucky, and action items. Action items need an owner, a priority, and a ticket, and should be tracked to completion. Share postmortems widely; they are among the best training material an organization has."
          ],
          list: [
            "Ask 'how did this make sense at the time?' instead of 'who did this?'.",
            "Separate detection, mitigation, and prevention action items.",
            "Prefer fixes that remove classes of failure (automation, guardrails) over 'be more careful'.",
            "Review open action items in a regular reliability meeting."
          ]
        }
      ],
      cheats: [
        ["SLI", "Measured ratio of good events to valid events, from the user's point of view."],
        ["SLO", "Target for an SLI over a window, e.g. 99.9% over 30 days."],
        ["SLA", "External contract with penalties; looser than the SLO."],
        ["Error budget", "1 - SLO; the amount of unreliability you are allowed to spend."],
        ["Burn rate", "How fast the budget is consumed relative to a steady pace; 1x empties it exactly at window end."],
        ["14.4x over 1h + 5m", "Fast-burn page: 2% of a 30-day budget gone in one hour."],
        ["6x over 6h + 30m", "Slower page: 5% of the budget gone in six hours."],
        ["Toil", "Manual, repetitive, automatable work that scales with load."],
        ["Incident Commander", "Coordinates the response, assigns roles, decides; does not debug."],
        ["MTTR", "Mean time to restore service; improved by fast rollback and good runbooks."],
        ["Blameless postmortem", "Review focused on system factors and fixes, not individual fault."]
      ],
      lab: {
        goal: "Define an SLO for a demo API, write burn-rate recording and alert rules, and validate them with promtool unit tests in Docker.",
        steps: [
          "Write slo.yml with recording rules for the 5m and 1h 5xx ratios of a metric named http_requests_total{job=\"api\"} and a fast-burn alert at 14.4 * 0.001 on both windows, as shown in the lesson.",
          "Check syntax: docker run --rm -v \"$PWD\":/w -w /w --entrypoint promtool prom/prometheus check rules slo.yml",
          "Write slo_test.yml with rule_files: [slo.yml], evaluation_interval: 1m, and input_series where total requests grow by 100 per minute and 5xx requests grow by 5 per minute for 2 hours (a 5% error ratio).",
          "In the test, add an alert_rule_test at eval_time: 70m expecting ApiErrorBudgetFastBurn to be firing with severity page.",
          "Run: docker run --rm -v \"$PWD\":/w -w /w --entrypoint promtool prom/prometheus test rules slo_test.yml",
          "Change the 5xx growth to 1 per minute (1%), rerun, and confirm the test now fails because 1% is below the 1.44% threshold. Adjust the expectation to no alerts and rerun.",
          "Write a one-page error budget policy: what happens at 50%, 75%, and 100% budget consumed, and who signs off."
        ],
        check: "promtool check rules reports SUCCESS, the 5% scenario fires the fast-burn alert, and the 1% scenario does not."
      },
      interview: [
        {
          q: "How would you choose an SLO for a new service?",
          a: "I start from user journeys and pick SLIs that reflect them, usually availability and latency measured at the edge. I look at historical performance to see what the service actually achieves, then set the SLO slightly below that, so it is achievable and still meaningful. I check dependencies, because a service cannot be more available than the things it hard-depends on. Then I agree the target and the error budget policy with product, and revisit it each quarter based on user complaints and budget usage."
        },
        {
          q: "Explain error budgets to a product manager.",
          a: "Our target is that 99.9 percent of requests work, so 0.1 percent are allowed to fail, which is about 43 minutes of downtime a month. That allowance is the budget, and we spend it on shipping changes, because every release carries some risk. While we have budget left, we ship as fast as we like. If we burn it, we agreed in advance to slow risky launches and fix reliability until it recovers, so the decision is data-driven rather than a debate between teams."
        },
        {
          q: "Why use multi-window burn-rate alerts instead of 'error rate above 1% for 5 minutes'?",
          a: "A fixed threshold is either too sensitive and pages on blips, or too lax and misses slow leaks that quietly drain the budget. Burn rate ties the alert to the SLO, so the threshold means 'we will miss the objective if this continues'. The long window ensures the problem is significant, and the short window ensures it is still happening, so the alert clears soon after mitigation. A separate low burn-rate rule over days creates a ticket for slow degradation."
        },
        {
          q: "You are paged for a major outage. Walk me through the first 15 minutes.",
          a: "Acknowledge, then confirm impact from the user-facing dashboards and SLO alerts. Declare an incident with a severity, open a channel, and take or assign Incident Commander, and get someone on communications. Check what changed recently: deploys, config pushes, feature flags, infrastructure events, because most outages follow a change. If a recent change lines up, roll it back immediately rather than debugging it live. Post a status update with known impact and the next update time, and keep a timeline as you go."
        },
        {
          q: "What makes a postmortem blameless and why does it matter?",
          a: "It assumes people made reasonable decisions with what they knew and focuses on the conditions that allowed a normal action to cause harm, like missing guardrails, confusing tooling, or poor alerting. It names actions, not culprits. This matters because blame makes people hide mistakes and context, which means the real contributing factors never surface and the incident repeats. The output should be owned, tracked action items that remove classes of failure."
        }
      ],
      quiz: [
        {
          q: "A service has a 99.9% availability SLO over 30 days. Roughly how much full downtime does the error budget allow?",
          options: [
            "4 minutes",
            "43 minutes",
            "7 hours",
            "3.6 days"
          ],
          answer: 1,
          why: "0.1% of 30 days is 43.2 minutes. 4 minutes is 99.99%, about 7 hours is 99%, and 3.6 days is far beyond any of these."
        },
        {
          q: "What should happen when a service exhausts its error budget, under a typical error budget policy?",
          options: [
            "The SLO is lowered to match reality",
            "Nothing, the budget resets next month",
            "The on-call engineer is replaced",
            "Risky releases are paused and reliability work is prioritized until the budget recovers"
          ],
          answer: 3,
          why: "The policy shifts effort to reliability. Silently lowering the SLO or ignoring it defeats the purpose, and punishing individuals contradicts blameless practice."
        },
        {
          q: "During an incident, what is the Incident Commander's main job?",
          options: [
            "Coordinate the response, assign roles, and make decisions",
            "Find the root cause personally",
            "Write the postmortem during the outage",
            "Handle customer support tickets"
          ],
          answer: 0,
          why: "The IC coordinates and decides. Debugging is done by responders, the postmortem comes after, and support is a separate function."
        },
        {
          q: "Which of these is the best example of toil?",
          options: [
            "Designing a new caching layer",
            "Writing a postmortem",
            "Manually restarting the same stuck worker every night",
            "Building an autoscaling policy"
          ],
          answer: 2,
          why: "Toil is manual, repetitive, and automatable with no lasting value. The other options are engineering or learning work with lasting benefit."
        }
      ]
    },
    {
      id: "troubleshooting-playbook",
      title: "A troubleshooting playbook for Linux, networks, and Kubernetes",
      mins: 135,
      summary: "You will be able to approach any outage with a repeatable method, run the right Linux and network triage commands in the first minutes, and diagnose the Kubernetes failures interviewers love: CrashLoopBackOff, ImagePullBackOff, Pending, OOMKilled, DNS failures, and 5xx at the load balancer. You will also handle full disks and high latency with confidence.",
      sections: [
        {
          h: "A method beats memorized commands",
          p: [
            "Under pressure people jump to their favourite theory. A method keeps you honest. First scope the impact: who is affected, since when, all users or some, one region or all. Then ask what changed, because most incidents follow a deploy, config change, certificate expiry, traffic spike, or dependency failure. Then form a hypothesis, test it with data, and narrow down layer by layer.",
            "Work outside in: from the user, to DNS, to the load balancer, to the service, to its dependencies, to the host. Or bottom up: is the host healthy, is the process running, is it listening, can it reach its dependencies. Either way, change one thing at a time and write down what you tried. In an interview, narrating this method clearly is often worth more than the right answer."
          ],
          list: [
            "1. Scope: impact, start time, blast radius.",
            "2. What changed? deploys, config, flags, certs, traffic, upstream status pages.",
            "3. Mitigate if possible: roll back, fail over, scale out, disable the feature.",
            "4. Hypothesize, test with data, narrow by layer.",
            "5. Fix, verify with the same signal that showed the problem, then document."
          ]
        },
        {
          h: "Linux triage in the first 60 seconds",
          p: [
            "On a suspect host, get the big picture fast: load and uptime, CPU breakdown, memory and swap, disk I/O, and errors in the kernel log. High load with idle CPU usually means processes are stuck in I/O wait. OOM killer messages in dmesg explain processes that vanished. A high steal percentage on a VM means a noisy neighbour on the hypervisor.",
            "For a specific process, check its state, open files, and what it is waiting on. strace shows system calls in real time; use it carefully in production because it slows the target."
          ],
          code: {
            lang: "bash",
            src: [
              "uptime                       # load averages vs CPU count",
              "dmesg -T | tail -50          # OOM kills, disk and NIC errors",
              "vmstat 1 5                   # r = run queue, wa = I/O wait, si/so = swapping",
              "mpstat -P ALL 1 3            # per-CPU usage, steal (st)",
              "iostat -xz 1 3               # %util and await per disk",
              "free -m                      # 'available' is what matters, not 'free'",
              "top -o %MEM                  # or htop; sort by memory",
              "pidstat 1 5                  # per-process CPU over time",
              "journalctl -u myapp --since '15 min ago' -p err",
              "systemctl status myapp",
              "",
              "# Disk full vs inodes full",
              "df -h; df -i",
              "du -xh / --max-depth=2 2>/dev/null | sort -h | tail",
              "lsof +L1                     # deleted files still held open (space not freed)"
            ]
          }
        },
        {
          h: "Network triage: DNS, ports, TLS, and the path",
          p: [
            "Split network problems by layer. Does the name resolve, and to what? Is anything listening on the port? Can you open a TCP connection? Does TLS negotiate with a valid certificate? Does the HTTP request succeed, and how long does each phase take? curl's write-out timings tell you whether time is spent in DNS, connect, TLS, or waiting for the first byte.",
            "Connection refused means nothing is listening, or a firewall actively rejected it. A timeout usually means packets are dropped: security groups, network ACLs, NetworkPolicy, or a route problem. Many TIME_WAIT or CLOSE_WAIT sockets point to connection handling bugs or pool exhaustion."
          ],
          code: {
            lang: "bash",
            src: [
              "dig +short api.example.com           # resolution; add @8.8.8.8 to compare resolvers",
              "ss -tlnp                             # listening TCP sockets and owning process",
              "ss -s                                # socket summary; watch TIME_WAIT/CLOSE_WAIT",
              "nc -vz db.internal 5432              # can we open the port?",
              "curl -sv https://api.example.com/healthz -o /dev/null",
              "curl -s -o /dev/null -w 'dns=%{time_namelookup} connect=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\\n' https://api.example.com/",
              "openssl s_client -connect api.example.com:443 -servername api.example.com < /dev/null | openssl x509 -noout -dates -subject",
              "mtr -rwc 20 api.example.com          # path, loss, and latency per hop",
              "tcpdump -i any -nn port 5432 -c 50   # last resort: see the packets"
            ]
          }
        },
        {
          h: "Kubernetes triage: describe, events, logs, previous",
          p: [
            "In Kubernetes, three commands solve most problems: kubectl get to see status, kubectl describe to see events and conditions, and kubectl logs (with --previous for the crashed container). Events expire after about an hour by default, so look early. The pod status tells you which branch of the playbook to follow.",
            "CrashLoopBackOff means the container starts and exits repeatedly, with growing back-off between restarts. Read the previous logs and the exit code: 1 is an app error, 137 is SIGKILL (often OOMKilled), 139 is a segfault, 143 is SIGTERM. Common causes are missing env vars or secrets, a bad command, failing dependencies at startup, or a liveness probe that kills a slow-starting app; use a startupProbe for slow starters.",
            "ImagePullBackOff or ErrImagePull means the kubelet cannot pull: a typo in the image or tag, a private registry without imagePullSecrets, missing IAM permissions for ECR or Artifact Registry, rate limits, or an architecture mismatch. Pending means the scheduler cannot place the pod: insufficient CPU or memory requests, node selectors or affinity that match nothing, taints without tolerations, or a PersistentVolumeClaim that cannot bind, often a zone mismatch.",
            "OOMKilled means the container exceeded its memory limit and the kernel killed it, shown as Last State: Terminated, Reason: OOMKilled, exit code 137. Compare usage to the limit, look for leaks, and for JVM or Node apps make sure heap settings respect the container limit. Raise the limit only after you understand the growth."
          ],
          code: {
            lang: "bash",
            src: [
              "kubectl get pods -n shop -o wide",
              "kubectl describe pod web-7d9c -n shop            # Events, Last State, exit code",
              "kubectl logs web-7d9c -n shop --previous         # logs from the crashed container",
              "kubectl get events -n shop --sort-by=.lastTimestamp",
              "kubectl top pod -n shop --containers             # needs metrics-server",
              "kubectl get pod web-7d9c -n shop -o jsonpath='{.status.containerStatuses[0].lastState}'",
              "",
              "# Pending: why can't it schedule?",
              "kubectl describe pod web-7d9c -n shop | grep -A5 Events",
              "kubectl describe nodes | grep -A8 'Allocated resources'",
              "kubectl get pvc -n shop",
              "",
              "# Debug a distroless pod with an ephemeral container",
              "kubectl debug -it web-7d9c -n shop --image=busybox:1.36 --target=web",
              "",
              "# Roll back fast if a deploy caused it",
              "kubectl rollout history deploy/web -n shop",
              "kubectl rollout undo deploy/web -n shop"
            ]
          }
        },
        {
          h: "DNS failures and 5xx at the load balancer",
          p: [
            "For DNS inside a cluster, test from a pod in the same namespace. If service names fail but IPs work, check that CoreDNS pods are healthy, look at their logs, and confirm the Service exists with endpoints. Remember the ndots:5 default: a short name like api is tried against several search domains first, which multiplies lookups; use fully qualified names ending in a dot for external hosts in hot paths. Intermittent DNS timeouts under load can come from conntrack races or CoreDNS being underscaled; NodeLocal DNSCache helps.",
            "5xx at the load balancer needs you to know who generated it. 502 means the LB got a bad or closed response from the backend: app crashes, keep-alive timeout on the app shorter than the LB idle timeout, or the pod being killed mid-request. 503 usually means no healthy targets: readiness probes failing, an empty Service selector, or all pods unready. 504 means the backend was too slow and the LB timed out. Check LB metrics and access logs, target health, Service endpoints, and app logs at the same timestamps.",
            "A classic cause of 502s during deploys is pods receiving traffic after they start shutting down. Fix it with a preStop sleep of a few seconds, a terminationGracePeriodSeconds longer than your longest request, an app that handles SIGTERM by draining, and readiness probes that fail before shutdown."
          ],
          code: {
            lang: "bash",
            src: [
              "# DNS from inside the cluster",
              "kubectl run dnstest -it --rm --image=busybox:1.36 --restart=Never -- nslookup api.shop.svc.cluster.local",
              "kubectl -n kube-system get pods -l k8s-app=kube-dns",
              "kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50",
              "",
              "# 503: does the Service have endpoints?",
              "kubectl get svc api -n shop -o wide",
              "kubectl get endpointslices -n shop -l kubernetes.io/service-name=api",
              "kubectl get pods -n shop -l app=api   # selector must match pod labels",
              "",
              "# Test the backend directly, bypassing the LB",
              "kubectl port-forward svc/api 8080:80 -n shop",
              "curl -i localhost:8080/healthz"
            ]
          }
        },
        {
          h: "Disk and inode exhaustion, and high latency",
          p: [
            "A full disk breaks things in odd ways: databases go read-only, logs stop, and writes fail with 'No space left on device'. If df -h shows free space but writes still fail, check df -i; millions of tiny files (session files, cache shards, mail queues) can exhaust inodes. If you deleted a big log but space did not return, a process still holds it open; lsof +L1 finds it, and restarting or truncating the file frees the space. On Kubernetes nodes, disk pressure triggers image garbage collection and pod eviction; check container logs, unused images, and emptyDir volumes.",
            "For high latency, first find where the time is spent. Compare p50 and p99: if only the tail is slow, suspect contention, garbage collection pauses, a slow dependency on some requests, or noisy neighbours. Use traces to find the slow span. Then check saturation in that component: connection pool waits, database lock waits and slow query logs, CPU throttling from container limits (container_cpu_cfs_throttled_periods_total), thread pool queues, and retries that amplify load.",
            "Latency often rises before errors do. A dependency that slows from 20 ms to 2 s will exhaust your thread or connection pool and turn into an outage. That is why timeouts matter, which the next lesson covers."
          ],
          list: [
            "df -i at 100% with space free: find the directory with the most files using find /var -xdev -type f | cut -d/ -f2-3 | sort | uniq -c | sort -n | tail.",
            "Space not freed after delete: lsof +L1, then restart the process or truncate via /proc/PID/fd/N.",
            "Prevent it: log rotation, retention limits, and a predict_linear disk alert.",
            "Latency: p50 vs p99, trace the slow span, check pools, locks, throttling, GC, and retries."
          ]
        }
      ],
      cheats: [
        ["kubectl logs POD --previous", "Logs of the last crashed container instance."],
        ["kubectl describe pod POD", "Events, conditions, last state, and exit code."],
        ["kubectl get events --sort-by=.lastTimestamp", "Recent cluster events in time order."],
        ["kubectl debug -it POD --image=busybox --target=C", "Attach an ephemeral debug container sharing the process namespace."],
        ["Exit code 137", "SIGKILL, often OOMKilled or a liveness kill after the grace period."],
        ["502 / 503 / 504", "Bad backend response / no healthy backend / backend too slow."],
        ["df -i", "Inode usage; full inodes block writes even with free space."],
        ["lsof +L1", "Deleted files still held open by a process."],
        ["vmstat 1", "Run queue, memory, swap, and I/O wait at a glance."],
        ["ss -tlnp", "Which process listens on which TCP port."],
        ["curl -w timings", "Split request time into DNS, connect, TLS, and time to first byte."],
        ["kubectl rollout undo deploy/X", "Fast rollback to the previous ReplicaSet."]
      ],
      lab: {
        goal: "Break a kind cluster in five common ways and diagnose each one using only kubectl and the playbook.",
        steps: [
          "Create a cluster: kind create cluster --name triage, then kubectl create namespace lab",
          "ImagePullBackOff: kubectl -n lab create deployment badimg --image=nginx:does-not-exist. Run kubectl -n lab describe pod -l app=badimg and find the pull error in Events. Fix with kubectl -n lab set image deploy/badimg nginx=nginx:1.27",
          "CrashLoopBackOff: kubectl -n lab create deployment crash --image=busybox:1.36 -- sh -c 'echo missing DB_URL; exit 1'. Use kubectl -n lab logs deploy/crash --previous and read the exit code in describe.",
          "OOMKilled: apply a pod using image polinux/stress with args --vm 1 --vm-bytes 250M --vm-hang 1 and a memory limit of 128Mi. Confirm Reason: OOMKilled and exit code 137 in describe.",
          "Pending: kubectl -n lab create deployment big --image=nginx:1.27, then kubectl -n lab set resources deploy/big --requests=cpu=64,memory=1Ti. Read the FailedScheduling event explaining insufficient resources.",
          "503 with no endpoints: kubectl -n lab create deployment web --image=nginx:1.27, expose it with kubectl -n lab expose deploy/web --port 80, then patch the Service selector to app=wrong. Check kubectl -n lab get endpointslices and test via port-forward.",
          "Clean up with kind delete cluster --name triage, then write down for each failure the first command that pointed at the cause."
        ],
        check: "For each of the five failures you can name the status, the exact command that revealed the cause, and the fix, and each workload returns to Running or serving traffic after the fix."
      },
      interview: [
        {
          q: "A pod is in CrashLoopBackOff after a deploy. How do you debug it?",
          a: "I start with kubectl describe pod to get the last state, exit code, and events, then kubectl logs --previous to see why the last instance died. Exit code 1 points to an application error such as a missing environment variable or a failed dependency connection; 137 points to OOMKilled or a liveness probe kill. I compare the new deployment spec with the previous revision for changed config, secrets, or commands. If users are affected, I roll back with kubectl rollout undo first and debug the new version separately, possibly with kubectl debug or by overriding the command to sleep."
        },
        {
          q: "Users are seeing 502 errors from the load balancer during every deployment. What is going on?",
          a: "Most likely pods are being removed while still receiving or serving traffic. When a pod terminates, endpoint removal and SIGTERM happen in parallel, so the LB can still route to a pod that is shutting down. I would add a preStop hook that sleeps a few seconds, make the app handle SIGTERM by finishing in-flight requests, and set terminationGracePeriodSeconds above the longest request. I would also check the app's keep-alive timeout is longer than the LB idle timeout, and that readiness probes and maxUnavailable in the rollout strategy keep enough capacity."
        },
        {
          q: "df shows 40% free but the application says 'No space left on device'. Why?",
          a: "The usual reason is inode exhaustion: the filesystem has free blocks but no free inodes, typically from millions of small files. I confirm with df -i, then find the directory with the most files and clean it up and fix whatever is creating them. Other possibilities are a quota on the user or project, or a different mount point being full than the one I checked. For space not being freed after deleting a file, lsof +L1 shows processes holding deleted files open."
        },
        {
          q: "A service's p99 latency doubled but p50 is unchanged. Where do you look?",
          a: "A tail-only regression means some requests hit a slow path. I would use traces to find which span dominates the slow requests, and check whether it is tied to a particular endpoint, tenant, pod, or node. Then I look at saturation: connection pool waits, database lock contention, GC pauses, CPU throttling from container limits, and retries. I also check recent changes, such as a new query, a cache with lower hit rate, or a dependency that got slower."
        },
        {
          q: "Pods in one namespace intermittently fail to resolve external hostnames. How do you approach it?",
          a: "I reproduce from a debug pod in that namespace with nslookup or dig and check timing, then look at CoreDNS pod health, logs, CPU, and whether it is being throttled. I check the pod's resolv.conf: ndots:5 makes external names go through several search domains first, multiplying queries. Intermittent five-second timeouts are often conntrack races on UDP, which NodeLocal DNSCache or using TCP can fix. I also verify any NetworkPolicy allows egress to kube-dns on UDP and TCP 53."
        }
      ],
      quiz: [
        {
          q: "A container shows Last State: Terminated, exit code 137. What is the most likely cause?",
          options: [
            "The image could not be pulled",
            "The application exited normally",
            "The container was killed with SIGKILL, often for exceeding its memory limit",
            "The pod could not be scheduled"
          ],
          answer: 2,
          why: "137 is 128 + 9, meaning SIGKILL, commonly from the OOM killer. Pull failures and scheduling failures happen before the container runs, and a normal exit is 0."
        },
        {
          q: "A pod stays Pending with event 'didn't match Pod's node affinity/selector'. What do you check first?",
          options: [
            "The pod's nodeSelector or affinity rules against the actual node labels",
            "The application logs",
            "The image tag",
            "The liveness probe"
          ],
          answer: 0,
          why: "The scheduler is telling you no node has the required labels. The container never started, so logs, image, and probes are not involved yet."
        },
        {
          q: "The load balancer returns 503 and the Service has zero endpoints. Which is a likely cause?",
          options: [
            "The backend is responding too slowly",
            "The TLS certificate expired",
            "DNS TTL is too long",
            "The Service selector does not match the pod labels, or all pods are failing readiness"
          ],
          answer: 3,
          why: "No endpoints means no ready pods match the selector. Slow backends cause 504, expired certificates cause TLS errors, and DNS TTL does not affect endpoints."
        },
        {
          q: "You deleted a 20 GB log file but df shows no space was freed. Why?",
          options: [
            "The filesystem needs fsck",
            "A running process still holds the file open",
            "Inodes are exhausted",
            "df caches results for an hour"
          ],
          answer: 1,
          why: "Space is released only when the last open handle closes. lsof +L1 finds it. fsck and inode exhaustion are unrelated, and df does not cache."
        }
      ]
    },
    {
      id: "devsecops",
      title: "Security and DevSecOps across the delivery chain",
      mins: 120,
      summary: "You will be able to build security checks into a pipeline without crippling it: SAST, SCA, secret scanning, container and IaC scanning, and DAST. You will also be able to generate SBOMs, sign and verify images with cosign, manage secrets properly, and enforce least privilege and policy as code in Kubernetes.",
      sections: [
        {
          h: "Shift left, but also shield right",
          p: [
            "Shift-left means finding security problems as early as possible: in the editor, in pre-commit hooks, and in pull request checks, where a fix costs minutes rather than an incident. It also means developers own security of their code, with a security team providing tools, paved roads, and guidance rather than acting as a final gate.",
            "Shifting left is not enough on its own. New CVEs are published against images that were clean when you built them, and attackers target runtime. So you also scan continuously in registries and clusters, enforce policy at admission, and detect anomalies at runtime with tools like Falco. Think of it as security checks at every stage, tuned to be fast and low-noise so people do not learn to ignore them.",
            "Noise is the main failure mode. If a scanner fails every build on low-severity issues with no fix available, teams will disable it. Fail on high or critical findings with a fix available, report the rest, and give a clear exception process with expiry dates."
          ]
        },
        {
          h: "The scanner family: SAST, SCA, secrets, IaC, containers, DAST",
          p: [
            "Each scanner catches a different class of issue, at a different stage. Learn what each one is for and its blind spots. SAST reads source without running it and finds patterns like SQL injection or unsafe deserialization, with false positives. SCA checks your dependencies against vulnerability databases and licences. DAST attacks a running app from the outside and finds real exploitable issues, but late and with less precision about where in the code.",
            "Container scanning checks OS packages and language libraries inside the image; the smallest fix is usually a smaller base image like distroless or a minimal Alpine/Wolfi image, rebuilt often. IaC scanning catches misconfigurations before they exist, like a public S3 bucket or a security group open to 0.0.0.0/0 on SSH."
          ],
          list: [
            "SAST: Semgrep, CodeQL, SonarQube. Runs on every PR.",
            "SCA: Dependabot, Renovate, Snyk, OSV-Scanner, Trivy. Runs on PR and on schedule.",
            "Secret scanning: gitleaks, trufflehog, GitHub push protection. Pre-commit and server side.",
            "Container scanning: Trivy, Grype. Runs at build and continuously in the registry.",
            "IaC scanning: Checkov, Trivy config, tfsec (now part of Trivy), KICS. Runs on PR.",
            "DAST: OWASP ZAP, Burp. Runs against staging after deploy."
          ],
          code: {
            lang: "yaml",
            src: [
              "# GitHub Actions: security checks on every PR",
              "jobs:",
              "  security:",
              "    runs-on: ubuntu-latest",
              "    permissions: { contents: read, security-events: write }",
              "    steps:",
              "      - uses: actions/checkout@v4",
              "        with: { fetch-depth: 0 }",
              "      - name: Secrets",
              "        uses: gitleaks/gitleaks-action@v2",
              "        env: { GITHUB_TOKEN: \"${{ secrets.GITHUB_TOKEN }}\" }",
              "      - name: IaC and filesystem scan",
              "        uses: aquasecurity/trivy-action@0.28.0",
              "        with: { scan-type: config, scan-ref: ., severity: HIGH,CRITICAL, exit-code: \"1\" }",
              "      - name: Build image",
              "        run: docker build -t app:${{ github.sha }} .",
              "      - name: Image scan (fail on fixable high/critical)",
              "        uses: aquasecurity/trivy-action@0.28.0",
              "        with: { image-ref: \"app:${{ github.sha }}\", severity: HIGH,CRITICAL, ignore-unfixed: true, exit-code: \"1\" }"
            ]
          }
        },
        {
          h: "Secrets management: never in Git, short-lived when possible",
          p: [
            "Secrets do not belong in source code, images, or plain environment files in a repo. Once committed, assume a secret is leaked forever even after deletion, because Git history and forks keep it; rotate it immediately. Store secrets in a manager such as HashiCorp Vault, AWS Secrets Manager, GCP Secret Manager, or Azure Key Vault, with access controlled by identity and audited.",
            "Kubernetes Secrets are only base64-encoded by default. Enable encryption at rest for etcd with a KMS provider, limit RBAC on secrets tightly, and prefer syncing from an external manager with the External Secrets Operator or the Secrets Store CSI driver. For GitOps, Sealed Secrets or SOPS let you commit encrypted values.",
            "The best secret is one that does not exist. Use workload identity instead of static keys: OIDC federation from GitHub Actions to AWS, GCP, or Azure gives CI short-lived credentials with no stored keys, and IRSA or EKS Pod Identity, GKE Workload Identity, and Azure Workload Identity do the same for pods. Vault dynamic secrets can issue database credentials that expire in an hour."
          ],
          code: {
            lang: "yaml",
            src: [
              "# GitHub Actions to AWS with OIDC: no long-lived keys stored",
              "permissions:",
              "  id-token: write",
              "  contents: read",
              "steps:",
              "  - uses: aws-actions/configure-aws-credentials@v4",
              "    with:",
              "      role-to-assume: arn:aws:iam::123456789012:role/gha-deploy",
              "      aws-region: eu-west-1",
              "# The role's trust policy restricts token.actions.githubusercontent.com:sub",
              "# to repo:my-org/my-repo:ref:refs/heads/main"
            ]
          }
        },
        {
          h: "Supply chain security: SBOMs, signing, provenance",
          p: [
            "Supply chain attacks target what you build from and how you build it: a compromised dependency, a typosquatted package, a poisoned build system, or a swapped image in a registry. Defences are knowing what is inside your artifacts, proving who built them and how, and refusing to run anything that cannot prove it.",
            "An SBOM (software bill of materials) lists every component and version in an artifact, in SPDX or CycloneDX format. Generate it at build time with Syft or Trivy and store it with the image, so when the next big CVE lands you can answer 'are we affected?' in minutes. Pin dependencies with lockfiles and pin base images and CI actions by digest or full commit SHA.",
            "Sigstore's cosign signs container images and attestations. Keyless signing uses a short-lived certificate tied to the CI workload's OIDC identity and records it in the Rekor transparency log, so there are no signing keys to steal. SLSA provenance attests how and where an artifact was built. At deploy time, an admission policy verifies the signature and identity before the pod is allowed to run."
          ],
          code: {
            lang: "bash",
            src: [
              "# Generate an SBOM for an image",
              "syft registry.example.com/app@sha256:abc123 -o spdx-json > sbom.spdx.json",
              "",
              "# Scan the SBOM for known vulnerabilities",
              "grype sbom:./sbom.spdx.json --fail-on high",
              "",
              "# Keyless sign in CI (uses the job's OIDC token), always by digest",
              "cosign sign --yes registry.example.com/app@sha256:abc123",
              "cosign attest --yes --type spdxjson --predicate sbom.spdx.json registry.example.com/app@sha256:abc123",
              "",
              "# Verify: who signed it and from which issuer",
              "cosign verify registry.example.com/app@sha256:abc123 \\",
              "  --certificate-identity-regexp '^https://github.com/my-org/app/' \\",
              "  --certificate-oidc-issuer https://token.actions.githubusercontent.com"
            ]
          }
        },
        {
          h: "Least privilege and network segmentation",
          p: [
            "Least privilege means every identity gets only the permissions it needs, for only as long as it needs them. In cloud IAM, scope actions and resources tightly, avoid wildcards, use roles instead of users with keys, and require MFA and short sessions for humans. In Kubernetes, use namespace-scoped Roles rather than ClusterRoles, give each workload its own ServiceAccount, and set automountServiceAccountToken: false where the pod does not call the API.",
            "Harden pods themselves: run as non-root, use a read-only root filesystem, drop all Linux capabilities, disable privilege escalation, and apply the RuntimeDefault seccomp profile. Pod Security Admission with the restricted profile enforces most of this per namespace.",
            "Segment the network so one compromised pod cannot reach everything. Kubernetes allows all pod-to-pod traffic by default. Start each namespace with a default-deny NetworkPolicy and allow only required flows, remembering DNS egress. Your CNI must enforce NetworkPolicy (Calico and Cilium do). In the cloud, use private subnets, tight security groups, and private endpoints for managed services."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: networking.k8s.io/v1",
              "kind: NetworkPolicy",
              "metadata: { name: default-deny, namespace: shop }",
              "spec:",
              "  podSelector: {}",
              "  policyTypes: [Ingress, Egress]",
              "---",
              "apiVersion: networking.k8s.io/v1",
              "kind: NetworkPolicy",
              "metadata: { name: api-from-web, namespace: shop }",
              "spec:",
              "  podSelector: { matchLabels: { app: api } }",
              "  policyTypes: [Ingress]",
              "  ingress:",
              "  - from: [ { podSelector: { matchLabels: { app: web } } } ]",
              "    ports: [ { protocol: TCP, port: 8080 } ]",
              "# Remember a separate egress rule allowing UDP/TCP 53 to kube-dns"
            ]
          }
        },
        {
          h: "Policy as code with OPA Gatekeeper and Kyverno",
          p: [
            "Policy as code writes rules like 'no privileged containers' or 'images must come from our registry and be signed' as versioned, testable code, enforced automatically instead of by review checklists. In Kubernetes, policies run as admission controllers that validate, mutate, or reject resources before they are stored.",
            "OPA Gatekeeper uses the Rego language and is general purpose: the same OPA engine can check Terraform plans with Conftest or authorize API calls. Kyverno uses plain Kubernetes YAML, is easier for platform teams to adopt, and has built-in image signature verification and resource generation. Kubernetes also has built-in ValidatingAdmissionPolicy using CEL for simple rules without an extra controller.",
            "Roll policies out in audit mode first, review the violations, fix workloads, then switch to enforce. Run the same policies in CI against manifests so developers learn about violations in their pull request, not at deploy time."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: kyverno.io/v1",
              "kind: ClusterPolicy",
              "metadata: { name: require-signed-images }",
              "spec:",
              "  validationFailureAction: Enforce   # start with Audit",
              "  webhookTimeoutSeconds: 15",
              "  rules:",
              "  - name: verify-cosign-keyless",
              "    match: { any: [ { resources: { kinds: [Pod] } } ] }",
              "    verifyImages:",
              "    - imageReferences: [\"registry.example.com/*\"]",
              "      attestors:",
              "      - entries:",
              "        - keyless:",
              "            subject: \"https://github.com/my-org/*\"",
              "            issuer: \"https://token.actions.githubusercontent.com\""
            ]
          }
        }
      ],
      cheats: [
        ["SAST", "Static analysis of source code for insecure patterns."],
        ["SCA", "Checks third-party dependencies for known CVEs and licence issues."],
        ["DAST", "Tests a running application from the outside, like an attacker."],
        ["trivy image IMG", "Scan an image's OS packages and libraries for vulnerabilities."],
        ["trivy config DIR", "Scan Terraform, Kubernetes, and Dockerfiles for misconfigurations."],
        ["gitleaks detect", "Find secrets committed in a Git repository."],
        ["syft IMG -o spdx-json", "Generate an SBOM for an image."],
        ["cosign sign / verify", "Sign an image by digest and verify signer identity."],
        ["OIDC federation", "CI or pods get short-lived cloud credentials without stored keys."],
        ["Default-deny NetworkPolicy", "Block all pod traffic, then allow only required flows."],
        ["Kyverno / Gatekeeper", "Admission controllers enforcing policy as code (YAML / Rego)."],
        ["Pod Security Admission restricted", "Built-in profile enforcing non-root, no privilege escalation, dropped capabilities."]
      ],
      lab: {
        goal: "Scan, SBOM, sign, and verify a container image locally using Trivy, Syft, and cosign with a local registry.",
        steps: [
          "Start a local registry: docker run -d -p 5000:5000 --name registry registry:2",
          "Build and push an image on an old base so it has findings: write a Dockerfile FROM python:3.8-slim with a simple CMD, then docker build -t localhost:5000/demo:1 . and docker push localhost:5000/demo:1",
          "Scan it: docker run --rm aquasec/trivy:latest image --severity HIGH,CRITICAL --ignore-unfixed localhost:5000/demo:1 (on Docker Desktop use host.docker.internal:5000 and add --insecure). Switch the base to a current slim or distroless image, rebuild, and compare the counts.",
          "Generate an SBOM: syft localhost:5000/demo:1 -o cyclonedx-json > sbom.json and look up which version of openssl or libc is inside.",
          "Sign with a key pair (keyless needs an OIDC identity): cosign generate-key-pair, get the digest with docker buildx imagetools inspect localhost:5000/demo:1, then cosign sign --key cosign.key localhost:5000/demo@sha256:DIGEST",
          "Verify: cosign verify --key cosign.pub localhost:5000/demo@sha256:DIGEST. Then push a new unsigned tag and confirm verification of that digest fails.",
          "Scan for secrets: create a file with a fake AWS-style key, commit it in a scratch repo, and run gitleaks detect --source . to see it caught."
        ],
        check: "Trivy shows fewer findings after the base image change, the SBOM lists packages, cosign verify succeeds for the signed digest and fails for the unsigned one, and gitleaks reports the planted secret."
      },
      interview: [
        {
          q: "How would you add security to a CI/CD pipeline without slowing developers down?",
          a: "I would put fast checks in the pull request: secret scanning, SAST with a tuned ruleset, dependency scanning, and IaC scanning, running in parallel and failing only on high or critical issues that have a fix. Image scanning and SBOM generation happen at build, and signing happens on merge. Slower checks like DAST run against staging after deploy, and continuous registry and cluster scanning catch new CVEs. The key is low noise, clear ownership, results shown inline in the PR, and a time-boxed exception process, otherwise teams disable the tools."
        },
        {
          q: "A developer committed an AWS access key to a public repository. What do you do?",
          a: "Treat it as compromised immediately: deactivate and delete the key, then check CloudTrail for any activity using it and contain anything suspicious. Removing it from Git history is cleanup, not remediation, because bots scrape public repos within minutes. Then fix the root cause: move that workload to a role with OIDC federation or instance or pod identity so no static key is needed, add pre-commit and server-side secret scanning with push protection, and review why a long-lived key existed in the first place."
        },
        {
          q: "What is an SBOM and why does it matter?",
          a: "A software bill of materials is a machine-readable inventory of every component and version in an artifact, typically SPDX or CycloneDX. It matters most when a new critical vulnerability is announced: instead of rebuilding and rescanning everything, you query your stored SBOMs to find exactly which images and services include the affected version. It also supports licence compliance and is increasingly required by customers and regulators. It is only useful if it is generated automatically at build time and stored alongside the artifact, ideally as a signed attestation."
        },
        {
          q: "How do you ensure only trusted images run in your Kubernetes cluster?",
          a: "Build in CI from pinned bases, scan, and sign each image by digest with cosign, ideally keyless so the signature is tied to the pipeline's identity. Then enforce at admission with Kyverno verifyImages or Sigstore policy-controller: images must come from our registry, be referenced by digest, and carry a valid signature from our CI identity. I would also add attestations for SBOM and provenance and require them. Roll out in audit mode first, and keep a break-glass procedure for emergencies."
        },
        {
          q: "Kubernetes Secrets are 'just base64'. How do you handle secrets safely in a cluster?",
          a: "First, enable encryption at rest for etcd with a KMS provider, and lock down RBAC so only the workloads that need a secret can read it, since list and watch on secrets is effectively read. Better, keep the source of truth in an external manager like Vault or a cloud secret manager and sync with External Secrets Operator or mount via the Secrets Store CSI driver. Use workload identity so pods authenticate to the manager without static credentials. Rotate secrets regularly and prefer dynamic, short-lived ones where possible."
        }
      ],
      quiz: [
        {
          q: "Which tool type finds vulnerable versions of third-party libraries in your project?",
          options: [
            "DAST",
            "SAST",
            "SCA",
            "Load testing"
          ],
          answer: 2,
          why: "Software Composition Analysis checks dependencies against vulnerability databases. SAST analyzes your own code, DAST probes the running app, and load testing is not a security scan."
        },
        {
          q: "What is the main advantage of cosign keyless signing?",
          options: [
            "There is no long-lived private key to protect; signatures are tied to an OIDC identity and logged publicly",
            "Signatures are smaller than key-based ones",
            "It encrypts the image contents",
            "It removes the need to verify images at deploy time"
          ],
          answer: 0,
          why: "Keyless uses short-lived certificates bound to a workload identity and records them in Rekor. It does not encrypt images, size is not the point, and you still must verify at deploy time."
        },
        {
          q: "By default, which pods can talk to each other in a Kubernetes cluster?",
          options: [
            "Only pods in the same namespace",
            "None, until a NetworkPolicy allows it",
            "Only pods with the same ServiceAccount",
            "All pods can reach all other pods"
          ],
          answer: 3,
          why: "Kubernetes networking is flat and allow-all by default. Isolation only starts once a NetworkPolicy selects a pod, and only if the CNI enforces it."
        },
        {
          q: "What is the recommended way to roll out a new Kyverno or Gatekeeper policy?",
          options: [
            "Enforce immediately in production so nothing slips through",
            "Run in audit mode, fix existing violations, then switch to enforce",
            "Apply only to the kube-system namespace first",
            "Only document it in a wiki"
          ],
          answer: 1,
          why: "Audit first shows what would break without blocking deploys. Enforcing blindly can stop critical workloads, kube-system is the riskiest place to start, and a wiki is not enforcement."
        }
      ]
    },
    {
      id: "scaling-resilience",
      title: "Scaling and resilience",
      mins: 120,
      summary: "You will be able to explain and apply the main scaling patterns (stateless services, caching, queues, autoscaling) and resilience patterns (multi-AZ, multi-region, timeouts, retries with backoff, circuit breakers, graceful degradation). You will also be able to plan backups and disaster recovery against RPO and RTO targets and run a safe chaos experiment.",
      sections: [
        {
          h: "Vertical vs horizontal, and why statelessness unlocks scale",
          p: [
            "Vertical scaling means a bigger machine. It is simple and needs no code changes, but has a ceiling, often needs a restart, and leaves a single point of failure. Horizontal scaling means more instances behind a load balancer. It scales further and survives instance loss, but requires the app to be designed for it.",
            "The key requirement is statelessness: any instance can serve any request because no user state lives only in local memory or disk. Move sessions to a shared store like Redis or use signed tokens, put uploads in object storage, and keep the database as the system of record. Stateless instances can be added, removed, and replaced freely, which is what autoscaling and rolling deploys depend on.",
            "The stateful tier is the hard part. Databases scale vertically first, then with read replicas for read-heavy loads, then by partitioning (sharding) data across nodes. Each step adds complexity: replica lag, cross-shard queries, and rebalancing. Managed services and distributed SQL databases reduce that burden but do not remove the need to understand it."
          ]
        },
        {
          h: "Caching and queues: absorb load and decouple",
          p: [
            "Caching keeps hot data closer to the user. Layers include a CDN for static and cacheable responses, an in-process cache, and a shared cache like Redis or Memcached in front of the database. Cache-aside is the common pattern: read the cache, on a miss read the database and populate the cache with a TTL. The hard problems are invalidation (stale data) and stampedes, where a hot key expires and thousands of requests hit the database at once; fix with request coalescing, jittered TTLs, or refreshing early.",
            "Queues and streams (SQS, RabbitMQ, Kafka, Pub/Sub) decouple producers from consumers. The web tier accepts the request, enqueues work, and returns quickly; workers process at their own pace. This smooths spikes, isolates failures, and lets you scale workers on queue depth. Design consumers to be idempotent, because most queues deliver at least once, and use dead-letter queues for messages that keep failing.",
            "Backpressure is the other half. If producers can always outpace consumers, a queue only delays the problem. Bound queue sizes, reject or shed load when full, and alert on queue age, not just depth."
          ],
          list: [
            "Cache hit ratio and eviction rate are the first cache metrics to watch.",
            "Do not cache errors for long, and never let a cache outage take down the service.",
            "Queue age (oldest message) tells you about user-visible delay better than depth.",
            "Idempotency keys let retries and duplicate deliveries be safe."
          ]
        },
        {
          h: "Autoscaling at every layer",
          p: [
            "In Kubernetes, the Horizontal Pod Autoscaler (HPA) adds or removes pods based on CPU, memory, or custom and external metrics. KEDA extends this to event sources like queue depth and can scale to zero. The Vertical Pod Autoscaler (VPA) recommends or sets requests; do not let VPA and HPA act on the same CPU or memory metric. Cluster Autoscaler or Karpenter adds nodes when pods are Pending for lack of capacity and removes underused nodes.",
            "HPA depends on accurate resource requests, because CPU utilization is measured against the request. Scale-up should be fast and scale-down slow to avoid flapping; the behavior field controls this. Remember the time to scale is the sum of metric delay, pod startup, and possibly node provisioning, which can be minutes. For predictable peaks, pre-scale on a schedule; for sudden spikes, keep headroom.",
            "Protect availability during scaling and maintenance with PodDisruptionBudgets, multiple replicas spread across zones with topologySpreadConstraints, and readiness probes so new pods only get traffic when ready."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: autoscaling/v2",
              "kind: HorizontalPodAutoscaler",
              "metadata: { name: api }",
              "spec:",
              "  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }",
              "  minReplicas: 3",
              "  maxReplicas: 30",
              "  metrics:",
              "  - type: Resource",
              "    resource: { name: cpu, target: { type: Utilization, averageUtilization: 65 } }",
              "  behavior:",
              "    scaleUp:   { stabilizationWindowSeconds: 0,   policies: [ { type: Percent, value: 100, periodSeconds: 30 } ] }",
              "    scaleDown: { stabilizationWindowSeconds: 300, policies: [ { type: Pods, value: 2, periodSeconds: 60 } ] }",
              "---",
              "apiVersion: policy/v1",
              "kind: PodDisruptionBudget",
              "metadata: { name: api }",
              "spec:",
              "  minAvailable: 2",
              "  selector: { matchLabels: { app: api } }"
            ]
          }
        },
        {
          h: "Multi-AZ, multi-region, backups, and DR with RPO and RTO",
          p: [
            "Availability zones are separate data centres in one region with low-latency links. Running across at least two or three AZs is the baseline for production: spread instances and pods, use zone-redundant load balancers, and use managed databases with a synchronous standby in another AZ. Multi-region protects against a whole region failing but costs much more: data replication across distance is asynchronous or slow, and you need global traffic routing and a tested failover process.",
            "Recovery Point Objective (RPO) is how much data you can afford to lose, measured in time. Recovery Time Objective (RTO) is how long you can be down. These drive the design. Backups every 24 hours means an RPO up to 24 hours; continuous log shipping or point-in-time recovery can bring it to minutes. Lower RPO and RTO cost more, so set them per system based on business impact.",
            "A backup you have not restored is a hope, not a backup. Follow 3-2-1: three copies, two media types, one off-site, and today add one immutable copy (object lock or a separate locked account) so ransomware or a compromised admin cannot delete it. Run regular restore drills and measure the actual time against your RTO."
          ],
          list: [
            "Backup and restore: cheapest; RTO hours to a day; RPO = backup interval.",
            "Pilot light: data replicated, minimal core running in the DR region; RTO tens of minutes to hours.",
            "Warm standby: scaled-down full stack running; RTO minutes.",
            "Active-active multi-region: both serve traffic; RTO near zero; hardest data consistency.",
            "Replication is not a backup: it faithfully replicates deletes and corruption."
          ]
        },
        {
          h: "Timeouts, retries, circuit breakers, and graceful degradation",
          p: [
            "Every network call needs a timeout. Without one, a slow dependency ties up threads and connections until your service falls over too. Set timeouts based on the dependency's observed latency (for example a little above its p99), and make sure upstream timeouts are longer than downstream ones, ideally by propagating a deadline through the call chain.",
            "Retries fix transient failures but can cause outages. Retry only idempotent operations, cap attempts (two or three), and use exponential backoff with jitter so clients do not retry in lockstep. Avoid retrying at every layer: three layers each retrying three times turns one failing call into 27. A retry budget, for example retries limited to 10 percent of requests, keeps amplification bounded.",
            "A circuit breaker stops calling a dependency that is clearly failing. After errors cross a threshold it opens and fails fast, then after a cool-down lets a few trial requests through (half-open) and closes if they succeed. Combine with bulkheads, separate pools per dependency, so one bad dependency cannot consume all resources. Graceful degradation is the user-facing result: serve cached or default content, hide the recommendations widget, or queue the order for later, instead of returning an error page. Load shedding rejects excess work early with a 429 or 503 so the requests you do accept succeed."
          ],
          code: {
            lang: "python",
            src: [
              "import random, time",
              "",
              "def call_with_retry(fn, attempts=3, base=0.1, cap=2.0):",
              "    # Retry only idempotent calls; full-jitter exponential backoff",
              "    for i in range(attempts):",
              "        try:",
              "            return fn(timeout=0.5)        # always pass a timeout",
              "        except TransientError:",
              "            if i == attempts - 1:",
              "                raise",
              "            sleep = random.uniform(0, min(cap, base * 2 ** i))",
              "            time.sleep(sleep)",
              "",
              "# Circuit breaker states:",
              "# CLOSED -> (error rate over threshold) -> OPEN: fail fast",
              "# OPEN -> (cool-down elapsed) -> HALF_OPEN: allow a few trial calls",
              "# HALF_OPEN -> (trials succeed) -> CLOSED, (trial fails) -> OPEN"
            ]
          }
        },
        {
          h: "Chaos engineering: prove resilience before an outage does",
          p: [
            "Chaos engineering is running controlled experiments that inject failure to check the system behaves as you expect. It is a scientific method, not random breakage: define steady state with a metric (for example the success rate SLI), state a hypothesis ('losing one AZ keeps success above 99.9 percent'), inject a fault, observe, and fix whatever surprised you.",
            "Start small and safe. Run in staging first, then in production with a small blast radius, during business hours, with a clear abort switch and people watching. Typical experiments: kill pods or instances, add latency or packet loss to a dependency, fill a disk, block DNS, fail over a database, or drain an AZ. Tools include Chaos Mesh and LitmusChaos for Kubernetes, AWS Fault Injection Service, Azure Chaos Studio, and Toxiproxy for local testing.",
            "Game days combine chaos with people: you rehearse an incident, test runbooks, alerts, and on-call response, and find gaps like a dashboard nobody can find or a failover that needs a credential only one person has."
          ],
          list: [
            "Define steady state with an SLI before injecting anything.",
            "Limit blast radius: one pod, one percent of traffic, one AZ.",
            "Have an automatic stop condition tied to the SLO.",
            "Every surprise becomes a fix and, ideally, an automated regression experiment."
          ]
        }
      ],
      cheats: [
        ["Horizontal scaling", "Add instances; needs stateless app and a load balancer."],
        ["Cache-aside", "Read cache, on miss read DB and populate cache with a TTL."],
        ["Cache stampede", "Many requests hit the DB when a hot key expires; fix with coalescing or jittered TTL."],
        ["HPA", "Scales pod replicas on CPU, memory, or custom metrics; needs accurate requests."],
        ["KEDA", "Event-driven autoscaling, e.g. on queue length, including scale to zero."],
        ["Karpenter / Cluster Autoscaler", "Add nodes for Pending pods and remove underused ones."],
        ["PodDisruptionBudget", "Limits voluntary disruptions so enough replicas stay up."],
        ["RPO", "Maximum acceptable data loss, measured in time."],
        ["RTO", "Maximum acceptable time to restore service."],
        ["Exponential backoff with jitter", "Retry delays grow and are randomized to avoid synchronized retry storms."],
        ["Circuit breaker", "Fail fast when a dependency is unhealthy; probe with half-open trials."],
        ["Load shedding", "Reject excess requests early (429/503) to protect the ones you accept."]
      ],
      lab: {
        goal: "Autoscale a deployment on a kind cluster under load and show it survives pod loss without failed requests.",
        steps: [
          "Create a cluster: kind create cluster --name scale",
          "Install metrics-server: kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml, then on kind add --kubelet-insecure-tls with kubectl -n kube-system patch deploy metrics-server --type=json -p '[{\"op\":\"add\",\"path\":\"/spec/template/spec/containers/0/args/-\",\"value\":\"--kubelet-insecure-tls\"}]'",
          "Deploy a CPU-heavy app with requests: kubectl create deployment php --image=registry.k8s.io/hpa-example, kubectl set resources deploy/php --requests=cpu=200m, kubectl expose deploy/php --port 80",
          "Create the HPA: kubectl autoscale deployment php --cpu-percent=50 --min=1 --max=10, and add a PodDisruptionBudget with minAvailable: 1.",
          "Generate load: kubectl run load --image=busybox:1.36 --restart=Never -- sh -c 'while true; do wget -q -O- http://php; done'. Watch with kubectl get hpa php -w and kubectl get pods -w.",
          "While loaded, delete a pod with kubectl delete pod -l app=php --wait=false and check the HPA and Deployment restore capacity.",
          "Stop the load with kubectl delete pod load and watch replicas scale down after the stabilization window (about 5 minutes)."
        ],
        check: "kubectl get hpa shows CPU rising above 50% and replicas increasing, deleted pods are replaced automatically, and replicas return toward the minimum a few minutes after the load stops."
      },
      interview: [
        {
          q: "How would you make a monolithic web app horizontally scalable?",
          a: "First make it stateless: move sessions to Redis or signed tokens, move file uploads to object storage, and remove any reliance on local disk or in-memory state between requests. Put it behind a load balancer with health checks so instances can come and go. Then look at the database, which becomes the bottleneck: add caching for hot reads, read replicas for read-heavy traffic, and move slow work to background workers via a queue. Finally add autoscaling on a meaningful metric and verify with a load test."
        },
        {
          q: "Explain RPO and RTO and how they influence your DR design.",
          a: "RPO is the maximum data loss you can tolerate, measured in time, and RTO is how quickly service must be restored. A 24-hour RPO and 8-hour RTO can be met with nightly backups restored into a new environment by IaC. An RPO of minutes needs continuous replication or point-in-time recovery, and an RTO of minutes needs a warm standby or active-active setup with automated failover. Tighter targets cost more in infrastructure and complexity, so they should be set per system by business impact and proven with regular restore and failover drills."
        },
        {
          q: "Why can retries make an outage worse, and how do you make them safe?",
          a: "When a dependency is overloaded, retries add more load exactly when it can least handle it, and retries at several layers multiply that effect. Synchronized retries also arrive in waves. To make them safe, retry only idempotent operations or use idempotency keys, cap attempts, use exponential backoff with jitter, and enforce a retry budget. Pair retries with timeouts and a circuit breaker so you stop calling a dependency that is clearly down, and degrade gracefully instead."
        },
        {
          q: "Your HPA is configured but the service still falls over during sudden traffic spikes. Why might that be?",
          a: "Autoscaling has lag: metrics are collected every 15 seconds or so, the HPA acts on averages, pods need time to pull images and pass readiness, and if nodes are full, Karpenter or the Cluster Autoscaler must provision new nodes, which can take minutes. CPU requests that are wrong make utilization misleading, and a bottleneck elsewhere, like the database, will not be helped by more pods. Fixes include keeping headroom with a higher minReplicas, scaling on a leading metric like request rate or queue depth, faster scale-up behaviour, pre-scaling for known events, and load shedding so overload does not cascade."
        },
        {
          q: "How would you introduce chaos engineering to a team that has never done it?",
          a: "Start with a game day in staging, using a simple experiment like killing a pod or adding latency to one dependency, with a written hypothesis and an SLI to watch. Make sure observability and rollback are solid first, because chaos without visibility is just an outage. Fix what you learn, then graduate to small production experiments with tight blast radius, business-hours timing, and automatic abort on SLO breach. Over time, automate the experiments that matter so resilience is continuously verified, not assumed."
        }
      ],
      quiz: [
        {
          q: "Which change is most essential before you can scale a web tier horizontally?",
          options: [
            "Upgrading to a larger instance type",
            "Making the application stateless so any instance can serve any request",
            "Adding a second database",
            "Switching to a different programming language"
          ],
          answer: 1,
          why: "Horizontal scaling requires that requests are not tied to one instance's local state. A bigger instance is vertical scaling, and the other options do not address request routing."
        },
        {
          q: "A business says it can lose at most 5 minutes of data but can be down for 2 hours. Which statement is correct?",
          options: [
            "RTO is 5 minutes and RPO is 2 hours",
            "Both RPO and RTO are 5 minutes",
            "Nightly backups meet the requirement",
            "RPO is 5 minutes and RTO is 2 hours"
          ],
          answer: 3,
          why: "RPO is tolerable data loss and RTO is tolerable downtime. Nightly backups would allow up to 24 hours of data loss, far above a 5-minute RPO."
        },
        {
          q: "What does a circuit breaker do when it is open?",
          options: [
            "Fails requests to the dependency immediately without calling it",
            "Retries every request three times",
            "Sends all traffic to the dependency regardless of errors",
            "Restarts the dependency"
          ],
          answer: 0,
          why: "An open breaker fails fast to protect both caller and dependency. Retrying or forcing traffic is the opposite, and breakers do not restart services."
        },
        {
          q: "Why add jitter to exponential backoff?",
          options: [
            "To make retries faster",
            "To guarantee the request eventually succeeds",
            "To spread retries out so many clients do not retry at the same moment",
            "To avoid needing timeouts"
          ],
          answer: 2,
          why: "Jitter randomizes delays so clients do not hit the recovering service in synchronized waves. It does not speed retries, guarantee success, or replace timeouts."
        }
      ]
    }
  ]
});
