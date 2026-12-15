// DevOps / SRE interview problems for Prep Atlas.
window.DEVOPS_PROBLEMS = [
  {
    "id": "pb-crashloop-after-deploy",
    "type": "troubleshoot",
    "diff": "E",
    "title": "Pods in CrashLoopBackOff right after a deploy",
    "tags": [
      "kubernetes",
      "debugging",
      "deployments"
    ],
    "prompt": "You just rolled out version 2.4.0 of the orders-api Deployment (6 replicas, maxSurge 1, maxUnavailable 0). Two minutes later the two new pods show CrashLoopBackOff with 6 restarts each, while the four old pods are still serving traffic. The rollout is stuck and the on-call channel is asking whether to roll back. Walk through how you find the cause and what you do right now.",
    "hints": [
      "The current container log is often empty. Which flag shows the log of the crash before this one?",
      "The exit code in kubectl describe narrows the category of failure quickly.",
      "Ask what changed besides the image: ConfigMaps, Secrets, probes, resource limits, CPU architecture."
    ],
    "solution": [
      {
        "h": "Stabilise first, then debug",
        "p": [
          "Because maxUnavailable is 0, users are still served by the old ReplicaSet, so this is not an outage yet. You have time to look, but do not leave a stuck rollout overnight. If the fix is not obvious in about 10 minutes, roll back and debug the new version off the critical path.",
          "Rolling back is one command and it is safe because the old ReplicaSet still exists."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# See rollout state and history",
            "kubectl -n orders rollout status deployment/orders-api --timeout=10s",
            "kubectl -n orders rollout history deployment/orders-api",
            "",
            "# Escape hatch: go back to the previous revision",
            "kubectl -n orders rollout undo deployment/orders-api"
          ]
        }
      },
      {
        "h": "Read the evidence in the right order",
        "p": [
          "Start with describe, because it shows the last termination reason and exit code, plus events such as failed probes or image pull problems. Then read the logs of the previous container instance, since the current one may have just started and printed nothing."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n orders get pods -l app=orders-api -o wide",
            "kubectl -n orders describe pod orders-api-7c9f8d6b5-x2kq4",
            "# Look at: Last State, Reason, Exit Code, Events (Liveness probe failed? Back-off?)",
            "",
            "kubectl -n orders logs orders-api-7c9f8d6b5-x2kq4 --previous",
            "kubectl -n orders get events --sort-by=.lastTimestamp | tail -20",
            "",
            "# Compare what changed between revisions",
            "kubectl -n orders rollout history deployment/orders-api --revision=14",
            "kubectl -n orders rollout history deployment/orders-api --revision=15"
          ]
        }
      },
      {
        "h": "Map the exit code to a cause",
        "p": [
          "Exit codes tell you which family of bug you are in before you read a single log line."
        ],
        "list": [
          "Exit 1 (or other small numbers): the app itself failed, usually config. Typical log line: missing required env DATABASE_URL.",
          "Exit 137: the process got SIGKILL. With Reason OOMKilled it hit the memory limit; without it, often a liveness probe kill.",
          "Exit 139: segfault, often a native dependency built for a different libc.",
          "Exit 126 or 127, or 'exec format error': wrong entrypoint, missing binary, or an arm64 image scheduled on amd64 nodes.",
          "Events showing 'Liveness probe failed' before the app finishes booting: the probe is too aggressive for a slower startup."
        ]
      },
      {
        "h": "Typical root cause in this scenario",
        "p": [
          "In this case the previous log says: Error: required environment variable PAYMENTS_URL is not set. Release 2.4.0 renamed the key in code, but the ConfigMap in the cluster still has the old key PAYMENT_SERVICE_URL. The app validates config on boot and exits with code 1, so Kubernetes restarts it with growing back-off.",
          "Fix forward by adding the new key to the ConfigMap and restarting the rollout, or roll back and ship the ConfigMap change first. Note that pods do not pick up changed env vars from a ConfigMap until they restart."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n orders get configmap orders-api-config -o yaml",
            "kubectl -n orders patch configmap orders-api-config \\",
            "  --type merge -p '{\"data\":{\"PAYMENTS_URL\":\"http://payments.payments.svc:8080\"}}'",
            "kubectl -n orders rollout restart deployment/orders-api",
            "kubectl -n orders rollout status deployment/orders-api"
          ]
        }
      },
      {
        "h": "Prevention",
        "p": [
          "Make bad releases fail in CI or in a canary, not in front of the whole fleet."
        ],
        "list": [
          "Ship config and code together (same Helm release or Kustomize overlay) and use a hash annotation so config changes trigger a rollout.",
          "Use a startupProbe for slow boots so the liveness probe does not kill a healthy but slow container.",
          "Set progressDeadlineSeconds and have the pipeline run kubectl rollout status, failing the deploy and auto-rolling back.",
          "Run a smoke test of the container in CI with production-like env vars, and build multi-arch images if the cluster mixes CPU types."
        ]
      }
    ]
  },
  {
    "id": "pb-pods-pending",
    "type": "troubleshoot",
    "diff": "E",
    "title": "Pods stuck in Pending after scaling up",
    "tags": [
      "kubernetes",
      "scheduling",
      "autoscaling"
    ],
    "prompt": "Marketing launches a campaign and you scale the web Deployment from 18 to 30 replicas. Twelve new pods stay in Pending for 15 minutes. The cluster has 6 worker nodes, 3 of which are a GPU node group for ML jobs, and the Cluster Autoscaler is installed. Nothing new appears in the node list. Explain how you diagnose and fix this.",
    "hints": [
      "Pending means the scheduler could not place the pod, or it is waiting on a volume. The scheduler writes its reason as an event.",
      "Read the FailedScheduling message carefully: it counts nodes per reason.",
      "If the autoscaler did not add nodes, it also logs why."
    ],
    "solution": [
      {
        "h": "Get the scheduler's reason",
        "p": [
          "Every Pending pod has a FailedScheduling event that lists how many nodes were rejected and why. That one line usually tells you the answer."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl get pods -l app=web --field-selector=status.phase=Pending",
            "kubectl describe pod web-6d8f7b9c4-abcde | sed -n '/Events/,$p'",
            "# Example:",
            "# 0/6 nodes are available: 3 Insufficient cpu,",
            "# 3 node(s) had untolerated taint {dedicated: gpu}.",
            "# preemption: 0/6 nodes are available: 3 No preemption victims found..."
          ]
        }
      },
      {
        "h": "Read the message",
        "p": [
          "Here the three general nodes are full on CPU requests, and the three GPU nodes are tainted so web pods cannot go there. That taint is correct; you do not want web traffic on expensive GPU nodes. So the real question is why the Cluster Autoscaler did not add general nodes.",
          "Remember the scheduler packs by requests, not by actual usage. A node at 30 percent real CPU can still be full if the requests add up."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl describe nodes | grep -A8 'Allocated resources'",
            "kubectl top nodes",
            "kubectl get deploy web -o jsonpath='{.spec.template.spec.containers[0].resources}'"
          ]
        }
      },
      {
        "h": "Check the autoscaler",
        "p": [
          "Look at its logs and status ConfigMap. Common reasons it refuses: the node group is already at max size, the pod would not fit on a new node either (requests too big for the instance type), or a nodeSelector or affinity points at a label no node group template has."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n kube-system logs deploy/cluster-autoscaler | grep -iE 'scale.?up|max|not.?trigger' | tail",
            "kubectl -n kube-system get configmap cluster-autoscaler-status -o yaml",
            "",
            "# On EKS managed node groups, check the max size",
            "aws eks describe-nodegroup --cluster-name prod --nodegroup-name general \\",
            "  --query 'nodegroup.scalingConfig'"
          ]
        }
      },
      {
        "h": "Root cause and fix",
        "p": [
          "In this case the general node group has maxSize 3, so the autoscaler logs 'max node group size reached'. Raise the max (and check your EC2 vCPU service quota), and the pods schedule within a few minutes. If you are on Karpenter instead, check the NodePool limits and the requirements against what the pod asks for."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "aws eks update-nodegroup-config --cluster-name prod --nodegroup-name general \\",
            "  --scaling-config minSize=3,maxSize=10,desiredSize=3",
            "kubectl get pods -l app=web -w"
          ]
        }
      },
      {
        "h": "Other causes worth naming in an interview",
        "p": [
          "Pending is not always about CPU. Mention these to show breadth."
        ],
        "list": [
          "PVC unbound: a zonal EBS volume in us-east-1a while the only free node is in 1b. Use volumeBindingMode WaitForFirstConsumer.",
          "Requests larger than any single node can offer, such as 16 CPU on 8 CPU nodes.",
          "Pod anti-affinity with required rules and more replicas than nodes.",
          "Too many pods per node: the max-pods limit (on EKS tied to ENI and IP capacity) is reached.",
          "A ResourceQuota stops pods from being created at all; you see that in the ReplicaSet events, not as Pending pods."
        ]
      },
      {
        "h": "Prevention",
        "p": [
          "Set node group max sizes with headroom for known peaks and alert when a group is within 80 percent of max. Right-size requests from real usage data. For planned launches, pre-scale the night before, or run low-priority placeholder pods that get preempted to free capacity instantly."
        ]
      }
    ]
  },
  {
    "id": "pb-alb-502-504",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Intermittent 502s and 504s from an AWS ALB",
    "tags": [
      "aws",
      "load-balancing",
      "networking",
      "kubernetes"
    ],
    "prompt": "A Node.js API runs on EKS behind an Application Load Balancer created by the AWS Load Balancer Controller (IP target mode). About 0.5 percent of requests return 502 all day, and there are bursts of 504s during deploys. The app's own logs show no errors for those requests. The ALB idle timeout is the default 60 seconds. Find the causes and fix them.",
    "hints": [
      "Split errors by who generated them: the ALB itself or the target.",
      "A 502 with no app-side log often means the connection closed under the ALB. Compare keep-alive timeouts on both sides.",
      "504s during deploys point at the gap between deregistration and pod shutdown."
    ],
    "solution": [
      {
        "h": "Separate ALB errors from target errors",
        "p": [
          "CloudWatch splits HTTPCode_ELB_5XX_Count (generated by the load balancer) from HTTPCode_Target_5XX_Count (returned by your app). If the app is clean but ELB 502s exist, the issue is at the connection level, not in your handler code.",
          "Turn on ALB access logs. For a load-balancer-generated 502, elb_status_code is 502 and target_status_code is a dash, which means the target never sent a valid response."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB \\",
            "  --metric-name HTTPCode_ELB_502_Count --statistics Sum --period 300 \\",
            "  --dimensions Name=LoadBalancer,Value=app/k8s-api-1234/abcd \\",
            "  --start-time 2026-12-15T00:00:00Z --end-time 2026-12-15T06:00:00Z",
            "",
            "aws elbv2 describe-target-health --target-group-arn \"$TG_ARN\" \\",
            "  --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State,TargetHealth.Reason]'",
            "",
            "# In the access logs (S3), find 502s where the target sent nothing",
            "zcat *.log.gz | awk '$9==502 && $10==\"-\"' | head"
          ]
        }
      },
      {
        "h": "Root cause 1: keep-alive race (the steady 502s)",
        "p": [
          "The ALB reuses idle connections to targets for up to 60 seconds. Node.js closes idle keep-alive sockets after 5 seconds by default. Sometimes the ALB sends a request on a socket at the exact moment Node closes it, gets a reset, and returns 502. The app never sees the request, which is why its logs are clean.",
          "Rule: the backend keep-alive timeout must be longer than the load balancer idle timeout. The same rule applies to Nginx, Gunicorn and others behind any proxy."
        ],
        "code": {
          "lang": "javascript",
          "src": [
            "// server.js: keep backend sockets open longer than the ALB (60s)",
            "const server = app.listen(3000);",
            "server.keepAliveTimeout = 65_000;   // ms, > ALB idle timeout",
            "server.headersTimeout = 66_000;     // must be > keepAliveTimeout"
          ]
        }
      },
      {
        "h": "Root cause 2: pods killed while still registered (the deploy 504s and 502s)",
        "p": [
          "During a rollout Kubernetes sends SIGTERM to old pods at roughly the same time the controller starts deregistering them from the target group. The ALB keeps sending new requests for a few seconds. If the app exits right away, those requests hang or fail. Fix it with a short preStop sleep so the pod keeps serving while deregistration takes effect, a grace period longer than that, and a sensible deregistration delay."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# Pod spec",
            "spec:",
            "  terminationGracePeriodSeconds: 45",
            "  containers:",
            "    - name: api",
            "      lifecycle:",
            "        preStop:",
            "          sleep:",
            "            seconds: 15    # native sleep action, Kubernetes 1.30+",
            "---",
            "# Ingress annotation for the target group",
            "metadata:",
            "  annotations:",
            "    alb.ingress.kubernetes.io/target-group-attributes: deregistration_delay.timeout_seconds=30"
          ]
        }
      },
      {
        "h": "Other 504 sources",
        "p": [
          "A 504 from the ALB means the target accepted the connection but did not answer within the idle timeout. Check for slow endpoints (reports, exports) that run past 60 seconds; move them to async jobs rather than raising the timeout everywhere. Also enable pod readiness gates (label the namespace with elbv2.k8s.aws/pod-readiness-gate-inject=enabled) so new pods only count as ready once the ALB sees them healthy."
        ]
      },
      {
        "h": "Verify and prevent",
        "p": [
          "Prove the fix with numbers, then make sure the next regression is caught early."
        ],
        "list": [
          "After the fix, the ELB 502 count should drop to near zero within an hour; compare a full day of access logs.",
          "Run a deploy under load (for example k6 at 200 rps) and confirm zero 5xx during the rollout.",
          "Alert on HTTPCode_ELB_5XX_Count separately from target 5xx, because they have different owners and causes."
        ]
      }
    ]
  },
  {
    "id": "pb-node-disk-inode-full",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Node disk full, but du does not add up (and then inodes run out)",
    "tags": [
      "linux",
      "kubernetes",
      "storage"
    ],
    "prompt": "A Kubernetes worker with a 100 GB root disk gets the DiskPressure condition and starts evicting pods. df -h shows 98 percent used, but du -sh on the top-level directories only adds up to about 55 GB. After you free some space, a week later new pods fail with 'no space left on device' even though df -h shows 40 percent free. Explain both problems and how you fix them.",
    "hints": [
      "Space that df counts but du cannot see usually belongs to files that were deleted but are still held open.",
      "'No space left' with free blocks means you ran out of something else. Check df -i.",
      "Kubelet has its own garbage collection thresholds for images and containers."
    ],
    "solution": [
      {
        "h": "Measure blocks and inodes",
        "p": [
          "Disk has two limits: bytes (blocks) and file count (inodes). Check both before you start deleting things."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "df -h /",
            "df -i /",
            "# Where is the space? Stay on one filesystem with -x",
            "sudo du -xh --max-depth=2 / 2>/dev/null | sort -h | tail -20"
          ]
        }
      },
      {
        "h": "Problem 1: deleted files still open",
        "p": [
          "When a process holds a file open and someone deletes it (often a log rotated with rm instead of copytruncate or a reopen signal), the directory entry disappears but the blocks stay in use until the process closes the file. du walks directories so it cannot see them; df asks the filesystem so it can. lsof +L1 lists open files with zero links.",
          "The fix is to make the process let go: restart it, or truncate the file through /proc without restarting."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "sudo lsof +L1 | sort -k7 -n | tail",
            "# COMMAND   PID USER FD  TYPE SIZE/OFF   NLINK NAME",
            "# java     4121 app  7w  REG  41234567890 0    /var/log/app/app.log (deleted)",
            "",
            "# Free it without restarting: truncate via the open file descriptor",
            "sudo truncate -s 0 /proc/4121/fd/7"
          ]
        }
      },
      {
        "h": "Clean up the usual node suspects",
        "p": [
          "On Kubernetes nodes the big consumers are container images, container logs, and the journal. Kubelet garbage-collects images when disk use passes imageGCHighThresholdPercent (default 85) and evicts pods when nodefs.available drops below the eviction threshold (default 10 percent). If a single noisy container writes gigabytes of stdout, kubelet log rotation limits (containerLogMaxSize, containerLogMaxFiles) keep it in check."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "sudo crictl images | wc -l",
            "sudo crictl rmi --prune                  # remove unused images",
            "sudo du -sh /var/log/pods /var/lib/containerd /var/log/journal",
            "sudo journalctl --vacuum-size=500M",
            "kubectl describe node ip-10-0-3-17.ec2.internal | grep -A5 Conditions"
          ]
        }
      },
      {
        "h": "Problem 2: inode exhaustion",
        "p": [
          "Ext4 sets the inode count when the filesystem is created. An app that writes millions of tiny files (session files, cache shards, a temp dir that is never cleaned) can use every inode while bytes are still free. Any create then fails with ENOSPC. df -i will show IUse 100 percent. Find the directory with the most files and clean it."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "df -i /",
            "# Count files per directory, top offenders",
            "sudo find / -xdev -type f 2>/dev/null | cut -d/ -f2-4 | sort | uniq -c | sort -n | tail",
            "# Example finding: 4.1M files in /var/lib/app/sessions",
            "sudo find /var/lib/app/sessions -type f -mmin +1440 -delete"
          ]
        }
      },
      {
        "h": "Prevention",
        "p": [
          "Disk problems come back unless the node is watched and the noisy writers are fenced in."
        ],
        "list": [
          "Alert on both node_filesystem_avail_bytes and node_filesystem_files_free from node_exporter, at 20 and 10 percent.",
          "Configure log rotation that signals the process to reopen files, or use copytruncate; in containers, log to stdout and let kubelet rotate.",
          "Keep app scratch data on an emptyDir with a sizeLimit, so a runaway pod gets evicted instead of filling the node.",
          "For workloads with many small files choose XFS (dynamic inode allocation) or create ext4 with a lower bytes-per-inode ratio."
        ]
      }
    ]
  },
  {
    "id": "pb-k8s-dns-failures",
    "type": "troubleshoot",
    "diff": "H",
    "title": "Intermittent DNS timeouts inside a Kubernetes cluster",
    "tags": [
      "kubernetes",
      "dns",
      "networking",
      "performance"
    ],
    "prompt": "Several services on a 40-node EKS cluster report random spikes where outbound calls take exactly 5 seconds longer than normal, and a few percent fail with 'getaddrinfo EAI_AGAIN'. It gets worse at peak (about 30k requests per second cluster-wide). CoreDNS runs 2 replicas. Calls to external APIs like api.stripe.com are hit the most. Diagnose and fix.",
    "hints": [
      "A delay of exactly 5 seconds is the default resolver timeout before retry. Something is dropping DNS packets.",
      "Look at /etc/resolv.conf in a pod. How many queries does one lookup of api.stripe.com generate?",
      "UDP plus conntrack plus parallel A and AAAA queries has a known race. Check conntrack stats."
    ],
    "solution": [
      {
        "h": "Confirm it is DNS",
        "p": [
          "Run a debug pod and time lookups in a loop. If most return in milliseconds and some take 5 seconds, DNS packets are being dropped and the client is retrying after its timeout."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl run dnsdebug --rm -it --restart=Never \\",
            "  --image=registry.k8s.io/e2e-test-images/jessie-dnsutils:1.3 -- bash",
            "",
            "cat /etc/resolv.conf",
            "# search default.svc.cluster.local svc.cluster.local cluster.local ec2.internal",
            "# nameserver 172.20.0.10",
            "# options ndots:5",
            "",
            "for i in $(seq 1 200); do",
            "  /usr/bin/time -f %e getent hosts api.stripe.com >/dev/null",
            "done 2>&1 | sort -n | uniq -c | tail"
          ]
        }
      },
      {
        "h": "Cause 1: ndots:5 multiplies queries",
        "p": [
          "With ndots:5, any name with fewer than 5 dots is tried against every search domain first. api.stripe.com becomes api.stripe.com.default.svc.cluster.local, then .svc.cluster.local, then .cluster.local, then .ec2.internal, and only then the real name. Each of those is an A and an AAAA query, so one lookup can be 10 packets, and 8 of them are pointless NXDOMAINs. At 30k rps that is a huge load on CoreDNS and on the VPC resolver."
        ]
      },
      {
        "h": "Cause 2: conntrack race and resolver limits",
        "p": [
          "glibc sends the A and AAAA queries in parallel from the same socket. When both packets pass through iptables DNAT to the CoreDNS service at the same instant, conntrack can drop one of them as an insert race. The client waits its 5-second timeout and retries. The insert_failed counter on the node proves it.",
          "Separately, on AWS each ENI can send at most 1024 packets per second to the VPC DNS resolver. If CoreDNS pods sit on one or two nodes and forward lots of external queries, they hit that limit and packets get dropped."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# On a node (via SSM or a privileged debug pod)",
            "sudo conntrack -S | grep -o 'insert_failed=[0-9]*'",
            "",
            "# CoreDNS health",
            "kubectl -n kube-system get pods -l k8s-app=kube-dns -o wide",
            "kubectl -n kube-system top pods -l k8s-app=kube-dns",
            "kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50",
            "# Expose metrics: coredns_dns_request_duration_seconds, coredns_forward_requests_total"
          ]
        }
      },
      {
        "h": "Fix in layers",
        "p": [
          "Do not just add CoreDNS replicas; fix the packet path too."
        ],
        "list": [
          "Deploy NodeLocal DNSCache. Each node runs a cache on a link-local IP, pods talk to it without DNAT, and it uses TCP to upstream. This removes the conntrack race and absorbs most of the query volume.",
          "Scale CoreDNS with the cluster-proportional-autoscaler and spread it across nodes and zones with topology spread constraints, so no single ENI hits the 1024 pps limit.",
          "Lower ndots for workloads that call external names a lot, or use fully qualified names with a trailing dot.",
          "Enable caching in CoreDNS (the cache plugin, for example 30 seconds) and make sure apps reuse HTTP connections instead of resolving on every request."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# Per-pod DNS tuning",
            "spec:",
            "  dnsConfig:",
            "    options:",
            "      - name: ndots",
            "        value: \"2\"",
            "      - name: single-request-reopen   # glibc: avoid parallel A/AAAA on one socket"
          ]
        }
      },
      {
        "h": "Verify",
        "p": [
          "After NodeLocal DNSCache rolls out, rerun the 200-lookup loop: you should see no 5-second outliers. Watch conntrack insert_failed stop climbing, CoreDNS request rate drop by a large factor, and the p99 latency of outbound calls in your service dashboards return to normal."
        ]
      },
      {
        "h": "Interview follow-ups",
        "p": [
          "Interviewers often push on these two points after the main answer."
        ],
        "list": [
          "Why does musl (Alpine) behave differently? It handles search domains and parallel queries differently and ignores some options like single-request-reopen, so tuning differs per base image.",
          "How do you alert on this? Alert on CoreDNS SERVFAIL rate, forward latency p99, and a synthetic in-cluster DNS probe."
        ]
      }
    ]
  },
  {
    "id": "pb-p99-latency-after-release",
    "type": "troubleshoot",
    "diff": "H",
    "title": "p99 latency triples after a release while p50 is unchanged",
    "tags": [
      "observability",
      "performance",
      "kubernetes",
      "databases"
    ],
    "prompt": "After Tuesday's release of the catalog service (20 pods, 2 CPU limit each), p50 latency stays at 40 ms but p99 jumps from 220 ms to 700 ms. Error rate is flat and average CPU use is only 35 percent. The release included a new recommendations widget and a dependency upgrade, and the platform team also lowered CPU limits from 4 to 2 the same week. How do you find which change is responsible and fix it?",
    "hints": [
      "Tail latency with low average CPU is a classic sign of CFS throttling. Which metric shows it?",
      "Break latency down by endpoint and by version before you form a theory.",
      "Traces show where the slow requests spend time: on CPU, waiting on the DB, or waiting on another service."
    ],
    "solution": [
      {
        "h": "Narrow it down with data, not guesses",
        "p": [
          "Three changes landed together, so first find which requests got slower. Slice the latency histogram by route and by version label. If only a few routes regressed, it is code; if every route regressed equally, suspect the platform (CPU, GC, network)."
        ],
        "code": {
          "lang": "promql",
          "src": [
            "# p99 by route",
            "histogram_quantile(0.99,",
            "  sum by (le, route) (rate(http_request_duration_seconds_bucket{app=\"catalog\"}[5m])))",
            "",
            "# CPU throttling ratio per pod",
            "sum by (pod) (rate(container_cpu_cfs_throttled_periods_total{container=\"catalog\"}[5m]))",
            "/",
            "sum by (pod) (rate(container_cpu_cfs_periods_total{container=\"catalog\"}[5m]))"
          ]
        }
      },
      {
        "h": "Finding 1: CPU throttling",
        "p": [
          "The throttling ratio is 25 to 40 percent. Average CPU is low, but during bursts the pods use their whole 2-CPU quota inside a 100 ms CFS period and then sit frozen until the next period. Requests caught in that freeze get tens of milliseconds added, which shows up only in the tail. Average CPU hides this completely.",
          "The language runtime makes it worse. A runtime that sizes its thread pool or GC threads from the node's 16 cores, not the container's 2, burns quota faster. Check that your runtime is container-aware (for example GOMAXPROCS for Go, or a recent JVM)."
        ]
      },
      {
        "h": "Finding 2: an N+1 query in the new widget",
        "p": [
          "Tracing shows that /product/{id} now makes one query per recommended item, 24 queries instead of 1. Most are fast, but with 24 round trips the chance that one of them is slow is high, so the slowest-of-many effect pushes up p99. Postgres pg_stat_statements confirms a new query with very high call counts."
        ],
        "code": {
          "lang": "sql",
          "src": [
            "SELECT calls, mean_exec_time, total_exec_time, query",
            "FROM pg_stat_statements",
            "ORDER BY calls DESC",
            "LIMIT 5;"
          ]
        }
      },
      {
        "h": "Fix",
        "p": [
          "Fix both problems, one change at a time, so you can see the effect of each."
        ],
        "list": [
          "Raise the CPU limit back, or remove CPU limits for latency-sensitive services and rely on accurate requests. Many teams keep memory limits but drop CPU limits for this reason.",
          "Batch the recommendation lookup into one query (WHERE id = ANY($1)) or cache it.",
          "Ship the fixes one at a time behind a canary so you can measure each improvement."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n catalog set resources deployment/catalog -c catalog \\",
            "  --requests=cpu=1500m --limits=cpu=4",
            "kubectl -n catalog rollout status deployment/catalog"
          ]
        }
      },
      {
        "h": "Prevention",
        "p": [
          "The bigger lesson is about how releases and platform changes are rolled out."
        ],
        "list": [
          "Release with a canary and automated analysis that compares p99 of canary against baseline (Argo Rollouts or Flagger), not just error rate.",
          "Keep platform changes such as limit changes separate from app releases, and announce them, so you can attribute regressions.",
          "Dashboard CPU throttling next to latency for every service.",
          "Add a query-count assertion to integration tests for hot endpoints to catch N+1 patterns."
        ]
      }
    ]
  },
  {
    "id": "pb-terraform-lock-drift",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Terraform state lock stuck and a plan full of surprises",
    "tags": [
      "terraform",
      "iac",
      "aws"
    ],
    "prompt": "A GitHub Actions runner was cancelled halfway through terraform apply on the production network stack. Every run since fails with 'Error acquiring the state lock' and a lock ID. Once you get past that, terraform plan wants to change 3 security groups and replace an RDS parameter group that nobody touched in code. State lives in S3. Walk through recovering safely.",
    "hints": [
      "Before removing any lock, prove nobody is still running.",
      "An interrupted apply may have created resources that are not in state yet.",
      "A refresh-only plan shows drift without proposing to change real infrastructure."
    ],
    "solution": [
      {
        "h": "Confirm the lock is really stale",
        "p": [
          "The lock error prints who holds it, when, and from where. Check that the CI run is actually gone and no colleague is applying from a laptop. Removing a live lock can corrupt state when two applies write at once."
        ],
        "code": {
          "lang": "text",
          "src": [
            "Error: Error acquiring the state lock",
            "Lock Info:",
            "  ID:        6f1c2b7e-3a9d-4c1e-9e55-0d2b8f1a7c44",
            "  Path:      acme-tfstate/prod/network/terraform.tfstate",
            "  Operation: OperationTypeApply",
            "  Who:       runner@fv-az123-456",
            "  Created:   2026-12-15 09:41:12 UTC"
          ]
        }
      },
      {
        "h": "Release it and protect state",
        "p": [
          "Use force-unlock with the exact lock ID. Before doing anything else, take a copy of the current state; the S3 bucket should also have versioning on, so you can roll back if needed. On Terraform 1.10 and later you can lock with S3 itself (use_lockfile = true) instead of a DynamoDB table; the force-unlock flow is the same."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "terraform init",
            "terraform state pull > backup-$(date +%Y%m%dT%H%M).tfstate",
            "terraform force-unlock 6f1c2b7e-3a9d-4c1e-9e55-0d2b8f1a7c44",
            "",
            "# If state looks wrong later, list S3 versions to restore one",
            "aws s3api list-object-versions --bucket acme-tfstate \\",
            "  --prefix prod/network/terraform.tfstate --max-items 5"
          ]
        }
      },
      {
        "h": "Deal with the half-finished apply",
        "p": [
          "Terraform writes state as resources finish, so most of the apply is recorded. But a resource created just before the kill may exist in AWS and not in state. The next plan then tries to create it again and fails with a duplicate-name error. Import it instead of deleting it by hand. Import blocks (Terraform 1.5+) let you do this as code, reviewed in a PR."
        ],
        "code": {
          "lang": "hcl",
          "src": [
            "import {",
            "  to = aws_security_group.app_db",
            "  id = \"sg-0a1b2c3d4e5f67890\"",
            "}"
          ]
        }
      },
      {
        "h": "Separate drift from code changes",
        "p": [
          "Run a refresh-only plan. It shows how real infrastructure differs from state, without proposing changes from code. Here it shows that someone added an inbound rule to 3 security groups in the console during an incident, and changed a parameter in the RDS parameter group. Now decide for each: if the change was right, put it in code; if not, let Terraform revert it."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "terraform plan -refresh-only",
            "# Accept real-world values into state (does not change infrastructure)",
            "terraform apply -refresh-only",
            "# Then a normal plan should only show what code still disagrees on",
            "terraform plan"
          ]
        }
      },
      {
        "h": "Why the parameter group wanted replacing",
        "p": [
          "Some attributes force replacement. Changing the family of a parameter group or certain static attributes leads to destroy and create, which can trigger a DB reboot. Read the plan for 'forces replacement' and never approve a production replace you did not expect. Use lifecycle create_before_destroy for parameter groups, and prevent_destroy on stateful resources."
        ]
      },
      {
        "h": "Prevention",
        "p": [
          "Most of this pain comes from process, so the fixes are mostly process too."
        ],
        "list": [
          "Do not cancel apply jobs. Set the CI job timeout long enough and use concurrency groups so only one apply per stack runs.",
          "Run a scheduled drift detection job (terraform plan -detailed-exitcode, exit code 2 means changes) and alert on it.",
          "Make console access to prod read-only for most people; break-glass changes get a follow-up PR.",
          "Split large stacks so a lock or failure affects a smaller blast radius."
        ]
      }
    ]
  },
  {
    "id": "pb-ci-pipeline-slow",
    "type": "troubleshoot",
    "diff": "M",
    "title": "CI pipeline went from 9 minutes to 31 minutes overnight",
    "tags": [
      "ci-cd",
      "github-actions",
      "docker",
      "caching"
    ],
    "prompt": "The main repo's GitHub Actions pipeline used to take 9 minutes from push to green. Since yesterday it takes 31 minutes, and developers are stacking up PRs. No one changed the workflow file. The pipeline runs npm install, unit tests, a Docker build, and integration tests. Find the slowdown and fix it.",
    "hints": [
      "First find which job and which step got slower. Also check time spent queued before the job started.",
      "Caches are keyed by hashes of files. What file changes often without anyone thinking of CI?",
      "In a Dockerfile, the order of COPY lines decides how much of the layer cache survives."
    ],
    "solution": [
      {
        "h": "Measure per step and compare",
        "p": [
          "Compare a fast run from two days ago with a slow run today. Look at queue time (created to started) and per-step durations. Do not optimise blindly."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "gh run list --workflow ci.yml --limit 20 \\",
            "  --json databaseId,createdAt,updatedAt,conclusion,headSha",
            "gh run view 1234567890 --log | grep -E '##\\[group\\]|Post job' | head -50",
            "# Or the API, for per-step timings",
            "gh api repos/acme/shop/actions/runs/1234567890/jobs \\",
            "  --jq '.jobs[] | {name, started_at, completed_at, steps: [.steps[] | {name, started_at, completed_at}]}'"
          ]
        }
      },
      {
        "h": "Finding: two cache misses",
        "p": [
          "Step timings show npm install went from 40 seconds to 6 minutes, and the Docker build from 2 minutes to 14. The commit yesterday that bumped one dev dependency also changed package-lock.json. That was expected to miss the npm cache once. But the Dockerfile copies the entire source tree before installing dependencies, so every commit invalidates the dependency layer, and the build never had a remote layer cache; it was only fast because a self-hosted runner kept a warm local cache. That runner was replaced yesterday by ephemeral runners."
        ],
        "code": {
          "lang": "dockerfile",
          "src": [
            "# Before: any source change re-runs npm ci",
            "COPY . .",
            "RUN npm ci",
            "",
            "# After: dependencies only rebuild when the lockfile changes",
            "COPY package.json package-lock.json ./",
            "RUN --mount=type=cache,target=/root/.npm npm ci",
            "COPY . ."
          ]
        }
      },
      {
        "h": "Fix: real caches that survive ephemeral runners",
        "p": [
          "Use setup-node's built-in npm cache, and a BuildKit cache exported to the GitHub Actions cache backend so layers persist between runs on fresh machines."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "- uses: actions/setup-node@v4",
            "  with:",
            "    node-version: 24",
            "    cache: npm",
            "- run: npm ci",
            "- uses: docker/setup-buildx-action@v3",
            "- uses: docker/build-push-action@v6",
            "  with:",
            "    context: .",
            "    push: false",
            "    cache-from: type=gha",
            "    cache-to: type=gha,mode=max"
          ]
        }
      },
      {
        "h": "Other common causes to check",
        "p": [
          "If the caches look healthy, these are the next suspects."
        ],
        "list": [
          "Runner queueing: concurrency limits or too few self-hosted runners; shows as long gaps before the job starts.",
          "Docker Hub pull rate limits making image pulls slow or retried; mirror base images to your own registry.",
          "Test suite growth: a new slow integration test or a test waiting on a network timeout. Look at per-test durations.",
          "Cache eviction: the GitHub cache is limited per repo and evicts least recently used entries, so huge caches push each other out."
        ]
      },
      {
        "h": "Prevention",
        "p": [
          "Track pipeline duration as a metric with an alert (for example p50 over 15 minutes for a day). Split tests across parallel jobs with a matrix, run only affected tests in monorepos, and cancel superseded runs with a concurrency group and cancel-in-progress: true."
        ]
      }
    ]
  },
  {
    "id": "pb-memory-leak-oomkilled",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Service restarts every 8 hours with OOMKilled",
    "tags": [
      "kubernetes",
      "memory",
      "debugging",
      "nodejs"
    ],
    "prompt": "A Node.js notifications service has a 512 Mi memory limit. Its pods restart roughly every 8 hours. kubectl describe shows Last State Terminated, Reason OOMKilled, exit code 137. Memory graphs show working set growing in a straight line of about 55 Mi per hour from a 70 Mi baseline. Traffic is flat. Raising the limit to 1 Gi just made restarts happen every 17 hours. Find and fix the leak.",
    "hints": [
      "Linear growth under flat traffic means something is kept forever on each request or event.",
      "Take two heap snapshots an hour apart and diff them.",
      "Check which memory metric the OOM killer actually cares about."
    ],
    "solution": [
      {
        "h": "Confirm it is a leak, not a sizing issue",
        "p": [
          "Growth that is proportional to time, not to load, and that does not level off at a higher limit is a leak. Use container_memory_working_set_bytes, which is what kubelet and the OOM decision track; RSS alone can mislead because of page cache."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n notify describe pod notify-5b8c7f-qwert | grep -A5 'Last State'",
            "kubectl -n notify top pod -l app=notify --containers",
            "# PromQL: growth per hour",
            "# deriv(container_memory_working_set_bytes{container=\"notify\"}[1h]) * 3600"
          ]
        }
      },
      {
        "h": "Capture heap snapshots in production safely",
        "p": [
          "Start Node with --heapsnapshot-signal=SIGUSR2. Then send the signal to one pod, wait an hour, send it again, and copy both files out. Taking a snapshot pauses the process for a few seconds and needs extra memory, so do it on one pod and remove it from the Service first if possible."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# Container command: node --heapsnapshot-signal=SIGUSR2 dist/server.js",
            "kubectl -n notify exec notify-5b8c7f-qwert -- kill -USR2 1",
            "sleep 3600",
            "kubectl -n notify exec notify-5b8c7f-qwert -- kill -USR2 1",
            "kubectl -n notify exec notify-5b8c7f-qwert -- ls /app/*.heapsnapshot",
            "kubectl -n notify cp notify/notify-5b8c7f-qwert:/app/Heap.20261215.101500.1.0.001.heapsnapshot ./snap1.heapsnapshot",
            "# Open both in Chrome DevTools > Memory, use the Comparison view"
          ]
        }
      },
      {
        "h": "Root cause",
        "p": [
          "The comparison view shows hundreds of thousands of new objects retained by a Map in the retry module. Every notification adds an entry keyed by message ID to track retries, but entries are only deleted on failure paths. Successful sends never remove their entry, so the map grows by every message processed, forever.",
          "Other common leaks to name: event listeners added per request and never removed, global arrays used as caches, closures held by timers, and unbounded in-memory queues when a downstream is slow."
        ]
      },
      {
        "h": "Fix",
        "p": [
          "Delete the entry on every exit path, and replace the plain Map with a bounded cache (max size and TTL) so a future bug cannot grow without limit."
        ],
        "code": {
          "lang": "javascript",
          "src": [
            "import { LRUCache } from 'lru-cache';",
            "",
            "const retries = new LRUCache({ max: 50_000, ttl: 15 * 60 * 1000 });",
            "",
            "async function send(msg) {",
            "  try {",
            "    await provider.send(msg);",
            "  } finally {",
            "    retries.delete(msg.id);   // runs on success and failure",
            "  }",
            "}"
          ]
        }
      },
      {
        "h": "Prevention",
        "p": [
          "Memory leaks are cheap to catch early and expensive to catch in production."
        ],
        "list": [
          "Alert when memory working set exceeds 80 percent of the limit for 15 minutes, and on restart count increases, so leaks are found before OOM.",
          "Run a soak test in staging for several hours under steady load and assert memory is flat.",
          "Set the V8 heap ceiling below the container limit (for example --max-old-space-size=384 with a 512 Mi limit) so you get a clear heap error and leave room for non-heap memory.",
          "Keep the limit honest; raising it to hide a leak only delays the outage."
        ]
      }
    ]
  },
  {
    "id": "pb-tls-cert-expired",
    "type": "troubleshoot",
    "diff": "E",
    "title": "Customers see certificate errors on Monday morning",
    "tags": [
      "tls",
      "kubernetes",
      "cert-manager",
      "security"
    ],
    "prompt": "At 07:10 on Monday, support reports that browsers show 'Your connection is not private' for app.example.com and mobile apps fail to connect. The site runs on Kubernetes with ingress-nginx and cert-manager issuing Let's Encrypt certificates via HTTP-01. Nobody deployed anything over the weekend. Diagnose, restore service, and prevent a repeat.",
    "hints": [
      "Look at the certificate actually being served, not the one you think is configured.",
      "cert-manager keeps a chain of objects: Certificate, CertificateRequest, Order, Challenge. The error is usually on the last one.",
      "What changed recently that could block /.well-known/acme-challenge/?"
    ],
    "solution": [
      {
        "h": "Check what is served",
        "p": [
          "Connect with openssl and read the dates. Use -servername so SNI picks the right certificate."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "echo | openssl s_client -connect app.example.com:443 -servername app.example.com 2>/dev/null \\",
            "  | openssl x509 -noout -subject -issuer -dates",
            "# notAfter=Dec 14 08:02:11 2026 GMT   <- expired yesterday"
          ]
        }
      },
      {
        "h": "Follow cert-manager's chain",
        "p": [
          "The Certificate shows Ready False. Walk down to the Challenge, which holds the real error message."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n web get certificate",
            "kubectl -n web describe certificate app-example-com",
            "kubectl -n web get certificaterequest,order,challenge",
            "kubectl -n web describe challenge app-example-com-1-2345678-90",
            "# Reason: Waiting for HTTP-01 challenge propagation:",
            "#   wrong status code '403', expected '200'",
            "kubectl -n cert-manager logs deploy/cert-manager --tail=100"
          ]
        }
      },
      {
        "h": "Root cause",
        "p": [
          "Three weeks ago a WAF rule was added that blocks requests without a browser User-Agent. Let's Encrypt validation requests to /.well-known/acme-challenge/ got 403, so every renewal attempt since day 60 of the 90-day certificate failed quietly. cert-manager retried with back-off but nobody was watching. Let's Encrypt also stopped sending expiry reminder emails in 2025, so there was no warning from them either."
        ]
      },
      {
        "h": "Restore service",
        "p": [
          "Allow the challenge path through the WAF, then trigger a renewal. If you need service back in minutes and the fix will take longer, switch to a DNS-01 issuer, which does not depend on inbound HTTP at all."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# After allowing /.well-known/acme-challenge/* in the WAF",
            "cmctl renew -n web app-example-com",
            "# or, without cmctl, delete the failed request so a new one is created",
            "kubectl -n web delete certificaterequest -l cert-manager.io/certificate-name=app-example-com",
            "kubectl -n web get certificate app-example-com -w"
          ]
        }
      },
      {
        "h": "Prevention",
        "p": [
          "Expired certificates are always a monitoring failure, so fix the monitoring."
        ],
        "list": [
          "Monitor expiry from the outside with the Prometheus blackbox exporter. Alert when probe_ssl_earliest_cert_expiry - time() < 14 * 86400 so you have two weeks to react.",
          "Alert on certmanager_certificate_ready_status{condition=\"False\"} and on certmanager_certificate_expiration_timestamp_seconds.",
          "Prefer DNS-01 for important domains so firewalls and redirects cannot break renewal.",
          "Inventory every certificate, including ones outside Kubernetes (ALB/ACM, CDN, internal mTLS), with an owner for each."
        ]
      }
    ]
  },
  {
    "id": "pb-db-connection-exhaustion",
    "type": "troubleshoot",
    "diff": "H",
    "title": "Postgres runs out of connections during a traffic spike",
    "tags": [
      "databases",
      "postgres",
      "kubernetes",
      "autoscaling"
    ],
    "prompt": "The checkout service runs on Kubernetes with an HPA (min 10, max 40 pods). Each pod uses a connection pool of 20. It talks to an RDS Postgres instance with max_connections of 500. During a flash sale the HPA scales to 38 pods and the service starts failing with 'FATAL: remaining connection slots are reserved for non-replication superuser connections'. Then latency spikes, more pods scale up, and things get worse. Diagnose and fix.",
    "hints": [
      "Do the multiplication: maximum pods times pool size versus max_connections.",
      "Look at what the connections are doing in pg_stat_activity, especially 'idle in transaction'.",
      "Autoscaling the app tier does not scale the database. What sits between them?"
    ],
    "solution": [
      {
        "h": "Do the arithmetic first",
        "p": [
          "38 pods times 20 connections is 760 potential connections against a limit of 500, minus a few reserved for superusers and replication. The HPA happily added pods because latency rose, and every new pod tried to open more connections. This is a positive feedback loop: the scaling made the outage worse."
        ]
      },
      {
        "h": "See what the connections are doing",
        "p": [
          "Group pg_stat_activity by application and state. Many connections are idle (pooled but unused) and a worrying number are 'idle in transaction', meaning a transaction is open while the app does something slow, such as calling the payment provider."
        ],
        "code": {
          "lang": "sql",
          "src": [
            "SELECT application_name, state, count(*)",
            "FROM pg_stat_activity",
            "GROUP BY 1, 2",
            "ORDER BY 3 DESC;",
            "",
            "-- Oldest open transactions",
            "SELECT pid, now() - xact_start AS age, state, left(query, 80)",
            "FROM pg_stat_activity",
            "WHERE state = 'idle in transaction'",
            "ORDER BY age DESC",
            "LIMIT 10;",
            "",
            "SHOW max_connections;"
          ]
        }
      },
      {
        "h": "Immediate mitigation",
        "p": [
          "Cap the HPA max at what the database can handle, reduce the pool size per pod, and kill transactions that have been idle for too long so slots free up."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl -n checkout patch hpa checkout --type merge -p '{\"spec\":{\"maxReplicas\":20}}'",
            "kubectl -n checkout set env deployment/checkout DB_POOL_MAX=8"
          ]
        }
      },
      {
        "h": "Root causes",
        "p": [
          "The error message is the symptom. These are the underlying reasons."
        ],
        "list": [
          "No connection budget: pool size times max replicas was never compared with max_connections.",
          "A code path holds a transaction open across an external HTTP call (payment authorisation, 1 to 3 seconds), so connections are tied up even when the DB is idle.",
          "Each Postgres connection is a full backend process with its own memory, so simply raising max_connections to 2000 costs RAM and adds contention."
        ]
      },
      {
        "h": "Durable fix",
        "p": [
          "Put a connection pooler between app and DB, keep transactions short, and make the budget explicit."
        ],
        "list": [
          "Use PgBouncer in transaction pooling mode (or RDS Proxy). Thousands of client connections share a small server pool, such as 150. Note that transaction pooling breaks session features like session-level prepared statements and advisory locks unless your driver and PgBouncer version handle them.",
          "Move external calls outside transactions: read, commit, call the provider, then write the result in a new short transaction.",
          "Set idle_in_transaction_session_timeout (for example 30s) and statement_timeout on the role so bad code cannot hold slots forever.",
          "Write the budget down: max_replicas times pool_size must be below the pooler's client limit, and the pooler's server pool below max_connections minus admin headroom."
        ],
        "code": {
          "lang": "ini",
          "src": [
            "; pgbouncer.ini (excerpt)",
            "[pgbouncer]",
            "pool_mode = transaction",
            "max_client_conn = 2000",
            "default_pool_size = 150",
            "reserve_pool_size = 20",
            "server_idle_timeout = 60"
          ]
        }
      },
      {
        "h": "Prevention and follow-ups",
        "p": [
          "Alert when connections exceed 75 percent of max_connections and on any 'idle in transaction' older than 30 seconds. Load-test the scale-out path, not just steady state. In the interview, mention that read replicas help read-heavy load but do not fix connection exhaustion on the primary."
        ]
      }
    ]
  },
  {
    "id": "pb-cron-job-silent",
    "type": "troubleshoot",
    "diff": "E",
    "title": "Nightly backup cron job silently stopped running",
    "tags": [
      "linux",
      "cron",
      "kubernetes",
      "backups"
    ],
    "prompt": "A nightly database dump is scheduled in /etc/cron.d/db-backup.sh on a Linux host. Someone notices the S3 bucket has no new backups for 9 days. There are no error emails and nothing in the app logs. Running the script by hand works fine. Find out why cron is not running it and how you would make this failure loud next time. Also mention what you would check if this were a Kubernetes CronJob instead.",
    "hints": [
      "cron is picky about file names in /etc/cron.d.",
      "cron runs with a tiny environment. What PATH and shell does it use?",
      "The worst part is that nobody noticed. How do you monitor something that did not happen?"
    ],
    "solution": [
      {
        "h": "Check whether cron even tried",
        "p": [
          "Look at cron's own log. On Debian and Ubuntu it is in syslog or the journal; on RHEL it is /var/log/cron. If there is no line for your job at 02:00, cron never loaded it."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "systemctl status cron            # 'crond' on RHEL",
            "journalctl -u cron --since '2 days ago' | grep -i backup",
            "grep CRON /var/log/syslog | tail",
            "ls -l /etc/cron.d/"
          ]
        }
      },
      {
        "h": "Root cause: the file name",
        "p": [
          "On Debian-based systems cron ignores files in /etc/cron.d whose names contain a dot (it uses run-parts naming rules). Someone renamed db-backup to db-backup.sh 9 days ago during a cleanup. cron silently skipped it. Other classic gotchas in /etc/cron.d: the line must include a user field, the file must end with a newline, the file must be owned by root and not group or world writable."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# /etc/cron.d/db-backup  (no dot in the name; note the user field)",
            "SHELL=/bin/bash",
            "PATH=/usr/local/bin:/usr/bin:/bin",
            "MAILTO=\"\"",
            "0 2 * * * backup /usr/local/bin/db-backup >> /var/log/db-backup.log 2>&1"
          ]
        }
      },
      {
        "h": "Other reasons cron jobs fail quietly",
        "p": [
          "The file name was this team's bug, but these are just as common."
        ],
        "list": [
          "PATH: cron's PATH is minimal, so aws or pg_dump in /usr/local/bin is not found. Use absolute paths or set PATH.",
          "Percent signs: in a crontab line, % means newline and must be escaped as \\%, so date +%F breaks the line.",
          "The script is not executable, or has Windows line endings.",
          "Output goes to local mail that nobody reads, so errors are invisible."
        ]
      },
      {
        "h": "Make failure loud: dead man's switch",
        "p": [
          "You cannot alert on an error log line that never gets written. Instead, have the job report success, and alert when success has not been reported in time. Use a heartbeat service such as Healthchecks.io or Cronitor, or push a last-success timestamp to the Prometheus Pushgateway and alert on its age. Also check the artifact itself: alert if the newest object in the backup bucket is older than 26 hours."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "#!/usr/bin/env bash",
            "set -euo pipefail",
            "pg_dump --format=custom \"$DATABASE_URL\" | aws s3 cp - \"s3://acme-backups/db/$(date +%F).dump\"",
            "# Report success only at the end",
            "cat << EOF | curl -fsS --data-binary @- http://pushgateway:9091/metrics/job/db_backup",
            "db_backup_last_success_timestamp_seconds $(date +%s)",
            "EOF",
            "# Alert rule: time() - db_backup_last_success_timestamp_seconds > 26 * 3600"
          ]
        }
      },
      {
        "h": "If it were a Kubernetes CronJob",
        "p": [
          "Kubernetes CronJobs have their own ways to skip runs without an error."
        ],
        "list": [
          "Check spec.suspend; someone may have suspended it during an incident.",
          "With concurrencyPolicy Forbid, one hung Job blocks every later run. Set activeDeadlineSeconds on the Job.",
          "If the controller misses more than 100 schedules (for example after downtime) it stops scheduling unless startingDeadlineSeconds is set.",
          "Use kubectl get cronjob db-backup, kubectl get jobs --sort-by=.metadata.creationTimestamp, and kubectl create job --from=cronjob/db-backup manual-1 to test a run now.",
          "Set spec.timeZone explicitly so the schedule does not depend on the controller's time zone."
        ]
      }
    ]
  },
  {
    "id": "pb-design-cicd-200-services",
    "type": "design",
    "diff": "H",
    "title": "Design a CI/CD platform for 200 microservices",
    "tags": [
      "ci-cd",
      "kubernetes",
      "gitops",
      "platform"
    ],
    "prompt": "Your company has 200 microservices owned by 35 teams, mostly in Go, Java and Node, deployed to 3 Kubernetes clusters (dev, staging, prod) on AWS. Today every team has its own hand-written Jenkins pipeline, deploys take 45 minutes, and about 1 in 10 prod deploys is rolled back. Leadership wants 50+ deploys a day with a change failure rate under 5 percent. Design the CI/CD platform.",
    "hints": [
      "Separate CI (build and verify an artifact) from CD (move an artifact through environments).",
      "Think about how 35 teams share pipeline logic without copy-paste.",
      "How does a bad deploy get stopped automatically before it reaches all users?"
    ],
    "solution": [
      {
        "h": "Clarify requirements",
        "p": [
          "Ask about repo layout (monorepo or 200 repos), compliance needs (audit trail, approvals), how much autonomy teams want, and budget for runners. Assume one repo per service, SOC 2 audit requirements, and that teams want to deploy on their own schedule."
        ],
        "list": [
          "Functional: build, test, scan, publish images; promote the same artifact through dev, staging, prod; rollback in under 5 minutes.",
          "Non-functional: CI under 10 minutes p50; 50+ prod deploys per day; full audit of who deployed what and when.",
          "Platform: shared pipeline templates, self-service onboarding, no long-lived cloud credentials in CI."
        ]
      },
      {
        "h": "High-level design",
        "p": [
          "Split the system into CI that produces an immutable, signed image, and GitOps-based CD that reconciles clusters to what is declared in Git."
        ],
        "list": [
          "CI: GitHub Actions with reusable workflows owned by the platform team. A service repo calls one workflow with a few inputs (language, test command).",
          "Runners: ephemeral autoscaling runners on Kubernetes (Actions Runner Controller) with a shared BuildKit cache and a pull-through registry cache.",
          "Artifacts: images in ECR tagged by git SHA, signed with cosign (keyless via OIDC), with an SBOM attached.",
          "CD: Argo CD watching an environment config repo (or per-service deploy directory). Promotion is a PR that bumps the image tag for the next environment.",
          "Progressive delivery: Argo Rollouts canary in prod with automated analysis on error rate and p99 latency from Prometheus."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# Service repo: .github/workflows/ci.yml (all logic lives in the shared template)",
            "name: ci",
            "on: [push, pull_request]",
            "permissions:",
            "  contents: read",
            "  id-token: write",
            "jobs:",
            "  pipeline:",
            "    uses: acme/platform-workflows/.github/workflows/service.yml@v3",
            "    with:",
            "      language: go",
            "      service: orders-api",
            "    secrets: inherit"
          ]
        }
      },
      {
        "h": "Key choices and trade-offs",
        "p": [
          "Reusable workflows give one place to fix and improve pipelines; pin them to a major tag so teams upgrade deliberately. GitOps gives drift correction, a Git audit trail, and easy rollback by reverting a commit, at the cost of another moving part (Argo CD) to run. Build once and promote the same digest so what was tested is what ships; never rebuild per environment."
        ],
        "list": [
          "Push-based deploys from CI are simpler, but CI then needs cluster credentials. Pull-based GitOps keeps credentials inside the cluster.",
          "Monorepo would simplify dependency upgrades but needs affected-target builds (Bazel, Nx); with 200 existing repos, templates are the cheaper path."
        ]
      },
      {
        "h": "Safety: making 5 percent change failure realistic",
        "p": [
          "Most failures come from big batches and slow detection. Small, frequent deploys with automatic analysis catch bad versions at 5 or 10 percent of traffic."
        ],
        "list": [
          "Quality gates in CI: unit tests, contract tests between services, image scanning with a fail threshold on critical CVEs with fixes.",
          "Canary steps 5, 25, 50, 100 percent with Prometheus analysis; automatic abort and rollback.",
          "Deploy freezes and change windows as policy in the CD tool, not as a wiki page.",
          "Feature flags to separate deploy from release."
        ]
      },
      {
        "h": "Scaling, failure modes and security",
        "p": [
          "At 200 services with several builds per day each, expect thousands of CI jobs daily. Autoscale runners on spot instances with on-demand fallback, and cache dependencies and layers aggressively."
        ],
        "list": [
          "If Argo CD is down, running apps are unaffected; only new syncs stop. Run it highly available and back up its config.",
          "If GitHub is down, no CI or promotions: keep a documented break-glass deploy path using a signed image already in ECR.",
          "Security: OIDC federation from Actions to AWS with per-repo roles, branch protection, required reviews on the environment repo, admission policy (Kyverno or Gatekeeper) that only allows signed images from your registry."
        ]
      },
      {
        "h": "Measure and follow-ups",
        "p": [
          "Track DORA metrics per team: deployment frequency, lead time, change failure rate, time to restore. Publish them on a dashboard. Likely follow-ups: database migrations in the pipeline (run as a separate, backward-compatible step), preview environments per PR, and how to migrate 200 Jenkins jobs gradually (start with 5 volunteer teams, then make the template the default for new services)."
        ]
      }
    ]
  },
  {
    "id": "pb-design-multi-region-active-passive",
    "type": "design",
    "diff": "H",
    "title": "Design a multi-region active-passive web app on AWS",
    "tags": [
      "aws",
      "high-availability",
      "disaster-recovery",
      "networking"
    ],
    "prompt": "A fintech web app serves 2 million users from us-east-1: an ALB, an ECS or EKS service, Aurora PostgreSQL, ElastiCache Redis, and S3 for documents. The business wants to survive a full region outage with RTO under 30 minutes and RPO under 1 minute, but cannot afford double the bill for active-active. Design an active-passive setup with us-west-2 as the standby.",
    "hints": [
      "Each data store replicates differently. Go through them one by one.",
      "How does traffic move, and who decides to fail over?",
      "A failover plan that has never been tested does not exist."
    ],
    "solution": [
      {
        "h": "Requirements and targets",
        "p": [
          "RPO under 1 minute means asynchronous cross-region replication with low lag is acceptable; RTO under 30 minutes means the standby needs infrastructure ready to scale, not built from scratch. Clarify whether failover may be manual (usually yes for fintech, to avoid split-brain on a false alarm) and whether failback must be fast."
        ]
      },
      {
        "h": "Data layer",
        "p": [
          "Data is the hard part; compute is easy to recreate."
        ],
        "list": [
          "Aurora Global Database: storage-level replication to us-west-2 with typical lag under 1 second. On failover, promote the secondary cluster to primary (managed switchover for planned events, failover for unplanned).",
          "Redis: treat as cache. Run a small cluster in us-west-2 and accept a cold cache, or use ElastiCache Global Datastore if sessions live there.",
          "S3: Cross-Region Replication with Replication Time Control (15-minute SLA) for documents, versioning on both sides.",
          "Secrets and config: Secrets Manager replica secrets, and KMS multi-Region keys so encrypted data can be decrypted in the standby region."
        ]
      },
      {
        "h": "Compute and infrastructure",
        "p": [
          "Everything is defined in Terraform with the region as a variable, so the standby is the same code. Keep a pilot light or warm standby: the cluster, ALB and services exist in us-west-2 at minimum size (for example 2 tasks instead of 40), images are replicated to ECR in both regions, and autoscaling can grow it in minutes. Request service quotas in the standby region in advance; quota limits are a common surprise during a real failover."
        ]
      },
      {
        "h": "Traffic and failover",
        "p": [
          "Route 53 failover routing with health checks on the primary ALB, or Route 53 Application Recovery Controller for a controlled switch with routing controls and safety rules. Keep DNS TTLs at 60 seconds. Many teams make the final switch a human decision triggered by a runbook, because an automatic regional failover on a false positive is itself an incident."
        ],
        "code": {
          "lang": "text",
          "src": [
            "Failover runbook (summary)",
            "1. Declare incident, confirm primary region impact (AWS Health, own probes)",
            "2. Freeze deploys; stop writers in primary if reachable",
            "3. Promote Aurora secondary in us-west-2 (aws rds failover-global-cluster ...)",
            "4. Scale us-west-2 services to production size",
            "5. Flip Route 53 ARC routing control to us-west-2",
            "6. Verify synthetic checks, payments, logins; communicate"
          ]
        }
      },
      {
        "h": "Failure modes and testing",
        "p": [
          "Regional failover fails in surprising ways, so design for these and rehearse them."
        ],
        "list": [
          "Split brain: both regions accepting writes. Prevent by fencing the old primary (routing control off, DB read-only) before promoting.",
          "Hidden region dependencies: an S3 bucket, a third-party allowlist with us-east-1 IPs, or a control plane in one region. Find them with game days.",
          "Replication lag spikes under heavy writes: monitor Aurora global DB lag and alert over 1 second.",
          "Run a full failover drill each quarter and a component drill each month. Measure real RTO and RPO and compare to targets."
        ]
      },
      {
        "h": "Cost and follow-ups",
        "p": [
          "Warm standby costs roughly 15 to 30 percent extra rather than 100 percent: replicated storage, a small Aurora secondary, a minimal compute footprint and data transfer. Follow-ups: how to fail back (reverse replication, then planned switchover), and when to move to active-active (when RTO needs to be near zero and the app can handle multi-writer data or partitioning by user)."
        ]
      }
    ]
  },
  {
    "id": "pb-design-logging-5tb",
    "type": "design",
    "diff": "H",
    "title": "Design a logging pipeline for 5 TB per day",
    "tags": [
      "logging",
      "observability",
      "kafka",
      "cost"
    ],
    "prompt": "Your platform produces about 5 TB of logs per day (roughly 60 MB/s average, 3x at peak) from 4,000 containers across 12 Kubernetes clusters and some VMs. Engineers need to search the last 7 days in seconds, security needs 1 year of retention for audit, and the current single Elasticsearch cluster falls over every peak. The budget is tight. Design the pipeline.",
    "hints": [
      "Separate collection, buffering, processing, and storage tiers so a slow store cannot back-pressure the apps.",
      "Not every log line is worth the same. Where can you drop, sample or tier?",
      "Hot search and cheap long-term retention are different storage problems."
    ],
    "solution": [
      {
        "h": "Requirements",
        "p": [
          "Ingest 60 MB/s average and 180 MB/s peak without losing logs. Query the last 7 days with results in a few seconds. Keep 1 year of audit-relevant logs cheaply. Handle PII redaction, multi-tenant access per team, and survive a full outage of the search tier for hours without data loss."
        ]
      },
      {
        "h": "Architecture",
        "p": [
          "Agents on every node ship to a durable buffer; processors enrich and route; storage is split into hot and cold tiers."
        ],
        "list": [
          "Collection: a DaemonSet agent (Fluent Bit, Vector, or the OpenTelemetry Collector) tails container logs, adds Kubernetes metadata, and sends batches with compression.",
          "Buffer: Kafka (or Amazon MSK) with topics per log class, enough partitions to parallelise (for example 48), replication factor 3, 24 to 72 hours retention. This absorbs peaks and outages downstream.",
          "Processing: stateless consumers that parse, redact PII, drop debug noise, and route by class.",
          "Hot store: a label-indexed system like Grafana Loki, or OpenSearch with time-based indices, for 7 days.",
          "Cold store: compressed objects in S3 (Parquet or the native chunk format) with lifecycle rules to Glacier tiers, queried with Athena when needed."
        ]
      },
      {
        "h": "Making it affordable",
        "p": [
          "At 5 TB per day, indexing everything in full text is the main cost. Reduce volume before storage."
        ],
        "list": [
          "Drop or sample health-check and debug logs at the agent; 30 to 50 percent of volume is often noise.",
          "Convert high-volume access logs into metrics (request counts, latency histograms) and keep only a sample of the raw lines.",
          "Prefer label-only indexing (Loki) over full-text indexing for most app logs; keep full-text search for security logs.",
          "Charge back or show cost per team to create a feedback loop."
        ]
      },
      {
        "h": "Reliability and scaling",
        "p": [
          "Kafka decouples producers from consumers: if the hot store is down, logs pile up in Kafka and are replayed later. Agents keep a filesystem buffer too, for short network outages. Scale consumers horizontally by partition count. Watch consumer lag as the main health signal; growing lag means processing or storage cannot keep up."
        ],
        "code": {
          "lang": "text",
          "src": [
            "Sizing sketch",
            "- 5 TB/day raw, ~10x compression on S3 -> ~500 GB/day -> ~180 TB/year",
            "- Kafka: 180 MB/s peak, RF 3, 48h retention -> ~30 TB of broker disk (with headroom)",
            "- Hot tier: after 40% noise drop, ~3 TB/day x 7 days indexed"
          ]
        }
      },
      {
        "h": "Security and governance",
        "p": [
          "Encrypt in transit (TLS from agents to Kafka) and at rest. Redact secrets and PII in the processing layer with tested rules, and block tokens at the source with logging libraries. Use per-team tenants or index-level permissions. Keep audit logs in an S3 bucket with Object Lock in compliance mode so they cannot be altered."
        ]
      },
      {
        "h": "Follow-ups",
        "p": [
          "Expect questions on structured logging (JSON with trace IDs so logs link to traces), how to handle a team that suddenly logs 10x (per-tenant rate limits in the agent or Loki), and what you would build versus buy (a hosted vendor can be cheaper than a platform team at smaller scale, but at 5 TB per day self-hosting on object storage often wins)."
        ]
      }
    ]
  },
  {
    "id": "pb-design-fleet-monitoring",
    "type": "design",
    "diff": "M",
    "title": "Design monitoring and alerting for a fleet of services",
    "tags": [
      "monitoring",
      "prometheus",
      "alerting",
      "sre"
    ],
    "prompt": "You run 120 services across 4 Kubernetes clusters plus 300 VMs. The current setup is a single Prometheus that keeps running out of memory, 400 alert rules, and an on-call rotation getting 60 pages a week, most of which need no action. Design a monitoring and alerting setup that scales and that on-call engineers trust.",
    "hints": [
      "Separate data collection at scale from alert quality; both are broken.",
      "What should page a human, and what should be a ticket or a dashboard?",
      "One big Prometheus is a single point of failure and a memory bomb. How do you shard and get a global view?"
    ],
    "solution": [
      {
        "h": "Goals",
        "p": [
          "Collect metrics from everything with headroom to double, keep 13 months for capacity planning, give a global query view, and cut pages to a handful a week that are all actionable. Alerts must be owned by a team and link to a runbook."
        ]
      },
      {
        "h": "Metrics architecture",
        "p": [
          "Run one Prometheus (or Prometheus Agent) per cluster and per VM region, scraping locally for reliability. Each remote-writes to a horizontally scalable long-term store such as Grafana Mimir, Thanos, or a managed service. Grafana queries the global store. Use node_exporter on VMs, kube-state-metrics and cAdvisor in clusters, and service-level metrics from app libraries or OpenTelemetry."
        ],
        "list": [
          "Shard by cluster, not by metric type, so each cluster keeps working if the central store is down.",
          "Control cardinality: ban user IDs and request IDs in labels, use relabeling to drop unused series, and set per-tenant series limits.",
          "Run Prometheus in pairs for HA and deduplicate in the central store."
        ]
      },
      {
        "h": "Alerting philosophy",
        "p": [
          "Page only on symptoms that users feel and that need action now. Everything else becomes a ticket or a dashboard."
        ],
        "list": [
          "Define SLOs per user-facing service (availability and latency) and page on error budget burn rate, not on raw thresholds like CPU over 80 percent.",
          "Cause-based alerts (disk will fill in 4 hours, certificate expires in 14 days) become tickets unless the impact is imminent.",
          "Every alert has an owner label, severity, summary, and a runbook URL.",
          "Alertmanager groups, inhibits (a cluster-down alert suppresses its pod alerts), and routes by team to PagerDuty or Opsgenie."
        ]
      },
      {
        "h": "Cleaning up the 400 rules",
        "p": [
          "Export a month of alert history. For each rule, count pages and how often action was taken. Delete or downgrade rules with no actions, merge duplicates, and add for: durations to stop flapping. Review page counts weekly in the on-call handoff and track pages per week as a team metric. A good target is under 2 pages per on-call shift."
        ]
      },
      {
        "h": "Failure modes",
        "p": [
          "The monitoring system must keep working when the things it watches are broken."
        ],
        "list": [
          "Monitoring the monitor: a dead man's switch alert (always firing Watchdog) sent to an external service that pages if it stops arriving.",
          "Alertmanager in a cluster of 3 for HA; it deduplicates notifications.",
          "Central store outage: local Prometheus still evaluates critical alerts, so paging does not depend on the global layer."
        ]
      },
      {
        "h": "Follow-ups",
        "p": [
          "Be ready to discuss logs and traces (correlate with exemplars and trace IDs), synthetic checks from outside the network, and how to onboard a new service automatically (ServiceMonitor templates plus default SLO alerts generated from a short spec, for example with Sloth or Pyrra)."
        ]
      }
    ]
  },
  {
    "id": "pb-design-secrets-management",
    "type": "design",
    "diff": "M",
    "title": "Design secrets management across environments",
    "tags": [
      "security",
      "secrets",
      "kubernetes",
      "aws"
    ],
    "prompt": "An engineering org with 60 services, 3 environments and 2 cloud accounts per environment stores secrets in .env files in a private repo, Jenkins credentials, and some Kubernetes Secrets applied by hand. A contractor's laptop was stolen last month and nobody knows which secrets it could reach. Design a secrets management approach, including rotation and how apps get secrets at runtime.",
    "hints": [
      "Start with a single source of truth and identity-based access instead of shared static credentials.",
      "How does a pod or a CI job prove who it is without a stored password?",
      "Rotation only works if apps can pick up new values without a redeploy storm."
    ],
    "solution": [
      {
        "h": "Requirements",
        "p": [
          "One source of truth per environment, least-privilege access per service, full audit of reads, automated rotation, no secrets in Git or CI variables, and fast revocation. Developers need a safe way to read dev secrets but not prod."
        ]
      },
      {
        "h": "Core design",
        "p": [
          "Use a managed store such as AWS Secrets Manager (or HashiCorp Vault if you are multi-cloud) as the source of truth, one per environment account. Access is granted to workload identities, not to people with long-lived keys."
        ],
        "list": [
          "Kubernetes pods: IRSA or EKS Pod Identity gives each service account an IAM role that can read only its own secret paths, for example prod/orders-api/*.",
          "Delivery: External Secrets Operator syncs selected secrets into Kubernetes Secrets, or the Secrets Store CSI driver mounts them as files.",
          "CI: GitHub Actions uses OIDC to assume a role; no cloud keys stored in GitHub.",
          "Humans: SSO with short sessions; prod secret reads require break-glass approval and are alerted on."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: external-secrets.io/v1",
            "kind: ExternalSecret",
            "metadata:",
            "  name: orders-api-db",
            "  namespace: orders",
            "spec:",
            "  refreshInterval: 1h",
            "  secretStoreRef:",
            "    kind: ClusterSecretStore",
            "    name: aws-secrets-manager",
            "  target:",
            "    name: orders-api-db",
            "  data:",
            "    - secretKey: password",
            "      remoteRef:",
            "        key: prod/orders-api/db",
            "        property: password"
          ]
        }
      },
      {
        "h": "Rotation",
        "p": [
          "Prefer secrets that do not need rotation at all: IAM roles instead of access keys, and IAM database authentication where it fits. For the rest, use Secrets Manager rotation (built-in for RDS) on a schedule like 30 days. Apps must tolerate rotation: rotate with two valid credentials during overlap (alternating users), and have the app re-read the file or refresh on auth failure. Tools like Reloader can roll a Deployment when its Secret changes."
        ]
      },
      {
        "h": "Responding to the stolen laptop",
        "p": [
          "Treat every secret that laptop could reach as compromised. Inventory the .env repo and Jenkins credentials, rotate everything in order of blast radius (cloud keys and DB passwords first), revoke the contractor's sessions and tokens, and search CloudTrail and DB logs for use from unknown IPs. Then delete the .env repo after migrating, and scrub history with a tool like git filter-repo if it ever held secrets."
        ]
      },
      {
        "h": "Guardrails and trade-offs",
        "p": [
          "Tooling only helps if leaks are blocked early and the trade-offs are understood."
        ],
        "list": [
          "Secret scanning in CI and pre-commit (gitleaks, GitHub push protection) to stop new leaks.",
          "Encrypt Kubernetes Secrets at rest with KMS, and restrict get/list on Secrets via RBAC.",
          "Trade-off: syncing to Kubernetes Secrets is simple and app-agnostic but copies the secret into etcd; CSI mounts avoid that but couple pod startup to the store's availability.",
          "Vault adds dynamic secrets (short-lived DB users) but is a critical system you must run and unseal; managed stores are less flexible but cheaper to operate."
        ]
      }
    ]
  },
  {
    "id": "pb-design-internal-developer-platform",
    "type": "design",
    "diff": "M",
    "title": "Design an internal developer platform",
    "tags": [
      "platform",
      "kubernetes",
      "developer-experience",
      "gitops"
    ],
    "prompt": "Product teams (150 engineers) wait an average of 9 days to get a new service into production: they file tickets for a repo, a pipeline, a namespace, a database, DNS, and monitoring. The platform team of 6 is swamped. The CTO asks you to design an internal developer platform so a team can go from idea to a running service in prod in under a day, without everyone needing to learn Kubernetes in depth.",
    "hints": [
      "Think in golden paths: opinionated defaults that cover 80 percent of services.",
      "Self-service needs guardrails. How do you allow it without losing control of cost and security?",
      "Treat the platform as a product. How will you know it is working?"
    ],
    "solution": [
      {
        "h": "Clarify the problem",
        "p": [
          "The bottleneck is tickets and manual steps, not technology. Interview a few teams to find the most common service shapes: probably an HTTP API with Postgres, a worker consuming a queue, and a scheduled job. Design golden paths for those first."
        ]
      },
      {
        "h": "Platform layers",
        "p": [
          "Build the platform as thin layers that each remove one class of ticket."
        ],
        "list": [
          "Developer portal: Backstage with a service catalog (ownership, docs, links) and software templates that scaffold a new repo.",
          "Templates create a repo with app skeleton, Dockerfile, CI workflow calling shared reusable workflows, Helm or Kustomize config, and SLO and dashboard definitions.",
          "Infrastructure self-service: Crossplane or Terraform modules exposed as simple claims (for example a PostgresInstance with size small, medium or large) applied through GitOps.",
          "Runtime: shared Kubernetes clusters with namespaces per team, Argo CD for deploys, default network policies, autoscaling and observability wired in."
        ]
      },
      {
        "h": "Guardrails, not gates",
        "p": [
          "Use policy as code to enforce rules automatically instead of review tickets: Kyverno or Gatekeeper for resource limits, allowed registries, and no privileged pods; OPA or Sentinel checks on Terraform; budget alerts per team from cost allocation tags. Teams can do anything within the paved road without asking; going off-road is allowed but they own the extra support."
        ]
      },
      {
        "h": "Rollout plan",
        "p": [
          "Start with one golden path and two pilot teams. Measure their time to first deploy. Iterate, then open it up. Do not build a portal before the underlying automation works; a nice UI on top of tickets solves nothing. Provide docs, office hours, and a migration path for existing services."
        ]
      },
      {
        "h": "Measuring success",
        "p": [
          "Track time from new-service request to first prod deploy (target under 1 day), share of services on the golden path, DORA metrics, platform ticket volume, and developer satisfaction surveys each quarter. Trade-offs to discuss: abstraction hides Kubernetes but can make debugging harder, so keep an escape hatch and good docs on what sits underneath."
        ]
      }
    ]
  },
  {
    "id": "pb-design-zero-downtime-db-migration",
    "type": "design",
    "diff": "M",
    "title": "Design a zero-downtime database schema migration strategy",
    "tags": [
      "databases",
      "deployments",
      "postgres",
      "reliability"
    ],
    "prompt": "A Postgres-backed orders service (a 400 GB orders table, 3,000 writes per second at peak) needs to rename the column customer_ref to customer_id and change its type from text to bigint. The service runs 30 pods, deploys with rolling updates, and the business does not accept maintenance windows. Describe the strategy and how you would make this the standard way all teams ship schema changes.",
    "hints": [
      "During a rolling deploy, old and new code run at the same time against one schema.",
      "Break one risky change into several backward-compatible steps (expand and contract).",
      "Some DDL takes locks that block all writes. Which operations are dangerous on big tables?"
    ],
    "solution": [
      {
        "h": "The core rule",
        "p": [
          "Every schema change must work with both the currently deployed code and the next version, because a rolling update runs both at once and a rollback brings the old one back. That rules out renaming or retyping in place. Use the expand and contract pattern across several deploys."
        ]
      },
      {
        "h": "Step by step",
        "p": [
          "Each step ships on its own and can be rolled back without touching the others."
        ],
        "list": [
          "1. Expand: add a nullable customer_id bigint column. Adding a nullable column without a volatile default is a fast metadata change.",
          "2. Dual write: deploy code that writes both customer_ref and customer_id, still reads customer_ref.",
          "3. Backfill: copy old rows in small batches (for example 5,000 rows per transaction with a pause), off peak, watching replication lag.",
          "4. Verify: count rows where customer_id is null or does not match; fix stragglers.",
          "5. Switch reads: deploy code that reads customer_id. Keep dual writes so a rollback is safe.",
          "6. Constrain: add NOT NULL safely and build indexes CONCURRENTLY.",
          "7. Contract: after a bake period, stop writing customer_ref, then drop it in a later release."
        ],
        "code": {
          "lang": "sql",
          "src": [
            "ALTER TABLE orders ADD COLUMN customer_id bigint;",
            "",
            "-- Batched backfill (run repeatedly from a job until 0 rows updated)",
            "UPDATE orders SET customer_id = customer_ref::bigint",
            "WHERE id IN (",
            "  SELECT id FROM orders WHERE customer_id IS NULL LIMIT 5000",
            ");",
            "",
            "CREATE INDEX CONCURRENTLY idx_orders_customer_id ON orders (customer_id);",
            "",
            "-- NOT NULL without a long exclusive scan",
            "ALTER TABLE orders ADD CONSTRAINT orders_customer_id_nn",
            "  CHECK (customer_id IS NOT NULL) NOT VALID;",
            "ALTER TABLE orders VALIDATE CONSTRAINT orders_customer_id_nn;",
            "ALTER TABLE orders ALTER COLUMN customer_id SET NOT NULL;  -- PG12+ uses the valid check",
            "ALTER TABLE orders DROP CONSTRAINT orders_customer_id_nn;"
          ]
        }
      },
      {
        "h": "Locking hazards",
        "p": [
          "Even a fast ALTER needs a brief ACCESS EXCLUSIVE lock. If a long transaction holds a conflicting lock, the ALTER waits, and every query behind it queues too, which looks like a full outage. Always set lock_timeout (for example 3s) on migration sessions and retry. Avoid on large tables: changing a column type in place (full rewrite), adding a column with a volatile default, and CREATE INDEX without CONCURRENTLY."
        ]
      },
      {
        "h": "Making it the standard",
        "p": [
          "Run migrations as a separate pipeline step (or a Kubernetes Job before rollout), not on app startup, so 30 pods do not race. Use a migration tool (Flyway, Liquibase, Atlas, or the framework's tool) and add linting in CI that flags dangerous DDL (for example squawk for Postgres). Require that each migration PR states which expand or contract phase it is."
        ]
      },
      {
        "h": "Failure modes and follow-ups",
        "p": [
          "If the backfill overloads the primary, throttle it on replication lag. If the new code has a bug after switching reads, roll back the code; the schema still supports it. For very large or cross-database changes, mention logical replication or tools like pg_repack and gh-ost style online migrations for MySQL."
        ]
      }
    ]
  },
  {
    "id": "pb-design-k8s-multi-tenant",
    "type": "design",
    "diff": "H",
    "title": "Design a multi-tenant Kubernetes cluster",
    "tags": [
      "kubernetes",
      "security",
      "multi-tenancy",
      "platform"
    ],
    "prompt": "You need to host 40 internal teams on shared EKS clusters instead of one cluster per team, to cut cost by about half. Teams must not see or affect each other's workloads, one team's runaway job must not starve others, costs must be attributable per team, and a few teams run untrusted third-party code from customers. Design the tenancy model.",
    "hints": [
      "Consider isolation at several layers: API access, network, compute, and resources.",
      "Soft multi-tenancy (trusted internal teams) and hard multi-tenancy (untrusted code) need different answers.",
      "Think about what is cluster-scoped and therefore shared by everyone."
    ],
    "solution": [
      {
        "h": "Tenancy model",
        "p": [
          "Use namespaces as the tenancy unit for trusted internal teams (soft multi-tenancy), with one or more namespaces per team. For the teams running untrusted customer code, use stronger isolation: dedicated node pools with sandboxed runtimes (gVisor or Kata), or a separate cluster. Kubernetes namespaces alone are not a hard security boundary because the kernel is shared."
        ]
      },
      {
        "h": "Isolation layers",
        "p": [
          "No single control is enough; stack them so one gap does not expose a neighbour."
        ],
        "list": [
          "API: RBAC RoleBindings per namespace mapped to SSO groups; no cluster-admin for tenants; tenants cannot create cluster-scoped resources.",
          "Network: default-deny NetworkPolicy in every namespace, with explicit allows; a CNI that enforces policy (Cilium, Calico, or VPC CNI network policy).",
          "Workload security: Pod Security Admission at restricted level; policy engine (Kyverno or Gatekeeper) to require resource requests, block hostPath and privileged pods, and allow only approved registries.",
          "Cloud access: per-service IAM roles via IRSA or Pod Identity, never node instance roles; block pod access to instance metadata (IMDSv2 with hop limit 1)."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: networking.k8s.io/v1",
            "kind: NetworkPolicy",
            "metadata:",
            "  name: default-deny",
            "  namespace: team-payments",
            "spec:",
            "  podSelector: {}",
            "  policyTypes: [Ingress, Egress]",
            "---",
            "apiVersion: v1",
            "kind: ResourceQuota",
            "metadata:",
            "  name: team-payments",
            "  namespace: team-payments",
            "spec:",
            "  hard:",
            "    requests.cpu: \"80\"",
            "    requests.memory: 160Gi",
            "    limits.memory: 200Gi",
            "    pods: \"400\""
          ]
        }
      },
      {
        "h": "Fair sharing of resources",
        "p": [
          "ResourceQuota caps each namespace, LimitRange sets defaults so pods without requests still get sane values, and PriorityClasses make sure platform components and production workloads win over batch jobs under pressure. Use separate node pools with taints for noisy or special workloads (GPU, batch). Cluster autoscaling or Karpenter adds capacity, but quotas keep one team from consuming the budget."
        ]
      },
      {
        "h": "Onboarding and cost",
        "p": [
          "Automate tenant creation: a Git PR adds a team entry, and a controller or Argo CD ApplicationSet creates the namespaces, quotas, RBAC, network policies, and an Argo CD project scoped to those namespaces. For cost, label namespaces with team and cost center and use Kubecost or OpenCost to split node cost by requests."
        ]
      },
      {
        "h": "Shared risks and follow-ups",
        "p": [
          "Shared clusters concentrate some risks, and interviewers like to probe them."
        ],
        "list": [
          "Cluster-scoped objects (CRDs, admission webhooks, ingress classes) are shared; the platform team owns them, and a broken webhook can block every tenant.",
          "Upgrades affect everyone at once; use multiple clusters (for example per environment) and upgrade canary clusters first.",
          "Noisy neighbours on the API server: API Priority and Fairness limits a tenant's controllers from flooding it.",
          "When to split a tenant out: compliance scope (PCI), very large footprint, or a need for cluster-level customisation."
        ]
      }
    ]
  },
  {
    "id": "pb-design-dr-plan-rpo-rto",
    "type": "design",
    "diff": "M",
    "title": "Design a disaster recovery plan with RPO and RTO targets",
    "tags": [
      "disaster-recovery",
      "backups",
      "aws",
      "reliability"
    ],
    "prompt": "A SaaS company runs everything in one AWS account in one region: EKS, RDS MySQL (800 GB), S3 (40 TB of customer files), and Redis. An auditor asks for a documented disaster recovery plan. The business says customer data loss above 15 minutes and downtime above 4 hours would be unacceptable. Ransomware and an accidental account-wide deletion are explicit scenarios. Design the plan.",
    "hints": [
      "List disaster scenarios first; each needs a different recovery path.",
      "Backups in the same account as production do not protect against account compromise.",
      "Name the strategy tier that fits RPO 15 min and RTO 4 h, and justify the cost."
    ],
    "solution": [
      {
        "h": "Targets and scenarios",
        "p": [
          "RPO 15 minutes and RTO 4 hours fit a backup-and-restore or pilot-light strategy; they do not need active-active. Scenarios to cover:"
        ],
        "list": [
          "Bad deploy or data corruption (most common): need point-in-time restore.",
          "Accidental deletion of resources or a whole environment.",
          "Ransomware or credential compromise that tries to delete backups.",
          "Full region outage."
        ]
      },
      {
        "h": "Data protection",
        "p": [
          "Protect each data store according to how it replicates and how it can be restored."
        ],
        "list": [
          "RDS: automated backups with point-in-time recovery (restore to any second within retention, typically within 5 minutes of now), retention 35 days, plus a cross-region read replica or automated backup replication to the DR region.",
          "S3: versioning, Cross-Region Replication to a bucket in a separate backup account, and S3 Object Lock so objects cannot be deleted during the retention period.",
          "AWS Backup: central plans, copy jobs to a dedicated backup account and region, with a vault lock in compliance mode.",
          "Redis: treat as rebuildable cache; if it holds sessions, accept logout as part of the DR impact.",
          "Config and infrastructure: everything in Git and Terraform so the platform can be rebuilt; cluster state comes from GitOps, not from etcd backups."
        ]
      },
      {
        "h": "Account isolation against ransomware",
        "p": [
          "Put backups in a separate AWS account in the Organization with its own access controls; production roles can write copies but cannot delete them. Use an SCP to deny deleting backup vaults and turning off Object Lock. Use break-glass credentials stored offline for the backup account. This is the single most important control for the deletion and ransomware scenarios."
        ]
      },
      {
        "h": "Recovery runbooks",
        "p": [
          "Write a runbook per scenario with owners, commands and expected durations, then time them in drills. A regional recovery might be: apply Terraform to the DR region (about 30 minutes for VPC, EKS, RDS from snapshot), restore RDS from the replicated backup (800 GB, about 1 to 2 hours), point the app at replicated S3, sync apps via Argo CD, switch DNS. That fits a 4-hour RTO only if it has been practiced."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# Example: point-in-time restore for a corruption event at 14:02 UTC",
            "aws rds restore-db-instance-to-point-in-time \\",
            "  --source-db-instance-identifier prod-mysql \\",
            "  --target-db-instance-identifier prod-mysql-restore-1400 \\",
            "  --restore-time 2026-12-15T14:00:00Z \\",
            "  --db-subnet-group-name prod-db-subnets"
          ]
        }
      },
      {
        "h": "Testing and governance",
        "p": [
          "Run a restore test every month (automatically restore last night's snapshot and run checksums), a full DR drill twice a year, and record actual RPO and RTO for the auditor. Review the plan when architecture changes. Report the cost of each tier so the business consciously accepts the trade-off between spend and recovery time."
        ]
      }
    ]
  },
  {
    "id": "pb-design-artifact-registry-supply-chain",
    "type": "design",
    "diff": "M",
    "title": "Design an artifact and container registry with supply-chain security",
    "tags": [
      "security",
      "supply-chain",
      "containers",
      "ci-cd"
    ],
    "prompt": "After a widely reported npm package compromise, your CISO asks how you would know if a malicious dependency or tampered image reached production. You have 300 repos building container images, npm and Maven packages, pulling from Docker Hub and public registries directly. Builds run on GitHub Actions and deploy to EKS. Design an artifact and registry setup with supply-chain controls.",
    "hints": [
      "Control what comes in (dependencies), how artifacts are built, and what is allowed to run.",
      "Signing proves who built an image; provenance proves how. Admission control enforces both.",
      "An SBOM is only useful if you can query it when the next CVE drops."
    ],
    "solution": [
      {
        "h": "Goals",
        "p": [
          "Every artifact running in prod must come from our CI, from a reviewed commit, built from known dependencies, and be traceable back to source. External dependencies must be cached and checked before use, and we must answer 'where are we running library X version Y' in minutes."
        ]
      },
      {
        "h": "Registries and proxying",
        "p": [
          "Run a central artifact manager (for example JFrog Artifactory, Sonatype Nexus, or AWS CodeArtifact for packages plus ECR for images). All builds pull through it: remote repositories proxy npmjs, Maven Central and Docker Hub. This gives availability (no rate limits or outages from upstream), an audit of what was downloaded, and a place to block known-bad versions. Block direct internet egress from CI to public registries so the proxy cannot be bypassed."
        ],
        "list": [
          "Use lockfiles and npm ci so builds are reproducible; consider a quarantine delay for brand-new package versions.",
          "Make ECR repos immutable (tag immutability) so a tag cannot be overwritten.",
          "Mirror and pin base images by digest; rebuild on base image updates with Renovate or Dependabot PRs."
        ]
      },
      {
        "h": "Build integrity",
        "p": [
          "Builds run only on ephemeral runners with OIDC credentials scoped per repo. Generate an SBOM (Syft) and SLSA provenance during the build, and sign the image and attestations with cosign keyless signing (Sigstore), which ties the signature to the workflow identity."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "syft \"$IMAGE@$DIGEST\" -o spdx-json > sbom.spdx.json",
            "cosign sign --yes \"$IMAGE@$DIGEST\"",
            "cosign attest --yes --type spdxjson --predicate sbom.spdx.json \"$IMAGE@$DIGEST\"",
            "",
            "# Verify (what admission control does)",
            "cosign verify \"$IMAGE@$DIGEST\" \\",
            "  --certificate-identity-regexp '^https://github.com/acme/.+/.github/workflows/release.yml@refs/heads/main$' \\",
            "  --certificate-oidc-issuer https://token.actions.githubusercontent.com"
          ]
        }
      },
      {
        "h": "Enforcement at deploy time",
        "p": [
          "An admission policy in EKS (Kyverno verifyImages or Sigstore policy-controller) rejects pods whose images are not from our registry, not referenced by digest, or not signed by our release workflows. Start in audit mode, fix violations, then enforce. Scan images continuously (ECR enhanced scanning or Trivy) and fail builds on critical CVEs that have a fix."
        ]
      },
      {
        "h": "Responding to the next compromise",
        "p": [
          "Store SBOMs in a queryable system (for example Dependency-Track or GUAC). When a package version is reported malicious: block it in the proxy, query SBOMs for affected images, map images to running workloads via the cluster inventory, rebuild with a fixed version, and rotate any secrets the build could reach. Follow-ups: two-person review on release workflows, branch protection, and pinning GitHub Actions to commit SHAs."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-node-dockerfile",
    "type": "implement",
    "diff": "E",
    "title": "Write a production Dockerfile for a Node.js API",
    "tags": [
      "docker",
      "containers",
      "nodejs",
      "security"
    ],
    "prompt": "You are given a TypeScript Express API. npm run build compiles to dist/, the server listens on port 3000, and it needs only production dependencies at runtime. The current Dockerfile is a single stage FROM node:latest that copies everything, runs as root, and produces a 1.4 GB image that rebuilds dependencies on every code change. Write a production Dockerfile and .dockerignore that are small, cache-friendly, and secure.",
    "hints": [
      "Use multi-stage builds: one stage with dev dependencies to compile, a clean runtime stage.",
      "Copy package files before source so the dependency layer is cached.",
      "Pin the base image, run as a non-root user, and use exec-form CMD so signals reach Node."
    ],
    "solution": [
      {
        "h": "Reference Dockerfile",
        "p": [
          "Three stages: install production deps, build with dev deps, and a slim runtime that copies only what it needs. BuildKit cache mounts keep the npm cache between builds without putting it in the image."
        ],
        "code": {
          "lang": "dockerfile",
          "src": [
            "# syntax=docker/dockerfile:1",
            "",
            "ARG NODE_VERSION=24",
            "FROM node:${NODE_VERSION}-slim AS base",
            "WORKDIR /app",
            "ENV NODE_ENV=production",
            "",
            "# Production dependencies only",
            "FROM base AS deps",
            "COPY package.json package-lock.json ./",
            "RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev",
            "",
            "# Full install and compile",
            "FROM base AS build",
            "COPY package.json package-lock.json ./",
            "RUN --mount=type=cache,target=/root/.npm npm ci --include=dev",
            "COPY tsconfig.json ./",
            "COPY src ./src",
            "RUN npm run build",
            "",
            "# Runtime image",
            "FROM base AS runtime",
            "COPY --from=deps --chown=node:node /app/node_modules ./node_modules",
            "COPY --from=build --chown=node:node /app/dist ./dist",
            "COPY --chown=node:node package.json ./",
            "USER node",
            "EXPOSE 3000",
            "CMD [\"node\", \"dist/server.js\"]"
          ]
        }
      },
      {
        "h": "Reference .dockerignore",
        "p": [
          "Keeps the build context small and prevents secrets and local junk from entering layers or busting the cache."
        ],
        "code": {
          "lang": "text",
          "src": [
            "node_modules",
            "dist",
            ".git",
            ".github",
            ".env",
            ".env.*",
            "*.log",
            "coverage",
            "Dockerfile",
            "docker-compose*.yml"
          ]
        }
      },
      {
        "h": "Why each choice",
        "p": [
          "These are the points an interviewer will probe."
        ],
        "list": [
          "Multi-stage: the compiler, dev dependencies and source never reach the runtime image, which drops size from 1.4 GB to roughly 250 MB.",
          "Layer order: copying only package.json and package-lock.json first means the npm ci layer is reused until dependencies change.",
          "npm ci uses the lockfile exactly, so builds are reproducible.",
          "USER node: the official image ships a non-root user; running as root inside a container is an unnecessary risk.",
          "Exec-form CMD: node runs as PID 1 and receives SIGTERM directly. The app must handle SIGTERM and close the server so Kubernetes rollouts are graceful.",
          "Pin the base: use a specific version tag, and in CI pin by digest with automated update PRs."
        ]
      },
      {
        "h": "Build, check and run",
        "p": [
          "Verify the image size, the user, and that the container starts and stops cleanly."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "docker build -t orders-api:dev .",
            "docker image ls orders-api:dev",
            "docker run --rm orders-api:dev id          # uid=1000(node)",
            "docker run -d --name api -p 3000:3000 orders-api:dev",
            "curl -fsS localhost:3000/healthz",
            "time docker stop api                        # should stop in well under 10s",
            "docker scout cves orders-api:dev            # or: trivy image orders-api:dev"
          ]
        }
      },
      {
        "h": "Possible extensions",
        "p": [
          "For an even smaller attack surface use a distroless Node runtime image as the final stage (no shell, no package manager), at the cost of harder debugging; use kubectl debug with an ephemeral container when you need tools. Add a HEALTHCHECK only for plain Docker hosts, since Kubernetes uses its own probes. Build multi-arch images with docker buildx build --platform linux/amd64,linux/arm64 if you run Graviton nodes."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-gha-oidc-pipeline",
    "type": "implement",
    "diff": "M",
    "title": "GitHub Actions: build, test, push and deploy with OIDC",
    "tags": [
      "github-actions",
      "ci-cd",
      "aws",
      "security"
    ],
    "prompt": "Write a GitHub Actions workflow for the orders-api repo. On every pull request it must run tests. On push to main it must test, build a Docker image, push it to Amazon ECR tagged with the commit SHA, and deploy it to an EKS cluster in a production environment that requires approval. No long-lived AWS keys may be stored in GitHub. Also write the IAM trust policy for the role the workflow assumes.",
    "hints": [
      "Use id-token: write and aws-actions/configure-aws-credentials to assume a role via OIDC.",
      "Restrict the role's trust policy with the sub claim so only this repo and branch or environment can assume it.",
      "Set default permissions to read-only and grant more per job."
    ],
    "solution": [
      {
        "h": "Reference workflow",
        "p": [
          "Three jobs: test runs everywhere, build-push and deploy run only on main. Each job asks only for the permissions it needs. Deploy uses a GitHub environment so required reviewers must approve before the job gets credentials."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "name: orders-api",
            "on:",
            "  pull_request:",
            "  push:",
            "    branches: [main]",
            "",
            "permissions:",
            "  contents: read",
            "",
            "concurrency:",
            "  group: ${{ github.workflow }}-${{ github.ref }}",
            "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
            "",
            "env:",
            "  AWS_REGION: us-east-1",
            "  ECR_REGISTRY: 123456789012.dkr.ecr.us-east-1.amazonaws.com",
            "  ECR_REPOSITORY: orders-api",
            "",
            "jobs:",
            "  test:",
            "    runs-on: ubuntu-latest",
            "    steps:",
            "      - uses: actions/checkout@v4",
            "      - uses: actions/setup-node@v4",
            "        with:",
            "          node-version: 24",
            "          cache: npm",
            "      - run: npm ci",
            "      - run: npm run lint",
            "      - run: npm test",
            "",
            "  build-push:",
            "    if: github.event_name == 'push' && github.ref == 'refs/heads/main'",
            "    needs: test",
            "    runs-on: ubuntu-latest",
            "    permissions:",
            "      contents: read",
            "      id-token: write",
            "    steps:",
            "      - uses: actions/checkout@v4",
            "      - uses: aws-actions/configure-aws-credentials@v4",
            "        with:",
            "          role-to-assume: arn:aws:iam::123456789012:role/gha-orders-api-build",
            "          aws-region: ${{ env.AWS_REGION }}",
            "      - uses: aws-actions/amazon-ecr-login@v2",
            "      - uses: docker/setup-buildx-action@v3",
            "      - uses: docker/build-push-action@v6",
            "        with:",
            "          context: .",
            "          push: true",
            "          tags: ${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY }}:${{ github.sha }}",
            "          cache-from: type=gha",
            "          cache-to: type=gha,mode=max",
            "          provenance: true",
            "",
            "  deploy:",
            "    needs: build-push",
            "    runs-on: ubuntu-latest",
            "    environment: production",
            "    permissions:",
            "      contents: read",
            "      id-token: write",
            "    steps:",
            "      - uses: aws-actions/configure-aws-credentials@v4",
            "        with:",
            "          role-to-assume: arn:aws:iam::123456789012:role/gha-orders-api-deploy",
            "          aws-region: ${{ env.AWS_REGION }}",
            "      - name: Configure kubectl",
            "        run: aws eks update-kubeconfig --name prod --region \"$AWS_REGION\"",
            "      - name: Roll out new image",
            "        env:",
            "          IMAGE: ${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY }}:${{ github.sha }}",
            "        run: |",
            "          kubectl -n orders set image deployment/orders-api api=\"$IMAGE\"",
            "          if ! kubectl -n orders rollout status deployment/orders-api --timeout=5m; then",
            "            kubectl -n orders rollout undo deployment/orders-api",
            "            exit 1",
            "          fi"
          ]
        }
      },
      {
        "h": "IAM trust policies",
        "p": [
          "First create the GitHub OIDC identity provider in the account (URL https://token.actions.githubusercontent.com, audience sts.amazonaws.com). The build role trusts only pushes to main of this repo. The deploy role trusts only jobs running in the production environment, because when a job uses an environment the sub claim becomes repo:OWNER/REPO:environment:NAME."
        ],
        "code": {
          "lang": "json",
          "src": [
            "{",
            "  \"Version\": \"2012-10-17\",",
            "  \"Statement\": [",
            "    {",
            "      \"Effect\": \"Allow\",",
            "      \"Principal\": {",
            "        \"Federated\": \"arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com\"",
            "      },",
            "      \"Action\": \"sts:AssumeRoleWithWebIdentity\",",
            "      \"Condition\": {",
            "        \"StringEquals\": {",
            "          \"token.actions.githubusercontent.com:aud\": \"sts.amazonaws.com\",",
            "          \"token.actions.githubusercontent.com:sub\": \"repo:acme/orders-api:environment:production\"",
            "        }",
            "      }",
            "    }",
            "  ]",
            "}"
          ]
        }
      },
      {
        "h": "Permissions of the roles",
        "p": [
          "The build role gets ECR push actions on this one repository (ecr:BatchCheckLayerAvailability, ecr:InitiateLayerUpload, ecr:UploadLayerPart, ecr:CompleteLayerUpload, ecr:PutImage, ecr:BatchGetImage) plus ecr:GetAuthorizationToken, which must be on resource *. The deploy role gets eks:DescribeCluster on the prod cluster, and is mapped to a Kubernetes identity through an EKS access entry with an access policy scoped to the orders namespace, so it cannot touch other teams' workloads."
        ]
      },
      {
        "h": "Design notes",
        "p": [
          "Each line of the workflow exists for a reason an interviewer may ask about."
        ],
        "list": [
          "Top-level permissions: contents: read makes every job least privilege by default; id-token: write is added only where OIDC is used.",
          "PR runs from forks never get id-token and never reach build-push, so untrusted code cannot get AWS credentials.",
          "The image tag is the commit SHA, which is immutable and traceable. Enable tag immutability on the ECR repo.",
          "Concurrency cancels outdated PR runs but lets main deploys queue in order instead of cancelling a deploy halfway.",
          "In a GitOps setup the deploy job would instead commit the new tag to the config repo and let Argo CD sync it.",
          "For stricter supply-chain control, pin third-party actions to full commit SHAs."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-terraform-vpc-module",
    "type": "implement",
    "diff": "M",
    "title": "Write a reusable Terraform module for an AWS VPC",
    "tags": [
      "terraform",
      "aws",
      "networking",
      "iac"
    ],
    "prompt": "Write a Terraform module that creates a VPC for EKS workloads. Inputs: a name, a CIDR block (default 10.0.0.0/16), a list of 2 to 4 availability zones, a flag for a single shared NAT gateway (cheap, for dev) versus one per AZ (resilient, for prod), and tags. It must create public and private subnets in each AZ with correct routing, an S3 gateway endpoint, the subnet tags the AWS Load Balancer Controller looks for, and useful outputs. Show how a root module calls it.",
    "hints": [
      "cidrsubnet() lets you carve subnets from the VPC CIDR without hardcoding.",
      "Use count over the AZ list, and compute the number of NAT gateways from the flag.",
      "Private route tables should be per AZ so each can point at its own NAT gateway."
    ],
    "solution": [
      {
        "h": "versions.tf and variables.tf",
        "p": [
          "Declare required providers and validate inputs early so callers get clear errors."
        ],
        "code": {
          "lang": "hcl",
          "src": [
            "terraform {",
            "  required_version = \">= 1.6\"",
            "  required_providers {",
            "    aws = {",
            "      source  = \"hashicorp/aws\"",
            "      version = \"~> 6.0\"",
            "    }",
            "  }",
            "}",
            "",
            "variable \"name\" {",
            "  type        = string",
            "  description = \"Name prefix for all resources\"",
            "}",
            "",
            "variable \"cidr\" {",
            "  type    = string",
            "  default = \"10.0.0.0/16\"",
            "  validation {",
            "    condition     = can(cidrhost(var.cidr, 0)) && tonumber(split(\"/\", var.cidr)[1]) <= 20",
            "    error_message = \"cidr must be a valid IPv4 CIDR of /20 or larger.\"",
            "  }",
            "}",
            "",
            "variable \"azs\" {",
            "  type = list(string)",
            "  validation {",
            "    condition     = length(var.azs) >= 2 && length(var.azs) <= 4",
            "    error_message = \"Provide between 2 and 4 availability zones.\"",
            "  }",
            "}",
            "",
            "variable \"single_nat_gateway\" {",
            "  type    = bool",
            "  default = false",
            "}",
            "",
            "variable \"tags\" {",
            "  type    = map(string)",
            "  default = {}",
            "}"
          ]
        }
      },
      {
        "h": "main.tf",
        "p": [
          "Public subnets take the first blocks of the CIDR, private subnets start at index 8, so the layout stays stable if you add an AZ later. With a /16 and 4 new bits, each subnet is a /20 (4,096 addresses), which leaves room for EKS pod IPs."
        ],
        "code": {
          "lang": "hcl",
          "src": [
            "data \"aws_region\" \"current\" {}",
            "",
            "locals {",
            "  az_count  = length(var.azs)",
            "  nat_count = var.single_nat_gateway ? 1 : local.az_count",
            "}",
            "",
            "resource \"aws_vpc\" \"this\" {",
            "  cidr_block           = var.cidr",
            "  enable_dns_support   = true",
            "  enable_dns_hostnames = true",
            "  tags                 = merge(var.tags, { Name = var.name })",
            "}",
            "",
            "resource \"aws_internet_gateway\" \"this\" {",
            "  vpc_id = aws_vpc.this.id",
            "  tags   = merge(var.tags, { Name = \"${var.name}-igw\" })",
            "}",
            "",
            "resource \"aws_subnet\" \"public\" {",
            "  count             = local.az_count",
            "  vpc_id            = aws_vpc.this.id",
            "  availability_zone = var.azs[count.index]",
            "  cidr_block        = cidrsubnet(var.cidr, 4, count.index)",
            "  tags = merge(var.tags, {",
            "    Name                     = \"${var.name}-public-${var.azs[count.index]}\"",
            "    \"kubernetes.io/role/elb\" = \"1\"",
            "  })",
            "}",
            "",
            "resource \"aws_subnet\" \"private\" {",
            "  count             = local.az_count",
            "  vpc_id            = aws_vpc.this.id",
            "  availability_zone = var.azs[count.index]",
            "  cidr_block        = cidrsubnet(var.cidr, 4, count.index + 8)",
            "  tags = merge(var.tags, {",
            "    Name                              = \"${var.name}-private-${var.azs[count.index]}\"",
            "    \"kubernetes.io/role/internal-elb\" = \"1\"",
            "  })",
            "}",
            "",
            "resource \"aws_eip\" \"nat\" {",
            "  count  = local.nat_count",
            "  domain = \"vpc\"",
            "  tags   = merge(var.tags, { Name = \"${var.name}-nat-${count.index}\" })",
            "}",
            "",
            "resource \"aws_nat_gateway\" \"this\" {",
            "  count         = local.nat_count",
            "  allocation_id = aws_eip.nat[count.index].id",
            "  subnet_id     = aws_subnet.public[count.index].id",
            "  tags          = merge(var.tags, { Name = \"${var.name}-nat-${count.index}\" })",
            "  depends_on    = [aws_internet_gateway.this]",
            "}",
            "",
            "resource \"aws_route_table\" \"public\" {",
            "  vpc_id = aws_vpc.this.id",
            "  tags   = merge(var.tags, { Name = \"${var.name}-public\" })",
            "}",
            "",
            "resource \"aws_route\" \"public_internet\" {",
            "  route_table_id         = aws_route_table.public.id",
            "  destination_cidr_block = \"0.0.0.0/0\"",
            "  gateway_id             = aws_internet_gateway.this.id",
            "}",
            "",
            "resource \"aws_route_table_association\" \"public\" {",
            "  count          = local.az_count",
            "  subnet_id      = aws_subnet.public[count.index].id",
            "  route_table_id = aws_route_table.public.id",
            "}",
            "",
            "resource \"aws_route_table\" \"private\" {",
            "  count  = local.az_count",
            "  vpc_id = aws_vpc.this.id",
            "  tags   = merge(var.tags, { Name = \"${var.name}-private-${var.azs[count.index]}\" })",
            "}",
            "",
            "resource \"aws_route\" \"private_nat\" {",
            "  count                  = local.az_count",
            "  route_table_id         = aws_route_table.private[count.index].id",
            "  destination_cidr_block = \"0.0.0.0/0\"",
            "  nat_gateway_id         = aws_nat_gateway.this[var.single_nat_gateway ? 0 : count.index].id",
            "}",
            "",
            "resource \"aws_route_table_association\" \"private\" {",
            "  count          = local.az_count",
            "  subnet_id      = aws_subnet.private[count.index].id",
            "  route_table_id = aws_route_table.private[count.index].id",
            "}",
            "",
            "resource \"aws_vpc_endpoint\" \"s3\" {",
            "  vpc_id            = aws_vpc.this.id",
            "  service_name      = \"com.amazonaws.${data.aws_region.current.region}.s3\"",
            "  vpc_endpoint_type = \"Gateway\"",
            "  route_table_ids   = aws_route_table.private[*].id",
            "  tags              = merge(var.tags, { Name = \"${var.name}-s3\" })",
            "}"
          ]
        }
      },
      {
        "h": "outputs.tf and usage",
        "p": [
          "Expose IDs as lists in AZ order so callers can pass them straight to EKS or RDS modules."
        ],
        "code": {
          "lang": "hcl",
          "src": [
            "# outputs.tf",
            "output \"vpc_id\"             { value = aws_vpc.this.id }",
            "output \"public_subnet_ids\"  { value = aws_subnet.public[*].id }",
            "output \"private_subnet_ids\" { value = aws_subnet.private[*].id }",
            "output \"nat_public_ips\"     { value = aws_eip.nat[*].public_ip }",
            "",
            "# Root module: envs/dev/main.tf",
            "module \"vpc\" {",
            "  source             = \"../../modules/vpc\"",
            "  name               = \"dev\"",
            "  cidr               = \"10.20.0.0/16\"",
            "  azs                = [\"us-east-1a\", \"us-east-1b\", \"us-east-1c\"]",
            "  single_nat_gateway = true",
            "  tags               = { env = \"dev\", owner = \"platform\" }",
            "}"
          ]
        }
      },
      {
        "h": "Explanation and trade-offs",
        "p": [
          "Run terraform fmt, terraform validate and terraform plan; a 3-AZ dev plan creates about 25 resources. Points to discuss:"
        ],
        "list": [
          "One NAT per AZ costs more (each NAT gateway has an hourly charge plus data processing) but an AZ failure then does not cut off private subnets in other AZs. A single NAT is fine for dev.",
          "The S3 gateway endpoint is free and keeps S3 traffic (image layers, backups) off the NAT, which can save real money.",
          "count with a list is simple, but removing a middle AZ shifts indexes and recreates subnets. for_each keyed by AZ name avoids that; mention it as an improvement.",
          "map_public_ip_on_launch is left false on public subnets; only load balancers and NAT gateways live there.",
          "data.aws_region.current.region is the provider v6 attribute; on v5 use .name."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-k8s-manifests",
    "type": "implement",
    "diff": "E",
    "title": "Write Deployment, Service, HPA and PDB manifests for a web API",
    "tags": [
      "kubernetes",
      "manifests",
      "autoscaling",
      "reliability"
    ],
    "prompt": "Write Kubernetes manifests for a stateless HTTP API called catalog. It listens on port 8080 and exposes /healthz (liveness) and /ready (readiness). It needs about 250m CPU and 256 Mi memory at steady state and should never use more than 512 Mi. Run at least 3 replicas spread across zones, scale up to 15 when average CPU passes 70 percent, keep at least 2 pods up during node drains, and roll out with zero downtime.",
    "hints": [
      "Requests drive scheduling and HPA percentages; limits cap usage.",
      "Use maxUnavailable 0 for zero-downtime rollouts, and readiness probes so traffic only hits ready pods.",
      "A PDB protects against voluntary disruptions like drains, not against crashes."
    ],
    "solution": [
      {
        "h": "Deployment",
        "p": [
          "The Deployment carries most of the reliability settings: probes, resources, a hardened security context, spread across zones, and a graceful shutdown window."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: apps/v1",
            "kind: Deployment",
            "metadata:",
            "  name: catalog",
            "  namespace: shop",
            "  labels:",
            "    app.kubernetes.io/name: catalog",
            "spec:",
            "  replicas: 3",
            "  revisionHistoryLimit: 5",
            "  selector:",
            "    matchLabels:",
            "      app.kubernetes.io/name: catalog",
            "  strategy:",
            "    type: RollingUpdate",
            "    rollingUpdate:",
            "      maxSurge: 1",
            "      maxUnavailable: 0",
            "  template:",
            "    metadata:",
            "      labels:",
            "        app.kubernetes.io/name: catalog",
            "    spec:",
            "      terminationGracePeriodSeconds: 30",
            "      securityContext:",
            "        runAsNonRoot: true",
            "        seccompProfile:",
            "          type: RuntimeDefault",
            "      topologySpreadConstraints:",
            "        - maxSkew: 1",
            "          topologyKey: topology.kubernetes.io/zone",
            "          whenUnsatisfiable: ScheduleAnyway",
            "          labelSelector:",
            "            matchLabels:",
            "              app.kubernetes.io/name: catalog",
            "      containers:",
            "        - name: catalog",
            "          image: 123456789012.dkr.ecr.us-east-1.amazonaws.com/catalog:3f9c2e1",
            "          ports:",
            "            - name: http",
            "              containerPort: 8080",
            "          resources:",
            "            requests:",
            "              cpu: 250m",
            "              memory: 256Mi",
            "            limits:",
            "              memory: 512Mi",
            "          readinessProbe:",
            "            httpGet:",
            "              path: /ready",
            "              port: http",
            "            periodSeconds: 5",
            "            failureThreshold: 3",
            "          livenessProbe:",
            "            httpGet:",
            "              path: /healthz",
            "              port: http",
            "            initialDelaySeconds: 10",
            "            periodSeconds: 10",
            "            failureThreshold: 3",
            "          lifecycle:",
            "            preStop:",
            "              sleep:",
            "                seconds: 5",
            "          securityContext:",
            "            allowPrivilegeEscalation: false",
            "            readOnlyRootFilesystem: true",
            "            capabilities:",
            "              drop: [\"ALL\"]"
          ]
        }
      },
      {
        "h": "Service, HPA and PDB",
        "p": [
          "The Service selects pods by the same label. The HPA uses the autoscaling/v2 API and targets 70 percent of the CPU request. The PDB keeps 2 pods available during drains and upgrades."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: v1",
            "kind: Service",
            "metadata:",
            "  name: catalog",
            "  namespace: shop",
            "spec:",
            "  selector:",
            "    app.kubernetes.io/name: catalog",
            "  ports:",
            "    - name: http",
            "      port: 80",
            "      targetPort: http",
            "---",
            "apiVersion: autoscaling/v2",
            "kind: HorizontalPodAutoscaler",
            "metadata:",
            "  name: catalog",
            "  namespace: shop",
            "spec:",
            "  scaleTargetRef:",
            "    apiVersion: apps/v1",
            "    kind: Deployment",
            "    name: catalog",
            "  minReplicas: 3",
            "  maxReplicas: 15",
            "  metrics:",
            "    - type: Resource",
            "      resource:",
            "        name: cpu",
            "        target:",
            "          type: Utilization",
            "          averageUtilization: 70",
            "  behavior:",
            "    scaleDown:",
            "      stabilizationWindowSeconds: 300",
            "---",
            "apiVersion: policy/v1",
            "kind: PodDisruptionBudget",
            "metadata:",
            "  name: catalog",
            "  namespace: shop",
            "spec:",
            "  minAvailable: 2",
            "  selector:",
            "    matchLabels:",
            "      app.kubernetes.io/name: catalog"
          ]
        }
      },
      {
        "h": "Apply and verify",
        "p": [
          "Validate against the API server before applying, then watch the rollout and test the PDB with a drain."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "kubectl apply --dry-run=server -f catalog.yaml",
            "kubectl apply -f catalog.yaml",
            "kubectl -n shop rollout status deployment/catalog",
            "kubectl -n shop get hpa catalog          # TARGETS shows cpu: X%/70%",
            "kubectl -n shop get pdb catalog          # ALLOWED DISRUPTIONS should be 1",
            "kubectl get pods -n shop -o wide -l app.kubernetes.io/name=catalog"
          ]
        }
      },
      {
        "h": "Why these choices",
        "p": [
          "Interviewers usually ask about a few specific settings."
        ],
        "list": [
          "No CPU limit: avoids CFS throttling on bursts; the CPU request still guarantees a share and drives HPA. Memory limit is kept because memory is not compressible.",
          "maxUnavailable 0 with maxSurge 1: a new pod must be ready before an old one goes away.",
          "Readiness and liveness use different endpoints: readiness can fail when a dependency is down (stop sending traffic), liveness should only fail when the process is truly stuck.",
          "preStop sleep gives endpoints and load balancers time to stop routing to a terminating pod.",
          "replicas is fixed at 3 here; if you manage this with GitOps, remove replicas from the manifest after the HPA exists so a sync does not fight the HPA.",
          "The HPA needs metrics-server installed. The PDB with minAvailable 2 and 3 replicas allows one disruption at a time."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-helm-chart",
    "type": "implement",
    "diff": "M",
    "title": "Build a Helm chart skeleton for a web service",
    "tags": [
      "helm",
      "kubernetes",
      "packaging"
    ],
    "prompt": "Your team has 12 near-identical services, each with copy-pasted YAML. Create a Helm chart called webservice that renders a Deployment, a Service, and an optional HPA, with values for image repository and tag, replica count, port, resources, env vars, and autoscaling on or off. It must produce standard labels, roll pods when a ConfigMap of env values changes, and pass helm lint. Show the files and how a service installs it.",
    "hints": [
      "Put repeated label blocks in _helpers.tpl as named templates.",
      "Use a checksum annotation on the pod template to trigger rollouts when config changes.",
      "Wrap the HPA in an if on .Values.autoscaling.enabled, and drop replicas from the Deployment when the HPA is on."
    ],
    "solution": [
      {
        "h": "Chart layout, Chart.yaml and values.yaml",
        "p": [
          "Keep values flat and documented; they are the chart's public API."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# webservice/",
            "#   Chart.yaml",
            "#   values.yaml",
            "#   templates/_helpers.tpl",
            "#   templates/configmap.yaml",
            "#   templates/deployment.yaml",
            "#   templates/service.yaml",
            "#   templates/hpa.yaml",
            "",
            "# Chart.yaml",
            "apiVersion: v2",
            "name: webservice",
            "description: Standard stateless HTTP service",
            "type: application",
            "version: 0.1.0",
            "appVersion: \"1.0.0\"",
            "",
            "# values.yaml",
            "image:",
            "  repository: 123456789012.dkr.ecr.us-east-1.amazonaws.com/orders-api",
            "  tag: \"\"            # defaults to .Chart.AppVersion",
            "  pullPolicy: IfNotPresent",
            "replicaCount: 2",
            "containerPort: 8080",
            "service:",
            "  port: 80",
            "env: {}              # plain key/value pairs rendered into a ConfigMap",
            "resources:",
            "  requests: { cpu: 100m, memory: 128Mi }",
            "  limits: { memory: 256Mi }",
            "autoscaling:",
            "  enabled: false",
            "  minReplicas: 2",
            "  maxReplicas: 10",
            "  targetCPUUtilizationPercentage: 70"
          ]
        }
      },
      {
        "h": "templates/_helpers.tpl",
        "p": [
          "Named templates keep names and labels identical across every resource."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "{{- define \"webservice.fullname\" -}}",
            "{{- .Release.Name | trunc 63 | trimSuffix \"-\" -}}",
            "{{- end -}}",
            "",
            "{{- define \"webservice.selectorLabels\" -}}",
            "app.kubernetes.io/name: {{ .Chart.Name }}",
            "app.kubernetes.io/instance: {{ .Release.Name }}",
            "{{- end -}}",
            "",
            "{{- define \"webservice.labels\" -}}",
            "{{ include \"webservice.selectorLabels\" . }}",
            "helm.sh/chart: {{ printf \"%s-%s\" .Chart.Name .Chart.Version }}",
            "app.kubernetes.io/version: {{ .Values.image.tag | default .Chart.AppVersion | quote }}",
            "app.kubernetes.io/managed-by: {{ .Release.Service }}",
            "{{- end -}}"
          ]
        }
      },
      {
        "h": "templates/configmap.yaml and deployment.yaml",
        "p": [
          "The checksum annotation hashes the rendered ConfigMap, so any change to env values changes the pod template and triggers a rolling update."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# configmap.yaml",
            "apiVersion: v1",
            "kind: ConfigMap",
            "metadata:",
            "  name: {{ include \"webservice.fullname\" . }}",
            "  labels:",
            "    {{- include \"webservice.labels\" . | nindent 4 }}",
            "data:",
            "  {{- range $k, $v := .Values.env }}",
            "  {{ $k }}: {{ $v | quote }}",
            "  {{- end }}",
            "---",
            "# deployment.yaml",
            "apiVersion: apps/v1",
            "kind: Deployment",
            "metadata:",
            "  name: {{ include \"webservice.fullname\" . }}",
            "  labels:",
            "    {{- include \"webservice.labels\" . | nindent 4 }}",
            "spec:",
            "  {{- if not .Values.autoscaling.enabled }}",
            "  replicas: {{ .Values.replicaCount }}",
            "  {{- end }}",
            "  selector:",
            "    matchLabels:",
            "      {{- include \"webservice.selectorLabels\" . | nindent 6 }}",
            "  template:",
            "    metadata:",
            "      labels:",
            "        {{- include \"webservice.selectorLabels\" . | nindent 8 }}",
            "      annotations:",
            "        checksum/config: {{ include (print $.Template.BasePath \"/configmap.yaml\") . | sha256sum }}",
            "    spec:",
            "      containers:",
            "        - name: app",
            "          image: \"{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}\"",
            "          imagePullPolicy: {{ .Values.image.pullPolicy }}",
            "          ports:",
            "            - name: http",
            "              containerPort: {{ .Values.containerPort }}",
            "          envFrom:",
            "            - configMapRef:",
            "                name: {{ include \"webservice.fullname\" . }}",
            "          readinessProbe:",
            "            httpGet: { path: /ready, port: http }",
            "          livenessProbe:",
            "            httpGet: { path: /healthz, port: http }",
            "          resources:",
            "            {{- toYaml .Values.resources | nindent 12 }}"
          ]
        }
      },
      {
        "h": "templates/service.yaml and hpa.yaml",
        "p": [
          "The HPA is only rendered when autoscaling is enabled."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# service.yaml",
            "apiVersion: v1",
            "kind: Service",
            "metadata:",
            "  name: {{ include \"webservice.fullname\" . }}",
            "  labels:",
            "    {{- include \"webservice.labels\" . | nindent 4 }}",
            "spec:",
            "  selector:",
            "    {{- include \"webservice.selectorLabels\" . | nindent 4 }}",
            "  ports:",
            "    - name: http",
            "      port: {{ .Values.service.port }}",
            "      targetPort: http",
            "---",
            "# hpa.yaml",
            "{{- if .Values.autoscaling.enabled }}",
            "apiVersion: autoscaling/v2",
            "kind: HorizontalPodAutoscaler",
            "metadata:",
            "  name: {{ include \"webservice.fullname\" . }}",
            "  labels:",
            "    {{- include \"webservice.labels\" . | nindent 4 }}",
            "spec:",
            "  scaleTargetRef:",
            "    apiVersion: apps/v1",
            "    kind: Deployment",
            "    name: {{ include \"webservice.fullname\" . }}",
            "  minReplicas: {{ .Values.autoscaling.minReplicas }}",
            "  maxReplicas: {{ .Values.autoscaling.maxReplicas }}",
            "  metrics:",
            "    - type: Resource",
            "      resource:",
            "        name: cpu",
            "        target:",
            "          type: Utilization",
            "          averageUtilization: {{ .Values.autoscaling.targetCPUUtilizationPercentage }}",
            "{{- end }}"
          ]
        }
      },
      {
        "h": "Lint, render and install",
        "p": [
          "Always render locally and diff before installing. Each service keeps a small values file; the chart is published once to an OCI registry and versioned."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "helm lint ./webservice",
            "helm template orders-api ./webservice -f orders-values.yaml | kubectl apply --dry-run=server -f -",
            "",
            "helm package ./webservice",
            "helm push webservice-0.1.0.tgz oci://123456789012.dkr.ecr.us-east-1.amazonaws.com/charts",
            "",
            "helm upgrade --install orders-api \\",
            "  oci://123456789012.dkr.ecr.us-east-1.amazonaws.com/charts/webservice --version 0.1.0 \\",
            "  -n orders --create-namespace -f orders-values.yaml \\",
            "  --set image.tag=3f9c2e1 --wait --timeout 5m",
            "helm -n orders history orders-api",
            "helm -n orders rollback orders-api 1      # if needed"
          ]
        }
      },
      {
        "h": "Notes",
        "p": [
          "Selector labels must never change after the first install, because a Deployment's selector is immutable; that is why version labels are only in the full label set, not the selector. Add a values.schema.json to validate inputs, and chart tests or helm-unittest in CI. When the chart is shared by many services, bump its version with semver and roll it out to a few services first."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-bash-log-cleanup",
    "type": "implement",
    "diff": "E",
    "title": "Write a safe bash script for log rotation and cleanup",
    "tags": [
      "bash",
      "linux",
      "scripting",
      "operations"
    ],
    "prompt": "A legacy app on several VMs writes logs to /var/log/legacy-app/ as app-YYYY-MM-DD.log and never cleans up; disks fill every few weeks. Write a bash script that gzips logs older than 1 day, deletes compressed logs older than 14 days, never touches today's active file, supports a dry-run mode, refuses to run twice at once, logs what it did, and exits non-zero on errors. Show how to schedule it.",
    "hints": [
      "Start with set -euo pipefail and quote every variable.",
      "find with -mtime, -name and -print0 handles odd file names safely.",
      "flock gives you a simple single-instance lock."
    ],
    "solution": [
      {
        "h": "Reference script",
        "p": [
          "Defaults are set at the top and can be overridden by flags. Every destructive action goes through one helper, so dry-run is reliable."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "#!/usr/bin/env bash",
            "# logclean: compress and expire legacy-app logs",
            "set -euo pipefail",
            "",
            "LOG_DIR=\"/var/log/legacy-app\"",
            "COMPRESS_AFTER_DAYS=1",
            "DELETE_AFTER_DAYS=14",
            "DRY_RUN=0",
            "LOCK_FILE=\"/run/lock/logclean.lock\"",
            "",
            "usage() { echo \"usage: $0 [-d dir] [-c days] [-r days] [-n]\" >&2; exit 2; }",
            "",
            "while getopts \":d:c:r:n\" opt; do",
            "  case \"$opt\" in",
            "    d) LOG_DIR=\"$OPTARG\" ;;",
            "    c) COMPRESS_AFTER_DAYS=\"$OPTARG\" ;;",
            "    r) DELETE_AFTER_DAYS=\"$OPTARG\" ;;",
            "    n) DRY_RUN=1 ;;",
            "    *) usage ;;",
            "  esac",
            "done",
            "",
            "log() { printf '%s logclean: %s\\n' \"$(date -u +%FT%TZ)\" \"$*\"; }",
            "run() { if (( DRY_RUN )); then log \"DRY-RUN: $*\"; else \"$@\"; fi; }",
            "",
            "[[ -d \"$LOG_DIR\" ]] || { log \"ERROR: $LOG_DIR does not exist\"; exit 1; }",
            "[[ \"$COMPRESS_AFTER_DAYS\" =~ ^[0-9]+$ && \"$DELETE_AFTER_DAYS\" =~ ^[0-9]+$ ]] || usage",
            "",
            "# Single instance: fd 9 holds the lock until the script exits",
            "exec 9>\"$LOCK_FILE\"",
            "flock -n 9 || { log \"another run is in progress, exiting\"; exit 0; }",
            "",
            "today=\"app-$(date +%F).log\"",
            "compressed=0; deleted=0",
            "",
            "while IFS= read -r -d '' f; do",
            "  [[ \"$(basename \"$f\")\" == \"$today\" ]] && continue",
            "  log \"compress $f\"",
            "  run gzip -9 -- \"$f\"",
            "  compressed=$((compressed + 1))",
            "done < <(find \"$LOG_DIR\" -maxdepth 1 -type f -name 'app-*.log' -mtime +\"$((COMPRESS_AFTER_DAYS - 1))\" -print0)",
            "",
            "while IFS= read -r -d '' f; do",
            "  log \"delete $f\"",
            "  run rm -f -- \"$f\"",
            "  deleted=$((deleted + 1))",
            "done < <(find \"$LOG_DIR\" -maxdepth 1 -type f -name 'app-*.log.gz' -mtime +\"$((DELETE_AFTER_DAYS - 1))\" -print0)",
            "",
            "log \"done: compressed=$compressed deleted=$deleted free=$(df -h --output=avail \"$LOG_DIR\" | tail -1 | tr -d ' ')\""
          ]
        }
      },
      {
        "h": "Scheduling it",
        "p": [
          "A systemd timer gives you logging in the journal, failure status, and catch-up after downtime. A cron entry works too; keep the cron.d file name free of dots."
        ],
        "code": {
          "lang": "ini",
          "src": [
            "# /etc/systemd/system/logclean.service",
            "[Unit]",
            "Description=Compress and expire legacy-app logs",
            "",
            "[Service]",
            "Type=oneshot",
            "ExecStart=/usr/local/bin/logclean",
            "",
            "# /etc/systemd/system/logclean.timer",
            "[Unit]",
            "Description=Run logclean daily",
            "",
            "[Timer]",
            "OnCalendar=*-*-* 03:15:00",
            "Persistent=true",
            "RandomizedDelaySec=10m",
            "",
            "[Install]",
            "WantedBy=timers.target",
            "",
            "# Enable:  sudo systemctl daemon-reload && sudo systemctl enable --now logclean.timer",
            "# Check:   systemctl list-timers logclean.timer; journalctl -u logclean.service",
            "# Cron alternative (/etc/cron.d/logclean): 15 3 * * * root /usr/local/bin/logclean"
          ]
        }
      },
      {
        "h": "Test it safely",
        "p": [
          "Create fake files with old timestamps in a temp directory, run in dry-run mode, then for real."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "d=$(mktemp -d)",
            "for n in 0 1 3 20; do",
            "  f=\"$d/app-$(date -d \"-$n days\" +%F).log\"; echo test > \"$f\"; touch -d \"-$n days\" \"$f\"",
            "done",
            "touch -d '-20 days' \"$d/app-old.log.gz\"",
            "sudo install -m 0755 logclean /usr/local/bin/logclean",
            "logclean -d \"$d\" -n      # shows what would happen, changes nothing",
            "logclean -d \"$d\" && ls -l \"$d\""
          ]
        }
      },
      {
        "h": "Why it is written this way",
        "p": [
          "The details are what separate a safe script from a dangerous one."
        ],
        "list": [
          "set -euo pipefail stops on errors, undefined variables, and failures inside pipes.",
          "find -print0 with read -d '' handles spaces and newlines in file names; -- stops file names being read as options.",
          "-mtime +N means strictly more than N whole days, so the script passes N-1 to mean 'at least N days old'.",
          "-maxdepth 1 and a tight -name pattern stop it from walking or deleting anything unexpected.",
          "The lock file is in /run/lock, so two overlapping runs cannot fight over the same files.",
          "If the app holds the current file open, rotating it requires the app to reopen it; that is why the active day's file is skipped.",
          "For standard daemons, logrotate is usually the better tool. A custom script is justified here because of the date-based file names."
        ]
      }
    ]
  },
  {
    "id": "pb-impl-slo-burn-rate-alerts",
    "type": "implement",
    "diff": "H",
    "title": "Write Prometheus burn-rate alerts for a 99.9 percent SLO",
    "tags": [
      "prometheus",
      "slo",
      "alerting",
      "sre"
    ],
    "prompt": "The checkout service has an availability SLO of 99.9 percent of requests succeeding over a rolling 30 days. It exposes http_requests_total with labels job, route and code. Today it pages when the 5xx rate is above 1 percent for 5 minutes, which pages too often for short blips and misses slow burns. Write Prometheus recording and alerting rules using multi-window, multi-burn-rate alerts, and a unit test with promtool.",
    "hints": [
      "Error budget is 0.1 percent. A burn rate of 1 uses the whole budget in exactly 30 days.",
      "A burn rate of 14.4 over 1 hour spends 2 percent of the monthly budget.",
      "Pair each long window with a short window so the alert stops quickly after the problem ends."
    ],
    "solution": [
      {
        "h": "The maths",
        "p": [
          "With a 99.9 percent SLO the error budget is 0.001 of requests. Burn rate is the observed error ratio divided by 0.001. The standard thresholds for a 30-day window are: page if 2 percent of budget is spent in 1 hour (burn rate 14.4) or 5 percent in 6 hours (burn rate 6); open a ticket if 10 percent is spent in 3 days (burn rate 1). Each long window gets a short window of one twelfth its length (5m, 30m, 6h), and both must be over the threshold, so the alert resets soon after recovery."
        ],
        "list": [
          "14.4 x 0.001 = 1.44 percent errors over 1h and 5m: page.",
          "6 x 0.001 = 0.6 percent errors over 6h and 30m: page.",
          "1 x 0.001 = 0.1 percent errors over 3d and 6h: ticket."
        ]
      },
      {
        "h": "Recording rules",
        "p": [
          "Precompute the error ratio over each window so the alerts are cheap to evaluate and easy to read."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# slo-checkout.rules.yml",
            "groups:",
            "  - name: slo-checkout-recording",
            "    interval: 30s",
            "    rules:",
            "      - record: job:slo_errors_per_request:ratio_rate5m",
            "        expr: |",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[5m]))",
            "          /",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\"}[5m]))",
            "      - record: job:slo_errors_per_request:ratio_rate30m",
            "        expr: |",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[30m]))",
            "          /",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\"}[30m]))",
            "      - record: job:slo_errors_per_request:ratio_rate1h",
            "        expr: |",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[1h]))",
            "          /",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\"}[1h]))",
            "      - record: job:slo_errors_per_request:ratio_rate6h",
            "        expr: |",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[6h]))",
            "          /",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\"}[6h]))",
            "      - record: job:slo_errors_per_request:ratio_rate3d",
            "        expr: |",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[3d]))",
            "          /",
            "          sum by (job) (rate(http_requests_total{job=\"checkout\"}[3d]))"
          ]
        }
      },
      {
        "h": "Alerting rules",
        "p": [
          "Two page-level conditions are combined with or into one alert, and a separate ticket-level alert catches slow burns."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "  # same file, continued under groups:",
            "  - name: slo-checkout-alerts",
            "    rules:",
            "      - alert: CheckoutErrorBudgetBurn",
            "        expr: |",
            "          (",
            "            job:slo_errors_per_request:ratio_rate1h{job=\"checkout\"} > (14.4 * 0.001)",
            "            and",
            "            job:slo_errors_per_request:ratio_rate5m{job=\"checkout\"} > (14.4 * 0.001)",
            "          )",
            "          or",
            "          (",
            "            job:slo_errors_per_request:ratio_rate6h{job=\"checkout\"} > (6 * 0.001)",
            "            and",
            "            job:slo_errors_per_request:ratio_rate30m{job=\"checkout\"} > (6 * 0.001)",
            "          )",
            "        for: 2m",
            "        labels:",
            "          severity: page",
            "          team: payments",
            "        annotations:",
            "          summary: \"Checkout is burning its 30d error budget fast\"",
            "          description: \"Error rate is far above the 0.1 percent budget. At this rate the monthly budget is gone in days.\"",
            "          runbook_url: https://runbooks.example.com/checkout/error-budget-burn",
            "      - alert: CheckoutErrorBudgetSlowBurn",
            "        expr: |",
            "          job:slo_errors_per_request:ratio_rate3d{job=\"checkout\"} > (1 * 0.001)",
            "          and",
            "          job:slo_errors_per_request:ratio_rate6h{job=\"checkout\"} > (1 * 0.001)",
            "        for: 1h",
            "        labels:",
            "          severity: ticket",
            "          team: payments",
            "        annotations:",
            "          summary: \"Checkout error budget is being consumed faster than it refills\"",
            "          runbook_url: https://runbooks.example.com/checkout/error-budget-burn"
          ]
        }
      },
      {
        "h": "Unit test with promtool",
        "p": [
          "Feed synthetic series and assert the page fires. Here 2 percent of 100 requests per second fail, which is above 1.44 percent, so after the 1-hour window fills the page should fire."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# slo-checkout.test.yml",
            "rule_files:",
            "  - slo-checkout.rules.yml",
            "evaluation_interval: 1m",
            "tests:",
            "  - interval: 1m",
            "    input_series:",
            "      - series: 'http_requests_total{job=\"checkout\",code=\"200\"}'",
            "        values: '0+5880x120'",
            "      - series: 'http_requests_total{job=\"checkout\",code=\"500\"}'",
            "        values: '0+120x120'",
            "    alert_rule_test:",
            "      - eval_time: 70m",
            "        alertname: CheckoutErrorBudgetBurn",
            "        exp_alerts:",
            "          - exp_labels:",
            "              job: checkout",
            "              severity: page",
            "              team: payments",
            "            exp_annotations:",
            "              summary: \"Checkout is burning its 30d error budget fast\"",
            "              description: \"Error rate is far above the 0.1 percent budget. At this rate the monthly budget is gone in days.\"",
            "              runbook_url: https://runbooks.example.com/checkout/error-budget-burn"
          ]
        }
      },
      {
        "h": "Validate and explain",
        "p": [
          "Run the checks in CI so broken rules never reach Prometheus."
        ],
        "list": [
          "promtool check rules slo-checkout.rules.yml validates syntax.",
          "promtool test rules slo-checkout.test.yml runs the unit test. Each expected alert must list all of its labels and annotations exactly, or the test fails.",
          "Why it beats the old alert: a 3-minute blip at 2 percent errors no longer pages because the 1h ratio stays low; a steady 0.7 percent error rate, which the old 1 percent threshold missed, now pages through the 6h window.",
          "With low traffic (a few requests a minute), ratios get noisy; add a minimum request rate condition or use longer windows.",
          "Generate these rules from a short SLO spec with tools like Sloth or Pyrra once you have more than a few services."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "promtool check rules slo-checkout.rules.yml",
            "promtool test rules slo-checkout.test.yml"
          ]
        }
      }
    ]
  },
  {
    "id": "pb-impl-nginx-tls-ratelimit",
    "type": "implement",
    "diff": "M",
    "title": "Configure Nginx as a TLS reverse proxy with rate limiting",
    "tags": [
      "nginx",
      "tls",
      "networking",
      "security"
    ],
    "prompt": "A Python API runs on 127.0.0.1:8000 (Gunicorn) on a single VM, and you need to put Nginx in front of it for api.example.com. Requirements: redirect HTTP to HTTPS, TLS 1.2 and 1.3 only with a Let's Encrypt certificate, HSTS, pass the real client IP to the app, rate limit each client to 10 requests per second with a burst of 20 and return 429 when exceeded, allow uploads up to 10 MB, reuse upstream connections, and support WebSocket on /ws/. Write the config and show how to test it.",
    "hints": [
      "limit_req_zone lives in the http context; limit_req is applied per location.",
      "Upstream keepalive needs HTTP/1.1 and an empty Connection header.",
      "WebSocket needs the Upgrade and Connection headers passed through."
    ],
    "solution": [
      {
        "h": "Reference config",
        "p": [
          "This file goes in /etc/nginx/conf.d/api.conf, which the default nginx.conf includes inside the http block, so the zone and map definitions are valid here."
        ],
        "code": {
          "lang": "nginx",
          "src": [
            "limit_req_zone $binary_remote_addr zone=api_per_ip:10m rate=10r/s;",
            "limit_req_status 429;",
            "",
            "map $http_upgrade $connection_upgrade {",
            "    default upgrade;",
            "    ''      '';",
            "}",
            "",
            "upstream api_backend {",
            "    server 127.0.0.1:8000;",
            "    keepalive 32;",
            "}",
            "",
            "server {",
            "    listen 80;",
            "    listen [::]:80;",
            "    server_name api.example.com;",
            "",
            "    location /.well-known/acme-challenge/ { root /var/www/certbot; }",
            "    location / { return 301 https://$host$request_uri; }",
            "}",
            "",
            "server {",
            "    listen 443 ssl;",
            "    listen [::]:443 ssl;",
            "    http2 on;",
            "    server_name api.example.com;",
            "",
            "    ssl_certificate     /etc/letsencrypt/live/api.example.com/fullchain.pem;",
            "    ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;",
            "    ssl_protocols TLSv1.2 TLSv1.3;",
            "    ssl_prefer_server_ciphers off;",
            "    ssl_session_cache shared:SSL:10m;",
            "    ssl_session_timeout 1d;",
            "    ssl_session_tickets off;",
            "",
            "    add_header Strict-Transport-Security \"max-age=63072000; includeSubDomains\" always;",
            "    add_header X-Content-Type-Options nosniff always;",
            "",
            "    client_max_body_size 10m;",
            "",
            "    proxy_http_version 1.1;",
            "    proxy_connect_timeout 5s;",
            "    proxy_read_timeout    60s;",
            "",
            "    location / {",
            "        limit_req zone=api_per_ip burst=20 nodelay;",
            "        proxy_set_header Host              $host;",
            "        proxy_set_header X-Real-IP         $remote_addr;",
            "        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;",
            "        proxy_set_header X-Forwarded-Proto $scheme;",
            "        proxy_set_header Connection        \"\";",
            "        proxy_pass http://api_backend;",
            "    }",
            "",
            "    location /ws/ {",
            "        limit_req zone=api_per_ip burst=20 nodelay;",
            "        proxy_set_header Host              $host;",
            "        proxy_set_header X-Real-IP         $remote_addr;",
            "        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;",
            "        proxy_set_header X-Forwarded-Proto $scheme;",
            "        proxy_set_header Upgrade           $http_upgrade;",
            "        proxy_set_header Connection        $connection_upgrade;",
            "        proxy_read_timeout 1h;",
            "        proxy_pass http://api_backend;",
            "    }",
            "}"
          ]
        }
      },
      {
        "h": "Get the certificate and reload",
        "p": [
          "Use the webroot method so Nginx keeps running during issuance and renewals. Always test the config before reloading; a reload with a bad config is refused and the old config keeps serving."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "sudo mkdir -p /var/www/certbot",
            "# First issue (temporarily comment out the 443 server block until the cert exists)",
            "sudo certbot certonly --webroot -w /var/www/certbot -d api.example.com",
            "sudo nginx -t && sudo systemctl reload nginx",
            "# Renewal runs from certbot's systemd timer; reload nginx after renewal",
            "sudo certbot renew --dry-run --deploy-hook \"systemctl reload nginx\""
          ]
        }
      },
      {
        "h": "Test it",
        "p": [
          "Check the redirect, the TLS versions, the headers, and the rate limit."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "curl -sI http://api.example.com/ | head -3            # 301 to https",
            "curl -sI https://api.example.com/healthz | grep -i strict-transport",
            "openssl s_client -connect api.example.com:443 -tls1_1 < /dev/null   # should fail",
            "openssl s_client -connect api.example.com:443 -tls1_3 < /dev/null | grep -i 'protocol'",
            "",
            "# 60 quick requests: the first ~21 pass (rate + burst), the rest get 429",
            "for i in $(seq 1 60); do curl -s -o /dev/null -w '%{http_code}\\n' https://api.example.com/healthz; done | sort | uniq -c"
          ]
        }
      },
      {
        "h": "Why each piece",
        "p": [
          "Small details here cause most real-world incidents."
        ],
        "list": [
          "$binary_remote_addr uses 4 or 16 bytes per IP; a 10 MB zone tracks roughly 160,000 addresses.",
          "burst=20 nodelay lets short bursts through instantly instead of queueing them, then enforces 10 r/s; without nodelay, burst requests are delayed instead.",
          "If Nginx itself sits behind a load balancer, $remote_addr is the load balancer. Use the realip module (set_real_ip_from with the LB range, real_ip_header X-Forwarded-For) so rate limiting and logs see the client.",
          "proxy_set_header does not merge: if a location sets any proxy_set_header, it inherits none from the server level. That is why each location repeats the full header set; forgetting this silently drops Host and X-Forwarded-For.",
          "Let's Encrypt ended OCSP support in 2025, so OCSP stapling is not configured.",
          "The app must trust X-Forwarded-Proto and X-Forwarded-For only from Nginx (for Gunicorn, --forwarded-allow-ips=127.0.0.1)."
        ]
      }
    ]
  }
];
