window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  id: "m6",
  order: 12,
  title: "Career and craft",
  blurb: "Turn technical skill into offers: control cloud spend like an owner, walk into every interview format with a plan, and build portfolio projects that prove you can do the job.",
  lessons: [
    {
      id: "finops-cost",
      title: "Cloud cost and FinOps",
      mins: 75,
      summary: "Explain where a cloud bill comes from and cut it without hurting reliability. You will set up tagging and cost allocation, rightsize compute, choose between Savings Plans, reserved and spot capacity, tame storage and egress, allocate Kubernetes costs to teams, and alert on budget anomalies.",
      sections: [
        {
          h: "FinOps is an engineering discipline, not a finance report",
          p: [
            "FinOps is the practice of making engineering teams accountable for the cost of what they run, with finance and product in the loop. The FinOps Foundation frames it as a loop: Inform (make cost visible and attributed), Optimize (act on it), Operate (bake it into routines and decisions).",
            "Engineers matter most because engineers make the spending decisions: instance types, replica counts, log retention, cross-region traffic. A DevOps engineer who can say 'this change cut 30 percent off our compute bill with no SLO impact' stands out in interviews. Cost is a non-functional requirement like latency or availability, and the goal is unit economics (cost per request, per customer, per build), not simply the smallest bill."
          ]
        },
        {
          h: "Know the cost drivers",
          p: [
            "Most bills are dominated by a few categories. Learn to read your provider's cost explorer grouped by service, then by usage type, then by tag. Surprises usually hide in the long tail of line items nobody owns."
          ],
          list: [
            "Compute: VMs, containers and functions. Usually the largest line. Driven by instance size, hours running, and pricing model.",
            "Managed databases: often overprovisioned and left running in non-production. Multi-AZ and provisioned IOPS double costs quickly.",
            "Storage: block volumes (including unattached ones), snapshots that never expire, object storage in the wrong class.",
            "Data transfer: internet egress, cross-AZ and cross-region traffic, and NAT gateway processing charges. Ingress is usually free; egress is not.",
            "Observability: log ingestion and retention, high-cardinality metrics, and tracing at 100 percent sampling can rival compute.",
            "Idle and forgotten: dev environments running all weekend, load balancers with no targets, old elastic IPs."
          ]
        },
        {
          h: "Tagging and cost allocation",
          p: [
            "You cannot optimise what you cannot attribute. Define a small mandatory tag set, for example team, service, environment and cost-center, and enforce it at creation time with policy: AWS Organizations tag policies and SCPs, Azure Policy, or GCP labels checked in CI. Activate the tags as cost allocation tags in billing so they show up in reports.",
            "Tag in Terraform with default_tags on the provider so every resource inherits them. Some costs cannot be tagged, such as shared networking or support plans; agree a rule to split them, for example proportional to each team's tagged spend. Showback reports each team's cost; chargeback actually bills it to their budget. Start with showback."
          ],
          code: {
            lang: "hcl",
            src: [
              "provider \"aws\" {",
              "  region = \"eu-west-1\"",
              "  default_tags {",
              "    tags = {",
              "      team        = \"payments\"",
              "      service     = \"checkout-api\"",
              "      environment = \"prod\"",
              "      cost-center = \"cc-1042\"",
              "      managed-by  = \"terraform\"",
              "    }",
              "  }",
              "}"
            ]
          }
        },
        {
          h: "Rightsize, then commit, then use spot",
          p: [
            "Order matters. First rightsize: look at actual CPU and memory utilisation over a few weeks (AWS Compute Optimizer, GCP recommender, or your own Prometheus data) and move to smaller or newer instance types. Graviton or other ARM instances often give better price-performance. Turn off non-production outside working hours and scale on demand with autoscaling.",
            "Then commit for the steady baseline. AWS Savings Plans (Compute Savings Plans are flexible across instance family, region and even Fargate and Lambda) and reserved instances trade a 1 or 3-year commitment for large discounts. GCP has committed use discounts and automatic sustained use discounts; Azure has reservations and savings plans. Commit only to the floor you are confident you will use; over-committing wastes money.",
            "Use spot (preemptible) capacity for interruptible work: CI runners, batch jobs, stateless workers and part of a Kubernetes node pool. Discounts are steep, but instances can be reclaimed with about two minutes' notice on AWS. Diversify across many instance types and AZs, handle the interruption notice, and keep a fallback to on-demand."
          ]
        },
        {
          h: "Storage tiers and egress",
          p: [
            "Object storage classes trade storage price against retrieval cost and latency. Keep hot data in standard, move infrequently read data to infrequent-access, and archive to Glacier or Archive classes. Lifecycle rules automate transitions and deletion; S3 Intelligent-Tiering moves objects for you when access patterns are unknown. Also delete unattached volumes, set snapshot retention, switch gp2 volumes to gp3 (cheaper and IOPS is configurable), and expire old log data.",
            "Egress is the cost people forget. Serve static content through a CDN, keep chatty services in the same AZ where availability allows, use VPC gateway endpoints for S3 and DynamoDB so traffic does not pass through a NAT gateway, compress responses, and watch for cross-region replication that nobody needs."
          ]
        },
        {
          h: "Kubernetes cost allocation and guardrails",
          p: [
            "Kubernetes hides cost because many teams share nodes. Tools like OpenCost (CNCF) and Kubecost allocate node cost to namespaces, labels and workloads based on resource requests and usage. Since the scheduler reserves capacity by requests, inflated requests are the main source of waste: a pod requesting 2 CPUs that uses 200m still costs 2 CPUs.",
            "Fix requests with data from VPA recommendations or Prometheus, use cluster autoscaling (Karpenter on AWS is good at bin-packing and choosing cheap instance types including spot), and set ResourceQuotas and LimitRanges per namespace so one team cannot consume the cluster.",
            "Close the loop with budgets and alerts. Set AWS Budgets or the equivalent per account and per team tag with alerts at forecasted 80 and 100 percent, enable cost anomaly detection, and review top movers weekly. A cost dashboard per team next to their reliability dashboards keeps cost in daily decisions."
          ],
          code: {
            lang: "bash",
            src: [
              "# Compare requested vs actual usage per pod (needs metrics-server)",
              "kubectl top pods -A --sort-by=cpu | head -20",
              "kubectl get pods -A -o custom-columns=NS:.metadata.namespace,POD:.metadata.name,CPU_REQ:.spec.containers[*].resources.requests.cpu,MEM_REQ:.spec.containers[*].resources.requests.memory",
              "# Monthly cost by service from the CLI",
              "aws ce get-cost-and-usage --time-period Start=2026-11-01,End=2026-12-01 \\",
              "  --granularity MONTHLY --metrics UnblendedCost \\",
              "  --group-by Type=DIMENSION,Key=SERVICE"
            ]
          }
        }
      ],
      cheats: [
        ["Inform, Optimize, Operate", "The FinOps lifecycle phases"],
        ["Showback vs chargeback", "Report cost to teams vs bill it to their budget"],
        ["default_tags", "Terraform AWS provider block that tags every resource"],
        ["Compute Savings Plan", "Flexible AWS commitment across families, regions, Fargate and Lambda"],
        ["Spot / preemptible", "Deeply discounted spare capacity that can be reclaimed at short notice"],
        ["S3 lifecycle rule", "Automatic transition to cheaper classes and expiry"],
        ["gp2 to gp3", "Cheaper EBS volumes with independently configurable IOPS"],
        ["VPC gateway endpoint", "Free private path to S3/DynamoDB that avoids NAT processing fees"],
        ["OpenCost / Kubecost", "Allocate Kubernetes spend to namespaces and labels"],
        ["Karpenter", "Kubernetes node provisioner that picks right-sized and spot instances"],
        ["Unit cost", "Spend divided by a business metric, e.g. cost per 1,000 requests"],
        ["Cost anomaly detection", "Alerts on unexpected spend spikes by service or tag"]
      ],
      lab: {
        goal: "Measure and reduce the cost of a small Kubernetes workload on a laptop cluster, and set up real budget guardrails on a free-tier cloud account.",
        steps: [
          "Create a kind cluster, install metrics-server (with --kubelet-insecure-tls for kind) and deploy a sample app with deliberately inflated requests such as cpu: 1 and memory: 1Gi across 3 replicas.",
          "Install OpenCost with its Helm chart (it needs Prometheus; the kube-prometheus-stack chart works) and port-forward its UI. Note the allocated cost per namespace.",
          "Run kubectl top pods for a few minutes under light load with a simple curl loop. Compare usage with requests.",
          "Lower requests to roughly observed p95 usage plus headroom and redeploy. Compare the OpenCost allocation before and after.",
          "In a free-tier AWS account, create a monthly budget of 5 USD with alerts at 80 percent actual and 100 percent forecasted: aws budgets create-budget, or the console.",
          "Enable Cost Anomaly Detection with a service-level monitor and an email subscription. Activate a 'team' cost allocation tag in Billing.",
          "Write a short note: before and after requests, allocated cost change, and what you would do next (spot node pool, autoscaling, schedule-based scale down)."
        ],
        check: "OpenCost shows a clear drop in allocated cost after rightsizing requests, the cloud budget and anomaly monitor exist with alert subscriptions, and you can explain the savings in one sentence with numbers."
      },
      interview: [
        {
          q: "Our AWS bill jumped 40 percent last month. How do you investigate?",
          a: "Open Cost Explorer for the two months, group by service to find which service moved, then by usage type and by tag or account to find the specific resources and owners. Common culprits are a new data transfer pattern such as cross-AZ or NAT traffic, logging volume increases, autoscaling that did not scale down, forgotten test environments, or an expired Savings Plan. I would check CloudTrail for the creation of the expensive resources and talk to the owning team. Then fix the immediate waste and add prevention: anomaly detection, budgets per team and mandatory tags so the next spike is attributed in hours, not weeks."
        },
        {
          q: "How do you decide between Savings Plans, reserved instances and spot?",
          a: "I look at the usage curve. The steady floor that runs all day every day is a good candidate for a commitment; Compute Savings Plans give flexibility across instance families and services, while EC2 instance or reserved commitments give a slightly bigger discount for less flexibility. I commit to perhaps 70 to 80 percent of the floor and review quarterly, since overcommitting wastes money. Interruptible, fault-tolerant work such as CI, batch and stateless workers goes on spot with diversified instance types and on-demand fallback. Everything spiky stays on-demand with autoscaling. Rightsizing comes first, so I do not lock in waste."
        },
        {
          q: "How would you allocate Kubernetes costs to teams on a shared cluster?",
          a: "Map teams to namespaces and enforce labels such as team and service. Run OpenCost or Kubecost to split node costs by resource requests and actual usage, and decide how to share idle capacity and system overhead, for example proportionally. Publish showback dashboards per team. Because requests drive allocation, it also creates the right incentive: teams that rightsize their requests see their number go down. ResourceQuotas keep one team from consuming everything."
        },
        {
          q: "What hidden costs often surprise teams in the cloud?",
          a: "Data transfer is the biggest: NAT gateway processing per GB, cross-AZ traffic between chatty services, and internet egress. Observability is next: log ingestion and retention and high-cardinality metrics. Then orphaned resources: unattached volumes, old snapshots, idle load balancers and elastic IPs. Managed services in non-production that run 24/7 at production sizes are another. Most are fixed with endpoints, CDNs, retention policies, lifecycle rules and scheduled shutdowns."
        }
      ],
      quiz: [
        {
          q: "What should you normally do first when optimising compute cost?",
          options: ["Buy a 3-year commitment", "Rightsize based on observed utilisation", "Move everything to spot", "Switch cloud providers"],
          answer: 1,
          why: "Rightsizing first ensures you do not commit to or migrate waste. Commitments come after you know the true steady baseline."
        },
        {
          q: "In Kubernetes, which value mostly determines how much node capacity a pod costs?",
          options: ["Its limits", "Its actual CPU usage", "Its resource requests", "Its number of containers"],
          answer: 2,
          why: "The scheduler reserves capacity by requests, so nodes fill according to requests even if usage is much lower. That is why inflated requests are the main source of waste."
        },
        {
          q: "Which change reduces NAT gateway charges for traffic from private subnets to S3?",
          options: ["Add a VPC gateway endpoint for S3", "Move S3 data to Glacier", "Use larger NAT gateways", "Enable S3 versioning"],
          answer: 0,
          why: "A gateway endpoint routes S3 traffic privately without passing through the NAT gateway, and gateway endpoints have no hourly or per-GB charge."
        },
        {
          q: "What is the difference between showback and chargeback?",
          options: ["Showback is for spot, chargeback for on-demand", "There is no difference", "Chargeback only reports cost", "Showback reports cost to teams; chargeback actually charges it to their budgets"],
          answer: 3,
          why: "Showback creates visibility and accountability; chargeback moves real money between budgets. Most organisations start with showback."
        }
      ]
    },
    {
      id: "devops-interview-playbook",
      title: "The DevOps interview playbook",
      mins: 80,
      summary: "Know what each DevOps, SRE and platform interview round is testing and how to score in it. You will practise a structure for live troubleshooting, system and platform design, scripting and behavioural questions, learn to narrate an incident clearly, and finish with a revision checklist.",
      sections: [
        {
          h: "The loop and what each round tests",
          p: [
            "Most DevOps and SRE loops have four to six rounds. Each round tests something specific, and knowing what that is tells you what to show. Ask the recruiter for the round list and the format of each; they will usually tell you, and it is a normal question."
          ],
          list: [
            "Recruiter screen: motivation, level, salary range, logistics. Have a 60-second story of who you are and why this role.",
            "Technical screen: rapid questions on Linux, networking, containers, cloud and CI/CD, or a short practical. Tests breadth and that your CV is true.",
            "Live troubleshooting: a broken box, cluster or scenario. Tests method under pressure more than the specific fix.",
            "System or platform design: design a CI/CD platform, a multi-region deployment, a logging pipeline, a Kubernetes platform. Tests trade-offs and operational thinking.",
            "Coding or scripting: a Bash or Python task such as parsing logs, calling an API, or automating a task. Tests that you can automate cleanly, not algorithm puzzles (usually).",
            "Behavioural: past incidents, conflicts, ownership, influence. Tests whether people want you on call with them."
          ]
        },
        {
          h: "Live troubleshooting: narrate a method",
          p: [
            "The interviewer cannot see inside your head, so think out loud. A silent candidate who finds the fix often scores below a talkative one who follows a clear method and gets most of the way there. State your hypothesis, the command that tests it, and what the result means.",
            "Use a consistent path. Clarify the symptom and scope: what is broken, for whom, since when, what changed. Then go outside-in or layer by layer: DNS, network, load balancer, host resources, process, application logs, dependencies. Check the cheap and likely things first. Mitigate before root-causing if it is a production scenario."
          ],
          code: {
            lang: "bash",
            src: [
              "# A first-five-minutes checklist on a misbehaving Linux host",
              "uptime                          # load averages vs CPU count",
              "df -h; df -i                    # disk space and inodes",
              "free -m                         # memory and swap",
              "dmesg -T | tail -30             # OOM kills, disk errors",
              "systemctl --failed              # failed units",
              "journalctl -u myapp --since '15 min ago' | tail -50",
              "ss -tulpn                       # what is listening on which port",
              "curl -sv http://localhost:8080/health",
              "# Kubernetes equivalent",
              "kubectl get pods -A | grep -v Running",
              "kubectl describe pod POD | tail -30   # events: probes, OOM, pull errors",
              "kubectl logs POD --previous           # logs from the crashed container",
              "kubectl get events --sort-by=.lastTimestamp | tail -20"
            ]
          }
        },
        {
          h: "System and platform design: a repeatable structure",
          p: [
            "Spend the first five minutes on requirements. Ask about scale (requests per second, number of services or teams), availability targets, latency, compliance, budget, and the team's existing stack. Write numbers down. Then sketch a high-level design, go deep on the two or three components that matter most, and finish with failure modes, security, cost and how you would evolve it.",
            "DevOps design questions reward operational thinking. Say how it is deployed, how it is monitored, how it fails, how it is rolled back, who is on call and how much it costs. Name trade-offs explicitly: 'a managed Kubernetes service costs more per node but removes control-plane toil, which matters for a team of three'."
          ],
          list: [
            "1. Requirements and constraints (functional, non-functional, numbers).",
            "2. High-level diagram: traffic flow, compute, data, CI/CD path.",
            "3. Deep dives: the riskiest or most interesting components.",
            "4. Reliability: failure modes, redundancy, backups, DR targets (RPO/RTO).",
            "5. Security: identity, secrets, network boundaries, supply chain.",
            "6. Operations: observability, alerting, on-call, cost, evolution."
          ]
        },
        {
          h: "Coding and scripting rounds",
          p: [
            "Expect practical tasks: count HTTP status codes from an access log, find the top IPs, check a list of URLs and report failures, rotate files, call a REST API with retries, or parse JSON from kubectl. Pick the language you are fastest in; Python is safest for anything beyond a pipeline, Bash is fine for short text processing.",
            "Write production-shaped code: handle errors, use set -euo pipefail in Bash, quote variables, add a usage message, and avoid parsing ls output. Talk through edge cases such as empty input, malformed lines and large files you should stream rather than load. Test with a tiny sample before claiming it works."
          ],
          code: {
            lang: "bash",
            src: [
              "#!/usr/bin/env bash",
              "# Top 5 client IPs that received 5xx responses in an nginx access log",
              "set -euo pipefail",
              "log=\"${1:?usage: $0 ACCESS_LOG}\"",
              "awk '$9 ~ /^5[0-9][0-9]$/ { print $1 }' \"$log\" \\",
              "  | sort | uniq -c | sort -rn | head -5"
            ]
          }
        },
        {
          h: "Behavioural and incident stories",
          p: [
            "Prepare six to eight stories you can adapt: a major incident you handled, a time you automated away toil, a disagreement with a developer or manager, a mistake you made, a project you led end to end, and a time you improved reliability or cost with numbers. Use STAR (Situation, Task, Action, Result) but spend most of the time on Action and Result, and say 'I' for what you did.",
            "When you talk through an incident, follow the shape of a good postmortem. Impact first: who was affected, how badly, for how long. Then detection: how you found out. Then mitigation: what you did to stop the bleeding and why that first. Then root cause and contributing factors, without blaming individuals. Finish with follow-up actions and what changed afterwards. Interviewers listen for calm prioritisation, communication and learning."
          ],
          list: [
            "Bad: 'We had an outage, I fixed the config.'",
            "Good: 'Checkout errors hit 30 percent for 18 minutes after a config push. Alerts fired on error rate; I was incident commander. I rolled back the config first, which restored service in 4 minutes, then we found a missing validation step. We added schema checks in CI and a canary for config changes; no repeat in 9 months.'"
          ]
        },
        {
          h: "Revision checklist",
          p: [
            "Use this as a final pass in the week before interviews. If you cannot explain a line out loud in two minutes, revisit that lesson."
          ],
          list: [
            "Linux: processes and signals, systemd, permissions, disk and inodes, load average, reading logs with journalctl.",
            "Networking: what happens when you type a URL, DNS records and TTLs, TCP handshake, TLS, HTTP status codes, subnets and CIDR.",
            "Containers: namespaces and cgroups, layers, multi-stage builds, exit code 137, non-root images.",
            "Kubernetes: pod lifecycle, Deployments and Services, probes, requests and limits, CrashLoopBackOff, ingress, RBAC.",
            "IaC: Terraform state, locking, plan and apply, modules, drift, importing resources.",
            "CI/CD: pipeline stages, build once promote many, OIDC, environments, rollback.",
            "Release: rolling, blue/green, canary, feature flags, expand and contract.",
            "Observability: metrics, logs, traces, SLIs, SLOs and error budgets, alerting on symptoms.",
            "Cloud: IAM least privilege, VPC design, managed vs self-hosted trade-offs, cost drivers.",
            "Stories: 6 to 8 STAR stories with numbers, one strong incident narrative, and three questions to ask each interviewer."
          ]
        }
      ],
      cheats: [
        ["STAR", "Situation, Task, Action, Result: structure for behavioural answers"],
        ["Clarify, hypothesise, test, conclude", "Narration loop for live troubleshooting"],
        ["Impact, detection, mitigation, cause, actions", "Order for telling an incident story"],
        ["Mitigate before root cause", "Restore service first, investigate after"],
        ["RPO / RTO", "Max acceptable data loss / max acceptable downtime"],
        ["SLI / SLO / error budget", "Measured signal / target / allowed unreliability"],
        ["set -euo pipefail", "Bash safety: exit on error, unset vars, and pipeline failures"],
        ["kubectl logs --previous", "Logs from the last crashed container instance"],
        ["dmesg -T | grep -i oom", "Find kernel OOM kills on a host"],
        ["Questions to ask", "On-call load, deploy frequency, biggest reliability pain, how success is measured"]
      ],
      lab: {
        goal: "Run a full mock interview loop on yourself with a recorded troubleshooting round, a timed design round, a scripting task and two behavioural stories, then score and improve them.",
        steps: [
          "Break something on purpose for practice: on a kind cluster deploy an app with a wrong image tag, a failing readiness probe and a memory limit too low. Ask a friend to do it if you can so you do not know the faults.",
          "Record a 20-minute screen session where you diagnose it out loud using kubectl get, describe, logs --previous and events. Watch it back and note silent gaps over 30 seconds.",
          "Set a 45-minute timer and design 'a CI/CD platform for 50 microservices on Kubernetes' on paper using the six-step structure. Write requirements with numbers first.",
          "Solve a scripting task in 20 minutes: from an nginx access log, print status-code counts and the top 5 paths by 5xx errors. Test on a 20-line sample you create.",
          "Write two STAR stories (one incident, one conflict) with a measurable result each. Say them aloud and trim each to under 3 minutes.",
          "Score each round from 1 to 4 on method, communication and correctness, then redo the weakest round two days later."
        ],
        check: "You have a recording with no long silent gaps, a one-page design with explicit numbers and trade-offs, a working script tested on sample data, and two timed stories that end with a concrete result."
      },
      interview: [
        {
          q: "Tell me about a time you handled a production incident.",
          a: "A strong answer is structured like a postmortem. Open with impact in numbers: what broke, for whom, for how long. Explain how it was detected and your role, then the mitigation and why you chose it first, usually a rollback or failover over live debugging. Then the root cause and contributing factors without blaming people, and finish with the follow-up actions that stopped it recurring and how you know they worked. Keep it to three minutes and say 'I' for your actions."
        },
        {
          q: "A website is slow. How do you troubleshoot it?",
          a: "I start by clarifying: slow for everyone or some users, all pages or some, since when, and what changed recently. Then I check the dashboards for latency by endpoint, error rates and saturation on each tier. I go layer by layer: DNS and CDN, load balancer metrics, app host CPU, memory, disk and network, application logs and traces to see which span is slow, then the database for slow queries, locks or connection pool exhaustion. If a recent deploy correlates, I roll back first. I narrate each hypothesis and the command or metric that tests it."
        },
        {
          q: "Design a logging platform for 200 services producing 5 TB of logs per day.",
          a: "I would clarify retention, query patterns, compliance and budget first. A typical design ships logs with an agent such as Fluent Bit or the OpenTelemetry Collector on each node, buffers through Kafka or a managed stream to absorb spikes, and writes to a store chosen by query needs: Loki on object storage for cheap label-based search, or OpenSearch for full-text at higher cost. Hot data stays searchable for about 7 to 14 days and older data moves to object storage with lifecycle rules. I would enforce structured JSON logs, drop or sample noisy debug logs at the agent, and set per-team quotas because cost scales with volume. Failure modes to cover are agent backpressure, the buffer filling, and the store falling behind, each with its own alerts."
        },
        {
          q: "What questions do you ask at the end of an interview?",
          a: "Ask questions that show you think like an operator and that help you decide. Good ones: how often do you deploy and how long does it take, what does on-call look like and how many pages per week, what was the last major incident and what changed afterwards, how is platform work prioritised against feature requests, and what would make someone successful in this role in the first six months. Avoid questions answered on the website."
        },
        {
          q: "How do you approach a question you do not know the answer to?",
          a: "Say so plainly, then reason from what you do know. For example: I have not used that service, but if it works like X, I would expect Y, and I would verify by Z. Interviewers value honesty and reasoning over bluffing, and bluffing is easy to detect with one follow-up question. It also mirrors real work, where you often operate systems you only partly know."
        }
      ],
      quiz: [
        {
          q: "In a live troubleshooting round, what matters most to most interviewers?",
          options: ["Finding the fix as fast as possible in silence", "Knowing every command flag", "A clear, narrated method with hypotheses and tests", "Avoiding asking questions"],
          answer: 2,
          why: "Interviewers assess how you think under pressure. Narrating a structured method scores well even if you do not reach the final fix."
        },
        {
          q: "During a production incident in a scenario question, what should come first?",
          options: ["Writing the postmortem", "Mitigating impact, for example rolling back", "Finding the person who caused it", "Root-causing the bug in the code"],
          answer: 1,
          why: "Restoring service limits user impact. Root cause analysis follows once the bleeding has stopped, and blame is never the goal."
        },
        {
          q: "What should you do in the first minutes of a system design round?",
          options: ["Clarify requirements and get numbers", "Draw the database schema", "Choose a cloud provider", "Start writing Terraform"],
          answer: 0,
          why: "Requirements and scale numbers drive every later choice. Jumping into components without them leads to designs that fit the wrong problem."
        },
        {
          q: "In a behavioural answer using STAR, where should most of the time go?",
          options: ["Situation", "Task", "Describing the team", "Action and Result"],
          answer: 3,
          why: "The interviewer wants to know what you did and what came of it. Keep the setup short and spend the time on your actions and measurable results."
        }
      ]
    },
    {
      id: "portfolio-projects",
      title: "Portfolio projects that get interviews",
      mins: 60,
      summary: "Pick and scope portfolio projects that prove real DevOps skills to a hiring manager in under two minutes. You will get six concrete project briefs with what each one demonstrates, a README template that sells the work, and a way to present projects in interviews.",
      sections: [
        {
          h: "What makes a portfolio project worth building",
          p: [
            "Hiring managers skim. They want evidence that you can automate, operate and reason about trade-offs, not that you followed a tutorial. A strong project is end to end (code to running system), reproducible by someone else with one or two commands, observable, secure by default, and honestly documented including what you would do differently.",
            "Two finished, polished projects beat ten half-done ones. Each project should prove a distinct skill set, so together they cover the job description. Keep cloud costs near zero by using kind, k3d or minikube locally and tearing down cloud resources with terraform destroy; mention the cost in the README, because it shows FinOps awareness."
          ]
        },
        {
          h: "Six project briefs",
          p: [
            "Each brief lists the scope and what it proves. Pick two or three that match the roles you want, then extend one as your flagship."
          ],
          list: [
            "1. Containerised app with a full CI/CD pipeline. Scope: a small API with a database, a multi-stage non-root Dockerfile, GitHub Actions with test matrix, image scanning, SBOM and signing, push to GHCR, and deploy to a kind or cloud cluster through a protected environment. Proves: containers, CI/CD, supply-chain security.",
            "2. Terraform-built cloud foundation. Scope: reusable modules for a VPC with public and private subnets, an EKS or ECS cluster or a small VM fleet behind a load balancer, remote state with locking, OIDC for CI, and plan output posted on pull requests. Proves: IaC, networking, IAM, team workflows.",
            "3. GitOps Kubernetes platform. Scope: a kind cluster bootstrapped with Argo CD or Flux managing ingress-nginx, cert-manager, external-secrets and two apps via Helm or Kustomize across dev and prod overlays, with a canary via Argo Rollouts. Proves: Kubernetes, GitOps, release strategies.",
            "4. Observability stack with SLOs. Scope: kube-prometheus-stack, Loki and Tempo or the OpenTelemetry Collector, an instrumented app, a Grafana dashboard, an SLO with burn-rate alerts, and a runbook per alert. Proves: monitoring, alert design, SRE thinking.",
            "5. Chaos and incident drill. Scope: inject failures (kill pods, add latency, fill disk) with Chaos Mesh or simple scripts against project 3 or 4, then write two blameless postmortems with timelines and fixes you implemented. Proves: troubleshooting, reliability, communication.",
            "6. Internal tool or automation. Scope: a Python or Go CLI or small service that solves an ops problem, such as finding unattached volumes and untagged resources across accounts, or a Slack-driven deploy bot, with tests, packaging and a release workflow. Proves: coding, automation, cost or developer-experience focus."
          ]
        },
        {
          h: "A README that sells the work",
          p: [
            "The README is the project for most readers. Put the most important information at the top: what it is, an architecture diagram, and how to run it. Show decisions and trade-offs, because that is what separates you from tutorial copies.",
            "Include proof: screenshots of the dashboard, a GIF of a canary rollout, a CI badge, a link to a successful pipeline run. Be honest in a 'Limitations and next steps' section; interviewers respect candour and it gives them good questions to ask you."
          ],
          code: {
            lang: "markdown",
            src: [
              "# checkout-platform",
              "One-line pitch: GitOps Kubernetes platform with canary releases and SLO alerting.",
              "",
              "## Architecture",
              "(diagram image: traffic flow, CI/CD path, cluster components)",
              "",
              "## Quick start",
              "make up      # creates kind cluster, installs Argo CD, deploys apps",
              "make demo    # triggers a canary rollout and opens Grafana",
              "make down    # tears everything down",
              "",
              "## Design decisions",
              "- Argo CD over Flux because ... (trade-off)",
              "- Loki over OpenSearch because ... (cost vs query power)",
              "",
              "## Security",
              "Non-root images, signed with cosign, OIDC for CI, no static keys.",
              "",
              "## Cost",
              "Runs free locally. Cloud variant: about 3 USD per day; destroy after use.",
              "",
              "## Limitations and next steps",
              "- Single cluster; multi-region would need ..."
            ]
          }
        },
        {
          h: "Presenting a project in an interview",
          p: [
            "Prepare a two-minute version and a ten-minute version. The two-minute version: the problem, the architecture in one sentence, two interesting decisions, one thing that went wrong and how you fixed it, and the result. The ten-minute version adds a walkthrough of the diagram and code, ready to share on screen.",
            "Expect deep follow-ups: why this tool and not that one, how would it scale to 100 services, what happens if this component dies, how would you secure it for production. Practise answering these. The best signal you can send is that you understand the limits of your own design.",
            "Put projects on your CV with outcomes, not tool lists. 'Built a GitOps platform on Kubernetes with automated canary analysis that rolls back on a 1 percent error-rate breach' beats 'Used Kubernetes, Argo CD, Prometheus'."
          ]
        },
        {
          h: "Common mistakes to avoid",
          p: [
            "Most portfolio projects fail for the same few reasons. Check yours against this list before sharing the link."
          ],
          list: [
            "Committed secrets or cloud keys in git history. Scan with gitleaks and rotate anything that leaked.",
            "Only works on your machine: hard-coded paths, missing prerequisites, no Makefile or script.",
            "Tutorial clone with renamed variables and no original decisions.",
            "No tests, no CI badge, failing latest pipeline run.",
            "Huge cloud bill or resources left running; always document teardown.",
            "README that lists tools but never explains why they were chosen."
          ]
        }
      ],
      cheats: [
        ["make up / make down", "One-command setup and teardown that reviewers can run"],
        ["kind / k3d / minikube", "Free local Kubernetes for demos"],
        ["terraform destroy", "Tear down cloud resources after a demo to avoid cost"],
        ["gitleaks detect", "Scan the repo and history for committed secrets"],
        ["CI status badge", "Shows the pipeline is green at a glance"],
        ["Architecture diagram", "The first thing a reviewer looks at after the pitch"],
        ["Design decisions section", "Where you show trade-off thinking"],
        ["Limitations and next steps", "Honest gaps that invite good interview questions"],
        ["Two-minute pitch", "Problem, architecture, two decisions, one failure, result"],
        ["Outcome-based CV bullet", "What you built and the measurable effect, not a tool list"]
      ],
      lab: {
        goal: "Ship one flagship portfolio project to a public GitHub repo that a stranger can run locally in under 15 minutes, with a README that explains the design and trade-offs.",
        steps: [
          "Choose one brief from the six that best matches your target role and write a one-paragraph scope with a clear 'done' definition.",
          "Create the repo with a Makefile exposing make up, make demo, make test and make down, and confirm each works from a fresh clone.",
          "Add a GitHub Actions workflow that lints, tests and builds on every push; add the status badge to the README.",
          "Run gitleaks detect --source . and trivy fs . and fix findings before going public.",
          "Write the README with pitch, diagram, quick start, design decisions, security, cost and limitations sections.",
          "Ask a friend to follow the README from scratch on their machine; fix every point where they got stuck.",
          "Write and rehearse your two-minute pitch, and add a one-line outcome bullet for the project to your CV."
        ],
        check: "A person who has never seen the project runs it from a fresh clone using only the README, the CI badge is green, secret and vulnerability scans are clean, and you can pitch it in two minutes."
      },
      interview: [
        {
          q: "Walk me through a project you are proud of.",
          a: "Give the two-minute version: the problem it solves, the architecture in one sentence, two decisions you made and why, something that broke and how you fixed it, and the result. For example, a GitOps platform where Argo Rollouts aborts a canary on error-rate breaches, chosen over manual blue/green because it limits blast radius automatically. Then offer to go deeper on any part. Avoid listing tools without reasons."
        },
        {
          q: "Why did you choose that tool over the alternatives?",
          a: "Answer with criteria, not preference. Name what you compared, the requirements that mattered, and the trade-off you accepted. For example, I chose Loki over OpenSearch because my queries were label-based and cost mattered more than full-text search, accepting slower ad-hoc searches. Then say when you would choose differently, which shows you understand the context rather than defending a favourite."
        },
        {
          q: "How would your project need to change to run in production for a real company?",
          a: "This tests whether you understand the gap between a demo and production. Talk about high availability across zones, managed control planes, real secret management, backup and restore with tested DR, multi-environment promotion, RBAC and SSO, policy enforcement, cost controls, on-call with runbooks and SLOs, and compliance logging. Prioritise: name the two or three changes you would make first and why."
        },
        {
          q: "You have no professional DevOps experience. Why should we hire you?",
          a: "Point to evidence that maps to the job. Show projects that do the actual work of the role end to end, explain the decisions and failures you handled, and connect transferable experience such as support, sysadmin or development work to operational skills. Show how you learn: what you built, what broke and how you debugged it. Be specific and confident without overstating."
        }
      ],
      quiz: [
        {
          q: "Which is the strongest signal in a portfolio project README?",
          options: ["A long list of tools used", "A design decisions section explaining trade-offs", "The number of commits", "A large codebase"],
          answer: 1,
          why: "Trade-off reasoning separates original work from tutorial copies and is exactly what interviewers probe."
        },
        {
          q: "What is the best way to keep demo projects cheap?",
          options: ["Use the largest instances so demos are fast", "Leave resources running so reviewers can see them", "Run locally with kind or k3d and destroy cloud resources after use", "Avoid documenting cost"],
          answer: 2,
          why: "Local clusters are free, and destroying cloud resources after demos avoids surprise bills. Documenting cost also shows FinOps awareness."
        },
        {
          q: "Before making a project repository public, what should you always run?",
          options: ["A secret scan such as gitleaks over the full history", "terraform apply", "docker system prune", "A load test"],
          answer: 0,
          why: "Secrets committed anywhere in history stay readable after deletion. Scan the full history and rotate anything found."
        },
        {
          q: "Which CV bullet is strongest?",
          options: ["Used Kubernetes, Argo CD, Prometheus", "Worked on DevOps projects", "Learned GitOps", "Built a GitOps platform whose canary rollouts auto-revert on a 1 percent error-rate breach"],
          answer: 3,
          why: "It states what was built and a concrete, measurable behaviour. Tool lists and vague claims say little about ability."
        }
      ]
    }
  ]
});
