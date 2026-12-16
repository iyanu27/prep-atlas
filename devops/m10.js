window.DEVOPS = window.DEVOPS || [];
window.DEVOPS.push({
  "id": "m10",
  "order": 10,
  "title": "Secrets, Azure and OpenShift",
  "blurb": "Fill the gaps enterprise job ads ask for: run HashiCorp Vault or OpenBao with dynamic secrets delivered to Kubernetes, work in Azure and Azure DevOps when you already know AWS and GitHub, and operate workloads on Red Hat OpenShift without fighting its security defaults.",
  "lessons": [
    {
      "id": "vault-secrets",
      "title": "HashiCorp Vault and OpenBao in depth",
      "mins": 180,
      "summary": "Run Vault (or its open-source fork OpenBao) the way platform teams do: understand seal and unseal, authenticate machines with Kubernetes, AWS and OIDC identities, issue dynamic database credentials, PKI certificates and transit encryption, and deliver secrets into pods with the right tool. You will also know the licence history well enough to answer the 'Vault or OpenBao?' question honestly.",
      "sections": [
        {
          "h": "Why Vault exists, and the licence story you need to get right",
          "p": [
            "The devsecops lesson covered the basics: never commit secrets, use a manager, inject at runtime. Vault goes further. It is a central API that authenticates a caller by identity (a Kubernetes service account, an AWS IAM role, a CI job's OIDC token), checks a policy, and then hands back a secret. The strongest feature is dynamic secrets: instead of storing a shared database password, Vault creates a fresh user per caller with a short TTL and deletes it when the lease ends. A leaked credential is then worth minutes, not years.",
            "Licensing comes up in interviews, so be precise. In August 2023 HashiCorp moved Vault, Terraform and its other products from the open-source MPL 2.0 licence to the Business Source License (BSL 1.1) for new releases. BSL code is source-available: you can read it, run it and use it in production for free, but you may not offer a product that competes with HashiCorp. Each BSL release converts to an open-source licence after four years. Releases made before the change stay MPL.",
            "IBM announced it would buy HashiCorp in April 2024 and closed the deal in February 2025. Vault 2.0 shipped in April 2026 under IBM, and Vault Enterprise now follows IBM's support lifecycle; the community edition is still free under BSL. OpenBao is the community fork of the last MPL-licensed Vault code, started in late 2023 (initially by engineers at IBM, before the acquisition), run under the Linux Foundation and accepted into the OpenSSF as a sandbox project in 2025. It keeps the MPL licence, uses the bao CLI, stays broadly API-compatible with Vault, and has since added features that were Enterprise-only in Vault, such as namespaces.",
            "How to choose: pick Vault Enterprise or HCP Vault if you want vendor support, replication across regions and features like Sentinel policies. Pick OpenBao if open-source licensing matters to you (for example you embed it in a product you sell, or your legal team rejects BSL) and you are willing to run it yourself. Everything in this lesson applies to both unless stated; swap vault for bao on the command line."
          ]
        },
        {
          "h": "Architecture: the barrier, seal and unseal, and auto-unseal",
          "p": [
            "Everything Vault writes to storage passes through the cryptographic barrier and is encrypted with a keyring. The keyring is encrypted by a root key, and the root key is protected by the seal. When a Vault process starts it is sealed: it can reach its storage but cannot decrypt anything, so it answers almost every request with an error until it is unsealed.",
            "With the default Shamir seal, vault operator init splits the unseal key into shares (say 5) and sets a threshold (say 3). After every restart, three key holders must each submit a share. That is secure but painful: a 3 a.m. node reboot means paging three humans. Auto-unseal hands the root key's protection to a trusted external key service: AWS KMS, Azure Key Vault, GCP Cloud KMS, an HSM over PKCS#11 (Enterprise, or OpenBao), or the transit engine of another Vault. Nodes then unseal themselves at start-up as long as they can call that key service, so lock its permissions down hard.",
            "With auto-unseal, init returns recovery keys instead of unseal keys. They cannot unseal Vault; they authorise sensitive operations such as generating a new root token. Treat both the recovery keys and the initial root token as break-glass material: store them offline, split among people, and revoke the root token once you have set up real auth methods."
          ],
          "code": {
            "lang": "hcl",
            "src": [
              "# /etc/vault.d/vault.hcl - one node of a 3-node HA cluster",
              "ui           = true",
              "cluster_name = \"prod-eu\"",
              "api_addr     = \"https://vault-1.internal:8200\"",
              "cluster_addr = \"https://vault-1.internal:8201\"",
              "",
              "storage \"raft\" {                       # integrated storage, no Consul needed",
              "  path    = \"/opt/vault/data\"",
              "  node_id = \"vault-1\"",
              "  retry_join { leader_api_addr = \"https://vault-2.internal:8200\" }",
              "  retry_join { leader_api_addr = \"https://vault-3.internal:8200\" }",
              "}",
              "",
              "listener \"tcp\" {",
              "  address       = \"0.0.0.0:8200\"",
              "  tls_cert_file = \"/opt/vault/tls/vault.crt\"",
              "  tls_key_file  = \"/opt/vault/tls/vault.key\"",
              "}",
              "",
              "seal \"awskms\" {                        # auto-unseal: nodes call KMS at start",
              "  region     = \"eu-west-1\"",
              "  kms_key_id = \"alias/vault-unseal\"     # only the Vault instance role may use it",
              "}"
            ]
          }
        },
        {
          "h": "Auth methods: proving who the caller is",
          "p": [
            "An auth method turns an external identity into a Vault token carrying policies. Pick the method that matches where the caller already has an identity, so there is no secret zero to distribute. Avoid static usernames and long-lived tokens for machines.",
            "Kubernetes auth: the pod sends its service account JWT, Vault checks it with the cluster's TokenReview API (or validates it locally against the cluster's OIDC keys with the JWT method), and a role maps allowed service account names and namespaces to policies. AWS auth (iam type): the caller signs an sts:GetCallerIdentity request with its instance or task role, Vault forwards it to AWS, and a role binds the IAM principal ARN to policies, so EC2, ECS, Lambda and EKS pods with IRSA or Pod Identity can log in without any stored secret. JWT/OIDC: for CI, Vault validates the OIDC token that GitHub Actions or GitLab issues per job and checks bound claims such as the repository and branch; for humans, the OIDC flavour logs people in through your SSO provider and maps groups to policies. AppRole remains for legacy hosts that have no platform identity."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# Kubernetes auth (Vault running inside the cluster uses its own SA for TokenReview)",
              "vault auth enable kubernetes",
              "vault write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc",
              "vault write auth/kubernetes/role/orders \\",
              "  bound_service_account_names=orders bound_service_account_namespaces=shop \\",
              "  audience=vault token_policies=orders-db token_ttl=20m",
              "",
              "# GitHub Actions OIDC: only main branch of one repo may get the deploy policy",
              "vault auth enable jwt",
              "vault write auth/jwt/config oidc_discovery_url=https://token.actions.githubusercontent.com \\",
              "  bound_issuer=https://token.actions.githubusercontent.com",
              "vault write auth/jwt/role/deploy-orders role_type=jwt user_claim=repository \\",
              "  bound_audiences=https://github.com/acme \\",
              "  bound_claims_type=glob bound_claims='{\"repository\":\"acme/orders\",\"ref\":\"refs/heads/main\"}' \\",
              "  token_policies=deploy-orders token_ttl=10m"
            ]
          }
        },
        {
          "h": "Secrets engines: KV, dynamic database creds, PKI and transit",
          "p": [
            "KV version 2 stores static secrets with versions, soft delete and check-and-set writes. Its API paths include data/ and metadata/ (secret/data/orders/api-key), which matters when you write policies; the CLI hides this with vault kv get. Use KV for things Vault cannot generate, like a third-party API key.",
            "The database engine generates credentials on demand. You give Vault an admin connection and a creation statement; every read of database/creds/ROLE creates a new database user with a lease. When the lease expires or is revoked, Vault runs the revocation statement and the user disappears. Static roles are the alternative when an app cannot handle changing usernames: Vault owns an existing user and rotates its password on a schedule. After configuring the connection, rotate the root credential so only Vault knows it.",
            "The PKI engine is an internal certificate authority. Issue short-lived certs (hours or days) for mTLS between services, and let cert-manager use Vault as an issuer in Kubernetes. Keep the root CA offline or in a separate mount and issue from an intermediate. The transit engine is encryption as a service: the app sends plaintext and gets ciphertext back, keys never leave Vault, keys can be rotated, and old ciphertext can be rewrapped without the app seeing a key. Cloud engines (AWS, Azure, GCP) generate short-lived cloud credentials the same way the database engine does."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "vault secrets enable database",
              "vault write database/config/orders-pg plugin_name=postgresql-database-plugin \\",
              "  connection_url='postgresql://{{username}}:{{password}}@orders-pg:5432/orders' \\",
              "  username=vault_admin password=initial-admin-pw allowed_roles=orders-rw",
              "vault write -force database/rotate-root/orders-pg      # now only Vault knows it",
              "",
              "vault write database/roles/orders-rw db_name=orders-pg default_ttl=1h max_ttl=24h \\",
              "  creation_statements=\"CREATE ROLE \\\"{{name}}\\\" LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}'; GRANT orders_rw TO \\\"{{name}}\\\";\"",
              "",
              "vault read database/creds/orders-rw                  # new user + lease_id each call",
              "",
              "# Transit: encrypt without the app ever holding a key",
              "vault secrets enable transit && vault write -f transit/keys/pii",
              "vault write transit/encrypt/pii plaintext=$(echo -n '4111-1111' | base64)",
              "vault write -f transit/keys/pii/rotate               # new version; old ciphertext still decrypts"
            ]
          }
        },
        {
          "h": "Policies, tokens, leases and TTLs",
          "p": [
            "Policies are deny by default and path based. Each rule lists capabilities: create, read, update, patch, delete, list, sudo and deny, where deny always wins. Write one policy per workload, scoped to exactly the paths it needs, and use templated policies with identity metadata (for example the service account's namespace) so one policy can serve many teams without being copied 300 times.",
            "Every successful login returns a token with policies, a TTL and a max TTL. Service tokens can be renewed up to their max TTL and can create child tokens; batch tokens are lightweight, not persisted, and suit high-volume short jobs. Every dynamic secret comes with a lease. Clients (or Vault Agent, or an operator) renew leases while they need the secret; when the max TTL is reached, the client must fetch a brand-new secret. Revoking a token revokes its children and their leases, which is what makes incident response fast: vault lease revoke -prefix database/creds/orders-rw kills every credential that role ever issued."
          ],
          "code": {
            "lang": "hcl",
            "src": [
              "# orders-db.hcl",
              "path \"database/creds/orders-rw\" {",
              "  capabilities = [\"read\"]",
              "}",
              "path \"secret/data/orders/*\" {           # KV v2: note the data/ segment",
              "  capabilities = [\"read\"]",
              "}",
              "path \"secret/data/orders/admin\" {",
              "  capabilities = [\"deny\"]               # deny beats any other grant",
              "}",
              "# vault policy write orders-db orders-db.hcl",
              "# vault token lookup                       # see policies, ttl, renewable",
              "# vault lease renew database/creds/orders-rw/LEASE_ID"
            ]
          }
        },
        {
          "h": "Getting secrets into pods: injector, CSI, VSO or ESO",
          "p": [
            "Vault Agent Injector is a mutating webhook. Annotate a pod and it adds an init container and a vault-agent sidecar that log in with the pod's service account, render templates into files on a shared in-memory volume (/vault/secrets), and keep leases renewed. Secrets never become Kubernetes Secret objects, and templates can render whole config files. The cost is a sidecar per pod and Vault-specific annotations in every chart.",
            "The Vault CSI provider plugs into the Secrets Store CSI Driver. Secrets are mounted as files when the pod starts, with no sidecar, and can optionally be synced into a Kubernetes Secret. It suits static secrets; renewal of dynamic leases is limited, so it is a weaker fit for database credentials.",
            "Vault Secrets Operator (VSO) is HashiCorp's operator. CRDs such as VaultConnection, VaultAuth, VaultStaticSecret, VaultDynamicSecret and VaultPKISecret tell it what to sync into native Kubernetes Secrets. It renews leases, re-issues credentials before expiry and can restart named Deployments when a secret changes. External Secrets Operator (ESO) is a CNCF project that does the same job across many backends (Vault and OpenBao, AWS Secrets Manager, Azure Key Vault, GCP and more) with ExternalSecret and SecretStore resources, and a VaultDynamicSecret generator for dynamic credentials.",
            "Rule of thumb: Vault-only shop that wants dynamic secrets with minimal app change, use VSO. Several secret stores or clouds, use ESO as the single interface. Apps that must never have secrets in etcd, or need rendered config files, use the injector. Whatever syncs to Kubernetes Secrets, encrypt etcd with KMS and restrict RBAC on Secrets, because the secret now lives in two places."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# Vault Agent Injector: annotations on the pod template",
              "spec:",
              "  template:",
              "    metadata:",
              "      annotations:",
              "        vault.hashicorp.com/agent-inject: \"true\"",
              "        vault.hashicorp.com/role: \"orders\"",
              "        vault.hashicorp.com/agent-inject-secret-db: \"database/creds/orders-rw\"",
              "        vault.hashicorp.com/agent-inject-template-db: |",
              "          {{- with secret \"database/creds/orders-rw\" -}}",
              "          postgresql://{{ .Data.username }}:{{ .Data.password }}@orders-pg:5432/orders",
              "          {{- end }}",
              "    spec:",
              "      serviceAccountName: orders       # must match the Vault role binding",
              "      # app reads /vault/secrets/db and reloads when the file changes"
            ]
          }
        },
        {
          "h": "Running it for real: Raft HA, snapshots and audit logs",
          "p": [
            "Integrated storage (Raft) is the default choice today: Vault nodes replicate data among themselves, so there is no separate Consul cluster to run. Use 3 or 5 voting nodes across availability zones; one is active, the others are standbys that forward requests. Autopilot cleans up dead servers and checks health. Take scheduled snapshots with vault operator raft snapshot save and test restores, because a corrupted or wrongly unsealed cluster is not something you want to learn about in an incident. Cross-region disaster recovery and performance replication are Enterprise features in Vault.",
            "Enable at least two audit devices (file plus syslog or socket). Every request and response is logged with secret values HMAC-hashed, so you can prove who read what without leaking the secret. If Vault cannot write to any enabled audit device it refuses requests, so a full disk on the only audit device is an outage; two devices and disk alerts avoid that. Ship audit logs to your SIEM and alert on root token use, policy changes and unusual revocations.",
            "Day-two checklist: TLS everywhere, Vault behind a load balancer that health-checks /v1/sys/health, telemetry to Prometheus, root token revoked, Vault itself deployed by Terraform or Helm from Git, and auth roles and policies managed as code (the Terraform vault provider) rather than clicked in the UI."
          ]
        }
      ],
      "cheats": [
        [
          "vault server -dev",
          "In-memory, auto-unsealed server with a root token. Labs only, never production"
        ],
        [
          "vault operator init / unseal",
          "Initialise a new cluster (key shares, threshold); submit unseal key shares after a restart"
        ],
        [
          "vault status",
          "Sealed or unsealed, HA mode, active node, storage type"
        ],
        [
          "vault login -method=oidc",
          "Human login through SSO; machines use kubernetes, aws or jwt methods"
        ],
        [
          "vault kv put / get secret/app",
          "Write or read a KV v2 secret; API path is secret/data/app"
        ],
        [
          "vault read database/creds/ROLE",
          "Generate a new dynamic database user with a lease"
        ],
        [
          "vault lease revoke -prefix PATH",
          "Revoke every lease under a path, e.g. after a leak"
        ],
        [
          "vault token lookup",
          "Show the current token's policies, TTL and whether it is renewable"
        ],
        [
          "vault policy write NAME file.hcl",
          "Create or update a path-based, deny-by-default policy"
        ],
        [
          "vault operator raft list-peers",
          "Show Raft cluster members, leader and voter status"
        ],
        [
          "vault operator raft snapshot save f.snap",
          "Back up integrated storage; test restores regularly"
        ],
        [
          "bao",
          "OpenBao's CLI; same subcommands as vault for the shared feature set"
        ]
      ],
      "lab": {
        "goal": "Run a Vault dev server and PostgreSQL in Docker, configure the database secrets engine, and prove that each read creates a short-lived Postgres user that Vault deletes on expiry or revocation. (OpenBao works the same with its image and the bao CLI.)",
        "steps": [
          "Create a network and start Postgres: docker network create vaultlab && docker run -d --name pg --network vaultlab -e POSTGRES_PASSWORD=rootpw postgres:17",
          "Start Vault in dev mode: docker run -d --name vault --network vaultlab -p 8200:8200 -e VAULT_DEV_ROOT_TOKEN_ID=root -e VAULT_DEV_LISTEN_ADDRESS=0.0.0.0:8200 hashicorp/vault . Then define a helper: alias v='docker exec -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=root vault vault' and run v status (Sealed should be false).",
          "Enable and configure the engine: v secrets enable database, then v write database/config/appdb plugin_name=postgresql-database-plugin allowed_roles=app connection_url='postgresql://{{username}}:{{password}}@pg:5432/postgres?sslmode=disable' username=postgres password=rootpw",
          "Create a role with a 2 minute TTL: v write database/roles/app db_name=appdb default_ttl=2m max_ttl=10m creation_statements=\"CREATE ROLE \\\"{{name}}\\\" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}';\"",
          "Generate credentials twice with v read database/creds/app and note the two different usernames and lease IDs. List roles in Postgres with docker exec pg psql -U postgres -c '\\du' and see both users with a VALID UNTIL time.",
          "Least privilege: write a policy file allowing only read on database/creds/app, load it with docker exec -i -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=root vault vault policy write app - < app.hcl , create a token with v token create -policy=app -ttl=15m, then use that token (pass -e VAULT_TOKEN=NEW_TOKEN) to read creds successfully and to read sys/policy, which must fail with permission denied.",
          "Revoke everything for the role: v lease revoke -prefix database/creds/app and run \\du again; the generated users are gone. Generate one more and wait 2 minutes to watch it expire on its own.",
          "Tear down: docker rm -f vault pg && docker network rm vaultlab"
        ],
        "check": "Each read of database/creds/app returns a different username, those users appear in Postgres with an expiry, the restricted token can read creds but nothing else, and after revocation or TTL expiry the users no longer exist in \\du."
      },
      "interview": [
        {
          "q": "What are dynamic secrets and why do they matter?",
          "a": "A dynamic secret is generated on request for one caller and has a lease, for example a database user created by Vault with a one-hour TTL. When the lease expires or is revoked, Vault deletes the user. Compared with a shared static password, a leak is short-lived, every credential maps to one workload in the audit log, and incident response is one revoke command instead of a coordinated rotation. The trade-offs are that the database must allow Vault to create users, connection pools must handle credential changes, and Vault becomes a hard dependency for new connections, so it needs HA."
        },
        {
          "q": "Explain seal, unseal and auto-unseal. What would you run in production?",
          "a": "Vault encrypts all stored data behind a barrier; the key that opens it is protected by the seal, and a sealed Vault cannot decrypt anything. With Shamir, a quorum of humans submit key shares after every restart, which is secure but slow and operationally fragile. Auto-unseal delegates that protection to a cloud KMS or HSM so nodes unseal themselves on start, and init produces recovery keys instead. In production I use auto-unseal with a tightly scoped KMS key, keep recovery keys split and offline, and alert if a node stays sealed."
        },
        {
          "q": "How does a pod in Kubernetes authenticate to Vault without a stored secret?",
          "a": "The pod presents its projected service account token to Vault's Kubernetes auth method. Vault validates it through the TokenReview API, or with the JWT method against the cluster's OIDC keys, and then checks a role that binds specific service account names and namespaces to policies. Vault returns a short-lived token with only those policies. So the identity comes from Kubernetes, there is no secret zero, and I can scope by namespace and service account. I also set an audience on the role so tokens minted for other services cannot be replayed."
        },
        {
          "q": "Vault or OpenBao? And what changed with the licence?",
          "a": "In 2023 HashiCorp moved new Vault releases from MPL to the Business Source License, which allows free production use but forbids offering a competing product, and IBM has owned HashiCorp since early 2025. OpenBao forked the last MPL code, is governed under the Linux Foundation's OpenSSF and stays open source. If the company wants vendor support, cross-region replication and Enterprise features, Vault Enterprise or HCP Vault is reasonable. If open-source licensing is a requirement, or we embed the secrets manager in something we sell, OpenBao is the safer choice, and migration is easier now than later because the APIs are still close."
        },
        {
          "q": "Compare the Vault Agent injector, the CSI provider, VSO and External Secrets Operator.",
          "a": "The injector adds a vault-agent sidecar that renders secrets to in-memory files and renews leases, so nothing lands in etcd, at the cost of a sidecar per pod. The CSI provider mounts secrets at pod start without a sidecar but handles dynamic lease renewal poorly. VSO and ESO are operators that sync secrets into native Kubernetes Secrets, which most apps and charts already consume; VSO is Vault-specific with strong dynamic-secret and rollout-restart support, ESO is multi-backend. I default to VSO for a Vault-only platform and ESO when several stores exist, and I make sure etcd encryption and Secret RBAC are in place."
        },
        {
          "q": "Vault is down. What breaks and how do you design for it?",
          "a": "Apps that already hold secrets keep running until their leases or cached files expire, but new pods cannot start if they need a secret at boot, and renewals fail. So I run a 3 or 5 node Raft cluster across zones with auto-unseal, keep TTLs long enough to ride out a short outage (hours rather than minutes for most workloads), take tested snapshots, and use cross-region replication or a warm standby for DR. Operators like VSO also keep the last synced Kubernetes Secret in place, which buys time. Finally, I monitor seal status, leader changes and audit-device health, because a blocked audit device also stops Vault."
        }
      ],
      "quiz": [
        {
          "q": "A Vault node restarts and every request returns an error until three people submit key shares. What is configured?",
          "options": [
            "Auto-unseal with AWS KMS",
            "Raft integrated storage with autopilot",
            "The default Shamir seal",
            "Performance standby nodes"
          ],
          "answer": 2,
          "why": "Shamir splits the unseal key into shares with a threshold, so humans must unseal after every restart. Auto-unseal would let the node unseal itself; Raft and standbys are about storage and HA, not unsealing."
        },
        {
          "q": "Your policy grants read on secret/orders/* but the app gets permission denied reading a KV v2 secret. Most likely cause?",
          "options": [
            "KV v2 API paths include data/, so the rule must be secret/data/orders/*",
            "KV v2 requires the sudo capability for reads",
            "Policies only apply after vault operator unseal",
            "The token must be a batch token"
          ],
          "answer": 0,
          "why": "KV v2 exposes secrets under secret/data/ (and metadata under secret/metadata/). The CLI hides this, but policies must use the real API path. Reads do not need sudo and token type does not matter here."
        },
        {
          "q": "Which statement about the 2023 HashiCorp licence change is accurate?",
          "options": [
            "Vault became closed source and the code is no longer public",
            "Vault moved to the BSL, which allows free production use but not offering a competing product, and OpenBao forked the last MPL version",
            "Vault moved to the AGPL and OpenBao kept the BSL",
            "Only Vault Enterprise changed licence; the community edition stayed MPL"
          ],
          "answer": 1,
          "why": "New releases moved from MPL 2.0 to BSL 1.1, which is source-available with a competitive-use restriction. The source is still public, the community edition is under BSL, and OpenBao forked the last MPL code and remains MPL."
        },
        {
          "q": "You need dynamic Postgres credentials synced into a Kubernetes Secret, renewed automatically, and the Deployment restarted when new credentials are issued, on a Vault-only platform. Best fit?",
          "options": [
            "Vault CSI provider without secret sync",
            "A KV v2 secret updated by a CronJob",
            "Ansible Vault",
            "Vault Secrets Operator with a VaultDynamicSecret and rolloutRestartTargets"
          ],
          "answer": 3,
          "why": "VSO's VaultDynamicSecret renews leases, rotates credentials before expiry, writes a native Secret and can restart named workloads. The CSI provider handles dynamic leases poorly, a CronJob over KV loses the dynamic benefits, and Ansible Vault is file encryption for playbooks."
        }
      ]
    },
    {
      "id": "azure-for-devops",
      "title": "Azure for engineers who know AWS",
      "mins": 170,
      "summary": "Translate what you know from AWS into Azure: the tenant, management group, subscription and resource group hierarchy, Entra ID with RBAC and managed identities, VNets, NSGs and private endpoints, and AKS with ACR and Key Vault. You will finish able to choose between Terraform azurerm and Bicep, and to build and tear down a small AKS environment that uses workload identity instead of secrets.",
      "sections": [
        {
          "h": "The hierarchy: tenant, management groups, subscriptions, resource groups",
          "p": [
            "A tenant is one Microsoft Entra ID directory: the identity boundary that holds users, groups and app identities. Everything else hangs under it. Management groups are folders for subscriptions, like AWS Organizations OUs, and policies or role assignments set on a management group flow down to everything below it. Every tenant has a root management group.",
            "A subscription is the closest thing to an AWS account: it is the unit of billing, quota and a common access boundary. Large organisations use many subscriptions (per environment, per product, per landing zone), created from a template that already has networking, policy and logging in place. Inside a subscription, every resource lives in exactly one resource group. A resource group is a lifecycle container: you grant access to it, tag it, and delete it to delete everything inside. AWS has nothing quite like it; tags and CloudFormation stacks come closest.",
            "Azure Policy is the guardrail layer. Unlike AWS SCPs, which only deny, a policy can audit, deny, append or modify properties, or deploy a missing resource (deployIfNotExists), such as forcing diagnostic settings onto every Key Vault. Assign policy initiatives at management group scope so new subscriptions inherit them on day one. Every resource has a long ID that encodes this hierarchy, and you will paste those IDs into role assignments and Terraform all the time."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "az login                                   # device or browser login to your tenant",
              "az account list -o table                   # subscriptions you can see",
              "az account set --subscription \"Dev-Platform\"",
              "az account management-group list -o table",
              "",
              "az group create -n rg-orders-dev -l westeurope --tags owner=team-orders env=dev",
              "",
              "# A resource ID shows the whole hierarchy",
              "# /subscriptions/SUB_ID/resourceGroups/rg-orders-dev/providers/",
              "#   Microsoft.Network/virtualNetworks/vnet-orders-dev",
              "",
              "az policy assignment list --scope /providers/Microsoft.Management/managementGroups/corp -o table"
            ]
          }
        },
        {
          "h": "Identity: Entra ID, Azure RBAC and managed identities",
          "p": [
            "Microsoft Entra ID is the new name (since 2023) for Azure Active Directory. There are two separate permission systems and people confuse them. Entra roles (Global Administrator, Application Administrator) control the directory itself. Azure RBAC roles (Owner, Contributor, Reader, User Access Administrator and many data-plane roles such as Storage Blob Data Reader or Key Vault Secrets User) control Azure resources. Being Global Administrator does not by itself let you read a storage account.",
            "An Azure RBAC role assignment has three parts: who (a principal), what (a role definition) and where (a scope: management group, subscription, resource group or single resource). Assignments inherit downwards. There is no AssumeRole step as in AWS: if your identity has the assignment, every call you make at that scope is allowed. Use Privileged Identity Management for just-in-time elevation of human admins.",
            "Workloads should use managed identities, Azure's equivalent of instance profiles and IAM roles for services. A system-assigned identity is born and dies with one resource; a user-assigned identity is a standalone resource you can attach to many things and grant roles before they exist, which suits IaC. For workloads outside Azure, or inside Kubernetes, add a federated identity credential to a user-assigned identity or an app registration: Entra then trusts OIDC tokens from a named issuer and subject (a GitHub repo and branch, an AKS service account, an Azure DevOps service connection) and swaps them for Azure tokens. No client secret is ever created, so none can leak or expire."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "# User-assigned identity for the orders service",
              "az identity create -g rg-orders-dev -n id-orders",
              "PRINCIPAL=$(az identity show -g rg-orders-dev -n id-orders --query principalId -o tsv)",
              "",
              "# Least privilege at the narrowest scope: read secrets in one vault",
              "az role assignment create --assignee-object-id \"$PRINCIPAL\" \\",
              "  --assignee-principal-type ServicePrincipal \\",
              "  --role \"Key Vault Secrets User\" \\",
              "  --scope $(az keyvault show -n kv-orders-dev --query id -o tsv)",
              "",
              "# Let GitHub Actions on main of acme/orders act as this identity, no secret",
              "az identity federated-credential create -g rg-orders-dev --identity-name id-orders \\",
              "  -n gha-main --issuer https://token.actions.githubusercontent.com \\",
              "  --subject repo:acme/orders:ref:refs/heads/main --audiences api://AzureADTokenExchange"
            ]
          }
        },
        {
          "h": "Networking: VNets, NSGs, peering and private endpoints",
          "p": [
            "A VNet is a regional private network like a VPC, with one big difference: Azure subnets are regional and span all availability zones, whereas AWS subnets live in one AZ. You pick zones per resource (VM, node pool, zone-redundant service), not per subnet. Routing within the VNet is automatic; user-defined route tables override it, typically to send traffic through Azure Firewall or a network virtual appliance.",
            "Network security groups are stateful allow and deny rule lists with priorities (lower number wins). You attach them to a subnet, a NIC or both, so they cover the jobs of both security groups and NACLs in AWS. Use service tags (Internet, VirtualNetwork, AzureLoadBalancer, Storage.WestEurope) instead of IP lists, and application security groups to name groups of VMs. Microsoft is retiring implicit default outbound internet access for VMs, so plan explicit egress through a NAT Gateway, Azure Firewall or load balancer outbound rules.",
            "VNet peering connects two VNets with low latency but is not transitive, so large estates use hub-and-spoke (a hub VNet with the firewall, VPN or ExpressRoute gateway, and DNS) or Virtual WAN. Private endpoints are the PrivateLink equivalent: a NIC with a private IP in your subnet that maps to one PaaS resource such as a Key Vault, storage account or SQL database, after which you can disable public access on that resource. The classic failure is DNS: you need a private DNS zone (for example privatelink.vaultcore.azure.net) linked to the VNets that must resolve the name, or clients keep resolving the public IP and get blocked."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "az network vnet create -g rg-net -n vnet-spoke-dev --address-prefixes 10.20.0.0/16 \\",
              "  --subnet-name snet-aks --subnet-prefixes 10.20.0.0/22",
              "az network vnet subnet create -g rg-net --vnet-name vnet-spoke-dev -n snet-pe \\",
              "  --address-prefixes 10.20.8.0/24",
              "",
              "az network nsg create -g rg-net -n nsg-aks",
              "az network nsg rule create -g rg-net --nsg-name nsg-aks -n allow-https-from-hub \\",
              "  --priority 200 --direction Inbound --access Allow --protocol Tcp \\",
              "  --source-address-prefixes 10.0.0.0/16 --destination-port-ranges 443",
              "",
              "# Private endpoint for a Key Vault, then a private DNS zone so the name resolves privately",
              "az network private-endpoint create -g rg-net -n pe-kv --vnet-name vnet-spoke-dev \\",
              "  --subnet snet-pe --private-connection-resource-id \"$KV_ID\" --group-id vault \\",
              "  --connection-name kv-conn",
              "az network private-dns zone create -g rg-net -n privatelink.vaultcore.azure.net"
            ]
          }
        },
        {
          "h": "AKS: node pools, networking choices and workload identity",
          "p": [
            "AKS runs the control plane for you; the Free tier has no uptime SLA, while Standard adds an SLA and higher scale limits, and Premium adds long-term support. Nodes run in node pools backed by VM scale sets in a separate node resource group (named MC_ by default). Every cluster needs at least one system pool for CoreDNS and other critical add-ons; put your apps on user pools, including spot pools for cheap batch work. Scale with the cluster autoscaler or node auto-provisioning, which is built on Karpenter. AKS Automatic is a more opinionated mode that picks most of these settings for you.",
            "Networking choice matters at creation time. Azure CNI Overlay is the default: nodes get VNet IPs, pods get IPs from a private overlay range, so you do not burn VNet address space. Azure CNI with a pod subnet gives pods real VNet IPs, useful when other systems must reach pods directly. The older node-subnet Azure CNI and kubenet are legacy, and kubenet is scheduled for retirement on 31 March 2028. Azure CNI Powered by Cilium adds an eBPF dataplane and Cilium network policy on top of overlay or pod subnet modes.",
            "Workload identity is how pods get Azure access without secrets. Enable the cluster's OIDC issuer and the workload identity add-on, create a user-assigned identity with a federated credential whose subject is system:serviceaccount:NAMESPACE:SA, annotate the service account with the identity's client ID, and label the pod. A webhook injects a projected token and environment variables that the Azure SDKs pick up automatically. It replaces the deprecated pod-managed identity. For humans, integrate the cluster with Entra ID and use Azure RBAC for Kubernetes so kubectl access follows the same groups as everything else."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# az aks create ... --enable-oidc-issuer --enable-workload-identity",
              "# az identity federated-credential create --identity-name id-orders -g rg-orders-dev \\",
              "#   -n aks-orders --issuer \"$AKS_OIDC_ISSUER\" \\",
              "#   --subject system:serviceaccount:shop:orders --audiences api://AzureADTokenExchange",
              "apiVersion: v1",
              "kind: ServiceAccount",
              "metadata:",
              "  name: orders",
              "  namespace: shop",
              "  annotations:",
              "    azure.workload.identity/client-id: \"CLIENT_ID_OF_ID_ORDERS\"",
              "---",
              "apiVersion: apps/v1",
              "kind: Deployment",
              "metadata: { name: orders, namespace: shop }",
              "spec:",
              "  selector: { matchLabels: { app: orders } }",
              "  template:",
              "    metadata:",
              "      labels:",
              "        app: orders",
              "        azure.workload.identity/use: \"true\"   # webhook injects token + AZURE_* env",
              "    spec:",
              "      serviceAccountName: orders",
              "      containers:",
              "        - name: app",
              "          image: acrorders.azurecr.io/orders:1.4.2"
            ]
          }
        },
        {
          "h": "ACR and Key Vault",
          "p": [
            "Azure Container Registry is ECR's counterpart. Basic and Standard SKUs cover most teams; Premium adds geo-replication, private endpoints and higher throughput. Keep the admin user disabled. The simplest way to let AKS pull is az aks update --attach-acr, which gives the cluster's kubelet identity the AcrPull role on the registry. CI pushes with its own federated identity and the AcrPush role. az acr import copies images from public registries into yours, which protects you from upstream rate limits and deletions.",
            "Key Vault stores secrets, keys and certificates; Managed HSM is the single-tenant, FIPS-validated HSM option for keys. Use the Azure RBAC permission model rather than legacy access policies, so vault access uses the same role assignments, PIM and audit as everything else. Soft delete is always on, which means a deleted vault's name stays reserved until it is purged; enable purge protection on production vaults so nobody, including an attacker with Owner, can permanently destroy keys early.",
            "To get Key Vault secrets into pods, use the Secrets Store CSI Driver add-on (azure-keyvault-secrets-provider) with workload identity, which mounts secrets as files and can sync them to a Kubernetes Secret, or External Secrets Operator if you want the same pattern across clouds (covered in the vault-secrets lesson)."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# az aks enable-addons -a azure-keyvault-secrets-provider -g rg -n aks-dev",
              "apiVersion: secrets-store.csi.x-k8s.io/v1",
              "kind: SecretProviderClass",
              "metadata: { name: orders-kv, namespace: shop }",
              "spec:",
              "  provider: azure",
              "  parameters:",
              "    clientID: \"CLIENT_ID_OF_ID_ORDERS\"     # workload identity, no secret",
              "    keyvaultName: kv-orders-dev",
              "    tenantId: \"TENANT_ID\"",
              "    objects: |",
              "      array:",
              "        - |",
              "          objectName: stripe-api-key",
              "          objectType: secret",
              "# Pod mounts it with a csi volume: driver secrets-store.csi.k8s.io,",
              "# volumeAttributes.secretProviderClass: orders-kv"
            ]
          }
        },
        {
          "h": "Infrastructure as code: Terraform azurerm or Bicep",
          "p": [
            "Bicep is Microsoft's language for Azure Resource Manager. It compiles to ARM JSON, supports new resource types and API versions on day one, and has no state file: ARM itself knows what exists. what-if shows a preview of changes, and deployment stacks add lifecycle management (delete resources removed from the template, and deny-settings that stop people changing managed resources by hand). Azure Verified Modules provide maintained Bicep (and Terraform) modules.",
            "Terraform with the azurerm provider is the common choice in multi-cloud shops because the workflow, review process and module patterns match AWS. You manage state yourself; on Azure the usual backend is a storage account container with blob-lease locking and Entra authentication instead of access keys. Since azurerm 4.0 the provider block must set subscription_id (or the ARM_SUBSCRIPTION_ID variable). The azapi provider fills gaps by calling any ARM API directly, so a missing azurerm resource is no longer a blocker.",
            "Choose Bicep when the estate is Azure-only and the team lives in Microsoft tooling; choose Terraform when you already run it for AWS or other providers, or want one plan-and-apply workflow for everything. Either way, run it from CI with a federated identity, not a stored client secret."
          ],
          "code": {
            "lang": "hcl",
            "src": [
              "terraform {",
              "  required_providers {",
              "    azurerm = { source = \"hashicorp/azurerm\", version = \"~> 4.0\" }",
              "  }",
              "  backend \"azurerm\" {",
              "    resource_group_name  = \"rg-tfstate\"",
              "    storage_account_name = \"sttfstateacme\"",
              "    container_name       = \"tfstate\"",
              "    key                  = \"orders/dev.tfstate\"",
              "    use_azuread_auth     = true          # Entra auth, no storage keys",
              "  }",
              "}",
              "provider \"azurerm\" {",
              "  features {}",
              "  subscription_id = var.subscription_id   # required since azurerm 4.0",
              "  use_oidc        = true                  # federated identity from CI",
              "}",
              "resource \"azurerm_resource_group\" \"orders\" {",
              "  name     = \"rg-orders-dev\"",
              "  location = \"westeurope\"",
              "}"
            ]
          }
        }
      ],
      "cheats": [
        [
          "AWS account -> Azure subscription",
          "Billing, quota and access boundary; Organizations OUs map to management groups"
        ],
        [
          "IAM Identity Center / IAM -> Entra ID + Azure RBAC",
          "Directory and SSO in Entra; resource access via role assignments at a scope"
        ],
        [
          "IAM role for a service -> managed identity",
          "System- or user-assigned identity; federated credentials for GitHub, AKS, Azure DevOps"
        ],
        [
          "SCP / Config rules -> Azure Policy",
          "Audit, deny, modify or deployIfNotExists; assign at management group scope"
        ],
        [
          "VPC -> VNet",
          "Regional; Azure subnets span all zones, unlike AWS subnets"
        ],
        [
          "Security group + NACL -> NSG",
          "Stateful rules with priorities on a subnet or NIC; use service tags"
        ],
        [
          "PrivateLink interface endpoint -> private endpoint",
          "Private IP for a PaaS resource; needs a privatelink private DNS zone"
        ],
        [
          "EKS -> AKS",
          "Managed control plane, VMSS node pools, Azure CNI Overlay default, workload identity"
        ],
        [
          "ECR -> ACR",
          "az aks update --attach-acr grants AcrPull to the kubelet identity"
        ],
        [
          "Secrets Manager / KMS -> Key Vault",
          "Secrets, keys, certs; use RBAC mode, soft delete always on, enable purge protection"
        ],
        [
          "CloudFormation -> ARM / Bicep",
          "No state file; what-if previews; deployment stacks manage lifecycle"
        ],
        [
          "S3 / CloudWatch / ELB -> Blob Storage / Azure Monitor / Load Balancer or App Gateway",
          "Storage accounts hold blobs; Log Analytics workspaces hold logs; L4 Load Balancer, L7 Application Gateway or Front Door"
        ]
      ],
      "lab": {
        "goal": "On an Azure free account (or any subscription you can spend a few dollars on), build a resource group with ACR, a one-node AKS cluster and a Key Vault, have a pod read a Key Vault secret through workload identity with no stored credential, then delete everything.",
        "steps": [
          "Sign up for the free account (it comes with time-limited credit) and create a budget with an email alert in Cost Management. Then: az login, az account show, and set names: RG=rg-lab; LOC=westeurope; ACR=acrlab$RANDOM; KV=kvlab$RANDOM",
          "Create the group and registry, and copy in a sample image: az group create -n $RG -l $LOC && az acr create -g $RG -n $ACR --sku Basic && az acr import -n $ACR --source mcr.microsoft.com/azuredocs/aks-helloworld:v1 --image hello:v1",
          "Create a small cluster with workload identity: az aks create -g $RG -n aks-lab --tier free --node-count 1 --node-vm-size Standard_B2s --enable-oidc-issuer --enable-workload-identity --attach-acr $ACR --generate-ssh-keys (if the size is not offered in your region or quota, list options with az vm list-skus -l $LOC --size Standard_B -o table). Then az aks get-credentials -g $RG -n aks-lab and kubectl get nodes -o wide.",
          "Deploy from ACR: kubectl create deployment hello --image $ACR.azurecr.io/hello:v1 && kubectl rollout status deploy/hello . Note which network plugin you got: az aks show -g $RG -n aks-lab --query networkProfile.networkPluginMode",
          "Key Vault with RBAC: az keyvault create -g $RG -n $KV --enable-rbac-authorization true ; grant yourself Key Vault Secrets Officer on the vault (az role assignment create --assignee $(az ad signed-in-user show --query id -o tsv) --role \"Key Vault Secrets Officer\" --scope $(az keyvault show -n $KV --query id -o tsv)), wait a minute, then az keyvault secret set --vault-name $KV -n greeting --value hello-from-kv",
          "Identity and federation: az identity create -g $RG -n id-lab ; grant it Key Vault Secrets User on the vault; get ISSUER=$(az aks show -g $RG -n aks-lab --query oidcIssuerProfile.issuerUrl -o tsv) and run az identity federated-credential create -g $RG --identity-name id-lab -n lab --issuer $ISSUER --subject system:serviceaccount:default:kvreader --audiences api://AzureADTokenExchange",
          "Create the service account kvreader annotated with azure.workload.identity/client-id set to the identity's clientId, then run a pod with label azure.workload.identity/use=true, serviceAccountName kvreader and image mcr.microsoft.com/azure-cli. Inside it: az login --service-principal -u $AZURE_CLIENT_ID -t $AZURE_TENANT_ID --federated-token \"$(cat $AZURE_FEDERATED_TOKEN_FILE)\" && az keyvault secret show --vault-name KV_NAME_FROM_STEP_1 -n greeting --query value",
          "Tear down: az group delete -n $RG --yes --no-wait (this also removes the MC_ node resource group). Because of soft delete, purge the vault name: az keyvault purge -n $KV after the deletion finishes. Confirm with az group list -o table."
        ],
        "check": "The pod prints hello-from-kv even though no secret, key or password was ever created for it; env inside the pod shows AZURE_CLIENT_ID and AZURE_FEDERATED_TOKEN_FILE injected by the webhook; and after teardown neither rg-lab nor its MC_ group appears in az group list."
      },
      "interview": [
        {
          "q": "Map the AWS account structure to Azure. What is a subscription and what is a resource group?",
          "a": "The tenant is the Entra ID directory, management groups are like Organizations OUs, and a subscription is roughly an AWS account: billing, quota and an access boundary. Resource groups sit inside subscriptions and every resource belongs to exactly one; they are lifecycle and access containers with no direct AWS equivalent. I design with landing zones: management groups for platform, corp and online workloads, policies assigned high up, and one or more subscriptions per product and environment. Resource groups then group things that share a lifecycle, such as one service's database, vault and identity."
        },
        {
          "q": "How do you give an AKS workload access to Key Vault without any secret?",
          "a": "Enable the OIDC issuer and workload identity on the cluster. Create a user-assigned managed identity, give it Key Vault Secrets User on that one vault, and add a federated credential that trusts the cluster's issuer for the subject system:serviceaccount:namespace:name. Annotate the service account with the identity's client ID and label the pod; the webhook injects a projected token and AZURE_* variables, and the Azure SDK's default credential exchanges it for an Entra token. There is nothing to rotate, and access is scoped to one service account in one namespace."
        },
        {
          "q": "Why does a pod in a VNet still reach a Key Vault's public IP after you created a private endpoint?",
          "a": "Almost always DNS. The private endpoint gives the vault a private IP, but clients only use it if the vault's name resolves to that IP, which needs a privatelink.vaultcore.azure.net private DNS zone with a record and a link to every VNet that resolves the name, or conditional forwarding from custom DNS servers. With hub-and-spoke and custom DNS, the hub's DNS servers must forward to Azure DNS. I check with nslookup from inside the VNet; once it returns the private IP I disable public network access on the vault."
        },
        {
          "q": "Terraform azurerm or Bicep for a new Azure platform?",
          "a": "If the organisation already uses Terraform for AWS or other providers, I keep Terraform with azurerm, state in a storage account with Entra auth and locking, and azapi for anything azurerm lacks; one workflow and one review culture beats language purity. If it is Azure-only and the team is Microsoft-centric, Bicep is attractive: day-one API coverage, no state to manage, what-if, and deployment stacks for lifecycle and deny settings. Both should run from CI with federated identity, and both benefit from Azure Verified Modules."
        },
        {
          "q": "Which AKS network model would you pick and why?",
          "a": "Azure CNI Overlay is my default: it is the AKS default, conserves VNet address space because pods use an overlay range, and scales to large clusters. If other networks must reach pod IPs directly, or I need per-pod VNet features, I use Azure CNI with a dedicated pod subnet. I add Azure CNI Powered by Cilium when I want eBPF performance and Cilium network policies. I avoid kubenet and plan migrations off it because it is scheduled for retirement in 2028."
        }
      ],
      "quiz": [
        {
          "q": "An engineer is Global Administrator in Entra ID but gets AuthorizationFailed reading a storage account. Why?",
          "options": [
            "Global Administrators can only use the portal, not the CLI",
            "Entra directory roles and Azure RBAC resource roles are separate; they need an Azure RBAC role at a scope covering the account",
            "Storage accounts only accept access keys",
            "The subscription is in a different region"
          ],
          "answer": 1,
          "why": "Directory roles control Entra itself; resource access needs an Azure RBAC assignment. A Global Admin can elevate to manage access, but does not get resource access by default. Region and tool are irrelevant, and storage supports Entra auth."
        },
        {
          "q": "What is the default network mode when you create an AKS cluster without specifying a plugin today?",
          "options": [
            "kubenet",
            "Azure CNI node subnet",
            "Calico in BGP mode",
            "Azure CNI Overlay"
          ],
          "answer": 3,
          "why": "Azure CNI Overlay is the default. Kubenet is legacy and scheduled for retirement in March 2028, node-subnet Azure CNI is the older flat model, and Calico is a policy engine option, not the default CNI."
        },
        {
          "q": "Which statement about Azure subnets compared with AWS subnets is correct?",
          "options": [
            "Azure subnets span all availability zones in the region; AWS subnets live in one AZ",
            "Both are bound to a single availability zone",
            "Azure subnets are global across regions",
            "Azure subnets cannot have security rules"
          ],
          "answer": 0,
          "why": "Azure VNets and subnets are regional and zone-spanning, so you choose zones per resource. AWS subnets are per-AZ. VNets are not global, and NSGs attach to subnets."
        },
        {
          "q": "You must let GitHub Actions deploy to Azure without storing any credential in GitHub. What do you configure?",
          "options": [
            "A service principal client secret stored as a GitHub secret",
            "The ACR admin user",
            "A federated identity credential on a user-assigned identity or app registration that trusts the GitHub OIDC issuer and subject",
            "A storage account SAS token"
          ],
          "answer": 2,
          "why": "Federated credentials let Entra exchange GitHub's per-job OIDC token for an Azure token, scoped by repo and branch subject. Client secrets and SAS tokens are stored credentials, and the ACR admin user only covers the registry."
        }
      ]
    },
    {
      "id": "azure-devops-pipelines",
      "title": "Azure DevOps and YAML pipelines",
      "mins": 150,
      "summary": "Work confidently in Azure DevOps: know what Boards, Repos, Pipelines and Artifacts each do, write multi-stage YAML pipelines with templates and variable groups, connect to Azure with workload identity federation instead of secrets, gate production with environments and checks, choose the right agents, and deploy to AKS. You will also be able to argue when a team should stay on Azure DevOps and when GitHub Actions is the better home.",
      "sections": [
        {
          "h": "The suite: organisations, projects and the five services",
          "p": [
            "Azure DevOps Services is Microsoft's hosted ALM suite at dev.azure.com; Azure DevOps Server is the self-hosted edition. An organisation is the top-level account, usually connected to your Entra ID tenant so sign-in and groups come from there. Inside it, projects hold the actual work and are the main permission boundary.",
            "Each project can use five services, and teams often use only some of them. Boards tracks work items, backlogs and sprints with a chosen process (Basic, Agile, Scrum or CMMI). Repos hosts Git repositories with branch policies (required reviewers, linked work items, build validation). Pipelines runs CI/CD, in YAML or the older classic editor. Test Plans manages manual and exploratory testing. Artifacts hosts package feeds for npm, NuGet, Maven, Python and Universal Packages, with upstream sources that cache public registries.",
            "The ci-cd-pipelines lesson taught GitHub Actions; most concepts carry over. A pipeline is code in the repo (azure-pipelines.yml), runs on agents, and talks to clouds through service connections. The free tier covers five Basic users plus unlimited Stakeholders, and a limited amount of pipeline time, which matters for the lab."
          ]
        },
        {
          "h": "YAML pipelines: triggers, stages, jobs, steps and variables",
          "p": [
            "The structure is pipeline, stages, jobs, steps. Stages run in sequence by default (use dependsOn to change that) and are where you put environment boundaries. Jobs run on one agent each and run in parallel unless they depend on each other. Steps are either script lines or tasks, which are versioned building blocks such as AzureCLI@2 or KubernetesManifest@1. Deployment jobs are a special job type that targets an environment and records deployment history.",
            "trigger controls CI on pushes. For GitHub or Bitbucket repos, a pr section controls pull request builds; for Azure Repos, PR validation is configured as a build-validation branch policy instead, which is a common gotcha. Pipeline artifacts pass build output between stages with publish and download steps.",
            "Variables come in three syntaxes that are evaluated at different times. ${{ variables.x }} is a template expression, resolved when the YAML is compiled, and is the only form you can use to decide structure (which stages exist). $(x) is a macro, substituted just before a task runs. $[ variables.x ] is a runtime expression used in conditions and variable definitions. Mixing them up is the most common reason a variable is empty."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# azure-pipelines.yml",
              "trigger:",
              "  branches: { include: [main] }",
              "pool:",
              "  vmImage: ubuntu-latest",
              "variables:",
              "  imageRepo: orders",
              "  tag: $(Build.BuildId)",
              "stages:",
              "  - stage: Build",
              "    jobs:",
              "      - job: test_and_package",
              "        steps:",
              "          - script: make test",
              "            displayName: Unit tests",
              "          - script: make build && cp -r k8s $(Build.ArtifactStagingDirectory)/",
              "          - publish: $(Build.ArtifactStagingDirectory)/k8s",
              "            artifact: manifests",
              "  - stage: Dev",
              "    dependsOn: Build",
              "    condition: and(succeeded(), eq(variables['Build.SourceBranch'], 'refs/heads/main'))",
              "    jobs:",
              "      - deployment: deploy_dev",
              "        environment: orders-dev",
              "        strategy:",
              "          runOnce:",
              "            deploy:",
              "              steps:",
              "                - download: current",
              "                  artifact: manifests",
              "                - script: ls $(Pipeline.Workspace)/manifests"
            ]
          }
        },
        {
          "h": "Reuse and configuration: templates, variable groups and secrets",
          "p": [
            "Templates are how you avoid 300 copies of the same pipeline. There are step, job, stage and variable templates, each with typed parameters. Put them in a central repo, reference it as a repository resource pinned to a tag or branch, and call them with template: file@alias. The extends keyword goes further: the pipeline extends a platform template that decides the overall structure, so teams only fill in parameters. Combined with the required-template check on an environment, it means nothing reaches production unless it went through the approved template.",
            "Variable groups in Library share values across pipelines and can be linked to an Azure Key Vault so secrets are read at run time. Secret variables are masked in logs, are not passed to builds from forks by default, and are not exposed to scripts as environment variables automatically; map them explicitly with env: on the step that needs them. Secure files hold things like signing certificates."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# templates/deploy-aks.yml in repo platform/pipeline-templates",
              "parameters:",
              "  - name: env",
              "    type: string",
              "    values: [dev, staging, prod]",
              "  - name: serviceConnection",
              "    type: string",
              "jobs:",
              "  - deployment: deploy_${{ parameters.env }}",
              "    environment: orders-${{ parameters.env }}",
              "    variables:",
              "      - group: orders-${{ parameters.env }}      # variable group, may be Key Vault-linked",
              "    strategy:",
              "      runOnce:",
              "        deploy:",
              "          steps:",
              "            - script: ./deploy.sh",
              "              env:",
              "                DB_PASSWORD: $(db-password)       # secrets must be mapped explicitly",
              "",
              "# In the app repo:",
              "# resources:",
              "#   repositories:",
              "#     - repository: tpl",
              "#       type: git",
              "#       name: platform/pipeline-templates",
              "#       ref: refs/tags/v3",
              "# ...  - template: templates/deploy-aks.yml@tpl",
              "#        parameters: { env: prod, serviceConnection: sc-azure-prod }"
            ]
          }
        },
        {
          "h": "Service connections with workload identity federation",
          "p": [
            "A service connection is a stored, permissioned way for pipelines to reach something external: an Azure subscription, a container registry, a Kubernetes cluster, another cloud. The old Azure Resource Manager connection held a service principal client secret. Secrets expire (pipelines break on a Friday), get copied, and are hard to audit.",
            "With workload identity federation, Azure DevOps issues a short-lived OIDC token for each job that uses the connection, and Entra ID exchanges it for an Azure access token because the app registration or user-assigned managed identity has a federated credential trusting that issuer and subject. The subject identifies the connection (sc://ORG/PROJECT/CONNECTION). Nothing secret is stored anywhere. Create it automatically (Azure DevOps creates the app registration and role assignment for you) or manually against a managed identity you control in IaC, which is better for least privilege.",
            "One current detail to know: newer connections use the Entra issuer (login.microsoftonline.com/TENANT/v2.0) instead of the older Azure DevOps issuer (vstoken.dev.azure.com). Microsoft has announced the Azure DevOps issuer will be retired on 1 July 2027, so existing federated credentials need converting; the service connection page offers a convert action. To use the token in your own scripts, such as Terraform, enable addSpnToEnvironment on the AzureCLI task, which exposes the client ID, tenant ID and the ID token."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "- task: AzureCLI@2",
              "  displayName: Terraform plan with federated identity",
              "  inputs:",
              "    azureSubscription: sc-azure-dev        # WIF service connection, no secret",
              "    scriptType: bash",
              "    scriptLocation: inlineScript",
              "    addSpnToEnvironment: true              # exposes servicePrincipalId, tenantId, idToken",
              "    inlineScript: |",
              "      export ARM_CLIENT_ID=$servicePrincipalId",
              "      export ARM_TENANT_ID=$tenantId",
              "      export ARM_OIDC_TOKEN=$idToken",
              "      export ARM_USE_OIDC=true",
              "      export ARM_SUBSCRIPTION_ID=$(az account show --query id -o tsv)",
              "      terraform init -input=false",
              "      terraform plan -input=false -out=tfplan"
            ]
          }
        },
        {
          "h": "Environments, approvals and checks",
          "p": [
            "An environment is a named deployment target such as orders-prod, optionally with Kubernetes namespaces or VMs registered as resources. Deployment jobs that target it are recorded, so you can see what was deployed where and which commits and work items went with it.",
            "Checks are the gates. They are configured on the protected resource (environment, service connection, agent pool, variable group, secure file or repository), not in YAML, so a developer cannot delete the gate by editing the pipeline. Available checks include manual approvals (with rules such as the requester cannot approve), branch control (only refs/heads/main may use the prod service connection), business hours, required template, exclusive lock (one deployment at a time), invoke REST API or Azure Function, and query Azure Monitor alerts (block if the service is already alerting). Put branch control and approval on the production service connection as well as the environment, so even a hand-written pipeline cannot reach production credentials.",
            "In GitHub terms, environments with required reviewers and deployment branch rules are the equivalent; Azure DevOps has a wider built-in set of checks and lets them sit on more resource types."
          ]
        },
        {
          "h": "Agents: Microsoft-hosted, self-hosted and Managed DevOps Pools",
          "p": [
            "Microsoft-hosted agents are fresh VMs per job (ubuntu-latest, windows-latest, macos-latest) with common tools preinstalled; nothing persists between jobs. Private projects get one free hosted parallel job with a monthly minute cap and a per-job time limit; new organisations may have to request that free grant through a form, which can take a few business days. Public projects get more free parallelism.",
            "Self-hosted agents run on your own machines or containers: you install the agent, register it to a pool with a token, and it polls Azure DevOps over outbound HTTPS, so no inbound firewall rule is needed. Use them for private network access (deploying into a private AKS cluster), big caches, special hardware or long jobs. You patch and secure them, and a long-lived agent shared between projects is a lateral-movement risk, so prefer ephemeral agents.",
            "Managed DevOps Pools is the managed middle ground: Microsoft runs the agent VMs, which can be injected into your VNet with your images, scale to zero and are recreated per job if you choose. It is the successor to the older VM scale set agents. For deploying to AKS, use the KubernetesManifest task (deploy, bake, canary, promote and reject actions) with an Azure Resource Manager connection, Helm via the AzureCLI task, or let a GitOps tool such as Flux (an AKS extension) or Argo CD pull from Git while the pipeline only updates image tags."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "- stage: Prod",
              "  dependsOn: Dev",
              "  jobs:",
              "    - deployment: deploy_prod",
              "      pool: { name: mdp-prod-westeurope }     # Managed DevOps Pool inside the VNet",
              "      environment: orders-prod                # approval + branch control live here",
              "      strategy:",
              "        runOnce:",
              "          deploy:",
              "            steps:",
              "              - task: KubernetesManifest@1",
              "                inputs:",
              "                  action: deploy",
              "                  connectionType: azureResourceManager",
              "                  azureSubscriptionConnection: sc-azure-prod",
              "                  azureResourceGroup: rg-aks-prod",
              "                  kubernetesCluster: aks-prod-weu",
              "                  namespace: orders",
              "                  manifests: $(Pipeline.Workspace)/manifests/*.yaml",
              "                  containers: acrorders.azurecr.io/orders:$(tag)"
            ]
          }
        },
        {
          "h": "Azure DevOps or GitHub Actions?",
          "p": [
            "Microsoft owns both. Its new investment (Copilot features, Advanced Security, the marketplace) lands mostly in GitHub, and it ships tooling to migrate repos from Azure DevOps to GitHub, including live migrations that keep Azure DevOps writable during the move. Azure DevOps is still supported and still gets updates, and Microsoft has not announced a retirement, so 'Azure DevOps is dead' is the wrong answer in an interview.",
            "Teams stay on Azure DevOps when they rely on Boards and Test Plans for planning and audit trails, run regulated release processes built on environments and checks, need Azure DevOps Server on-premises, or have hundreds of pipelines and templates that work. Teams choose GitHub for greenfield work, open source, developer experience, the Actions marketplace, Copilot and code security tooling. A common hybrid is code and CI in GitHub while planning stays in Azure Boards, which integrates with GitHub. Concepts map closely: stages and jobs to jobs with needs, templates to reusable workflows and composite actions, service connections to OIDC with azure/login, environments and checks to environments with protection rules, agent pools to runner groups."
          ]
        }
      ],
      "cheats": [
        [
          "azure-pipelines.yml",
          "Pipeline definition in the repo: trigger, pool, variables, stages > jobs > steps"
        ],
        [
          "${{ }} / $( ) / $[ ]",
          "Template expression at compile time / macro before a task runs / runtime expression"
        ],
        [
          "deployment job + environment",
          "Records deployments and applies the environment's approvals and checks"
        ],
        [
          "extends: template",
          "Pipeline must follow a platform template; pair with the required-template check"
        ],
        [
          "resources.repositories",
          "Reference another repo (e.g. shared templates) pinned to a ref"
        ],
        [
          "Variable group (Library)",
          "Shared variables across pipelines, optionally linked to Azure Key Vault"
        ],
        [
          "Service connection (WIF)",
          "Federated OIDC trust to Azure; subject sc://org/project/name; no secret"
        ],
        [
          "AzureCLI@2 addSpnToEnvironment",
          "Expose servicePrincipalId, tenantId, idToken to scripts (Terraform OIDC)"
        ],
        [
          "KubernetesManifest@1",
          "Deploy, bake, canary, promote or reject Kubernetes manifests with image substitution"
        ],
        [
          "Checks",
          "Approvals, branch control, business hours, exclusive lock, REST or Monitor gates on protected resources"
        ],
        [
          "Managed DevOps Pools",
          "Microsoft-managed agent VMs in your subscription and VNet; successor to scale set agents"
        ],
        [
          "az pipelines run --name NAME",
          "Queue a pipeline from the CLI (azure-devops extension)"
        ]
      ],
      "lab": {
        "goal": "In a free Azure DevOps organisation, build a multi-stage YAML pipeline with a reusable template, deploy to dev and prod environments, and gate prod with an approval. Optionally connect to Azure with a workload identity federation service connection.",
        "steps": [
          "Create an organisation and a private project at dev.azure.com. For hosted agents, check Organization settings > Parallel jobs; if the free Microsoft-hosted grant is zero, request it via the form linked there, or meanwhile register a self-hosted agent on your laptop: create a pool named laptop, download the agent from the pool page, run ./config.sh (with a personal access token scoped to Agent Pools read and manage) then ./run.sh.",
          "Create a repo with a small app (any language with a test command) and a templates/deploy.yml step or job template taking an env parameter that runs echo Deploying to ${{ parameters.env }} and prints $(Build.BuildId).",
          "Add azure-pipelines.yml with a Build stage (run tests, publish an artifact) and Dev and Prod stages whose deployment jobs target environments named app-dev and app-prod and call the template. Use pool: { vmImage: ubuntu-latest } or pool: laptop. Create the pipeline from Pipelines > New pipeline > Azure Repos Git > Existing YAML.",
          "In Pipelines > Environments > app-prod > Approvals and checks, add an Approval (yourself) and Branch control allowing only refs/heads/main. Push a commit and watch Prod wait for approval; approve it and see the deployment history on the environment.",
          "Push from a feature branch, queue the pipeline for that branch manually, and confirm the Prod stage is blocked by branch control (or skipped by your stage condition).",
          "Optional, with the subscription from the azure-for-devops lab: Project settings > Service connections > New > Azure Resource Manager > Workload identity federation (automatic), scoped to one resource group. Add an AzureCLI@2 step running az group list -o table and confirm in the connection's details that no secret exists.",
          "Clean up: delete the service connection (and its app registration or federated credential in Entra), remove the self-hosted agent with ./config.sh remove, and delete the project if you no longer need it."
        ],
        "check": "One commit on main runs Build, deploys to app-dev automatically, pauses at app-prod until you approve, and both environments show the deployment with the commit. A run from a feature branch cannot reach app-prod. If you did the optional step, az group list succeeds with no secret stored anywhere."
      },
      "interview": [
        {
          "q": "How do you connect Azure Pipelines to Azure without storing a secret?",
          "a": "Use an Azure Resource Manager service connection with workload identity federation. For each job the pipeline gets a short-lived OIDC token, and Entra exchanges it for an access token because the app registration or managed identity has a federated credential trusting that issuer and the connection's subject. I prefer creating it manually against a user-assigned identity managed in Terraform, scoped to one resource group or subscription, so permissions are reviewed as code. I put branch control and approvals on the production connection, and I am aware that the old Azure DevOps issuer is being retired in July 2027, so existing connections should be converted to the Entra issuer."
        },
        {
          "q": "How would you standardise pipelines for 200 repos in Azure DevOps?",
          "a": "Central template repo with versioned stage and job templates, consumed through repository resources pinned to tags so upgrades are deliberate. Each app pipeline uses extends on a platform template that enforces build, scan, sign and deploy stages, and production environments and service connections have a required-template check so nothing bypasses it. Variable groups per environment are linked to Key Vault, and service connections use federated identity. Template changes are tested against a few canary repos before teams bump the tag."
        },
        {
          "q": "Why are approvals and checks configured outside the YAML?",
          "a": "Because whoever can edit the YAML could otherwise delete the gate. Checks are attached to protected resources such as environments, service connections, agent pools and variable groups, and they are evaluated whenever any pipeline tries to use that resource. That separation lets the platform or security team own the gates while app teams own their pipelines. It also means a brand-new pipeline written to target production still hits the same approval and branch rules."
        },
        {
          "q": "Microsoft-hosted, self-hosted or Managed DevOps Pools: how do you choose?",
          "a": "Microsoft-hosted is the default for builds: clean VM per job, no maintenance, but no private network access and limited caching. Self-hosted agents give network reach and speed but I must patch and isolate them, ideally running ephemeral container agents. Managed DevOps Pools sit in between: Microsoft manages the VMs, but they run in my subscription and VNet with my images and can scale to zero, which suits deployments to private AKS clusters. I usually build on hosted agents and deploy from a VNet-injected pool."
        },
        {
          "q": "A company asks whether to move from Azure DevOps to GitHub. What do you tell them?",
          "a": "I start with what they use. If it is mainly Repos and Pipelines with simple gates, GitHub gives a better developer experience, Copilot and code security tooling, and Microsoft provides migration tools, so moving is reasonable. If they depend on Boards, Test Plans, complex environment checks or Azure DevOps Server, a full move costs more; a hybrid of GitHub for code and CI with Azure Boards for planning is common. Azure DevOps is still supported, so there is no forced deadline, but new investment is clearly flowing to GitHub, which should inform long-term plans."
        }
      ],
      "quiz": [
        {
          "q": "Your YAML has a pr: section but pull requests in Azure Repos never trigger the pipeline. Why?",
          "options": [
            "The pool is wrong",
            "PR triggers for Azure Repos are configured as a build-validation branch policy, not the pr keyword",
            "pr only works with classic pipelines",
            "Pull requests need a self-hosted agent"
          ],
          "answer": 1,
          "why": "The pr keyword applies to GitHub and Bitbucket repos. For Azure Repos you add the pipeline as build validation in the target branch's policies. Pool and agent type do not affect triggering."
        },
        {
          "q": "Which variable syntax can decide whether a whole stage is included in the pipeline?",
          "options": [
            "$(var)",
            "$[ variables.var ]",
            "%VAR%",
            "${{ variables.var }}"
          ],
          "answer": 3,
          "why": "Template expressions are evaluated when the YAML is compiled, so they can shape structure such as conditional stages. Macros are substituted just before tasks run and runtime expressions are evaluated during the run, both too late to change the structure."
        },
        {
          "q": "Where should a production approval live so that no pipeline author can remove it?",
          "options": [
            "As a check on the production environment and the production service connection",
            "In a comment at the top of azure-pipelines.yml",
            "In a stage condition",
            "In a variable group"
          ],
          "answer": 0,
          "why": "Checks are attached to protected resources and enforced for every pipeline that uses them. Conditions and comments are in YAML that the author controls, and variable groups hold values, not gates."
        },
        {
          "q": "What does a workload identity federation service connection store?",
          "options": [
            "A client secret that rotates yearly",
            "A certificate uploaded by the admin",
            "No secret; it holds the identity's IDs, and Entra trusts the per-job OIDC token through a federated credential",
            "A personal access token"
          ],
          "answer": 2,
          "why": "Federation replaces stored credentials with a trust relationship between the token issuer and the identity, matched on issuer and subject. Secrets, certificates and PATs are exactly what it removes."
        }
      ]
    },
    {
      "id": "openshift-platform",
      "title": "OpenShift for Kubernetes engineers",
      "mins": 160,
      "summary": "Understand what Red Hat OpenShift adds on top of Kubernetes and why workloads that ran fine on EKS or AKS can fail on it. You will be able to explain and fix Security Context Constraint errors, expose apps with Routes, build images with S2I, BuildConfigs and Shipwright-based Builds, install operators through OLM, use the built-in monitoring, GitOps and Pipelines, run upgrades with the Cluster Version Operator, and pick between OCP, ROSA, ARO, OKD and OpenShift Local.",
      "sections": [
        {
          "h": "What OpenShift is: Kubernetes plus an opinionated platform",
          "p": [
            "OpenShift Container Platform (OCP) is a Kubernetes distribution from Red Hat with everything around Kubernetes included and supported: an immutable node OS (Red Hat Enterprise Linux CoreOS), the CRI-O runtime, OVN-Kubernetes networking, an internal image registry, an HAProxy-based router, monitoring, logging, a web console with developer and admin views, and an installer that builds the whole thing. Almost every piece is run by a cluster operator, and oc get clusteroperators is the first health check on any cluster.",
            "Ways to run it: self-managed OCP on bare metal, VMware or any major cloud; ROSA (Red Hat OpenShift Service on AWS, sold through AWS and jointly supported, with hosted control planes as the default model); ARO (Azure Red Hat OpenShift, jointly run by Microsoft and Red Hat); and OpenShift Dedicated. OKD is the upstream community distribution, built on CentOS Stream CoreOS, free and unsupported. For learning, OpenShift Local (formerly CodeReady Containers, CRC) runs a single-node cluster in a VM on your laptop, and the Developer Sandbox gives you a free project on a shared Red Hat cluster for 30 days at a time.",
            "Projects are namespaces with extra metadata and a self-service request flow; oc new-project creates one from a cluster-wide template that can add quotas, limit ranges and network policies automatically. The oc CLI is a superset of kubectl: every kubectl command works, plus OpenShift extras such as oc login, oc new-app, oc start-build, oc rsh, oc debug node/NAME and the oc adm admin commands."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "oc login https://api.cluster.example.com:6443 -u alice   # or --token from the console",
              "oc whoami --show-console",
              "oc get clusteroperators          # every platform component, Available/Progressing/Degraded",
              "oc get clusterversion            # current version, channel, update status",
              "oc new-project shop               # namespace + project template (quota, limits, netpol)",
              "oc project                        # show current project",
              "oc get pods -o wide               # same as kubectl",
              "oc rsh deploy/orders              # shell into a pod",
              "oc debug node/worker-1            # privileged debug pod; then chroot /host",
              "oc adm must-gather                # collect diagnostics for a support case",
              "oc adm top pods -n shop"
            ]
          }
        },
        {
          "h": "Security Context Constraints: why root containers fail",
          "p": [
            "Security Context Constraints (SCCs) are OpenShift's admission control for pod security, older than Kubernetes Pod Security Standards and still the main mechanism. By default every pod gets the restricted-v2 SCC: it must run as a non-root UID chosen from a range assigned to the project, all capabilities are dropped (only NET_BIND_SERVICE may be added back explicitly), privilege escalation is blocked, the seccomp RuntimeDefault profile applies, and SELinux MCS labels isolate each project from the others. Host paths, host network and privileged mode are denied.",
            "The random UID is what surprises people. Each project has an annotation such as openshift.io/sa.scc.uid-range=1000680000/10000, and if the pod does not request a UID, the container runs as the first UID in that range with the root group (GID 0) as a supplementary group. So an image that expects to run as root fails to write to /var/cache or bind port 80; an image that runs as a fixed user like 1001 fails if its files are owned by 1001 but not writable by group 0; and a Deployment that hard-codes runAsUser: 1000 is rejected outright because 1000 is outside the project's range.",
            "The fix belongs in the image, not in the cluster: make writable directories group-owned by 0 with group permissions equal to the owner's (chgrp -R 0 and chmod -R g=u), listen on ports above 1024, do not depend on a specific UID existing in /etc/passwd, and remove hard-coded runAsUser values from manifests. If an image truly needs a fixed non-root UID, grant the nonroot-v2 SCC to a dedicated service account. anyuid (run as any UID, including root) and privileged are last resorts, granted per service account and reviewed. Pod Security Admission also runs, and a label synchroniser sets each namespace's level from the SCCs its service accounts may use."
          ],
          "code": {
            "lang": "dockerfile",
            "src": [
              "# Image that runs on OpenShift's restricted-v2 SCC and anywhere else",
              "FROM registry.access.redhat.com/ubi9/nodejs-20-minimal",
              "WORKDIR /app",
              "COPY --chown=1001:0 . .",
              "USER 0",
              "RUN mkdir -p /app/tmp /app/cache && \\",
              "    chgrp -R 0 /app && chmod -R g=u /app     # any UID in group 0 can write",
              "USER 1001                                    # non-root; OpenShift may override the UID",
              "ENV PORT=8080",
              "EXPOSE 8080                                  # no privileged port",
              "CMD [\"node\", \"server.js\"]",
              "",
              "# Diagnose on the cluster:",
              "#   oc get pod POD -o jsonpath='{.metadata.annotations.openshift\\.io/scc}'",
              "#   oc get ns shop -o yaml | grep sa.scc",
              "#   oc adm policy add-scc-to-user nonroot-v2 -z orders   # only if a fixed UID is required"
            ]
          }
        },
        {
          "h": "Routes and exposing applications",
          "p": [
            "OpenShift had Routes before Kubernetes had Ingress, and they remain the native way to expose HTTP and TLS services. The default IngressController runs HAProxy routers on the cluster, and every Route gets a hostname under the cluster's wildcard apps domain unless you set one. oc expose service orders creates a plain HTTP route in one command.",
            "TLS has three termination modes. Edge terminates TLS at the router and sends plain HTTP to the pod. Passthrough sends encrypted traffic straight to the pod, which holds the certificate (the router routes by SNI). Re-encrypt terminates at the router and opens a new TLS connection to the pod, often using a service-serving certificate that OpenShift generates automatically for a Service. Standard Ingress objects still work: OpenShift converts them into Routes, and recent releases also support the Gateway API, so portable Helm charts do not need Route templates."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "apiVersion: route.openshift.io/v1",
              "kind: Route",
              "metadata:",
              "  name: orders",
              "  namespace: shop",
              "  annotations:",
              "    haproxy.router.openshift.io/timeout: 60s",
              "spec:",
              "  host: orders.apps.prod.example.com     # omit to get a generated name",
              "  to: { kind: Service, name: orders }",
              "  port: { targetPort: 8080-tcp }",
              "  tls:",
              "    termination: edge                    # edge | passthrough | reencrypt",
              "    insecureEdgeTerminationPolicy: Redirect",
              "# quick version: oc create route edge --service=orders --insecure-policy=Redirect"
            ]
          }
        },
        {
          "h": "Builds and images: image streams, BuildConfigs, S2I and Shipwright",
          "p": [
            "An ImageStream is an OpenShift object that points at images by tag, either in the internal registry or tracking an external registry. Its value is triggers: when a tag moves to a new image, OpenShift can start a build or roll out a Deployment (via the image.openshift.io/triggers annotation). That gives an in-cluster promotion flow, though most teams today prefer GitOps with pinned digests.",
            "A BuildConfig describes how to build an image inside the cluster, with Docker (a Dockerfile), Source (S2I) or Custom strategies and triggers such as Git webhooks or a base-image change. Source-to-Image takes a builder image that knows a language (Python, Node.js, Java) plus your source repo and produces a runnable image without a Dockerfile; oc new-app python~https://github.com/org/repo sets up the BuildConfig, ImageStream, Deployment and Service in one go. Old DeploymentConfig objects are deprecated; use standard Deployments.",
            "The forward direction is Builds for Red Hat OpenShift, based on the CNCF Shipwright project. It uses Build and BuildRun resources with pluggable strategies (Buildah, Source-to-Image, Cloud Native Buildpacks) and runs on Tekton-style task pods. BuildConfigs remain supported, but new work and portability favour Shipwright, or building in CI and only deploying to the cluster."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# Shipwright-based build (Builds for Red Hat OpenShift)",
              "apiVersion: shipwright.io/v1beta1",
              "kind: Build",
              "metadata: { name: orders, namespace: shop }",
              "spec:",
              "  source:",
              "    type: Git",
              "    git: { url: https://github.com/acme/orders }",
              "  strategy: { name: buildah, kind: ClusterBuildStrategy }",
              "  paramValues:",
              "    - { name: dockerfile, value: Dockerfile }",
              "  output:",
              "    image: image-registry.openshift-image-registry.svc:5000/shop/orders:latest",
              "---",
              "apiVersion: shipwright.io/v1beta1",
              "kind: BuildRun",
              "metadata: { generateName: orders-, namespace: shop }",
              "spec:",
              "  build: { name: orders }",
              "# Classic equivalent: oc new-app python~https://github.com/acme/orders && oc start-build orders --follow"
            ]
          }
        },
        {
          "h": "Operators, monitoring, GitOps and Pipelines out of the box",
          "p": [
            "OperatorHub in the console is backed by Operator Lifecycle Manager (OLM). Catalogs (CatalogSources such as redhat-operators and certified-operators) list operators; a Subscription picks an operator, a channel and an approval mode; OLM creates an InstallPlan and installs the operator's ClusterServiceVersion. Set installPlanApproval: Manual in production so operator upgrades happen when you approve them, not overnight. Newer releases add OLM v1 with a simpler ClusterExtension API.",
            "Monitoring is built in: Prometheus, Alertmanager and Thanos Querier run in openshift-monitoring and watch the platform. Enable user workload monitoring with one ConfigMap and teams can add ServiceMonitors and alert rules in their own projects and see results in the console. Logging (Loki-based) and distributed tracing are add-on operators.",
            "OpenShift GitOps is Red Hat's supported Argo CD, installed by an operator with a default instance in the openshift-gitops namespace and SSO wired to OpenShift. OpenShift Pipelines is supported Tekton with Pipelines as Code, so pipelines live in the repo and run in-cluster. If you know Argo CD and Tekton from the gitops lessons, nothing new is needed beyond the operator install and OpenShift RBAC."
          ],
          "code": {
            "lang": "yaml",
            "src": [
              "# Install OpenShift GitOps through OLM",
              "apiVersion: operators.coreos.com/v1alpha1",
              "kind: Subscription",
              "metadata:",
              "  name: openshift-gitops-operator",
              "  namespace: openshift-operators",
              "spec:",
              "  name: openshift-gitops-operator",
              "  channel: latest",
              "  source: redhat-operators",
              "  sourceNamespace: openshift-marketplace",
              "  installPlanApproval: Manual        # approve upgrades deliberately",
              "---",
              "# Turn on monitoring for user projects",
              "apiVersion: v1",
              "kind: ConfigMap",
              "metadata: { name: cluster-monitoring-config, namespace: openshift-monitoring }",
              "data:",
              "  config.yaml: |",
              "    enableUserWorkload: true"
            ]
          }
        },
        {
          "h": "Upgrades: the Cluster Version Operator, channels and the update graph",
          "p": [
            "OpenShift upgrades the whole platform as one release payload: Kubernetes, the node OS and every cluster operator are tested together. The Cluster Version Operator (CVO) applies the payload, updating operators in order, and the Machine Config Operator then drains and reboots nodes pool by pool with the new RHCOS image. You do not upgrade components one by one.",
            "You choose a channel: candidate-4.N for previews, fast-4.N as soon as a release is supported, stable-4.N once it has been in fast for a while without issues, and eus-4.N for even-numbered Extended Update Support releases. Red Hat's update service publishes a graph of recommended edges; some updates are conditional, with known risks that you must accept explicitly. Before a minor upgrade, check for removed Kubernetes APIs (the cluster asks for an admin acknowledgement), make sure PodDisruptionBudgets will not block drains forever, and read the release notes.",
            "EUS-to-EUS upgrades let you jump between even-numbered releases while rebooting workers only once: pause the worker MachineConfigPool, take the control plane through the intermediate release to the target, then unpause. Managed services (ROSA, ARO) wrap the same mechanism in their own scheduling and maintenance windows."
          ],
          "code": {
            "lang": "bash",
            "src": [
              "oc adm upgrade                              # current version, channel, available updates",
              "oc adm upgrade channel stable-4.N          # set the channel for your target minor",
              "oc adm upgrade --to-latest                 # or --to=VERSION from the list",
              "oc get clusterversion -w                   # watch progress",
              "oc get co                                  # operators should end Available, not Degraded",
              "oc get mcp                                 # MachineConfigPools: nodes updated / updating",
              "",
              "# EUS-to-EUS: hold worker reboots until the control plane reaches the target",
              "oc patch mcp/worker --type merge -p '{\"spec\":{\"paused\":true}}'",
              "# ... upgrade control plane twice ...",
              "oc patch mcp/worker --type merge -p '{\"spec\":{\"paused\":false}}'"
            ]
          }
        }
      ],
      "cheats": [
        [
          "oc login --token=T --server=URL",
          "Log in; copy the command from the console's user menu"
        ],
        [
          "oc new-project NAME",
          "Create a project (namespace plus template: quota, limits, policies)"
        ],
        [
          "oc new-app builder~GIT_URL",
          "S2I: create BuildConfig, ImageStream, Deployment and Service from source"
        ],
        [
          "oc start-build NAME --follow",
          "Run a BuildConfig build and stream logs"
        ],
        [
          "oc expose svc/NAME / oc create route edge",
          "Create an HTTP Route / an edge-terminated TLS Route"
        ],
        [
          "openshift.io/scc annotation",
          "Shows which SCC admitted a pod (restricted-v2 by default)"
        ],
        [
          "oc adm policy add-scc-to-user SCC -z SA",
          "Allow a service account to use an SCC; prefer nonroot-v2 over anyuid"
        ],
        [
          "oc policy scc-subject-review -f pod.yaml",
          "Ask which SCC a manifest would be admitted under, and why not"
        ],
        [
          "oc get co / oc get clusterversion",
          "Health of cluster operators / current version and update status"
        ],
        [
          "oc adm upgrade channel stable-4.N",
          "Switch update channel, then upgrade with --to-latest or --to"
        ],
        [
          "oc debug node/NAME",
          "Privileged debug pod on a node; chroot /host for node tools"
        ],
        [
          "crc setup && crc start",
          "OpenShift Local: prepare the host and start a single-node cluster"
        ]
      ],
      "lab": {
        "goal": "On OpenShift Local or the free Developer Sandbox, see an image built for plain Kubernetes fail under restricted-v2, fix it without granting extra privileges, expose it with a TLS Route, and build an app from source with S2I.",
        "steps": [
          "Get a cluster. Sandbox: sign up at Red Hat Developer for the Developer Sandbox, open the console, use Copy login command, and run the oc login --token command (you will work in your pre-created project). OpenShift Local: download crc and your pull secret from console.redhat.com, then crc setup && crc start -p pull-secret.txt (the OpenShift preset needs several CPU cores and well over 10 GB of RAM; check the current docs), eval $(crc oc-env), log in as developer, and run oc new-project scc-lab.",
          "Deploy the stock nginx image: oc create deployment web --image=docker.io/library/nginx:latest . Watch it fail with oc get pods -w and oc logs deploy/web (look for mkdir /var/cache/nginx ... Permission denied). Inspect why: oc get pod -l app=web -o yaml | grep -E 'openshift.io/scc|runAsUser' and oc get project $(oc project -q) -o yaml | grep sa.scc.uid-range",
          "Fix it in the image, not the SCC: oc set image deployment/web nginx=docker.io/nginxinc/nginx-unprivileged:latest . The pod should become Running under restricted-v2 with a UID from the project range; confirm with oc rsh deploy/web id",
          "Expose it: oc expose deployment web --port=8080 && oc create route edge web --service=web --insecure-policy=Redirect ; then curl -k https://$(oc get route web -o jsonpath='{.spec.host}') and see the nginx welcome page.",
          "Build from source with S2I: oc new-app registry.access.redhat.com/ubi9/python-312~https://github.com/sclorg/django-ex.git --name django ; follow with oc logs -f bc/django ; then oc expose service/django and open the route. Inspect what was created with oc get bc,is,deploy,svc",
          "Trigger and observe a rebuild: oc start-build django --follow , then oc get is django -o yaml to see a new image digest and watch the Deployment roll out. In the console, open Observe > Dashboards or Metrics for your project.",
          "If you used OpenShift Local (you are cluster-admin there as kubeadmin): run oc get co , oc get clusterversion and oc adm upgrade to see the platform view. Clean up: oc delete project scc-lab (Sandbox: oc delete all -l app=web ; oc delete all -l app=django) and crc stop or crc delete."
        ],
        "check": "The stock nginx pod fails with a permission error and its openshift.io/scc annotation shows restricted-v2; the unprivileged image runs under the same SCC with a high random UID; the edge Route serves HTTPS; and the S2I build produces an ImageStream tag that the django Deployment runs."
      },
      "interview": [
        {
          "q": "An app that ran on EKS crashes on OpenShift with permission denied. What is going on?",
          "a": "Most likely Security Context Constraints. Under the default restricted-v2 SCC the container runs as a random high UID from the project's range with group 0, cannot run as root, cannot bind ports below 1024 without capabilities, and cannot escalate privileges. Images that assume root or a specific UID then fail to write their directories. I confirm with the pod's openshift.io/scc annotation, the UID in oc rsh id and the logs, then fix the image: group-0 ownership with g=u permissions on writable paths, a port above 1024, no hard-coded runAsUser. Only if a fixed UID is truly needed do I grant nonroot-v2 to a dedicated service account; anyuid is a last resort."
        },
        {
          "q": "What does OpenShift add over vanilla Kubernetes, and is it worth it?",
          "a": "It bundles and supports the pieces you would otherwise assemble: an immutable OS, CRI-O, networking, registry, router and Routes, stricter security defaults via SCCs, monitoring, logging, OperatorHub, GitOps and Pipelines, a developer console, and tested whole-platform upgrades through the Cluster Version Operator. The value is consistency across on-prem and clouds and a single vendor to call, which matters in regulated or hybrid enterprises. The costs are subscription price, Red Hat's opinions (for example, root containers do not run), and a learning curve for oc-specific objects. For a cloud-native team on one cloud, EKS or AKS with chosen add-ons is often cheaper; for a bank running on VMware and two clouds, OpenShift is often easier."
        },
        {
          "q": "How do OpenShift upgrades work, and how do you make them safe?",
          "a": "The Cluster Version Operator applies a tested release payload that updates every cluster operator, then the Machine Config Operator rolls new RHCOS images to nodes pool by pool with drains and reboots. I pick a channel, usually stable, follow the recommended update graph, and read any conditional-update risks. Before upgrading I check deprecated API usage and admin acks, ensure PDBs allow drains, confirm operators are healthy, and upgrade non-prod first. For EUS-to-EUS jumps I pause the worker pool so workers reboot once."
        },
        {
          "q": "Route versus Ingress: when do you use each on OpenShift?",
          "a": "Routes are native, support edge, passthrough and re-encrypt TLS with router-specific annotations, and are what the console and oc expose create. Ingress objects work too and are converted into Routes, which keeps Helm charts portable across clusters. Recent releases also support the Gateway API. I use Ingress or Gateway API for portable charts, and Routes when I need passthrough or re-encrypt with service-serving certificates or HAProxy-specific tuning."
        },
        {
          "q": "OCP, ROSA, ARO or OKD: how would you choose?",
          "a": "Self-managed OCP fits on-premises or where you need full control over the platform, at the cost of running it yourself. ROSA and ARO are managed by Red Hat together with AWS or Microsoft, with SRE coverage and cloud billing, which suits teams that want OpenShift's developer experience without operating the control plane. OKD is the free community upstream: good for learning and non-critical use but without support. For learning I use OpenShift Local or the Developer Sandbox."
        }
      ],
      "quiz": [
        {
          "q": "A Deployment with securityContext.runAsUser: 1000 is rejected on OpenShift with an error that the UID must be in a range like 1000680000-1000689999. Best fix?",
          "options": [
            "Grant the privileged SCC to the default service account",
            "Remove the hard-coded runAsUser and make the image work as any UID in group 0",
            "Change the namespace annotation to include 1000",
            "Disable the restricted-v2 SCC cluster-wide"
          ],
          "answer": 1,
          "why": "restricted-v2 assigns a UID from the project's range; images should tolerate any UID with group-0 permissions. Privileged or cluster-wide changes weaken security for everything, and editing the range annotation is a hack that breaks isolation."
        },
        {
          "q": "Which OpenShift component applies a release payload and drives the platform upgrade?",
          "options": [
            "Operator Lifecycle Manager",
            "The Machine API",
            "The Cluster Version Operator",
            "The image registry operator"
          ],
          "answer": 2,
          "why": "The CVO applies the release payload and updates cluster operators; the Machine Config Operator then updates nodes. OLM manages optional add-on operators, not the platform version."
        },
        {
          "q": "Which Route TLS mode sends encrypted traffic to the pod without the router decrypting it?",
          "options": [
            "passthrough",
            "edge",
            "reencrypt",
            "insecure"
          ],
          "answer": 0,
          "why": "Passthrough routes by SNI and leaves TLS to the pod. Edge terminates at the router, and re-encrypt terminates and opens a new TLS connection to the pod."
        },
        {
          "q": "What is OpenShift GitOps?",
          "options": [
            "A Red Hat fork of Flux",
            "A BuildConfig strategy",
            "A replacement for the Cluster Version Operator",
            "Red Hat's supported distribution of Argo CD installed through an operator"
          ],
          "answer": 3,
          "why": "OpenShift GitOps packages Argo CD with an operator and OpenShift SSO; OpenShift Pipelines is the Tekton counterpart. It is not Flux, not a build strategy, and has nothing to do with platform upgrades."
        }
      ]
    }
  ]
});
