// Generated from devops-capstones/*/guide.json. Do not edit by hand.
window.DEVOPS_GUIDES = {
 "cap-ship-app": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "01-ship-app",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/01-ship-app"
  },
  "steps": [
   {
    "h": "Run Linkly locally (the free path)",
    "why": "If the stack does not work on your laptop, nothing you build in AWS will fix it. Compose gives you the same three tiers (nginx, Go API, Postgres) with one command, so you can test changes in seconds instead of waiting for a deploy. Interviewers often ask how you test locally, and the same images wired together by Compose plus a smoke test is a good answer.",
    "how": [
     "Copy this folder into a new GitHub repo and copy the shared app/ folder next to it, so the repo root has app/, infra/, scripts/ and .github/.",
     "Start the stack with Docker Compose. Postgres runs schema.sql on first start, the API gets DATABASE_URL, and nginx proxies /api and /r to the API. Then run the smoke test, which checks health, creates a short link and follows the redirect."
    ],
    "files": [
     "../app/compose.yaml",
     "scripts/smoke-test.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "docker compose -f app/compose.yaml up --build -d",
      "./scripts/smoke-test.sh   # defaults to http://localhost:8080",
      "docker compose -f app/compose.yaml down -v"
     ]
    },
    "check": "smoke-test.sh prints Smoke test passed and http://localhost:8080 shows the Linkly page with working short links."
   },
   {
    "h": "Read the production Dockerfiles",
    "why": "The image is what actually runs in production, so its size, user and base image are security decisions. A multi-stage build keeps compilers out of the runtime image, and distroless or nginx-unprivileged bases mean no root and almost no packages for a scanner or an attacker to find. Expect how do you make a container image secure and small in interviews.",
    "how": [
     "The API builds a static binary in golang:1.26-alpine and copies it into distroless/static as uid 65532. The web image is nginx-unprivileged on port 8080. Both expose GET /healthz for the load balancer.",
     "Build both images and scan them locally with Trivy so you know what the CI gate will see."
    ],
    "files": [
     "../app/api/Dockerfile",
     "../app/web/Dockerfile"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "docker build -t linkly-api:local app/api",
      "docker build -t linkly-web:local app/web",
      "docker images | grep linkly",
      "trivy image --severity CRITICAL,HIGH --ignore-unfixed linkly-api:local"
     ]
    },
    "check": "Both images are well under 200 MB, neither runs as root, and Trivy reports no fixable CRITICAL vulnerabilities."
   },
   {
    "h": "Create remote state with locking",
    "why": "Terraform state maps your code to real resources. On a laptop it gets lost, and two applies at once corrupt it. An encrypted, versioned S3 bucket with S3-native locking (use_lockfile, Terraform 1.10+) fixes both without a DynamoDB table, and keeps the database password in state private.",
    "how": [
     "Create the bucket once with the script: versioning, encryption, public access block and a TLS-only policy.",
     "Copy backend.tf.example to backend.tf and fill in the bucket and region. It is kept as an example file so the code still validates on Terraform 1.9, which does not know use_lockfile. Copy terraform.tfvars.example to terraform.tfvars and set github_repo to OWNER/REPO."
    ],
    "files": [
     "scripts/create-state-bucket.sh",
     "infra/backend.tf.example",
     "infra/terraform.tfvars.example"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/create-state-bucket.sh linkly-tfstate-123456789012 eu-west-1",
      "cp infra/backend.tf.example infra/backend.tf",
      "cp infra/terraform.tfvars.example infra/terraform.tfvars",
      "terraform -chdir=infra init"
     ]
    },
    "check": "terraform init reports the s3 backend is configured, and after a plan or apply the state object is visible in the bucket."
   },
   {
    "h": "Create the registries and push the first images",
    "why": "ECS services cannot start without an image, and the pipeline needs a running service to update, so day one has a chicken-and-egg problem. Creating ECR first and pushing a bootstrap tag breaks the loop once; after that every image is tagged with the commit SHA. Immutable tags mean a tag always points at the same bytes, so which version is running always has an exact answer.",
    "how": [
     "Apply only the ECR resources with -target. The repositories use immutable tags, scan on push and a lifecycle policy that keeps the last 30 images.",
     "Run the bootstrap script, which logs in to ECR, builds both images for linux/amd64 (even on Apple Silicon) and pushes them as :bootstrap."
    ],
    "files": [
     "infra/main.tf",
     "scripts/bootstrap-images.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "terraform -chdir=infra apply -target=aws_ecr_repository.app -target=aws_ecr_lifecycle_policy.app",
      "./scripts/bootstrap-images.sh"
     ]
    },
    "check": "aws ecr describe-images --repository-name linkly-api shows the bootstrap tag, and the same for linkly-web."
   },
   {
    "h": "Build the network, database and ECS services",
    "why": "This is the platform: public subnets for the ALB and NAT, private subnets for tasks and RDS, and security groups that only allow ALB to tasks to database. The database password is generated by Terraform, stored in Secrets Manager and injected by ECS at task start, so it never appears in a task definition, a log or the repo. Walk me through your VPC and where do your secrets live are classic interview questions.",
    "how": [
     "Read the network module (2 public and 2 private subnets in 2 AZs, single_nat_gateway to save money), security_groups.tf, alb.tf (/api/* and /r/* to the API, everything else to web, health checks on /healthz), rds.tf, ecs.tf with the ecs-service module (secrets field, circuit breaker with rollback) and migration.tf.",
     "Plan and apply, then run the migration task once to create the links table, and smoke test the ALB URL."
    ],
    "files": [
     "infra/modules/network/main.tf",
     "infra/security_groups.tf",
     "infra/alb.tf",
     "infra/rds.tf",
     "infra/ecs.tf",
     "infra/modules/ecs-service/main.tf",
     "infra/migration.tf",
     "scripts/run-migration.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "cd infra && terraform plan -out tf.plan && terraform apply tf.plan && cd ..",
      "CLUSTER=linkly ./scripts/run-migration.sh",
      "./scripts/smoke-test.sh \"$(terraform -chdir=infra output -raw app_url)\""
     ]
    },
    "check": "Both ECS services show 2 of 2 running tasks, the migration prints Migration succeeded, the smoke test passes against the ALB URL and RDS reports PubliclyAccessible false."
   },
   {
    "h": "Connect GitHub Actions to AWS with OIDC",
    "why": "Long-lived access keys in CI secrets leak in logs and forks and are rarely rotated. With OIDC each job gets a signed token that AWS exchanges for credentials lasting one hour. Restricting the trust policy to repo:OWNER/REPO:ref:refs/heads/main means no pull request or other branch can deploy, a detail interviewers notice.",
    "how": [
     "Terraform already created the GitHub OIDC provider, a deploy role trusted only for the main branch (push to the two ECR repos, register task definitions, update the two services, run only the migration task, pass only the task roles) and a read-only plan role trusted only for pull requests.",
     "Store the role ARNs, region and app URL as repository variables. They are not secrets, and no AWS keys go into GitHub at all."
    ],
    "files": [
     "infra/github_oidc.tf"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gh variable set AWS_REGION --body eu-west-1",
      "gh variable set AWS_DEPLOY_ROLE_ARN --body \"$(terraform -chdir=infra output -raw deploy_role_arn)\"",
      "gh variable set AWS_PLAN_ROLE_ARN --body \"$(terraform -chdir=infra output -raw plan_role_arn)\"",
      "gh variable set APP_URL --body \"$(terraform -chdir=infra output -raw app_url)\"",
      "gh secret list   # empty"
     ]
    },
    "check": "The deploy role's trust policy contains the ref:refs/heads/main subject, gh secret list is empty, and the credentials step succeeds on main but fails on any other branch."
   },
   {
    "h": "Write the pull request pipeline",
    "why": "Every check before merge is a bug or vulnerability that never reaches production. Scanning the repo and the built images catches different things: vulnerable Go modules and risky Terraform in the repo, outdated OS packages in the images. Posting the Terraform plan on the PR shows reviewers exactly what will change in AWS.",
    "how": [
     "ci.yml has four jobs: Go (gofmt, vet, race-enabled tests), Trivy filesystem scan (vulnerabilities, secrets, misconfigurations, fails on CRITICAL), image build and scan for api and web (fails on fixable CRITICAL CVEs), and Terraform fmt, validate and plan with the read-only role, posted as a single PR comment that is updated on each push.",
     "Actions are pinned to commit SHAs and kept current by Dependabot. To prove the CVE gate, open a PR that switches the web Dockerfile to an old nginx-unprivileged base image."
    ],
    "files": [
     ".github/workflows/ci.yml",
     ".github/dependabot.yml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "git switch -c test-ci",
      "echo '<!-- ci test -->' >> app/web/index.html",
      "git commit -am 'Test CI' && git push -u origin test-ci",
      "gh pr create --fill && gh pr checks --watch"
     ]
    },
    "check": "All jobs are green on a normal PR with a Terraform plan comment, and a PR using an old base image fails the image scan with a CRITICAL CVE."
   },
   {
    "h": "Write the deploy pipeline",
    "why": "A merge to main deploying automatically is the definition of continuous delivery. Tagging images with the commit SHA makes every deploy traceable and every rollback a known image. Running the migration as its own task before the rollout means new code never starts against an old schema and API tasks never race to migrate.",
    "how": [
     "deploy.yml builds both images, scans them, and pushes them to ECR tagged with the commit SHA. The migrate job runs schema.sql from this commit as a one-off ECS task and fails the release on a non-zero exit.",
     "The deploy job registers a new task definition revision per service with the new image, updates the API then the web service, and polls the deployment until it is COMPLETED. A plain wait for stability is not enough, because after a circuit-breaker rollback the service is stable on the old version. Finally it runs the smoke test against APP_URL."
    ],
    "files": [
     ".github/workflows/deploy.yml",
     "scripts/deploy-service.sh",
     "scripts/run-migration.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gh pr merge --squash",
      "gh run watch",
      "aws ecs describe-services --cluster linkly --services linkly-api --query 'services[0].taskDefinition'"
     ]
    },
    "check": "The deploy run is green, both ECR repos contain the merge commit SHA tag, both services run the new revision and the smoke test step passed."
   },
   {
    "h": "Add observability and practise a rollback",
    "why": "Nobody watches dashboards all day, so alarms must say when users see errors or slowness, and logs in CloudWatch are where you look next. A rollback you have never practised is a rollback you do not have; showing the circuit breaker restore a bad release is strong interview material.",
    "how": [
     "monitoring.tf creates alarms on ALB 5xx, per-service target 5xx, API p95 target response time and unhealthy hosts, all sent to an SNS topic. Set alarm_email and confirm the subscription email. Container logs are in /ecs/linkly/api and /ecs/linkly/web.",
     "Merge a change that makes the web /healthz return 500. The new tasks fail ALB health checks, the circuit breaker marks the deployment FAILED and rolls back, and the workflow goes red. Revert the change afterwards."
    ],
    "files": [
     "infra/monitoring.tf",
     "infra/modules/ecs-service/main.tf"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "aws logs tail /ecs/linkly/api --follow",
      "sed -i.bak 's|return 200 \"ok\"|return 500 \"broken\"|' app/web/nginx.conf && rm app/web/nginx.conf.bak",
      "git switch -c break-web && git commit -am 'Break web healthz' && git push -u origin break-web",
      "gh pr create --fill && gh pr merge --squash",
      "aws ecs describe-services --cluster linkly --services linkly-web --query 'services[0].deployments[].[status,rolloutState,rolloutStateReason]'"
     ]
    },
    "check": "The broken deployment ends FAILED with a rollback reason, the site keeps serving the previous version throughout, and the deploy run fails at the Deploy web step."
   },
   {
    "h": "Document it and tear it down",
    "why": "A project nobody can follow is not finished, and the README is what a hiring manager reads first. Destroying and rebuilding proves the infrastructure really is code, and it stops the hourly bill for the NAT gateway, ALB and RDS.",
    "how": [
     "Add screenshots and your real numbers (deploy time, image sizes, rollback time) to the README, including the how a change reaches production section.",
     "Destroy everything, rebuild in the same order as before (ECR, bootstrap images, full apply, migration), smoke test, then destroy again when you are done."
    ],
    "files": [
     "README.md"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "terraform -chdir=infra destroy",
      "terraform -chdir=infra apply -target=aws_ecr_repository.app -target=aws_ecr_lifecycle_policy.app",
      "./scripts/bootstrap-images.sh && terraform -chdir=infra apply",
      "CLUSTER=linkly ./scripts/run-migration.sh",
      "terraform -chdir=infra destroy"
     ]
    },
    "check": "terraform destroy finishes cleanly, the rebuild passes the smoke test, and after the final destroy the ECS, RDS, NAT gateway and load balancer consoles are empty."
   }
  ]
 },
 "cap-gitops-platform": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "02-gitops-platform",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/02-gitops-platform"
  },
  "steps": [
   {
    "h": "Create your GitOps repo",
    "why": "Argo CD can only reconcile what lives in Git, so the repo is the control plane of this project. You need your own copy because CI pushes images to your GHCR and opens pull requests against your repo. Interviewers often ask whether app and config should share a repo. Here they do for simplicity, and you should be able to explain why bigger orgs split them.",
    "how": [
     "Copy this folder into a new directory and copy ../app in next to it as app/. Replace every OWNER placeholder with your GitHub user or org in lowercase. The placeholders are in argocd/root/values.yaml, the root-app files, charts/linkly/values.yaml and .github/CODEOWNERS.",
     "Push the repo as public, so Argo CD needs no credentials. Protect main so that changes need a pull request, the validate check and a review from Code Owners. Also allow GitHub Actions to create pull requests."
    ],
    "files": [
     "argocd/root/values.yaml",
     "argocd/bootstrap/root-app-kind.yaml",
     ".github/CODEOWNERS",
     "../app/compose.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "mkdir linkly-gitops && cd linkly-gitops",
      "cp -R /path/to/devops-capstones/02-gitops-platform/. .",
      "cp -R /path/to/devops-capstones/app ./app",
      "grep -rl 'OWNER' --exclude-dir=.git . | xargs sed -i '' 's/OWNER/your-github-user/g'",
      "git init -b main && git add . && git commit -m 'Initial platform'",
      "gh repo create linkly-gitops --public --source . --push"
     ]
    },
    "check": "grep -r OWNER . prints nothing, and the repo on GitHub has .github/workflows at its root."
   },
   {
    "h": "Create the cluster",
    "why": "The cluster definition is code, so you can delete and rebuild it in minutes and practise disaster recovery. The kind config maps localhost ports 80 and 443 to fixed NodePorts, so traffic reaches the Envoy proxy without a cloud load balancer. Two workers let topology spread, PodDisruptionBudgets and node drains actually matter.",
    "how": [
     "Free path: create a kind cluster with one control plane and two workers from cluster/kind/kind.yaml. The bootstrap script in step 4 also creates it if it is missing.",
     "Optional cloud path: terraform/eks uses the terraform-aws-modules VPC and EKS modules with a managed node group. AWS access for pods uses EKS Pod Identity, the current replacement for IRSA, and the EBS CSI driver gets its role this way. Set api_allowed_cidrs to your IP, then apply and run the configure_kubectl output."
    ],
    "files": [
     "cluster/kind/kind.yaml",
     "terraform/eks/main.tf",
     "terraform/eks/variables.tf",
     "terraform/eks/terraform.tfvars.example"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kind create cluster --name platform --config cluster/kind/kind.yaml",
      "kubectl get nodes -o wide",
      "# EKS instead:",
      "cd terraform/eks && cp terraform.tfvars.example terraform.tfvars && terraform init && terraform apply"
     ]
    },
    "check": "kubectl get nodes shows three Ready nodes on kind (platform-control-plane, platform-worker, platform-worker2) or two on EKS."
   },
   {
    "h": "Package the services with Helm",
    "why": "One chart with a values file per environment means every environment runs the same templates and differs only in data, so promotion can be a one-line diff. Interviewers probe the details: liveness versus readiness, why requests matter for HPA maths, what a PDB protects, and how migrations run safely before new pods.",
    "how": [
     "Read charts/linkly/templates. The api and web Deployments have probes on /healthz and /readyz, requests and limits, a non-root user, a read-only root filesystem, dropped capabilities and topology spread. hpa.yaml and pdb.yaml cover scaling and disruptions.",
     "migration-job.yaml applies files/schema.sql with psql. For Helm it is a pre-install/pre-upgrade hook, and for Argo CD it is a Sync hook in wave -1, after Postgres and before the Deployments. postgresql.yaml is a single-replica dev database. Production should use a managed database through database.existingSecret.",
     "Lint and render the chart for every environment before you commit."
    ],
    "files": [
     "charts/linkly/values.yaml",
     "charts/linkly/templates/api-deployment.yaml",
     "charts/linkly/templates/web-deployment.yaml",
     "charts/linkly/templates/migration-job.yaml",
     "charts/linkly/templates/postgresql.yaml",
     "charts/linkly/templates/hpa.yaml",
     "charts/linkly/templates/pdb.yaml",
     "environments/dev/values.yaml",
     "environments/prod/values.yaml",
     "../app/api/schema.sql"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "for env in dev staging prod; do",
      "  helm lint charts/linkly -f environments/$env/values.yaml --set environment=$env",
      "done",
      "helm template linkly charts/linkly -n dev -f environments/dev/values.yaml | less"
     ]
    },
    "check": "All three lints pass. The render shows two Deployments, two HPAs, two PDBs, one HTTPRoute and the linkly-migrate Job with both Helm and Argo CD hook annotations."
   },
   {
    "h": "Bootstrap Argo CD and the app-of-apps",
    "why": "Argo CD is installed by hand once, and then it installs everything else from Git, including itself. Sync waves put CRDs first, then controllers, then the Gateway and issuers, then the apps. Without them the first sync fails on missing kinds. The custom Application health check makes those waves wait for each child app to be Healthy. Interviewers often ask how you bootstrap GitOps without a chicken-and-egg problem.",
    "how": [
     "Read argocd/bootstrap/argocd-values.yaml and the argocd/root chart. Each template there renders one child Application with a sync-wave annotation, and every version is pinned in argocd/root/values.yaml.",
     "Run scripts/bootstrap.sh. It creates the kind cluster if needed, builds and loads local images from app/, installs Argo CD with Helm and applies the root Application. That is the last manual apply."
    ],
    "files": [
     "scripts/bootstrap.sh",
     "argocd/bootstrap/argocd-values.yaml",
     "argocd/bootstrap/root-app-kind.yaml",
     "argocd/root/templates/gateway-api.yaml",
     "argocd/root/templates/platform-config.yaml",
     "platform/gateway-api-crds/kustomization.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/bootstrap.sh",
      "kubectl -n argocd get applications -w",
      "kubectl -n argocd port-forward svc/argocd-server 8081:443"
     ]
    },
    "check": "Within about five minutes, every Application except linkly-prod is Synced and Healthy. linkly-prod is OutOfSync on purpose."
   },
   {
    "h": "Add Gateway API routing with cert-manager TLS",
    "why": "Automatic certificates mean nobody pastes PEM files into Secrets, and TLS is the default even locally. With Gateway API the platform owns listeners and certificates, and each environment namespace can attach routes only to its own hostname, so dev cannot hijack prod. ingress-nginx was retired in 2026, so Gateway API with Envoy Gateway is the current choice. Istio, Cilium, NGINX Gateway Fabric, Traefik and kgateway implement the same API.",
    "how": [
     "charts/platform-config/templates/gateway.yaml defines one HTTPS listener per environment. Its cert-manager annotation issues a certificate for each listener. clusterissuers.yaml has a self-signed CA for kind and Let's Encrypt for the cloud. gatewayclass.yaml pins the Envoy NodePorts to match kind.yaml.",
     "Export the local root CA and call the app over HTTPS. On EKS, point DNS at the NLB and switch the issuer to letsencrypt-prod once staging certificates work."
    ],
    "files": [
     "charts/platform-config/templates/gateway.yaml",
     "charts/platform-config/templates/clusterissuers.yaml",
     "charts/platform-config/templates/gatewayclass.yaml",
     "charts/linkly/templates/httproute.yaml",
     "argocd/root/values-eks.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n gateway-system get gateway,certificates",
      "kubectl -n cert-manager get secret linkly-root-ca -o jsonpath='{.data.ca\\.crt}' | base64 -d > linkly-ca.crt",
      "curl --cacert linkly-ca.crt https://linkly-dev.localtest.me/healthz",
      "curl --cacert linkly-ca.crt -X POST https://linkly-dev.localtest.me/api/links -H 'Content-Type: application/json' -d '{\"url\":\"https://example.com\"}'"
     ]
    },
    "check": "The Gateway is Programmed, three certificates are Ready, and the curl calls return ok and then 201 with a short URL."
   },
   {
    "h": "Set up environments and sync policies",
    "why": "Each environment is a namespace with its own values file and Argo CD Application. dev and staging auto-sync with self-heal, so Git always wins. prod has no automated sync, so a merged promotion waits for a human to press Sync. That gives prod two gates: PR review and a deliberate deploy.",
    "how": [
     "argocd/root/templates/linkly.yaml renders an AppProject limited to this repo and the three namespaces, plus one Application per environment. The autoSync flag in argocd/root/values.yaml controls the automated block, and namespaces get the restricted Pod Security label.",
     "Review the diff for prod and sync it for the first time from the UI or the argocd CLI."
    ],
    "files": [
     "argocd/root/templates/linkly.yaml",
     "environments/dev/values.yaml",
     "environments/staging/values.yaml",
     "environments/prod/values.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "argocd login localhost:8081 --username admin --insecure",
      "argocd app diff linkly-prod",
      "argocd app sync linkly-prod",
      "kubectl get pods -n prod"
     ]
    },
    "check": "dev, staging and prod each run api, web and postgresql pods, and https://linkly.localtest.me/healthz returns ok."
   },
   {
    "h": "CI builds images and opens a PR for dev",
    "why": "CI produces an immutable, traceable artifact tagged with the commit SHA and proposes a deployment. It never holds cluster credentials. This is the CI versus CD split interviewers look for. Actions pinned to SHAs, least-privilege permissions, and SBOM and provenance attestations answer the supply-chain follow-up questions.",
    "how": [
     "build.yml runs the Go tests, then builds and pushes both images to GHCR. It then uses yq to set image.tag in environments/dev/values.yaml and opens a PR on the deploy/dev branch.",
     "After the first run, make the GHCR packages public or add an imagePullSecret. Optionally, add a GITOPS_PR_TOKEN secret so bot PRs trigger validate.yml, and set AUTO_MERGE_DEV=true to auto-merge dev bumps."
    ],
    "files": [
     ".github/workflows/build.yml",
     ".github/workflows/validate.yml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "echo '// trigger' >> app/api/main.go && git commit -am 'Trigger build' && git push",
      "gh run watch",
      "gh pr list"
     ]
    },
    "check": "A PR titled deploy(dev): linkly sha-xxxxxxx appears. After merge, the dev Deployment runs the new tag within about a minute."
   },
   {
    "h": "Promote the same image to staging and prod",
    "why": "Promotion must move the exact artifact that was tested, never a rebuild. A PR that copies a tag between two files is auditable, reviewable and revertable, so rollback is git revert. CODEOWNERS on environments/prod enforces an approval. Be ready to compare this with Argo CD Image Updater, Kargo and branch-per-environment.",
    "how": [
     "promote.yml takes a target. It reads the tag from the previous environment, refuses tags not built by CI, checks that both images exist in GHCR and opens a PR on promote/<target>.",
     "Merge the staging PR and let it auto-sync. Then run the workflow for prod, get the Code Owner approval, merge, and press Sync on linkly-prod."
    ],
    "files": [
     ".github/workflows/promote.yml",
     ".github/CODEOWNERS"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gh workflow run promote.yml -f target=staging",
      "gh workflow run promote.yml -f target=prod",
      "git log --oneline -- environments/"
     ]
    },
    "check": "All three environments report the same sha- tag, git log shows one commit per deploy, and prod changed only after the manual sync."
   },
   {
    "h": "Watch the HPA scale under load",
    "why": "Autoscaling you have never watched is autoscaling you cannot debug. The HPA needs metrics-server and CPU requests on the pods, because utilisation is measured against requests. It also needs node room for new pods. Interviewers ask why an HPA shows unknown targets and why scale-in is deliberately slow.",
    "how": [
     "Watch the HPA and pods in one terminal. In another, run the hey script, which creates a short link and sends redirect requests for two minutes with 50 workers. The k6 script is an alternative with latency and error thresholds."
    ],
    "files": [
     "scripts/load-test.sh",
     "scripts/load-test.js",
     "charts/linkly/templates/hpa.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n dev get hpa,pods -w",
      "./scripts/load-test.sh",
      "k6 run -e BASE_URL=https://linkly-dev.localtest.me scripts/load-test.js"
     ]
    },
    "check": "linkly-api CPU goes above 70 percent, replicas rise toward the maximum across both workers, and a few minutes after the test they fall back to the minimum."
   },
   {
    "h": "Break it on purpose",
    "why": "GitOps means the cluster heals to what Git says and rollback is a revert. Doing it once, with notes, gives you a true incident story for interviews. It also shows the limits: self-heal undoes drift but cannot fix a bad commit.",
    "how": [
     "Delete a Deployment and scale another to zero, then watch Argo CD restore both. Next, merge a PR with a non-existent image tag. The new pod fails to pull while the old pods keep serving, because maxUnavailable is 0. Revert the commit and watch dev recover. Record the timings."
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n dev delete deploy linkly-web",
      "kubectl -n dev scale deploy linkly-api --replicas=0",
      "kubectl -n argocd get application linkly-dev -w",
      "git revert <bad-commit> && git push"
     ]
    },
    "check": "Deleted or scaled resources come back within about a minute without you doing anything, the site stays up during the bad release, and after the revert dev is Healthy on the previous tag."
   }
  ]
 },
 "cap-observability": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "03-observability",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/03-observability"
  },
  "steps": [
   {
    "h": "Start the stack with Docker Compose",
    "why": "You need every signal (metrics, logs, traces) and every component (storage, alerting, UI) running before any SLO work makes sense. Compose gives you the full stack in one command without fighting Kubernetes, and every published port is bound to 127.0.0.1 so nothing is exposed to your network. Interviewers often ask how you would monitor the monitoring: here Prometheus scrapes every component, including itself.",
    "how": [
     "Copy app/ from the capstones repository next to this folder so ../app/api and ../app/web exist. Copy .env.example to .env and set both passwords, and copy each alertmanager/secrets/*.example file to the same name without .example (placeholders for now).",
     "Start everything with docker compose up -d --build. Read the comments in compose.yaml: the api reaches Postgres through Toxiproxy (used later for fault injection), and the edge nginx on localhost:8080 is the only way in for users."
    ],
    "files": [
     "compose.yaml",
     ".env.example",
     "prometheus/prometheus.yml",
     "../app/compose.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "cd 03-observability",
      "cp .env.example .env   # then edit both passwords",
      "for f in alertmanager/secrets/*.example; do cp \"$f\" \"${f%.example}\"; done",
      "docker compose up -d --build",
      "docker compose ps"
     ]
    },
    "check": "docker compose ps shows every service running (tempo-init exits 0), http://localhost:9090/targets shows all targets UP, and http://localhost:8080 serves the Linkly UI."
   },
   {
    "h": "Look at the instrumentation: metrics, JSON logs and trace context",
    "why": "SLOs are only as good as the data under them, so first understand exactly what the app emits. Linkly exposes a request counter labelled by route and status code, a latency histogram, and structured JSON logs; you need to know the buckets and the label cardinality. Interviewers ask why user IDs never go in labels: each label value creates a new time series, and unbounded values can take Prometheus down.",
    "how": [
     "Create a link and follow it through the edge, then read the raw metrics on localhost:8081/metrics. Note the histogram buckets: 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5. There is no 0.3 bucket.",
     "Read the api and edge logs. The edge nginx (edge/nginx.conf) starts a trace and injects a W3C traceparent header; the api logs it as trace_id. alloy/config.alloy ships the logs to Loki and promotes only app, container, compose_service and level to labels."
    ],
    "files": [
     "edge/nginx.conf",
     "alloy/config.alloy",
     "otel-collector/config.yaml",
     "tempo/tempo.yaml",
     "loki/loki.yaml",
     "../app/api/main.go"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "code=$(curl -s -X POST localhost:8080/api/links -H 'Content-Type: application/json' -d '{\"url\":\"https://example.com\"}' | jq -r .code)",
      "curl -s -o /dev/null -w '%{http_code}\\n' localhost:8080/r/$code",
      "curl -s localhost:8081/metrics | grep -E '^http_request'",
      "docker compose logs --no-log-prefix api | tail -3"
     ]
    },
    "check": "In Grafana Explore with Loki, the query {app=\"linkly-api\"} | json returns log lines, and clicking Open trace in Tempo on a line opens a trace with the linkly-edge span."
   },
   {
    "h": "Use the RED dashboard to jump from metrics to logs to traces",
    "why": "RED (rate, errors, duration) is the standard first dashboard for a request-driven service: it answers whether it is up, failing or slow at a glance. A dashboard stored as JSON in git is reviewable and reproducible, while one built by clicking is lost when the container is recreated. Getting from a slow request to its trace and logs is what an on-call engineer needs at 3 a.m.",
    "how": [
     "Grafana provisions the datasources with fixed UIDs and the logs-to-traces links from grafana/provisioning/datasources/datasources.yaml, and loads grafana/dashboards/linkly-red.json through the dashboard provider.",
     "Generate traffic with the k6 container, open Dashboards, Linkly, Linkly RED and SLOs, and read each panel's query. Quantile panels use histogram_quantile, which is fine for a dashboard; the SLI panels count the exact le=\"0.25\" bucket instead."
    ],
    "files": [
     "grafana/dashboards/linkly-red.json",
     "grafana/provisioning/datasources/datasources.yaml",
     "grafana/provisioning/dashboards/dashboards.yaml",
     "load/k6-linkly.js"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "docker compose --profile load run --rm k6",
      "scripts/fault.sh latency 300   # a minute of slow requests, for the slow logs and traces panels",
      "scripts/fault.sh reset"
     ]
    },
    "check": "Rate, error ratio and p50/p95/p99 panels show data, and from the Slow traces table or the Slow api requests logs panel you can open a trace and get back to its logs."
   },
   {
    "h": "Define SLIs and SLOs as recording rules",
    "why": "An SLO turns whether the service is good enough into a number you can alert on and discuss with a product owner. Recording rules precompute the SLI ratios so alerts and dashboards are cheap and consistent. The classic trap is the latency threshold: an SLI must be counted exactly from a histogram bucket, so with buckets at 0.25 and 0.5 you cannot measure under 300 ms, and interpolating from histogram_quantile silently lies.",
    "how": [
     "Open prometheus/rules/slo-rules.yaml. Availability: 99.5% of requests are not 5xx (budget 0.5%). Latency: 95% of requests take 250 ms or less, counted from the le=\"0.25\" bucket (budget 5%).",
     "Each SLO has an error-ratio recording rule over 5m, 30m, 1h, 2h, 6h, 1d and 3d, for example job:slo_availability_errors:ratio_rate1h. The availability rule falls back to 0 when there are no 5xx series, so a healthy service shows 0% instead of no data."
    ],
    "files": [
     "prometheus/rules/slo-rules.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "curl -s localhost:9090/api/v1/rules | jq -r '.data.groups[].rules[] | .name' | head -20",
      "curl -s 'localhost:9090/api/v1/query?query=job:slo_availability_errors:ratio_rate5m' | jq '.data.result'"
     ]
    },
    "check": "Prometheus Status, Rules shows 14 recording rules with state OK, and the SLO stat panels on the dashboard show values."
   },
   {
    "h": "Alert on burn rate and unit-test the alerts",
    "why": "Threshold alerts page you for blips and miss slow leaks. Burn-rate alerts ask how fast the error budget is being spent and pair a long window (is it significant) with a short one (is it still happening), which gives precise, fast alerts that reset quickly. Alert logic is code, so it gets tests: you do not want to find a PromQL typo during an outage.",
    "how": [
     "Page alerts fire at 14.4x burn over 1h and 5m, or 6x over 6h and 30m. Ticket alerts fire at 3x over 1d and 2h, or 1x over 3d and 6h. For the 0.5% availability budget, 14.4x is an error ratio of 0.072. LinklyApiDown covers the case where the api disappears and every SLO ratio goes empty.",
     "Read tests/slo_test.yaml: each test explains how its numbers were chosen. Run it with promtool, or with the Prometheus container if promtool is not installed."
    ],
    "files": [
     "prometheus/rules/slo-rules.yaml",
     "tests/slo_test.yaml",
     ".github/workflows/observability-checks.yml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "promtool test rules tests/slo_test.yaml",
      "# or, with Docker only:",
      "docker run --rm -v \"$PWD:/work:ro\" -w /work --entrypoint promtool prom/prometheus:v3.17.0 test rules tests/slo_test.yaml"
     ]
    },
    "check": "promtool prints SUCCESS, and changing a threshold (for example 14.4 to 24) makes a test fail until you revert it."
   },
   {
    "h": "Route pages and tickets to different chat channels",
    "why": "A page and a ticket ask different things of a human (stop everything versus look at it this week), so they go to different channels with different repeat intervals. Webhook URLs are secrets, because anyone with one can post into your workspace, so they live in git-ignored files. Inhibition (a page suppresses the matching ticket) and grouping are concrete answers to interview questions about alert fatigue.",
    "how": [
     "Create two Slack incoming webhooks, or Discord webhooks (see the comments in alertmanager/alertmanager.yml), write the URLs into alertmanager/secrets/slack-page-webhook-url and slack-ticket-webhook-url, and restart Alertmanager.",
     "Send a test alert straight to the Alertmanager API with severity page, then again with severity ticket."
    ],
    "files": [
     "alertmanager/alertmanager.yml",
     "alertmanager/secrets/slack-page-webhook-url.example",
     "alertmanager/secrets/slack-ticket-webhook-url.example",
     ".gitignore"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "docker compose restart alertmanager",
      "curl -s -XPOST localhost:9093/api/v2/alerts -H 'Content-Type: application/json' -d '[{\"labels\":{\"alertname\":\"TestPage\",\"team\":\"linkly\",\"severity\":\"page\",\"slo\":\"test\",\"job\":\"test\"},\"annotations\":{\"summary\":\"Test page from the lab\"}}]'"
     ]
    },
    "check": "The test page arrives in the page channel within about 10 seconds, and a test ticket arrives in the ticket channel after about 5 minutes."
   },
   {
    "h": "Write a runbook for every alert",
    "why": "An alert without a runbook hands a stressed person a puzzle. A good runbook says what the alert means, the impact, where to look, the first three commands, how to mitigate and when to escalate, so the on-call engineer starts acting in the first minute. Linking it from the alert's runbook_url puts it in the notification itself.",
    "how": [
     "Read runbooks/README.md and the five runbooks, one per alert, each with commands for both Compose and Kubernetes.",
     "Push the folder to your own repository, replace OWNER/linkly-observability in the rules, tests and dashboard with your repository path, regenerate the PrometheusRule and reload Prometheus."
    ],
    "files": [
     "runbooks/README.md",
     "runbooks/linkly-availability-budget-burn-page.md",
     "runbooks/linkly-availability-budget-burn-ticket.md",
     "runbooks/linkly-latency-budget-burn-page.md",
     "runbooks/linkly-latency-budget-burn-ticket.md",
     "runbooks/linkly-api-down.md"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "grep -rl 'OWNER/linkly-observability' prometheus tests grafana | xargs sed -i.bak 's#OWNER/linkly-observability#your-user/your-repo#g'",
      "find . -name '*.bak' -delete",
      "scripts/render-prometheusrule.sh > k8s/linkly/prometheusrule-slo.yaml",
      "curl -s -XPOST localhost:9090/-/reload"
     ]
    },
    "check": "Every alert in Prometheus shows a runbook_url that opens the right file in your repository, and the promtool tests still pass."
   },
   {
    "h": "Run a game day and write the postmortem",
    "why": "Alerts that were never seen firing are a hypothesis, not a safety net. A game day injects realistic failures under steady load and measures time to detect and time to mitigate, with a responder who follows the runbooks without seeing the plan. The postmortem turns findings into owned action items, and an incident you ran is a strong interview story.",
    "how": [
     "Fill in gameday/game-day-plan.md, start a long k6 run, wait 15 minutes for a baseline, then run the experiments one at a time: database down, 400 ms database latency, and the api stopped.",
     "Faults are injected between the api and Postgres with scripts/fault.sh because the SLOs come from the api's own metrics; a fault injected in front of the api would never appear in them. Record the times, then write the postmortem from gameday/postmortem-template.md."
    ],
    "files": [
     "gameday/game-day-plan.md",
     "gameday/postmortem-template.md",
     "scripts/fault.sh",
     "toxiproxy/toxiproxy.json",
     "load/k6-linkly.js"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "docker compose --profile load run --rm -e DURATION=120m k6 &",
      "scripts/fault.sh db-down      # expect LinklyAvailabilityBudgetBurnPage",
      "scripts/fault.sh db-up",
      "scripts/fault.sh latency 400  # expect LinklyLatencyBudgetBurnPage",
      "scripts/fault.sh reset",
      "docker compose stop api       # expect LinklyApiDown",
      "docker compose start api"
     ]
    },
    "check": "Each expected alert reached the right channel within the planned time and resolved after the fault was removed, and the postmortem has a timeline and at least three action items."
   },
   {
    "h": "Run the same SLOs on Kubernetes with Helm",
    "why": "In most companies this stack runs on Kubernetes through kube-prometheus-stack, where scrape targets and rules are Kubernetes objects (ServiceMonitor, PrometheusRule) owned by the service team. Knowing why a ServiceMonitor is not picked up (selectors, labels, port names) is a common real-world and interview problem.",
    "how": [
     "Create a kind cluster, the monitoring namespace, and the grafana-admin and alertmanager-webhooks Secrets. Install kube-prometheus-stack, Loki, Tempo, Alloy and the OpenTelemetry Collector with the values files in k8s/helm.",
     "Apply the api Deployment, the ServiceMonitor and the PrometheusRule (generated from the same rules file), and load the dashboard as a ConfigMap labelled grafana_dashboard=1. The ServiceMonitor sets job=linkly-api so the same SLO rules match."
    ],
    "files": [
     "k8s/helm/kube-prometheus-stack-values.yaml",
     "k8s/helm/loki-values.yaml",
     "k8s/helm/tempo-values.yaml",
     "k8s/helm/alloy-values.yaml",
     "k8s/helm/otel-collector-values.yaml",
     "k8s/linkly/linkly.yaml",
     "k8s/linkly/servicemonitor.yaml",
     "k8s/linkly/prometheusrule-slo.yaml",
     "scripts/render-prometheusrule.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kind create cluster --name obs",
      "kubectl create namespace monitoring",
      "helm upgrade --install mon prometheus-community/kube-prometheus-stack -n monitoring -f k8s/helm/kube-prometheus-stack-values.yaml",
      "helm upgrade --install loki grafana-community/loki -n monitoring -f k8s/helm/loki-values.yaml",
      "helm upgrade --install tempo grafana-community/tempo -n monitoring -f k8s/helm/tempo-values.yaml",
      "kubectl apply -f k8s/linkly/",
      "kubectl -n monitoring port-forward svc/mon-kube-prometheus-stack-prometheus 9090:9090"
     ]
    },
    "check": "Prometheus Targets shows serviceMonitor/linkly/linkly-api/0 UP, Rules shows the linkly-slo groups, and the Linkly dashboard shows data after you send traffic."
   }
  ]
 },
 "cap-devsecops": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "04-devsecops",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/04-devsecops"
  },
  "steps": [
   {
    "h": "Create the repo and fill in the placeholders",
    "why": "Keyless signing ties every signature to one exact workflow path in one repository, and the cluster policy checks that exact string. If the repo, owner or path is wrong in one place, verification fails later with a confusing no matching signatures error. Setting the identity up first, and understanding it, saves hours.",
    "how": [
     "Create a new public repository, copy this folder's contents to its root and copy the shared app folder next to it. Run scripts/set-owner.sh with your GitHub user and repo name to replace the OWNER and REPO placeholders in policies and k8s, then push to main.",
     "In Settings, Code security, enable the dependency graph, Dependabot alerts and security updates, and secret scanning push protection. In Settings, Actions, General, set workflow permissions to read repository contents. Read the subject and issuer lines in policies/verify-image-signature.yaml: that is the identity the cluster will trust."
    ],
    "files": [
     "scripts/set-owner.sh",
     "policies/verify-image-signature.yaml",
     "../app/api/Dockerfile"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gh repo create devsecops-capstone --public --clone && cd devsecops-capstone",
      "cp -R /path/to/devops-capstones/04-devsecops/. . && cp -R /path/to/devops-capstones/app ./app",
      "scripts/set-owner.sh <your-github-user> devsecops-capstone",
      "grep -rnE 'ghcr.io/OWNER/|OWNER/REPO/' policies k8s   # expect no output",
      "git add . && git commit -m 'DevSecOps capstone scaffold' && git push -u origin main"
     ]
    },
    "check": "The grep prints nothing and the first push to main starts both workflows in the Actions tab."
   },
   {
    "h": "Lock down the pipeline itself",
    "why": "The CI system is part of the supply chain. A third-party action referenced by a tag can be changed under you, which is how tj-actions/changed-files leaked secrets from thousands of repos in March 2025, and a write-scoped default token lets one compromised step push code or packages. Interviewers often ask how you secure the pipeline itself.",
    "how": [
     "Open both workflows. Every third-party action is pinned to a full commit SHA with the version as a comment, and Semgrep runs in a container pinned by digest. After changing any uses line, re-pin with pinact run or let Renovate or Dependabot do it.",
     "Top-level permissions are read-only or empty, and each job adds only what it needs: security-events write for SARIF, packages write and id-token write only in the release job. Checkout uses persist-credentials false. Dependabot updates Go modules, base images and the action SHAs together with their version comments."
    ],
    "files": [
     ".github/workflows/pr-security.yml",
     ".github/workflows/release.yml",
     ".github/dependabot.yml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "actionlint .github/workflows/*.yml"
     ]
    },
    "check": "actionlint prints nothing, and Dependabot opens its first update PR within a week (or when you trigger a check from the dependency graph page)."
   },
   {
    "h": "Add the secret and SAST gates",
    "why": "A secret pushed to a public repo is scraped by bots within minutes, so blocking it at the PR, with push protection in front, is the cheapest control you will ever add. SAST catches injection-style bugs and insecure workflow patterns such as untrusted event fields used inside a run script.",
    "how": [
     "The gitleaks job installs a checksum-verified gitleaks binary and scans only the PR's commits, or the full history on main. .gitleaks.toml extends the default rules and allowlists only the local compose file.",
     "The semgrep job runs the golang, secrets, dockerfile, github-actions and kubernetes rulesets with metrics off, uploads every finding as SARIF and fails only on error-level results."
    ],
    "files": [
     ".gitleaks.toml",
     ".semgrepignore",
     ".github/workflows/pr-security.yml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gitleaks git . --config .gitleaks.toml --redact",
      "semgrep scan --config p/golang --config p/github-actions --metrics=off --error"
     ]
    },
    "check": "Both jobs are green on main and Security, Code scanning lists the gitleaks and semgrep tools."
   },
   {
    "h": "Add dependency, IaC and Go vulnerability scanning",
    "why": "Most of the code you ship is other people's code. Trivy covers CVEs in go.mod, secrets and misconfigured Dockerfiles and Kubernetes YAML, govulncheck reports only vulnerabilities your code can reach, and dependency review blocks PRs that add a vulnerable dependency. Every gate needs an escape hatch or people turn it off, so exceptions live in an ignore file where every entry expires.",
    "how": [
     "trivy.yaml sets the vuln, secret and misconfig scanners, HIGH and CRITICAL severity, exit code 1, and skips k8s/tests/bad because those manifests are insecure on purpose. The job runs Trivy once with all severities for SARIF and once as the blocking gate.",
     ".trivyignore explains the rules: each entry has a reason, owner, ticket and an exp date after which the finding returns. One real entry exists, DS-0002 on app/web/Dockerfile, a false positive because the base image already runs as non-root.",
     "govulncheck runs with Go 1.26.x and check-latest instead of the exact 1.26.0 in go.mod, because it reports the standard-library CVEs of the toolchain it runs with. Dependency review runs on PRs only with fail-on-severity high."
    ],
    "files": [
     "trivy.yaml",
     ".trivyignore",
     ".github/workflows/pr-security.yml",
     "../app/api/go.mod"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "trivy fs --config trivy.yaml .",
      "cd app/api && go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./..."
     ]
    },
    "check": "trivy fs exits 0; remove the DS-0002 line and it exits 1 with one HIGH finding, then restore it. Code scanning lists trivy-fs and govulncheck."
   },
   {
    "h": "Make the gates required, then prove they block",
    "why": "A failing check that does not block the merge is a dashboard, not a control. A branch ruleset turns the jobs into gates and stops anyone pushing around them. Show me a PR your pipeline blocked is a great interview moment, and this step produces it.",
    "how": [
     "Create a branch ruleset for main that requires a pull request, the five security status checks and no force pushes.",
     "Open one PR that adds a fake random GitHub token and another that copies the privileged test pod into k8s. Watch gitleaks and Trivy fail, then close both PRs. If you ever commit a real secret, rotate it: deleting the commit does not un-leak it."
    ],
    "files": [
     "k8s/tests/bad/04-privileged.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "git switch -c test/leak",
      "echo \"token = \\\"ghp_$(openssl rand -hex 18)\\\"\" > app/api/leak.txt",
      "git add . && git commit -m 'test: leaked token' && git push -u origin test/leak && gh pr create --fill",
      "git switch main && git switch -c test/privileged",
      "cp k8s/tests/bad/04-privileged.yaml k8s/oops.yaml",
      "git add . && git commit -m 'test: privileged pod' && git push -u origin test/privileged && gh pr create --fill"
     ]
    },
    "check": "Both PRs show a red required check, the merge button is disabled and the findings appear inline on the diff."
   },
   {
    "h": "Release: build, scan the final image, SBOM, sign, attest",
    "why": "Scanning tells you an image was fine; signing lets anything downstream prove which image it is and who built it. Keyless signing removes key storage and rotation: the job's OIDC token proves it is release.yml on main, Fulcio issues a short-lived certificate and Rekor logs the signature publicly. Everything after the push uses the digest because tags can move.",
    "how": [
     "release.yml builds and pushes linkly-api, then scans the final image by digest with Trivy (SARIF for all severities, gate on CRITICAL). The build stage, golang:1.26-alpine, is not in the shipped image, so its CVEs are out of scope by design; the README explains why runtime-image CVEs are what matter.",
     "Syft writes an SPDX JSON SBOM, cosign signs the digest and attests the SBOM, actions/attest-build-provenance adds SLSA provenance, and a final step verifies it all. cosign uses --new-bundle-format=false so Kyverno ClusterPolicy can read the classic signature tags.",
     "After the first run, make the linkly-api package public in its package settings so kind and Kyverno can read it anonymously."
    ],
    "files": [
     ".github/workflows/release.yml",
     "../app/api/Dockerfile"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gh workflow run release.yml && gh run watch"
     ]
    },
    "check": "The run summary prints the image digest, the verify step is green, and the package lists sha- tags plus .sig and .att tags."
   },
   {
    "h": "Verify the signature from your laptop",
    "why": "The consumer side is where signatures earn their keep: anyone can check, without trusting you or the registry, that the image was built by your workflow on main. Doing it by hand first makes the Kyverno policy, which runs the same check, easy to debug.",
    "how": [
     "Verify the signature and the SBOM attestation with cosign using the exact certificate identity and the GitHub OIDC issuer, and the SLSA provenance with gh attestation verify.",
     "Then repeat the cosign verify with a wrong identity, for example a dev branch, to see it fail."
    ],
    "code": {
     "lang": "bash",
     "src": [
      "IMAGE=ghcr.io/<owner>/linkly-api@sha256:<digest>",
      "ID=https://github.com/<OWNER>/<REPO>/.github/workflows/release.yml@refs/heads/main",
      "cosign verify --new-bundle-format=false --certificate-identity \"$ID\" --certificate-oidc-issuer https://token.actions.githubusercontent.com \"$IMAGE\"",
      "cosign verify-attestation --new-bundle-format=false --type spdxjson --certificate-identity \"$ID\" --certificate-oidc-issuer https://token.actions.githubusercontent.com \"$IMAGE\" > /dev/null",
      "gh attestation verify \"oci://$IMAGE\" --owner <owner>"
     ]
    },
    "check": "All three commands succeed, and the same verify with a wrong identity fails with none of the expected identities matched."
   },
   {
    "h": "Enforce it in the cluster with Kyverno on kind",
    "why": "Signing without verification is theatre. The admission controller makes only images built by our pipeline run here true for every way a pod can be created, including a hurried kubectl run. Registry, tag and pod-security rules make sure even a signed image cannot run as root or privileged.",
    "how": [
     "Read the five policies; each starts with the threat it addresses. Run scripts/kind-up.sh: it creates a two-node kind cluster, installs Kyverno 1.19.2 (chart 3.9.2) and applies the policies. Kyverno 1.20 blocks the legacy ClusterPolicy API, so 1.19 is pinned and migrating to ImageValidatingPolicy is a stretch goal.",
     "The signature rule matches ghcr.io/OWNER images, requires the keyless identity of release.yml on main plus an SPDX attestation, and rewrites the pod to the verified digest. For the unsigned-image test, build and push ghcr.io/<owner>/linkly-api:unsigned from your laptop with a personal token, which is exactly the attack the policy stops."
    ],
    "files": [
     "scripts/kind-up.sh",
     "kind/kind-config.yaml",
     "policies/verify-image-signature.yaml",
     "policies/restrict-image-registries.yaml",
     "policies/disallow-latest-tag.yaml",
     "policies/require-non-root-drop-all.yaml",
     "policies/disallow-privileged.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/kind-up.sh",
      "docker build -t ghcr.io/<owner>/linkly-api:unsigned app/api",
      "docker push ghcr.io/<owner>/linkly-api:unsigned",
      "kubectl get clusterpolicy"
     ]
    },
    "check": "All five ClusterPolicies show READY True and the Kyverno pods are Running."
   },
   {
    "h": "Prove it works",
    "why": "A policy you have not seen reject something is a policy you are hoping works. The test script turns the done-when list into a repeatable check: the good pod must run, and each bad pod must be rejected by the policy you expect, not by accident.",
    "how": [
     "Run scripts/test-policies.sh with SIGNED_IMAGE set to the sha- tag from the release. It applies the good pod for real and each bad pod with a server-side dry run, and checks the rejecting policy named in each file.",
     "Then deploy k8s/app.yaml with the real tag, confirm the running image has been rewritten to a digest, and try kubectl run with nginx:latest to see it blocked."
    ],
    "files": [
     "scripts/test-policies.sh",
     "k8s/tests/good/signed-hardened-pod.yaml",
     "k8s/tests/bad/01-dockerhub-latest.yaml",
     "k8s/tests/bad/02-unsigned-own-registry.yaml",
     "k8s/app.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "SIGNED_IMAGE=ghcr.io/<owner>/linkly-api:sha-<commit> scripts/test-policies.sh",
      "kubectl run test --image=nginx:latest   # expect: blocked",
      "sed 's|linkly-api:TAG|linkly-api:sha-<commit>|' k8s/app.yaml | kubectl apply -f -",
      "kubectl -n linkly rollout status deploy/linkly-api"
     ]
    },
    "check": "The script ends with passed: 7 failed: 0 and the Deployment becomes ready with its image shown as a digest."
   },
   {
    "h": "Measure the cost",
    "why": "Security that makes the pipeline unbearable gets bypassed. Teams care about the trade-off: how many minutes each control adds, how many false positives you triaged and what you tuned. Your own numbers let you discuss it like someone who has run it.",
    "how": [
     "After about ten PRs and a few releases, run scripts/measure-ci.sh for both workflows to get average and max time per job from the GitHub API.",
     "Fill in cost-log.md: time per control, billable minutes, every suppression with its reason and expiry, and what you changed because of the numbers. Copy the per-control seconds into the Time added column of threat-model.md and the headline figures into the README results table."
    ],
    "files": [
     "scripts/measure-ci.sh",
     "cost-log.md",
     "threat-model.md"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/measure-ci.sh pr-security.yml 20",
      "scripts/measure-ci.sh release.yml 10"
     ]
    },
    "check": "cost-log.md has no blank cells in its first two sections and you can state the PR time added by security in one number."
   }
  ]
 },
 "cap-resilience": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "05-resilience",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/05-resilience"
  },
  "steps": [
   {
    "h": "Write down your targets",
    "why": "Without numbers decided in advance, every drill passes: you unconsciously pick targets you already hit. RPO (how much data you can lose) and RTO (how long you can be down) drive the backup schedule and restore design, and the steady state (error rate under 1 percent, p95 under 300 ms) is what every chaos hypothesis is tested against. What is your RPO and RTO, and how did you choose them, is a classic senior interview question.",
    "how": [
     "Open targets.md and read the filled example for Linkly: redirect SLO 99.5 percent with p95 under 300 ms, RPO 15 minutes, RTO 15 minutes, plus the PromQL that measures each SLI.",
     "Fill in section 2 with your own numbers and a business reason for each. Keep the RPO consistent with the backup schedule (backup/schedule.yaml runs every 15 minutes). Leave section 3, the measured results, empty until the drills."
    ],
    "files": [
     "targets.md"
    ],
    "check": "targets.md has an RPO, RTO, SLO and steady state for every service, committed to Git before any tool is installed."
   },
   {
    "h": "Create the cluster and install the platform",
    "why": "Resilience features only mean something on a cluster that looks like production: several zones, a metrics pipeline for autoscaling and object storage for backups. Three kind workers labelled with topology.kubernetes.io/zone make topology spread, PDBs and node drains behave like a 3-AZ cloud cluster. OpenCost needs Prometheus as its data source, so Prometheus is installed here too.",
    "how": [
     "Read cluster/kind-config.yaml (3 workers in zone-a, zone-b, zone-c, NodePort 30080 mapped to localhost:8080), then run scripts/setup.sh. It installs metrics-server, Prometheus, MinIO as the S3 stand-in, Velero with the AWS plugin pointed at MinIO, Chaos Mesh and OpenCost.",
     "The version pins are at the top of setup.sh. They existed when this was written; check each project's releases page for the latest and keep Velero and its AWS plugin on a compatible pair. Velero uses the node agent with file-system backup because kind volumes cannot be snapshotted. Generated credentials go to .secrets, which is git-ignored."
    ],
    "files": [
     "cluster/kind-config.yaml",
     "scripts/setup.sh",
     "platform/minio.yaml",
     "platform/prometheus-values.yaml",
     "platform/opencost-values.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/setup.sh",
      "kubectl get nodes -L topology.kubernetes.io/zone",
      "kubectl top nodes",
      "velero backup-location get"
     ]
    },
    "check": "Three workers show three different zones, kubectl top nodes returns numbers, and the Velero backup location is Available."
   },
   {
    "h": "Deploy Linkly hardened for resilience",
    "why": "Most chaos-test outages come from missing basics: one replica, no PDB, liveness probes that check the database, or no preStop so pods still get traffic after SIGTERM. These manifests encode each defence and explain the failure it prevents. Interviewers often ask you to walk through a pod's shutdown timeline, and this step makes you able to.",
    "how": [
     "Build the images and load them into kind with scripts/build-and-load.sh, then run scripts/deploy-app.sh, which creates the database Secret with a random password and applies k8s with kustomize. Replace owner in k8s/kustomization.yaml with your GitHub user or org.",
     "Read k8s/api.yaml: 3 replicas, a hard zone topology spread, startup and liveness probes on /healthz, readiness on /readyz (checks the database), a native preStop sleep of 10 s because the image is distroless, and terminationGracePeriodSeconds 35 to cover the 10 s drain plus the app's 20 s graceful shutdown. Then read the PDB (minAvailable 2), the HPA (3 to 12 pods at 60 percent CPU) and the Postgres StatefulSet with its PVC and Velero pg_dump hook."
    ],
    "files": [
     "k8s/kustomization.yaml",
     "k8s/api.yaml",
     "k8s/api-pdb.yaml",
     "k8s/api-hpa.yaml",
     "k8s/postgres.yaml",
     "k8s/web.yaml",
     "scripts/build-and-load.sh",
     "scripts/deploy-app.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/build-and-load.sh dev",
      "./scripts/deploy-app.sh",
      "kubectl -n linkly get pods -o wide",
      "kubectl -n linkly get pdb,hpa"
     ]
    },
    "check": "Three api and three web pods run on three different nodes, postgres-0 is Running, the PDB allows 1 disruption, and a rollout restart under steady load shows zero errors."
   },
   {
    "h": "Load test and autoscale",
    "why": "An HPA that scales too late is worse than none, because latency breaks the SLO while new pods are still starting. You tune the CPU request, which is the base of the HPA percentage, and the target until the service scales out before p95 crosses 300 ms. The answer to how did you choose the HPA target should be a load test with numbers, not a default.",
    "how": [
     "Run load/load.js with k6. It ramps from 10 to 200 to 500 virtual users, holds the peak for 5 minutes, and has thresholds tied to the SLO: error rate under 1 percent, redirect p95 under 300 ms, create p95 under 500 ms. k6 exits with code 99 if a threshold fails.",
     "Watch the HPA and pod CPU in other terminals. If a threshold fails, change one thing at a time (CPU request, averageUtilization, maxReplicas, scale-up policy), apply again with kubectl apply -k k8s, and rerun. On kind, k6 shares your CPU with the cluster, so lower PEAK_VUS if k6 itself is saturated."
    ],
    "files": [
     "load/load.js",
     "load/steady.js",
     "k8s/api-hpa.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "k6 run --summary-export=load/results/run-1.json load/load.js",
      "kubectl -n linkly get hpa api -w",
      "kubectl -n linkly top pods"
     ]
    },
    "check": "A k6 run where every threshold passes and the HPA scaled above 3 replicas; p95, error rate and peak replicas are copied into targets.md."
   },
   {
    "h": "Back up and restore against the clock",
    "why": "A backup that has never been restored is a hope, not a backup. The answer to how do you know your backups work is a timed drill that includes the database volume and yields an achieved RTO and RPO to compare with your targets. It also surfaces a subtle point: a file-level copy of a running database is not guaranteed consistent, which is why a pre-backup hook writes a pg_dump first.",
    "how": [
     "Apply backup/schedule.yaml (every 15 minutes, 72 hour retention, chaos objects excluded). Start backup/canary-writer.sh in its own terminal so a row is written every 5 seconds, take a backup from the schedule, and let the canary keep writing for a few minutes after it.",
     "Run backup/restore-drill.sh. It deletes the linkly namespace, restores from the newest completed backup with velero restore create, waits for an end-to-end 302 on a link created before the disaster, and prints the achieved RTO (disaster to healthy) and achieved RPO (disaster time minus the newest restored row's created_at). The worst-case RPO by design is the schedule interval plus the backup duration."
    ],
    "files": [
     "backup/schedule.yaml",
     "backup/canary-writer.sh",
     "backup/restore-drill.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./backup/canary-writer.sh",
      "velero backup create --from-schedule linkly-15m --wait",
      "./backup/restore-drill.sh"
     ]
    },
    "check": "The drill prints an RTO and RPO, the probe link returns 302 after the restore, and the result is pasted into targets.md next to the targets."
   },
   {
    "h": "Run chaos experiments",
    "why": "Chaos engineering is a controlled experiment, not random breakage: a written hypothesis about the steady state, the smallest blast radius that tests it, and an abort condition decided before you start. That discipline is what interviewers listen for. Start with one pod, then a dependency (database latency), then infrastructure (a node).",
    "how": [
     "For each experiment, fill in the hypothesis section of its file in experiments first, start load/steady.js and wait 2 minutes for a baseline, then inject: chaos/01-pod-kill.yaml kills one api pod, chaos/02-db-latency.yaml adds 300 ms to Postgres replies for 5 minutes, chaos/03-node-drain.sh drains the worker without Postgres for 5 minutes, and chaos/04-cpu-stress.yaml is an optional CPU stress.",
     "Watch the SLO queries from targets.md and the pods, fill in the result table, then clean up. chaos/abort.sh is the big red button: it deletes all chaos objects and uncordons every node."
    ],
    "files": [
     "chaos/01-pod-kill.yaml",
     "chaos/02-db-latency.yaml",
     "chaos/03-node-drain.sh",
     "chaos/04-cpu-stress.yaml",
     "chaos/abort.sh",
     "experiments/01-pod-kill.md",
     "experiments/02-db-latency.md",
     "experiments/03-node-drain.md",
     "experiments/04-cpu-stress.md"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "k6 run load/steady.js",
      "kubectl apply -f chaos/01-pod-kill.yaml",
      "kubectl apply -f chaos/02-db-latency.yaml",
      "./chaos/03-node-drain.sh",
      "./chaos/abort.sh"
     ]
    },
    "check": "At least three experiment files have a hypothesis, blast radius, abort condition and a filled result table with evidence."
   },
   {
    "h": "Fix what you found and prove it",
    "why": "A chaos finding without a fix and a rerun is just a bug report. Typical first-run findings are a missing PDB, requests without timeouts, a single replica of something important, or probes that are too aggressive. Rerunning the same experiment after the fix closes the loop and gives you a concrete before and after story.",
    "how": [
     "Log every finding in findings-and-fixes.md. The worked example is one the manifests are set up to produce: during the node drain an evicted api pod can stay Pending, because the hard zone spread still counts the cordoned zone as a domain with zero pods.",
     "Fix it by adding nodeTaintsPolicy Honor to the zone constraint in k8s/api.yaml, apply, and rerun chaos/03-node-drain.sh. From the latency experiment, candidates are a server-side request timeout in the API or a larger connection pool via pool_max_conns in DATABASE_URL."
    ],
    "files": [
     "findings-and-fixes.md",
     "k8s/api.yaml"
    ],
    "check": "At least one finding is marked closed, with the same experiment rerun after the fix, the hypothesis holding and evidence linked."
   },
   {
    "h": "Produce a cost report",
    "why": "Reliability costs money, from three replicas to backups every 15 minutes, and seniors are expected to know how much and where to save. OpenCost breaks spend down by namespace and shows requested versus used resources, turning we could save money into dollars per month. On kind the prices come from a custom price list, so the numbers are estimates.",
    "how": [
     "Let OpenCost collect for a day, including a load test and an idle night. Port-forward the OpenCost service and run cost/opencost-report.sh for a per-namespace table projected to a month. Use cost/opencost-queries.md for requests versus usage per container, the hourly cost curve and PromQL versions.",
     "Fill in cost/cost-report.md: where the money goes, then the three biggest savings (right-size requests, scale non-production to zero overnight, spot capacity for stateless pods), each with evidence, the change, a dollar estimate with the arithmetic and the risk to the SLO. Update the prices in platform/opencost-values.yaml first."
    ],
    "files": [
     "cost/opencost-queries.md",
     "cost/opencost-report.sh",
     "cost/cost-report.md",
     "platform/opencost-values.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n opencost port-forward svc/opencost 9003:9003 9090:9090 &",
      "./cost/opencost-report.sh",
      "WINDOW=7d ./cost/opencost-report.sh"
     ]
    },
    "check": "cost/cost-report.md has a per-namespace table from real OpenCost output and three savings with dollar-per-month estimates and a total."
   },
   {
    "h": "Write it up and optionally rerun on EKS",
    "why": "The one-page report is what you bring to interviews: targets against measured results, what broke and what you fixed, and what it costs. It turns a weekend of commands into a story with numbers. Running the final version on EKS adds real prices and real node replacement but is optional.",
    "how": [
     "Fill in report.md from targets.md section 3, the experiment files, findings-and-fixes.md and cost/cost-report.md, and keep it to one page.",
     "For the cloud version follow cloud/eks.md: Karpenter or Cluster Autoscaler for node scaling, a real S3 bucket with Pod Identity instead of MinIO keys, CSI snapshots, and AWS Fault Injection Service for node and zone faults. Budget a few hours only and tear it down the same day. When done, run scripts/teardown.sh."
    ],
    "files": [
     "report.md",
     "cloud/eks.md",
     "scripts/teardown.sh"
    ],
    "check": "Someone new can read report.md in 3 minutes and say what the RPO and RTO are, whether they were met, what broke, what was fixed and what you would save."
   }
  ]
 },
 "mini-blue-green": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "06-blue-green",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/06-blue-green"
  },
  "steps": [
   {
    "h": "Create the cluster and build three releases",
    "why": "You need a cluster where you can watch traffic from the outside, the way users see it. The NodePort mapped to localhost:8080 sends your traffic through a real Service and kube-proxy, not through kubectl port-forward, which pins one pod and would hide the switch. Three image tags from the same source stand in for three releases, so the exercise is about release mechanics, not code.",
    "how": [
     "Run scripts/setup.sh to create the kind cluster bluegreen (1 control plane, 2 workers) and install Argo Rollouts with its Helm chart for phase 2. The chart version pin is at the top of the script; check the argo-helm releases page for a newer one.",
     "Run scripts/build-and-load.sh. It builds ../app once, tags the api as v1, v2 and v3, builds the web image as v1 and loads all of them into the kind nodes, so no registry is needed. Replace owner in the kustomization files if you use your own registry tags."
    ],
    "files": [
     "cluster/kind.yaml",
     "scripts/setup.sh",
     "scripts/build-and-load.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/setup.sh",
      "./scripts/build-and-load.sh",
      "kubectl get nodes",
      "kubectl -n argo-rollouts get pods"
     ]
    },
    "check": "Three nodes are Ready, the argo-rollouts controller is Running, and crictl images on a worker lists linkly-api v1, v2 and v3."
   },
   {
    "h": "Deploy the shared pieces and the blue colour",
    "why": "Blue-green duplicates the stateless tier only. Postgres and the web tier are shared, which is the strength (no data sync between colours) and the catch (both versions must work with the same schema at the same time). The active Service is the single point users go through, so its selector is the whole design.",
    "how": [
     "Run scripts/deploy-base.sh: it creates the linkly-db Secret with a random password, the namespace with the restricted Pod Security Standard, Postgres and web. Then kubectl apply -k phase1-manual creates api-blue with 3 pods on v1, api-green with 0 pods on v2, and the two Services.",
     "Read phase1-manual/services.yaml: api selects slot blue and api-preview selects slot green. Read the comment in k8s/base/web.yaml: nginx resolves the api ClusterIP once, and the ClusterIP never changes when the selector does, so a switch needs no reload and no DNS TTL."
    ],
    "files": [
     "scripts/deploy-base.sh",
     "k8s/base/postgres.yaml",
     "k8s/base/web.yaml",
     "phase1-manual/api-blue.yaml",
     "phase1-manual/api-green.yaml",
     "phase1-manual/services.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/deploy-base.sh",
      "kubectl apply -k phase1-manual",
      "kubectl -n linkly rollout status deploy/api-blue",
      "kubectl -n linkly get endpointslices -l kubernetes.io/service-name=api"
     ]
    },
    "check": "A POST to localhost:8080/api/links returns 201, and the api Service's endpoints are the three blue pod IPs."
   },
   {
    "h": "Deploy green and smoke test it through the preview Service",
    "why": "The point of blue-green is that the new version is fully deployed and testable before users reach it. Readiness probes only prove the process is up; a smoke test proves the user journeys work. Interviewers ask how you know green is good before you switch, and the answer is a preview endpoint plus an automated test.",
    "how": [
     "Scale api-green to 3 replicas and wait for the rollout. In GitOps you would change replicas from 0 to 3 in api-green.yaml with a pull request instead.",
     "Run scripts/smoke-test.sh api-preview. It port-forwards to the preview Service and checks /healthz, /readyz, creating a link and following it with an expected 302."
    ],
    "files": [
     "scripts/smoke-test.sh",
     "phase1-manual/api-green.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n linkly scale deploy/api-green --replicas 3",
      "kubectl -n linkly rollout status deploy/api-green",
      "./scripts/smoke-test.sh api-preview"
     ]
    },
    "check": "The script prints Smoke test PASSED, and users on localhost:8080 are still served only by blue."
   },
   {
    "h": "Switch traffic with zero downtime",
    "why": "A selector patch is one API call, but zero downtime depends on details: the target must have every replica Ready, existing connections to the old pods must be allowed to finish, and the old colour must stay up so a rollback is instant. You measure it with real traffic instead of assuming it.",
    "how": [
     "In one terminal run scripts/watch-traffic.sh 180: it creates a link and follows it about ten times a second through the web tier, printing per-second counts of 302 and anything else.",
     "In a second terminal run scripts/switch.sh green. It refuses if green is not fully Ready, reruns the smoke test, patches api to slot green and api-preview to slot blue, and prints the endpoints before and after."
    ],
    "files": [
     "scripts/watch-traffic.sh",
     "scripts/switch.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/watch-traffic.sh 180",
      "./scripts/switch.sh green",
      "kubectl -n linkly logs -f -l slot=green --prefix | grep redirect"
     ]
    },
    "check": "The watcher shows only 302 through the switch and ends with other=0, and the api endpoints are now the green pod IPs."
   },
   {
    "h": "Roll back instantly and decide when blue can go",
    "why": "Fast, boring rollback is the main reason teams pick blue-green. Because blue is still running and warm, rollback is the same one-call switch in the other direction: seconds, not a redeploy. The cost is double capacity until you are confident, so you need an explicit rule for when the old colour is scaled down.",
    "how": [
     "With traffic running, switch back to blue and then forward to green again. Note how long each takes and that no request fails.",
     "After a bake time you choose (for example 30 minutes of healthy SLO dashboards), scale api-blue to 0. The next release goes into the idle slot, so the colours ping-pong and neither is production permanently."
    ],
    "files": [
     "scripts/switch.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/switch.sh blue",
      "./scripts/switch.sh green",
      "kubectl -n linkly scale deploy/api-blue --replicas 0"
     ]
    },
    "check": "Both switches show zero non-302 responses, and after the scale-down switch.sh blue refuses with 0/0 ready pods instead of switching into nothing."
   },
   {
    "h": "Change the database without breaking either colour",
    "why": "Blue-green makes the app tier reversible, but the database is shared and not reversible. A migration that renames a column breaks blue the moment it runs, and a rollback to blue breaks too. Expand/contract splits a breaking change into backward-compatible steps, and how you handle schema changes in blue-green is the most common follow-up question on this topic.",
    "how": [
     "With both colours running and traffic on, apply db with kustomize. The Job runs db/01-expand.sql: it adds destination next to target, installs a trigger that keeps the two in sync whichever one a version writes, and backfills in committed batches of 1000 with a lock_timeout so it never blocks traffic.",
     "Read db/02-contract.sql and its header but do not run it: it drops target, which this app still reads. Contract runs a release later, once no running or rollback-able version needs the old column."
    ],
    "files": [
     "db/01-expand.sql",
     "db/02-contract.sql",
     "db/migrate-job.yaml",
     "db/kustomization.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -k db/",
      "kubectl -n linkly logs -f job/db-expand",
      "kubectl -n linkly exec postgres-0 -- psql -U linkly -d linkly -c \"SELECT code, target, destination FROM links ORDER BY created_at DESC LIMIT 3\""
     ]
    },
    "check": "The Job ends with rows_not_backfilled 0, traffic shows zero errors during the migration, and new links have both target and destination filled."
   },
   {
    "h": "Run the same release with Argo Rollouts",
    "why": "The manual version teaches the mechanism but relies on a human doing steps in the right order. The Argo Rollouts blueGreen strategy encodes them: new ReplicaSet, preview Service, smoke test as prePromotionAnalysis, an explicit promotion because autoPromotionEnabled is false, the switch, and a scaleDownDelaySeconds rollback window.",
    "how": [
     "Delete the phase 1 objects and apply phase2-rollouts/releases/v1. Watch the Rollout with kubectl argo rollouts get rollout api -n linkly --watch, start the traffic watcher, then apply releases/v2.",
     "Watch the new ReplicaSet come up behind api-preview, the smoke-test AnalysisRun run a Job and succeed, and the Rollout pause. Promote it. Read the numbered comment in base/rollout.yaml and the Job in base/analysis-smoke.yaml."
    ],
    "files": [
     "phase2-rollouts/base/rollout.yaml",
     "phase2-rollouts/base/services.yaml",
     "phase2-rollouts/base/analysis-smoke.yaml",
     "phase2-rollouts/releases/v1/kustomization.yaml",
     "phase2-rollouts/releases/v2/kustomization.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl delete -k phase1-manual",
      "kubectl apply -k phase2-rollouts/releases/v1",
      "kubectl argo rollouts get rollout api -n linkly --watch",
      "kubectl apply -k phase2-rollouts/releases/v2",
      "kubectl argo rollouts promote api -n linkly"
     ]
    },
    "check": "The v2 ReplicaSet is stable and active, the v1 ReplicaSet scales down after 120 s, the AnalysisRun is Successful, and the traffic watcher counted zero errors."
   },
   {
    "h": "Block a bad release and roll back",
    "why": "A release process is only as good as what it does with a bad version. v3 connects to the wrong database: its pods are Ready but every create returns 500, a bug readiness probes cannot see. The pre-promotion smoke test must abort the rollout and leave users on v2 without anyone having to act.",
    "how": [
     "Apply phase2-rollouts/releases/v3-bad and watch the Rollout: the AnalysisRun fails, the Rollout is aborted and Degraded, and api still points at the v2 ReplicaSet. Read the smoke Job log to see which check failed. Re-apply releases/v2 to restore the desired state, which in GitOps is reverting the v3 commit.",
     "For a rollback after a promotion, use kubectl argo rollouts undo followed by promote within scaleDownDelaySeconds, while the old ReplicaSet is still warm. Check the revision history first, because undo goes to the previous revision, and under Argo CD revert the commit instead of rolling back imperatively."
    ],
    "files": [
     "phase2-rollouts/releases/v3-bad/kustomization.yaml",
     "phase2-rollouts/base/analysis-smoke.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -k phase2-rollouts/releases/v3-bad",
      "kubectl -n linkly get analysisrun",
      "kubectl -n linkly get svc api -o jsonpath='{.spec.selector}'",
      "kubectl apply -k phase2-rollouts/releases/v2"
     ]
    },
    "check": "The traffic watcher shows zero errors during the v3 attempt, the AnalysisRun is Failed with create failed in the Job log, and after re-applying v2 the Rollout is Healthy."
   }
  ]
 },
 "mini-canary": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "07-canary-rollouts",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/07-canary-rollouts"
  },
  "steps": [
   {
    "h": "Create the cluster and the delivery platform",
    "why": "A canary needs three things besides the app: something that splits traffic by percentage (the Gateway), something that measures each version separately (Prometheus with pod labels), and a controller that moves the split and reads the measurements (Argo Rollouts). The router choice has a shelf life: ingress-nginx was retired in March 2026, and Gateway API weights are now the portable answer.",
    "how": [
     "Run scripts/setup.sh. It creates the kind cluster, installs Envoy Gateway v1.10.1 with the Gateway API CRDs, applies platform/gateway.yaml (an EnvoyProxy that asks for a ClusterIP Service on kind, the GatewayClass and the Gateway eg), installs a minimal Prometheus, and installs Argo Rollouts v1.11.0 with the Gateway API traffic router plugin v0.18.0.",
     "The plugin is a binary the controller downloads at start-up. setup.sh detects the architecture of the kind nodes, so Apple silicon gets the linux-arm64 build. Version pins are at the top of the script; check each project's releases page for newer ones."
    ],
    "files": [
     "scripts/setup.sh",
     "platform/gateway.yaml",
     "platform/prometheus-values.yaml",
     "platform/argo-rollouts-values.yaml",
     "cluster/kind.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/setup.sh",
      "kubectl -n envoy-gateway-system get gateway eg",
      "kubectl -n argo-rollouts logs deploy/argo-rollouts | grep -i plugin"
     ]
    },
    "check": "The Gateway eg is Programmed, the Argo Rollouts log shows the gatewayAPI plugin loaded, and prometheus-server is Running."
   },
   {
    "h": "Deploy release v1 behind the Gateway",
    "why": "The Rollout replaces the Deployment, and two Services over the same pods give the router two targets. Argo Rollouts adds rollouts-pod-template-hash to each Service selector so api-stable only matches stable pods and api-canary only canary pods. The HTTPRoute starts at 100/0 and from now on belongs to the controller.",
    "how": [
     "Run scripts/build-and-load.sh, then scripts/deploy-app.sh. It creates the database Secret (including two keys used only by the bad releases), applies releases/v1, and prepares the slow database role from db/slow-release.sql. Run scripts/port-forward.sh in another terminal to reach the gateway on localhost:8080.",
     "Read the step table at the top of k8s/base/api-rollout.yaml, then api-services.yaml and httproutes.yaml: the api route is separate from the web route so the plugin never touches the web route, and Argo CD must ignore its weights."
    ],
    "files": [
     "k8s/base/api-rollout.yaml",
     "k8s/base/api-services.yaml",
     "k8s/base/httproutes.yaml",
     "releases/v1/kustomization.yaml",
     "scripts/deploy-app.sh",
     "scripts/port-forward.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/build-and-load.sh",
      "./scripts/deploy-app.sh",
      "kubectl argo rollouts get rollout api -n linkly",
      "kubectl -n linkly get httproute linkly-api -o jsonpath='{.spec.rules[0].backendRefs}'"
     ]
    },
    "check": "The Rollout is Healthy with 4 pods, the api-stable selector includes rollouts-pod-template-hash, and the HTTPRoute weights are 100 and 0."
   },
   {
    "h": "Start steady load and measure a baseline",
    "why": "A threshold is only meaningful relative to what normal looks like. Without traffic a canary has no errors and passes, a silent false positive, so the template also checks that the canary receives requests. Measure the stable version's error rate and p95 under the same load first, then set thresholds with headroom.",
    "how": [
     "Run scripts/load.sh 60m 40. It runs k6 as a Job in the load namespace against the Envoy Gateway Service, 80 percent redirects and 20 percent creates at 40 requests a second, so every request goes through the weighted route. scripts/curl-loop.sh is a rougher alternative without k6.",
     "Port-forward Prometheus and run the analysis queries for all api pods: request rate by rollouts_pod_template_hash, error ratio, and p95 redirect latency from the histogram. Read k8s/base/analysis-template.yaml and set the p95 threshold to about twice your baseline if your machine is slow."
    ],
    "files": [
     "scripts/load.sh",
     "load/k6-canary.js",
     "load/k6-job.yaml",
     "scripts/curl-loop.sh",
     "k8s/base/analysis-template.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/load.sh 60m 40",
      "kubectl -n monitoring port-forward svc/prometheus-server 9090:80",
      "histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{namespace=\"linkly\",route=\"redirect\"}[1m])))"
     ]
    },
    "check": "About 40 requests a second spread over 4 pods with one hash, error rate 0, p95 well under 250 ms. The numbers are written down."
   },
   {
    "h": "Release v2 and watch it progress",
    "why": "This is the happy path you want to be boring. Watching it once in detail shows how the pieces connect: one canary pod, the plugin rewriting the HTTPRoute to 90/10, the AnalysisRun measuring the canary hash only, and each pause ending on time because every measurement passes.",
    "how": [
     "In one terminal watch the Rollout with kubectl argo rollouts get rollout api -n linkly --watch. In another apply releases/v2 and print the HTTPRoute weights every few seconds.",
     "Watch the AnalysisRun with kubectl get analysisrun -w, and in Prometheus see two hashes sharing traffic in roughly the weight ratio. kubectl argo rollouts dashboard gives a local UI on port 3100."
    ],
    "files": [
     "releases/v2/kustomization.yaml",
     "k8s/base/api-rollout.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl argo rollouts get rollout api -n linkly --watch",
      "kubectl apply -k releases/v2",
      "kubectl -n linkly get httproute linkly-api -o jsonpath='{.spec.rules[0].backendRefs[*].weight}'",
      "kubectl -n linkly get analysisrun -w"
     ]
    },
    "check": "The weights go 90/10, 75/25, 50/50 and back to 100/0 with v2 stable, the AnalysisRun is Successful, and k6 shows no failed checks."
   },
   {
    "h": "Release a version that fails requests and watch it abort",
    "why": "v3-bad-errors connects to the wrong database: its pods pass readiness, so Kubernetes alone would roll it out to everyone. At 10 percent weight, a tenth of requests fail for about 90 seconds; the analysis sees the canary error rate near 100 percent, fails twice and the controller aborts. What limits the blast radius of a bad deploy is a common interview question, and you will have numbers.",
    "how": [
     "Apply releases/v3-bad-errors and watch the Rollout. Describe the last AnalysisRun to see the error-rate measurements that failed.",
     "Restore a good desired state by applying releases/v2 again, which in GitOps is reverting the v3 commit."
    ],
    "files": [
     "releases/v3-bad-errors/kustomization.yaml",
     "k8s/base/analysis-template.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -k releases/v3-bad-errors",
      "kubectl argo rollouts get rollout api -n linkly --watch",
      "kubectl -n linkly get analysisrun",
      "kubectl apply -k releases/v2"
     ]
    },
    "check": "The Rollout is Degraded with an abort caused by the error-rate metric, the HTTPRoute is back to 100/0, and you recorded the time to abort and the number of failed requests."
   },
   {
    "h": "Release a version that is only slow",
    "why": "Many bad releases do not fail, they degrade: a missing index or an extra network hop. Error-rate checks pass them. v3-bad-latency answers every request correctly 300 ms later, so this step proves the p95 check works and shows why latency is measured per route.",
    "how": [
     "Apply releases/v3-bad-latency and watch the Rollout and the AnalysisRun.",
     "Read db/slow-release.sql: for the linkly_slow role, search_path puts a view in front of the links table that sleeps 300 ms per row returned, so the same binary becomes slow without errors. When it has aborted, apply releases/v2 again."
    ],
    "files": [
     "releases/v3-bad-latency/kustomization.yaml",
     "db/slow-release.sql"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -k releases/v3-bad-latency",
      "kubectl argo rollouts get rollout api -n linkly --watch",
      "kubectl apply -k releases/v2"
     ]
    },
    "check": "error-rate stays Successful while p95-latency fails with values between 0.25 and 0.5, and the rollout aborts with zero failed requests in k6."
   },
   {
    "h": "Operate it like production",
    "why": "Automation needs manual overrides and a clear story for its own failures. If Prometheus is down, measurements end in Error and after consecutiveErrorLimit the rollout aborts: fail safe, not fail open. If Argo CD manages the route, it fights the controller unless the weights are ignored. Knowing these answers separates following a tutorial from running it.",
    "how": [
     "During a v2 to v1 release, try pause, promote, abort and retry, and watch what each does to the HTTPRoute weights.",
     "Scale prometheus-server to 0 during a rollout and watch the AnalysisRun error out and the rollout abort, then scale it back. Add an ignoreDifferences entry for the linkly-api HTTPRoute backendRefs to your Argo CD Application."
    ],
    "files": [
     "k8s/base/httproutes.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -k releases/v1",
      "kubectl argo rollouts pause api -n linkly",
      "kubectl argo rollouts promote api -n linkly",
      "kubectl argo rollouts abort api -n linkly",
      "kubectl argo rollouts retry rollout api -n linkly",
      "kubectl -n monitoring scale deploy/prometheus-server --replicas 0"
     ]
    },
    "check": "You can explain what each command did to the weights, and the Prometheus-down experiment ended in an aborted rollout rather than a promoted one."
   }
  ]
 },
 "mini-istio": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "08-istio-mesh",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/08-istio-mesh"
  },
  "steps": [
   {
    "h": "Install Istio in sidecar mode",
    "why": "A mesh is a platform component with its own lifecycle, so install it the way you will upgrade it: Helm charts pinned to one Istio version, base for the CRDs and istiod for the control plane, plus the Gateway API CRDs, which Istio implements but does not ship. Interviewers ask sidecar or ambient and why: ambient is GA since Istio 1.24, but this project's L7 features (fault injection, per-route retries, outlier detection) are stable in sidecar mode while VirtualService on the ambient data plane is still Alpha in 1.32.",
    "how": [
     "Run scripts/setup.sh. It creates the kind cluster, installs the Gateway API v1.7.0 CRDs, installs Istio 1.32.1 with the istio/base and istio/istiod Helm charts, and applies the Prometheus, Grafana and Kiali addons from the release-1.32 branch so they match the control plane.",
     "Read platform/istiod-values.yaml: Envoy access logs to stdout (their response flags matter later), holdApplicationUntilProxyStarts so the app waits for its sidecar, and small sidecar requests for a laptop."
    ],
    "files": [
     "scripts/setup.sh",
     "platform/istiod-values.yaml",
     "cluster/kind.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/setup.sh",
      "kubectl -n istio-system get pods",
      "istioctl version"
     ]
    },
    "check": "istiod, prometheus, grafana and kiali are Running in istio-system and istioctl version shows 1.32 for client and control plane."
   },
   {
    "h": "Deploy Linkly into the mesh",
    "why": "Joining the mesh is a namespace label plus a restart: the injector adds an Envoy sidecar to every new pod. What changes your design is identity: each workload gets a certificate for its ServiceAccount, so one ServiceAccount per workload stops being optional, because authorization will match on it.",
    "how": [
     "Run scripts/build-and-load.sh and scripts/deploy-app.sh. They create the Secret, apply k8s with kustomize (namespace with istio-injection enabled, ServiceAccounts, Postgres, web, api-v1, api-v2, a broken api pod scaled to 0, fortio, and the Istio Gateway with its HTTPRoute), then the DestinationRule subsets and a 90/10 VirtualService.",
     "Run scripts/port-forward.sh for the app on localhost:8080 and scripts/dashboards.sh for Kiali, create a link and send a few hundred requests so the graph has data."
    ],
    "files": [
     "scripts/deploy-app.sh",
     "k8s/namespace.yaml",
     "k8s/app/serviceaccounts.yaml",
     "k8s/app/api-service.yaml",
     "k8s/gateway.yaml",
     "scripts/port-forward.sh",
     "scripts/dashboards.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/build-and-load.sh",
      "./scripts/deploy-app.sh",
      "./scripts/port-forward.sh",
      "kubectl -n linkly get pods"
     ]
    },
    "check": "Every pod in linkly shows 2/2, Kiali draws gateway to web to api v1 and v2 to postgres, and istioctl analyze reports no errors."
   },
   {
    "h": "Turn on strict mTLS and prove it",
    "why": "With auto mTLS, sidecar-to-sidecar traffic is already encrypted, but the default PERMISSIVE mode still accepts plaintext, so anything without a sidecar can call your services unauthenticated. STRICT closes that. How do you know mTLS is enforced is the follow-up, and the answer is a test from outside the mesh, not a dashboard padlock.",
    "how": [
     "Run scripts/mtls-check.sh before and after applying mesh/01-peer-authentication.yaml. It calls the api in plaintext from a pod in the legacy namespace, which has no sidecar, and through the mesh from fortio.",
     "Read the comments in the PeerAuthentication: namespace-level STRICT, the mesh-wide alternative in istio-system, and why you roll it out namespace by namespace."
    ],
    "files": [
     "mesh/01-peer-authentication.yaml",
     "scripts/mtls-check.sh",
     "legacy/curl.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/mtls-check.sh",
      "kubectl apply -f mesh/01-peer-authentication.yaml",
      "./scripts/mtls-check.sh"
     ]
    },
    "check": "Before STRICT the legacy pod gets an HTTP 404 from the api; after STRICT its connection is reset while fortio still gets through, and Kiali shows padlocks on every edge."
   },
   {
    "h": "Deny by default, then allow the call graph",
    "why": "mTLS proves who is calling; authorization decides whether they may. Without policies any workload can call any other, so one compromised pod can reach the database. Deny by default plus one ALLOW rule per edge, by ServiceAccount principal, method and path, is zero trust inside the cluster and documents the call graph.",
    "how": [
     "Apply mesh/02-authorization.yaml: allow-nothing (an ALLOW policy with no rules denies everything), then gateway and fortio to web, web and fortio to api for GET /r/* and POST /api/links only, and api to postgres on port 5432.",
     "Test the user path through the gateway, then a denied path: fortio calling /metrics on the api, and fortio opening a TCP connection to postgres. Read the postgres sidecar's access log for the RBAC denial."
    ],
    "files": [
     "mesh/02-authorization.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -f mesh/02-authorization.yaml",
      "curl -s -o /dev/null -w '%{http_code}\\n' localhost:8080/r/$CODE",
      "kubectl -n linkly exec deploy/fortio -c fortio -- fortio curl http://api:8080/metrics",
      "kubectl -n linkly logs statefulset/postgres -c istio-proxy --tail=5 | grep -i rbac"
     ]
    },
    "check": "The user path still returns 302, /metrics returns 403 RBAC access denied, the fortio connection to postgres is closed with an rbac_access_denied reason, and the app keeps working."
   },
   {
    "h": "Shift traffic from v1 to v2",
    "why": "The mesh decouples deployed from released. Both versions run, and a VirtualService sets the exact percentage per request in the caller's sidecar, independent of replica counts. Moving it is a config change with no restarts, the same primitive Argo Rollouts drives with its Istio router.",
    "how": [
     "Start a 10 minute fortio load against a redirect, then change the weights in mesh/20-virtualservice-split.yaml from 90/10 to 50/50 to 0/100, applying after each change. In GitOps each step is a pull request.",
     "Watch the split in Kiali with Traffic Distribution enabled and in Prometheus with istio_requests_total summed by destination_version."
    ],
    "files": [
     "mesh/20-virtualservice-split.yaml",
     "mesh/10-destination-rule.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n linkly exec deploy/fortio -c fortio -- fortio load -qps 20 -t 10m http://api:8080/r/$CODE &",
      "kubectl apply -f mesh/20-virtualservice-split.yaml",
      "sum by (destination_version) (rate(istio_requests_total{reporter=\"source\",destination_service_name=\"api\"}[1m]))"
     ]
    },
    "check": "The per-version request rate follows each weight change within seconds and fortio reports only 302 responses."
   },
   {
    "h": "Timeouts, retries and fault injection",
    "why": "A timeout bounds how long a slow dependency can hold the caller's connections, retries hide transient failures but can multiply load or duplicate non-idempotent work, and fault injection lets you test both on purpose. Doing it in the mesh gives every service the same behaviour without code changes, which is the usual answer to why a service mesh.",
    "how": [
     "Apply mesh/30-virtualservice-resilience.yaml: 100 percent v2, routes for the x-chaos header (delay 3 s, slow 12 s, abort 50 percent with 503) without retries or timeouts because Istio does not combine them with faults, GET redirects with a 2 s timeout and 2 retries of 500 ms each, and POST retries only on 5xx and connection errors with no per-try timeout so a retry can never duplicate a link.",
     "Send requests with each x-chaos value through the gateway, time them, and read web's sidecar access log for the DI and FI response flags. The 12 s delay is cut off by nginx's own 10 s timeout in web."
    ],
    "files": [
     "mesh/30-virtualservice-resilience.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl apply -f mesh/30-virtualservice-resilience.yaml",
      "time curl -s -o /dev/null -w '%{http_code}\\n' -H 'x-chaos: delay' localhost:8080/r/$CODE",
      "time curl -s -o /dev/null -w '%{http_code}\\n' -H 'x-chaos: slow' localhost:8080/r/$CODE",
      "kubectl -n linkly logs deploy/web -c istio-proxy --tail=30"
     ]
    },
    "check": "delay answers 302 after about 3 s, slow returns 504 after about 10 s, about half the abort requests return 503, and the access log shows DI and FI flags."
   },
   {
    "h": "Circuit breaking and outlier detection",
    "why": "Retries alone keep sending traffic to a bad pod and pay for every failure twice. Outlier detection ejects a pod that keeps returning 5xx, and connection pool limits make an overloaded service fail fast with 503 instead of queueing until everything times out. Interviewers like the difference and the response flags that prove which one fired.",
    "how": [
     "Scale api-v2-broken to 1: it points at the wrong database, passes readiness, and fails every create with 500. Run a POST load from fortio and read the Envoy stats: fortio sees almost no errors but upstream_rq_retry climbs. Apply mesh/40-destination-rule-outlier.yaml, rerun, and see ejections_active at 1 and retries stop growing.",
     "Apply mesh/50-circuit-breaker-demo.yaml (one connection, one pending request), run fortio with 3 concurrent connections and no rate limit, and count 503 responses and upstream_rq_pending_overflow. Re-apply the outlier DestinationRule and scale the broken pod back to 0."
    ],
    "files": [
     "k8s/app/api-v2-broken.yaml",
     "mesh/40-destination-rule-outlier.yaml",
     "mesh/50-circuit-breaker-demo.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "kubectl -n linkly scale deploy/api-v2-broken --replicas 1",
      "kubectl -n linkly exec deploy/fortio -c fortio -- fortio load -qps 20 -t 60s -content-type application/json -payload '{\"url\":\"https://example.com/f\"}' http://api:8080/api/links",
      "kubectl -n linkly exec deploy/fortio -c istio-proxy -- pilot-agent request GET stats | grep -E 'upstream_rq_retry:|ejections_active|pending_overflow'",
      "kubectl apply -f mesh/40-destination-rule-outlier.yaml",
      "kubectl apply -f mesh/50-circuit-breaker-demo.yaml",
      "kubectl -n linkly exec deploy/fortio -c fortio -- fortio load -c 3 -qps 0 -n 60 http://api:8080/r/$CODE"
     ]
    },
    "check": "With retries only, errors are hidden but retries climb; with outlier detection one host is ejected; under the demo limits many requests return 503 with flag UO and pending_overflow is non-zero."
   },
   {
    "h": "Observe and debug the mesh",
    "why": "The mesh's everyday value is uniform telemetry: every request between every workload has the same golden signals without touching code. When the mesh itself misbehaves you need to see what Envoy was told (istioctl proxy-config) and what it did (access logs and stats). Debugging the mesh broke my app is what makes you trusted to run one.",
    "how": [
     "With scripts/dashboards.sh running, use Kiali for the graph and its Istio Config validation, Grafana's Istio Service and Workload dashboards for success rate and latency per version, and Prometheus for istio_requests_total by response code and response flags and istio_request_duration_milliseconds for p95.",
     "Use istioctl analyze, istioctl proxy-config routes and cluster on deploy/web, and istioctl proxy-status to see the configuration istiod pushed to each sidecar."
    ],
    "files": [
     "scripts/dashboards.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "./scripts/dashboards.sh",
      "istioctl analyze -n linkly",
      "istioctl proxy-config routes deploy/web -n linkly --name 8080 -o json",
      "istioctl proxy-config cluster deploy/web -n linkly --fqdn api.linkly.svc.cluster.local",
      "istioctl proxy-status"
     ]
    },
    "check": "You can show the success rate and p95 per api version in Grafana, the same numbers from PromQL, and the routes and clusters web's sidecar received from istiod."
   }
  ]
 },
 "mini-vault-ha": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "09-vault-ha",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/09-vault-ha"
  },
  "steps": [
   {
    "h": "Create the cluster and a private CA",
    "why": "Vault without TLS sends tokens and secrets in clear text between pods, and Raft peers would accept anyone who can reach port 8201. Each certificate must list every name clients and peers use (the Service, each pod's stable DNS name, and 127.0.0.1 for the CLI inside the pod), or the join fails with an x509 error. Interviewers ask how your Vault nodes trust each other.",
    "how": [
     "Copy this folder and the shared app/ folder side by side. cluster-up.sh creates a kind cluster with one control plane and three workers (one Raft voter per node), the namespaces and the HashiCorp Helm repo.",
     "gen-tls.sh creates a private CA and server certificates for the main cluster and the unsealer, and stores them as Secrets vault-tls, vault-transit-tls and vault-ca (the CA alone, for the Vault Secrets Operator). Read its SAN list."
    ],
    "files": [
     "kind/kind-config.yaml",
     "scripts/cluster-up.sh",
     "scripts/gen-tls.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/cluster-up.sh",
      "scripts/gen-tls.sh",
      "kubectl get nodes",
      "kubectl -n vault get secret vault-tls"
     ]
    },
    "check": "Four nodes are Ready, and gen-tls.sh prints SANs that include vault-0.vault-internal and IP Address 127.0.0.1."
   },
   {
    "h": "Stand up the unsealer for transit auto-unseal",
    "why": "A Vault node starts sealed and cannot read its own data until it has the root key. With Shamir keys every pod restart needs people to type key shares, so the cluster is only as available as your on-call team. Auto-unseal hands that job to a KMS, here a second Vault's transit engine; the trade-off is that the KMS becomes a dependency and losing its key loses the data.",
    "how": [
     "transit-up.sh installs a standalone Vault in namespace vault-transit, initialises it with one key share (lab only), unseals it, enables the transit engine and creates the key autounseal.",
     "It writes a policy that can only encrypt and decrypt with that key, creates a periodic orphan token with it, and stores a seal transit stanza containing the token in Secret vault/vault-transit-seal, so the token never sits in a ConfigMap."
    ],
    "files": [
     "values/transit-values.yaml",
     "policies/autounseal.hcl",
     "scripts/transit-up.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/transit-up.sh",
      "kubectl -n vault-transit exec vault-transit-0 -- vault status"
     ]
    },
    "check": "The transit Vault reports Sealed false, and Secret vault-transit-seal contains a seal stanza with key_name autounseal."
   },
   {
    "h": "Deploy the 3-node Raft cluster and initialise it",
    "why": "Integrated Raft storage removes the separate Consul cluster Vault used to need: the pods replicate data themselves and elect a leader. Three voters tolerate one failure, five tolerate two, and only the leader is active while standbys forward requests. You initialise once, on one node; with auto-unseal you get recovery keys, which cannot decrypt anything.",
    "how": [
     "vault-up.sh installs chart hashicorp/vault 0.35.0 (Vault 2.2.2) with values/vault-values.yaml: Raft with setNodeId, a TLS listener, three retry_join blocks that verify the leader with the CA, Kubernetes service registration, an audit volume and extraArgs that add the seal file.",
     "It runs vault operator init with 5 recovery shares and a threshold of 3 on vault-0, saves the output to .secrets/vault-init.json (git-ignored), and waits while vault-1 and vault-2 join and unseal on their own."
    ],
    "files": [
     "values/vault-values.yaml",
     "scripts/vault-up.sh",
     "scripts/lib.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/vault-up.sh",
      "kubectl -n vault get pods -o wide -L vault-active"
     ]
    },
    "check": "raft list-peers shows three voters with one leader, each pod runs on a different node, and exactly one pod has vault-active=true."
   },
   {
    "h": "Postgres, Kubernetes auth and the database secrets engine",
    "why": "A static database password lives forever and is shared by every replica. A dynamic credential is created per consumer, expires on its own and can be revoked by lease during an incident. Kubernetes auth lets a workload prove its identity with its service account token, which Vault checks through the TokenReview API, instead of a pre-shared secret.",
    "how": [
     "postgres-up.sh deploys Postgres 17 with the Linkly schema, a linkly_app group role with SELECT and INSERT on links, and a vault_admin user with CREATEROLE and ADMIN OPTION on linkly_app (required since Postgres 16).",
     "vault-configure.sh enables a file audit device, sets autopilot to clean up dead voters, enables Kubernetes auth with a role bound to service account linkly-api in namespace linkly (audience vault), configures the database engine, rotates vault_admin's password so only Vault knows it, and creates role linkly-api with VALID UNTIL and IN ROLE linkly_app. Lab TTLs are 10 minutes, maximum 30."
    ],
    "files": [
     "k8s/postgres/postgres.yaml",
     "scripts/postgres-up.sh",
     "scripts/vault-configure.sh",
     "policies/linkly-api.hcl",
     "../app/api/schema.sql"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/postgres-up.sh",
      "scripts/vault-configure.sh",
      "kubectl -n linkly exec postgres-0 -- psql -U postgres -d linkly -c '\\du'"
     ]
    },
    "check": "Reading database/creds/linkly-api returns a v-... username with a 10m lease, and that user appears in Postgres as a member of linkly_app."
   },
   {
    "h": "Deliver the credential with the Vault Secrets Operator",
    "why": "The Agent Injector adds a sidecar, the CSI provider mounts files, and VSO syncs into a normal Kubernetes Secret, so the app needs no changes. The catch interviewers probe: an app that reads its credential once at start-up must be restarted when it changes, which VSO's rolloutRestartTargets does as a rolling restart with no downtime when there are two replicas and maxUnavailable is 0.",
    "how": [
     "vso-up.sh installs VSO 2.0.0, builds linkly-api:dev from ../app/api, loads it into kind and applies k8s/linkly: the ServiceAccount, a VaultConnection that verifies Vault with the CA, a VaultAuth using the Kubernetes method, and a VaultDynamicSecret.",
     "The VaultDynamicSecret renders only DATABASE_URL into Secret linkly-db, renews the lease at 67 percent of its TTL, revokes it when deleted, and restarts the linkly-api Deployment when the credential changes. Port-forward the API, create a link, then watch the pods roll when the 30-minute maximum TTL is reached."
    ],
    "files": [
     "k8s/linkly/00-serviceaccount.yaml",
     "k8s/linkly/10-vault-connection.yaml",
     "k8s/linkly/20-vault-dynamic-secret.yaml",
     "k8s/linkly/30-api.yaml",
     "scripts/vso-up.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/vso-up.sh",
      "kubectl -n linkly get secret linkly-db -o jsonpath='{.data}' | jq 'keys'",
      "kubectl -n linkly port-forward svc/linkly-api 8080:8080 &",
      "curl -s -XPOST localhost:8080/api/links -d '{\"url\":\"https://example.com\"}'",
      "kubectl -n linkly get pods -w"
     ]
    },
    "check": "The Secret holds only DATABASE_URL, the POST returns 201 with a code, and after the maximum TTL the lease id changes and the API pods restart with no failed requests."
   },
   {
    "h": "Back up and restore with Raft snapshots",
    "why": "HA protects against a node dying, not against someone deleting a secrets engine or a bad upgrade, which replicate to every node instantly. Raft snapshots are the backup, and Community Edition has no built-in scheduler (automated snapshots are Enterprise), so you schedule them yourself. An untested backup is a hope, so you rehearse the restore.",
    "how": [
     "snapshot.sh drill saves a snapshot, overwrites secret/backup-test, restores the snapshot and checks the original value is back.",
     "The CronJob logs in with the Kubernetes auth role vault-snapshot, whose policy can only read sys/storage/raft/snapshot, saves through the vault-active Service, verifies the file with snapshot inspect and keeps the newest 24. snapshot.sh cronjob runs it once now."
    ],
    "files": [
     "scripts/snapshot.sh",
     "k8s/backup/snapshot-cronjob.yaml",
     "policies/snapshot.hcl"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/snapshot.sh drill",
      "scripts/snapshot.sh cronjob"
     ]
    },
    "check": "The drill prints Restore drill passed with matching before and after values, and the CronJob log ends with saved /snapshots/vault-TIMESTAMP.snap."
   },
   {
    "h": "Failover test: kill the leader",
    "why": "You only know HA works once you have watched it fail over. Raft elects a new leader within seconds of missed heartbeats, the vault-active Service follows it, and the restarted pod rejoins as a follower and unseals itself. Measuring the gap gives you a real number, and the test shows the app keeps working because it holds database credentials, not a live dependency on Vault.",
    "how": [
     "failover-test.sh prints the Raft peers, sends one request per second to the API in the background, deletes the leader pod and polls the vault-active label until a different pod has it.",
     "Run it again with the node argument to stop the leader's whole kind node container, which is closer to losing a machine, then start the node again and watch the pod rejoin."
    ],
    "files": [
     "scripts/failover-test.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/failover-test.sh",
      "scripts/failover-test.sh node",
      "kubectl -n vault get pods -L vault-active -w",
      "scripts/down.sh --purge   # when you are finished"
     ]
    },
    "check": "The script prints a new leader and the seconds it took, the app reports 0 failed requests, and list-peers shows three voters again once the old pod is back."
   }
  ]
 },
 "mini-java-pipeline": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "10-java-enterprise-pipeline",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/10-java-enterprise-pipeline"
  },
  "steps": [
   {
    "h": "Build and test the app",
    "why": "The pipeline can only be as good as the build it wraps: if mvn verify is not green and repeatable on a clean machine, every later stage is noise. The build already enforces a few habits: Flyway owns the schema and Hibernate only validates it, tests need no database, and the version comes from a revision property so CI decides it. Interviewers ask how you version build artifacts.",
    "how": [
     "Create a public GitHub repo and copy this folder into it. Build with a local JDK 25 and Maven, or with the pinned Maven container if you have no Java installed.",
     "Read app/pom.xml (Spring Boot 4.2 starters, WAR packaging, flatten and JaCoCo plugins), application.yaml (every setting overridable by environment variables, no passwords) and the two Flyway migrations."
    ],
    "files": [
     "app/pom.xml",
     "app/src/main/resources/application.yaml",
     "app/src/main/resources/db/migration/V1__create_items.sql",
     "app/src/test/java/com/example/inventory/item/ItemServiceTest.java",
     "app/src/test/java/com/example/inventory/web/ItemControllerTest.java"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "mvn -q -B -f app/pom.xml verify",
      "# or, with no Java installed:",
      "docker run --rm -v \"$PWD/app\":/app -w /app maven:3.10.2-eclipse-temurin-25-noble mvn -q -B verify"
     ]
    },
    "check": "The build exits 0 with 8 tests and 0 failures, and app/target/inventory.war exists."
   },
   {
    "h": "Bring up the toolchain with Docker Compose",
    "why": "In a company these are five teams' servers; here they are one Compose file so you can see every connection. Order matters: Jenkins needs a SonarQube token and a Nexus user that only exist after those are configured, so up.sh starts them first, configures them over their APIs, and starts Jenkins last. Nothing is clicked in a UI, so the environment can be rebuilt identically.",
    "how": [
     "Copy .env.example to .env, set GIT_REPO_URL to your repo and replace every change-me, then push the folder to GitHub.",
     "Run scripts/up.sh. Read compose.yaml while it runs: exact image tags, health checks, ports bound to 127.0.0.1 only, the fixed network name cicd, and the Docker socket mount on Jenkins with its warning."
    ],
    "files": [
     "compose.yaml",
     ".env.example",
     "scripts/up.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "cp .env.example .env   # then edit it",
      "scripts/up.sh",
      "docker compose ps"
     ]
    },
    "check": "Every service is healthy, and Jenkins on port 8080, SonarQube on 9000 and Nexus on 8081 accept the passwords from .env."
   },
   {
    "h": "Nexus: one place for every artifact",
    "why": "An artifact repository makes builds reproducible and safe: downloads go through a proxy, so a registry outage or a deleted package does not break builds and a bad version can be blocked in one place, and releases are stored immutably so you can redeploy exactly what was tested. Expect questions on proxy repositories and snapshot versus release.",
    "how": [
     "nexus-setup.sh replaces the generated admin password, accepts the Community Edition EULA through the REST API (Nexus serves nothing until you do), disables anonymous access, enables the Docker Bearer Token realm and creates the docker-hosted registry on port 8082 with immutable tags.",
     "It also creates user ci with a role limited to the Maven repositories and the Docker repository. ci/settings.xml points Maven at maven-public and reads the ci credentials from environment variables."
    ],
    "files": [
     "scripts/nexus-setup.sh",
     "ci/settings.xml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "curl -s -o /dev/null -w '%{http_code}\\n' http://localhost:8081/repository/maven-public/   # 401",
      "set -a; . ./.env; set +a",
      "echo \"$NEXUS_CI_PASSWORD\" | docker login localhost:8082 -u ci --password-stdin"
     ]
    },
    "check": "Anonymous requests get 401, docker login as ci succeeds, and the UI lists maven-public, maven-releases, maven-snapshots and docker-hosted."
   },
   {
    "h": "SonarQube: a quality gate that can stop a release",
    "why": "Static analysis only matters if it can fail the build. A quality gate turns findings into a yes or no decision, and gating on new code stops debt growing without failing a legacy codebase on day one. The webhook matters too: without it the pipeline waits for the gate until it times out.",
    "how": [
     "sonar-setup.sh changes the default admin password, creates the Inventory gate (new coverage under 80 percent, new duplication over 3 percent, new reliability or security issues worse than A, unreviewed hotspots, or overall coverage under 60 percent fail it) and makes it the default.",
     "It registers the webhook http://jenkins:8080/sonarqube-webhook/ and writes a global analysis token into .env as SONAR_TOKEN, which Jenkins reads at start-up."
    ],
    "files": [
     "scripts/sonar-setup.sh"
    ],
    "check": "Quality Gates shows Inventory gate as the default with six conditions, Webhooks lists jenkins, and .env contains a SONAR_TOKEN."
   },
   {
    "h": "Jenkins as code: JCasC, pinned plugins and the job",
    "why": "A Jenkins configured by clicking is a snowflake nobody can rebuild after a failed upgrade. Configuration as Code plus pinned plugins baked into the image makes Jenkins disposable. Credentials come from environment variables, and sh steps use single-quoted strings so secrets are expanded by the shell rather than interpolated by Groovy into logs.",
    "how": [
     "Read jenkins/Dockerfile (LTS base, Docker CLI only, plugins installed from plugins.txt) and jenkins/casc/jenkins.yaml: local admin, a permission matrix, four credentials, the SonarQube server and a Job DSL pipelineJob that reads the Jenkinsfile from your repo.",
     "Open the Jenkinsfile and follow the first stages: build and test in a pinned Maven container on the cicd network, withSonarQubeEnv, then waitForQualityGate. Run the inventory job with DEPLOY_TARGET set to tomcat."
    ],
    "files": [
     "jenkins/Dockerfile",
     "jenkins/plugins.txt",
     "jenkins/casc/jenkins.yaml",
     "Jenkinsfile"
    ],
    "check": "The inventory job exists without being created by hand, and the first build shows 8 passing tests, a coverage report and a passed Quality gate stage."
   },
   {
    "h": "Publish, containerise and scan",
    "why": "Build once, deploy many: the artifact you tested is the one you ship, so the WAR is published to Nexus with a unique version and later deployed from there instead of being rebuilt. The image is scanned before it is pushed, so a known-exploitable CVE never reaches the registry. Gate only on fixable CRITICAL findings; gating on everything makes teams switch scanners off.",
    "how": [
     "Publish WAR to Nexus runs mvn deploy with revision 1.0.BUILD_NUMBER. Build image uses app/Dockerfile: a Temurin 25 JRE, non-root user 10001, the WAR started with java -jar.",
     "Trivy scan archives the full report and then fails on fixable CRITICAL findings, honouring .trivyignore where every exception needs a reason, owner and expiry. Push image to Nexus logs in with password-stdin and pushes localhost:8082/inventory:1.0.N."
    ],
    "files": [
     "Jenkinsfile",
     "app/Dockerfile",
     ".trivyignore"
    ],
    "check": "maven-releases contains inventory-1.0.N.war, docker-hosted contains inventory:1.0.N, and the build has trivy-report.txt as an artifact."
   },
   {
    "h": "Deploy to Tomcat or as a container, and smoke test",
    "why": "Many enterprises still run WARs on Tomcat, and you will be asked how you deploy without copying files by hand: the manager text API, called by a deploy-only user from an allow-listed network. The container path runs the same artifact the modern way. Either way, a deploy is not done until a health check says so.",
    "how": [
     "Read tomcat/Dockerfile, entrypoint.sh and manager-context.xml: manager app only, a deployer user with the manager-script role, non-root runtime. The Deploy to Tomcat stage downloads the WAR from Nexus, uploads it to the manager API and waits for /inventory/actuator/health; Flyway migrates MySQL on start-up.",
     "Run the job again with DEPLOY_TARGET set to container to run the image from Nexus on port 8090. Smoke-test both."
    ],
    "files": [
     "tomcat/Dockerfile",
     "tomcat/entrypoint.sh",
     "tomcat/manager-context.xml",
     "scripts/wait-healthy.sh",
     "scripts/smoke-test.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/smoke-test.sh                          # Tomcat",
      "scripts/smoke-test.sh http://localhost:8090    # container"
     ]
    },
    "check": "Both smoke tests print Smoke test passed, and flyway_schema_history in MySQL shows versions 1 and 2 applied successfully."
   },
   {
    "h": "Prove the gates work",
    "why": "A gate you have never seen fail is decoration. Breaking each one on purpose shows the pipeline stops at the right stage and that nothing after it runs, which is the story interviewers want: we caught this problem at that stage, before production.",
    "how": [
     "Break one thing at a time and push: a failing assertion in ItemServiceTest stops Build and unit test; new untested logic fails the Quality gate; an old JRE base image with critical CVEs fails Trivy scan before the push; replaying an existing version is rejected by Nexus; a wrong datasource URL fails the health check.",
     "Revert each change and confirm the previous good version kept serving throughout. When finished, run scripts/down.sh, or down.sh --purge to delete all data."
    ],
    "files": [
     "app/src/test/java/com/example/inventory/item/ItemServiceTest.java",
     "app/Dockerfile",
     "scripts/down.sh"
    ],
    "check": "Each failure stops at the expected stage with later stages skipped, and scripts/smoke-test.sh still passes against the last good deployment."
   }
  ]
 },
 "mini-gha-aks": {
  "repo": {
   "root": "https://github.com/iyanu27/devops-capstones",
   "folder": "11-gha-to-aks",
   "url": "https://github.com/iyanu27/devops-capstones/tree/main/11-gha-to-aks"
  },
  "steps": [
   {
    "h": "Create the repo and prepare Terraform",
    "why": "The federated credentials trust one exact repository name, so the repo must exist and its name be final before Terraform runs. The subject string is case-sensitive, and a mismatch is the most common reason azure/login fails with AADSTS700213. Remote state is optional for a weekend, but say in interviews that you would use it.",
    "how": [
     "Create a public GitHub repo, copy this folder and the shared app/ folder into it, and log in with az login.",
     "Copy infra/terraform.tfvars.example to terraform.tfvars and set subscription_id and github_repo. Optionally create a state storage account with the script and copy backend.tf.example to backend.tf."
    ],
    "files": [
     "infra/terraform.tfvars.example",
     "infra/backend.tf.example",
     "scripts/create-state-storage.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "gh repo create gha-to-aks --public --clone && cd gha-to-aks",
      "az login",
      "cp infra/terraform.tfvars.example infra/terraform.tfvars   # edit it",
      "terraform -chdir=infra init"
     ]
    },
    "check": "gh repo view prints exactly the OWNER/REPO you put in github_repo, and terraform init succeeds."
   },
   {
    "h": "Provision ACR and AKS with Terraform",
    "why": "A cluster's security model is set at creation and is painful to change later. This one has the OIDC issuer and workload identity on, Entra ID authentication with Azure RBAC and local accounts disabled (no shared admin kubeconfig to leak), ACR without its admin user, and nodes pulling images with the kubelet identity. Azure CNI overlay with Cilium makes NetworkPolicies real.",
    "how": [
     "Run terraform plan and apply with the azurerm 5.x provider; AKS takes about 10 minutes.",
     "Read infra/main.tf: the OIDC and workload identity flags, local_account_disabled, the Entra ID RBAC block, the patch upgrade channel, the autoscaling node pool, network_profile, the AcrPull assignment for the kubelet identity and the cluster-admin assignment for you."
    ],
    "files": [
     "infra/versions.tf",
     "infra/variables.tf",
     "infra/main.tf",
     "infra/outputs.tf"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "terraform -chdir=infra plan -out tf.plan",
      "terraform -chdir=infra apply tf.plan",
      "terraform -chdir=infra output"
     ]
    },
    "check": "The outputs show the ACR login server, AKS name and an OIDC issuer URL, and az aks show reports OIDC issuer, workload identity and disabled local accounts all true."
   },
   {
    "h": "Read the federated identities",
    "why": "This is the heart of no secrets. Instead of one service principal with a client secret that can do everything, three identities each trust one GitHub subject and hold only what that job needs: build can push to ACR from main, and dev and prod can deploy only into their own namespace from a job running in that GitHub environment. A pull request cannot deploy because its subject matches nothing.",
    "how": [
     "Read infra/github_oidc.tf: issuer token.actions.githubusercontent.com, audience api://AzureADTokenExchange, subjects for ref main and for each environment, and the role assignments (AcrPush, Cluster User Role, RBAC Writer scoped to one namespace).",
     "List the federated credentials and role assignments Azure created for the prod identity."
    ],
    "files": [
     "infra/github_oidc.tf"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "rg=$(terraform -chdir=infra output -raw resource_group)",
      "az identity list -g \"$rg\" -o table",
      "az role assignment list --all --assignee \"$(terraform -chdir=infra output -json deploy_client_ids | jq -r .prod)\" -o table"
     ]
    },
    "check": "The prod identity trusts subject repo:OWNER/REPO:environment:prod and has only the Cluster User Role and RBAC Writer scoped to namespaces/linkly-prod."
   },
   {
    "h": "Bootstrap the namespaces",
    "why": "The deploy identities are namespace-scoped on purpose, so they cannot create namespaces, a cluster-level action. An admin creates them once with Pod Security Admission set to restricted. With local accounts disabled even the admin goes through Entra ID with kubelogin, so every kubectl call is attributable in the audit log.",
    "how": [
     "bootstrap-namespaces.sh downloads a kubeconfig, converts it to kubelogin, waits for your cluster-admin role assignment to propagate, and creates linkly-dev and linkly-prod with the restricted Pod Security labels."
    ],
    "files": [
     "scripts/bootstrap-namespaces.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/bootstrap-namespaces.sh",
      "kubectl get ns -l pod-security.kubernetes.io/enforce=restricted"
     ]
    },
    "check": "Both namespaces exist with the restricted label."
   },
   {
    "h": "GitHub environments, reviewers and variables",
    "why": "Environments are where GitHub enforces who may deploy where: required reviewers, allowed branches and environment-scoped variables. Because the OIDC subject includes the environment name, the approval gate and the Azure permission are tied together. Everything stored is a variable, not a secret: client, tenant and subscription ids identify things but grant nothing on their own.",
    "how": [
     "github-setup.sh sets repository variables from the Terraform outputs, creates dev and prod with a main-only branch policy, adds you as required reviewer on prod, and sets AZURE_CLIENT_ID per environment."
    ],
    "files": [
     "scripts/github-setup.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/github-setup.sh YOUR_GITHUB_USERNAME",
      "gh variable list",
      "gh variable list --env prod",
      "gh secret list   # empty"
     ]
    },
    "check": "Settings, Environments shows prod with one required reviewer and main as the only deployment branch, and the repo has no secrets."
   },
   {
    "h": "Build, push and deploy to dev",
    "why": "Build once, deploy many: images are tagged with the commit SHA and built once, and dev and prod deploy that same tag, so prod runs exactly what dev tested. helm upgrade with rollback-on-failure and wait makes a deploy all or nothing, and a smoke test through the public load balancer proves the whole path, not just that pods started.",
    "how": [
     "Read .github/workflows/deploy.yml: id-token write only on jobs that log in, every action pinned to a commit SHA, the build job using the build identity to push to ACR, and the dev job running in the dev environment.",
     "Read scripts/deploy.sh and the chart values, then push to main and watch the run."
    ],
    "files": [
     ".github/workflows/deploy.yml",
     ".github/workflows/ci.yml",
     "scripts/deploy.sh",
     "scripts/smoke-test.sh",
     "chart/linkly/values.yaml",
     "chart/values-dev.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "git add . && git commit -m \"GitHub Actions to AKS\" && git push",
      "gh run watch"
     ]
    },
    "check": "ACR holds linkly-api and linkly-web with a 12-character SHA tag, the dev job summary shows a URL, and Linkly works there."
   },
   {
    "h": "Promote to prod and prove the guardrails",
    "why": "The approval is the change-control step auditors and interviewers care about, and it only means something if it cannot be bypassed. You prove three things: prod waits for a human, a pull request cannot get Azure credentials at all, and a broken release rolls itself back.",
    "how": [
     "Approve the waiting prod job; it deploys the same tag. Open a pull request: ci.yml tests and lints without any Azure login, and adding azure/login there fails with AADSTS700213 because the pull_request subject matches no federated credential.",
     "Break readiness in values-dev.yaml with a wrong DATABASE_URL in api.extraEnv and push: after the timeout the dev deploy rolls back and prod is never offered. Revert it."
    ],
    "files": [
     "chart/values-prod.yaml",
     "chart/linkly/templates/api-deployment.yaml"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "helm history linkly -n linkly-prod",
      "helm history linkly -n linkly-dev"
     ]
    },
    "check": "prod shows the approved revision, the PR run has no Azure login, and the broken dev deploy ends with a rollback revision while the old version keeps serving."
   },
   {
    "h": "Tear down",
    "why": "AKS nodes, the load balancer and public IPs bill by the hour whether used or not. Uninstalling the Helm releases first lets Kubernetes remove the Azure load balancer rules and IPs cleanly before Terraform deletes the cluster.",
    "how": [
     "teardown.sh uninstalls both releases, deletes the namespaces and runs terraform destroy. Add --github to also delete the environments and variables."
    ],
    "files": [
     "scripts/teardown.sh"
    ],
    "code": {
     "lang": "bash",
     "src": [
      "scripts/teardown.sh --github",
      "az group list --query \"[?contains(name,'linkly')]\" -o table"
     ]
    },
    "check": "No resource group containing linkly is left, including the MC_ node resource group."
   }
  ]
 }
};
