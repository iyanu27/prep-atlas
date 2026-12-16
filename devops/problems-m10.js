window.DEVOPS_PROBLEMS = (window.DEVOPS_PROBLEMS || []).concat([
  {
    "id": "pb-m10-secrets-300-services-multicloud",
    "type": "design",
    "diff": "H",
    "title": "Design secrets management for 300 services across AWS and Azure",
    "tags": [
      "secrets",
      "vault",
      "aws",
      "azure",
      "kubernetes",
      "identity"
    ],
    "prompt": "Your company runs about 300 services: 200 on EKS in two AWS regions, 80 on AKS in two Azure regions, and 20 on VMs and Lambda/Functions. Secrets today are a mix of Kubernetes Secrets committed with SOPS, AWS Secrets Manager entries nobody owns, Azure Key Vaults created per team, and database passwords that have not changed in three years. Last quarter a CI log leaked a production database password and rotating it took two days and caused an outage. Design a secrets platform with a single model across both clouds: how workloads authenticate, where secrets live, how they reach the apps, how rotation and revocation work, and how you will migrate.",
    "hints": [
      "Start from identity: what identity does each kind of workload already have on each cloud, and how can it prove that to a secrets system without a stored secret?",
      "Separate the source of truth from the delivery mechanism into pods. Which pieces must be the same on both clouds and which can differ?",
      "The outage came from rotation being a manual, coordinated event. Which secret types can become dynamic, and what do apps need to handle that?",
      "What happens to running and newly starting workloads if the secrets system is unavailable for 30 minutes?"
    ],
    "solution": [
      {
        "h": "Requirements and clarifying questions",
        "p": [
          "Functional: every workload gets only its own secrets; no long-lived credential is stored in Git, CI or images; database credentials rotate automatically; any credential can be revoked within minutes; teams self-serve new secrets through code review. Non-functional: secrets availability at least as high as the apps (99.95 percent), survive the loss of a region, full audit of every read, and one model that engineers learn once.",
          "Questions to ask: is there an existing Vault licence or an open-source requirement (Vault versus OpenBao)? Which databases (Postgres, MySQL on RDS and Azure Database) and do apps use connection pools that tolerate credential changes? Are there compliance needs such as HSM-backed keys or data residency in the EU? Who owns the platform: one central team or per-cloud teams?"
        ]
      },
      {
        "h": "High-level design: one secrets control plane, native identities, standard delivery",
        "p": [
          "Run a central secrets platform on Vault Enterprise (or OpenBao if open source is required) as the single source of truth for application secrets, dynamic database credentials and internal PKI. Deploy a primary cluster per cloud-region pair (for example AWS eu-west-1 and Azure West Europe) on Raft with 5 nodes across zones, auto-unsealed by that cloud's KMS or Key Vault. With Vault Enterprise, use performance replication so each region serves reads locally and DR replication for failover; with OpenBao, run independent regional clusters with secrets replicated by the pipelines that write them, or a single active cluster with tested snapshot restore in the other region.",
          "Keep cloud-native stores for what they do best and avoid duplicating: KMS and Key Vault keys for disk and storage encryption, and cloud-managed rotation for cloud-provider credentials where Vault adds nothing. The rule for teams is simple: application secrets and database credentials come from Vault, encryption keys for cloud resources stay in the cloud KMS."
        ],
        "list": [
          "Identity, AWS: Vault AWS IAM auth for EC2 and Lambda roles; Kubernetes auth per EKS cluster (or JWT auth against each cluster's OIDC issuer) for pods.",
          "Identity, Azure: Kubernetes or JWT auth per AKS cluster; Azure auth method for VMs and scale sets using managed identities; JWT auth against Entra-issued tokens for Functions.",
          "Identity, CI: JWT auth trusting GitHub Actions or Azure DevOps OIDC tokens, bound to repo, branch and environment claims.",
          "Humans: OIDC auth via Entra ID SSO, groups mapped to read-only or break-glass policies, no human access to prod app secrets by default."
        ]
      },
      {
        "h": "Delivery into workloads and rotation",
        "p": [
          "Standardise on one delivery mechanism per platform type. On EKS and AKS, use Vault Secrets Operator (or External Secrets Operator if some teams must keep using Secrets Manager or Key Vault during migration), which syncs into native Kubernetes Secrets, renews leases and restarts Deployments on change. Etcd encryption with KMS and strict RBAC on Secrets are mandatory. Services that cannot accept secrets in etcd (payments, PCI scope) use the Vault Agent injector with in-memory files. VMs use Vault Agent as a systemd service; Lambdas and Functions call Vault via a lightweight extension or fetch at cold start and cache.",
          "Database credentials become dynamic: a role per service per database, default TTL 24 hours, max TTL 72 hours, so a leaked credential dies on its own and revocation is vault lease revoke -prefix. Apps that cannot handle changing usernames use static roles, where Vault rotates the password of a fixed user on a schedule. Third-party API keys stay in KV v2 with an owner, a rotation date in metadata and an alert when overdue. Internal mTLS certificates come from the PKI engine with 72-hour lifetimes via cert-manager.",
          "Had this existed last quarter, the leaked password would have been one lease out of many: revoke it, the app's VSO resource issues a new credential, the Deployment rolls, and the incident is closed in minutes without a coordinated change."
        ],
        "code": {
          "lang": "hcl",
          "src": [
            "# One templated policy serves every service: path is derived from the caller's identity",
            "# Kubernetes auth role sets alias metadata service_account_namespace / name",
            "path \"database/creds/{{identity.entity.aliases.auth_kubernetes_PROD.metadata.service_account_namespace}}-*\" {",
            "  capabilities = [\"read\"]",
            "}",
            "path \"kv/data/{{identity.entity.aliases.auth_kubernetes_PROD.metadata.service_account_namespace}}/*\" {",
            "  capabilities = [\"read\"]",
            "}",
            "# auth_kubernetes_PROD is the mount accessor of that cluster's kubernetes auth mount"
          ]
        }
      },
      {
        "h": "Tenancy, self-service and guardrails",
        "p": [
          "300 services cannot be onboarded by hand. Each team declares its service in a platform repo (name, namespace, cluster list, databases needed, KV paths); a Terraform pipeline using the vault provider creates the auth roles, database roles and policies. Paths follow one convention (kv/TEAM/SERVICE, database/creds/SERVICE-rw) so templated policies keep the policy count small. Use Vault namespaces (Enterprise, or OpenBao) per business unit if delegated administration is needed.",
          "Guardrails: no human can read production app secrets without a break-glass flow that pages security; root tokens are generated only via recovery-key quorum and revoked after use; CI tokens are scoped to deploy-time needs and expire in minutes; secret scanning in CI and pre-commit blocks plaintext secrets; policies and auth config are changed only through the reviewed Terraform repo."
        ]
      },
      {
        "h": "Failure modes, availability and audit",
        "p": [
          "If Vault is unreachable, running pods keep the last synced Kubernetes Secret or rendered file, so nothing stops immediately. New pods still start from the existing Secret. The danger is lease expiry, so TTLs must comfortably exceed the recovery time objective (hence 24 hours, not 15 minutes), and alerts fire on renewal failures. Regional failure is handled by DR replication or snapshot restore in the paired region, exercised quarterly with a game day.",
          "Audit: two audit devices per node shipping to the SIEM; alerts on root token creation, policy changes, mass revocations, reads of secrets from unusual identities, and auth failures spikes. Dashboards show lease counts per service, which also reveal apps that leak connections by requesting credentials in a loop."
        ]
      },
      {
        "h": "Migration plan and trade-offs",
        "p": [
          "Phase 1: stand up the platform, auth methods per cluster, VSO and ESO, and onboard 10 friendly services including the one whose password leaked. Phase 2: move all database access to dynamic or static roles, one database at a time, rotating the old shared password at the end. Phase 3: migrate KV secrets out of SOPS files, orphaned Secrets Manager entries and per-team Key Vaults with ESO as a bridge (ESO can read the old store and the new one during cutover). Phase 4: block new Kubernetes Secrets created outside the operators with an admission policy, and delete legacy stores.",
          "Trade-offs to state: a central Vault is a critical tier-0 system you must staff, while cloud-native stores alone are cheaper but give two models and no dynamic database credentials across both clouds; Vault Enterprise brings replication and support at a licence cost, OpenBao avoids licence restrictions but you build DR yourself; syncing into Kubernetes Secrets eases adoption but places secrets in etcd, which the injector avoids at the cost of sidecars."
        ]
      }
    ]
  },
  {
    "id": "pb-m10-openshift-scc-permission-denied",
    "type": "troubleshoot",
    "diff": "M",
    "title": "Pods fail with permission denied and SCC errors after moving from EKS to OpenShift",
    "tags": [
      "openshift",
      "security",
      "kubernetes",
      "troubleshooting",
      "containers"
    ],
    "prompt": "Your team is migrating the orders stack from EKS to a ROSA cluster using the same Helm chart. After helm install, three problems appear. The api Deployment shows 0/3 ready and its ReplicaSet events say: unable to validate against any security context constraint, provider restricted-v2: .spec.securityContext.runAsUser: Invalid value: 1000: must be in the ranges: [1000680000, 1000689999]. The web pods (stock nginx image) are in CrashLoopBackOff with mkdir() /var/cache/nginx/client_temp failed (13: Permission denied). The worker pods start but crash writing /app/uploads with EACCES, even though the Dockerfile sets USER 1001 and chowns /app to 1001. Diagnose each failure and fix them without making the cluster less secure.",
    "hints": [
      "The first error never creates a pod. Where do you see admission errors for a Deployment?",
      "Under the default SCC, which UID and which group does a container actually run with?",
      "chown to 1001 works only if the process runs as 1001. Does it?",
      "Granting anyuid makes all three symptoms go away. Why is that the wrong default answer?"
    ],
    "solution": [
      {
        "h": "Gather facts: which SCC, which UID, which errors",
        "p": [
          "Admission failures appear on the ReplicaSet, not on pods, because the pods are never created. Runtime failures show in logs. For running pods, the openshift.io/scc annotation tells you which SCC admitted them, and id inside the container shows the real UID and groups. The project's annotations show the UID range the restricted-v2 SCC assigns."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "oc get deploy,rs,pods -n orders",
            "oc describe rs -l app=api -n orders | grep -A3 FailedCreate     # SCC admission error",
            "oc logs deploy/web -n orders --previous                         # nginx mkdir error",
            "oc get pod -l app=worker -n orders \\",
            "  -o jsonpath='{.items[0].metadata.annotations.openshift\\.io/scc}{\"\\n\"}'",
            "oc rsh -n orders deploy/worker id       # uid=1000680000(1000680000) gid=0(root) groups=0(root),1000680000",
            "oc rsh -n orders deploy/worker ls -ld /app/uploads   # drwxr-xr-x 1001 1001 -> group 0 cannot write",
            "oc get project orders -o yaml | grep sa.scc",
            "",
            "# Ask OpenShift which SCC a manifest could use and why others are rejected",
            "helm template orders ./chart | oc policy scc-subject-review -f -"
          ]
        }
      },
      {
        "h": "Root causes",
        "p": [
          "All three come from the same platform difference. EKS had no admission control on pod security for this namespace (or a permissive Pod Security level), so containers ran as root or as whatever UID the chart said. OpenShift admits pods under restricted-v2 by default: non-root, a UID picked from the project's range, group 0 as a supplementary group, all capabilities dropped and no privilege escalation."
        ],
        "list": [
          "api: the chart hard-codes securityContext.runAsUser: 1000 (and fsGroup: 1000). restricted-v2 uses MustRunAsRange, so a fixed UID outside the project range is rejected at admission and no pods are created.",
          "web: the stock nginx image starts as root to create cache directories and bind port 80. Running as an arbitrary non-root UID, it cannot create /var/cache/nginx/client_temp and would also fail to bind port 80.",
          "worker: the image runs as 1001 and chowns /app to 1001:1001 with 755 permissions, but OpenShift overrides the UID with 1000680000. That user is not the owner and group 0 has no write permission, so writes fail with EACCES."
        ]
      },
      {
        "h": "Fixes that keep restricted-v2",
        "p": [
          "api: remove runAsUser and fsGroup from the chart values for OpenShift (make them conditional, or empty by default) and keep runAsNonRoot: true, allowPrivilegeEscalation: false, capabilities drop ALL and seccompProfile RuntimeDefault, which restricted-v2 accepts and which are good practice on EKS too. OpenShift then injects a UID from the range and an fsGroup for volumes.",
          "web: switch to an image built for non-root, such as nginxinc/nginx-unprivileged or a UBI nginx image, listening on 8080; update the Service targetPort and probes. worker: fix the Dockerfile so writable paths are group 0 with group permissions equal to the owner (chgrp -R 0 and chmod -R g=u), and better still mount an emptyDir or PVC at /app/uploads so the root filesystem can be read-only."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "# values-openshift.yaml",
            "podSecurityContext: {}          # let restricted-v2 choose UID and fsGroup",
            "containerSecurityContext:",
            "  runAsNonRoot: true",
            "  allowPrivilegeEscalation: false",
            "  readOnlyRootFilesystem: true",
            "  capabilities: { drop: [ALL] }",
            "  seccompProfile: { type: RuntimeDefault }",
            "web:",
            "  image: docker.io/nginxinc/nginx-unprivileged:1.27",
            "  containerPort: 8080",
            "worker:",
            "  extraVolumes:",
            "    - { name: uploads, emptyDir: {} }",
            "  extraVolumeMounts:",
            "    - { name: uploads, mountPath: /app/uploads }",
            "# Dockerfile for worker:  RUN chgrp -R 0 /app && chmod -R g=u /app"
          ]
        }
      },
      {
        "h": "When an SCC grant is justified, and why anyuid is the wrong default",
        "p": [
          "If a third-party image genuinely needs a fixed non-root UID that you cannot change, create a dedicated service account for that workload and grant it nonroot-v2, which allows any non-zero UID but keeps the other restrictions. Grant anyuid only when an image must run as root and there is no alternative, scope it to one service account, document it and track it as debt. Never grant SCCs to the default service account or to system:authenticated, and never use privileged for application pods.",
          "anyuid would hide all three symptoms, but it lets containers run as UID 0, and a root process that escapes its container is far more dangerous, even with SELinux. It also means the images are still non-portable, so the next platform with strict defaults will fail the same way."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "oc create sa legacy-scanner -n orders",
            "oc adm policy add-scc-to-user nonroot-v2 -z legacy-scanner -n orders",
            "# Deployment: serviceAccountName: legacy-scanner, runAsUser: 5000 (non-zero, fixed)",
            "oc get pod -l app=scanner -n orders -o yaml | grep 'openshift.io/scc'   # expect nonroot-v2"
          ]
        }
      },
      {
        "h": "Verify and prevent",
        "p": [
          "After helm upgrade, all pods should be Running with openshift.io/scc: restricted-v2, id should show a UID in the project range, the worker should write to /app/uploads, and the Route should serve the web tier. Run a short load test to make sure no code path writes elsewhere on the now read-only root filesystem.",
          "Prevention: enforce the Kubernetes restricted Pod Security Standard on EKS namespaces too, so both platforms reject the same mistakes. In CI, run every image with a random UID and group 0 (docker run --user 123456:0 --read-only) as a smoke test. Add a chart lint or Kyverno/Gatekeeper policy that flags hard-coded runAsUser values and images that need root, and keep an inventory of any SCC grants with owners and expiry dates."
        ]
      }
    ]
  },
  {
    "id": "pb-m10-vault-k8s-auth-vso-dynamic-db",
    "type": "implement",
    "diff": "M",
    "title": "Deliver dynamic Postgres credentials to a pod with Vault Kubernetes auth and VSO",
    "tags": [
      "vault",
      "kubernetes",
      "secrets",
      "vso",
      "external-secrets",
      "postgres"
    ],
    "prompt": "The orders service in namespace shop currently reads a static Postgres password from a Kubernetes Secret created by hand. Vault runs in the same cluster (namespace vault, service vault:8200), and Postgres is reachable at orders-pg.shop:5432. Implement: the Vault configuration (Kubernetes auth role, policy, database engine and role with a 1 hour TTL) and the Kubernetes manifests so that the orders Deployment receives a dynamic database username and password that renew automatically and are replaced before they expire, with the pods restarted when that happens. Use Vault Secrets Operator; describe how you would do the same with External Secrets Operator.",
    "hints": [
      "VSO needs three things: where Vault is, how to authenticate, and what to sync. Each is its own CRD.",
      "The Vault Kubernetes auth role must bind the exact service account and namespace that VSO will use to log in, and the audience must match.",
      "The database role's creation statement must grant the app's privileges, and the default and max TTL decide when VSO renews versus re-issues.",
      "Environment variables are read once at start, so a new credential only reaches the app if the pod restarts or the app reloads a mounted file."
    ],
    "solution": [
      {
        "h": "Approach",
        "p": [
          "Vault side: enable Kubernetes auth so a pod's service account can log in, enable the database engine with a Postgres connection, create a role that generates users with a 1 hour default TTL and 24 hour max TTL, and a policy that allows reading only those creds. Kubernetes side: install VSO, then create a VaultConnection (address), a VaultAuth (Kubernetes auth with the orders service account) and a VaultDynamicSecret that writes the credentials into a Secret named orders-db and restarts the Deployment when they change. The Deployment reads username and password from that Secret.",
          "VSO renews the lease while it can and requests new credentials when the lease nears its max TTL or cannot be renewed, then updates the Secret and triggers a rolling restart. The app's connection pool picks up the new user on start; old users are revoked when their leases end."
        ]
      },
      {
        "h": "Vault configuration",
        "p": [
          "Run these as a Vault admin, ideally from Terraform in real life. The Postgres admin user needs CREATEROLE and the right to grant the application role. The orders_rw group role is created once in Postgres and holds the table privileges, so the creation statement only grants membership."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "# Kubernetes auth (Vault runs in-cluster, so it uses its own SA for TokenReview)",
            "vault auth enable kubernetes",
            "vault write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc",
            "",
            "# Database engine",
            "vault secrets enable database",
            "vault write database/config/orders-pg plugin_name=postgresql-database-plugin \\",
            "  connection_url='postgresql://{{username}}:{{password}}@orders-pg.shop:5432/orders?sslmode=require' \\",
            "  username=vault_admin password=\"$PG_ADMIN_PW\" allowed_roles=orders-rw",
            "vault write -force database/rotate-root/orders-pg",
            "vault write database/roles/orders-rw db_name=orders-pg default_ttl=1h max_ttl=24h \\",
            "  creation_statements=\"CREATE ROLE \\\"{{name}}\\\" LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}' IN ROLE orders_rw;\" \\",
            "  revocation_statements=\"REASSIGN OWNED BY \\\"{{name}}\\\" TO orders_rw; DROP OWNED BY \\\"{{name}}\\\"; DROP ROLE IF EXISTS \\\"{{name}}\\\";\"",
            "",
            "# Policy and auth role bound to SA orders in namespace shop",
            "vault policy write orders-db - <<'EOF'",
            "path \"database/creds/orders-rw\" { capabilities = [\"read\"] }",
            "EOF",
            "vault write auth/kubernetes/role/orders \\",
            "  bound_service_account_names=orders bound_service_account_namespaces=shop \\",
            "  audience=vault token_policies=orders-db token_ttl=20m"
          ]
        }
      },
      {
        "h": "Kubernetes manifests with Vault Secrets Operator",
        "p": [
          "Install VSO with Helm (helm install vault-secrets-operator hashicorp/vault-secrets-operator -n vault-secrets-operator-system --create-namespace). The VaultAuth uses the orders service account, so the identity Vault sees is the app's own; VSO requests a token for that service account with the vault audience."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: v1",
            "kind: ServiceAccount",
            "metadata: { name: orders, namespace: shop }",
            "---",
            "apiVersion: secrets.hashicorp.com/v1beta1",
            "kind: VaultConnection",
            "metadata: { name: vault, namespace: shop }",
            "spec:",
            "  address: http://vault.vault.svc:8200     # use https with caCertSecretRef in production",
            "---",
            "apiVersion: secrets.hashicorp.com/v1beta1",
            "kind: VaultAuth",
            "metadata: { name: orders, namespace: shop }",
            "spec:",
            "  vaultConnectionRef: vault",
            "  method: kubernetes",
            "  mount: kubernetes",
            "  kubernetes:",
            "    role: orders",
            "    serviceAccount: orders",
            "    audiences: [vault]",
            "---",
            "apiVersion: secrets.hashicorp.com/v1beta1",
            "kind: VaultDynamicSecret",
            "metadata: { name: orders-db, namespace: shop }",
            "spec:",
            "  vaultAuthRef: orders",
            "  mount: database",
            "  path: creds/orders-rw",
            "  renewalPercent: 67                       # renew at two thirds of the lease",
            "  destination: { name: orders-db, create: true }",
            "  rolloutRestartTargets:",
            "    - { kind: Deployment, name: orders }"
          ]
        }
      },
      {
        "h": "The Deployment",
        "p": [
          "The app reads the generated username and password from the synced Secret. Because environment variables are fixed at start, rolloutRestartTargets is what delivers new credentials; an app that watches a mounted file could reload without a restart instead. Keep at least two replicas and a PodDisruptionBudget so rotations do not cause downtime."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: apps/v1",
            "kind: Deployment",
            "metadata: { name: orders, namespace: shop }",
            "spec:",
            "  replicas: 3",
            "  selector: { matchLabels: { app: orders } }",
            "  template:",
            "    metadata: { labels: { app: orders } }",
            "    spec:",
            "      serviceAccountName: orders",
            "      containers:",
            "        - name: app",
            "          image: ghcr.io/acme/orders:2.3.1",
            "          env:",
            "            - name: DB_HOST",
            "              value: orders-pg.shop",
            "            - name: DB_USER",
            "              valueFrom: { secretKeyRef: { name: orders-db, key: username } }",
            "            - name: DB_PASSWORD",
            "              valueFrom: { secretKeyRef: { name: orders-db, key: password } }"
          ]
        }
      },
      {
        "h": "Verify, then the External Secrets Operator variant",
        "p": [
          "Verify: kubectl get vaultdynamicsecret orders-db -n shop -o yaml shows a healthy status and lease; kubectl get secret orders-db -n shop has username and password keys; psql as admin shows a generated role (named v-...-orders-rw-...) with VALID UNTIL; vault lease revoke -prefix database/creds/orders-rw makes VSO issue new credentials and roll the pods. Common failures: permission denied at login (service account, namespace or audience do not match the role), 403 on read (policy path), and pods not restarting (missing rolloutRestartTargets).",
          "With ESO, Vault setup is identical. Create a VaultDynamicSecret generator that logs in with the orders service account and an ExternalSecret that uses it with a refreshInterval shorter than the TTL, for example 45 minutes for a 1 hour TTL. Two differences matter: each refresh generates a brand-new credential rather than renewing a lease, so old users simply expire at their TTL; and ESO does not restart pods, so add a tool such as Stakater Reloader or have the app reload a mounted file. Check that the CRD versions match the ESO release you run."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "apiVersion: generators.external-secrets.io/v1alpha1",
            "kind: VaultDynamicSecret",
            "metadata: { name: orders-db, namespace: shop }",
            "spec:",
            "  path: /database/creds/orders-rw",
            "  method: GET",
            "  provider:",
            "    server: http://vault.vault.svc:8200",
            "    auth:",
            "      kubernetes:",
            "        mountPath: kubernetes",
            "        role: orders",
            "        serviceAccountRef: { name: orders, audiences: [vault] }",
            "---",
            "apiVersion: external-secrets.io/v1",
            "kind: ExternalSecret",
            "metadata: { name: orders-db, namespace: shop }",
            "spec:",
            "  refreshInterval: 45m",
            "  target: { name: orders-db }",
            "  dataFrom:",
            "    - sourceRef:",
            "        generatorRef:",
            "          apiVersion: generators.external-secrets.io/v1alpha1",
            "          kind: VaultDynamicSecret",
            "          name: orders-db"
          ]
        }
      }
    ]
  }
]);
