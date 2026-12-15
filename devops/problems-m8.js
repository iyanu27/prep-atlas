window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    "id": "pb-m8-argocd-sync-loop",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Argo CD app stuck OutOfSync and re-syncing every few minutes",
    "tags": [
      "gitops",
      "argo-cd",
      "kubernetes",
      "admission-webhooks"
    ],
    "prompt": "The payments Application in Argo CD has auto-sync with self-heal enabled. Since the platform team installed a service mesh and a policy engine last week, it shows OutOfSync permanently. The sync history shows a new successful sync roughly every 3 minutes, around 480 syncs a day, Pods are healthy and traffic is fine, but the noise is drowning real alerts and the team worries that every sync restarts pods. Find the cause and fix it properly.",
    "hints": [
      "Look at exactly which fields Argo CD says differ. Is it the same field every time?",
      "Who else writes to this object after Argo CD applies it? Think mutating admission webhooks, controllers and API server defaulting.",
      "Argo CD has two separate tools here: changing how it diffs, and telling it which differences to ignore."
    ],
    "solution": [
      {
        "h": "Confirm the loop and find the differing fields",
        "p": [
          "Start by finding out what Argo CD thinks is different, because the fix depends entirely on which fields and who changes them. Use the CLI rather than the UI so you can see the exact paths. Check whether the live object really changes after each sync (generation and ReplicaSet count). managedFields shows which controllers own fields, such as an HPA owning spec.replicas; note that changes made by a mutating webhook are recorded under the manager of the original request, so webhook mutations show up as owned by Argo CD itself."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "argocd app get payments --refresh            # status and which resources are OutOfSync",
            "argocd app diff payments                     # exact field-level diff, desired vs live",
            "argocd app history payments | tail -5        # confirm sync every ~3 minutes",
            "",
            "# Who wrote the drifting fields? managedFields lists field managers per field",
            "kubectl -n payments get deploy payments -o yaml --show-managed-fields | less",
            "kubectl -n payments get deploy payments -o jsonpath='{.metadata.generation}{\"\\n\"}'",
            "kubectl -n payments get rs -l app=payments     # new ReplicaSets = real pod restarts",
            "",
            "# Which mutating webhooks touch Deployments or Pods?",
            "kubectl get mutatingwebhookconfigurations",
            "kubectl get mutatingwebhookconfiguration NAME -o yaml | grep -A6 rules"
          ]
        }
      },
      {
        "h": "Root causes",
        "p": [
          "In this scenario the diff shows two kinds of drift. First, the new policy engine has a mutating webhook (for example a Kyverno mutate rule) that adds a team label and a default securityContext to every Deployment's pod template. Argo CD applies the manifest from Git, which does not contain those fields, the webhook adds them back, the live object differs from desired, and self-heal syncs again, forever. Because the webhook re-adds identical values, the stored object usually ends up unchanged and pods are not restarted. But if a mutation is non-deterministic, such as a timestamp annotation or an image tag resolved to a new digest, each sync changes the pod template and rolls every pod, which is why you check the ReplicaSet count.",
          "Second, there are fields the API server defaults that are written differently in Git, such as resources written as cpu: 0.5 while the server stores 500m, or an empty field set explicitly. Client-side diff compares raw YAML against live state with normalisation heuristics, so these can show as permanent differences even though nothing actually changes."
        ],
        "list": [
          "Mutating admission webhooks: policy engines, sidecar injectors, image digest resolvers, cloud provider webhooks.",
          "Other controllers writing to the same object: an HPA owning spec.replicas, cert-manager injecting a caBundle into webhook configs, operators adding annotations.",
          "API server defaulting and quantity normalisation, compared by client-side diff.",
          "Helm charts generating random values (passwords, checksums with timestamps) on every render."
        ]
      },
      {
        "h": "Fix it properly",
        "p": [
          "First switch on server-side diff. Argo CD then asks the API server for a server-side apply dry run of the desired manifest and compares the result with live state, so defaulting and quantity normalisation are done by the API server itself. Mutating webhook changes are excluded from that dry run by default; add IncludeMutationWebhook=true so the predicted state includes what the webhook will add, and the webhook drift disappears. Pair it with server-side apply for syncs so field ownership is tracked through managedFields.",
          "For fields that other actors legitimately own, tell Argo CD to ignore them with ignoreDifferences, scoped tightly to the kind and path. Add RespectIgnoreDifferences=true to sync options so that a sync does not overwrite those fields either. For the HPA, ignore spec.replicas and remove replicas from the manifest. Where the mutation is something the team actually wants, the cleanest fix can be to put the field in Git so desired and live agree."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: argoproj.io/v1alpha1",
            "kind: Application",
            "metadata:",
            "  name: payments",
            "  namespace: argocd",
            "  annotations:",
            "    argocd.argoproj.io/compare-options: ServerSideDiff=true,IncludeMutationWebhook=true",
            "spec:",
            "  ignoreDifferences:",
            "    - group: apps",
            "      kind: Deployment",
            "      jqPathExpressions:                    # fallback if a webhook is non-deterministic",
            "        - .spec.template.metadata.annotations[\"policy.example.com/mutated-at\"]",
            "    - group: apps",
            "      kind: Deployment",
            "      jsonPointers: [/spec/replicas]        # owned by the HPA",
            "  syncPolicy:",
            "    automated: { prune: true, selfHeal: true }",
            "    syncOptions: [ServerSideApply=true, RespectIgnoreDifferences=true]"
          ]
        }
      },
      {
        "h": "Verify and prevent",
        "p": [
          "After the change, argocd app diff payments should be empty and the sync history should stop growing. Check that the Deployment's generation and ReplicaSet count are stable over an hour, which proves pods are no longer being churned.",
          "Prevention: enable server-side diff globally in argocd-cmd-params-cm (controller.diff.server.side: true) so every app benefits. Require that anyone adding a mutating webhook documents which fields it writes, and add matching ignoreDifferences in a shared config (resource.customizations in argocd-cm can ignore fields for a kind across all apps). Alert when an Application syncs more than a few times an hour without a new Git revision, because a sync loop is always a bug and can hide a real outage behind constant restarts."
        ]
      }
    ]
  },
  {
    "id": "pb-m8-gitops-40-clusters",
    "type": "design",
    "diff": "H",
    "title": "Design GitOps for 40 clusters across 3 regions with promotion and rollback",
    "tags": [
      "gitops",
      "multi-cluster",
      "argo-cd",
      "flux",
      "progressive-delivery"
    ],
    "prompt": "You run 40 Kubernetes clusters: 4 dev, 6 staging and 30 prod spread across us, eu and apac, about 15 prod clusters per region pair being active-active. Around 120 services from 25 teams deploy an average of 300 times a day in total, plus platform add-ons like ingress, cert-manager and monitoring. Today each team runs kubectl from CI with long-lived admin credentials, and last month a bad config rolled to every prod cluster in 4 minutes. Design a GitOps setup that gives safe promotion, fast rollback, regional blast-radius limits and auditability.",
    "hints": [
      "Decide the topology first: one central Argo CD, one per region, or an agent in every cluster. What does each do to blast radius and credentials?",
      "How do you express 'this cluster is prod in eu, wave 2' as data so generators can use it?",
      "Promotion and rollback are Git operations plus progressive delivery. Where does each check happen and who can bypass it?",
      "What happens to deploys when the GitOps control plane itself is down?"
    ],
    "solution": [
      {
        "h": "Requirements and scope",
        "p": [
          "Functional: every change to any cluster comes from Git; promotion dev to staging to prod with gates; prod rollout in waves per region; rollback in minutes; teams self-serve within their namespaces; platform team owns add-ons. Non-functional: no CI system holds cluster credentials; a bad change reaches at most one canary cluster before automated checks; full audit of who changed what; the GitOps system survives losing a region.",
          "Scale numbers drive the design: 40 clusters times roughly 130 apps is about 5,000 Applications, 300 changes a day, and peaks of maybe 50 syncs a minute. That is large for one Argo CD instance but comfortable when split by region and sharded."
        ]
      },
      {
        "h": "Topology: a hub per region plus one for non-prod",
        "p": [
          "Run four Argo CD instances: one for dev and staging, and one per prod region (us, eu, apac), each in its own small management cluster inside that region. Each hub manages only its region's clusters, so a compromised or broken hub affects one region, credentials stay regional, and reconciliation traffic stays local. A single global hub would be a single point of failure holding admin credentials to all 40 clusters; an agent per cluster removes that but makes fleet-wide visibility and ApplicationSets harder. Regional hubs are the middle ground.",
          "Within each hub, run the HA install, shard the application controller across replicas (roughly one shard per 5 to 8 clusters), scale repo-servers for manifest rendering, and use Git webhooks so syncs start within seconds without aggressive polling. Expose all hubs through one SSO-backed dashboard or a read-only aggregator for fleet visibility."
        ]
      },
      {
        "h": "Repos, cluster inventory and ApplicationSets",
        "p": [
          "One platform repo holds add-ons, tenant setup (namespaces, quotas, RBAC, network policies) and the cluster inventory. Each team has a config repo with a Helm chart or Kustomize base and per-environment overlays; the app source repos are separate. CI builds, signs and pushes the image, then a bot opens a PR updating the dev overlay. CI never talks to a cluster.",
          "The inventory is labelled cluster Secrets generated from a file per cluster: env, region, wave (canary, 1, 2, 3) and capability flags. ApplicationSets combine a cluster generator with a git generator, so a new cluster is one file and a PR. Use applicationsSync: create-update so a generator mistake cannot delete prod Applications, and AppProjects per team restricting source repos, destination namespaces and cluster-scoped kinds."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# clusters/prod-eu-3.yaml -> rendered into an Argo CD cluster Secret",
            "name: prod-eu-3",
            "server: https://prod-eu-3.k8s.internal:6443",
            "labels:",
            "  env: prod",
            "  region: eu",
            "  wave: \"2\"          # canary | 1 | 2 | 3",
            "  tier: active-active",
            "",
            "# Prod overlay pins versions per wave so promotion is explicit",
            "# team-payments-config/checkout/prod/versions.yaml",
            "canary: { image: checkout:1.42.0 }",
            "wave1:  { image: checkout:1.41.3 }",
            "wave2:  { image: checkout:1.41.3 }",
            "wave3:  { image: checkout:1.41.3 }"
          ]
        }
      },
      {
        "h": "Promotion and progressive delivery",
        "p": [
          "Promotion is a sequence of small PRs, automated by a promotion tool like Kargo or a promotion bot, each gated by verification. Dev auto-deploys on merge. Staging is promoted when dev integration tests pass. Prod goes canary cluster per region first, then wave 1 (about 10 percent of clusters), wave 2 (about 40 percent), wave 3 (the rest), with a soak time between waves and never more than one region's wave in flight at once for active-active pairs. Each step bumps the version for the next wave in the prod overlay.",
          "Inside each cluster, Argo Rollouts runs a canary with AnalysisTemplates against Prometheus: error rate, p99 latency and saturation for the canary pods compared to stable. A failing analysis aborts in seconds and returns traffic to stable without human action. The promotion bot reads Rollout health from the hub before opening the next wave's PR, so a regression stops at the canary cluster. Platform add-ons follow the same waves with Argo CD sync waves for ordering within a cluster.",
          "Emergency fixes use the same path with shorter soak times, not a bypass. A break-glass role exists for when GitOps is down, is time-limited and audited, and every manual change is followed by a Git commit."
        ]
      },
      {
        "h": "Rollback, failure modes and DR",
        "list": [
          "Bad release in one cluster: Rollouts aborts automatically; the bot opens a revert PR so Git matches reality.",
          "Bad release noticed after full rollout: revert the version bump commit in the prod overlay; all waves pick it up, or roll back wave by wave if the old version also carries risk. Images are immutable and pinned by digest, so rollback is deterministic.",
          "Bad config that breaks the Argo CD hub or a CRD: waves limit this to the canary cluster; add-on changes also go through the canary cluster first.",
          "Regional hub down: workloads keep running because GitOps is not in the data path; only deploys in that region pause. Rebuild from its own Git-managed install, restore cluster credentials from the secret store and apply the root app.",
          "Git provider outage: no deploys, nothing breaks. Keep a read-only mirror if deploy availability matters.",
          "Mass deletion risk: create-update policy on ApplicationSets, prune protection annotations on critical resources, and branch protection plus CODEOWNERS on prod paths."
        ],
        "p": [
          "Measure rollback as a number: target under 5 minutes from decision to all prod clusters on the previous version, and test it in game days."
        ]
      },
      {
        "h": "Security and audit",
        "p": [
          "Remove all long-lived kubeconfigs from CI. Hubs authenticate to clusters with short-lived workload identity where the cloud supports it (EKS Pod Identity or IRSA, GKE and AKS workload identity), otherwise with scoped service account tokens rotated automatically. Secrets come from External Secrets Operator backed by the cloud secret manager per region. Images are signed in CI and verified by an admission policy (Kyverno or Sigstore policy-controller) in every cluster.",
          "Audit is Git history plus required reviews: branch protection, signed commits for prod paths, CODEOWNERS so the owning team and platform team approve their areas. Argo CD SSO with RBAC per AppProject means a team can only sync or view its own apps, and sync events are shipped to the central log store."
        ]
      },
      {
        "h": "Follow-ups an interviewer might push on",
        "list": [
          "Why not Flux? It would be fine with an agent per cluster and Flux Kustomizations per wave; you trade the central UI and ApplicationSets for no central credentials.",
          "Config drift between regions: generate overlays from the same base and diff them in CI; ban region-specific forks of app config.",
          "Database schema changes: keep migrations backward compatible (expand and contract) so code can roll back without data rollback.",
          "How to measure success: change failure rate, time to restore, percent of changes going through GitOps (target 100), and count of break-glass uses."
        ],
        "p": [
          "Summarise the trade-off clearly: regional hubs plus waves cost some delivery speed (a full prod rollout may take a few hours) in exchange for a bounded blast radius, which is the right call after an incident where a bad change hit every cluster in four minutes."
        ]
      }
    ]
  },
  {
    "id": "pb-m8-idp-service-in-a-day",
    "type": "design",
    "diff": "M",
    "title": "Design an internal developer platform: new service to production in under a day",
    "tags": [
      "platform-engineering",
      "backstage",
      "golden-path",
      "kubernetes"
    ],
    "prompt": "Your company has 300 engineers in 40 teams. Getting a new service to production currently takes about 3 weeks: 14 tickets across infra, networking, security and SRE, a hand-written Helm chart, manual DNS and TLS, a database request that waits on a DBA, and copying dashboards from another service. Leadership wants a new service in production, with monitoring and on-call, in under one working day, with a platform team of 6 engineers. Design the platform and the plan to get there.",
    "hints": [
      "Map the current 3 weeks step by step. Which steps are waiting rather than working?",
      "What is the smallest set of golden paths that covers most new services?",
      "Where does each of the 14 tickets go: automated, self-service with guardrails, or removed?",
      "How will you prove the one-day target is met, and keep it met?"
    ],
    "solution": [
      {
        "h": "Clarify and measure the current path",
        "p": [
          "Ask which kinds of services are most common (say 70 percent are HTTP APIs with a Postgres database), what compliance requirements exist, and what 'production' means: real traffic, monitoring, alerts and an on-call rotation. Then do value stream mapping on two or three recent launches. Typically almost all of the 3 weeks is waiting in queues for approvals and hand-offs, not hands-on work.",
          "Define the target precisely: from clicking 'create service' to a hello-world version taking production traffic behind TLS with dashboards, alerts and on-call wired, in under 8 working hours, with no tickets. Set a baseline today and report this number monthly."
        ]
      },
      {
        "h": "High-level design",
        "p": [
          "The platform has five layers, each replacing a set of tickets. A developer portal (Backstage) with a catalog and software templates as the front door. Golden path templates that generate a repo with app skeleton, Dockerfile, CI workflow, Helm chart values and catalog-info.yaml. A paved CI/CD path: shared reusable CI workflows that build, test, scan, sign and push, plus GitOps (Argo CD ApplicationSets) that deploy any service whose config folder exists. Self-service infrastructure through platform APIs (Crossplane compositions or Terraform modules behind a PR) for databases, queues and buckets. Built-in operability: dashboards, SLO alerts and on-call routing generated from the catalog entry."
        ],
        "list": [
          "Template run creates: repo from skeleton, branch protection, CI, catalog entry with owner, a PR to the team's GitOps config folder for dev, staging and prod, and a Database claim.",
          "Merge the GitOps PR: ApplicationSet picks up the new folder, namespace with quotas, RBAC and network policies is created from the tenant template.",
          "DNS and TLS are automatic: ExternalDNS creates records from the HTTPRoute or Ingress host, cert-manager issues certificates.",
          "Observability by default: the chart includes a ServiceMonitor, a standard Grafana dashboard is provisioned per service, and SLO alerts (via Sloth or Pyrra) route to the owning team's on-call schedule read from the catalog.",
          "Security by default: image scanning and signing in CI, admission policies (Kyverno) for non-root, resource limits and signed images, secrets via External Secrets."
        ]
      },
      {
        "h": "Turning tickets into guardrails",
        "p": [
          "Go through the 14 tickets one by one. Each becomes automated (DNS, TLS, namespace, CI setup, dashboards), self-service within policy (database up to size medium, public ingress for the standard domain), or an asynchronous review that does not block launch (security review of a standard golden path is done once for the template, not per service). Only genuinely risky choices keep a human approval, such as a new external data processor or a database larger than the policy allows.",
          "Database waits are usually the longest. A Database composite resource with a size enum creates an encrypted Postgres instance with backups, a user and a connection Secret delivered via External Secrets. Non-prod can use an in-cluster operator like CloudNativePG for speed; prod uses the managed cloud service. Either way it takes minutes, not days."
        ]
      },
      {
        "h": "Rollout plan with 6 engineers",
        "list": [
          "Month 1: value stream map, pick one golden path (HTTP API plus Postgres), build reusable CI workflow and Helm library chart, launch with one friendly pilot team.",
          "Month 2: GitOps onboarding by folder, automatic DNS and TLS, tenant namespace template, default dashboards and alerts. Measure the pilot's time to production.",
          "Month 3: Backstage catalog and the first software template wrapping everything above; Database platform API.",
          "Months 4 to 6: second golden path (event consumer or frontend), scorecards, docs, migrate willing existing services, deprecate the ticket forms that are now redundant.",
          "Team split: 2 on CI/CD and GitOps, 2 on infra APIs and Kubernetes, 1 on portal and templates, 1 on observability, with a rotating 'platform support' duty to answer users."
        ],
        "p": [
          "Prioritise working automation over the portal UI. A template plus a pipeline gets most of the gain; Backstage makes it discoverable and adds the catalog."
        ]
      },
      {
        "h": "Failure modes and trade-offs",
        "p": [
          "Golden paths rot: services created from v1 of the template drift from v3. Mitigate with shared library charts and reusable CI workflows referenced by version, so most updates are a version bump PR opened by a bot (Renovate). Teams off the path: allow it, but they own their pipeline and must pass the same scorecard checks. Platform becomes a bottleneck: everything is self-service through Git and APIs, and the platform team's own on-call covers the shared components with SLOs.",
          "Backstage is a cost: plan one engineer's worth of maintenance or pick a managed portal. Too much abstraction hides Kubernetes completely and makes debugging hard, so let developers see their pods, logs and events from the portal and with kubectl read access in their namespaces."
        ]
      },
      {
        "h": "Measuring success",
        "p": [
          "Primary: time from template run to first production request, tracked automatically from template run timestamps and first successful prod sync, target under 8 hours for 90 percent of new services. Secondary: golden path adoption for new services, tickets to platform per month, DORA metrics for teams on the path versus off it, and a quarterly developer survey score on 'how easy is it to ship a new service'. Report these to leadership to justify the platform team, and use scorecards to steer next quarter's work."
        ]
      }
    ]
  },
  {
    "id": "pb-m8-staticsite-operator",
    "type": "implement",
    "diff": "H",
    "title": "Implement a Kubebuilder reconcile loop for a StaticSite CRD",
    "tags": [
      "kubernetes",
      "operators",
      "go",
      "kubebuilder",
      "controller-runtime"
    ],
    "prompt": "Your platform team wants developers to publish static sites by creating one resource: a StaticSite with spec.image, spec.replicas (default 2) and spec.port (default 8080). Using Kubebuilder and controller-runtime, write the CRD Go types and the Reconcile function. The controller must create or update a Deployment and a ClusterIP Service named after the StaticSite, recreate them if someone deletes them, clean them up when the StaticSite is deleted, and report status.availableReplicas, status.url, status.observedGeneration and a Ready condition. It must be idempotent: running Reconcile repeatedly with no spec change must not modify the children.",
    "hints": [
      "Use controllerutil.CreateOrUpdate with a mutate function, and set an owner reference with SetControllerReference so garbage collection and Owns() do the heavy lifting.",
      "Idempotency trap: if you replace the whole container struct, server-defaulted fields disappear and every reconcile becomes an update. Mutate only the fields you own.",
      "Deployment selectors are immutable. Update status through the status subresource and use metav1.Condition with meta.SetStatusCondition."
    ],
    "solution": [
      {
        "h": "Approach",
        "p": [
          "Scaffold with kubebuilder init --domain example.com --repo example.com/staticsite-operator and kubebuilder create api --group web --version v1alpha1 --kind StaticSite. The types file defines the schema through markers: validation, defaults, the status subresource and printer columns. make manifests turns those into the CRD YAML and RBAC.",
          "The reconcile function follows the standard shape: fetch the parent, compute desired children, create-or-update each with an owner reference, then write status from what is observed. No finalizer is needed because everything we create lives in the cluster and is cleaned up by garbage collection through owner references."
        ]
      },
      {
        "h": "CRD types",
        "p": [
          "Replicas is a pointer so that an explicit 0 (scale to zero) is distinguishable from 'not set'. Conditions use the standard metav1.Condition type with listType=map keyed by type, which lets server-side apply and strategic merges treat each condition as its own entry."
        ],
        "code": {
          "lang": "go",
          "src": [
            "// api/v1alpha1/staticsite_types.go",
            "package v1alpha1",
            "",
            "import (",
            "    metav1 \"k8s.io/apimachinery/pkg/apis/meta/v1\"",
            ")",
            "",
            "// StaticSiteSpec is the desired state. Markers generate the OpenAPI schema.",
            "type StaticSiteSpec struct {",
            "    // Image that serves the site content (e.g. nginx with files baked in).",
            "    // +kubebuilder:validation:MinLength=1",
            "    Image string \u0060json:\"image\"\u0060",
            "",
            "    // Number of pods. Defaults to 2.",
            "    // +kubebuilder:validation:Minimum=0",
            "    // +kubebuilder:validation:Maximum=20",
            "    // +kubebuilder:default=2",
            "    // +optional",
            "    Replicas *int32 \u0060json:\"replicas,omitempty\"\u0060",
            "",
            "    // Container port the web server listens on.",
            "    // +kubebuilder:validation:Minimum=1",
            "    // +kubebuilder:validation:Maximum=65535",
            "    // +kubebuilder:default=8080",
            "    // +optional",
            "    Port int32 \u0060json:\"port,omitempty\"\u0060",
            "}",
            "",
            "// StaticSiteStatus is the observed state, written only by the controller.",
            "type StaticSiteStatus struct {",
            "    // Generation of the spec this status reflects.",
            "    ObservedGeneration int64 \u0060json:\"observedGeneration,omitempty\"\u0060",
            "    AvailableReplicas  int32 \u0060json:\"availableReplicas,omitempty\"\u0060",
            "    // In-cluster URL of the Service.",
            "    URL string \u0060json:\"url,omitempty\"\u0060",
            "",
            "    // +listType=map",
            "    // +listMapKey=type",
            "    // +optional",
            "    Conditions []metav1.Condition \u0060json:\"conditions,omitempty\"\u0060",
            "}",
            "",
            "// +kubebuilder:object:root=true",
            "// +kubebuilder:subresource:status",
            "// +kubebuilder:resource:shortName=ss",
            "// +kubebuilder:printcolumn:name=\"Image\",type=string,JSONPath=\".spec.image\"",
            "// +kubebuilder:printcolumn:name=\"Available\",type=integer,JSONPath=\".status.availableReplicas\"",
            "// +kubebuilder:printcolumn:name=\"Age\",type=date,JSONPath=\".metadata.creationTimestamp\"",
            "",
            "// StaticSite is the Schema for the staticsites API.",
            "type StaticSite struct {",
            "    metav1.TypeMeta   \u0060json:\",inline\"\u0060",
            "    metav1.ObjectMeta \u0060json:\"metadata,omitempty\"\u0060",
            "",
            "    Spec   StaticSiteSpec   \u0060json:\"spec,omitempty\"\u0060",
            "    Status StaticSiteStatus \u0060json:\"status,omitempty\"\u0060",
            "}",
            "",
            "// +kubebuilder:object:root=true",
            "",
            "// StaticSiteList contains a list of StaticSite.",
            "type StaticSiteList struct {",
            "    metav1.TypeMeta \u0060json:\",inline\"\u0060",
            "    metav1.ListMeta \u0060json:\"metadata,omitempty\"\u0060",
            "    Items           []StaticSite \u0060json:\"items\"\u0060",
            "}",
            "",
            "func init() {",
            "    // SchemeBuilder is declared in the scaffolded groupversion_info.go.",
            "    SchemeBuilder.Register(&StaticSite{}, &StaticSiteList{})",
            "}"
          ]
        }
      },
      {
        "h": "Controller: setup, RBAC and the Deployment",
        "p": [
          "RBAC markers generate the ClusterRole: read on StaticSites, write on their status, and full control of Deployments and Services. The mutate function edits the existing object in place rather than building a new one, which is what keeps repeated reconciles from producing updates."
        ],
        "code": {
          "lang": "go",
          "src": [
            "// internal/controller/staticsite_controller.go",
            "package controller",
            "",
            "import (",
            "    \"context\"",
            "    \"fmt\"",
            "",
            "    appsv1 \"k8s.io/api/apps/v1\"",
            "    corev1 \"k8s.io/api/core/v1\"",
            "    \"k8s.io/apimachinery/pkg/api/meta\"",
            "    metav1 \"k8s.io/apimachinery/pkg/apis/meta/v1\"",
            "    \"k8s.io/apimachinery/pkg/runtime\"",
            "    \"k8s.io/apimachinery/pkg/util/intstr\"",
            "    \"k8s.io/utils/ptr\"",
            "    ctrl \"sigs.k8s.io/controller-runtime\"",
            "    \"sigs.k8s.io/controller-runtime/pkg/client\"",
            "    \"sigs.k8s.io/controller-runtime/pkg/controller/controllerutil\"",
            "    logf \"sigs.k8s.io/controller-runtime/pkg/log\"",
            "",
            "    webv1alpha1 \"example.com/staticsite-operator/api/v1alpha1\"",
            ")",
            "",
            "const (",
            "    defaultReplicas int32 = 2",
            "    defaultPort     int32 = 8080",
            "    condReady             = \"Ready\"",
            ")",
            "",
            "// StaticSiteReconciler reconciles a StaticSite object.",
            "type StaticSiteReconciler struct {",
            "    client.Client",
            "    Scheme *runtime.Scheme",
            "}",
            "",
            "// +kubebuilder:rbac:groups=web.example.com,resources=staticsites,verbs=get;list;watch",
            "// +kubebuilder:rbac:groups=web.example.com,resources=staticsites/status,verbs=get;update;patch",
            "// +kubebuilder:rbac:groups=apps,resources=deployments,verbs=get;list;watch;create;update;patch;delete",
            "// +kubebuilder:rbac:groups=\"\",resources=services,verbs=get;list;watch;create;update;patch;delete",
            "",
            "func (r *StaticSiteReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {",
            "    log := logf.FromContext(ctx)",
            "",
            "    // 1. Load the parent. NotFound = deleted; owned children are garbage collected.",
            "    var site webv1alpha1.StaticSite",
            "    if err := r.Get(ctx, req.NamespacedName, &site); err != nil {",
            "        return ctrl.Result{}, client.IgnoreNotFound(err)",
            "    }",
            "    if !site.DeletionTimestamp.IsZero() {",
            "        return ctrl.Result{}, nil // no external resources, so no finalizer needed",
            "    }",
            "",
            "    replicas := ptr.Deref(site.Spec.Replicas, defaultReplicas)",
            "    port := site.Spec.Port",
            "    if port == 0 {",
            "        port = defaultPort",
            "    }",
            "    labels := map[string]string{",
            "        \"app.kubernetes.io/name\":       \"staticsite\",",
            "        \"app.kubernetes.io/instance\":   site.Name,",
            "        \"app.kubernetes.io/managed-by\": \"staticsite-operator\",",
            "    }",
            "",
            "    // 2. Deployment: deterministic name, create-or-update, mutate only fields we own.",
            "    dep := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Name: site.Name, Namespace: site.Namespace}}",
            "    depOp, err := controllerutil.CreateOrUpdate(ctx, r.Client, dep, func() error {",
            "        if dep.Labels == nil {",
            "            dep.Labels = map[string]string{}",
            "        }",
            "        for k, v := range labels {",
            "            dep.Labels[k] = v",
            "        }",
            "        dep.Spec.Replicas = ptr.To(replicas)",
            "        if dep.CreationTimestamp.IsZero() {",
            "            // The selector is immutable, so only set it on create.",
            "            dep.Spec.Selector = &metav1.LabelSelector{MatchLabels: labels}",
            "        }",
            "        tpl := &dep.Spec.Template",
            "        if tpl.Labels == nil {",
            "            tpl.Labels = map[string]string{}",
            "        }",
            "        for k, v := range labels {",
            "            tpl.Labels[k] = v",
            "        }",
            "        if len(tpl.Spec.Containers) == 0 {",
            "            tpl.Spec.Containers = []corev1.Container{{Name: \"web\"}}",
            "        }",
            "        c := &tpl.Spec.Containers[0]",
            "        c.Name = \"web\"",
            "        c.Image = site.Spec.Image",
            "        // Set Protocol explicitly so we match the server default and avoid no-op updates.",
            "        c.Ports = []corev1.ContainerPort{{Name: \"http\", ContainerPort: port, Protocol: corev1.ProtocolTCP}}",
            "        if c.ReadinessProbe == nil {",
            "            c.ReadinessProbe = &corev1.Probe{",
            "                ProbeHandler: corev1.ProbeHandler{",
            "                    HTTPGet: &corev1.HTTPGetAction{Path: \"/\", Port: intstr.FromString(\"http\")},",
            "                },",
            "            }",
            "        }",
            "        return controllerutil.SetControllerReference(&site, dep, r.Scheme)",
            "    })",
            "    if err != nil {",
            "        return ctrl.Result{}, fmt.Errorf(\"reconcile deployment: %w\", err)",
            "    }"
          ]
        }
      },
      {
        "h": "Controller: Service, status and watches",
        "p": [
          "Status is computed only from observed state, so it can always be rebuilt. The Ready condition is True only when the Deployment controller has seen the latest generation and all replicas are updated and available. Owns() maps any change to the Deployment or Service, including deletion, back to the parent StaticSite."
        ],
        "code": {
          "lang": "go",
          "src": [
            "    // 3. Service in front of the pods.",
            "    svc := &corev1.Service{ObjectMeta: metav1.ObjectMeta{Name: site.Name, Namespace: site.Namespace}}",
            "    svcOp, err := controllerutil.CreateOrUpdate(ctx, r.Client, svc, func() error {",
            "        if svc.Labels == nil {",
            "            svc.Labels = map[string]string{}",
            "        }",
            "        for k, v := range labels {",
            "            svc.Labels[k] = v",
            "        }",
            "        svc.Spec.Type = corev1.ServiceTypeClusterIP",
            "        svc.Spec.Selector = labels",
            "        svc.Spec.Ports = []corev1.ServicePort{{",
            "            Name:       \"http\",",
            "            Port:       80,",
            "            TargetPort: intstr.FromString(\"http\"),",
            "            Protocol:   corev1.ProtocolTCP,",
            "        }}",
            "        return controllerutil.SetControllerReference(&site, svc, r.Scheme)",
            "    })",
            "    if err != nil {",
            "        return ctrl.Result{}, fmt.Errorf(\"reconcile service: %w\", err)",
            "    }",
            "    if depOp != controllerutil.OperationResultNone || svcOp != controllerutil.OperationResultNone {",
            "        log.Info(\"children reconciled\", \"deployment\", depOp, \"service\", svcOp)",
            "    }",
            "",
            "    // 4. Status from observed state. dep holds the server's latest copy after CreateOrUpdate.",
            "    base := site.DeepCopy()",
            "    site.Status.ObservedGeneration = site.Generation",
            "    site.Status.AvailableReplicas = dep.Status.AvailableReplicas",
            "    site.Status.URL = fmt.Sprintf(\"http://%s.%s.svc\", svc.Name, svc.Namespace)",
            "",
            "    cond := metav1.Condition{Type: condReady, ObservedGeneration: site.Generation}",
            "    rolledOut := dep.Status.ObservedGeneration >= dep.Generation &&",
            "        dep.Status.UpdatedReplicas == replicas &&",
            "        dep.Status.AvailableReplicas == replicas",
            "    if rolledOut {",
            "        cond.Status, cond.Reason = metav1.ConditionTrue, \"Available\"",
            "        cond.Message = fmt.Sprintf(\"%d/%d replicas available\", replicas, replicas)",
            "    } else {",
            "        cond.Status, cond.Reason = metav1.ConditionFalse, \"Progressing\"",
            "        cond.Message = fmt.Sprintf(\"%d/%d replicas available\", dep.Status.AvailableReplicas, replicas)",
            "    }",
            "    meta.SetStatusCondition(&site.Status.Conditions, cond) // only bumps lastTransitionTime on change",
            "",
            "    // Patch status only; a merge patch avoids conflicts with concurrent spec edits.",
            "    if err := r.Status().Patch(ctx, &site, client.MergeFrom(base)); err != nil {",
            "        return ctrl.Result{}, fmt.Errorf(\"update status: %w\", err) // retried with backoff",
            "    }",
            "",
            "    // No timed requeue: Owns() below re-triggers us whenever the Deployment status changes.",
            "    return ctrl.Result{}, nil",
            "}",
            "",
            "// SetupWithManager wires the watches: the parent plus owned children.",
            "func (r *StaticSiteReconciler) SetupWithManager(mgr ctrl.Manager) error {",
            "    return ctrl.NewControllerManagedBy(mgr).",
            "        For(&webv1alpha1.StaticSite{}).",
            "        Owns(&appsv1.Deployment{}).",
            "        Owns(&corev1.Service{}).",
            "        Named(\"staticsite\").",
            "        Complete(r)",
            "}"
          ]
        }
      },
      {
        "h": "Try it and test it",
        "p": [
          "On kind, run make install run, then apply the sample below. Delete the Deployment and watch it return. Change spec.replicas and watch the Ready condition go False then True. Check the Deployment's resourceVersion is stable while nothing changes, which proves idempotency. In envtest, assert that the Deployment exists with an owner reference to the StaticSite and the expected image; remember envtest has no Deployment controller, so set the Deployment's status yourself in the test to drive the Ready condition."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: web.example.com/v1alpha1",
            "kind: StaticSite",
            "metadata: { name: docs, namespace: default }",
            "spec:",
            "  image: nginxinc/nginx-unprivileged:stable",
            "  replicas: 2",
            "  port: 8080",
            "# kubectl get ss docs",
            "# kubectl wait --for=condition=Ready staticsite/docs --timeout=120s"
          ]
        }
      },
      {
        "h": "Why these choices, and what to improve next",
        "list": [
          "CreateOrUpdate does a cached Get, runs the mutate function, and only sends an Update if the object changed, so the no-op path makes no writes.",
          "Status uses a merge patch on the status subresource, so it never overwrites spec and conflicts are rare; any error is returned and the work queue retries with backoff.",
          "The Deployment selector is set only on create because changing it is rejected by the API server.",
          "Next steps: server-side apply with a dedicated field manager instead of CreateOrUpdate for cleaner field ownership; a CEL rule to make spec.port immutable if desired; an Ingress or HTTPRoute child; events via an EventRecorder for user-visible failures; and a validating webhook only if CEL cannot express a rule."
        ],
        "p": [
          "In an interview, call out the idempotency trap explicitly: replacing the container list each reconcile wipes server defaults like terminationMessagePath and imagePullPolicy, so the object always looks changed and you get an update storm. Mutating only owned fields, or server-side apply, avoids it."
        ]
      }
    ]
  }
]);
