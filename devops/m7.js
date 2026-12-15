window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m7",
  order: 7,
  title: "Traffic and networking at scale",
  blurb: "Learn how modern platforms move requests: Envoy as the universal L7 proxy, service meshes for identity and traffic control, eBPF and Cilium in the kernel, and Gateway API for traffic entering the cluster. You will be able to debug a 503 from the access log, defend a mesh decision, and route traffic safely during a rollout.",
  lessons: [
    {
      id: "envoy-proxy",
      title: "Envoy and modern L7 proxies",
      mins: 100,
      summary: "Read and write Envoy configuration with confidence: listeners, filter chains, routes, clusters and endpoints. You will understand how xDS control planes drive Envoy, tune retries, timeouts, outlier detection and circuit breaking, and use the admin interface and access log response flags to explain any 503.",
      sections: [
        {
          h: "Why Envoy exists",
          p: [
            "Envoy was built at Lyft to fix a microservices problem: every service had its own retry logic, its own timeouts and its own half-working metrics, written in different languages. Envoy moves that logic out of the application into a proxy that sits next to it or at the edge. The app talks plain HTTP to localhost or to a gateway, and the proxy handles retries, load balancing, TLS and telemetry the same way for every service.",
            "Three design choices made Envoy the default data plane of the cloud-native world. Everything is configurable through APIs (xDS), so a control plane can change routing without restarts. It is L7 aware for HTTP/1.1, HTTP/2, HTTP/3 and gRPC, not just a TCP forwarder. And it emits detailed stats, traces and access logs by default, so the network stops being a black box.",
            "Envoy uses a small number of threads: one main thread for config and admin, plus worker threads (one per core by default, set with --concurrency). Each connection is owned by a single worker for its life, so there is little locking. This matters for sizing: a sidecar given 2 workers on a busy pod can become the bottleneck."
          ]
        },
        {
          h: "The config model: listener, filter chain, route, cluster, endpoint",
          p: [
            "Follow one request through Envoy. A listener binds an address and port. The listener picks a filter chain (for example by SNI or destination port). The network filters in that chain process the bytes; for HTTP the key one is the HTTP connection manager (HCM). The HCM runs HTTP filters in order and ends with the router filter, which matches the request against a route table and picks a cluster.",
            "A cluster is a named group of upstream hosts with its own load balancing policy, connection pool, timeouts, health checks, circuit breakers and outlier detection. Endpoints are the actual IP and port pairs in the cluster. Discovery type decides where endpoints come from: STATIC (listed in config), STRICT_DNS (resolve a name, use every returned IP), LOGICAL_DNS (use one IP, for large external hosts) or EDS (pushed by a control plane).",
            "Interview tip: when you see a 503, ask which stage failed. No listener means connection refused. No route match is a 404 with the NR flag. A route to a cluster with no healthy hosts gives 503 with UH. A failed connect gives 503 with UF. Each stage has its own stats."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Minimal Envoy v3 static config: one listener, one route, one cluster",
              "static_resources:",
              "  listeners:",
              "  - name: http",
              "    address: { socket_address: { address: 0.0.0.0, port_value: 10000 } }",
              "    filter_chains:",
              "    - filters:",
              "      - name: envoy.filters.network.http_connection_manager",
              "        typed_config:",
              "          '@type': type.googleapis.com/envoy.extensions.filters.network.http_connection_manager.v3.HttpConnectionManager",
              "          stat_prefix: http",
              "          route_config:",
              "            virtual_hosts:",
              "            - name: all",
              "              domains: ['*']",
              "              routes:",
              "              - match: { prefix: / }",
              "                route: { cluster: web, timeout: 5s }",
              "          http_filters:",
              "          - name: envoy.filters.http.router   # must be last",
              "            typed_config:",
              "              '@type': type.googleapis.com/envoy.extensions.filters.http.router.v3.Router",
              "  clusters:",
              "  - name: web",
              "    type: STRICT_DNS            # every A record becomes an endpoint",
              "    connect_timeout: 0.5s",
              "    load_assignment:",
              "      cluster_name: web",
              "      endpoints:",
              "      - lb_endpoints:",
              "        - endpoint: { address: { socket_address: { address: web, port_value: 8080 } } }"
            ]
          }
        },
        {
          h: "xDS: how control planes drive Envoy",
          p: [
            "In production nobody hand-writes Envoy config for hundreds of services. A control plane watches a source of truth (Kubernetes Services, Gateway API objects, Istio CRDs) and streams config to Envoy over gRPC using the xDS APIs. LDS sends listeners, RDS routes, CDS clusters, EDS endpoints and SDS secrets such as TLS certificates. ADS multiplexes all of them on one stream so the control plane can order updates.",
            "Ordering matters because of make-before-break. If a route pointing to a new cluster arrives before the cluster exists, requests fail with 503 until CDS catches up. A good control plane sends CDS and EDS before LDS and RDS when adding things, and removes routes before clusters when deleting. Delta (incremental) xDS sends only what changed, which matters when a mesh has thousands of endpoints that churn during deploys.",
            "Envoy keeps serving the last good config if the control plane goes away. That is a key resilience property: an istiod or Envoy Gateway outage stops new changes, but existing traffic keeps flowing. Rejected config shows up as update_rejected stats and a NACK, not a crash."
          ],
          list: [
            "istiod: the Istio control plane, serves xDS to sidecars, waypoints and gateways",
            "Envoy Gateway: translates Gateway API objects into xDS for a managed Envoy fleet",
            "Contour: an older Envoy-based ingress controller (VMware origin) with its HTTPProxy CRD plus Gateway API",
            "go-control-plane and java-control-plane: libraries to build your own control plane",
            "AWS App Mesh used Envoy too, but AWS ended support on 30 September 2026; teams moved to Amazon ECS Service Connect or VPC Lattice"
          ]
        },
        {
          h: "Resilience knobs: timeouts, retries, outlier detection, circuit breaking",
          p: [
            "Timeouts come first. Set a route timeout (total time for the request, including retries) and a per_try_timeout for each attempt. The default route timeout is 15 seconds, which is too long for most internal APIs. Connect timeout on the cluster should be short, well under a second, inside a data center.",
            "Retries hide transient failures but multiply load. Retry only on safe conditions (connect-failure, reset, refused-stream, and 5xx for idempotent calls), cap num_retries at 1 to 3, use the previous_hosts predicate so the retry goes to a different host, and set a retry budget so retries can never exceed a percentage of active requests. Without a budget, a slow dependency turns 1,000 rps into 3,000 rps and you build a retry storm.",
            "Outlier detection is passive health checking. Envoy watches real responses and ejects a host that returns too many consecutive 5xx or gateway errors, for a base ejection time that grows each time it is ejected again. max_ejection_percent stops it from ejecting the whole cluster. Circuit breakers are different: they cap max connections, pending requests, concurrent requests and retries per cluster, and fail fast with 503 and the UO flag when the cap is hit."
          ],
          list: [
            "Outlier detection needs per-pod endpoints. If the cluster points at one Kubernetes ClusterIP, Envoy sees one host and cannot eject a bad pod. Use EDS or a headless Service.",
            "Retries and outlier detection cooperate: the retry lands on a healthy host while the bad one is being ejected.",
            "Never retry non-idempotent POSTs on 5xx unless the API uses idempotency keys."
          ]
        },
        {
          h: "Observability and the admin interface",
          p: [
            "Envoy emits thousands of counters and histograms. The ones you use most: upstream_rq_xx by status class, upstream_cx_connect_fail, upstream_rq_retry, upstream_rq_pending_overflow (circuit breaker tripped), outlier_detection.ejections_active, and the downstream request time histograms. Expose them on /stats/prometheus and scrape them.",
            "The access log is the fastest debugging tool. The RESPONSE_FLAGS field explains why Envoy produced a response: UF upstream connection failure, UH no healthy upstream, UO overflow from a circuit breaker, URX retry limit exceeded, UT upstream request timeout, UC upstream connection terminated, NR no route, DC downstream disconnected. Add UPSTREAM_TRANSPORT_FAILURE_REASON to see TLS errors.",
            "The admin interface (port 9901 by convention) shows live state: /config_dump for the effective config, /clusters for every endpoint with health flags and counters, /stats, /ready, /server_info and /logging to change log level at runtime. It can also drain or quit the process, so bind it to localhost or a private port, never to the internet."
          ],
          code: {
            lang: "bash",
            src: [
              "# Effective config (what Envoy actually runs, not what you think you sent)",
              "curl -s localhost:9901/config_dump | jq '.configs[].\"@type\"'",
              "# Endpoint health per cluster: look for failed_outlier_check or health_flags",
              "curl -s localhost:9901/clusters | grep -E 'health_flags|cx_connect_fail'",
              "# Only retry and overflow stats",
              "curl -s 'localhost:9901/stats?filter=retry|overflow|ejections'",
              "# Turn on debug logs for the connection pool without a restart",
              "curl -s -X POST 'localhost:9901/logging?pool=debug'"
            ]
          }
        },
        {
          h: "Envoy vs Nginx vs HAProxy, and where you will meet Envoy",
          p: [
            "Nginx is a superb web server and reverse proxy with a file-based config and graceful reloads. It shines at static content, caching and classic ingress. HAProxy is a very fast, very stable L4 and L7 load balancer with a runtime API and excellent connection handling. Envoy trades some simplicity for an API-first design: config is pushed live over xDS, observability is built in, and it speaks HTTP/2, gRPC and HTTP/3 on both sides.",
            "Pick Nginx or HAProxy when you have a small, mostly static set of backends and a team that knows them. Pick Envoy when a control plane needs to change routing every few seconds, when you need rich per-route resilience, or when you want the same proxy at the edge and between services. Envoy extends through C++ filters, Lua, Wasm, ext_authz (call an auth service) and ext_proc (stream the request to an external processor).",
            "In late 2026 you meet Envoy in Istio sidecars, Istio ambient waypoints and gateways, Envoy Gateway, Contour, Gloo, Emissary, Cilium (embedded Envoy for L7 policy and Gateway API), and many cloud load balancers that use Envoy internally. Note that the Kubernetes community retired the ingress-nginx controller in March 2026, which pushed many teams toward Gateway API implementations, several of them built on Envoy."
          ]
        }
      ],
      cheats: [
        ["Listener", "Address and port Envoy accepts connections on; holds filter chains"],
        ["HTTP connection manager (HCM)", "Network filter that parses HTTP and runs the HTTP filter chain"],
        ["Router filter", "Last HTTP filter; matches routes and forwards to a cluster"],
        ["Cluster / endpoint", "Named upstream pool with LB and resilience policy / one IP:port in it"],
        ["LDS RDS CDS EDS SDS ADS", "xDS APIs for listeners, routes, clusters, endpoints, secrets; ADS aggregates them"],
        ["retry_policy + retry_budget", "Retry on safe conditions; cap retries as a percent of active requests"],
        ["outlier_detection", "Passive health check that ejects hosts after consecutive errors"],
        ["circuit_breakers", "Caps connections, pending requests, requests, retries per cluster"],
        ["UF / UH / UO / URX / UT / NR", "Connect failure / no healthy host / overflow / retries exhausted / timeout / no route"],
        ["localhost:9901/config_dump", "Show the effective running config"],
        ["localhost:9901/clusters", "Show endpoints, health flags and per-host counters"],
        ["envoy --mode validate -c envoy.yaml", "Check a config file without serving traffic"]
      ],
      lab: {
        goal: "Run Envoy in a kind cluster in front of two backends, route /api and / to different clusters, then break a backend and watch retries and outlier detection in the admin stats and access log.",
        steps: [
          "Create a cluster: kind create cluster --name envoy-lab",
          "Deploy two backends and headless Services so Envoy sees each pod: kubectl create deployment api --image=hashicorp/http-echo --replicas=3 -- /http-echo -text=api -listen=:8080 ; kubectl create deployment web --image=hashicorp/http-echo -- /http-echo -text=web -listen=:8080 ; kubectl create service clusterip api --clusterip=None --tcp=8080:8080 ; kubectl create service clusterip web --clusterip=None --tcp=8080:8080",
          "Write envoy.yaml with a listener on 10000, routes for /api (path_separated_prefix) and /, STRICT_DNS clusters api.default.svc.cluster.local and web.default.svc.cluster.local, retries, timeouts, outlier detection, a stdout access log and admin on 9901 (start from the reference YAML in the problem pb-m7-envoy-static-routing and change the socket addresses to the FQDNs). Validate it: docker run --rm -v $PWD/envoy.yaml:/e.yaml envoyproxy/envoy:v1.36-latest --mode validate -c /e.yaml",
          "Load it and run Envoy: kubectl create configmap envoy-config --from-file=envoy.yaml ; apply a Deployment named envoy using image envoyproxy/envoy:v1.36-latest with the ConfigMap mounted at /etc/envoy (the image's default command reads /etc/envoy/envoy.yaml)",
          "Port-forward and test: kubectl port-forward deploy/envoy 10000:10000 9901:9901 ; curl localhost:10000/api ; curl localhost:10000/ ; curl localhost:10000/apiary (should go to web, proving the separated prefix works)",
          "Add a bad endpoint: kubectl run api-bad --image=nginx --labels=app=api . The pod carries app=api, so the headless Service's DNS now includes it, but nginx listens on 80, not 8080, so every connection Envoy makes to it is refused (a local-origin failure)",
          "Send 200 requests (for i in $(seq 200); do curl -s -o /dev/null -w '%{http_code}\\n' localhost:10000/api; done | sort | uniq -c) and read curl -s 'localhost:9901/stats?filter=api_service.*(retry|outlier|cx_connect_fail)' and curl -s localhost:9901/clusters | grep failed_outlier_check",
          "Tear down: kind delete cluster --name envoy-lab"
        ],
        check: "Requests to /api still return 200 almost every time while the bad endpoint exists; stats show upstream_rq_retry and outlier_detection.ejections_enforced_total greater than zero, /clusters marks the bad host failed_outlier_check, and the access log shows URX or UF flags only on the rare requests that failed."
      },
      interview: [
        {
          q: "Walk me through how a request flows through Envoy.",
          a: "A listener accepts the TCP connection and selects a filter chain, for example by SNI. Network filters run; for HTTP the HTTP connection manager decodes the protocol and runs HTTP filters such as ext_authz, rate limit and fault injection, ending with the router. The router matches the virtual host and route, then picks a cluster, and the cluster's load balancer picks a healthy endpoint from its connection pool. Retries, timeouts and circuit breakers apply at the router and cluster level, and stats and the access log are written at the end. Knowing these stages lets me map any failure to a stage and a response flag."
        },
        {
          q: "What is the difference between outlier detection, active health checking and circuit breaking?",
          a: "Active health checking sends probes to each host on a timer and marks it unhealthy if probes fail; it catches dead hosts even with no traffic but costs extra requests. Outlier detection is passive: it watches real traffic and ejects hosts that return consecutive errors, so it catches hosts that pass a shallow health check but fail real requests. Circuit breaking does not judge hosts at all; it caps how many connections, pending requests and retries a cluster may have and fails fast when the cap is hit, protecting both the caller and the upstream. In practice I use outlier detection plus circuit breakers everywhere and add active checks for edge or low-traffic clusters."
        },
        {
          q: "How do you stop retries from causing a retry storm?",
          a: "Limit attempts to one or two, retry only on conditions that are safe such as connect failures and resets, and only retry 5xx on idempotent operations. Set a per-try timeout below the overall route timeout so a retry is still possible within the budget. Add a retry budget in the cluster circuit breakers, for example 20 percent of active requests, so retries can never multiply load beyond that. Finally, retry at one layer only: if the edge gateway, the mesh and the client library all retry three times you get 27 attempts per user request."
        },
        {
          q: "Why would you choose Envoy over Nginx for a new platform?",
          a: "I would choose Envoy when config must change dynamically and often, because xDS pushes updates without reloads and a control plane can own them. Envoy also gives per-route retries, outlier detection, rich stats and tracing out of the box, and first-class HTTP/2, gRPC and HTTP/3 on both sides. The trade-off is complexity: Envoy config is verbose and hard to hand-write, so you almost always pair it with a control plane like Envoy Gateway or Istio. For a simple reverse proxy with a few static backends or for serving static files, Nginx or HAProxy is simpler and perfectly fine."
        },
        {
          q: "Users see 503s from an Envoy gateway. How do you start?",
          a: "I read the access log for the failing requests and check the response flags and upstream host. UH points to no healthy endpoints, so I check /clusters, EDS and outlier ejections. UF or a transport failure reason points to connect or TLS problems with the upstream. UO means a circuit breaker tripped, so I compare limits with load. UC on an otherwise healthy upstream often means the app closed an idle keep-alive connection that Envoy reused, which I fix by making the proxy idle timeout shorter than the app's or by retrying on reset."
        }
      ],
      quiz: [
        {
          q: "Envoy returns 503 and the access log shows the flag UH. What does it mean?",
          options: ["The route table had no match", "There were no healthy hosts in the selected cluster", "The upstream took longer than the route timeout", "The client disconnected before the response"],
          answer: 1,
          why: "UH is no healthy upstream: every endpoint was missing, unhealthy or ejected. No route is NR (usually a 404), a timeout is UT (504), and a client disconnect is DC."
        },
        {
          q: "Which xDS API delivers the IP and port list of a cluster's hosts?",
          options: ["LDS", "RDS", "CDS", "EDS"],
          answer: 3,
          why: "EDS (Endpoint Discovery Service) sends endpoints. LDS sends listeners, RDS route tables, CDS cluster definitions such as LB policy and timeouts."
        },
        {
          q: "An Envoy cluster points at a Kubernetes ClusterIP Service with STRICT_DNS. Outlier detection never ejects a bad pod. Why?",
          options: ["The ClusterIP resolves to one virtual IP, so Envoy sees a single host and kube-proxy picks the pod", "Outlier detection only works with HTTP/2", "STRICT_DNS disables outlier detection", "The admin interface must be enabled for ejection"],
          answer: 0,
          why: "Envoy can only eject hosts it can see. A ClusterIP is one address, and pod choice happens below Envoy. Use a headless Service or EDS so each pod is an endpoint. The other options are false."
        },
        {
          q: "What does a retry budget in Envoy's circuit breakers do?",
          options: ["Retries every request a fixed number of times", "Sets the per-try timeout", "Limits concurrent retries to a percentage of active requests so retries cannot multiply load", "Ejects hosts after too many retries"],
          answer: 2,
          why: "retry_budget caps active retries as a percent of active requests (with a small minimum), which prevents retry storms. Per-try timeout lives in the route retry policy, and ejection is outlier detection."
        }
      ]
    },
    {
      id: "service-mesh",
      title: "Service mesh with Istio and Linkerd",
      mins: 110,
      summary: "Decide when a service mesh is worth it and when it is not. You will explain sidecar versus Istio ambient mode, set up mTLS with workload identity, shift traffic for canaries, write authorization policies, read mesh telemetry, and compare Istio with Linkerd on cost and complexity.",
      sections: [
        {
          h: "What a mesh solves, and when not to use one",
          p: [
            "A service mesh moves cross-cutting network concerns out of application code and into a uniform proxy layer run by a control plane. You get four things: encryption and identity for every connection (mTLS), traffic control (retries, timeouts, canary splits, fault injection), policy (which service may call which), and consistent golden-signal telemetry for every hop, all without changing app code.",
            "Do not add a mesh because it is fashionable. It adds a control plane to run and upgrade, extra CPU and memory per pod or node, extra latency per hop, and a new failure domain your on-call must understand. If you have 15 services in one language with a good client library, Kubernetes NetworkPolicy, cert-manager and OpenTelemetry may be enough.",
            "A mesh pays off when you have many services in several languages, a compliance need for encryption in transit and strong service identity (zero trust, PCI, HIPAA), frequent progressive delivery, or a need to see the call graph. A good interview answer names the requirement first and the tool second."
          ]
        },
        {
          h: "Sidecar vs ambient: two data plane models",
          p: [
            "In the classic sidecar model every pod gets an Envoy container (istio-proxy) injected by a mutating webhook, and iptables rules (or the Istio CNI plugin) redirect the pod's traffic through it. It is powerful and battle tested, but you pay for one proxy per pod, upgrades need pod restarts, and the sidecar can race the app at startup and shutdown. Kubernetes native sidecar containers (restartable init containers, stable since 1.33) fix most ordering and Job completion problems, and Istio can use them.",
            "Istio ambient mode, generally available since Istio 1.24, splits the data plane in two layers. ztunnel is a Rust node proxy run as a DaemonSet that handles L4: it captures pod traffic, does mTLS using each workload's own identity, and enforces L4 authorization. When you need L7 features (HTTP routing, retries, header-based policy) you deploy a waypoint, an Envoy proxy per namespace or per service account, and only traffic for those services passes through it.",
            "Ambient cuts resource cost sharply, removes pod restarts for joining or upgrading the mesh, and lets you adopt mTLS first and L7 later. The trade-offs: ztunnel is a shared per-node component (a bug or overload affects every pod on that node), L7 traffic takes an extra hop through the waypoint, and some advanced sidecar features and multi-cluster topologies matured later. Know both models and say which you would pick for which workload."
          ],
          code: {
            lang: "bash",
            src: [
              "# Istio ambient: add a namespace to the mesh with no pod restarts",
              "istioctl install --set profile=ambient --skip-confirmation",
              "kubectl label namespace shop istio.io/dataplane-mode=ambient",
              "# Add L7 processing for the namespace via a waypoint proxy",
              "istioctl waypoint apply -n shop --enroll-namespace --wait",
              "",
              "# Istio sidecar mode instead: label, then restart pods to inject",
              "kubectl label namespace shop istio-injection=enabled",
              "kubectl rollout restart deployment -n shop"
            ]
          }
        },
        {
          h: "mTLS and workload identity",
          p: [
            "Every workload gets an X.509 certificate whose identity is a SPIFFE ID derived from its Kubernetes service account, for example spiffe://cluster.local/ns/shop/sa/checkout. The control plane (istiod, or Linkerd's identity service) acts as a CA, issues short-lived certs (24 hours by default in Istio) and rotates them automatically. Identity comes from the service account, not the IP, so policies survive pod churn and NAT.",
            "Istio's PeerAuthentication sets what a server accepts. PERMISSIVE accepts both mTLS and plaintext, which is how you migrate. STRICT accepts only mTLS. Clients automatically use mTLS to destinations that have a mesh proxy (auto mTLS). The classic outage is flipping to STRICT while some callers are still outside the mesh: an un-injected pod, a CronJob, a node-level health checker or a load balancer that talks straight to pod IPs.",
            "For production, plug in your own root or intermediate CA (cert-manager istio-csr, Vault, or a cloud private CA) so identities chain to something you control, and monitor cert expiry. SPIRE can supply SPIFFE identities across Kubernetes, VMs and multiple clusters."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Mesh-wide STRICT mTLS (apply only after every caller is in the mesh)",
              "apiVersion: security.istio.io/v1",
              "kind: PeerAuthentication",
              "metadata: { name: default, namespace: istio-system }",
              "spec:",
              "  mtls: { mode: STRICT }",
              "---",
              "# Only the frontend service account may call checkout, and only with GET or POST",
              "apiVersion: security.istio.io/v1",
              "kind: AuthorizationPolicy",
              "metadata: { name: checkout-allow, namespace: shop }",
              "spec:",
              "  selector: { matchLabels: { app: checkout } }   # in ambient, use targetRefs to the waypoint for L7 rules",
              "  action: ALLOW",
              "  rules:",
              "  - from: [ { source: { principals: [ cluster.local/ns/shop/sa/frontend ] } } ]",
              "    to:   [ { operation: { methods: [ GET, POST ] } } ]"
            ]
          }
        },
        {
          h: "Traffic shifting, canaries, retries and timeouts",
          p: [
            "Istio's classic API uses a DestinationRule to define subsets (v1, v2 by pod label) plus connection pool and outlier settings, and a VirtualService to route by weight, header or path to those subsets with retries and timeouts. The newer path is Gateway API: an HTTPRoute whose parentRefs is a Service (the GAMMA initiative) splits traffic by weight to v1 and v2 Services. Ambient waypoints are configured through Gateway API, so learn HTTPRoute.",
            "A canary goes 1, 5, 25, 50, 100 percent while you compare error rate and latency of v2 against v1. Argo Rollouts or Flagger can drive the weights automatically and roll back on bad metrics. Header-based routing (x-canary: true) lets testers hit v2 before any real users do.",
            "Mesh retries and timeouts work like Envoy's, because they are Envoy's. Set them deliberately, per route, and coordinate with app-level retries. Istio's default retry policy (2 attempts on connect failures and some 503 cases) already exists, so adding a client retry on top multiplies attempts."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Gateway API (GAMMA) canary inside the mesh: 90/10 split with a timeout",
              "apiVersion: gateway.networking.k8s.io/v1",
              "kind: HTTPRoute",
              "metadata: { name: reviews, namespace: shop }",
              "spec:",
              "  parentRefs:",
              "  - { group: \"\", kind: Service, name: reviews, port: 9080 }",
              "  rules:",
              "  - matches: [ { headers: [ { name: x-canary, value: \"true\" } ] } ]",
              "    backendRefs: [ { name: reviews-v2, port: 9080 } ]",
              "  - backendRefs:",
              "    - { name: reviews-v1, port: 9080, weight: 90 }",
              "    - { name: reviews-v2, port: 9080, weight: 10 }",
              "    timeouts: { request: 2s }"
            ]
          }
        },
        {
          h: "Mesh observability",
          p: [
            "Every proxy reports request count, duration and size with labels for source and destination workload, response code and protocol. In Istio these are istio_requests_total and istio_request_duration_milliseconds; in Linkerd, response_total and response_latency_ms. You get RED metrics for every service edge without touching code, and tools like Kiali or Linkerd viz draw the live service graph.",
            "Tracing still needs the app to forward trace headers (traceparent for W3C/OpenTelemetry) from inbound to outbound calls. The mesh creates spans per hop but cannot link them if the app drops the headers. This is a common interview trap.",
            "Watch cardinality. Per-workload, per-response-code, per-path labels across 300 services can produce millions of series. Drop or aggregate labels you do not use, and scrape proxies at a sensible interval."
          ]
        },
        {
          h: "Linkerd's simpler model, and the real cost of any mesh",
          p: [
            "Linkerd uses a tiny Rust micro-proxy (linkerd2-proxy) as a sidecar instead of Envoy. mTLS is on by default with no config, the CRD surface is small, and it is known for low resource use and easy operations. It supports retries, timeouts, traffic splitting via Gateway API HTTPRoute, authorization policy and multi-cluster. It has fewer knobs than Istio: no Wasm or arbitrary Envoy filters, and fewer edge features.",
            "Know the licensing story: since 2024 the open source project publishes edge releases, and stable release builds come from Buoyant (free for small companies, paid above that). Check the current terms before you recommend it.",
            "Every mesh costs something. A sidecar typically adds sub-millisecond to a few milliseconds per hop at p50 and more at p99, plus tens of MB of memory and some CPU per pod; multiply by thousands of pods. Ambient moves most of that to per-node ztunnels and optional waypoints. Budget for it, measure p99 before and after, and set proxy CPU requests so the proxy is not throttled."
          ]
        }
      ],
      cheats: [
        ["istioctl install --set profile=ambient", "Install Istio with ztunnel and the CNI for ambient mode"],
        ["istio.io/dataplane-mode=ambient", "Namespace label that enrolls pods in ambient (no restart)"],
        ["istioctl waypoint apply --enroll-namespace", "Create a waypoint and route the namespace's L7 traffic through it"],
        ["PeerAuthentication PERMISSIVE / STRICT", "Accept plaintext and mTLS / accept only mTLS"],
        ["AuthorizationPolicy", "ALLOW, DENY or CUSTOM rules by principal, namespace, method, path"],
        ["DestinationRule + VirtualService", "Classic Istio subsets and routing (weights, retries, timeouts)"],
        ["HTTPRoute with Service parentRef", "GAMMA: Gateway API routing inside the mesh"],
        ["SPIFFE ID", "spiffe://trust-domain/ns/NS/sa/SA workload identity in the cert"],
        ["istioctl analyze / proxy-status", "Find config errors / check proxies are in sync with istiod"],
        ["istioctl proxy-config cluster|route|secret POD", "Dump a sidecar or waypoint's Envoy config or certs"],
        ["linkerd check / linkerd viz stat deploy", "Validate a Linkerd install / live golden metrics"]
      ],
      lab: {
        goal: "Install Istio in ambient mode on kind, prove mTLS and identity between two workloads, enforce STRICT mTLS and an L7 authorization policy through a waypoint, and run a weighted canary with HTTPRoute.",
        steps: [
          "Create a cluster and get istioctl plus samples: kind create cluster --name mesh ; curl -L https://istio.io/downloadIstio | sh - ; cd istio-* ; export PATH=$PWD/bin:$PATH",
          "Install Gateway API CRDs and Istio ambient: kubectl apply -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.6.0/standard-install.yaml ; istioctl install --set profile=ambient --skip-confirmation ; kubectl get pods -n istio-system (istiod, istio-cni and ztunnel should be Running)",
          "Enroll the default namespace and deploy samples: kubectl label namespace default istio.io/dataplane-mode=ambient ; kubectl apply -f samples/httpbin/httpbin.yaml -f samples/curl/curl.yaml ; kubectl exec deploy/curl -- curl -s httpbin:8000/headers",
          "Confirm mTLS and identity in ztunnel logs: kubectl logs -n istio-system ds/ztunnel | grep httpbin (look for src.identity and dst.identity SPIFFE IDs)",
          "Prove STRICT blocks outsiders: kubectl create ns outside ; kubectl apply -n outside -f samples/curl/curl.yaml ; apply a PeerAuthentication named default in istio-system with mode STRICT ; kubectl exec -n outside deploy/curl -- curl -s -m 3 httpbin.default:8000/get (should fail) while the in-mesh curl still works",
          "Add a waypoint and an L7 policy: istioctl waypoint apply -n default --enroll-namespace --wait ; apply an AuthorizationPolicy with targetRefs to Gateway waypoint that allows only GET from principal cluster.local/ns/default/sa/curl ; kubectl exec deploy/curl -- curl -s -X DELETE -o /dev/null -w '%{http_code}' httpbin:8000/delete (expect 403)",
          "Canary: deploy two echo Deployments and Services (echo-v1, echo-v2) plus a Service echo selecting both, then apply an HTTPRoute with parentRefs Service echo and weights 80/20 ; run 100 requests from curl and count responses",
          "Clean up: kind delete cluster --name mesh"
        ],
        check: "In-mesh calls succeed and ztunnel logs show SPIFFE identities; the outside namespace is refused under STRICT; DELETE returns 403 while GET returns 200; the canary counts land near 80/20."
      },
      interview: [
        {
          q: "When would you advise against a service mesh?",
          a: "When the problem can be solved with less: a small number of services, one language with a shared client library, and no hard requirement for mTLS everywhere. A mesh adds a control plane to upgrade, extra latency and resources per hop, and a new layer on-call engineers must debug. I would first ask what the requirement is: encryption in transit, identity-based policy, progressive delivery, or visibility. If only visibility is needed, OpenTelemetry may do; if only L3/L4 isolation, NetworkPolicy may do. I recommend a mesh when several of those needs stack up across many teams."
        },
        {
          q: "Explain Istio ambient mode and how it differs from sidecars.",
          a: "In sidecar mode each pod has its own Envoy, which gives full L7 features per pod but costs resources per pod and needs restarts to inject or upgrade. Ambient splits the data plane: a per-node ztunnel handles L4 mTLS, identity and L4 policy for all pods on the node, and optional waypoint proxies (Envoy) handle L7 only for services that need it. Joining the mesh is just a namespace label with no restarts. The trade-off is that ztunnel is shared per node, so its health affects every pod there, and L7 traffic takes an extra hop via the waypoint. I would use ambient by default for broad mTLS coverage and add waypoints where I need L7 routing or policy."
        },
        {
          q: "How does mesh mTLS establish identity, and why is that better than IP-based rules?",
          a: "The control plane acts as a CA and issues each workload a short-lived certificate whose SAN is a SPIFFE ID built from its namespace and service account. On each connection both sides present certs, so the server knows exactly which workload is calling and the traffic is encrypted. Authorization policies then reference principals, not IPs. IPs are recycled constantly in Kubernetes and hidden by NAT, so IP rules are fragile and can be spoofed inside the network, while cert-based identity is cryptographic and follows the workload."
        },
        {
          q: "How would you run a canary with a mesh?",
          a: "Deploy v2 alongside v1 with distinct labels or Services, then route a small weight such as 1 or 5 percent to v2 with an HTTPRoute or VirtualService, optionally with header-based routing for internal testers first. Compare v2's error rate and p99 latency against v1 using mesh metrics, ideally automated by Argo Rollouts or Flagger with analysis templates and automatic rollback. Step up weights with bake time between steps. Watch for state-related issues the split does not catch, like database schema changes, which need expand-and-contract migrations."
        },
        {
          q: "Compare Istio and Linkerd.",
          a: "Linkerd uses a small Rust sidecar proxy, turns on mTLS with zero config and has a small API, so it is simpler to operate and usually lighter. Istio uses Envoy, has far more features (ambient mode, Wasm and Envoy extensibility, rich traffic and egress control, many gateway options) and a bigger community footprint, at the cost of complexity. Linkerd's stable builds now come from Buoyant with commercial terms above a size threshold, which matters for some companies. I pick Linkerd for teams that want mTLS and golden metrics with minimal effort, and Istio when they need ambient mode or advanced traffic and policy features."
        },
        {
          q: "Tracing shows each hop as a separate trace even with Istio installed. Why?",
          a: "The proxies create spans, but they cannot connect the inbound request to the outbound calls the app makes, because that happens inside the app. The application must copy the trace context headers, traceparent for W3C or the B3 headers, from the incoming request to its outgoing requests. The fix is to instrument the app with OpenTelemetry or at least forward those headers. This is the one part of tracing a mesh cannot do for you."
        }
      ],
      quiz: [
        {
          q: "In Istio ambient mode, which component handles L4 mTLS for pods on a node?",
          options: ["The waypoint proxy", "istiod", "ztunnel", "The ingress gateway"],
          answer: 2,
          why: "ztunnel is the per-node L4 proxy that does mTLS and L4 policy. Waypoints are optional L7 Envoy proxies, istiod is the control plane, and the ingress gateway handles north-south traffic."
        },
        {
          q: "You switch PeerAuthentication to STRICT and a nightly CronJob starts failing to reach a service. Most likely cause?",
          options: ["The CronJob pod is not in the mesh, so it sends plaintext that STRICT rejects", "STRICT disables DNS", "The CronJob needs a waypoint", "STRICT mode blocks all batch workloads"],
          answer: 0,
          why: "STRICT servers reject plaintext. A workload outside the mesh (namespace not labeled, injection disabled) has no proxy to originate mTLS. The other options are false."
        },
        {
          q: "Which mesh feature still requires application changes?",
          options: ["mTLS between services", "Per-service request metrics", "Retries on connect failure", "Distributed tracing that links spans across hops"],
          answer: 3,
          why: "The app must forward trace context headers so the outbound span joins the inbound trace. mTLS, metrics and retries are all done by the proxy."
        },
        {
          q: "What does the GAMMA initiative add to Gateway API?",
          options: ["A new proxy written in Rust", "Using routes such as HTTPRoute with a Service as parent to configure east-west mesh traffic", "Global DNS load balancing", "A replacement for NetworkPolicy"],
          answer: 1,
          why: "GAMMA defines how Gateway API route types attach to Services for in-mesh traffic, so Istio, Linkerd and others share one routing API. The other options are unrelated."
        }
      ]
    },
    {
      id: "ebpf-cilium",
      title: "eBPF and Cilium",
      mins: 100,
      summary: "Explain what eBPF is and why it changed Linux networking, security and observability. You will run Cilium as the CNI with kube-proxy replacement on kind, write identity-based and L7 network policies, watch flows with Hubble, and know where Tetragon and bpftrace fit, along with the kernel and operational trade-offs.",
      sections: [
        {
          h: "What eBPF is",
          p: [
            "eBPF lets you run small, sandboxed programs inside the Linux kernel when an event happens, without writing a kernel module or rebooting. You write the program in restricted C or Rust, compile it to eBPF bytecode, and load it with a system call. The kernel verifies it, JIT-compiles it to native code, and attaches it to a hook.",
            "The verifier is what makes this safe enough for production. It walks every possible path of the program and rejects it if it could loop forever, read out of bounds, dereference an unchecked pointer or call a helper it is not allowed to. That is why eBPF programs are small and why some logic is awkward to express. A crashing kernel module takes down the node; an eBPF program that fails verification simply does not load.",
            "Maps are the shared memory of eBPF: hash tables, arrays, LRU tables, per-CPU variants, ring buffers and more. Programs store state in maps, and user space reads and writes them. Cilium keeps service backends, policy decisions and connection tracking in maps. BTF and CO-RE (compile once, run everywhere) let one compiled program run across kernel versions by relocating struct offsets at load time."
          ]
        },
        {
          h: "Where eBPF programs attach",
          p: [
            "The hook decides what the program can see and do. Networking hooks can drop, redirect or rewrite packets. Tracing hooks observe function calls and events. Security hooks can allow or deny actions.",
            "For interviews, remember the trade-off between XDP and tc: XDP is faster because it runs before the kernel allocates a socket buffer, but it sees only ingress and raw frames. tc sees both directions and richer packet metadata. Kprobes reach any kernel function but can break between kernel versions; tracepoints are stable."
          ],
          list: [
            "XDP: runs in the NIC driver on ingress before the kernel network stack; used for DDoS dropping and fast L4 load balancers (Meta's Katran)",
            "tc (and tcx on newer kernels): ingress and egress on an interface with full packet context; Cilium's main datapath hook",
            "cgroup socket hooks: intercept connect() and sendmsg() so a Service VIP is translated to a backend at socket level, before any packet exists",
            "kprobes and fentry: attach to almost any kernel function; powerful but tied to kernel internals",
            "tracepoints: stable, documented kernel events such as syscalls and scheduler switches",
            "uprobes: attach to functions in user space binaries, for example to trace TLS libraries",
            "LSM hooks: make security decisions such as denying a file open or exec"
          ]
        },
        {
          h: "Cilium as the CNI and kube-proxy replacement",
          p: [
            "Cilium is a Kubernetes CNI that uses eBPF for pod networking, load balancing and policy. kube-proxy traditionally implements Services with iptables rules evaluated as long chains, so large clusters with thousands of Services pay in rule update time and per-packet cost. Kubernetes now also has an nftables mode that improves this. Cilium replaces kube-proxy entirely: Service lookups are hash map lookups in eBPF, often done at connect() time, with options such as Maglev consistent hashing and direct server return.",
            "Cilium's policy model is identity-based. Each set of pod labels gets a numeric security identity, and policy is enforced on identities, not IPs. When a pod is rescheduled with a new IP, nothing has to be rewritten except the IP-to-identity map. Cilium supports standard Kubernetes NetworkPolicy plus CiliumNetworkPolicy, which adds L7 rules (HTTP method and path, Kafka topics, DNS names) and toFQDNs egress rules such as allowing only api.stripe.com.",
            "L7 policy is enforced by an Envoy proxy that Cilium manages (per node), so L7 rules cost more than L3/L4 rules, which stay in the kernel. Cilium also implements Gateway API, transparent encryption with WireGuard or IPsec, Cluster Mesh for multi-cluster, BGP for advertising Service IPs, and a sidecarless mesh mode. It is the default or a supported option on major managed platforms, for example GKE Dataplane V2 and Azure CNI Powered by Cilium."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Only frontend pods may call GET /api/v1/* on the orders service",
              "apiVersion: cilium.io/v2",
              "kind: CiliumNetworkPolicy",
              "metadata: { name: orders-l7, namespace: shop }",
              "spec:",
              "  endpointSelector: { matchLabels: { app: orders } }",
              "  ingress:",
              "  - fromEndpoints: [ { matchLabels: { app: frontend } } ]",
              "    toPorts:",
              "    - ports: [ { port: \"8080\", protocol: TCP } ]",
              "      rules:",
              "        http:",
              "        - { method: GET, path: \"/api/v1/.*\" }   # regex; other paths get 403"
            ]
          }
        },
        {
          h: "Hubble: see every flow",
          p: [
            "Hubble is Cilium's observability layer. Because Cilium already sees every packet and policy verdict in eBPF, Hubble can show flows with source and destination identity, verdict (FORWARDED, DROPPED), drop reason and, for L7-visible traffic, HTTP method, path, status and latency. hubble observe is the command you reach for when someone says the network is blocking them.",
            "Hubble Relay aggregates flows cluster-wide and Hubble UI draws a service map. Hubble metrics export to Prometheus for dashboards of drops and DNS errors. The answer to 'is it the network policy?' becomes one command instead of an afternoon of tcpdump."
          ],
          code: {
            lang: "bash",
            src: [
              "cilium hubble enable --ui          # turn on Relay and UI",
              "cilium hubble port-forward &       # Relay on localhost:4245",
              "# What is being dropped in the shop namespace, and why?",
              "hubble observe --namespace shop --verdict DROPPED",
              "# HTTP 5xx responses seen by L7 visibility",
              "hubble observe --protocol http --http-status 500+",
              "# DNS lookups from one pod (find bad egress hostnames)",
              "hubble observe --pod shop/frontend-7d9f --protocol dns"
            ]
          }
        },
        {
          h: "Tetragon and bpftrace: security and debugging",
          p: [
            "Tetragon is the Cilium project's runtime security tool. You write TracingPolicy objects that hook kprobes, tracepoints or LSM hooks, and Tetragon filters events in the kernel and reports them with Kubernetes context: which pod ran which binary, opened which sensitive file, or made which network connection. It can also enforce, for example by killing a process that writes to /etc or execs a shell in a container, which avoids the race of detect-then-react from user space. Falco is the main alternative in this space.",
            "bpftrace is a one-liner language for ad-hoc kernel tracing on a Linux host, like awk for kernel events. Use it when metrics say something is slow but not why: which process is retransmitting TCP, which files a process opens, or the latency distribution of a syscall. It needs root and kernel headers or BTF, so run it on a node or a Linux VM, not inside an unprivileged pod."
          ],
          code: {
            lang: "bash",
            src: [
              "# Count TCP retransmits by process name (Ctrl-C to print)",
              "sudo bpftrace -e 'kprobe:tcp_retransmit_skb { @[comm] = count(); }'",
              "# Which files is every process opening?",
              "sudo bpftrace -e 'tracepoint:syscalls:sys_enter_openat { printf(\"%s %s\\n\", comm, str(args.filename)); }'",
              "# Histogram of read() latency in microseconds",
              "sudo bpftrace -e 'tracepoint:syscalls:sys_enter_read { @s[tid] = nsecs; } tracepoint:syscalls:sys_exit_read /@s[tid]/ { @us = hist((nsecs - @s[tid]) / 1000); delete(@s[tid]); }'",
              "# List loaded eBPF programs and maps on a node",
              "sudo bpftool prog show ; sudo bpftool map show"
            ]
          }
        },
        {
          h: "Trade-offs and kernel requirements",
          p: [
            "eBPF features depend on the kernel. Current Cilium releases require a reasonably modern kernel (5.10 or newer is a safe floor; check the release notes) and many newer features such as tcx, netkit devices and BIG TCP want 6.x kernels. Managed node images from the big clouds are fine; old on-prem enterprise kernels are where projects stall.",
            "Operationally, Cilium is more powerful and more complex than a simple CNI. Debugging needs new tools (cilium-dbg, hubble, bpftool) and the datapath is less familiar than iptables to many engineers. Upgrades touch the datapath of every node, so test them in staging and roll them gradually. Migrating an existing cluster's CNI live is possible but delicate; most teams build a new cluster or node pool.",
            "The payoff is real at scale: fewer per-packet costs than long iptables chains, identity-based policy, deep visibility without sidecars, and one tool for networking, policy, load balancing and observability."
          ]
        }
      ],
      cheats: [
        ["Verifier", "Kernel check that proves an eBPF program is safe before loading"],
        ["Map", "Kernel key-value store shared between eBPF programs and user space"],
        ["XDP / tc", "Earliest ingress hook in the driver / interface hook for ingress and egress"],
        ["kprobe / tracepoint", "Hook any kernel function (unstable) / hook stable kernel events"],
        ["BTF + CO-RE", "Type info that lets one compiled program run on many kernels"],
        ["cilium install --set kubeProxyReplacement=true", "Install Cilium and handle Services in eBPF instead of kube-proxy"],
        ["cilium status --wait / cilium connectivity test", "Check health / run the built-in end-to-end test suite"],
        ["CiliumNetworkPolicy", "Identity-based policy with L7 (HTTP, DNS, Kafka) and toFQDNs rules"],
        ["hubble observe --verdict DROPPED", "Show dropped flows with the reason"],
        ["Tetragon TracingPolicy", "Kernel-level runtime detection and enforcement with pod context"],
        ["bpftrace -e '...'", "Ad-hoc kernel tracing one-liners on a Linux host"],
        ["bpftool prog show", "List loaded eBPF programs"]
      ],
      lab: {
        goal: "Build a kind cluster with no default CNI and no kube-proxy, install Cilium with kube-proxy replacement, enforce an L7 HTTP policy and watch allowed and dropped flows in Hubble.",
        steps: [
          "Write kind-cilium.yaml: kind: Cluster, apiVersion: kind.x-k8s.io/v1alpha4, two worker nodes, and networking with disableDefaultCNI: true and kubeProxyMode: none. Create it: kind create cluster --name cilium --config kind-cilium.yaml (nodes stay NotReady until a CNI exists)",
          "Install the cilium and hubble CLIs from their GitHub releases (or brew install cilium-cli hubble), then: cilium install --set kubeProxyReplacement=true --set k8sServiceHost=cilium-control-plane --set k8sServicePort=6443 ; cilium status --wait",
          "Confirm kube-proxy is gone and Cilium handles Services: kubectl -n kube-system get ds (no kube-proxy) ; kubectl -n kube-system exec ds/cilium -- cilium-dbg status | grep KubeProxyReplacement",
          "Deploy a server and two clients: kubectl create deployment orders --image=kennethreitz/httpbin ; kubectl expose deployment orders --port=80 ; kubectl run frontend --image=curlimages/curl --labels=app=frontend -- sleep 1d ; kubectl run intruder --image=curlimages/curl --labels=app=intruder -- sleep 1d",
          "Apply a CiliumNetworkPolicy selecting app=orders that allows only app=frontend on port 80 with HTTP rule method GET, path /get",
          "Test: kubectl exec frontend -- curl -s -o /dev/null -w '%{http_code}' orders/get (200) ; kubectl exec frontend -- curl -s -o /dev/null -w '%{http_code}' -X POST orders/post (403 from the L7 proxy) ; kubectl exec intruder -- curl -s -m 3 orders/get (times out, dropped at L3/L4)",
          "Observe: cilium hubble enable ; cilium hubble port-forward & ; hubble observe --verdict DROPPED ; hubble observe --protocol http",
          "Optional: run cilium connectivity test, then kind delete cluster --name cilium"
        ],
        check: "Nodes become Ready only after Cilium installs, there is no kube-proxy DaemonSet, GET /get from frontend returns 200, POST returns 403, the intruder times out, and Hubble shows the intruder flow as DROPPED with a policy-denied reason and the frontend HTTP flows with method, path and status."
      },
      interview: [
        {
          q: "What is eBPF and why is it safe to run in the kernel?",
          a: "eBPF is a way to run small sandboxed programs inside the Linux kernel on events such as packets, syscalls or function calls, without kernel modules. Before a program loads, the verifier checks every path: bounded loops, memory access within bounds, valid pointers and allowed helper calls only. If any check fails, the program is rejected rather than risking the kernel. It is then JIT-compiled for near-native speed. The cost is that programs must be small and simple, and features depend on kernel version."
        },
        {
          q: "Why replace kube-proxy with Cilium?",
          a: "kube-proxy in iptables mode programs Services as rule chains; with thousands of Services, updates get slow and lookups are linear-ish per packet, and debugging iptables dumps is painful. Cilium stores Services in eBPF hash maps, so lookup cost stays flat, and with socket-level load balancing it rewrites the destination at connect() time so packets go straight to a backend. It also supports Maglev and DSR for better external load balancing. The trade-offs are kernel requirements and a less familiar datapath. Kubernetes' nftables kube-proxy mode narrows the gap, so I would decide based on scale and whether I also want Cilium's policy and Hubble."
        },
        {
          q: "How does Cilium's identity-based policy differ from IP-based firewalling?",
          a: "Cilium assigns a numeric identity to each unique set of security-relevant pod labels and enforces policy between identities. IPs only map to identities in a kernel map, so when pods churn, policy does not need to be recompiled. IP rules break constantly in Kubernetes because pod IPs are ephemeral and reused. Across clusters, Cluster Mesh shares identities, and for external destinations Cilium can use DNS-aware toFQDNs rules instead of brittle IP ranges."
        },
        {
          q: "A developer says the network is dropping their requests. How do you prove or disprove it on a Cilium cluster?",
          a: "I run hubble observe filtered on their pod and on --verdict DROPPED. If there are drops, Hubble shows the drop reason, for example policy denied, and the source and destination identities, which points at the exact policy. If flows are FORWARDED and the HTTP status is a 5xx, the network delivered the request and the problem is in the app. I also check that the destination has endpoints and, for DNS issues, observe the DNS flows. This turns a blame debate into evidence in a few minutes."
        },
        {
          q: "XDP vs tc: when would you use each?",
          a: "XDP runs in the driver before the kernel builds a socket buffer, so it is the fastest place to drop or redirect packets, ideal for DDoS mitigation or L4 load balancers handling millions of packets per second. It only sees ingress and raw frames. tc hooks run later, on both ingress and egress, with full packet metadata, which suits CNI datapaths, policy and NAT. Cilium mainly uses tc, with XDP for accelerating external Service load balancing on supported NICs."
        }
      ],
      quiz: [
        {
          q: "What does the eBPF verifier do?",
          options: ["Signs programs with a vendor key", "Statically checks a program is safe (bounded, memory safe, valid helpers) before the kernel loads it", "Translates C into Rust", "Monitors programs at runtime and restarts them on crash"],
          answer: 1,
          why: "The verifier proves safety properties before loading. It does not sign, translate or supervise programs at runtime."
        },
        {
          q: "Which hook runs earliest on the ingress path and is used for very fast packet dropping?",
          options: ["tracepoint", "uprobe", "tc egress", "XDP"],
          answer: 3,
          why: "XDP runs in the driver before socket buffer allocation. Tracepoints and uprobes are tracing hooks, and tc egress is on the outbound path."
        },
        {
          q: "A CiliumNetworkPolicy allows frontend to GET /get on orders. What happens to a POST /post from frontend?",
          options: ["It is rejected by Cilium's L7 proxy with HTTP 403", "It is silently dropped at L3", "It is allowed because L4 matches", "It is redirected to /get"],
          answer: 0,
          why: "With L7 rules, traffic on that port goes through Cilium's Envoy, which returns 403 for requests that do not match. L3/L4 drops happen for non-allowed identities, not for disallowed paths from an allowed one."
        },
        {
          q: "Which tool would you use for kernel-level runtime detection and enforcement with Kubernetes pod context?",
          options: ["Hubble", "bpftool", "Tetragon", "kube-proxy"],
          answer: 2,
          why: "Tetragon hooks process, file and network events and can enforce in-kernel. Hubble is flow observability, bpftool inspects programs and maps, kube-proxy implements Services."
        }
      ]
    },
    {
      id: "gateway-api-traffic",
      title: "Gateway API and north-south traffic",
      mins: 95,
      summary: "Bring traffic into Kubernetes the modern way. You will explain why Ingress hit its limits, use GatewayClass, Gateway, HTTPRoute and GRPCRoute with clear ownership between platform and app teams, terminate TLS, route by header and weight, add rate limiting, and reason about global load balancing and multi-cluster traffic.",
      sections: [
        {
          h: "Why Ingress was not enough",
          p: [
            "The Ingress API covers host and path routing with TLS, and little else. Everything real (timeouts, header matching, traffic splitting, rewrites, rate limits) lived in controller-specific annotations, so an Ingress written for one controller did not work on another and annotations became an untyped config language. One object also mixed concerns: the platform team's load balancer and the app team's routes lived in the same resource, so delegation and RBAC were awkward.",
            "Ingress is frozen: it still works but gets no new features. In November 2025 Kubernetes SIG Network announced the retirement of the ingress-nginx controller, with maintenance ending in March 2026, which made migration to Gateway API a practical priority rather than a nice idea. The ingress2gateway tool converts many Ingress resources to Gateway API objects as a starting point."
          ]
        },
        {
          h: "The resource model and its personas",
          p: [
            "Gateway API splits ownership by role. The infrastructure provider (cloud or platform vendor) defines a GatewayClass that names a controller. The cluster operator or platform team creates Gateways: listeners with ports, hostnames, protocols, TLS certificates and which namespaces may attach routes. Application developers create routes in their own namespaces that attach to a Gateway through parentRefs.",
            "Route types match protocols: HTTPRoute, GRPCRoute (method-aware gRPC routing), and TLSRoute, TCPRoute and UDPRoute in the experimental channel. Cross-namespace references, such as a route pointing at a Service or a Gateway pointing at a Secret in another namespace, require a ReferenceGrant in the target namespace, so nobody can borrow your certs or backends without consent.",
            "Features are labeled core, extended or implementation-specific, and implementations publish conformance results. Install CRDs from the standard channel for production; the experimental channel carries newer, less stable fields. Status conditions on Gateways and routes (Accepted, Programmed, ResolvedRefs) tell you exactly why something is not working, so read them before anything else."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Platform team: one shared Gateway with HTTPS, routes allowed from labeled namespaces",
              "apiVersion: gateway.networking.k8s.io/v1",
              "kind: Gateway",
              "metadata: { name: public, namespace: infra }",
              "spec:",
              "  gatewayClassName: eg                # e.g. Envoy Gateway",
              "  listeners:",
              "  - name: https",
              "    protocol: HTTPS",
              "    port: 443",
              "    hostname: \"*.example.com\"",
              "    tls:",
              "      mode: Terminate",
              "      certificateRefs: [ { name: wildcard-example-com } ]   # Secret in infra",
              "    allowedRoutes:",
              "      namespaces:",
              "        from: Selector",
              "        selector: { matchLabels: { gateway-access: public } }",
              "  - name: http",
              "    protocol: HTTP",
              "    port: 80"
            ]
          }
        },
        {
          h: "Routing by path, header and weight",
          p: [
            "An HTTPRoute holds rules. Each rule has matches (path, headers, query params, method), filters (header modification, redirects, URL rewrites, request mirroring) and weighted backendRefs. Weighted backends are how you do blue-green and canary at the edge without a mesh. Header matches let you send beta users or internal testers to a new version first.",
            "GRPCRoute matches on gRPC service and method names instead of raw paths, which is clearer and lets implementations handle HTTP/2 correctly. Use the timeouts field on a rule for request and backend timeouts; retry support was added later and its availability depends on the implementation, so check conformance for your controller.",
            "A good pattern: put an HTTP to HTTPS redirect on the port 80 listener with a RequestRedirect filter, and let app teams own only their HTTPRoutes on the HTTPS listener."
          ],
          code: {
            lang: "yaml",
            src: [
              "apiVersion: gateway.networking.k8s.io/v1",
              "kind: HTTPRoute",
              "metadata: { name: shop, namespace: shop }",
              "spec:",
              "  parentRefs: [ { name: public, namespace: infra, sectionName: https } ]",
              "  hostnames: [ shop.example.com ]",
              "  rules:",
              "  - matches:                                  # testers see v2",
              "    - path: { type: PathPrefix, value: /api }",
              "      headers: [ { name: x-beta, value: \"1\" } ]",
              "    backendRefs: [ { name: shop-api-v2, port: 8080 } ]",
              "  - matches: [ { path: { type: PathPrefix, value: /api } } ]",
              "    timeouts: { request: 5s }",
              "    backendRefs:                              # 95/5 canary",
              "    - { name: shop-api-v1, port: 8080, weight: 95 }",
              "    - { name: shop-api-v2, port: 8080, weight: 5 }",
              "  - backendRefs: [ { name: shop-web, port: 80 } ]"
            ]
          }
        },
        {
          h: "Implementations and policy attachment",
          p: [
            "Many controllers implement Gateway API. Envoy Gateway is the Envoy project's own implementation and adds policy CRDs for rate limiting, auth, retries and circuit breaking. Istio uses Gateway API for both ingress and ambient waypoints. Cilium implements it with its embedded Envoy and eBPF. NGINX Gateway Fabric is F5's Gateway API implementation on NGINX. Others include Kong, Traefik, HAProxy, Contour and the cloud-managed ones (GKE Gateway controller, AWS Load Balancer Controller, Azure Application Gateway for Containers).",
            "Features beyond the core spec use policy attachment: a policy object with targetRefs to a Gateway, route or Service. Examples are Envoy Gateway's BackendTrafficPolicy (rate limits, retries, circuit breakers, load balancing) and SecurityPolicy (JWT, OIDC, CORS, IP allow lists), and BackendTLSPolicy in the standard API for TLS from the gateway to the backend. Choose an implementation by conformance level, the extra policies you need, who runs the data plane (in-cluster pods or a cloud load balancer), and your team's skills.",
            "Rate limiting comes in two flavors. Local rate limits are enforced per proxy replica with a token bucket, so the effective limit scales with replica count. Global rate limits call a shared rate limit service backed by Redis so the limit holds across all replicas, at the cost of an extra call and a dependency that must fail open or closed deliberately."
          ],
          code: {
            lang: "yaml",
            src: [
              "# Envoy Gateway: local rate limit of 100 requests/minute per client IP on the shop route",
              "apiVersion: gateway.envoyproxy.io/v1alpha1",
              "kind: BackendTrafficPolicy",
              "metadata: { name: shop-ratelimit, namespace: shop }",
              "spec:",
              "  targetRefs:",
              "  - { group: gateway.networking.k8s.io, kind: HTTPRoute, name: shop }",
              "  rateLimit:",
              "    type: Local",
              "    local:",
              "      rules:",
              "      - clientSelectors:",
              "        - sourceCIDR: { type: Distinct, value: 0.0.0.0/0 }",
              "        limit: { requests: 100, unit: Minute }"
            ]
          }
        },
        {
          h: "TLS termination and certificates",
          p: [
            "Terminate TLS at the Gateway for most HTTP traffic: the gateway holds the certificate, sees HTTP for routing and observability, and re-encrypts to backends if needed with BackendTLSPolicy or a mesh. Use TLS passthrough (TLSRoute) only when the backend must hold the key or terminate itself, accepting that the gateway can route on SNI only.",
            "Automate certificates with cert-manager, which can watch Gateways and issue certs from Let's Encrypt via ACME or from an internal CA, and renew them well before expiry. Alert on expiry anyway; expired certs remain one of the most common self-inflicted outages. Set minimum TLS 1.2, prefer 1.3, and enable HTTP/2 and, where your implementation supports it, HTTP/3 at the edge."
          ]
        },
        {
          h: "Global load balancing and multi-cluster traffic",
          p: [
            "A Gateway handles traffic once it reaches a cluster. Getting the user to the right cluster or region is a separate layer. DNS-based global server load balancing (Route 53 latency, geolocation, weighted or failover records with health checks; Cloudflare or NS1 load balancing) returns different IPs per user, but clients and resolvers cache answers, so failover is bounded by TTL and stale caches. Anycast fronts (Google Cloud global external load balancer, AWS Global Accelerator, Cloudflare) advertise one IP from many locations, so failover is faster and does not depend on DNS caching.",
            "Inside your fleet, the options are the Kubernetes Multi-Cluster Services API (ServiceExport and ServiceImport, implemented by GKE, Submariner and others), mesh multi-cluster (Istio multi-primary with east-west gateways, Linkerd multicluster, Cilium Cluster Mesh) and fleet-level gateways such as GKE multi-cluster Gateways. Design for active-active where data allows, keep each region able to absorb a failed peer's load, and practice failover rather than trusting it.",
            "The hard part is rarely the traffic layer: it is state. A request can be routed to another region in seconds, but its data must be there too, with acceptable replication lag and a clear story for writes."
          ],
          list: [
            "DNS GSLB: simple and cheap; failover speed bounded by TTL and resolver behavior",
            "Anycast global LB: one IP worldwide, fast failover, usually a managed cloud or CDN service",
            "Multi-cluster Services or mesh: east-west failover between clusters with locality-aware routing",
            "Always: health checks that test real dependencies, capacity headroom per region, and regular failover drills"
          ]
        }
      ],
      cheats: [
        ["GatewayClass", "Cluster-scoped; names the controller that implements Gateways"],
        ["Gateway", "Listeners (port, protocol, hostname, TLS) and which namespaces may attach routes"],
        ["HTTPRoute / GRPCRoute", "App-owned routing rules attached via parentRefs"],
        ["ReferenceGrant", "Allows a cross-namespace reference to Services or Secrets"],
        ["backendRefs weight", "Split traffic between backends for canary or blue-green"],
        ["RequestRedirect / URLRewrite / RequestMirror", "Standard HTTPRoute filters"],
        ["BackendTLSPolicy", "Configure TLS from the gateway to the backend"],
        ["Accepted / Programmed / ResolvedRefs", "Status conditions that explain why a Gateway or route is not working"],
        ["BackendTrafficPolicy (Envoy Gateway)", "Rate limits, retries, circuit breaking via policy attachment"],
        ["ingress2gateway", "Converts Ingress resources into Gateway API resources"],
        ["ServiceExport / ServiceImport", "Multi-Cluster Services API objects"]
      ],
      lab: {
        goal: "Install Envoy Gateway on kind, expose two versions of an app through one Gateway, then demonstrate TLS termination, header-based routing, a weighted canary and a local rate limit.",
        steps: [
          "Create a cluster and install Envoy Gateway (it installs the Gateway API CRDs): kind create cluster --name gw ; helm install eg oci://docker.io/envoyproxy/gateway-helm --version v1.10.0 -n envoy-gateway-system --create-namespace (use the latest release version listed on the Envoy Gateway releases page) ; kubectl wait -n envoy-gateway-system deploy/envoy-gateway --for=condition=Available --timeout=5m",
          "Deploy two versions: kubectl create deployment app-v1 --image=hashicorp/http-echo -- /http-echo -text=v1 -listen=:8080 ; kubectl create deployment app-v2 --image=hashicorp/http-echo -- /http-echo -text=v2 -listen=:8080 ; kubectl expose deployment app-v1 --port=8080 ; kubectl expose deployment app-v2 --port=8080",
          "Create a GatewayClass named eg with controllerName gateway.envoyproxy.io/gatewayclass-controller, and a Gateway named eg with an HTTP listener on port 80 ; check kubectl get gateway eg shows PROGRAMMED True",
          "Apply an HTTPRoute for host app.local with one rule matching header x-beta: 1 to app-v2, and a default rule with weights 90 to app-v1 and 10 to app-v2",
          "Reach the gateway: export SVC=$(kubectl get svc -n envoy-gateway-system -l gateway.envoyproxy.io/owning-gateway-name=eg -o jsonpath='{.items[0].metadata.name}') ; kubectl -n envoy-gateway-system port-forward svc/$SVC 8888:80 & ; for i in $(seq 100); do curl -s -H 'Host: app.local' localhost:8888/; done | sort | uniq -c ; curl -s -H 'Host: app.local' -H 'x-beta: 1' localhost:8888/",
          "Add TLS: openssl req -x509 -newkey rsa:2048 -nodes -keyout tls.key -out tls.crt -days 30 -subj '/CN=app.local' -addext 'subjectAltName=DNS:app.local' ; kubectl create secret tls app-tls --cert=tls.crt --key=tls.key ; add an HTTPS listener on 443 with certificateRefs app-tls ; port-forward 8443:443 and curl -sk --resolve app.local:8443:127.0.0.1 https://app.local:8443/",
          "Rate limit: apply a BackendTrafficPolicy targeting the HTTPRoute with a Local limit of 5 requests per minute, then send 10 quick requests and watch for 429",
          "Clean up: kind delete cluster --name gw"
        ],
        check: "Roughly 90 v1 and 10 v2 responses out of 100, the x-beta header always returns v2, the HTTPS request succeeds and shows your self-signed cert, and requests beyond the fifth within a minute return HTTP 429."
      },
      interview: [
        {
          q: "Why move from Ingress to Gateway API?",
          a: "Ingress only standardizes host and path routing with TLS, so anything else lives in controller-specific annotations that are untyped and not portable. Gateway API makes header matching, weighted splits, redirects, rewrites, mirroring and timeouts first-class and typed, with conformance tests across implementations. It also separates roles: the platform team owns Gateways and certificates while app teams own routes in their namespaces, with ReferenceGrant controlling cross-namespace access. With ingress-nginx retired in 2026, it is also the supported path forward. I would migrate incrementally with ingress2gateway and run both side by side during the switch."
        },
        {
          q: "How would you structure Gateways for a platform with 50 teams?",
          a: "Run a small number of shared Gateways owned by the platform team, for example public and internal, each with its own GatewayClass or infrastructure, certificates and listeners. Use allowedRoutes with a namespace selector so only onboarded namespaces can attach, and let each team own HTTPRoutes for its hostnames. Enforce hostname ownership with policy (Kyverno or a validating admission policy) so one team cannot hijack another's host. Give high-risk or high-volume apps a dedicated Gateway to isolate blast radius, and monitor per-route metrics so noisy neighbors are visible."
        },
        {
          q: "Local vs global rate limiting: what are the trade-offs?",
          a: "Local rate limiting runs in each proxy replica with a token bucket, so it adds no latency or dependencies, but the true limit is the per-replica limit times the replica count and it shifts as autoscaling changes. Global rate limiting asks a central service, usually backed by Redis, so limits are exact across replicas, but each request pays an extra network call and you must decide whether to fail open or closed if the service is down. A common design uses local limits as a coarse safety net and global limits for per-customer quotas."
        },
        {
          q: "How do you fail over traffic between two regions?",
          a: "At the global layer I use either DNS GSLB with health-checked failover or latency records, or an anycast global load balancer for faster failover that does not depend on DNS caching. Health checks should test a deep endpoint that reflects real readiness, not just a TCP port. Each region needs capacity headroom to absorb the other's traffic, or autoscaling that can catch up fast enough. The data layer decides what is possible: active-active needs multi-region writes or partitioned ownership, while active-passive needs replication and a promotion runbook. I also run regular failover drills, because untested failover usually fails."
        },
        {
          q: "An HTTPRoute is applied but traffic still returns 404. How do you debug it?",
          a: "I check the route's status first: kubectl describe httproute shows each parent's Accepted and ResolvedRefs conditions. Common reasons are a parentRef to the wrong Gateway or sectionName, the Gateway's allowedRoutes not permitting this namespace, a hostname that does not intersect the listener hostname, or a backend Service in another namespace without a ReferenceGrant. Then I check the Gateway is Programmed and that I am sending the right Host header. Finally I look at the data plane config, for example egctl config or the Envoy admin config_dump, to confirm the route exists."
        }
      ],
      quiz: [
        {
          q: "Which persona typically owns HTTPRoute objects in Gateway API's role model?",
          options: ["The infrastructure provider", "The cluster operator", "Application developers", "The cloud billing team"],
          answer: 2,
          why: "App developers own routes in their namespaces. Infrastructure providers own GatewayClasses and cluster operators own Gateways."
        },
        {
          q: "An HTTPRoute in namespace shop references a Service in namespace payments. What is required?",
          options: ["A ReferenceGrant in the payments namespace allowing HTTPRoutes from shop", "Nothing, cross-namespace references are always allowed", "A NetworkPolicy in shop", "A second Gateway in payments"],
          answer: 0,
          why: "Cross-namespace backend references need a ReferenceGrant in the target namespace. Without it the route's ResolvedRefs condition is False."
        },
        {
          q: "Why is DNS-based failover slower and less predictable than anycast failover?",
          options: ["DNS does not support health checks", "Anycast uses UDP only", "DNS cannot return more than one IP", "Resolvers and clients cache answers for the TTL or longer, so some users keep hitting the failed region"],
          answer: 3,
          why: "Caching is the problem; DNS GSLB does support health checks and multiple records. Anycast keeps the same IP and reroutes at the network layer."
        },
        {
          q: "You set a local rate limit of 100 requests per minute and the gateway runs 4 replicas. What is the effective limit?",
          options: ["Exactly 100 per minute across all replicas", "Up to about 400 per minute, because each replica enforces its own bucket", "25 per minute", "Unlimited, because local limits only log"],
          answer: 1,
          why: "Local limits are per replica, so total allowed traffic scales with replica count. Use a global rate limit service for an exact cluster-wide limit."
        }
      ]
    }
  ]
});
