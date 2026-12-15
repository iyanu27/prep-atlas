// Capstone projects for after the six modules. Video IDs verified via YouTube oEmbed on 2026-12-15.
window.DEVOPS_PROJECTS = [
  {
    id: "cap-ship-app",
    title: "Ship a three-tier app to AWS with CI/CD",
    level: "Start here",
    time: "2 to 3 weekends",
    modules: ["m1", "m2", "m3"],
    pitch: "Take a small web app (frontend, API, Postgres), containerize it, and build a pipeline that tests, scans, builds and deploys it to AWS on every merge to main, with the infrastructure in Terraform.",
    why: [
      "This is the job in miniature. Almost every DevOps interview asks you to walk through how code gets from a laptop to production, and you'll be describing something you built.",
      "It touches Linux, Docker, Git, CI/CD, IAM, networking and Terraform together, which shows you can connect tools rather than just list them.",
      "Using OIDC instead of long-lived AWS keys is a detail interviewers notice. It shows you think about security by default."
    ],
    stack: ["Docker and Docker Compose", "GitHub Actions", "Terraform", "AWS: VPC, ECR, ECS Fargate, ALB, RDS Postgres, Secrets Manager, CloudWatch"],
    arch: [
      "GitHub repo with app code, Dockerfiles, Terraform and workflows in one place",
      "GitHub Actions: lint and test, build images, scan with Trivy, push to ECR, deploy to ECS",
      "AWS: VPC with public subnets (ALB) and private subnets (ECS tasks, RDS)",
      "Secrets in Secrets Manager, injected into the ECS task definition",
      "Logs and basic alarms in CloudWatch"
    ],
    steps: [
      { h: "Pick an app and run it locally", p: ["Use any small app with a frontend, an API and a database. A to-do app or URL shortener is fine. What matters is the plumbing, not the features. Write a Docker Compose file so one command brings up the whole stack locally."], code: { lang: "bash", src: ["docker compose up --build", "curl -s localhost:8080/healthz   # API health endpoint you add", "docker compose down -v"] } },
      { h: "Write production Dockerfiles", p: ["Use multi-stage builds, a slim or distroless base image, a non-root user, and a .dockerignore. Add a HEALTHCHECK or a /healthz endpoint that the load balancer can use. Aim for images under 200 MB."] },
      { h: "Build the network and data layer with Terraform", p: ["Create a VPC with two public and two private subnets across two AZs. Add the ALB, an ECR repository per image, RDS Postgres in the private subnets and security groups that only allow ALB to tasks and tasks to the database. Store Terraform state in S3 with a DynamoDB lock table, or S3 native locking."], code: { lang: "bash", src: ["cd infra", "terraform init", "terraform plan -out tf.plan", "terraform apply tf.plan"] } },
      { h: "Add the ECS service", p: ["Define an ECS cluster, task definitions and services on Fargate behind the ALB. Pull the database password from Secrets Manager in the task definition rather than putting it in an environment variable in plain text. Turn on the deployment circuit breaker so a bad release rolls back on its own."] },
      { h: "Connect GitHub Actions to AWS with OIDC", p: ["Create an IAM OIDC provider for token.actions.githubusercontent.com and a role that only your repo's main branch can assume. Give it the smallest set of permissions it needs: push to ECR and update the ECS service."], code: { lang: "yaml", src: ["permissions:", "  id-token: write", "  contents: read", "steps:", "  - uses: actions/checkout@v4", "  - uses: aws-actions/configure-aws-credentials@v4", "    with:", "      role-to-assume: arn:aws:iam::123456789012:role/gha-deploy", "      aws-region: eu-west-1"] } },
      { h: "Write the pipeline", p: ["On pull requests, run lint, unit tests and a Trivy scan, and fail on critical vulnerabilities. On merge to main, build and push images tagged with the commit SHA, then update the ECS service and wait for it to become stable. Add a separate workflow that runs terraform plan on infrastructure changes and posts the plan to the PR."] },
      { h: "Add observability and a rollback", p: ["Send container logs to CloudWatch Logs. Create alarms on ALB 5xx rate and target response time. Practise a rollback by deploying a deliberately broken image and watching the circuit breaker restore the previous version."] },
      { h: "Document it", p: ["Write a README with an architecture diagram, how to run it locally, how a change reaches production and what you'd do next. Then run terraform destroy so you stop paying."] }
    ],
    free: "Most of it is free-tier friendly if you destroy it the same day. The ALB, NAT gateway and RDS cost money by the hour, so build, test, screenshot and destroy. For a $0 version, deploy to a local kind cluster or a single free-tier EC2 instance running Docker Compose, and keep the same pipeline.",
    done: [
      "A merge to main deploys automatically with no manual steps",
      "No AWS access keys stored in GitHub: OIDC only",
      "A pull request with a critical CVE in the image fails the pipeline",
      "A broken deploy rolls back on its own",
      "terraform destroy then terraform apply rebuilds everything",
      "README with a diagram and a short \"how a change reaches prod\" section"
    ],
    stretch: ["Blue/green deploys with CodeDeploy", "Preview environments per pull request", "Database migrations run as a one-off ECS task before the new version takes traffic"],
    videos: [
      { y: "R8_veQiYBjI", t: "GitHub Actions Tutorial: Basic Concepts and CI/CD Pipeline with Docker", c: "TechWorld with Nana", w: "Watch before the pipeline step." },
      { y: "SLB_c_ayRMo", t: "Terraform Course: Automate your AWS Cloud Infrastructure", c: "freeCodeCamp.org", w: "Builds a VPC and compute on AWS with Terraform, the same foundation you need here." },
      { y: "g2JOHLHh4rI", t: "AWS VPC Beginner to Pro", c: "freeCodeCamp.org", w: "If the subnet and routing design feels shaky, watch this before writing the network code." }
    ]
  },
  {
    id: "cap-gitops-platform",
    title: "Kubernetes platform with GitOps and environment promotion",
    level: "Core",
    time: "3 to 4 weekends",
    modules: ["m3", "m4"],
    pitch: "Provision a Kubernetes cluster with Terraform, bootstrap Argo CD, and run two or three services through dev, staging and prod purely through Git, with Helm charts, ingress with TLS and autoscaling.",
    why: [
      "Kubernetes plus GitOps is the most asked-for skill set in DevOps and platform job ads right now.",
      "Promotion between environments through pull requests is a design question in many interviews. Building it gives you a concrete answer with real trade-offs.",
      "It shows you understand the difference between CI (build an artifact) and CD (reconcile the cluster to what Git says)."
    ],
    stack: ["Terraform", "Amazon EKS or a local kind cluster", "Helm", "Argo CD (app-of-apps or ApplicationSets)", "ingress-nginx or Gateway API", "cert-manager", "GitHub Actions"],
    arch: [
      "App repos: code, Dockerfile, CI that builds and pushes an image and opens a PR to the config repo",
      "Config repo: Helm values per environment (dev, staging, prod) and Argo CD Application definitions",
      "Cluster: Argo CD watches the config repo and syncs each environment namespace",
      "Ingress with cert-manager issuing TLS certificates, HPA on each service, PodDisruptionBudgets"
    ],
    steps: [
      { h: "Create the cluster", p: ["For the cloud path, use the community terraform-aws-modules VPC and EKS modules with managed node groups. For the free path, create a kind cluster with an ingress-ready config. Either way, keep the cluster definition in code."], code: { lang: "bash", src: ["kind create cluster --name platform --config kind.yaml", "kubectl cluster-info", "kubectl get nodes"] } },
      { h: "Package the services with Helm", p: ["Write one chart per service, or a shared library chart. Template the Deployment, Service, Ingress, HPA and PDB. Set resource requests and limits, readiness and liveness probes, and run as non-root."] },
      { h: "Bootstrap Argo CD", p: ["Install Argo CD with Helm, then create a single root Application that points at the config repo (app-of-apps). From then on, every change goes through Git, including Argo CD's own config."], code: { lang: "bash", src: ["helm repo add argo https://argoproj.github.io/argo-helm", "helm install argocd argo/argo-cd -n argocd --create-namespace", "kubectl apply -f bootstrap/root-app.yaml"] } },
      { h: "Set up environments", p: ["Use one namespace per environment, or one cluster per environment if you have budget. Keep a values file per environment. Turn on automated sync with self-heal for dev, and use manual sync or sync windows for prod."] },
      { h: "Automate promotion", p: ["CI builds an image tagged with the commit SHA and opens a PR that bumps the dev values file. Promoting to staging and prod is another PR that copies the same tag forward. Make prod require an approval."] },
      { h: "Add ingress, TLS and autoscaling", p: ["Install an ingress controller and cert-manager. Locally, use a self-signed ClusterIssuer. In the cloud, use Let's Encrypt with a real domain. Load test with k6 or hey and watch the HPA scale out."], code: { lang: "bash", src: ["kubectl get hpa -n prod -w", "hey -z 2m -c 50 https://shop.example.test/"] } },
      { h: "Break it on purpose", p: ["Delete a Deployment by hand and watch Argo CD put it back. Push a bad image tag and practise rolling back with a Git revert. Write down what you saw."] }
    ],
    free: "Everything runs on a laptop with kind, which needs about 8 GB of RAM to be comfortable. EKS costs about $0.10 an hour for the control plane plus nodes, so only use it for a final run and screenshots, then terraform destroy.",
    done: [
      "The cluster and everything on it can be rebuilt from Git with two commands",
      "No kubectl apply by hand after bootstrap: all changes go through pull requests",
      "Promoting the same image from dev to prod is a pull request",
      "A manual change in the cluster is reverted by Argo CD",
      "The HPA scales a service out under load and back in afterwards",
      "README with a diagram of the repo layout and the promotion flow"
    ],
    stretch: ["ApplicationSets that generate an environment per pull request", "Sealed Secrets or External Secrets Operator for secrets in GitOps", "Argo Rollouts for canary releases with automated analysis"],
    videos: [
      { y: "MeU5_k9ssrs", t: "ArgoCD Tutorial for Beginners: GitOps CD for Kubernetes", c: "TechWorld with Nana", w: "Watch before bootstrapping Argo CD." },
      { y: "c_a5e2Dnxkk", t: "End-to-end GitOps With Terraform and ArgoCD For EKS", c: "Tech Tutorials with Piyush", w: "A full walkthrough of the cloud version of this project on EKS." },
      { y: "TZuNSMTWAcY", t: "GitOps CI/CD Pipeline with GitHub Actions, ArgoCD and Kubernetes", c: "iQuant", w: "Shows the CI-opens-a-PR, CD-syncs-it flow end to end." },
      { y: "-ykwb1d0DXU", t: "What is Helm in Kubernetes?", c: "TechWorld with Nana", w: "A refresher before writing the charts." }
    ]
  },
  {
    id: "cap-observability",
    title: "Observability stack with SLOs, alerts and runbooks",
    level: "Core",
    time: "2 weekends",
    modules: ["m4", "m5"],
    pitch: "Instrument a service with metrics, logs and traces. Define two SLOs, alert on error-budget burn rate, route alerts to a chat channel, write runbooks, and run a game day that proves the alerts fire and the runbooks work.",
    why: [
      "SRE and DevOps interviews always ask \"how would you know it's broken?\" This project lets you answer with dashboards and alerts you built.",
      "Burn-rate alerting on SLOs is a senior-level skill. Most candidates can only describe CPU alerts.",
      "Runbooks and a game day show you think about the humans on call, not just the tooling."
    ],
    stack: ["Prometheus (kube-prometheus-stack)", "Grafana", "Loki for logs", "OpenTelemetry Collector and Tempo or Jaeger for traces", "Alertmanager to Slack or Discord", "k6 for load"],
    arch: [
      "The demo service exposes /metrics and sends traces over OTLP to an OpenTelemetry Collector",
      "Prometheus scrapes metrics. Loki collects logs. Tempo stores traces.",
      "Grafana shows a RED dashboard (rate, errors, duration) and links metrics to logs and traces",
      "Prometheus rules compute SLIs and multi-window burn-rate alerts, and Alertmanager routes them to chat"
    ],
    steps: [
      { h: "Install the stack", p: ["On a kind cluster, install kube-prometheus-stack, Loki and Tempo with Helm. Or run them all in Docker Compose if you prefer to skip Kubernetes for this one."], code: { lang: "bash", src: ["helm repo add prometheus-community https://prometheus-community.github.io/helm-charts", "helm install mon prometheus-community/kube-prometheus-stack -n monitoring --create-namespace", "kubectl -n monitoring port-forward svc/mon-grafana 3000:80"] } },
      { h: "Instrument the service", p: ["Add a request counter labelled by route and status code, and a latency histogram. Add structured JSON logs with a trace ID on each line. Use the OpenTelemetry SDK for traces. Keep label cardinality low: no user IDs in labels."] },
      { h: "Define SLIs and SLOs", p: ["For example, availability is 99.5% of requests returning a non-5xx response over 30 days, and latency is 95% of requests under 300 ms. Write recording rules for the SLI ratios over 5m, 30m, 1h and 6h windows."] },
      { h: "Alert on burn rate, not thresholds", p: ["Use multi-window, multi-burn-rate alerts. Page when you'd burn 2% of the monthly budget in an hour, and open a ticket when you'd burn 10% in three days. Route pages and tickets to different channels."], code: { lang: "yaml", src: ["- alert: AvailabilityFastBurn", "  expr: |", "    (1 - sli:availability:ratio_rate1h) > (14.4 * 0.005)", "    and", "    (1 - sli:availability:ratio_rate5m) > (14.4 * 0.005)", "  labels: { severity: page }", "  annotations:", "    runbook_url: https://github.com/you/platform/blob/main/runbooks/availability.md"] } },
      { h: "Write runbooks", p: ["One runbook per alert: what it means, the dashboards to open, the first three commands to run, how to mitigate, and when to escalate. Link each alert to its runbook."] },
      { h: "Run a game day", p: ["Inject failure: make 20% of requests return 500, add 500 ms latency, or kill the database pod. Use k6 to generate steady traffic. Check that the right alert fires within minutes, that the runbook leads to the fix, and write a short blameless postmortem."] }
    ],
    free: "Runs entirely on a laptop with kind or Docker Compose, and Grafana Cloud's free tier works as an alternative backend. Use a free Slack workspace or a Discord webhook for alerts.",
    done: [
      "A Grafana dashboard shows rate, errors and latency for the service",
      "From a slow request on the dashboard you can jump to its trace and logs",
      "Two SLOs with burn-rate alerts, tested with injected failures",
      "Every alert links to a runbook",
      "A game-day write-up with a timeline and follow-up actions"
    ],
    stretch: ["Sloth or Pyrra to generate SLO rules", "Synthetic checks with the Blackbox exporter", "An error-budget policy document agreed with a pretend product owner"],
    videos: [
      { y: "h4Sl21AKiDg", t: "How Prometheus Monitoring Works", c: "TechWorld with Nana", w: "Watch before installing the stack." },
      { y: "kAVBNgsrtik", t: "Prometheus and Grafana: Docker Compose Monitoring Tutorial", c: "Rayan Slim", w: "The quickest way to get the stack running locally." },
      { y: "r8UvWSX3KA8", t: "OpenTelemetry Course: Understand Software Performance", c: "freeCodeCamp.org", w: "Use it alongside the instrumentation step." },
      { y: "tEylFyxbDLE", t: "SLIs, SLOs, SLAs, oh my!", c: "Google Cloud Tech", w: "Rewatch before you pick your SLO targets." }
    ]
  },
  {
    id: "cap-devsecops",
    title: "Secure software supply chain pipeline",
    level: "Advanced",
    time: "2 weekends",
    modules: ["m2", "m4", "m5"],
    pitch: "Harden a CI/CD pipeline end to end: secret scanning, SAST, dependency scanning, image and IaC scanning, an SBOM, image signing, and a cluster admission policy that only runs signed images from your registry.",
    why: [
      "Supply-chain attacks made this a board-level topic, and DevSecOps questions now come up in most DevOps interviews.",
      "Signing and verifying images, then enforcing that in the cluster, is something few candidates have actually done.",
      "It shows you can add security without making the pipeline unbearable, which is the real trade-off teams care about."
    ],
    stack: ["GitHub Actions", "gitleaks", "Semgrep or Bandit (SAST)", "Trivy (dependencies, images, Terraform/Kubernetes config)", "Syft (SBOM)", "cosign (keyless signing)", "Kyverno (admission policy)", "kind"],
    arch: [
      "Pull request: gitleaks, Semgrep, Trivy filesystem and IaC scans, with results uploaded as SARIF to GitHub code scanning",
      "Main branch: build the image, Trivy image scan, generate an SBOM with Syft, sign the image and attach the SBOM with cosign",
      "Cluster: a Kyverno policy verifies the signature and blocks unsigned or foreign images"
    ],
    steps: [
      { h: "Start from a pipeline you already have", p: ["Reuse the app and workflow from the first project. Add scans as separate jobs so they run in parallel and failures are easy to read."] },
      { h: "Add the pull-request gates", p: ["Run gitleaks on the diff, Semgrep with a standard ruleset, and Trivy against the repo for vulnerable dependencies and misconfigured Terraform or Kubernetes manifests. Fail on high and critical findings, and allow documented exceptions in an ignore file with an expiry date."], code: { lang: "bash", src: ["trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 .", "semgrep scan --config auto --error"] } },
      { h: "Produce an SBOM and sign the image", p: ["After the image is pushed, generate an SBOM and attach it as an attestation. Sign with cosign keyless signing, using the GitHub OIDC identity, so there are no keys to manage."], code: { lang: "bash", src: ["syft ghcr.io/you/app@$DIGEST -o spdx-json > sbom.json", "cosign sign --yes ghcr.io/you/app@$DIGEST", "cosign attest --yes --type spdxjson --predicate sbom.json ghcr.io/you/app@$DIGEST"] } },
      { h: "Enforce it in the cluster", p: ["Install Kyverno on kind and write a ClusterPolicy with verifyImages that requires a valid signature from your repository's workflow identity. Add policies to block privileged pods and the latest tag."] },
      { h: "Prove it works", p: ["Try to deploy an unsigned image and an image from Docker Hub. Both should be rejected with a clear message. Deploy the signed image and it should run."], code: { lang: "bash", src: ["kubectl run test --image=nginx:latest   # expect: blocked by policy", "kubectl apply -f k8s/app.yaml           # signed image: admitted"] } },
      { h: "Measure the cost", p: ["Record how much time each scan adds to the pipeline and how many false positives you had to suppress. Put the numbers in your README. Interviewers love this trade-off discussion."] }
    ],
    free: "Free on public GitHub repositories (Actions minutes and code scanning are free for public repos) with GHCR as the registry and kind as the cluster.",
    done: [
      "Pull requests are blocked on leaked secrets and critical vulnerabilities",
      "Every image on main is signed and has an SBOM attached",
      "The cluster rejects unsigned images and images from other registries",
      "Findings show up in the GitHub Security tab",
      "README lists each control, the threat it addresses and the time it adds"
    ],
    stretch: ["SLSA provenance with the slsa-github-generator", "DAST with OWASP ZAP against a preview environment", "Dependabot or Renovate with auto-merge for patch updates"],
    videos: [
      { y: "gLJdrXPn0ns", t: "DevSecOps Tutorial for Beginners: CI Pipeline with GitHub Actions and Docker Scout", c: "TechWorld with Nana", w: "Watch before adding the pull-request gates." },
      { y: "2F6AoV3BtNA", t: "Build a DevSecOps Pipeline with GitLab CI/CD: Trivy, SonarQube and Quality Gates", c: "CoachDevOps (Coach AK)", w: "The same ideas on GitLab, useful if your target company uses GitLab." },
      { y: "CoU38rJIjRY", t: "DevSecOps End to End CI/CD Project", c: "TrainWithShubham", w: "A Jenkins-based version with SonarQube, OWASP checks and Trivy." }
    ]
  },
  {
    id: "cap-resilience",
    title: "Resilience, disaster recovery and cost drill",
    level: "Advanced",
    time: "2 to 3 weekends",
    modules: ["m4", "m5", "m6"],
    pitch: "Take the platform you built and prove it survives failure: autoscaling under load, backups with a timed restore, chaos experiments against a steady-state hypothesis, and a cost report with concrete savings.",
    why: [
      "\"How do you know your backups work?\" and \"What's your RPO and RTO?\" are classic senior questions. You'll have measured numbers.",
      "Chaos engineering done properly, with a hypothesis, a small blast radius and an abort condition, shows mature operational thinking.",
      "Pairing reliability with a cost report shows you understand the business side, which sets you apart from most candidates."
    ],
    stack: ["Kubernetes (kind or EKS)", "HPA and Cluster Autoscaler or Karpenter", "Velero with S3 or MinIO", "Chaos Mesh or LitmusChaos", "k6", "OpenCost", "Prometheus and Grafana from the observability project"],
    arch: [
      "The platform from the GitOps project, monitored by the observability project",
      "Velero backs up cluster resources and persistent volumes to object storage on a schedule",
      "Chaos Mesh runs pod-kill, network-latency and node-failure experiments",
      "OpenCost reports spend per namespace, fed into a Grafana cost dashboard"
    ],
    steps: [
      { h: "Write down your targets", p: ["Before touching tools, write the RPO (how much data you can lose) and RTO (how long you can be down) for each service, and the steady state you expect, such as error rate under 1% and p95 under 300 ms."] },
      { h: "Load test and autoscale", p: ["Use k6 to ramp traffic from 10 to 500 virtual users. Tune the HPA targets and requests until the service scales out before latency breaks the SLO. Record the numbers."], code: { lang: "bash", src: ["k6 run --vus 200 --duration 10m load.js", "kubectl get hpa -A -w"] } },
      { h: "Back up and restore against the clock", p: ["Install Velero pointing at S3, or MinIO locally. Schedule backups. Then delete the namespace and time a full restore, including the database volume. Compare the result with your RPO and RTO."], code: { lang: "bash", src: ["velero backup create shop-$(date +%s) --include-namespaces shop", "kubectl delete ns shop", "time velero restore create --from-backup <backup-name>"] } },
      { h: "Run chaos experiments", p: ["For each experiment, write the hypothesis, the blast radius and the abort condition before running it. Start with killing one pod, then add 300 ms of latency to the database, then drain a node. Watch the SLO dashboard and record what broke and what held."] },
      { h: "Fix what you found", p: ["Typical findings are missing PodDisruptionBudgets, retries without timeouts, a single replica of something important, or probes that are too aggressive. Fix them and rerun the experiment to prove the fix."] },
      { h: "Produce a cost report", p: ["Install OpenCost and break spend down by namespace. Find the three biggest savings, for example over-provisioned requests, idle environments overnight or on-demand nodes that could be spot, and estimate each in dollars per month."] },
      { h: "Write it up", p: ["A one-page report with targets compared to measured results, chaos findings and fixes, and cost savings. This is the document you bring up in interviews."] }
    ],
    free: "Do it on kind with MinIO standing in for S3, and Chaos Mesh and OpenCost on the local cluster. The cost numbers will be estimates on kind. Run the final version on EKS for a couple of hours only if you want real cloud prices.",
    done: [
      "Measured RPO and RTO from a real restore, compared with your targets",
      "At least three chaos experiments, each with a hypothesis, result and follow-up",
      "At least one fix proven by rerunning its experiment",
      "Autoscaling keeps the SLO during a load test",
      "A cost report with the three biggest savings in dollars per month"
    ],
    stretch: ["A multi-region or multi-cluster failover with DNS health checks", "Scheduled scale-to-zero for non-production environments", "Run the chaos experiments automatically in CI against a staging cluster"],
    videos: [
      { y: "MjPRd_UWCS0", t: "Chaos Engineering: A Proactive Approach to System Resilience (re:Invent 2024)", c: "AWS Events", w: "Watch before designing your experiments." },
      { y: "qyzymLlj9ag", t: "Chaos Engineering: A Step Towards Resilience", c: "REdeploy Conference (Nora Jones)", w: "On turning chaos findings into real resilience work." },
      { y: "tBdG3ZYX34Y", t: "FinOps Explained: What It Is, Why It Matters, and How to Get Started", c: "Cloud with Alon", w: "Watch before the cost report step." },
      { y: "97dBSJuhvfc", t: "50 Microservices End-to-End Production DevOps Project", c: "DevOps Shack", w: "A large production-style EKS project to compare your setup against." }
    ]
  }
];
