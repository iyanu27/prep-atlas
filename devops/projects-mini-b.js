// Mini-projects (set B): HA Vault with dynamic secrets, the enterprise Java pipeline, GitHub Actions to AKS with OIDC.
// Reference code and step guides: devops-capstones/09-vault-ha, 10-java-enterprise-pipeline, 11-gha-to-aks.
// Video IDs verified via YouTube oEmbed on 2026-12-16.
window.DEVOPS_PROJECTS = (window.DEVOPS_PROJECTS || []).concat([
  {
    "kind": "mini",
    "id": "mini-vault-ha",
    "title": "Highly available Vault with dynamic database credentials",
    "level": "Mini",
    "time": "1 weekend",
    "modules": [
      "m4",
      "m5",
      "m10"
    ],
    "pitch": "Run a 3-node HashiCorp Vault cluster on kind with integrated Raft storage, TLS on every hop and transit auto-unseal from a separate Vault. Use Kubernetes auth and the Vault Secrets Operator to hand the Linkly API a Postgres login that Vault creates on demand and deletes when it expires. Then prove it is operable: restore a Raft snapshot and kill the leader while the app keeps serving.",
    "why": [
      "Secrets management comes up in almost every senior DevOps interview, and most candidates have only used a static Kubernetes Secret. Running Vault in HA mode and explaining seals, quorum and leases puts you in a different league.",
      "Dynamic database credentials answer the follow-up question about leaked passwords: each consumer gets its own login that expires on its own and can be revoked by lease during an incident.",
      "Backups and failover are what separate running a tool from operating it. A measured leader election time and a passing restore drill are concrete numbers for your CV."
    ],
    "stack": [
      "kind (1 control plane + 3 workers)",
      "HashiCorp Vault 2.2.2 (Helm chart 0.35.0), integrated Raft storage",
      "Transit auto-unseal from a second Vault",
      "Vault Kubernetes auth and database secrets engine",
      "Vault Secrets Operator 2.0.0",
      "Postgres 17",
      "openssl private CA",
      "Bash scripts and a Kubernetes CronJob for Raft snapshots"
    ],
    "arch": [
      "Namespace vault-transit: a standalone unsealer Vault holding one transit key, autounseal; the main cluster's seal token can only encrypt and decrypt with that key",
      "Namespace vault: three Vault voters, one per worker node, Raft over TLS with retry_join, the active pod labelled vault-active=true by Kubernetes service registration",
      "Namespace linkly: Postgres with a linkly_app group role, the Linkly API (2 replicas), and a VaultDynamicSecret that VSO turns into Secret linkly-db containing only DATABASE_URL",
      "Vault logs in to Postgres as vault_admin (password rotated so only Vault knows it) and creates one user per lease, VALID UNTIL the lease expiry",
      "An hourly CronJob logs in with a read-only snapshot role and saves Raft snapshots to a PVC"
    ],
    "steps": [
      {
        "h": "Create the cluster and a private CA",
        "p": [
          "Create a kind cluster with three workers so each Raft voter lands on its own node. Generate a CA and server certificates whose SANs include the Service names, every pod's stable DNS name (vault-0.vault-internal and so on) and 127.0.0.1, and store them as Secrets. Missing a name here is the number one reason followers fail to join."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/cluster-up.sh",
            "scripts/gen-tls.sh",
            "kubectl get nodes"
          ]
        }
      },
      {
        "h": "Stand up the unsealer",
        "p": [
          "Install a small standalone Vault, initialise and unseal it, enable the transit engine and create a key. Write a policy that can only encrypt and decrypt with that key and give the main cluster a periodic token with it, stored in a Secret as a seal stanza. This is auto-unseal: in the cloud the same role is played by AWS KMS, Azure Key Vault or GCP KMS."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/transit-up.sh"
          ]
        }
      },
      {
        "h": "Deploy the 3-node Raft cluster",
        "p": [
          "Install the Vault Helm chart in HA mode with Raft, a TLS listener, three retry_join blocks that verify the leader with your CA, and the seal file. Initialise vault-0 once; with auto-unseal you get recovery keys, not unseal keys. The other two pods join and unseal themselves."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/vault-up.sh",
            "kubectl -n vault get pods -o wide -L vault-active"
          ]
        }
      },
      {
        "h": "Postgres, Kubernetes auth and the database engine",
        "p": [
          "Deploy Postgres with a linkly_app group role and a vault_admin user that can create roles. In Vault, enable an audit device, Kubernetes auth with a role bound to the linkly-api service account, and the database engine. Rotate vault_admin's password so only Vault knows it, and create a role whose creation statement adds VALID UNTIL and IN ROLE linkly_app. Use short TTLs so you can watch a rotation."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/postgres-up.sh",
            "scripts/vault-configure.sh"
          ]
        }
      },
      {
        "h": "Deliver the credential with the Vault Secrets Operator",
        "p": [
          "Install VSO and apply a VaultConnection (trusting your CA), a VaultAuth (Kubernetes method) and a VaultDynamicSecret that renders only DATABASE_URL into a Secret and restarts the API Deployment when the credential changes. The API reads its connection string once at start-up and never talks to Vault. Watch the pods roll when the lease reaches its maximum TTL."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/vso-up.sh",
            "kubectl -n linkly get vaultdynamicsecret linkly-db -o jsonpath='{.status.secretLease}'",
            "kubectl -n linkly get pods -w"
          ]
        }
      },
      {
        "h": "Back up and rehearse the restore",
        "p": [
          "HA does not protect you from someone deleting a secrets engine: that replicates everywhere instantly. Save a Raft snapshot, change a secret, restore the snapshot and check the old value is back. Community Edition has no snapshot scheduler (that is Enterprise), so add a CronJob that logs in with a read-only snapshot role."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/snapshot.sh drill",
            "scripts/snapshot.sh cronjob"
          ]
        }
      },
      {
        "h": "Kill the leader",
        "p": [
          "With requests hitting the API every second, delete the leader pod and time how long until another pod carries the vault-active label. Then stop the leader's whole node. Write down the number, and notice the app never fails: it holds database credentials, not a live dependency on Vault."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/failover-test.sh",
            "scripts/failover-test.sh node",
            "scripts/down.sh --purge"
          ]
        }
      }
    ],
    "free": "Completely free: kind on your laptop, Vault Community Edition, VSO and Postgres. You need about 6 GB of spare RAM for four kind nodes. OpenBao, the MPL-licensed fork, works as a drop-in for the Vault parts if you prefer open-source licensing; the reference README explains the switch and where VSO support differs.",
    "done": [
      "raft list-peers shows three voters on three different nodes, all over TLS",
      "Deleting any Vault pod needs no manual unseal",
      "The API uses a Postgres user created by Vault that expires on its own",
      "Credential rotation restarts the API with zero failed requests",
      "A snapshot restore drill passes and an hourly CronJob writes snapshots",
      "Killing the leader elects a new one in a measured number of seconds while the app keeps serving"
    ],
    "stretch": [
      "Issue Vault's certificates with cert-manager instead of openssl",
      "Replace the transit Vault with a cloud KMS seal and workload identity",
      "Copy snapshots off-cluster to object storage with object lock and restore into a fresh cluster",
      "Manage Vault configuration with the Terraform Vault provider",
      "Swap to OpenBao with External Secrets Operator and document every difference"
    ],
    "videos": [
      {
        "y": "toAAKNoGWCA",
        "t": "S1 E3 - Learn Hashicorp Vault - Storage Type: Raft - High Availability",
        "c": "QAInsights",
        "w": "Raft storage, leaders and followers explained before you build the 3-node cluster."
      },
      {
        "y": "afxl3kOxD9A",
        "t": "Configuring HashiCorp Vault In HA And Auto Unseal Mode For Kubernetes",
        "c": "Agentic Intelligence w/ Michael Levan",
        "w": "HA plus auto-unseal on Kubernetes in under ten minutes; watch before steps 2 and 3."
      },
      {
        "y": "tski0aNbXk4",
        "t": "Create Dynamic Database Credentials with Vault Secrets Operator",
        "c": "CookNCode",
        "w": "The database engine and VaultDynamicSecret flow from step 5, end to end."
      }
    ]
  },
  {
    "kind": "mini",
    "id": "mini-java-pipeline",
    "title": "The classic enterprise Java pipeline: Jenkins, SonarQube, Nexus, Tomcat",
    "level": "Mini",
    "time": "1 weekend",
    "modules": [
      "m2",
      "m9",
      "m12"
    ],
    "pitch": "Write a small Spring Boot service (REST API, MySQL through Spring Data JPA, Flyway migrations, unit tests, Actuator health) and run the whole enterprise toolchain around it on Docker Compose: Jenkins configured as code, a SonarQube quality gate that can stop the release, Nexus for Maven artifacts and Docker images, a Trivy scan, then a deploy of the same artifact as a WAR to Tomcat 11 or as a container, backed by MySQL 8.4.",
    "why": [
      "Banks, insurers, retailers and government still run this exact pipeline, and interviewers there ask you to draw it: Git, Jenkins, Maven, SonarQube, Nexus, Tomcat. Building it once turns a memorised diagram into something you can explain stage by stage.",
      "It teaches habits that transfer to any stack: build once and promote the same artifact, immutable versioned releases, quality and security gates that actually fail builds, and CI servers that can be rebuilt from code.",
      "Breaking each gate on purpose gives you stories for behavioural questions: we caught this problem at that stage, before production."
    ],
    "stack": [
      "Spring Boot 4.2 on Java 25 (Spring Data JPA, Flyway, Actuator)",
      "Maven 3.10 with JaCoCo",
      "Jenkins LTS 2.580.3 with JCasC, Job DSL and a declarative Jenkinsfile",
      "SonarQube Community Build 26.12 with a custom quality gate",
      "Nexus Repository Community Edition 3.99 (Maven and Docker)",
      "Trivy 0.77",
      "Tomcat 11 and MySQL 8.4",
      "Docker Compose"
    ],
    "arch": [
      "One Compose network: Jenkins, SonarQube with its Postgres, Nexus, MySQL and Tomcat, every image pinned to an exact tag and every port bound to localhost",
      "Jenkins builds in a pinned Maven container, with all dependencies fetched through Nexus maven-public",
      "SonarQube analyses the code and reports the quality gate back to Jenkins through a webhook; a red gate aborts the build",
      "The WAR is published to Nexus maven-releases as 1.0.BUILD_NUMBER; the image built from it is scanned by Trivy before it is pushed to the Nexus Docker registry",
      "Deploy downloads that exact WAR from Nexus and uploads it through the Tomcat manager text API, or runs the image from Nexus as a container; a health check decides success"
    ],
    "steps": [
      {
        "h": "Write and test the service",
        "p": [
          "Create a Spring Boot project with the webmvc, data-jpa, flyway, actuator and validation starters plus the MySQL driver, packaged as a WAR so it can run on Tomcat or with java -jar. Let Flyway own the schema (V1 creates the table, V2 seeds data) and set Hibernate to validate only. Write a Mockito unit test for the business rules and a web-slice test for JSON and validation, neither needing a database. Take the version from a revision property so CI sets it."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "mvn -q -B -f app/pom.xml verify",
            "mvn -B -f app/pom.xml -Drevision=1.0.7 verify"
          ]
        }
      },
      {
        "h": "Bring up the toolchain",
        "p": [
          "Write one Compose file with Jenkins, SonarQube and its Postgres, Nexus, MySQL and Tomcat. Pin every tag, add health checks and bind ports to 127.0.0.1. Start SonarQube and Nexus first, configure them through their APIs, then start Jenkins with the token and user they produced. Nothing should need a click in a UI."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "cp .env.example .env",
            "scripts/up.sh",
            "docker compose ps"
          ]
        }
      },
      {
        "h": "Configure Nexus",
        "p": [
          "Through the REST API: change the admin password, accept the Community Edition EULA, disable anonymous access, enable the Docker token realm, create a hosted Docker registry with immutable tags, and create a CI user that can only use the Maven and Docker repositories. Point Maven at maven-public with a settings.xml that reads credentials from environment variables."
        ]
      },
      {
        "h": "Configure the SonarQube quality gate",
        "p": [
          "Change the default password, create a gate on new code (coverage, duplication, reliability, security, reviewed hotspots) plus an overall coverage floor, make it the default, add a webhook back to Jenkins and generate an analysis token."
        ]
      },
      {
        "h": "Jenkins as code and the pipeline",
        "p": [
          "Build a Jenkins image with pinned plugins and the Docker CLI, and configure it entirely with JCasC: security, credentials from environment variables, the SonarQube server and a Job DSL pipeline job. In the Jenkinsfile, build and test in a Maven container, run the analysis with withSonarQubeEnv and stop at waitForQualityGate. Use single-quoted sh strings so secrets never pass through Groovy."
        ]
      },
      {
        "h": "Publish, containerise and scan",
        "p": [
          "Deploy the WAR to Nexus maven-releases with the build number as version. Build a non-root image from the same WAR, scan it with Trivy (archive the full report, fail only on fixable CRITICAL findings, exceptions with an owner and expiry), and only then push it to the Nexus Docker registry."
        ]
      },
      {
        "h": "Deploy and prove the gates",
        "p": [
          "Download the exact WAR from Nexus and deploy it to Tomcat through the manager text API with a deploy-only user, then poll Actuator health; or run the image from Nexus as a container. Then break each gate on purpose: a failing test, untested new code, a vulnerable base image, a repeated release version and a bad database URL. Each must stop the pipeline at the right stage."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/smoke-test.sh",
            "scripts/smoke-test.sh http://localhost:8090",
            "scripts/down.sh --purge"
          ]
        }
      }
    ],
    "free": "Entirely free on your laptop: Jenkins, SonarQube Community Build, Nexus Community Edition, Trivy, Tomcat and MySQL are all open source or free editions. Give Docker at least 8 GB of RAM; SonarQube and Nexus are the heavy ones. On Linux, raise vm.max_map_count for SonarQube's Elasticsearch.",
    "done": [
      "mvn verify passes with unit and web-slice tests, and the version comes from CI, not the POM",
      "Deleting all volumes and running up.sh rebuilds Jenkins, SonarQube and Nexus with no UI clicks",
      "A push to main runs build, test, analysis, quality gate, publish, image build, scan, push and deploy",
      "A failing test, a red quality gate and a critical CVE each stop the pipeline at the right stage",
      "The WAR running on Tomcat is the exact file stored in Nexus, and the same version runs as a container",
      "No password is in Git"
    ],
    "stretch": [
      "Run builds on ephemeral Docker or Kubernetes agents and set the controller's executors to 0",
      "Generate a CycloneDX SBOM with Maven and publish it to Nexus next to the WAR",
      "Add Testcontainers integration tests against MySQL in a separate Failsafe stage",
      "Move the Jenkinsfile logic into a shared library used by a second service",
      "Deploy to a VM with Ansible instead of the Tomcat manager"
    ],
    "videos": [
      {
        "y": "G7z7KEOw8c0",
        "t": "Jenkins + SonarQube: Scan and Quality Gate in a Pipeline, Fail It, Fix It (Live) | Lesson 169",
        "c": "DevOps Simplified",
        "w": "Shows the analysis, webhook and waitForQualityGate flow, including a gate failing, which is exactly steps 4 and 5."
      },
      {
        "y": "ReAqFY4dyic",
        "t": "Mastering Jenkins as Code: A Comprehensive Tutorial with Full Demo | JCasC | Jenkins Configuration",
        "c": "DevOpsCertification",
        "w": "Configuration as Code from scratch; watch before you write casc/jenkins.yaml."
      },
      {
        "y": "XnhTJmKjGSQ",
        "t": "Flyway in Spring Boot: Step-by-Step tutorial with Maven (Beginner Friendly)",
        "c": "CyberJAR",
        "w": "Versioned migrations in a Spring Boot Maven project, the pattern used in step 1."
      }
    ]
  },
  {
    "kind": "mini",
    "id": "mini-gha-aks",
    "title": "GitHub Actions to AKS with OIDC, no secrets",
    "level": "Mini",
    "time": "1 weekend",
    "modules": [
      "m2",
      "m3",
      "m4",
      "m10"
    ],
    "pitch": "Provision a resource group, Azure Container Registry and an AKS cluster with the OIDC issuer and workload identity using Terraform, plus user-assigned identities whose federated credentials trust your GitHub repository. Then ship Linkly from GitHub Actions with azure/login over OIDC and zero stored secrets: build once, push to ACR, deploy the Helm chart to dev automatically and to prod only after a reviewer approves the environment. Tear it all down the same day.",
    "why": [
      "Secretless pipelines with OIDC workload identity federation are now the expected answer to how does your CI authenticate to the cloud. Long-lived service principal secrets in CI are a red flag in interviews and audits.",
      "Azure and AKS appear in a large share of enterprise job ads, and this project touches the parts they ask about: Entra ID, Azure RBAC on Kubernetes, ACR integration and managed identities.",
      "Tying the Azure trust to a GitHub environment, so no prod token exists before approval, is a design detail that shows you think about change control, not just automation."
    ],
    "stack": [
      "Terraform with the azurerm 5.x provider",
      "Azure: resource group, ACR, AKS (OIDC issuer, workload identity, Entra ID with Azure RBAC, Cilium)",
      "User-assigned managed identities with federated credentials",
      "GitHub Actions: azure/login v3 over OIDC, docker/build-push-action, azure/aks-set-context with kubelogin",
      "GitHub environments with required reviewers",
      "Helm 4"
    ],
    "arch": [
      "Terraform creates the resource group, an ACR without an admin user, and an AKS cluster with OIDC issuer, workload identity, Entra ID auth, Azure RBAC and local accounts disabled; the kubelet identity gets AcrPull",
      "Three identities, each trusting one GitHub OIDC subject: build (ref main, AcrPush), dev (environment dev) and prod (environment prod), the latter two with RBAC Writer on their own namespace only",
      "On push to main: build both images once and push them to ACR tagged with the commit SHA",
      "The dev job runs in the dev environment and deploys with helm upgrade and rollback on failure, then smoke-tests through the public load balancer",
      "The prod job waits for the prod environment's required reviewer, then deploys the same tag; pull requests run tests only and cannot obtain Azure tokens"
    ],
    "steps": [
      {
        "h": "Prepare the repo and Terraform",
        "p": [
          "Create the GitHub repo first: the federated credentials trust its exact, case-sensitive name. Set your subscription id and OWNER/REPO in terraform.tfvars, and optionally put state in an Azure Storage account with Entra ID auth."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "az login",
            "cp infra/terraform.tfvars.example infra/terraform.tfvars",
            "terraform -chdir=infra init"
          ]
        }
      },
      {
        "h": "Provision ACR and AKS",
        "p": [
          "Write the azurerm resources: resource group, ACR with the admin user off, and AKS with oidc_issuer_enabled, workload_identity_enabled, Entra ID with Azure RBAC, local_account_disabled, an autoscaling node pool and Azure CNI overlay with Cilium so NetworkPolicies are enforced. Grant the kubelet identity AcrPull. Run terraform validate, then apply."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "terraform -chdir=infra validate",
            "terraform -chdir=infra plan -out tf.plan",
            "terraform -chdir=infra apply tf.plan"
          ]
        }
      },
      {
        "h": "Create the federated identities",
        "p": [
          "Create one user-assigned identity per job type. Each gets a federated credential with issuer token.actions.githubusercontent.com, audience api://AzureADTokenExchange and one subject: repo:OWNER/REPO:ref:refs/heads/main for the build, repo:OWNER/REPO:environment:dev and :environment:prod for the deploys. Give build AcrPush, and give each deploy identity the Cluster User Role plus RBAC Writer scoped to its own namespace. In azurerm 5 the attribute is user_assigned_identity_id."
        ]
      },
      {
        "h": "Bootstrap namespaces and GitHub environments",
        "p": [
          "As cluster admin (through kubelogin, since local accounts are off), create linkly-dev and linkly-prod with restricted Pod Security. Create the dev and prod GitHub environments, restrict both to main, add a required reviewer on prod, and store client, tenant and subscription ids as variables: they identify, they do not authenticate."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/bootstrap-namespaces.sh",
            "scripts/github-setup.sh YOUR_GITHUB_USERNAME",
            "gh secret list"
          ]
        }
      },
      {
        "h": "Write the workflow",
        "p": [
          "Grant id-token write only to jobs that log in. The build job logs in with the build identity, runs az acr login and pushes both images tagged with the commit SHA. The dev and prod jobs run in their environments, log in with the environment's client id, set the AKS context with kubelogin, and run helm upgrade --install with rollback on failure and wait, then a smoke test. Pin every action to a commit SHA."
        ],
        "code": {
          "lang": "yaml",
          "src": [
            "permissions:",
            "  id-token: write",
            "  contents: read",
            "environment: prod",
            "steps:",
            "  - uses: azure/login@v3   # pin the SHA in real use",
            "    with:",
            "      client-id: ${{ vars.AZURE_CLIENT_ID }}",
            "      tenant-id: ${{ vars.AZURE_TENANT_ID }}",
            "      subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}"
          ]
        }
      },
      {
        "h": "Promote and prove the guardrails",
        "p": [
          "Push to main and watch dev deploy, then approve prod. Open a pull request and confirm nothing in it can log in to Azure. Break readiness on purpose in the dev values and watch Helm roll back while prod is never offered for approval."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "gh run watch",
            "helm history linkly -n linkly-prod"
          ]
        }
      },
      {
        "h": "Tear down",
        "p": [
          "Uninstall the Helm releases first so Kubernetes removes the load balancer and public IPs cleanly, then terraform destroy. Check that no resource group, including the MC_ node resource group, is left."
        ],
        "code": {
          "lang": "bash",
          "src": [
            "scripts/teardown.sh --github"
          ]
        }
      }
    ],
    "free": "AKS is not free, but the Free tier control plane costs nothing and one small node plus ACR Basic and a load balancer cost a few dollars for a day: build, test, screenshot and destroy the same day, ideally on new-account credit. For a $0 rehearsal of the GitHub side, keep the OIDC login for ACR and point the deploy jobs at a kind cluster on a self-hosted runner.",
    "done": [
      "Terraform creates the RG, ACR, AKS with OIDC issuer and workload identity, and three identities with federated credentials",
      "The repository has no secrets: Azure access is OIDC only",
      "A push to main builds once, pushes to ACR and deploys to dev automatically",
      "Prod deploys the same image tag only after a required reviewer approves",
      "Each deploy identity can only write to its own namespace, and pull requests cannot log in to Azure",
      "A broken release rolls back on its own, and teardown leaves nothing billing"
    ],
    "stretch": [
      "Use AKS workload identity for the app itself to read a secret from Azure Key Vault",
      "Replace the bundled Postgres with Azure Database for PostgreSQL Flexible Server and Entra ID auth",
      "Make the cluster private and deploy from self-hosted runners in the VNet",
      "Add a terraform plan job on pull requests with its own read-only federated identity",
      "Sign images and verify them at admission"
    ],
    "videos": [
      {
        "y": "XkhkkLBkAT4",
        "t": "GitHub Azure AD OIDC Authentication",
        "c": "John Savill's Technical Training",
        "w": "The clearest explanation of how the GitHub token, subject claim and federated credential fit together; watch before step 3."
      },
      {
        "y": "8HmReos6dlY",
        "t": "Azure Kubernetes Service (AKS) Tutorial: (Terraform - Nginx Ingress & TLS - OIDC Workload Identity)",
        "c": "Anton Putra",
        "w": "AKS in Terraform with the OIDC issuer and workload identity, for step 2 and the first stretch goal."
      },
      {
        "y": "ujJlnZYRMZI",
        "t": "Day 20/28 - Deploy AKS Cluster In Azure With Terraform Custom Modules | Real time Project #1",
        "c": "Tech Tutorials with Piyush",
        "w": "A slower walkthrough of the azurerm AKS resources if Terraform on Azure is new to you."
      }
    ]
  }
]);
