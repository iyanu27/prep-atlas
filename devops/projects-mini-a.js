// Mini-projects (set A): blue-green, canary with Argo Rollouts, Istio service mesh.
// Reference code and step guides: devops-capstones/06-blue-green, 07-canary-rollouts, 08-istio-mesh.
window.DEVOPS_PROJECTS = (window.DEVOPS_PROJECTS || []).concat([
  {
    "kind": "mini",
    "id": "mini-blue-green",
    "title": "Zero-downtime blue-green deployments on Kubernetes",
    "level": "Mini",
    "time": "1 weekend",
    "modules": [
      "m2",
      "m4",
      "m5"
    ],
    "pitch": "Release a new version of an API with zero failed requests and a one-command rollback. First by hand with two Deployments and a Service selector switch, smoke testing the idle colour through a preview Service, then with the Argo Rollouts blueGreen strategy and an automated pre-promotion check that blocks a broken release. Includes an expand/contract database migration while both versions share one Postgres.",
    "why": [
      "Blue-green is one of the three release strategies every DevOps interview asks about, and most candidates can only describe it. Measuring a switch under real traffic with zero errors gives you a concrete answer.",
      "Building it by hand first shows you exactly what tools like Argo Rollouts automate: a Service selector swap, a preview endpoint, a rollback window.",
      "The database is where blue-green actually gets hard. Running an expand/contract migration while two versions share one schema answers the follow-up question most people fail."
    ],
    "stack": [
      "kind (local Kubernetes)",
      "Deployments, Services and EndpointSlices",
      "Argo Rollouts blueGreen strategy and AnalysisTemplate (Job provider)",
      "kustomize overlays per release",
      "Postgres with an expand/contract migration Job",
      "Bash traffic probe and smoke test"
    ],
    "arch": [
      "web (nginx) proxies /api and /r to the Service api, the ACTIVE Service, whose selector picks the live colour (slot=blue or slot=green)",
      "api-preview selects the idle colour, so it can be smoke tested before any user reaches it",
      "Both colours share one Postgres, so every schema change must work for both at once (expand, migrate, contract)",
      "Phase 2: one Rollout with activeService api and previewService api-preview; prePromotionAnalysis runs a smoke-test Job and autoPromotionEnabled is false, so a human promotes"
    ],
    "steps": [
      {
        "h": "Create the cluster and three releases",
        "p": [
          "Create a kind cluster with a NodePort mapped to localhost:8080, so your test traffic goes through a real Service and kube-proxy rather than a port-forward that pins one pod. Build the Linkly api once and tag it v1, v2 and v3: three stand-in releases, so the project is about release mechanics, not code. Install Argo Rollouts with Helm now for phase 2."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/setup.sh",
            "./scripts/build-and-load.sh",
            "kubectl get nodes"
          ]
        }
      },
      {
        "h": "Deploy blue, then green behind a preview Service",
        "p": [
          "Deploy Postgres and web once; they are shared. Create api-blue (3 pods, v1) and api-green (0 pods, v2), identical except for the slot label and image tag, plus two Services: api selects slot=blue, api-preview selects slot=green. Scale green up and smoke test it through api-preview: health, readiness, create a link, follow it and expect a 302. Ready pods only prove the process is up; the smoke test proves the user journey works."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -k phase1-manual",
            "kubectl -n linkly scale deploy/api-green --replicas 3",
            "./scripts/smoke-test.sh api-preview"
          ]
        }
      },
      {
        "h": "Switch with zero downtime and roll back instantly",
        "p": [
          "Run a traffic probe that follows a link ten times a second through the web tier and counts anything that is not a 302. In another terminal, switch: the script refuses unless every green pod is Ready, reruns the smoke test, then patches the api selector to green and the preview selector to blue. Then switch back to blue and forward again. The ClusterIP never changes, so nginx needs no reload, and existing connections to blue finish because blue stays up."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/watch-traffic.sh 180",
            "./scripts/switch.sh green",
            "./scripts/switch.sh blue"
          ]
        }
      },
      {
        "h": "Change the database with expand/contract",
        "p": [
          "With both colours live and traffic running, run a migration Job that renames target to destination the safe way: add the new column, install a trigger that keeps both columns in sync whichever one a version writes, and backfill in small committed batches with a lock_timeout. Read, but do not run, the contract script: dropping the old column is only safe a release later, when no running or rollback-able version reads it."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -k db/",
            "kubectl -n linkly logs -f job/db-expand"
          ]
        }
      },
      {
        "h": "Automate it with Argo Rollouts",
        "p": [
          "Replace the manual objects with a Rollout using strategy.blueGreen: activeService api, previewService api-preview, autoPromotionEnabled false, scaleDownDelaySeconds 120, and a prePromotionAnalysis that runs the same smoke test as a Kubernetes Job against the preview Service. Apply release v2, watch the new ReplicaSet come up behind the preview, the analysis pass and the rollout pause, then promote."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -k phase2-rollouts/releases/v2",
            "kubectl argo rollouts get rollout api -n linkly --watch",
            "kubectl argo rollouts promote api -n linkly"
          ]
        }
      },
      {
        "h": "Prove a bad release is blocked",
        "p": [
          "Release v3, which points at the wrong database: its pods are Ready, but every create returns 500. The smoke-test Job fails, the rollout aborts and the active Service never moves, so the traffic probe sees zero errors. Restore the good release by re-applying v2 (in GitOps, revert the commit), and practise undo plus promote within the scale-down window for a rollback after promotion."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -k phase2-rollouts/releases/v3-bad",
            "kubectl -n linkly get analysisrun",
            "kubectl apply -k phase2-rollouts/releases/v2"
          ]
        }
      }
    ],
    "free": "Completely free: kind runs on your laptop (about 4 CPUs and 6 GB of RAM for Docker), images are built locally and loaded into the nodes, and nothing touches a cloud account. On a real cluster, the cost of blue-green is double capacity while both colours run.",
    "done": [
      "A blue to green switch under steady traffic shows zero non-302 responses",
      "Rollback is one command and takes seconds; you measured it",
      "The idle colour is smoke tested through a preview Service before every switch",
      "The expand migration ran with both colours live and zero errors, and you can explain why contract waits",
      "Argo Rollouts promotes only after the analysis passes and a human promotes",
      "The broken v3 release is aborted automatically and users never see it"
    ],
    "stretch": [
      "Migrate from Deployments to the Rollout without an outage using workloadRef",
      "Add postPromotionAnalysis that queries Prometheus and switches back automatically",
      "Drive releases through Argo CD, with promotion behind an environment approval",
      "Blue-green the web tier too, with each web colour pointing at its own api colour"
    ],
    "videos": [
      {
        "y": "fn2iMTdkdNA",
        "t": "Kubernetes Blue Green Deployment Strategy Explained (Hands-On) | Kubernetes | DevOps | Zero Downtime",
        "c": "Aman Pathak",
        "w": "The phase 1 idea by hand: two Deployments and a Service selector switch. Watch before step 2."
      },
      {
        "y": "Y7SGUBcKAJQ",
        "t": "Blue Green Deployments on Kubernetes using Argo Rollouts | Argo Rollouts Tutorial|GitOps with ArgoCD",
        "c": "DevOps Hint",
        "w": "The same release with Argo Rollouts: active and preview Services, pause and promote. Watch before phase 2."
      },
      {
        "y": "5LY3zXhXruk",
        "t": "Kubernetes Deployment Strategies: Rolling vs. Blue-Green vs. Canary (Zero-Downtime Guide)",
        "c": "The Explainer ",
        "w": "A short comparison of rolling, blue-green and canary, to help you explain when you would pick each."
      }
    ]
  },
  {
    "kind": "mini",
    "id": "mini-canary",
    "title": "Progressive canary releases with automated analysis and rollback",
    "level": "Mini",
    "time": "1 weekend",
    "modules": [
      "m2",
      "m4",
      "m5",
      "m7"
    ],
    "pitch": "Ship an API to 10, 25 and 50 percent of real traffic with Argo Rollouts and the Gateway API, while Prometheus analysis watches the canary's error rate and p95 latency and aborts the release on its own. You prove it with two deliberately broken releases: one that fails requests, and one that never fails but is 300 ms slower.",
    "why": [
      "Canary releases with automated analysis are what progressive delivery means in job ads, and the question of how you limit the blast radius of a bad deploy comes up in almost every senior interview.",
      "You learn to judge a release with metrics scoped to the canary pods only, plus a minimum-traffic gate, which avoids the classic false positive where an idle canary passes because it has no errors.",
      "The traffic router choice is current: ingress-nginx was retired in March 2026, and Gateway API weights driven by the Argo Rollouts Gateway API plugin are the portable replacement."
    ],
    "stack": [
      "kind (local Kubernetes)",
      "Argo Rollouts canary strategy with background analysis",
      "Argo Rollouts Gateway API traffic router plugin",
      "Envoy Gateway (Gateway API HTTPRoute weights)",
      "Prometheus (prometheus-community chart)",
      "k6 load test running as a Kubernetes Job"
    ],
    "arch": [
      "Envoy Gateway receives all traffic; the HTTPRoute linkly-api splits /api and /r between the Services api-stable and api-canary by weight",
      "Argo Rollouts creates the canary ReplicaSet, adds rollouts-pod-template-hash to each Service selector, and the plugin rewrites the HTTPRoute weights at every setWeight step",
      "Prometheus scrapes the api and copies pod labels onto series, so an AnalysisTemplate can query error rate and p95 latency for the canary hash only",
      "Two failed measurements abort the rollout: weights go back to 100/0 and the canary is scaled down without anyone watching"
    ],
    "steps": [
      {
        "h": "Install the delivery platform",
        "p": [
          "Create a kind cluster and install Envoy Gateway (which brings the Gateway API CRDs), a GatewayClass and Gateway, a minimal Prometheus, and Argo Rollouts configured with the Gateway API plugin. The plugin is a binary the controller downloads at start-up, so it must match the CPU architecture of your kind nodes: arm64 on Apple silicon."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/setup.sh",
            "kubectl -n envoy-gateway-system get gateway eg",
            "kubectl -n argo-rollouts logs deploy/argo-rollouts | grep -i plugin"
          ]
        }
      },
      {
        "h": "Deploy v1 as a Rollout behind the Gateway",
        "p": [
          "Replace the api Deployment with a Rollout whose canary strategy names api-stable and api-canary and points the plugin at the HTTPRoute linkly-api. Steps: setWeight 10, pause 2m, setWeight 25, pause 2m, setWeight 50, pause 2m. Keep the api route separate from the web route so the controller only ever edits one, and tell Argo CD to ignore its weights if you use GitOps."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/build-and-load.sh",
            "./scripts/deploy-app.sh",
            "kubectl argo rollouts get rollout api -n linkly"
          ]
        }
      },
      {
        "h": "Run steady load and measure a baseline",
        "p": [
          "Run k6 in the cluster at 40 requests a second against the Gateway: 80 percent redirects, 20 percent creates, only following links it created so any 404 is a real failure. In Prometheus, measure the stable error rate and p95 redirect latency, then set the analysis thresholds with headroom over that baseline instead of guessing."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/load.sh 60m 40",
            "kubectl -n monitoring port-forward svc/prometheus-server 9090:80"
          ]
        }
      },
      {
        "h": "Write the AnalysisTemplate",
        "p": [
          "Three metrics, each every 30 s after a 60 s warm-up, all filtered by rollouts_pod_template_hash passed in with podTemplateHashValue Latest: canary-traffic must be at least 0.2 requests a second, error-rate (responses that are not 2xx or 3xx) at most 1 percent, and p95 redirect latency at most 250 ms. failureLimit 1 tolerates one bad sample but not a trend. Use isNaN in the success condition so an empty ratio does not fail the run on its own."
        ],
        "list": [
          "Error rate: sum of rate(http_requests_total) with code not 2xx or 3xx, divided by the total, for the canary hash",
          "Latency: histogram_quantile(0.95, sum by (le) of the rate of http_request_duration_seconds_bucket) for route redirect",
          "Traffic gate: the canary's request rate, so an idle canary cannot pass by default"
        ]
      },
      {
        "h": "Release a good version, then two bad ones",
        "p": [
          "Apply v2 and watch the HTTPRoute weights go 90/10, 75/25, 50/50 and back to 100/0 with v2 stable. Then apply v3-bad-errors, which points at the wrong database: pods are Ready, but requests fail, and the error-rate metric aborts the rollout in about 90 seconds at 10 percent weight. Then apply v3-bad-latency, which answers every request correctly but 300 ms later: only the p95 check catches it."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -k releases/v2",
            "kubectl apply -k releases/v3-bad-errors",
            "kubectl argo rollouts get rollout api -n linkly --watch",
            "kubectl apply -k releases/v3-bad-latency"
          ]
        }
      },
      {
        "h": "Operate it like production",
        "p": [
          "Practise the manual controls (pause, promote, abort, retry) and watch what each does to the weights. Scale Prometheus to zero during a rollout: measurements end in Error and after the consecutive error limit the rollout aborts, which is fail safe rather than fail open. Write down the time to abort and the failed request count for each bad release."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl argo rollouts abort api -n linkly",
            "kubectl argo rollouts retry rollout api -n linkly",
            "kubectl -n monitoring scale deploy/prometheus-server --replicas 0"
          ]
        }
      }
    ],
    "free": "Completely free on kind with about 4 CPUs and 8 GB of RAM for Docker; Prometheus and k6 run in the cluster. The same manifests work on EKS, GKE or AKS if you let Envoy Gateway create a real load balancer, which costs a few cents an hour.",
    "done": [
      "v2 goes 10, 25, 50 and 100 percent automatically, with the HTTPRoute weights following each step",
      "The analysis measures only canary pods and requires canary traffic",
      "The error-returning release is aborted automatically, with time to abort and failed request count recorded",
      "The slow release is aborted by the p95 check alone, with zero failed requests",
      "Thresholds come from a measured baseline and are written down with the reason",
      "You can explain what happens when Prometheus is down and how Argo CD must treat the route weights"
    ],
    "stretch": [
      "Header-based routing first: send testers to the canary with setHeaderRoute before any setWeight",
      "Compare canary against stable in one query instead of a fixed threshold",
      "Run the releases through Argo CD so a bad release is a reverted pull request",
      "Bake the plugin into the controller image and pin its checksum"
    ],
    "videos": [
      {
        "y": "w3xdopP4aEk",
        "t": "Argo Rollouts in 15 minutes!",
        "c": "DevOps Journey",
        "w": "A fast tour of Rollouts, canary steps and the kubectl plugin. Watch before step 2."
      },
      {
        "y": "oeHdkvVKAZE",
        "t": "Stop Deploying Blind! Using Observability and Argo Rollouts to Light the Way - Kostis Kapelonis",
        "c": "CNCF [Cloud Native Computing Foundation]",
        "w": "Why metric-driven analysis decides a canary, and how to choose the metrics. Watch before writing the AnalysisTemplate."
      },
      {
        "y": "_G2EWwbVZqs",
        "t": "Progressive Delivery With Argo Rollouts and Kubernetes Gateway API for Multi-Directional... Lin Sun",
        "c": "CNCF [Cloud Native Computing Foundation]",
        "w": "Argo Rollouts driving Gateway API weights, the same pattern this project uses with Envoy Gateway."
      }
    ]
  },
  {
    "kind": "mini",
    "id": "mini-istio",
    "title": "A service mesh with Istio: mTLS, authorization and traffic resilience",
    "level": "Mini",
    "time": "1 weekend",
    "modules": [
      "m4",
      "m5",
      "m7"
    ],
    "pitch": "Put a small web, API and Postgres app into an Istio mesh on kind and use it for what meshes are for: strict mutual TLS, deny-by-default authorization per workload identity, traffic shifting between versions, timeouts, retries, fault injection, circuit breaking and outlier detection, all observed in Kiali, Prometheus and Grafana.",
    "why": [
      "Service mesh questions (what does mTLS actually enforce, how do retries and circuit breakers interact, sidecar or ambient) are common for platform and SRE roles, and they are hard to answer well without having broken a mesh yourself.",
      "Each feature is applied as a separate file with a before and after test, so you can prove what it does rather than trust a dashboard.",
      "It forces a current architecture decision: Istio's ambient mode has been GA since 1.24, but VirtualService on the ambient data plane is still Alpha in 1.32, so you have to justify sidecar or ambient for an L7-heavy workload."
    ],
    "stack": [
      "kind (local Kubernetes)",
      "Istio 1.32 in sidecar mode, installed with Helm",
      "PeerAuthentication and AuthorizationPolicy",
      "VirtualService and DestinationRule (subsets, retries, timeouts, faults, outlier detection)",
      "Gateway API Gateway implemented by Istio for ingress",
      "Kiali, Prometheus and Grafana addons, fortio for load"
    ],
    "arch": [
      "Istio gateway (Gateway API) in istio-ingress routes to web; web calls api through its sidecar; api calls Postgres over mTLS TCP",
      "One ServiceAccount per workload: its certificate is the identity AuthorizationPolicy matches on",
      "DestinationRule subsets v1 and v2 by the version label; a VirtualService sets the split and per-route resilience",
      "A deliberately broken v2 pod (wrong database, still Ready) is used to show retries, outlier detection and what a mesh cannot see"
    ],
    "steps": [
      {
        "h": "Choose sidecar or ambient and install Istio",
        "p": [
          "Ambient mode is lighter (no per-pod proxy) and a good default for mTLS and L4 policy, but this project's L7 features need waypoints there and VirtualService on ambient is still Alpha, so use sidecar mode and write down why. Install the Gateway API CRDs, then Istio's base and istiod Helm charts pinned to one version with access logs on and holdApplicationUntilProxyStarts, then the Kiali, Prometheus and Grafana addons from the matching release branch."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/setup.sh",
            "kubectl -n istio-system get pods",
            "istioctl version"
          ]
        }
      },
      {
        "h": "Deploy the app into the mesh",
        "p": [
          "Label the namespace istio-injection=enabled and deploy web, api v1 and v2, Postgres and a fortio load client, each with its own ServiceAccount. Expose web through an Istio Gateway and HTTPRoute. Send some traffic and check that every pod is 2/2 and Kiali draws the call graph."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/deploy-app.sh",
            "kubectl -n linkly get pods",
            "istioctl analyze -n linkly"
          ]
        }
      },
      {
        "h": "Enforce strict mTLS and default-deny authorization",
        "p": [
          "Call the api in plaintext from a pod in a namespace without sidecars: under the default PERMISSIVE mode it works. Apply a STRICT PeerAuthentication and repeat: the connection is reset, while meshed clients still work. Then apply an allow-nothing policy plus one ALLOW per edge by principal, method and path, and prove that /metrics and an unexpected client to Postgres are denied."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/mtls-check.sh",
            "kubectl apply -f mesh/01-peer-authentication.yaml",
            "kubectl apply -f mesh/02-authorization.yaml"
          ]
        }
      },
      {
        "h": "Shift traffic from v1 to v2",
        "p": [
          "With fortio sending load, change the VirtualService weights from 90/10 to 50/50 to 0/100 and re-apply each time. The split is exact per request because the caller's sidecar applies it, independent of replica counts. Watch it in Kiali and with istio_requests_total summed by destination_version."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -f mesh/20-virtualservice-split.yaml"
          ]
        }
      },
      {
        "h": "Timeouts, retries and fault injection",
        "p": [
          "Add routes that inject a 3 s delay, a 12 s delay or a 50 percent 503 only when a request carries an x-chaos header, so testing never hurts other users. Give GET redirects a 2 s timeout and two 500 ms retries, and let POST retry only on failures that happened before any side effect, with no per-try timeout, so a retry can never create a duplicate. Read the DI and FI flags in the access logs."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply -f mesh/30-virtualservice-resilience.yaml",
            "curl -s -o /dev/null -w '%{http_code}' -H 'x-chaos: delay' localhost:8080/r/CODE"
          ]
        }
      },
      {
        "h": "Circuit breaking and outlier detection",
        "p": [
          "Start one broken v2 pod. With retries alone, clients see almost no errors but Envoy's retry counter climbs: the failures are hidden, not gone. Add outlier detection (3 consecutive 5xx, eject for 30 s, at most half the hosts) and watch the pod get ejected. Then apply tiny connection pool limits and overload them with fortio to see fail-fast 503s with the UO flag. Note that the broken pod's wrong 404s are invisible to every mesh feature."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n linkly scale deploy/api-v2-broken --replicas 1",
            "kubectl apply -f mesh/40-destination-rule-outlier.yaml",
            "kubectl apply -f mesh/50-circuit-breaker-demo.yaml"
          ]
        }
      },
      {
        "h": "Observe and debug",
        "p": [
          "Use Kiali's graph and config validation, Grafana's Istio service and workload dashboards, and PromQL on istio_requests_total by response code and flags. When something misbehaves, istioctl analyze, proxy-config routes and clusters, and proxy-status show what istiod pushed to each sidecar."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "./scripts/dashboards.sh",
            "istioctl proxy-config routes deploy/web -n linkly --name 8080",
            "istioctl proxy-status"
          ]
        }
      }
    ],
    "free": "Free on kind, but the mesh is the heaviest of the mini-projects: give Docker at least 4 CPUs and 8 GB of RAM. The Kiali, Prometheus and Grafana addons are demo-grade (no persistence, no auth), which is fine on a laptop.",
    "done": [
      "Every pod runs with a sidecar and Kiali shows the full call graph",
      "STRICT mTLS is enforced, proved with a plaintext client from outside the mesh",
      "Default-deny AuthorizationPolicy with one ALLOW per edge, and denied paths proved",
      "Traffic moved from v1 to v2 in three steps with zero failed requests",
      "Faults injected by header, and per-route retries that respect idempotency",
      "Outlier detection ejected the broken pod and the circuit breaker tripped with UO responses",
      "A short write-up on sidecar versus ambient with the sidecar memory you measured"
    ],
    "stretch": [
      "Redo mTLS, authorization and the traffic split in ambient mode with a waypoint and an HTTPRoute",
      "Install the Istio CNI node agent and enforce the baseline Pod Security Standard",
      "Require a JWT on POST requests with RequestAuthentication at the gateway",
      "Lock down egress with REGISTRY_ONLY and a ServiceEntry"
    ],
    "videos": [
      {
        "y": "H4YIKwAQMKk",
        "t": "Istio Tutorial (Service Mesh - Ingress Gateway - Virtual Service - Gateway - Ingress - mTLS)",
        "c": "Anton Putra",
        "w": "Hands-on gateway, VirtualService and mTLS setup. Watch before step 2."
      },
      {
        "y": "yxTR__Y0DnU",
        "t": "Istio Crash Course: Complete Guide to Service Mesh & Certified Associate Exam Prep 2025",
        "c": "KodeKloud",
        "w": "A longer course covering security, traffic management and resilience: use it as a reference while you work."
      },
      {
        "y": "3QQYAqMo8KE",
        "t": "Istio Traffic Path Explained -- Sidecar vs Ambient Mode in 12 Minutes",
        "c": "DevXOps Tech",
        "w": "How a request flows in sidecar and in ambient mode, for your sidecar or ambient decision in step 1."
      }
    ]
  }
]);
