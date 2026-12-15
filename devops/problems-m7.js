window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    id: "pb-m7-mtls-strict-503",
    type: "troubleshoot",
    diff: "M",
    title: "Intermittent 503s after enabling Istio mTLS STRICT",
    tags: ["istio", "envoy", "mtls", "service-mesh"],
    prompt: "Your team switched the mesh-wide PeerAuthentication from PERMISSIVE to STRICT at 14:00. Since then, about 8 percent of requests from the orders service to the inventory service fail with HTTP 503 and the body 'upstream connect error or disconnect/reset before headers. reset reason: connection termination'. Other requests between the same services succeed. A nightly reconciliation CronJob also failed for the first time. Find the cause, fix it, and prevent a repeat.",
    hints: [
      "Intermittent across one service pair usually means some endpoints differ from others. Are all inventory and orders pods really in the mesh?",
      "Read the Envoy access log response flags and the upstream host for failing requests. Do they cluster on specific pods?",
      "Look for anything that bypasses auto mTLS: pods without a proxy, a DestinationRule forcing tls mode DISABLE, or callers that hit pod IPs directly."
    ],
    solution: [
      {
        h: "Read the evidence before changing anything",
        p: [
          "That 503 body is Envoy's generic message when it could not get response headers from the upstream. The reset reason and response flags narrow it down. 'connection termination' with flag UC, or 'connection failure' with UF plus a TLS transport failure reason, after a STRICT change, points at a TLS mismatch between the two ends.",
          "Intermittent failure on one service pair means the endpoints are not all the same. Check which upstream hosts the failing requests go to; if they are always the same few pod IPs, compare those pods with the healthy ones."
        ],
        code: {
          lang: "bash",
          src: [
            "# Access log of the client proxy: flags, upstream host, TLS failure reason",
            "kubectl logs deploy/orders -c istio-proxy --since=30m | grep ' 503 ' | head",
            "# Which inventory pods have a sidecar? (failing IPs usually lack one)",
            "kubectl get pods -n inventory -l app=inventory -o custom-columns=NAME:.metadata.name,IP:.status.podIP,CONTAINERS:.spec.containers[*].name,INIT:.spec.initContainers[*].name",
            "# Istio's own diagnosis for a pod and for the namespace",
            "istioctl x describe pod inventory-7c9d8-abcde -n inventory",
            "istioctl analyze -n inventory",
            "# What TLS mode does the orders proxy use toward inventory?",
            "istioctl proxy-config cluster deploy/orders -n orders --fqdn inventory.inventory.svc.cluster.local -o json | jq '.[].transportSocketMatches // .[].transportSocket'",
            "# Is any DestinationRule overriding TLS?",
            "kubectl get destinationrules -A -o yaml | grep -B5 -A3 'mode: DISABLE'"
          ]
        }
      },
      {
        h: "Likely root causes",
        p: [
          "The 503 body comes from the orders sidecar, so orders is meshed. Its Envoy reached an inventory pod, and the server side reset the connection. Under STRICT that happens when the client proxy sends plaintext to a server that demands mTLS. Auto mTLS normally prevents this by checking each endpoint's tlsMode label, so look for what overrides it for some of the traffic only.",
          "A classic fit for about 8 percent: a VirtualService sends roughly 10 percent of traffic to a canary subset, and the DestinationRule for that subset carries an old trafficPolicy with tls mode DISABLE (written years ago for a debugging session). Under PERMISSIVE the plaintext was accepted; under STRICT every request to that subset is reset. Other fits are inventory pods running an old or different-revision proxy whose endpoints lack the tlsMode metadata, and a mix of injected and un-injected callers.",
          "The CronJob is a separate but related failure: Job pods often have injection disabled because old-style sidecars never exited and blocked completion. With no proxy, the Job sends plaintext and STRICT rejects it; the Job sees a connection reset rather than an Envoy 503."
        ],
        list: [
          "Pods without a sidecar (or outside an ambient-enrolled namespace) calling or being called by STRICT workloads",
          "A DestinationRule with trafficPolicy.tls.mode: DISABLE or SIMPLE for the host, which overrides ISTIO_MUTUAL auto mTLS",
          "Callers that bypass the Service and hit pod IPs from outside the mesh: an external load balancer in IP mode, a monitoring scraper, a node-level health checker",
          "Headless Services or StatefulSets with ports whose protocol is misdetected (no appProtocol or port name), so the proxy treats traffic wrongly",
          "Unrelated but common: UC with an app that closes idle keep-alive connections sooner than Envoy, which shows up as intermittent 503 even with mTLS correct"
        ]
      },
      {
        h: "Fix: restore service, then converge",
        p: [
          "First stop the bleeding: set PeerAuthentication back to PERMISSIVE for the inventory namespace only (a namespace-level policy overrides the mesh-wide one). That restores traffic within seconds without losing mTLS for callers that already use it.",
          "Then fix the gaps: restart the un-injected inventory pods so they get a sidecar (kubectl rollout restart deploy/inventory -n inventory), remove or correct the DestinationRule that disabled TLS, and enable injection for the CronJob using native sidecars (Kubernetes 1.29+ restartable init containers, which Istio supports) so the Job can still complete. For external callers that must stay outside the mesh, route them through an ingress gateway, or use a port-level PERMISSIVE exception for that port only.",
          "When istioctl x describe shows every pod with a proxy and Kiali or istio_requests_total with connection_security_policy=\"mutual_tls\" shows all traffic as mTLS, move back to STRICT, one namespace at a time."
        ],
        code: {
          lang: "yaml",
          src: [
            "# Temporary: PERMISSIVE for one namespace while the mesh-wide policy stays STRICT",
            "apiVersion: security.istio.io/v1",
            "kind: PeerAuthentication",
            "metadata: { name: default, namespace: inventory }",
            "spec:",
            "  mtls: { mode: PERMISSIVE }"
          ]
        }
      },
      {
        h: "Prevention",
        p: [
          "Treat STRICT as a migration with a gate, not a switch. Before flipping it, query telemetry for any plaintext traffic: in Istio, requests where connection_security_policy is not mutual_tls. Only flip when that is zero for a full business cycle, including nightly and weekly jobs.",
          "Add guardrails: a policy (Kyverno or a ValidatingAdmissionPolicy) that rejects pods without injection in mesh namespaces unless annotated with a reason, a CI check that runs istioctl analyze on mesh config, and an alert on 503 rate with flags UC or UF per service pair. Roll out STRICT namespace by namespace with a canary namespace first."
        ]
      }
    ]
  },
  {
    id: "pb-m7-sidecar-p99-latency",
    type: "troubleshoot",
    diff: "H",
    title: "p99 latency up 40 ms after adding a sidecar mesh",
    tags: ["istio", "envoy", "latency", "performance", "kubernetes"],
    prompt: "After injecting Istio sidecars into the checkout path (gateway, checkout, pricing, inventory), p50 latency rose by 1.5 ms, which was expected, but p99 jumped from 120 ms to 160 ms. CPU usage on the app containers is unchanged. Sidecars run with the default resource settings, a CPU limit of 2 cores was set by a namespace LimitRange, and the cluster has 1,800 services. The product team wants the p99 back. Diagnose and fix it.",
    hints: [
      "Separate where the time goes: total time vs upstream service time in the access log, per hop.",
      "Tail latency with unchanged average CPU often means throttling or queueing, not raw work. Look at CFS throttling of the istio-proxy container.",
      "40 ms is a suspicious number in TCP. And 1,800 services means a very large Envoy config in every sidecar."
    ],
    solution: [
      {
        h: "Measure per hop before guessing",
        p: [
          "A 40 ms p99 increase on a four-hop path can come from one hop or be spread out. Compare, per hop, the proxy's total request duration with the upstream service time (the x-envoy-upstream-service-time header and the DURATION vs RESPONSE_DURATION fields in the access log). If the app's own time is unchanged and the proxy's total grew, the time is in the proxy or the network between proxies.",
          "Use the mesh histogram istio_request_duration_milliseconds by source and destination workload and compare with pre-mesh app metrics. Load test with a fixed request rate (fortio, which Istio uses for its own benchmarks, or k6) with and without injection on an otherwise identical deployment to isolate the effect."
        ],
        code: {
          lang: "bash",
          src: [
            "# Proxy CPU throttling: a rising ratio here explains tail latency",
            "# PromQL: rate(container_cpu_cfs_throttled_periods_total{container=\"istio-proxy\"}[5m])",
            "#       / rate(container_cpu_cfs_periods_total{container=\"istio-proxy\"}[5m])",
            "# Proxy size: how many clusters and endpoints does one sidecar carry?",
            "istioctl proxy-config cluster deploy/checkout -n shop | wc -l",
            "istioctl proxy-config endpoint deploy/checkout -n shop | wc -l",
            "kubectl top pod -n shop --containers | grep istio-proxy",
            "# Worker threads (concurrency) the sidecar runs with",
            "kubectl exec deploy/checkout -c istio-proxy -- pilot-agent request GET server_info | jq '.command_line_options.concurrency'",
            "# Fixed-rate load test from inside the cluster",
            "kubectl run fortio --image=fortio/fortio -- load -qps 500 -t 120s -c 32 http://checkout.shop:8080/quote"
          ]
        }
      },
      {
        h: "Likely root causes",
        p: [
          "Several causes fit these symptoms and they often stack. The work is to confirm which ones are present with data."
        ],
        list: [
          "CPU throttling of the sidecar: a CFS limit means short bursts exhaust the quota and the proxy waits for the next 100 ms period. Average CPU looks fine, the tail suffers. Throttle ratio above a few percent on istio-proxy confirms it.",
          "Too few worker threads: sidecars default to 2 workers. Under bursts, requests queue behind busy workers.",
          "Bloated config: with 1,800 services and no scoping, every sidecar holds every cluster and endpoint. That costs memory, makes every xDS push heavy and causes CPU spikes in all proxies during deploys, which lands in p99.",
          "40 ms is the Linux minimum delayed-ACK timer. If an app client writes a request in two small segments (header then body) with Nagle enabled, and the other side delays its ACK, the second write waits about 40 ms. The extra local hop through the proxy can expose this pattern in client code that never hit it before. Envoy sets TCP_NODELAY on its own sockets, so check the app's sockets.",
          "Connection churn: if the app opens a new connection per request, each new upstream connection now pays an mTLS handshake. Long-lived pooled connections avoid it.",
          "Protocol detection: ports with no name or appProtocol make the proxy sniff the protocol. For server-first protocols (MySQL, some SMTP) the sniffing waits for a timeout before falling back."
        ]
      },
      {
        h: "Fixes",
        p: [
          "Remove the CPU limit on istio-proxy (keep a realistic request) or raise it well above observed peaks, and set the request so the scheduler reserves real capacity. Set proxy concurrency to match the request (for example 2 to 4 workers for 1 to 2 cores) via the proxy.istio.io/config annotation. Scope configuration with a Sidecar resource per namespace (egress hosts only for what each service calls) or discovery selectors in mesh config; this often cuts proxy memory by an order of magnitude and makes pushes cheap.",
          "Name every Service port or set appProtocol so no sniffing happens. Make app clients reuse connections (keep-alive pools) and set TCP_NODELAY or write requests in one buffer. Re-run the fixed-rate test and compare p99 per hop with the baseline."
        ],
        code: {
          lang: "yaml",
          src: [
            "# Limit what each checkout-namespace sidecar knows about",
            "apiVersion: networking.istio.io/v1",
            "kind: Sidecar",
            "metadata: { name: default, namespace: shop }",
            "spec:",
            "  egress:",
            "  - hosts: [ \"./*\", \"istio-system/*\", \"payments/payments.payments.svc.cluster.local\" ]",
            "---",
            "# Pod template annotations for the proxy",
            "# metadata:",
            "#   annotations:",
            "#     sidecar.istio.io/proxyCPU: \"500m\"              # CPU request",
            "#     sidecar.istio.io/proxyCPULimit: \"4\"            # well above peaks (or remove the LimitRange default limit)",
            "#     proxy.istio.io/config: '{\"concurrency\": 2}'   # worker threads"
          ]
        }
      },
      {
        h: "Consider the data plane model",
        p: [
          "If the per-pod proxy cost is the real problem across the fleet, Istio ambient mode removes the sidecar: L4 mTLS goes through per-node ztunnel, and only services that need L7 features pass through a waypoint. For a latency-sensitive path that only needs mTLS and L4 policy, that removes one Envoy L7 hop on each side of every call. Present it as an option with its own trade-offs (shared per-node component, extra hop for L7 traffic).",
          "Prevention: make a mesh latency budget part of the rollout plan, gate injection of each tier on a fixed-rate benchmark, alert on proxy CPU throttling, and keep Sidecar scoping or discovery selectors as a default for every namespace."
        ]
      }
    ]
  },
  {
    id: "pb-m7-mesh-rollout-300",
    type: "design",
    diff: "H",
    title: "Roll out a service mesh to 300 services with zero downtime",
    tags: ["service-mesh", "istio", "mtls", "kubernetes", "migration"],
    prompt: "You run 300 services across 3 Kubernetes clusters (about 4,000 pods) owned by 40 teams. Security requires mTLS between all services within 9 months, and product teams want canary releases and per-service golden metrics. Some services are gRPC, some talk to legacy VMs and managed databases, and a few run as CronJobs. Design the mesh adoption plan. There must be no customer-facing downtime and every step must be reversible.",
    hints: [
      "Pick the data plane model first: sidecar, ambient, or both. Each has a different rollout cost (restarts, resources).",
      "mTLS adoption is a two-phase thing: everyone in the mesh in PERMISSIVE, then STRICT. What tells you it is safe to flip?",
      "How do you upgrade the control plane itself without a big-bang risk?"
    ],
    solution: [
      {
        h: "Requirements and constraints",
        p: [
          "Functional: mTLS with workload identity for all service-to-service traffic, identity-based authorization, canary traffic shifting, golden metrics per service. Non-functional: zero customer-facing downtime, reversible steps, p99 latency overhead under an agreed budget (for example 5 ms per call path), bounded resource overhead, and 40 teams able to adopt without becoming mesh experts.",
          "Clarify early: which clusters share a trust domain, whether VMs must be in the mesh or just reachable, who owns the CA, regulated data paths, and the team's on-call capacity to run a new control plane."
        ]
      },
      {
        h: "High-level design",
        p: [
          "Choose Istio with ambient mode as the default data plane. ztunnel gives mTLS and L4 policy to a namespace with a label and no pod restarts, which removes the biggest rollout risk. Add waypoints only for namespaces that need L7 features (canaries, header routing, L7 authorization). Keep sidecar mode available for workloads that need features ambient lacks. Linkerd is a reasonable alternative if the team values simplicity over features, but ambient's restart-free adoption is the decisive argument here.",
          "Run a revisioned control plane in each cluster (istiod with revision tags such as prod-stable and prod-canary) and a shared root CA with per-cluster intermediates from your PKI (cert-manager istio-csr or Vault), so identities are trusted across clusters and you can enable multi-cluster later. Use Gateway API for ingress and for in-mesh routing (HTTPRoute with Service parents), so teams learn one API."
        ],
        list: [
          "Control plane: istiod per cluster, 3+ replicas, PodDisruptionBudget, revision tags for canary upgrades",
          "Data plane: ztunnel DaemonSet plus istio-cni on every node; waypoints per namespace on demand",
          "PKI: root offline, intermediates per cluster, 24-hour workload certs, expiry alerts",
          "Telemetry: Prometheus scraping with dropped high-cardinality labels, Kiali, OpenTelemetry traces",
          "Policy as code: PeerAuthentication, AuthorizationPolicy and routes in Git, applied by Argo CD, checked by istioctl analyze in CI"
        ]
      },
      {
        h: "Rollout phases",
        p: [
          "Every phase has an entry gate, a metric to watch and a one-command rollback. Phases move by cluster (non-prod first) and by wave of namespaces (low-risk internal services first, payment and auth last)."
        ],
        list: [
          "Phase 0, foundations (weeks 1 to 4): install control plane and CNI in staging, capture baseline latency and error rates, run fixed-rate load tests with and without the mesh, write runbooks, train two engineers per team.",
          "Phase 1, enroll in PERMISSIVE (weeks 5 to 16): mesh-wide PeerAuthentication PERMISSIVE. Label namespaces wave by wave (10 percent, then 30, then the rest). Rollback is removing the label. Watch 5xx and p99 per service pair for 24 to 48 hours per wave.",
          "Phase 2, fix the long tail: CronJobs and Jobs (native sidecars or ambient), headless and StatefulSet services (name ports or set appProtocol), VM and database traffic via ServiceEntry and egress gateways, external callers via ingress gateways.",
          "Phase 3, STRICT (weeks 17 to 30): per namespace, only after telemetry shows zero plaintext inbound traffic for 7 days including weekly jobs. Rollback is a namespace PERMISSIVE override.",
          "Phase 4, authorization: write AuthorizationPolicies from observed traffic, run them in dry-run mode (istio.io/dry-run annotation) and check would-deny logs, then enforce. Default deny last.",
          "Phase 5, L7 value: waypoints and HTTPRoute canaries with Argo Rollouts for teams that opt in."
        ]
      },
      {
        h: "Failure modes and how the design handles them",
        list: [
          "istiod outage: proxies keep the last config and certificates stay valid for hours; alert on push errors and cert age.",
          "ztunnel crash or upgrade on a node: affects that node's pods; upgrade ztunnel with surge-free rolling updates, drain-first for sensitive nodes, and keep its resources generous.",
          "STRICT breaks an unknown caller: caught by the zero-plaintext gate; rollback via namespace override.",
          "Bad routing change: Git review plus istioctl analyze in CI, canary on the route itself, and fast revert via Argo CD.",
          "Control plane upgrade: install the new revision next to the old, move one namespace's revision label (or the canary tag), watch, then move the rest; old revision is the rollback.",
          "CA compromise or expiry: intermediates per cluster limit blast radius; rotation rehearsed in staging."
        ],
        p: [
          "Design each failure so that the blast radius is one namespace or one node, not the fleet."
        ]
      },
      {
        h: "Scale, cost and security",
        p: [
          "4,000 pods in sidecar mode at roughly 50 to 100 MB and 0.1 core each would cost hundreds of GB of memory; ambient moves that to one ztunnel per node plus a handful of waypoints. Keep config small with discovery selectors so istiod only watches meshed namespaces. Size istiod for push fan-out during deploy storms and enable delta xDS.",
          "Security wins come in stages: encryption and identity in Phase 3, least-privilege service-to-service authorization in Phase 4, controlled egress through egress gateways and ServiceEntries. Track coverage as a dashboard: percent of traffic on mTLS, percent of namespaces STRICT, percent with authorization policies."
        ]
      },
      {
        h: "Follow-ups an interviewer may ask",
        list: [
          "Multi-cluster: shared root of trust is already in place; add east-west gateways for multi-primary when failover between clusters is needed.",
          "Why not sidecars everywhere? Restarts of 4,000 pods per upgrade and the resource bill; ambient avoids both.",
          "How do teams self-serve? Templates for HTTPRoute canaries, a golden dashboard per service, and a platform Slack channel with office hours.",
          "How do you prove success? mTLS coverage at 100 percent, no customer incidents attributed to the rollout, p99 overhead within budget."
        ],
        p: [
          "Close by restating the principle: make adoption a label flip, make every step observable and reversible, and only tighten (STRICT, deny-by-default) when telemetry proves it is safe."
        ]
      }
    ]
  },
  {
    id: "pb-m7-envoy-static-routing",
    type: "implement",
    diff: "M",
    title: "Envoy static config with path routing, retries, timeouts and outlier detection",
    tags: ["envoy", "proxy", "resilience", "yaml"],
    prompt: "Write a complete Envoy v3 static configuration (YAML). Envoy listens on port 10000. Requests to /api and anything under /api/ go to the api cluster (host api, port 8080); everything else goes to the web cluster (host web, port 8080). The api route must time out after 3 seconds total, try each attempt for at most 1 second, retry up to 2 times on connect failures, resets and 5xx, and prefer a different host on retry. Both clusters must eject misbehaving hosts with outlier detection, cap retries with a budget, and the admin interface must be on port 9901 for debugging only. Include an access log that shows response flags, and explain how to test it locally.",
    hints: [
      "prefix: /api also matches /apiary. Look at path_separated_prefix.",
      "Route timeout covers all retries; per_try_timeout covers one attempt. Make sure 1 + 2 retries fit.",
      "enforcing_consecutive_gateway_failure defaults to 0, so gateway-failure detection is report-only unless you set it.",
      "STRICT_DNS turns every A record into an endpoint, which outlier detection needs."
    ],
    solution: [
      {
        h: "Design choices",
        p: [
          "One listener with the HTTP connection manager and a single virtual host. The /api route uses path_separated_prefix so /api and /api/x match but /apiary does not. The api route gets a 3 second total timeout, a 1 second per-try timeout and 2 retries on connect-failure, reset, refused-stream and 5xx, with the previous_hosts predicate so a retry picks a different endpoint. The web route keeps a longer timeout and only retries on failures that never reached the app.",
          "Clusters use STRICT_DNS so each IP behind a name is its own host. Outlier detection splits local-origin errors (connect failures, resets) from HTTP 5xx so each class has its own threshold, and max_ejection_percent stops Envoy from ejecting the whole cluster. A retry budget limits retries to 20 percent of active requests, which prevents retry storms."
        ]
      },
      {
        h: "Reference implementation: envoy.yaml",
        p: [
          "Works with current Envoy v1.3x releases. Validate it with envoy --mode validate before running."
        ],
        code: {
          lang: "yaml",
          src: [
            "admin:",
            "  address: { socket_address: { address: 127.0.0.1, port_value: 9901 } }  # use 0.0.0.0 only in a private lab",
            "static_resources:",
            "  listeners:",
            "  - name: ingress_http",
            "    address: { socket_address: { address: 0.0.0.0, port_value: 10000 } }",
            "    filter_chains:",
            "    - filters:",
            "      - name: envoy.filters.network.http_connection_manager",
            "        typed_config:",
            "          '@type': type.googleapis.com/envoy.extensions.filters.network.http_connection_manager.v3.HttpConnectionManager",
            "          stat_prefix: ingress_http",
            "          access_log:",
            "          - name: envoy.access_loggers.stdout",
            "            typed_config:",
            "              '@type': type.googleapis.com/envoy.extensions.access_loggers.stream.v3.StdoutAccessLog",
            "              log_format:",
            "                text_format_source:",
            "                  inline_string: \"[%START_TIME%] %REQ(:METHOD)% %REQ(:PATH)% %RESPONSE_CODE% flags=%RESPONSE_FLAGS% upstream=%UPSTREAM_HOST% attempts=%UPSTREAM_REQUEST_ATTEMPT_COUNT% dur=%DURATION%ms tls_err=%UPSTREAM_TRANSPORT_FAILURE_REASON%\\n\"",
            "          route_config:",
            "            name: local_route",
            "            virtual_hosts:",
            "            - name: app",
            "              domains: ['*']",
            "              routes:",
            "              - match: { path_separated_prefix: /api }   # /api and /api/... but not /apiary",
            "                route:",
            "                  cluster: api",
            "                  timeout: 3s                            # total, including retries",
            "                  retry_policy:",
            "                    retry_on: connect-failure,reset,refused-stream,5xx",
            "                    num_retries: 2",
            "                    per_try_timeout: 1s",
            "                    retry_back_off: { base_interval: 0.025s, max_interval: 0.25s }",
            "                    retry_host_predicate:",
            "                    - name: envoy.retry_host_predicates.previous_hosts",
            "                      typed_config:",
            "                        '@type': type.googleapis.com/envoy.extensions.retry.host.previous_hosts.v3.PreviousHostsPredicate",
            "                    host_selection_retry_max_attempts: 3",
            "              - match: { prefix: / }",
            "                route:",
            "                  cluster: web",
            "                  timeout: 10s",
            "                  retry_policy:",
            "                    retry_on: connect-failure,refused-stream   # safe: request never reached the app",
            "                    num_retries: 1",
            "          http_filters:",
            "          - name: envoy.filters.http.router",
            "            typed_config:",
            "              '@type': type.googleapis.com/envoy.extensions.filters.http.router.v3.Router",
            "  clusters:",
            "  - name: api",
            "    type: STRICT_DNS",
            "    dns_lookup_family: V4_ONLY",
            "    connect_timeout: 0.5s",
            "    lb_policy: LEAST_REQUEST",
            "    load_assignment:",
            "      cluster_name: api",
            "      endpoints:",
            "      - lb_endpoints:",
            "        - endpoint: { address: { socket_address: { address: api, port_value: 8080 } } }",
            "    circuit_breakers:",
            "      thresholds:",
            "      - priority: DEFAULT",
            "        max_connections: 1024",
            "        max_pending_requests: 1024",
            "        max_requests: 1024",
            "        retry_budget:                       # replaces max_retries when set",
            "          budget_percent: { value: 20.0 }",
            "          min_retry_concurrency: 3",
            "    outlier_detection:",
            "      split_external_local_origin_errors: true",
            "      consecutive_local_origin_failure: 3     # connect failures, resets, timeouts",
            "      consecutive_5xx: 5                      # HTTP 5xx from the app",
            "      consecutive_gateway_failure: 3          # 502, 503, 504",
            "      enforcing_consecutive_gateway_failure: 100   # default is 0 (report only)",
            "      interval: 5s",
            "      base_ejection_time: 30s                 # grows with each re-ejection",
            "      max_ejection_percent: 50",
            "  - name: web",
            "    type: STRICT_DNS",
            "    dns_lookup_family: V4_ONLY",
            "    connect_timeout: 0.5s",
            "    lb_policy: ROUND_ROBIN",
            "    load_assignment:",
            "      cluster_name: web",
            "      endpoints:",
            "      - lb_endpoints:",
            "        - endpoint: { address: { socket_address: { address: web, port_value: 8080 } } }",
            "    circuit_breakers:",
            "      thresholds:",
            "      - priority: DEFAULT",
            "        retry_budget: { budget_percent: { value: 20.0 }, min_retry_concurrency: 3 }",
            "    outlier_detection:",
            "      split_external_local_origin_errors: true",
            "      consecutive_local_origin_failure: 3",
            "      consecutive_5xx: 5",
            "      interval: 5s",
            "      base_ejection_time: 30s",
            "      max_ejection_percent: 50"
          ]
        }
      },
      {
        h: "Test it locally",
        p: [
          "Run Envoy and backends on one Docker network so the names api and web resolve, and scale api so there are several hosts to eject. Then add a broken host and watch retries and ejections. In the kind lab from the envoy-proxy lesson, swap the addresses for the headless Service FQDNs and bind admin to 0.0.0.0 so port-forward can reach it."
        ],
        code: {
          lang: "bash",
          src: [
            "docker network create envoylab",
            "for i in 1 2 3; do docker run -d --rm --network envoylab --network-alias api --name api$i hashicorp/http-echo -text=api$i -listen=:8080; done",
            "docker run -d --rm --network envoylab --network-alias web --name web1 hashicorp/http-echo -text=web -listen=:8080",
            "# Bad host: answers on the api name but nothing listens on 8080 (connect refused)",
            "docker run -d --rm --network envoylab --network-alias api --name apibad nginx",
            "docker run --rm -v $PWD/envoy.yaml:/etc/envoy/envoy.yaml envoyproxy/envoy:v1.36-latest --mode validate -c /etc/envoy/envoy.yaml",
            "docker run -d --rm --network envoylab -p 10000:10000 --name envoy -v $PWD/envoy.yaml:/etc/envoy/envoy.yaml envoyproxy/envoy:v1.36-latest",
            "curl -s localhost:10000/api ; curl -s localhost:10000/apiary ; curl -s localhost:10000/",
            "for i in $(seq 100); do curl -s -o /dev/null -w '%{http_code}\\n' localhost:10000/api; done | sort | uniq -c",
            "# For this local test only: set the admin address to 0.0.0.0 and add -p 127.0.0.1:9901:9901 to the run command above",
            "curl -s 'localhost:9901/stats?filter=cluster.api.(upstream_rq_retry|outlier_detection)'",
            "curl -s localhost:9901/clusters | grep -E 'api::.*(health_flags|cx_connect_fail)'",
            "docker logs envoy | grep -E 'flags=(UF|URX)' | head"
          ]
        }
      },
      {
        h: "What to point out in the interview",
        list: [
          "Timeout math: 3 attempts x 1 s per try plus backoff fits in the 3 s route timeout only barely; the route timeout wins and cuts the last attempt short, which is intended.",
          "Retrying 5xx on /api assumes idempotent handlers or idempotency keys; for non-idempotent POSTs, restrict retry_on to connect-failure and refused-stream.",
          "Outlier detection needs real per-host endpoints; behind one ClusterIP it can only eject the VIP.",
          "max_ejection_percent keeps capacity when many hosts fail at once (often a dependency problem, not a host problem).",
          "Admin must not be public: it can drain listeners and quit the server.",
          "In production this config would be generated by a control plane over xDS, not maintained by hand."
        ],
        p: [
          "Expected result: /apiary and / return web, /api returns api1 to api3, almost all /api requests return 200 even with the bad host present, the stats show retries and an ejection, and the few failures in the log carry UF or URX flags."
        ]
      }
    ]
  }
]);
