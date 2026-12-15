window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  "id": "m8",
  "order": 8,
  "title": "Platform engineering",
  "blurb": "Operate Kubernetes like a platform team: GitOps across fleets of clusters, custom operators in Go, internal developer platforms that cut time to production, and the GPU and model-serving infrastructure that ML teams now expect DevOps engineers to run.",
  "lessons": [
    {
      "id": "gitops-at-scale",
      "title": "GitOps at scale",
      "mins": 150,
      "summary": "Go past a single Argo CD Application to running GitOps for many teams, environments and clusters. You will choose a repo layout, generate apps with ApplicationSets, compare Flux with Argo CD, add progressive delivery with automated rollback, manage secrets and image updates safely, and plan disaster recovery for the GitOps control plane itself.",
      "sections": [
        {
          "h": "What changes when you go from one app to a fleet",
          "p": [
            "The gitops-argocd lesson covered the core loop: an Application points at a path in Git, Argo CD syncs it, and self-heal fixes drift. That works for ten apps on one cluster. At fifty services across dev, staging and prod in several regions, the hard problems are no longer syncing. They are structure, promotion, blast radius and ownership.",
            "Hand-writing one Application YAML per service per cluster does not scale. People copy and paste, environments drift apart, and nobody knows which cluster runs which version. At scale you generate Applications from a small amount of data, you promote changes through environments with a clear audit trail, and you limit how much damage one bad commit can do.",
            "Think of three layers. Cluster add-ons owned by the platform team (ingress, cert-manager, external-secrets, monitoring). Tenant setup (namespaces, quotas, RBAC, network policies). Workloads owned by product teams. Each layer has different owners, change rates and review rules, so keep them separable in Git and in Argo CD projects."
          ]
        },
        {
          "h": "Repo layout: mono vs poly, and how environments are expressed",
          "p": [
            "A monorepo for config puts every app and environment in one repository. You get one place to search, atomic cross-app changes and simple tooling. The costs are coarse access control (CODEOWNERS helps), noisy history and a large repo that every controller polls. A polyrepo layout gives each team its own config repo with its own permissions, plus a platform repo for add-ons. Most large orgs land on a hybrid: one platform repo, one config repo per team or domain.",
            "Separate application source from deployment config. CI builds the image from the app repo and then writes the new tag into the config repo. Mixing them means every code commit triggers a GitOps reconcile and makes rollback ambiguous.",
            "Express environments as directories, not long-lived branches. Branch-per-environment looks neat but merges drift, cherry-picks get forgotten and diffs between environments are hard to read. With directories (a Kustomize base plus overlays, or a Helm chart plus per-environment values files), promotion is a small pull request that copies a version from one folder to the next, and a plain diff shows exactly how staging and prod differ."
          ],
          "code": {
            "lang": "text",
            "src": [
              "platform-config/                 # owned by platform team",
              "  addons/",
              "    cert-manager/  values-common.yaml  values-prod.yaml",
              "    ingress-nginx/ ...",
              "  clusters/",
              "    prod-eu-1/cluster.yaml       # labels: env=prod, region=eu",
              "    prod-us-1/cluster.yaml",
              "  appsets/addons.yaml            # one ApplicationSet per add-on group",
              "team-payments-config/            # owned by payments team",
              "  checkout/",
              "    base/                        # Kustomize base",
              "    overlays/dev/  overlays/staging/  overlays/prod/",
              "  appsets/checkout.yaml"
            ]
          }
        },
        {
          "h": "ApplicationSets: generate Applications from data",
          "p": [
            "An ApplicationSet is a template plus one or more generators. Each generator produces a list of parameter sets, and the controller renders one Application per set. Add a cluster or a folder and a new Application appears. Remove it and the Application is deleted (control this with the sync policy so a mistake does not delete production apps).",
            "Generators worth knowing: List (static values), Cluster (every cluster registered in Argo CD, filtered by label), Git directory and Git file (one app per folder or per config file), Matrix and Merge (combine two generators, for example every add-on times every prod cluster), SCM Provider (every repo in a GitHub org), and Pull Request (one preview environment per open PR, deleted when the PR closes).",
            "Use labels on cluster Secrets as your fleet inventory: env, region, tier, and capability flags like gpu=true. Generators select on those labels, so adding a cluster is one labelled Secret and everything that should run there appears. Set preserveResourcesOnDeletion or the policy field so deleting an ApplicationSet does not cascade into deleting workloads, and use the RollingSync strategy to update generated apps in waves rather than all at once."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "apiVersion: argoproj.io/v1alpha1",
              "kind: ApplicationSet",
              "metadata: { name: checkout, namespace: argocd }",
              "spec:",
              "  goTemplate: true",
              "  goTemplateOptions: [\"missingkey=error\"]",
              "  generators:",
              "    - matrix:",
              "        generators:",
              "          - clusters:                      # every registered cluster with these labels",
              "              selector: { matchLabels: { team-payments: enabled } }",
              "          - list:",
              "              elements: [{ app: checkout }]",
              "  syncPolicy:",
              "    applicationsSync: create-update        # never let the generator delete apps",
              "  template:",
              "    metadata: { name: \"{{.app}}-{{.name}}\" }",
              "    spec:",
              "      project: payments",
              "      source:",
              "        repoURL: https://github.com/acme/team-payments-config",
              "        targetRevision: main",
              "        path: '{{.app}}/overlays/{{.metadata.labels.env}}'   # env label on the cluster Secret",
              "      destination: { server: \"{{.server}}\", namespace: payments }",
              "      syncPolicy:",
              "        automated: { prune: true, selfHeal: true }"
            ]
          }
        },
        {
          "h": "Flux vs Argo CD, and managing a fleet",
          "p": [
            "Flux is a set of small controllers. A source (GitRepository, OCIRepository or HelmRepository) fetches artifacts. A Kustomization applies a path from a source, with dependsOn ordering, health checks, pruning and optional SOPS decryption. A HelmRelease installs a chart with values, running real Helm so hooks and release history work. Flux has no built-in UI and no central server; each cluster typically runs its own Flux pulling its own path.",
            "Argo CD is an application-centric server with a strong UI, SSO, RBAC, projects and multi-cluster management from one control plane. Argo CD renders Helm with helm template and applies the result, so Helm hooks become Argo hooks and there is no Helm release record. Pick Argo CD when developers want a UI and a central view; pick Flux when you want lightweight per-cluster agents, OCI artifacts as the delivery unit, or native SOPS. Both are CNCF graduated and both are fine choices.",
            "Fleet topology is the bigger decision. Hub and spoke: one Argo CD manages many clusters. You get one pane of glass, but the hub holds credentials to every cluster and is a single point of failure and a scaling bottleneck (shard the application controller across replicas). Agent per cluster: Flux or Argo CD in every cluster pulls its own config. No central credentials and failures stay local, but you need another layer to see the whole fleet. Many teams run a hub per environment or region as a middle ground."
          ],
          "list": [
            "Promotion tools: Kargo (from the Argo CD creators) models stages and promotes artifacts between them with verification. Without it, promotion is a bot or CI job opening PRs that bump versions in the next environment's folder.",
            "Use Argo CD projects (AppProject) to restrict which repos, clusters and namespaces each team can deploy to, and which cluster-scoped kinds they may create.",
            "Watch controller load: thousands of Applications need sharding, tuned reconciliation timeouts, webhooks from Git instead of frequent polling, and enough repo-server replicas for manifest rendering."
          ]
        },
        {
          "h": "Progressive delivery with automated rollback",
          "p": [
            "Plain GitOps tells you the new manifests were applied and pods are healthy. It does not tell you the release is good. Progressive delivery shifts traffic in steps and checks real metrics at each step. Argo Rollouts replaces a Deployment with a Rollout resource that supports canary and blue-green, plus AnalysisTemplates that query Prometheus, Datadog or a job. Flagger wraps an existing Deployment with a Canary resource and drives a service mesh or ingress to shift traffic.",
            "The analysis is what matters. Define success as SLO-style queries, for example error rate below 1 percent and p99 latency below 400 ms for the canary pods only. If a check fails the controller aborts, shifts traffic back to stable and marks the rollout degraded. Rollback takes seconds and needs no human. Git still says the new version, so the next step is a revert commit so Git and reality agree again.",
            "Traffic splitting needs something that can weight requests: Gateway API (via the Rollouts plugin), Istio, Linkerd, NGINX ingress or a cloud load balancer. Without it, Rollouts falls back to replica ratios, which is coarse. Keep canary steps short in dev and longer in prod, and make sure the canary gets enough traffic for the metrics to be meaningful."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "apiVersion: argoproj.io/v1alpha1",
              "kind: AnalysisTemplate",
              "metadata: { name: error-rate }",
              "spec:",
              "  args: [{ name: service }]",
              "  metrics:",
              "    - name: error-rate",
              "      interval: 1m",
              "      failureLimit: 1                     # one bad reading aborts the rollout",
              "      successCondition: result[0] < 0.01",
              "      provider:",
              "        prometheus:",
              "          address: http://prometheus.monitoring:9090",
              "          query: |",
              "            sum(rate(http_requests_total{service=\"{{args.service}}\",code=~\"5..\",track=\"canary\"}[2m]))",
              "            / sum(rate(http_requests_total{service=\"{{args.service}}\",track=\"canary\"}[2m]))",
              "# In the Rollout: steps: setWeight 10 -> analysis -> setWeight 50 -> pause 10m -> 100"
            ]
          }
        },
        {
          "h": "Secrets, image automation and drift",
          "p": [
            "Never commit plaintext secrets. Three common patterns. External Secrets Operator: Git holds an ExternalSecret that references a key in Vault, AWS Secrets Manager or GCP Secret Manager, and the operator creates the Kubernetes Secret and refreshes it on rotation. Best when a central secret store already exists. SOPS: encrypt values in the file with age or a cloud KMS key and decrypt at apply time; Flux does this natively, Argo CD needs a plugin such as KSOPS or helm-secrets. Sealed Secrets: encrypt with the controller's public key so only that cluster can decrypt; simple, but key backup and per-cluster re-sealing become your problem.",
            "Image automation closes the loop from CI. Flux image-reflector and image-automation controllers, or Argo CD Image Updater, watch a registry, pick the newest tag matching a policy (semver range or build-number pattern) and commit the bump back to Git. Prefer writing back to Git over in-cluster overrides so Git stays the source of truth. For production, many teams use automation only for dev and promote further by pull request.",
            "Drift happens when someone runs kubectl edit, a controller or mutating webhook changes fields, or HPA changes replicas. Self-heal reverts real drift. For expected drift, tell the tool to ignore it: ignoreDifferences in Argo CD (for example spec.replicas when an HPA owns it), and server-side diff so defaulted fields do not show as changes. Unexplained, constant OutOfSync status is a bug to fix, not noise to live with."
          ]
        },
        {
          "h": "Disaster recovery of the GitOps control plane",
          "p": [
            "Git holds the desired state, but the GitOps control plane holds things Git does not: cluster credentials, repo credentials, SSO config, RBAC policy and sometimes the sealing keys for secrets. Lose the Argo CD namespace and you lose the ability to deploy, even though your apps keep running.",
            "Manage Argo CD itself declaratively. Install it from a Helm chart or Kustomize in Git, store AppProjects, ApplicationSets and RBAC as YAML, and bootstrap with one root app (app of apps). Back up what cannot live in Git: argocd admin export dumps applications, projects and settings, and you should back up the Sealed Secrets private key or the SOPS age key to a separate vault. Rehearse the rebuild: new cluster, install Argo CD, restore credentials, apply the root app, and watch everything reconcile.",
            "Make the control plane boring under failure. If the hub dies, workloads keep running because GitOps is not in the data path. You only lose the ability to change them. Run Argo CD with HA manifests, keep an emergency break-glass procedure (a documented kubectl path that is audited and followed by a Git commit) and alert on sync failures and controller queue depth."
          ]
        }
      ],
      "cheats": [
        [
          "ApplicationSet",
          "Template plus generators that renders many Argo CD Applications from data (clusters, folders, PRs)"
        ],
        [
          "Cluster generator",
          "One parameter set per registered cluster; filter with selector.matchLabels on cluster Secret labels"
        ],
        [
          "Matrix generator",
          "Cartesian product of two generators, e.g. every add-on times every prod cluster"
        ],
        [
          "Pull Request generator",
          "Creates a preview Application per open PR and removes it when the PR closes"
        ],
        [
          "applicationsSync: create-update",
          "ApplicationSet policy that stops the generator from deleting Applications"
        ],
        [
          "flux get kustomizations -A",
          "Show Flux Kustomizations, their revision and ready status"
        ],
        [
          "flux reconcile kustomization NAME --with-source",
          "Force Flux to fetch the source and apply now"
        ],
        [
          "kubectl argo rollouts get rollout NAME --watch",
          "Live view of canary steps, weights and analysis runs"
        ],
        [
          "kubectl argo rollouts abort NAME",
          "Stop a rollout and shift traffic back to stable"
        ],
        [
          "ExternalSecret",
          "ESO resource that maps keys in an external store to a Kubernetes Secret, with refreshInterval"
        ],
        [
          "argocd admin export",
          "Dump Argo CD apps, projects and settings for backup"
        ],
        [
          "ignoreDifferences",
          "Argo CD setting to ignore expected drift such as replicas owned by an HPA"
        ]
      ],
      "lab": {
        "goal": "On two local kind clusters, run one Argo CD hub that deploys the same app to both clusters through an ApplicationSet driven by cluster labels, then do a canary release with Argo Rollouts that automatically aborts on a failing analysis. All free tools, no cloud account needed.",
        "steps": [
          "Create two clusters: kind create cluster --name hub and kind create cluster --name spoke. Install Argo CD in the hub: kubectl --context kind-hub create namespace argocd and kubectl --context kind-hub apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml",
          "Register clusters with labels. Port-forward the Argo CD server (kubectl --context kind-hub -n argocd port-forward svc/argocd-server 8080:443), log in with argocd login localhost:8080 using the password from argocd admin initial-password -n argocd, then run argocd cluster add kind-spoke --name spoke --label env=dev and argocd cluster add kind-hub --in-cluster --name hub --label env=dev. Because 127.0.0.1 is unreachable from inside the hub, edit the spoke cluster Secret in the argocd namespace and set its server field to https://spoke-control-plane:6443 (the address shown by kind get kubeconfig --name spoke --internal)",
          "Fork a small config repo (or use the public argoproj/argocd-example-apps guestbook path) and apply an ApplicationSet with a clusters generator selecting env: dev. Run kubectl --context kind-hub get applications -n argocd and confirm one Application per cluster.",
          "Add a label env: staging to a third cluster Secret, or change the selector, and watch Applications appear and disappear. Note that with applicationsSync: create-update nothing is deleted.",
          "Install Argo Rollouts in the spoke: kubectl --context kind-spoke create namespace argo-rollouts and kubectl --context kind-spoke apply -n argo-rollouts -f https://github.com/argoproj/argo-rollouts/releases/latest/download/install.yaml. Install the kubectl plugin from the same release page.",
          "Deploy the argoproj/rollouts-demo image as a Rollout with canary steps setWeight 20, analysis, setWeight 60, pause. Use an AnalysisTemplate with a job provider that runs a container executing sh -c 'exit 1' to simulate a failing metric.",
          "Update the image tag to trigger a rollout and watch with kubectl argo rollouts get rollout rollouts-demo --watch."
        ],
        "check": "The hub shows one healthy Application per labelled cluster, and the canary aborts by itself at the analysis step: the rollout status shows Degraded with the analysis run Failed, and all pods are back on the stable image without anyone running a manual rollback."
      },
      "interview": [
        {
          "q": "How would you structure Git repos and Argo CD for 30 teams and 12 clusters?",
          "a": "I would split ownership: one platform repo for cluster add-ons and tenant setup, and one config repo per team for workloads, with environments as Kustomize overlays or values files rather than branches. Clusters are registered with labels like env and region, and ApplicationSets use cluster and git generators so adding a cluster or service is data, not new YAML. Each team gets an AppProject restricting source repos, destination namespaces and cluster-scoped kinds. For scale I would shard the application controller, use Git webhooks instead of tight polling, and consider a hub per environment so a broken prod hub does not block dev and vice versa."
        },
        {
          "q": "Argo CD or Flux? When would you pick each?",
          "a": "Both are mature CNCF graduated projects and both implement the same pull-based model. Argo CD is the better fit when developers want a UI, SSO and RBAC, and when one team manages many clusters from a central place. Flux fits well with an agent in every cluster, OCI artifacts as the delivery format, native SOPS decryption and real Helm releases including hooks and history. The trade-off with Argo CD's hub model is that the hub holds credentials for every cluster; with Flux you lose the central view unless you add one. I would choose based on team workflow and topology, not features, because the feature gap is small."
        },
        {
          "q": "How do you promote a release from staging to production in a GitOps setup?",
          "a": "Promotion is a Git change: the version that passed in staging is written into the prod overlay or values file, ideally by a bot or a tool like Kargo that opens a pull request after staging verification passes. The PR is reviewed and merged, and the prod controllers pick it up. I avoid branch-per-environment because merges drift and diffs become unreadable. In prod I add progressive delivery so the merge starts a canary with metric analysis rather than a full cut-over. Rollback is either an automatic abort by Rollouts or Flagger or a revert commit, and I always end with Git matching what is running."
        },
        {
          "q": "How do you handle secrets in GitOps?",
          "a": "Git never holds plaintext. If the company already has Vault or a cloud secret manager I use External Secrets Operator, so Git holds only a reference and rotation happens in the store. For smaller setups SOPS with age or KMS keys works well, especially with Flux which decrypts natively. Sealed Secrets is simple but ties secrets to a cluster key, so key backup and re-sealing for new clusters matter. Whichever I pick, I restrict who can read the resulting Kubernetes Secrets with RBAC and encrypt etcd at rest."
        },
        {
          "q": "Your Argo CD hub cluster is gone. What happens and how do you recover?",
          "a": "Workloads keep running because GitOps is not in the request path; we just cannot deploy or self-heal. Recovery is a rehearsed runbook: build a new cluster, install Argo CD from its own Git-managed manifests, restore cluster and repo credentials and any SOPS or Sealed Secrets keys from a separate vault, then apply the root app. The ApplicationSets regenerate every Application and they reconcile against clusters that already match Git, so it should be mostly no-ops. The lessons are to keep Argo CD config declarative, back up what Git cannot hold, and practise the drill."
        }
      ],
      "quiz": [
        {
          "q": "You want one Argo CD Application per production cluster for each of five add-ons, with new clusters picked up automatically. Which generator setup fits best?",
          "options": [
            "Five List generators with hard-coded cluster URLs",
            "A Matrix of a Cluster generator selecting env=prod and a Git directory generator over the add-ons folder",
            "A Pull Request generator",
            "An SCM Provider generator over the GitHub org"
          ],
          "answer": 1,
          "why": "Matrix combines every prod cluster with every add-on folder, and the Cluster generator picks up new labelled clusters automatically. Hard-coded lists need edits for every cluster, the PR generator is for preview environments, and the SCM Provider generator enumerates repositories, not clusters."
        },
        {
          "q": "Why is directory-per-environment usually preferred over branch-per-environment for GitOps config?",
          "options": [
            "Argo CD cannot track branches",
            "Branches are slower to clone",
            "Promotion becomes a reviewable PR that copies a version, and environment differences are a plain diff instead of merge drift",
            "Directories encrypt secrets automatically"
          ],
          "answer": 2,
          "why": "Directories keep all environments visible on one branch, so differences are explicit and promotion is a small PR. Argo CD can track branches fine, clone speed is not the issue, and directories have nothing to do with encryption."
        },
        {
          "q": "During an Argo Rollouts canary at 20 percent, the AnalysisRun fails. What happens by default?",
          "options": [
            "The rollout aborts and traffic returns to the stable version, and the Rollout is marked Degraded",
            "Argo CD reverts the Git commit automatically",
            "The rollout continues to 100 percent but sends an alert",
            "The cluster deletes the Rollout resource"
          ],
          "answer": 0,
          "why": "A failed analysis aborts the rollout and scales traffic back to stable. Git is not changed automatically, which is why a revert commit should follow; it does not continue and nothing is deleted."
        },
        {
          "q": "Which secret approach ties encrypted secrets to a specific cluster's private key?",
          "options": [
            "External Secrets Operator",
            "SOPS with a cloud KMS key",
            "Kubernetes Secrets in plain YAML",
            "Sealed Secrets"
          ],
          "answer": 3,
          "why": "Sealed Secrets encrypts with the controller's public key, so only that cluster's private key can decrypt. ESO stores only references, SOPS uses whatever age or KMS keys you choose and can be shared across clusters, and plain Secrets are only base64 encoded."
        }
      ]
    },
    {
      "id": "k8s-operators",
      "title": "Kubernetes operators and CRDs in Go",
      "mins": 180,
      "summary": "Understand how controllers really work, from informers and work queues to level-triggered reconciliation. You will define a CRD with a validated schema, scaffold an operator with Kubebuilder and controller-runtime, write an idempotent reconcile loop with status conditions, owner references and finalizers, test it with envtest, and judge when an operator is the right tool versus a Helm chart.",
      "sections": [
        {
          "h": "Operators are the control loop applied to your own domain",
          "p": [
            "Everything in Kubernetes is a controller watching desired state and nudging actual state toward it. The Deployment controller creates ReplicaSets, the ReplicaSet controller creates Pods. An operator is the same pattern for a resource you define: you add a new API type with a CustomResourceDefinition and write a controller that knows how to make it real.",
            "The point of an operator is to encode operational knowledge that would otherwise live in a runbook. cert-manager watches Certificate resources, talks to ACME or a CA, stores the result in a Secret and renews before expiry. The Prometheus Operator turns Prometheus, ServiceMonitor and PrometheusRule resources into running Prometheus servers and generated scrape config. Database operators such as CloudNativePG handle failover, backups and minor upgrades.",
            "Operators are long-running software you now own. They need RBAC, upgrades, monitoring and tests. Do not write one to template some YAML; write one when something must keep reacting to the world over time."
          ]
        },
        {
          "h": "CRDs: a real API with a schema",
          "p": [
            "A CustomResourceDefinition registers a new kind with the API server: group, versions, scope (namespaced or cluster) and an OpenAPI v3 schema per version. The API server then stores your objects in etcd, validates them against the schema, serves them over the same REST API and works with kubectl, RBAC and watch like any built-in kind.",
            "Treat the schema as a contract. Mark required fields, set minimums, maximums and enums, add defaults, and use CEL validation rules (x-kubernetes-validations) for cross-field checks such as maxReplicas being at least minReplicas, or a field being immutable after creation. Validation at the API server rejects bad input before your controller sees it, which is much better than failing at reconcile time.",
            "Enable the status subresource. Then spec and status are updated through different endpoints, users with edit rights on spec cannot fake status, and changes to status do not bump metadata.generation. Version carefully: start at v1alpha1, add v1beta1 and v1 later, and use a conversion webhook if schemas differ between versions."
          ],
          "code": {
            "lang": "go",
            "src": [
              "// api/v1alpha1/backup_types.go - Kubebuilder markers generate the CRD schema",
              "// CEL rule on the struct can compare fields (defaults are applied first):",
              "// +kubebuilder:validation:XValidation:rule=\"self.schedule != 'weekly' || self.retentionDays >= 7\",message=\"weekly backups need 7+ days retention\"",
              "type BackupSpec struct {",
              "    // +kubebuilder:validation:Pattern=\"^[a-z0-9-]+$\"",
              "    Database string \u0060json:\"database\"\u0060",
              "    // +kubebuilder:validation:Enum=hourly;daily;weekly",
              "    // +kubebuilder:default=daily",
              "    Schedule string \u0060json:\"schedule,omitempty\"\u0060",
              "    // +kubebuilder:validation:Minimum=1",
              "    // +kubebuilder:validation:Maximum=90",
              "    RetentionDays int32 \u0060json:\"retentionDays\"\u0060",
              "}",
              "",
              "",
              "type BackupStatus struct {",
              "    ObservedGeneration int64              \u0060json:\"observedGeneration,omitempty\"\u0060",
              "    LastSuccess        *metav1.Time       \u0060json:\"lastSuccess,omitempty\"\u0060",
              "    Conditions         []metav1.Condition \u0060json:\"conditions,omitempty\"\u0060",
              "}"
            ]
          }
        },
        {
          "h": "Under the hood: informers, caches and work queues",
          "p": [
            "A naive controller would poll the API server. Real controllers use informers. An informer does one LIST, then a long-lived WATCH, and keeps a local cache (the indexer) of every object of that type. Your code reads from the cache, which keeps load off the API server. Event handlers on the informer do not do work themselves; they push the object's namespace and name onto a work queue.",
            "The work queue deduplicates keys, so ten events for the same object while it waits become one reconcile. It rate-limits retries with exponential backoff, and it guarantees one key is never processed by two workers at once. Worker goroutines pop keys and call your reconcile function.",
            "This design is why reconciliation is level-triggered, not edge-triggered. You are told which object to look at, not what changed. You read the current state and act on it. Missed events, restarts and duplicates do not matter because every reconcile recomputes from scratch. Informers also resync periodically, and a leader election lease makes sure only one replica of the controller acts at a time."
          ],
          "list": [
            "client-go gives you the raw pieces: SharedInformerFactory, listers, workqueue. You wire them yourself.",
            "controller-runtime wraps them: a Manager owns shared caches, clients, leader election, metrics and health probes; a Controller wires watches to your Reconciler.",
            "Kubebuilder (and Operator SDK, built on it) scaffolds a project using controller-runtime, generates CRDs, RBAC and webhooks from Go markers, and gives you a Makefile."
          ]
        },
        {
          "h": "Writing the reconcile loop",
          "p": [
            "Reconcile receives a request with a namespace and name and returns a result and an error. The shape is always the same: fetch the object (if NotFound, it was deleted, return nil), handle deletion and finalizers, compute desired children, create or update them, then update status. Return an error to retry with backoff. Return RequeueAfter when you need to check again on a timer, for example polling an external API.",
            "Idempotency is the core rule. Reconcile may run many times for the same state, concurrently with users editing objects, after a crash halfway through. Every step must be safe to repeat: use deterministic child names, create-or-update instead of create, and never assume the previous step finished. Avoid side effects you cannot check, such as sending an email on every reconcile.",
            "Set an owner reference from each child to the parent with SetControllerReference. That does two things: Kubernetes garbage collection deletes children when the parent is deleted, and Owns() in the controller setup maps child events back to the parent, so a deleted Deployment triggers a reconcile that recreates it.",
            "Finalizers are for cleanup outside the cluster, such as deleting a cloud bucket or DNS record. Add the finalizer on first reconcile. When deletionTimestamp is set, do the external cleanup, then remove the finalizer so the API server can delete the object. If cleanup can never succeed, the object hangs in Terminating, so report why in status and log loudly."
          ],
          "code": {
            "lang": "go",
            "src": [
              "func (r *BackupReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {",
              "    var b opsv1alpha1.Backup",
              "    if err := r.Get(ctx, req.NamespacedName, &b); err != nil {",
              "        return ctrl.Result{}, client.IgnoreNotFound(err) // deleted: nothing to do",
              "    }",
              "    const fin = \"ops.example.com/bucket-cleanup\"",
              "    if !b.DeletionTimestamp.IsZero() {",
              "        if controllerutil.ContainsFinalizer(&b, fin) {",
              "            if err := r.Store.DeletePrefix(ctx, b.Spec.Database); err != nil {",
              "                return ctrl.Result{}, err // retry with backoff, object stays Terminating",
              "            }",
              "            controllerutil.RemoveFinalizer(&b, fin)",
              "            return ctrl.Result{}, r.Update(ctx, &b)",
              "        }",
              "        return ctrl.Result{}, nil",
              "    }",
              "    if controllerutil.AddFinalizer(&b, fin) {",
              "        if err := r.Update(ctx, &b); err != nil { return ctrl.Result{}, err }",
              "    }",
              "    // ... create-or-update CronJob with SetControllerReference, then:",
              "    meta.SetStatusCondition(&b.Status.Conditions, metav1.Condition{",
              "        Type: \"Ready\", Status: metav1.ConditionTrue, Reason: \"Scheduled\",",
              "        Message: \"backup CronJob in place\", ObservedGeneration: b.Generation})",
              "    b.Status.ObservedGeneration = b.Generation",
              "    return ctrl.Result{}, r.Status().Update(ctx, &b)",
              "}"
            ]
          }
        },
        {
          "h": "Status, conditions and being a good citizen",
          "p": [
            "Status is how your operator talks to humans and other tools. Use the standard metav1.Condition type with Type, Status (True, False, Unknown), Reason (CamelCase, machine-readable), Message (human readable) and ObservedGeneration. Common types are Ready, Available, Progressing and Degraded. kubectl wait --for=condition=Ready works out of the box, and Argo CD and other tools can read health from it.",
            "Set status.observedGeneration to the metadata.generation you acted on. Then anyone can tell whether the status reflects the latest spec or is stale. Never store desired state in status, and never trigger behaviour from status alone; status should be reconstructable by observing the world.",
            "Write the minimum RBAC with kubebuilder:rbac markers, watch only what you need, use field indexes for lookups, and expose the built-in controller-runtime metrics (reconcile totals, errors, durations, work queue depth). Handle conflicts: an update can fail with a 409 if someone else changed the object; just return the error and let the queue retry with a fresh read."
          ]
        },
        {
          "h": "Testing, packaging, and operator vs Helm",
          "p": [
            "envtest starts a real kube-apiserver and etcd binary locally, without kubelets or other controllers, and installs your CRDs. Tests create objects through a real client and assert with Eventually that your controller created children and set status. It is fast and catches schema, RBAC marker and owner reference mistakes that unit tests miss. Remember that nothing runs pods or garbage collection in envtest, so test deletion by checking owner references rather than waiting for children to vanish. Add an end-to-end test on kind for the full path.",
            "Package the operator as an image plus CRDs and RBAC, usually as a Helm chart or Kustomize bundle; Operator Lifecycle Manager is common on OpenShift. Ship CRDs carefully because removing a CRD deletes every custom resource of that kind.",
            "Choose Helm when the job is install and configure: render manifests once per change and let built-in controllers do the rest. Choose an operator when the software needs ongoing operational decisions: failover, backups, certificate renewal, scaling based on domain state, or ordered upgrades. A Helm chart is cheaper to write and to own. Many good setups use both: Helm installs the operator, the operator manages the stateful thing."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# Scaffold a project and API (Kubebuilder v4 layout)",
              "kubebuilder init --domain example.com --repo example.com/backup-operator",
              "kubebuilder create api --group ops --version v1alpha1 --kind Backup --resource --controller",
              "make manifests generate     # CRD YAML, RBAC and DeepCopy from markers",
              "make test                   # runs envtest-based suite",
              "make install                # apply CRDs to current kube context (kind)",
              "make run                    # run controller locally against the cluster",
              "make docker-build docker-push deploy IMG=registry.local/backup-operator:0.1.0"
            ]
          }
        }
      ],
      "cheats": [
        [
          "CustomResourceDefinition",
          "Registers a new API kind with schema, versions and scope"
        ],
        [
          "x-kubernetes-validations",
          "CEL rules in a CRD schema for cross-field and immutability checks"
        ],
        [
          "subresources.status",
          "Separates spec and status endpoints; status writes do not bump generation"
        ],
        [
          "Informer",
          "List plus watch plus local cache; event handlers enqueue keys"
        ],
        [
          "Work queue",
          "Deduplicated, rate-limited queue of namespace/name keys feeding workers"
        ],
        [
          "Level-triggered",
          "Reconcile reads current state each time instead of reacting to individual events"
        ],
        [
          "controllerutil.CreateOrUpdate",
          "Get, mutate, then create or update only if something changed"
        ],
        [
          "SetControllerReference",
          "Owner reference to the parent: enables GC and Owns() event mapping"
        ],
        [
          "Finalizer",
          "Blocks deletion until your controller finishes external cleanup and removes it"
        ],
        [
          "meta.SetStatusCondition",
          "Adds or updates a metav1.Condition, setting lastTransitionTime only on change"
        ],
        [
          "observedGeneration",
          "Which spec generation the status reflects"
        ],
        [
          "envtest",
          "Real API server and etcd for controller integration tests, no kubelet"
        ]
      ],
      "lab": {
        "goal": "Build a working operator on a kind cluster: scaffold a Backup-style or Greeting CRD with Kubebuilder, reconcile it into a ConfigMap and Deployment, report a Ready condition, and prove idempotency, owner-reference cleanup and finalizer behaviour. Needs Go 1.24 or newer, Docker, kind and kubebuilder, all free.",
        "steps": [
          "Install kubebuilder from its GitHub releases, then create a cluster with kind create cluster --name ops and scaffold: kubebuilder init --domain example.com --repo example.com/greeter and kubebuilder create api --group demo --version v1alpha1 --kind Greeting --resource --controller.",
          "In api/v1alpha1/greeting_types.go add spec fields message (string, MinLength=1) and replicas (int32, Minimum=0, Maximum=5, default 1), and a status with observedGeneration and conditions. Run make manifests generate and read the CRD in config/crd/bases to see the generated schema.",
          "In internal/controller/greeting_controller.go use controllerutil.CreateOrUpdate to manage a ConfigMap holding the message and a Deployment running nginx that mounts it, each with SetControllerReference. Register Owns(&appsv1.Deployment{}) and Owns(&corev1.ConfigMap{}) in SetupWithManager.",
          "Set a Ready condition with meta.SetStatusCondition based on the Deployment's availableReplicas, then call r.Status().Update. Add RBAC markers for deployments and configmaps.",
          "Run make install then make run, and in another terminal apply a Greeting. Try an invalid one with replicas: 9 and confirm the API server rejects it before your code runs.",
          "Prove self-healing and idempotency: kubectl delete deployment for the Greeting and watch it come back; run the controller for a minute and check the Deployment's resourceVersion does not keep changing.",
          "Add a finalizer that logs a cleanup message and removes itself, delete the Greeting, and confirm the ConfigMap and Deployment are garbage collected after the finalizer is removed.",
          "Run make test and add one envtest case that creates a Greeting and uses Eventually to assert the Deployment exists with the right owner reference."
        ],
        "check": "kubectl get greeting shows your object and kubectl wait --for=condition=Ready greeting/NAME succeeds; deleting the child Deployment recreates it within seconds; the Deployment's resourceVersion is stable when nothing changes; deleting the Greeting removes all children; and make test passes."
      },
      "interview": [
        {
          "q": "Explain what happens between a user running kubectl apply on a custom resource and your reconcile function running.",
          "a": "The API server validates the object against the CRD's OpenAPI schema and CEL rules, runs admission webhooks, and persists it in etcd. Your controller's informer has a watch open, receives the ADDED or MODIFIED event and updates its local cache. The event handler enqueues the namespace and name key on the work queue, which deduplicates and rate-limits. A worker pops the key and calls Reconcile, which reads the object from the cache and acts. Child resources with owner references also map back to the same key, so changes to them trigger the parent's reconcile."
        },
        {
          "q": "What does level-triggered mean and why does it matter for operator design?",
          "a": "Level-triggered means the controller reacts to the current state, not to the specific event that happened. Reconcile is told which object to look at and recomputes what should exist from scratch. That makes it robust to missed events, duplicate events, controller restarts and partial failures, because the next reconcile simply converges. The design consequence is that every step must be idempotent and you should not encode logic like 'on create do X', because you cannot rely on seeing the create event."
        },
        {
          "q": "When do you need a finalizer, and what can go wrong with one?",
          "a": "You need a finalizer when deleting the custom resource must also clean up something Kubernetes garbage collection cannot see, such as a cloud bucket, a DNS record or an external database user. In-cluster children should use owner references instead. The risk is objects stuck in Terminating if the cleanup keeps failing or the operator is uninstalled first; namespaces then hang too. Mitigate by making cleanup idempotent, reporting failures in status, ordering uninstall so CRs are deleted before the operator, and documenting the manual patch to remove a finalizer as a last resort."
        },
        {
          "q": "Would you write an operator or a Helm chart to deploy our internal web service?",
          "a": "A Helm chart, almost always. A stateless web service needs manifests rendered per environment, and the built-in Deployment, HPA and Service controllers already do the ongoing work. An operator is justified when there is domain-specific operational logic that has to run continuously, such as failover, backup scheduling, certificate rotation or coordinated upgrades across components. Operators carry real cost: you own the code, its upgrades, RBAC and failure modes. If the requirement is 'give teams a simpler API', I would first look at Helm values, Crossplane compositions or a platform template before writing Go."
        },
        {
          "q": "How do you test a controller?",
          "a": "Unit tests for pure functions that build desired objects from the spec. Integration tests with envtest, which runs a real API server and etcd and installs the CRDs, so I can create resources through a real client and use Eventually to assert children and status. envtest has no kubelet or garbage collector, so pods never run and I assert owner references instead of deletion. Finally an end-to-end test on kind in CI that deploys the built image, applies sample CRs and checks behaviour, including upgrade from the previous version."
        }
      ],
      "quiz": [
        {
          "q": "Why does the status subresource matter for a CRD?",
          "options": [
            "It makes the CRD cluster-scoped",
            "It separates spec and status writes so users cannot edit status through the main endpoint and status updates do not bump generation",
            "It enables CEL validation",
            "It is required for kubectl get to work"
          ],
          "answer": 1,
          "why": "With the status subresource, status has its own endpoint and RBAC, and only spec changes increment metadata.generation. Scope, CEL rules and kubectl get work independently of it."
        },
        {
          "q": "Ten updates hit the same custom resource within 100 ms while the controller is busy. What does the work queue typically do?",
          "options": [
            "Runs Reconcile ten times in parallel",
            "Drops all but the first event",
            "Rejects the updates",
            "Collapses them into one pending key so Reconcile runs once against the latest state"
          ],
          "answer": 3,
          "why": "The queue stores keys, not events, and deduplicates them, so the object is reconciled once with the current state. The same key is never processed by two workers at once, and the API server accepts the updates regardless."
        },
        {
          "q": "A child Deployment has an owner reference set with SetControllerReference and the controller uses Owns(&appsv1.Deployment{}). Someone deletes the Deployment. What happens?",
          "options": [
            "The parent custom resource is deleted too",
            "Nothing until the next resync in 10 hours",
            "The delete event maps to the parent's key, Reconcile runs and recreates the Deployment",
            "The API server blocks the deletion"
          ],
          "answer": 2,
          "why": "Owns() maps child events to the owner, so the parent is reconciled immediately and the Deployment is recreated. Owner references cascade deletion from parent to child, not the other way, and nothing blocks the delete."
        },
        {
          "q": "Which is the best reason to choose an operator over a Helm chart?",
          "options": [
            "The software needs ongoing domain decisions like failover and backups",
            "You need different values per environment",
            "You want to template many YAML files",
            "You want to install software with one command"
          ],
          "answer": 0,
          "why": "Operators earn their cost when continuous operational logic is needed. Per-environment values, templating and one-command installs are exactly what Helm already does well."
        }
      ]
    },
    {
      "id": "internal-developer-platform",
      "title": "Internal developer platforms",
      "mins": 120,
      "summary": "Explain what a platform team builds and why, and design an internal developer platform that cuts the time from idea to production. You will define golden paths, model a software catalog and templates in Backstage, expose self-service infrastructure through Crossplane compositions, add scorecards, and measure success with DORA and developer experience metrics.",
      "sections": [
        {
          "h": "Platform as a product, not a ticket queue",
          "p": [
            "An internal developer platform (IDP) is the set of tools, APIs and paved workflows that product teams use to build, ship and run software without filing tickets or becoming Kubernetes experts. Platform engineering is the discipline of building it. The goal is to lower cognitive load: teams should spend their time on their product, not on wiring CI, IAM, DNS and dashboards for the tenth time.",
            "Run it like a product. Your customers are internal developers. Interview them, find the slowest and most error-prone steps in their path to production, and fix the biggest pain first. Publish a roadmap, write docs, measure adoption and satisfaction, and deprecate things deliberately. A platform nobody chooses to use has failed, even if it is technically elegant.",
            "Make the platform optional but attractive. Mandates create shadow platforms and resentment. If the golden path is the fastest and safest route, most teams take it, and the teams that leave it accept more responsibility for what they run."
          ],
          "list": [
            "Thinnest viable platform: start with docs, a template and a pipeline before building portals and custom APIs.",
            "Self-service by default: anything that requires a human to approve every time becomes the bottleneck.",
            "Guardrails over gates: policy as code (Kyverno, OPA Gatekeeper, cloud SCPs) blocks the dangerous things, everything else is allowed."
          ]
        },
        {
          "h": "Golden paths and team topologies",
          "p": [
            "A golden path is an opinionated, supported way to do a common job end to end, for example 'a new Go HTTP service on Kubernetes with Postgres'. It bundles a repo template, CI pipeline, container build, deployment config, observability, alerts, on-call setup and security scanning. Everything works together on day one, and the platform team keeps it current so each team does not have to.",
            "Team Topologies gives useful vocabulary. Stream-aligned teams own a product or service end to end. A platform team provides internal services that reduce their load. Enabling teams coach and then step away. Complicated-subsystem teams own deep specialist components. The preferred interaction between platform and stream-aligned teams is X-as-a-Service: clear interfaces and self-service, with short collaboration periods when building something new together.",
            "Keep the number of golden paths small. Two or three well-maintained paths beat ten half-finished ones. Each path needs an owner, a version, an upgrade story for services already created from older versions, and a clear statement of what is supported."
          ]
        },
        {
          "h": "Backstage: software catalog and templates",
          "p": [
            "Backstage, a CNCF project started at Spotify, is the most common open-source developer portal. Its core is the software catalog: every component, API, resource, system and owning group is an entity described by a catalog-info.yaml file in the owning repo. The catalog answers 'who owns this, what does it depend on, where are its docs, dashboards and runbooks', which is gold during incidents and onboarding.",
            "Software Templates (the scaffolder) are how golden paths become one form. A developer fills in name, owner and options. The template fetches a skeleton, fills in values, creates a repo, sets up CI, registers the new component in the catalog and can open a PR to the GitOps config repo. TechDocs renders Markdown docs from the repo, and plugins surface CI status, Kubernetes workloads, cost and on-call info on each component page.",
            "Backstage is a framework, not a finished product. You build and run a TypeScript app, upgrade it regularly and maintain plugins. Budget at least one or two engineers. Commercial options such as managed Backstage, Port or Cortex trade that work for subscription cost. Whatever you pick, the catalog is only useful if ownership data is accurate, so validate it in CI."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# catalog-info.yaml in the service repo",
              "apiVersion: backstage.io/v1alpha1",
              "kind: Component",
              "metadata:",
              "  name: checkout-api",
              "  description: Takes payment and creates orders",
              "  annotations:",
              "    github.com/project-slug: acme/checkout-api",
              "    backstage.io/techdocs-ref: dir:.",
              "    backstage.io/kubernetes-id: checkout-api",
              "  tags: [go, payments]",
              "spec:",
              "  type: service",
              "  lifecycle: production",
              "  owner: group:team-payments",
              "  system: commerce",
              "  providesApis: [checkout-api-v1]",
              "  dependsOn: [resource:checkout-db]"
            ]
          }
        },
        {
          "h": "Self-service infrastructure with Crossplane and platform APIs",
          "p": [
            "Developers need databases, queues and buckets, not raw cloud consoles. A platform API exposes a small, opinionated resource like 'PostgresDatabase with size small, medium or large', and the platform decides the rest: instance class, backups, encryption, network, tags and IAM. Developers request it the same way they deploy apps, through Git and Kubernetes.",
            "Crossplane makes this a Kubernetes-native API. Providers install managed resources for AWS, GCP, Azure and others. A CompositeResourceDefinition (XRD) defines your platform API with a schema. A Composition, written as a pipeline of composition functions (patch-and-transform, Go templating, KCL or your own), turns one request into many real resources. In Crossplane v2, composite resources are namespaced by default and can compose any Kubernetes resource, not only cloud resources, so one WebApp API can create a Deployment, Service and RDS database together.",
            "Crossplane reconciles continuously, so drift in the cloud is corrected, unlike a one-shot Terraform apply. The trade-offs: debugging spans several controllers, provider CRDs are heavy (install only the provider families you need), and teams with a large Terraform estate may prefer exposing Terraform modules through a pipeline or an operator. Either way the principle holds: the developer sees a small API; the platform owns the implementation."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "apiVersion: apiextensions.crossplane.io/v2",
              "kind: CompositeResourceDefinition",
              "metadata: { name: databases.platform.example.com }",
              "spec:",
              "  scope: Namespaced",
              "  group: platform.example.com",
              "  names: { kind: Database, plural: databases }",
              "  versions:",
              "    - name: v1alpha1",
              "      served: true",
              "      referenceable: true",
              "      schema:",
              "        openAPIV3Schema:",
              "          type: object",
              "          properties:",
              "            spec:",
              "              type: object",
              "              required: [size]",
              "              properties:",
              "                size: { type: string, enum: [small, medium, large] }",
              "                engineVersion: { type: string, default: \"17\" }",
              "# A Composition (mode: Pipeline) maps size -> instance class,",
              "# adds backups, encryption, subnet group, tags and a connection Secret."
            ]
          }
        },
        {
          "h": "Scorecards and standards without nagging",
          "p": [
            "Scorecards show each service's maturity against agreed standards: has an owner, has runbooks, has SLOs and alerts, dependencies are up to date, image is scanned, runs on a supported golden path version. They turn vague 'production readiness' into checks teams can see and fix themselves.",
            "Automate the checks from real data: the catalog, CI results, the container registry, monitoring config. Show levels (bronze, silver, gold) rather than a wall of red. Tie the highest levels to real benefits like lighter change review. Use scorecards to target platform work too: if 60 percent of services fail the same check, the platform should make passing it the default."
          ]
        },
        {
          "h": "Measuring success: DORA and developer experience",
          "p": [
            "DORA metrics measure delivery performance: deployment frequency, lead time for changes, change failure rate and failed deployment recovery time (formerly called MTTR), with rework rate added in recent DORA research. Measure them per team from your pipeline and incident data, and look at trends rather than comparing teams against each other.",
            "DORA alone misses the developer's experience. Add the DevEx view: feedback loops (build and test time, review wait time), cognitive load and flow state, measured with short regular surveys plus system data. Platform-specific metrics close the loop: time to first deploy for a new service, time to first commit for a new hire, golden path adoption rate, percentage of infrastructure requests that are self-service, and ticket volume to the platform team.",
            "Pick a few metrics with a baseline before you build, then report the change. For example 'new service to production fell from 12 days to 4 hours' is the kind of outcome that justifies a platform team's budget. Avoid vanity metrics like number of templates or portal page views."
          ]
        }
      ],
      "cheats": [
        [
          "Golden path",
          "Opinionated, supported end-to-end way to do a common task, maintained by the platform team"
        ],
        [
          "catalog-info.yaml",
          "Backstage entity descriptor stored in the owning repo"
        ],
        [
          "Software Template",
          "Backstage scaffolder form that creates repos, CI and catalog entries from a skeleton"
        ],
        [
          "TechDocs",
          "Backstage docs-as-code: Markdown in the repo rendered in the portal"
        ],
        [
          "XRD",
          "Crossplane CompositeResourceDefinition: the schema of your platform API"
        ],
        [
          "Composition (Pipeline mode)",
          "Crossplane function pipeline turning one composite resource into many resources"
        ],
        [
          "Stream-aligned team",
          "Team Topologies: owns a product flow end to end"
        ],
        [
          "X-as-a-Service",
          "Team Topologies interaction where a platform is consumed through self-service with little coordination"
        ],
        [
          "DORA four keys",
          "Deployment frequency, lead time, change failure rate, failed deployment recovery time"
        ],
        [
          "Time to first deploy",
          "Platform success metric: from 'new service' request to running in production"
        ]
      ],
      "lab": {
        "goal": "Build a mini platform API on kind with Crossplane v2: a namespaced WebApp resource that a developer creates with three fields, which the platform turns into a Deployment and Service. Optionally register it in a local Backstage catalog. Free tools only: kind, Helm, Crossplane, optionally Node.js for Backstage.",
        "steps": [
          "Create a cluster and install Crossplane: kind create cluster --name idp, helm repo add crossplane-stable https://charts.crossplane.io/stable, helm install crossplane crossplane-stable/crossplane -n crossplane-system --create-namespace. Wait with kubectl -n crossplane-system rollout status deploy/crossplane.",
          "Install the patch-and-transform function by applying a pkg.crossplane.io Function resource named function-patch-and-transform whose package is xpkg.crossplane.io/crossplane-contrib/function-patch-and-transform at the latest tag from its releases page. Check kubectl get functions shows it HEALTHY.",
          "Grant Crossplane permission to compose Deployments and Services: create a ClusterRole with get, list, watch, create, update, patch and delete on deployments.apps and services, labelled rbac.crossplane.io/aggregate-to-crossplane: \"true\".",
          "Apply an XRD with apiVersion apiextensions.crossplane.io/v2, scope Namespaced, group platform.example.com, kind WebApp, and spec fields image (required), replicas (default 2, max 10) and port (default 8080).",
          "Apply a Composition in Pipeline mode with one step using function-patch-and-transform: a Deployment base with one container, and a Service base, with FromCompositeFieldPath patches mapping spec.image, spec.replicas and spec.port, plus metadata.name into labels and selectors.",
          "As a developer, create a namespace team-a and apply a WebApp named hello with image nginxinc/nginx-unprivileged:stable and port 8080. Run kubectl get webapp -n team-a and crossplane beta trace webapp hello -n team-a if you have the CLI.",
          "Optional portal: npx @backstage/create-app@latest, start it with yarn start, and register a catalog-info.yaml for hello with owner group:team-a and the backstage.io/kubernetes-id annotation."
        ],
        "check": "kubectl get webapp hello -n team-a shows SYNCED and READY True, a Deployment and Service named after it exist in team-a, editing spec.replicas on the WebApp changes the Deployment within seconds, and deleting the WebApp removes both children. A developer never wrote a Deployment by hand."
      },
      "interview": [
        {
          "q": "What is platform engineering and how is it different from a traditional ops team?",
          "a": "Platform engineering builds self-service products for internal developers, such as golden paths, a portal, platform APIs for infrastructure and paved CI/CD, so teams can ship and run software without tickets. A traditional ops team does work on behalf of developers through a queue, which scales linearly with headcount and creates waiting. A platform team scales by building interfaces once and treating developers as customers: research, roadmap, docs, adoption metrics. The risk is building a platform nobody wants, so I start from measured pain and ship the thinnest viable version first."
        },
        {
          "q": "How would you measure whether our internal platform is succeeding?",
          "a": "I would set a baseline before building and track a small set of outcomes. Delivery: DORA metrics per team, especially lead time and change failure rate. Platform-specific: time to first deploy for a new service, golden path adoption, share of infra requests fulfilled by self-service, and platform ticket volume. Experience: a short quarterly developer survey on friction and cognitive load, plus system data like build and review wait times. I avoid vanity metrics such as template count or portal page views, and I report trends, not team-versus-team league tables."
        },
        {
          "q": "Backstage is being proposed. What are the risks?",
          "a": "Backstage is a framework, so we would be building and maintaining a TypeScript application with regular upgrades and plugin work, which realistically needs dedicated engineers. The catalog is only valuable if ownership and metadata are accurate, so we need CI validation and incentives to keep catalog-info.yaml current. There is a risk of building a portal before the underlying golden paths and APIs exist, which gives a nice UI over manual processes. I would start with the catalog and one template for the most common service type, measure usage, and compare total cost against a managed or commercial portal."
        },
        {
          "q": "How do you let developers provision databases without giving them cloud console access?",
          "a": "Expose a small platform API, such as a Database resource with a size enum, and implement it with Crossplane compositions or a Terraform module behind a pipeline. The platform decides instance class, encryption, backups, networking, tags and IAM, and writes the connection details into a Secret in the team's namespace, ideally via External Secrets. Developers request it through Git like any other manifest, so it is reviewed, versioned and reproducible. Policy as code caps sizes and regions, and costs are tagged back to the owning team."
        }
      ],
      "quiz": [
        {
          "q": "In Team Topologies, what is the preferred default interaction between a platform team and stream-aligned teams?",
          "options": [
            "Collaboration on every feature",
            "X-as-a-Service through self-service interfaces",
            "Facilitating through permanent embedded engineers",
            "Ticket-based hand-offs"
          ],
          "answer": 1,
          "why": "Platforms should be consumed as a service with little coordination. Collaboration is for short periods when building something new, facilitating is what enabling teams do, and ticket hand-offs are the bottleneck platforms try to remove."
        },
        {
          "q": "Which metric best shows that a new golden path is reducing friction for teams?",
          "options": [
            "Number of Backstage plugins installed",
            "Lines of YAML in the platform repo",
            "Time from creating a new service to its first production deploy",
            "Number of Kubernetes clusters"
          ],
          "answer": 2,
          "why": "Time to first deploy measures the outcome the golden path exists to improve. The others measure platform activity or size, not developer outcomes."
        },
        {
          "q": "In Crossplane, what defines the schema of the API that developers use?",
          "options": [
            "A Provider",
            "A ProviderConfig",
            "A Function",
            "A CompositeResourceDefinition"
          ],
          "answer": 3,
          "why": "The XRD defines the group, kind and schema of the composite resource. Providers add managed resources, ProviderConfigs hold credentials, and Functions run inside a Composition pipeline to produce resources."
        },
        {
          "q": "Why should a platform team avoid mandating the golden path for every team?",
          "options": [
            "Mandates tend to create shadow platforms and resentment; an attractive, fastest path wins adoption while teams that leave it accept more ownership",
            "Golden paths cannot be enforced technically",
            "Mandates violate DORA guidance",
            "Kubernetes does not support mandatory templates"
          ],
          "answer": 0,
          "why": "Platforms succeed by being the easiest safe option. Guardrails can still enforce security policy, but forcing one path on everyone backfires. The other options are false statements."
        }
      ]
    },
    {
      "id": "gpu-ml-infra",
      "title": "GPU and ML infrastructure for DevOps engineers",
      "mins": 135,
      "summary": "Run GPU workloads and model serving on Kubernetes with the same discipline as any other production system. You will understand how GPUs are exposed to pods, share them with time-slicing and MIG, serve models with KServe, vLLM or Triton, autoscale inference on the right signals, store models and artifacts sensibly, and keep GPU spend under control.",
      "sections": [
        {
          "h": "How a GPU becomes schedulable in Kubernetes",
          "p": [
            "Kubernetes knows nothing about GPUs by default. A device plugin running on each GPU node discovers the devices and advertises them to the kubelet as an extended resource, nvidia.com/gpu for NVIDIA. The scheduler then treats it like any countable resource: a pod requests nvidia.com/gpu: 1 in limits, and only nodes with a free GPU are considered. Extended resources are whole integers and cannot be overcommitted, so half a GPU is not something you can request this way.",
            "The node also needs the NVIDIA driver and the NVIDIA Container Toolkit so containers can see the device. The NVIDIA GPU Operator installs and manages all of it as a set of DaemonSets: driver (or uses a preinstalled one), container toolkit, device plugin, GPU Feature Discovery (labels nodes with GPU model, memory and MIG capability), DCGM exporter for Prometheus metrics, and the MIG manager. Managed clouds often preinstall drivers on GPU node images, in which case you run the operator with the driver component disabled.",
            "Kubernetes Dynamic Resource Allocation (DRA), stable since Kubernetes 1.34, is the newer model. Instead of an opaque count, drivers publish devices with attributes, and pods claim devices through ResourceClaims that can select by memory, model or partition. Expect DRA-based GPU drivers to grow in use, but the device plugin with nvidia.com/gpu is still what most clusters run today."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "apiVersion: v1",
              "kind: Pod",
              "metadata: { name: cuda-check }",
              "spec:",
              "  restartPolicy: Never",
              "  nodeSelector:",
              "    nvidia.com/gpu.product: NVIDIA-L4      # label from GPU Feature Discovery",
              "  tolerations:",
              "    - { key: nvidia.com/gpu, operator: Exists, effect: NoSchedule }",
              "  containers:",
              "    - name: cuda",
              "      image: nvcr.io/nvidia/cuda:12.6.3-base-ubuntu24.04",
              "      command: [nvidia-smi]",
              "      resources:",
              "        limits:",
              "          nvidia.com/gpu: 1                 # whole GPUs only; requests default to limits"
            ]
          }
        },
        {
          "h": "Scheduling and sharing: taints, time-slicing and MIG",
          "p": [
            "Put GPUs in dedicated node pools and taint them (for example nvidia.com/gpu=present:NoSchedule) so ordinary pods never land on a node that costs ten times more per hour. GPU workloads carry the matching toleration plus a nodeSelector or affinity on GPU model labels. Use priority classes so production inference can preempt batch training, and a batch scheduler such as Kueue for quotas and fair queuing of training jobs across teams.",
            "Many inference and dev workloads use a fraction of a GPU. Time-slicing configures the device plugin to advertise each physical GPU as several replicas; pods take turns on the GPU with no memory isolation, so one greedy pod can cause out-of-memory errors for the others. It is fine for dev, notebooks and light inference. Multi-Instance GPU (MIG) on A100, H100, H200 and newer data-center GPUs partitions one GPU into hardware-isolated slices with their own memory and compute, advertised as resources like nvidia.com/mig-1g.10gb. MIG gives real isolation and predictable performance, at the cost of fixed slice shapes.",
            "Other options: Multi-Process Service (MPS) for better concurrent throughput with limited isolation, and simply packing several models into one serving process. Pick based on isolation needs: MIG for multi-tenant production, time-slicing for cheap dev sharing."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# Time-slicing config consumed by the NVIDIA device plugin / GPU Operator",
              "apiVersion: v1",
              "kind: ConfigMap",
              "metadata: { name: time-slicing-config, namespace: gpu-operator }",
              "data:",
              "  any: |-",
              "    version: v1",
              "    sharing:",
              "      timeSlicing:",
              "        resources:",
              "          - name: nvidia.com/gpu",
              "            replicas: 4        # each physical GPU appears as 4 schedulable GPUs",
              "# Point the operator at it: ClusterPolicy spec.devicePlugin.config.name=time-slicing-config"
            ]
          }
        },
        {
          "h": "Model serving: KServe, vLLM and Triton",
          "p": [
            "Serving a model is running a network service with unusual properties: huge artifacts (gigabytes to hundreds of gigabytes), slow cold starts, expensive hardware and latency that depends heavily on batching. Treat it like any other service for deploys, health checks, SLOs and rollbacks, with extra care for startup and capacity.",
            "vLLM is the common open-source engine for large language models. It serves an OpenAI-compatible HTTP API and gets high throughput from continuous batching and paged KV-cache memory. NVIDIA Triton Inference Server serves many frameworks (TensorRT, ONNX, PyTorch, Python backends) with dynamic batching and model ensembles, good for classic vision, speech and tabular models. Hugging Face TGI and SGLang are other LLM options.",
            "KServe is the Kubernetes layer on top. An InferenceService resource names a model format or runtime and a storageUri; KServe pulls the model, starts the right runtime (including vLLM via its Hugging Face runtime, Triton, scikit-learn, XGBoost and others), exposes a stable endpoint and supports canary traffic between model versions. It can run on Knative for scale to zero, or in raw deployment mode with plain Deployments and HPA or KEDA, which is simpler and common for always-on GPU services."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "apiVersion: serving.kserve.io/v1beta1",
              "kind: InferenceService",
              "metadata:",
              "  name: qwen-chat",
              "  annotations:",
              "    serving.kserve.io/deploymentMode: RawDeployment   # plain Deployment, no Knative",
              "spec:",
              "  predictor:",
              "    minReplicas: 1",
              "    maxReplicas: 4",
              "    model:",
              "      modelFormat: { name: huggingface }               # runtime backed by vLLM",
              "      args: [--model_name=qwen-chat]",
              "      storageUri: hf://Qwen/Qwen2.5-0.5B-Instruct",
              "      resources:",
              "        limits: { nvidia.com/gpu: 1, memory: 16Gi }"
            ]
          }
        },
        {
          "h": "Autoscaling inference on the right signals",
          "p": [
            "CPU utilisation is meaningless for GPU services, and GPU utilisation is a poor signal too: a GPU can show 100 percent while serving fine, or be saturated on memory while compute looks idle. Scale on demand-side signals instead: in-flight requests per replica, queue depth (vLLM exposes num_requests_waiting), tokens per second, or time-to-first-token latency against an SLO.",
            "KEDA or the HPA with custom metrics from Prometheus is the common setup. Knative's concurrency-based autoscaler works well when scale to zero matters, but GPU cold starts can be minutes: the node must be provisioned, the image pulled (often 10 GB or more) and the model loaded into GPU memory. Mitigate with a warm minimum replica count for production, pre-pulled images, model caching on local NVMe or a shared volume, and node autoscalers like Karpenter or Cluster Autoscaler configured with GPU node pools that can also use capacity reservations.",
            "Routing matters too. LLM requests vary hugely in cost, so plain round-robin load balancing leaves some replicas overloaded. Inference-aware gateways, such as the Kubernetes Gateway API Inference Extension and projects like llm-d, route by queue depth and KV-cache affinity. Rate limit per tenant and cap max tokens to protect shared capacity."
          ]
        },
        {
          "h": "Model storage, MLOps pipelines and cost control",
          "p": [
            "Models are build artifacts. Store them in object storage or a model registry (MLflow, a Hugging Face mirror, or OCI artifacts in your container registry) with immutable versions and checksums, never as 'latest'. Package large models separately from the serving image so you can roll out a model without rebuilding the image and vice versa. Cache models close to the GPU nodes (local NVMe, a ReadOnlyMany volume or KServe's local model cache) so scale-out does not download 50 GB every time, and mirror public models internally so an upstream deletion or rate limit cannot break production.",
            "An MLOps pipeline mirrors CI/CD: data and feature preparation, training (often a Kubeflow Pipelines, Argo Workflows or Ray job), evaluation against a held-out set and quality gates, registering the model version with metadata about data and code versions, then a GitOps change that bumps the model version in the serving config with canary analysis on business and latency metrics. Monitor for drift in input data and output quality, not just uptime.",
            "GPUs are usually the largest line on the bill, so cost control is part of the job. Track allocation versus actual utilisation per team with DCGM metrics and a cost tool like OpenCost. Right-size: many models fit on a smaller GPU or a MIG slice, and quantised models (8-bit or 4-bit) cut memory needs sharply. Use spot or preemptible GPUs for checkpointed training, reserved capacity or savings plans for steady inference, scale dev GPU pools to zero at night, and set namespace ResourceQuotas on nvidia.com/gpu so one experiment cannot take the whole fleet."
          ],
          "list": [
            "Watch GPU memory as closely as compute: out-of-memory kills are the most common GPU pod failure.",
            "Expose DCGM metrics such as DCGM_FI_DEV_GPU_UTIL and DCGM_FI_DEV_FB_USED in Grafana per namespace.",
            "Set a ResourceQuota like requests.nvidia.com/gpu: 4 per team namespace.",
            "Alert on idle allocated GPUs: allocated for more than an hour with near-zero utilisation."
          ]
        }
      ],
      "cheats": [
        [
          "nvidia.com/gpu",
          "Extended resource advertised by the NVIDIA device plugin; request in limits, whole numbers only"
        ],
        [
          "NVIDIA GPU Operator",
          "Installs driver, container toolkit, device plugin, feature discovery, DCGM exporter and MIG manager"
        ],
        [
          "GPU Feature Discovery",
          "Labels nodes with GPU product, memory, count and MIG capability"
        ],
        [
          "Time-slicing",
          "Advertise one GPU as N replicas; shared turns, no memory isolation"
        ],
        [
          "MIG",
          "Hardware partitioning of a data-center GPU into isolated slices like nvidia.com/mig-1g.10gb"
        ],
        [
          "DRA / ResourceClaim",
          "Dynamic Resource Allocation: claim devices by attributes instead of a count"
        ],
        [
          "InferenceService",
          "KServe resource that deploys a model from a storageUri with a matching runtime"
        ],
        [
          "vLLM",
          "High-throughput LLM server with continuous batching and an OpenAI-compatible API"
        ],
        [
          "Triton Inference Server",
          "Multi-framework model server with dynamic batching and ensembles"
        ],
        [
          "Kueue",
          "Kubernetes job queueing with quotas and fair sharing, common for GPU batch work"
        ],
        [
          "kubectl patch node N --subresource=status",
          "Add a fake extended resource to a node for scheduling tests"
        ]
      ],
      "lab": {
        "goal": "Practise GPU scheduling and model serving on a laptop with no GPU. You will advertise a fake GPU extended resource on kind worker nodes, prove that requests, taints, tolerations and quotas behave exactly as they would with real GPUs, then serve a small CPU model with KServe. Note: the fake resource only tests scheduling; nothing actually runs on a GPU.",
        "steps": [
          "Create a cluster with two workers: write a kind config with nodes control-plane, worker, worker and run kind create cluster --name gpu --config kind-gpu.yaml.",
          "Advertise 2 fake GPUs on the first worker: kubectl patch node gpu-worker --subresource=status --type=json -p '[{\"op\":\"add\",\"path\":\"/status/capacity/nvidia.com~1gpu\",\"value\":\"2\"}]'. Confirm with kubectl describe node gpu-worker that Capacity and Allocatable list nvidia.com/gpu: 2.",
          "Taint and label it like a real GPU pool: kubectl taint node gpu-worker nvidia.com/gpu=present:NoSchedule and kubectl label node gpu-worker accelerator=fake-gpu.",
          "Deploy a Deployment of busybox running sleep 3600 with 3 replicas, each with limits nvidia.com/gpu: 1, the matching toleration and nodeSelector accelerator=fake-gpu. Run kubectl get pods -o wide and kubectl describe on the Pending pod.",
          "Create namespace team-a with a ResourceQuota of requests.nvidia.com/gpu: 1, try to run two GPU pods there and read the quota error from kubectl get events or the ReplicaSet status.",
          "Serve a CPU model with KServe: install cert-manager, then follow the KServe quickstart for your release to install KServe in raw deployment mode. Apply an InferenceService named sklearn-iris with modelFormat sklearn and storageUri gs://kfserving-examples/models/sklearn/1.0/model.",
          "Port-forward the predictor with kubectl port-forward svc/sklearn-iris-predictor 8080:80 and send a request: curl -s localhost:8080/v1/models/sklearn-iris:predict -d '{\"instances\": [[6.8, 2.8, 4.8, 1.4]]}'. Then set minReplicas 2 and watch a second predictor pod appear."
        ],
        "check": "Two of the three GPU pods run only on gpu-worker and the third stays Pending with an event mentioning Insufficient nvidia.com/gpu; ordinary pods without the toleration never land on gpu-worker; the team-a quota blocks the second GPU pod; and the KServe InferenceService shows READY True and returns predictions such as {\"predictions\": [1]}."
      },
      "interview": [
        {
          "q": "How does a pod get access to a GPU in Kubernetes?",
          "a": "The node needs the NVIDIA driver and container toolkit, and a device plugin DaemonSet that registers GPUs with the kubelet as the extended resource nvidia.com/gpu. The pod requests nvidia.com/gpu in limits, the scheduler only places it on nodes with free GPUs, and the device plugin tells the runtime which device to mount into the container. In practice the GPU Operator manages these components plus feature discovery labels and DCGM metrics. GPU nodes are usually tainted so only workloads that tolerate the taint land there. Newer clusters can use Dynamic Resource Allocation to claim devices by attributes instead of a plain count."
        },
        {
          "q": "Several teams want to share expensive GPUs. What are the options and trade-offs?",
          "a": "Time-slicing advertises each GPU as several replicas; it is cheap and works on any GPU but has no memory or fault isolation, so it suits dev and light inference. MIG on data-center GPUs like A100 and H100 gives hardware-isolated slices with dedicated memory and predictable performance, which is what I want for multi-tenant production, at the cost of fixed slice shapes and reconfiguration effort. MPS improves concurrency with limited isolation. On top of the sharing mechanism I add ResourceQuotas per namespace, a queueing system like Kueue for batch jobs, and chargeback from utilisation metrics so teams see what they use."
        },
        {
          "q": "How would you autoscale an LLM inference service?",
          "a": "Not on CPU, and not purely on GPU utilisation, which is misleading. I scale on demand signals such as requests waiting in the queue, in-flight requests per replica or time-to-first-token against the SLO, using KEDA or HPA with Prometheus metrics from vLLM. Because cold starts include node provisioning, a multi-gigabyte image pull and loading weights, I keep a warm minimum in production, pre-pull images, cache models on local disk, and let Karpenter or the cluster autoscaler add GPU nodes ahead of demand. I also use inference-aware routing and per-tenant rate limits so one heavy client cannot starve others."
        },
        {
          "q": "GPU spend doubled last quarter. Where do you look first?",
          "a": "First allocation versus utilisation per namespace using DCGM metrics and a cost tool like OpenCost, because idle allocated GPUs are the usual culprit: notebooks left running, over-provisioned inference replicas, dev pools that never scale down. Then right-sizing: models that would fit on a smaller GPU, a MIG slice or a quantised variant. Then pricing: spot for checkpointed training, reservations or savings plans for steady inference. Finally guardrails so it does not come back: quotas on nvidia.com/gpu, scale-to-zero schedules for dev, and alerts on GPUs allocated but idle for an hour."
        },
        {
          "q": "How do you deploy a new model version safely?",
          "a": "The model is a versioned artifact in a registry with a checksum and lineage, and it passed offline evaluation gates before release. The rollout is a GitOps change to the serving config that bumps the model version, deployed as a canary with KServe traffic splitting or Argo Rollouts. Analysis checks both technical metrics like latency and errors and model quality signals like user feedback or evaluation scores on sampled traffic. Rollback is moving traffic back to the previous version, which stays loaded until the canary is promoted. Afterwards I watch for input drift, since a model can degrade without any errors."
        }
      ],
      "quiz": [
        {
          "q": "A pod requests nvidia.com/gpu: 1 but stays Pending with 'Insufficient nvidia.com/gpu' while the node has a GPU installed. What is the most likely cause?",
          "options": [
            "The pod image lacks CUDA libraries",
            "The device plugin is not running, so the node does not advertise the resource",
            "The GPU is in time-slicing mode",
            "The pod forgot to set a CPU request"
          ],
          "answer": 1,
          "why": "The scheduler only sees nvidia.com/gpu if the device plugin registers it with the kubelet. Missing CUDA libraries would fail at runtime after scheduling, time-slicing increases the count rather than hiding it, and CPU requests are unrelated."
        },
        {
          "q": "Which GPU sharing approach gives hardware isolation of memory between tenants?",
          "options": [
            "Time-slicing",
            "MPS",
            "Multi-Instance GPU (MIG)",
            "Setting nvidia.com/gpu: 0.5"
          ],
          "answer": 2,
          "why": "MIG partitions the GPU into slices with dedicated memory and compute. Time-slicing and MPS share memory, and extended resources must be whole integers so 0.5 is rejected."
        },
        {
          "q": "Which signal is usually best for autoscaling a vLLM-based inference service?",
          "options": [
            "Requests waiting in the queue or in-flight requests per replica",
            "Node CPU utilisation",
            "Pod memory usage",
            "Number of model files in storage"
          ],
          "answer": 0,
          "why": "Queue depth and concurrency reflect demand on the serving engine directly. CPU is mostly idle in GPU serving, memory is dominated by preallocated KV cache, and file counts are irrelevant."
        },
        {
          "q": "Why keep large model weights out of the serving container image?",
          "options": [
            "Container registries reject images larger than 1 GB",
            "Kubernetes cannot mount volumes into GPU pods",
            "KServe requires models inside the image",
            "Separating them lets you roll out models and runtime independently and cache weights on nodes instead of re-pulling huge images"
          ],
          "answer": 3,
          "why": "Decoupling model and runtime makes releases and rollbacks independent and allows node-local caching. Registries accept large images, GPU pods can mount volumes, and KServe pulls models from a storageUri rather than requiring them in the image."
        }
      ]
    }
  ]
});
